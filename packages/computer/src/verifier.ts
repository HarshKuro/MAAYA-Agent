/**
 * Post-action state verifier.
 * Verifies every mutating action from real screen hash or foreground app state
 * rather than trusting model self-reports.
 */

import { MUTATING_VERBS, ParsedCommand } from './commands.js';

export interface VerificationSnapshot {
  foregroundApp: string | null;
  frameHash?: string | null;
  ts: number;
}

export interface ActionVerificationResult {
  verified: boolean;
  reason: string;
  changedApp: boolean;
  changedFrame: boolean;
}

export type SnapshotProvider = () => Promise<VerificationSnapshot>;

export class ActionVerifier {
  private readonly snapshotProvider: SnapshotProvider;

  constructor(snapshotProvider: SnapshotProvider) {
    this.snapshotProvider = snapshotProvider;
  }

  async capture(): Promise<VerificationSnapshot> {
    return this.snapshotProvider();
  }

  verify(
    cmd: ParsedCommand,
    before: VerificationSnapshot,
    after: VerificationSnapshot
  ): ActionVerificationResult {
    if (!MUTATING_VERBS.has(cmd.verb)) {
      return {
        verified: true,
        reason: `Non-mutating verb '${cmd.verb}' requires no desktop delta.`,
        changedApp: false,
        changedFrame: false,
      };
    }

    const changedApp = before.foregroundApp !== after.foregroundApp;
    const changedFrame = Boolean(before.frameHash && after.frameHash && before.frameHash !== after.frameHash);

    if (cmd.verb === 'open') {
      const target = String(cmd.args.target || '').toLowerCase();
      const appMatches = Boolean(after.foregroundApp && after.foregroundApp.toLowerCase().includes(target.replace(/\.exe$/, '')));
      if (changedApp || appMatches || changedFrame) {
        return {
          verified: true,
          reason: `Verified open '${cmd.args.target}' (foreground=${after.foregroundApp ?? 'unknown'}).`,
          changedApp,
          changedFrame,
        };
      }
      return {
        verified: false,
        reason: `Expected '${cmd.args.target}' to become active or change screen, but state remained unchanged (foreground=${after.foregroundApp ?? 'none'}).`,
        changedApp: false,
        changedFrame: false,
      };
    }

    if (changedApp || changedFrame) {
      return {
        verified: true,
        reason: `Observed real state delta after '${cmd.verb}'.`,
        changedApp,
        changedFrame,
      };
    }

    return {
      verified: false,
      reason: `No screen or foreground-app change observed after '${cmd.raw}'.`,
      changedApp: false,
      changedFrame: false,
    };
  }
}
