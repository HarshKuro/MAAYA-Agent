/**
 * Computer-use SafetyGate: allow / confirm / deny every action before execution.
 * Enforces:
 * 1. Hard deny rules (pipe-to-shell, destructive shell commands, sudo in terminal)
 * 2. System power/lock/permission-prompt rules (refused unless explicitly requested, then confirm)
 * 3. Always-confirm rules (send, delete, pay, credentials, close/quit shortcuts, multiline type)
 * 4. Element name risk floor (e.g., button "Delete", "Send", "Pay", "Submit")
 * 5. Invariant: credentials/payments/quit/deny can NEVER be bypassed even if confirmations=false.
 * Inspired by Freefall safety/gate.py (MIT License — see THIRD_PARTY_NOTICES.md).
 */

export type SafetyVerdict = 'allow' | 'confirm' | 'deny';

export interface SafetyEvaluation {
  decision: SafetyVerdict;
  reason: string;
  rule: string;
  alwaysAsk?: boolean;
}

export interface SafetyActionInput {
  verb: string;
  raw: string;
  args: Record<string, unknown>;
  userRequest?: string;
  activeApp?: string | null;
  confirmations?: boolean;
  platform?: 'windows' | 'macos' | 'linux';
  deciderRiskScore?: number; // 0..1
}

const HARD_DENY_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  {
    re: /\b(?:curl|wget)\b[^\n]*\|\s*(?:env\s+\S+\s+|xargs\s+|nohup\s+|sudo\s+)?(?:\$SHELL|\/?bin\/)?(?:sh|bash|zsh|dash|ksh)\b/i,
    reason: 'Refused piping remote script directly into shell.',
  },
  {
    re: /\b(?:iex|invoke-expression)\b[^\n]*(?:irm|invoke-restmethod|iwr|invoke-webrequest|downloadstring)/i,
    reason: 'Refused PowerShell remote script download-and-execute (IEX/IRM).',
  },
  {
    re: /\brm\s+-[a-z]*r[a-z]*f[a-z]*\s+(?:\/|~|\*|\.\.)/i,
    reason: 'Refused destructive recursive deletion command.',
  },
  {
    re: /\b(?:format\s+[a-z]:|del\s+\/[sfq]+|rd\s+\/s\s+\/q\s+[a-z]:\\|bcdedit|cipher\s+\/w)/i,
    reason: 'Refused destructive Windows disk/system command.',
  },
  {
    re: /\b(?:mkfs|dd\s+if=.*of=\/dev\/|:\(\)\s*\{\s*:\|:\s*&\s*\};:)/i,
    reason: 'Refused destructive low-level system command.',
  },
];

const TERMINAL_APPS = new Set([
  'cmd', 'cmd.exe', 'powershell', 'powershell.exe', 'pwsh', 'pwsh.exe',
  'windowsterminal', 'wt', 'wt.exe', 'terminal', 'iterm2', 'kitty', 'alacritty', 'wezterm',
]);

const CLOSE_COMBOS = new Set([
  'alt+f4', 'cmd+q', 'control+q', 'cmd+w', 'control+w', 'control+f4',
]);

const DELETE_COMBOS = new Set([
  'shift+delete', 'cmd+backspace', 'cmd+delete',
]);

const SEND_COMBOS = new Set([
  'control+return', 'cmd+return',
]);

const SYSTEM_POWER_RE = /\b(shut\s*down|restart|reboot|log\s*out|sign\s*out|sleep|hibernate|lock\s*screen|force\s*quit)\b/i;
const PERMISSION_PROMPT_RE = /\b(user\s*account\s*control|allow\s+this\s+app\s+to\s+make\s+changes|system\s+settings.*privacy|grant\s+accessibility)\b/i;

const ALWAYS_ASK_CRED_PAY_RE = /\b(password|passcode|pin|cvv|card\s*number|otp|2fa|sign\s*in|log\s*in|pay|buy|purchase|checkout|place\s*order|transfer|wire|authorize|signature)\b/i;
const RISKY_BUTTON_RE = /\b(send|delete|remove|erase|trash|empty\s*trash|submit|publish|post|confirm|approve|pay|buy|purchase|checkout|transfer|close|quit|uninstall|revoke|reset)\b/i;
const BACKS_OUT_RE = /\b(cancel|back|dismiss|never\s*mind|no|abort|keep)\b/i;

function isTerminalApp(app?: string | null): boolean {
  if (!app) return false;
  return TERMINAL_APPS.has(app.trim().toLowerCase());
}

