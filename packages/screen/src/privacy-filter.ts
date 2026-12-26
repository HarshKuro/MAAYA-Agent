/**
 * Screen privacy filter:
 * - Always blocks password managers from capture.
 * - Supports `--exclude-app` app exclusion list.
 * - Supports Private mode (`mode='app'`): captures only `targetApp`, masking anything else.
 */

import { isPasswordManagerApp } from '@maaya/security';
import { ScreenCaptureMode } from './types.js';

export interface PrivacyCheckResult {
  allowed: boolean;
  masked: boolean;
  reason?: string;
}

export class ScreenPrivacyFilter {
  private readonly mode: ScreenCaptureMode;
  private readonly targetApp: string | null;
  private readonly excludedApps: Set<string>;

  constructor(options: {
    mode?: ScreenCaptureMode;
    targetApp?: string | null;
    excludedApps?: string[];
  } = {}) {
    this.mode = options.mode ?? 'screen';
    this.targetApp = options.targetApp ? options.targetApp.trim().toLowerCase().replace(/\.exe$/, '') : null;
    this.excludedApps = new Set(
      (options.excludedApps ?? []).map((a) => a.trim().toLowerCase().replace(/\.exe$/, ''))
    );
  }

  checkApp(activeApp?: string | null): PrivacyCheckResult {
    if (isPasswordManagerApp(activeApp)) {
      return {
        allowed: false,
        masked: true,
        reason: `Blocked capture of password manager '${activeApp}'.`,
      };
    }

    const norm = (activeApp ?? '').trim().toLowerCase().replace(/\.exe$/, '');

    if (norm && this.excludedApps.has(norm)) {
      return {
        allowed: false,
        masked: true,
        reason: `App '${activeApp}' is in excludedApps list.`,
      };
    }

    if (this.mode === 'app' && this.targetApp) {
      if (!norm || norm !== this.targetApp) {
        return {
          allowed: false,
          masked: true,
          reason: `Private mode restricts capture to '${this.targetApp}' (active='${activeApp ?? 'none'}').`,
        };
      }
    }

    return { allowed: true, masked: false };
  }
}
