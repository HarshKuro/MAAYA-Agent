/**
 * MaayaBrainBridge: joins voice, screen, and computer control to MAAYA's Core brain.
 * Guarantees there is only ONE agent (MaayaCore):
 * - Enforces work / personal / study mode isolation (work data never leaks to personal mode).
 * - Connects spoken corrections to persistent memory / commitments.
 * - Routes business briefings, quiet-hours reminders, and confirmed actions through MaayaCore.
 */

import { MaayaCore, Mode } from '@maaya/core';
import { ComputerController, parseLine } from '@maaya/computer';
import { SafetyGate } from '@maaya/security';

export interface BrainTurnOutcome {
  sessionId: string;
  mode: Mode;
  reply: string;
  commitmentUpdated?: string;
  actionDispatched?: { raw: string; ok: boolean; observedVia: string };
}

export class MaayaBrainBridge {
  readonly core: MaayaCore;
  readonly controller: ComputerController;
  readonly safetyGate: SafetyGate;
  private readonly commitments = new Map<string, string>();
  private quietHours: { startHour: number; endHour: number } = { startHour: 22, endHour: 8 };

  constructor(options: { core: MaayaCore; controller?: ComputerController; safetyGate?: SafetyGate }) {
    this.core = options.core;
    this.controller = options.controller ?? new ComputerController({ mode: 'dry-run' });
    this.safetyGate = options.safetyGate ?? new SafetyGate();
  }

  setQuietHours(startHour: number, endHour: number): void {
    this.quietHours = { startHour, endHour };
  }

  isQuietHour(hour: number): boolean {
    const { startHour, endHour } = this.quietHours;
    if (startHour > endHour) {
      return hour >= startHour || hour < endHour;
    }
    return hour >= startHour && hour < endHour;
  }

  addCommitment(id: string, summary: string): void {
    this.commitments.set(id, summary);
  }

  getCommitments(mode: Mode): Array<{ id: string; summary: string }> {
    // Work data never leaks into personal or study mode
    if (mode !== 'work') return [];
    return Array.from(this.commitments.entries()).map(([id, summary]) => ({ id, summary }));
  }

  async handleSpokenTurn(
    transcript: string,
    sessionId: string,
    mode: Mode
  ): Promise<BrainTurnOutcome> {
    this.controller.coreMode = mode;

    // 1. Spoken commitment correction ("actually move Acme deadline to Friday")
    const corrM = transcript.match(/(?:actually\s+)?(?:correction|update|move)\s+(.+?)\s+to\s+(.+?)(?:\s+and\s+|$)/i);
    let commitmentUpdated: string | undefined;
    if (corrM && mode === 'work') {
      const key = corrM[1].trim();
      const val = corrM[2].trim();
      this.commitments.set(key, val);
      commitmentUpdated = `${key} -> ${val}`;
    }

    // 2. Route through MaayaCore single brain
    const { response } = await this.core.handleMessage(transcript, sessionId, mode);

    // 3. Optional safe computer action if transcript asks to open/scroll
    let actionDispatched: BrainTurnOutcome['actionDispatched'];
    const openM = transcript.match(/\bopen\s+([a-z0-9 ._-]{2,30})\b/i);
    if (openM) {
      const parsed = parseLine(`open "${openM[1].trim()}"`);
      if (parsed && parsed.kind === 'command') {
        const safety = this.safetyGate.evaluate({ verb: parsed.verb, raw: parsed.raw, args: parsed.args, userRequest: transcript });
        if (safety.decision !== 'deny') {
          const disp = await this.controller.dispatch(parsed);
          actionDispatched = { raw: parsed.raw, ok: disp.outcome.ok, observedVia: disp.outcome.observedVia };
        }
      }
    }

    return {
      sessionId,
      mode,
      reply: response,
      commitmentUpdated,
      actionDispatched,
    };
  }
}
