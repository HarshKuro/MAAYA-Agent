/**
 * VoiceEchoGuard prevents MAAYA from transcribing its own spoken TTS output.
 * Tracks active playback state + recent spoken phrases with token-overlap detection.
 */

export class VoiceEchoGuard {
  private speaking = false;
  private lastPlaybackEndTs = 0;
  private readonly cooldownMs: number;
  private readonly recentUtterances: Array<{ words: Set<string>; ts: number }> = [];

  constructor(cooldownMs = 450) {
    this.cooldownMs = cooldownMs;
  }

  markSpeakingStart(text: string): void {
    this.speaking = true;
    const words = this.tokenize(text);
    if (words.size > 0) {
      this.recentUtterances.push({ words, ts: Date.now() });
      if (this.recentUtterances.length > 10) this.recentUtterances.shift();
    }
  }

  markSpeakingEnd(nowMs = Date.now()): void {
    this.speaking = false;
    this.lastPlaybackEndTs = nowMs;
  }

  isSpeaking(): boolean {
    return this.speaking;
  }

  /**
   * Returns true if the transcribed text looks like echo from MAAYA's own TTS.
   */
  isLikelySelfEcho(transcript: string, nowMs = Date.now()): boolean {
    const clean = transcript.trim();
    if (!clean) return true;

    const words = this.tokenize(clean);
    if (words.size === 0) return true;

    const inEchoWindow = this.speaking || nowMs - this.lastPlaybackEndTs <= this.cooldownMs;
    if (!inEchoWindow) return false;

    for (const u of this.recentUtterances) {
      if (nowMs - u.ts > 15_000) continue;
      let overlap = 0;
      for (const w of words) {
        if (u.words.has(w)) overlap++;
      }
      const ratio = overlap / words.size;
      if (ratio >= 0.7) return true;
    }
    return false;
  }

  private tokenize(text: string): Set<string> {
    return new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 2)
    );
  }
}
