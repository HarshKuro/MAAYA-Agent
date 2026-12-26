/**
 * Streaming Planner Loop:
 * 1. Tries instant commands (~1ms, zero LLM call) first.
 * 2. Otherwise streams tokens from MAAYA Core / ModelProvider into LineParser,
 *    executing each complete line immediately through StreamGuard, Decider,
 *    SafetyGate, and ComputerController.
 * 3. Handles `say`, `done`, `task`, and `note` inline, and halts cleanly on Killswitch.
 */

import {
  CommandDispatchResult,
  ComputerController,
  ElementTable,
  LineParser,
  ParsedCommand,
  TargetPlatform,
  matchInstantCommand,
  parseLine,
} from '@maaya/computer';
import { GlobalKillswitch, SafetyGate } from '@maaya/security';
import { Decider, LocalHeuristicDecider } from './decider.js';
import { buildPlannerPrompt } from './prompt.js';
import { StreamGuard } from './stream-guard.js';
import { TaskQueue } from './tasks.js';

export type PlannerStreamFn = (prompt: string) => AsyncIterable<string>;

export interface PlannerLoopOptions {
  controller: ComputerController;
  streamModel: PlannerStreamFn;
  safetyGate?: SafetyGate;
  killswitch?: GlobalKillswitch;
  decider?: Decider;
  tasks?: TaskQueue;
  platform?: TargetPlatform;
  onSay?: (text: string) => void | Promise<void>;
}

export interface PlannerTurnResult {
  usedInstant: boolean;
  done: boolean;
  summary: string;
  spoken: string[];
  dispatched: CommandDispatchResult[];
  rejected: Array<{ raw: string; reason: string }>;
}

export class StreamingPlannerLoop {
  readonly controller: ComputerController;
  readonly safetyGate: SafetyGate;
  readonly killswitch: GlobalKillswitch;
  readonly decider: Decider;
  readonly tasks: TaskQueue;
  readonly platform: TargetPlatform;
  private readonly streamModel: PlannerStreamFn;
  private readonly onSay?: (text: string) => void | Promise<void>;
  private lastScroll: { dx: number; dy: number; ts: number } | null = null;

  constructor(options: PlannerLoopOptions) {
    this.controller = options.controller;
    this.streamModel = options.streamModel;
    this.safetyGate = options.safetyGate ?? new SafetyGate();
    this.killswitch = options.killswitch ?? new GlobalKillswitch();
    this.decider = options.decider ?? new LocalHeuristicDecider();
    this.tasks = options.tasks ?? new TaskQueue();
    this.platform = options.platform ?? 'windows';
    this.onSay = options.onSay;

    this.killswitch.on('halt', () => {
      void this.controller.halt();
    });
  }

  async runTurn(
    userRequest: string,
    ctx: {
      activeApp?: string | null;
      elements?: ElementTable;
      appNotes?: string[];
      screenText?: string;
      confirmations?: boolean;
    } = {}
  ): Promise<PlannerTurnResult> {
    this.controller.beginTurn();
    const dispatched: CommandDispatchResult[] = [];
    const rejected: Array<{ raw: string; reason: string }> = [];
    const spoken: string[] = [];
    let done = false;
    let summary = '';

    // Attach SafetyGate + Decider to controller for this turn
    this.controller.setSafetyHook(async (cmd: ParsedCommand) => {
      const risk = await this.decider.isRisky(cmd.raw, String((cmd.args.element as any)?.title ?? ''));
      const verdict = this.safetyGate.evaluate({
        verb: cmd.verb,
        raw: cmd.raw,
        args: cmd.args,
        userRequest,
        activeApp: ctx.activeApp,
        confirmations: ctx.confirmations ?? true,
        platform: this.platform,
        deciderRiskScore: risk.score,
      });
      return { decision: verdict.decision, reason: verdict.reason };
    });

    // 1. Instant command fast-path (~1ms, no LLM call)
    const instant = matchInstantCommand(userRequest, {
      activeApp: ctx.activeApp,
      platform: this.platform,
      lastScroll: this.lastScroll,
      frameWidth: this.controller.mapping.frameWidth,
      frameHeight: this.controller.mapping.frameHeight,
    });
    if (instant) {
      if (instant.scrollDelta) {
        this.lastScroll = { ...instant.scrollDelta, ts: Date.now() };
      }
      for (const line of instant.lines) {
        const parsed = parseLine(line, { elements: ctx.elements });
        if (parsed && parsed.kind === 'command') {
          const res = await this.controller.dispatch(parsed);
          dispatched.push(res);
        }
      }
      return {
        usedInstant: true,
        done: true,
        summary: `Instant command executed: ${instant.lines.join('; ')}`,
        spoken,
        dispatched,
        rejected,
      };
    }

    // 2. Streaming LLM planner turn
    const prompt = buildPlannerPrompt({
      userRequest,
      controlMode: this.controller.mode,
      platform: this.platform,
      activeApp: ctx.activeApp,
      elements: ctx.elements,
      appNotes: ctx.appNotes,
      screenText: ctx.screenText,
    });

    const parser = new LineParser(ctx.elements);
    const guard = new StreamGuard();

    const handleParsed = async (item: ReturnType<LineParser['feed']>[number]): Promise<boolean> => {
      if (this.killswitch.isHalted()) return false;
      if (item.kind === 'rejected') {
        rejected.push({ raw: item.raw, reason: item.reason });
        return true;
      }

      const guardRes = guard.check(item);
      if (!guardRes.allow) {
        rejected.push({ raw: item.raw, reason: guardRes.reason || 'StreamGuard blocked' });
        return false;
      }

      if (item.verb === 'say') {
        const text = String(item.args.text ?? '');
        spoken.push(text);
        if (this.onSay) await this.onSay(text);
        return true;
      }
      if (item.verb === 'done') {
        done = true;
        summary = String(item.args.text ?? 'Done');
        return false;
      }
      if (item.verb === 'note') {
        this.tasks.addNote(String(item.args.text ?? ''));
        return true;
      }
      if (item.verb === 'task') {
        const action = String(item.args.action);
        const value = String(item.args.value);
        if (action === 'add') this.tasks.add(value);
        else if (action === 'activate') this.tasks.activate(value);
        else if (action === 'dismiss') this.tasks.dismiss(value);
        else if (action === 'done') this.tasks.done(value);
        return true;
      }

      const res = await this.controller.dispatch(item);
      dispatched.push(res);
      return true;
    };

    for await (const chunk of this.streamModel(prompt)) {
      if (this.killswitch.isHalted()) break;
      const items = parser.feed(chunk);
      let keepGoing = true;
      for (const item of items) {
        keepGoing = await handleParsed(item);
        if (!keepGoing) break;
      }
      if (!keepGoing) break;
    }

    if (!done && !this.killswitch.isHalted()) {
      for (const item of parser.flush()) {
        const keepGoing = await handleParsed(item);
        if (!keepGoing) break;
      }
    }

    return {
      usedInstant: false,
      done,
      summary: summary || (this.killswitch.isHalted() ? 'Halted by killswitch' : 'Turn finished'),
      spoken,
      dispatched,
      rejected,
    };
  }
}
