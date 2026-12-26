/**
 * SettleDetector waits for UI state / screen frames to stabilize after a mutating
 * action before capturing the next planning observation.
 */

export interface SettleOptions {
  pollIntervalMs?: number;
  maxWaitMs?: number;
  requiredStablePolls?: number;
}

export class SettleDetector {
  async waitUntilSettled(
    getStateSignature: () => Promise<string>,
    options: SettleOptions = {}
  ): Promise<{ settled: boolean; polls: number; signature: string }> {
    const pollMs = options.pollIntervalMs ?? 50;
    const maxWaitMs = options.maxWaitMs ?? 600;
    const needed = options.requiredStablePolls ?? 2;

    const start = Date.now();
    let lastSig = await getStateSignature();
    let stableCount = 1;
    let polls = 1;

    while (Date.now() - start < maxWaitMs) {
      if (stableCount >= needed) {
        return { settled: true, polls, signature: lastSig };
      }
      await new Promise((r) => setTimeout(r, pollMs));
      const sig = await getStateSignature();
      polls++;
      if (sig === lastSig) {
        stableCount++;
      } else {
        lastSig = sig;
        stableCount = 1;
      }
    }

    return { settled: stableCount >= needed, polls, signature: lastSig };
  }
}