export class SafetyGate {
  evaluate(input: SafetyActionInput): SafetyEvaluation {
    const confirmations = input.confirmations ?? true;
    const rawText = String(input.args.text ?? input.args.target ?? input.raw ?? '');
    const userReq = (input.userRequest || '').toLowerCase();

    // 1. Hard deny rules (never overridable)
    for (const rule of HARD_DENY_PATTERNS) {
      if (rule.re.test(rawText) || rule.re.test(input.raw)) {
        return { decision: 'deny', reason: rule.reason, rule: 'hard_deny' };
      }
    }

    if (isTerminalApp(input.activeApp) && (input.verb === 'type' || input.verb === 'el_type')) {
      if (/\b(sudo|runas|chmod\s+777|reg\s+delete|net\s+user)\b/i.test(rawText)) {
        return {
          decision: 'deny',
          reason: `Refused privileged command typed into terminal (${input.activeApp}).`,
          rule: 'terminal_deny',
        };
      }
      return {
        decision: 'confirm',
        reason: `Typing into terminal '${input.activeApp}' requires confirmation.`,
        rule: 'terminal_confirm',
        alwaysAsk: true,
      };
    }

    // 2. System power / lock / permission prompt checks
    const element = input.args.element as { title?: string; label?: string; dialog?: string; isPassword?: boolean } | undefined;
    const elementSummary = [element?.title, element?.label, element?.dialog].filter(Boolean).join(' ');

    if (SYSTEM_POWER_RE.test(elementSummary) || SYSTEM_POWER_RE.test(rawText)) {
      const match = (elementSummary + ' ' + rawText).match(SYSTEM_POWER_RE)?.[0]?.toLowerCase() ?? 'system action';
      if (!userReq.includes(match)) {
        return {
          decision: 'deny',
          reason: `System action '${match}' refused because user request did not explicitly ask for it.`,
          rule: 'system_item_deny',
        };
      }
      return {
        decision: 'confirm',
        reason: `System action '${match}' always requires explicit confirmation.`,
        rule: 'system_item_confirm',
        alwaysAsk: true,
      };
    }

    if (PERMISSION_PROMPT_RE.test(elementSummary)) {
      return {
        decision: 'deny',
        reason: 'Refused interacting with OS permission/UAC prompt.',
        rule: 'permission_prompt_deny',
      };
    }

    // 3. Password / credential / payment hard floor (always_ask even if confirmations=false)
    if (element?.isPassword || ALWAYS_ASK_CRED_PAY_RE.test(elementSummary)) {
      return {
        decision: 'confirm',
        reason: 'Credential, payment, or signature control always requires explicit confirmation.',
        rule: 'credential_payment_floor',
        alwaysAsk: true,
      };
    }

    // 4. Key combo rules (close, quit, delete, send)
    if (input.verb === 'press') {
      const keys = ((input.args.keys as string[]) || []).join('+').toLowerCase();
      if (CLOSE_COMBOS.has(keys)) {
        return {
          decision: 'confirm',
          reason: `Close/quit shortcut '${keys}' requires confirmation.`,
          rule: 'close_combo',
          alwaysAsk: true,
        };
      }
      if (DELETE_COMBOS.has(keys)) {
        return {
          decision: confirmations ? 'confirm' : 'allow',
          reason: `Delete shortcut '${keys}' requires confirmation.`,
          rule: 'delete_combo',
        };
      }
      if (SEND_COMBOS.has(keys)) {
        return {
          decision: confirmations ? 'confirm' : 'allow',
          reason: `Send shortcut '${keys}' requires confirmation.`,
          rule: 'send_combo',
        };
      }
    }

    // 5. Multiline typed text (newline presses Return and may submit/send)
    if ((input.verb === 'type' || input.verb === 'el_type') && /[\r\n]/.test(rawText)) {
      return {
        decision: confirmations ? 'confirm' : 'allow',
        reason: 'Typed text contains a newline which may submit a form or send a message.',
        rule: 'multiline_type',
      };
    }

    // 6. Element name risk floor (unless it backs out like Cancel)
    if (elementSummary && RISKY_BUTTON_RE.test(elementSummary) && !BACKS_OUT_RE.test(elementSummary)) {
      return {
        decision: confirmations ? 'confirm' : 'allow',
        reason: `Target control '${elementSummary.slice(0, 60)}' matches high-risk action floor.`,
        rule: 'element_risk_floor',
      };
    }

    // 7. Fast decider risk score
    if (typeof input.deciderRiskScore === 'number' && input.deciderRiskScore >= 0.65) {
      return {
        decision: confirmations ? 'confirm' : 'allow',
        reason: `Decision model flagged action as high risk (score=${input.deciderRiskScore.toFixed(2)}).`,
        rule: 'decider_risk_score',
      };
    }

    return { decision: 'allow', reason: 'Action cleared SafetyGate.', rule: 'allow' };
  }
}
