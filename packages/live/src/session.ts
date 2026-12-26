/**
 * Full-duplex Live Session:
 * - Off by default (explicit opt-in required).
 * - Refuses to start when localVoiceOnly (`whisper-local`) is enabled.
 * - Routes all 5 Live tools (`act`, `find`, `check`, `say`, `task`) through
 *   MAAYA's unified SafetyGate, ComputerController, ElementTable, and Decider.
 * - Emits missed-audio warnings if audio chunks are dropped under backpressure.
 * - Halts immediately on spoken "stop" or GlobalKillswitch.
 */

import { EventEmitter } from 'node:events';
import { ComputerController, ElementTable, parseLine } from '@maaya/computer';
import { Decider, LocalHeuristicDecider, TaskQueue } from '@maaya/planner';
import { GlobalKillswitch, SafetyGate } from '@maaya/security';
import { VoiceEchoGuard } from '@maaya/voice';
import { LiveBackend } from './backends.js';
import { DEFAULT_LIVE_CONFIG, LiveConfig, LiveToolCall, LiveToolResult } from './types.js';

export interface LiveSessionOptions {
  backend: LiveBackend;
  controller: ComputerController;
  config?: Partial<LiveConfig>;
  safetyGate?: SafetyGate;
  killswitch?: GlobalKillswitch;
  decider?: Decider;
  tasks?: TaskQueue;
  elements?: ElementTable;
  onSay?: (text: string) => void | Promise<void>;
}

export class LiveDuplexSession extends EventEmitter {
  readonly config: LiveConfig;
  readonly backend: LiveBackend;
  readonly controller: ComputerController;
  readonly safetyGate: SafetyGate;
  readonly killswitch: GlobalKillswitch;
  readonly decider: Decider;
  readonly tasks: TaskQueue;
  readonly echoGuard = new VoiceEchoGuard();
  elements: ElementTable;

  private active = false;
  private droppedAudioChunks = 0;
  private inFlightAudio = 0;
  private readonly onSay?: (text: string) => void | Promise<void>;

  constructor(options: LiveSessionOptions) {
    super();
    this.config = { ...DEFAULT_LIVE_CONFIG, ...options.config };
    this.backend = options.backend;
    this.controller = options.controller;
    this.safetyGate = options.safetyGate ?? new SafetyGate();
    this.killswitch = options.killswitch ?? new GlobalKillswitch();
    this.decider = options.decider ?? new LocalHeuristicDecider();
    this.tasks = options.tasks ?? new TaskQueue();
    this.elements = options.elements ?? new ElementTable();
    this.onSay = options.onSay;

    this.backend.onToolCall((call) => this.handleToolCall(call));
    this.backend.onTranscript((text, isFinal) => this.handleTranscript(text, isFinal));
    this.killswitch.on('halt', () => {
      void this.stop('killswitch');
    });
  }

  isActive(): boolean {
    return this.active;
  }

  getDroppedAudioChunks(): number {
    return this.droppedAudioChunks;
  }

  async start(): Promise<void> {
    if (!this.config.enabled) {
      throw new Error('Live mode is disabled by default. Enable it explicitly in config before starting.');
    }
    if (this.config.localVoiceOnly && !this.backend.isLocal) {
      throw new Error('Live mode is refused while local-only voice (whisper-local) is enabled.');
    }
    await this.backend.connect();
    this.active = true;
    this.emit('state', { active: true, provider: this.backend.provider });
  }

  async stop(reason = 'user_stop'): Promise<void> {
    if (!this.active) return;
    this.active = false;
    await this.controller.halt();
    await this.backend.disconnect();
    this.emit('state', { active: false, reason });
  }

  async pushAudioChunk(pcm16: Buffer): Promise<boolean> {
    if (!this.active) return false;
    const cap = this.config.maxQueuedAudioChunks ?? 16;
    if (this.inFlightAudio >= cap) {
      this.droppedAudioChunks++;
      this.emit('missedAudio', {
        droppedTotal: this.droppedAudioChunks,
        warning: 'Live mode dropped microphone audio due to backpressure; check what ran before repeating.',
      });
      return false;
    }
    this.inFlightAudio++;
    try {
      await this.backend.sendAudioChunk(pcm16);
      return true;
    } finally {
      this.inFlightAudio--;
    }
  }

  async pushScreenFrame(jpeg: Buffer): Promise<void> {
    if (!this.active) return;
    await this.backend.sendScreenFrame(jpeg);
  }

  private handleTranscript(text: string, isFinal: boolean): void {
    if (this.echoGuard.isLikelySelfEcho(text)) return;
    this.emit('transcript', { text, isFinal });
    if (/^\s*(stop|halt|cancel everything)\s*[.!]?$/i.test(text)) {
      this.killswitch.triggerHalt('voice_stop');
    }
  }

  private async handleToolCall(call: LiveToolCall): Promise<LiveToolResult> {
    if (!this.active || this.killswitch.isHalted()) {
      return { id: call.id, ok: false, output: null, error: 'session_inactive' };
    }

    switch (call.name) {
      case 'say': {
        const text = String(call.args.text ?? '');
        this.echoGuard.markSpeakingStart(text);
        if (this.onSay) await this.onSay(text);
        this.echoGuard.markSpeakingEnd();
        return { id: call.id, ok: true, output: { spoken: text } };
      }
      case 'find': {
        const query = String(call.args.query ?? '');
        const found = this.elements.findByText(query);
        if (!found) {
          return { id: call.id, ok: false, output: null, error: `Element matching '${query}' not found` };
        }
        return { id: call.id, ok: true, output: found };
      }
      case 'check': {
        const task = String(call.args.task ?? '');
        const obs = Array.isArray(call.args.results) ? call.args.results.map(String) : [];
        const ans = await this.decider.isDone(task, obs);
        return { id: call.id, ok: true, output: ans };
      }
      case 'task': {
        const title = String(call.args.title ?? '');
        const t = this.tasks.add(title);
        return { id: call.id, ok: true, output: t };
      }
      case 'act': {
        const rawLines = Array.isArray(call.args.lines)
          ? call.args.lines.map(String)
          : [String(call.args.line ?? '')];
        const results = [];
        for (const raw of rawLines.slice(0, 12)) {
          const parsed = parseLine(raw, { elements: this.elements });
          if (!parsed || parsed.kind === 'rejected') {
            results.push({ raw, ok: false, error: parsed ? parsed.reason : 'empty' });
            continue;
          }
          const safety = this.safetyGate.evaluate({
            verb: parsed.verb,
            raw: parsed.raw,
            args: parsed.args,
          });
          if (safety.decision === 'deny') {
            results.push({ raw, ok: false, error: safety.reason });
            continue;
          }
          const res = await this.controller.dispatch(parsed);
          results.push({ raw, ok: res.outcome.ok, detail: res.outcome.detail, error: res.outcome.error });
        }
        return { id: call.id, ok: results.every((r) => r.ok), output: results };
      }
      default:
        return { id: call.id, ok: false, output: null, error: `Unknown Live tool: ${call.name}` };
    }
  }
}
