/**
 * Voice Security Confirmation Manager (Phase 10)
 *
 * Implements spoken confirmation hooks for Phase 7 ASK and ALWAYS_ASK permission gates.
 * Enforces non-negotiable security: voice confidence is never authorization.
 */

import type { ConfirmationRequest, ConfirmationHandler } from '@maaya/security';

export interface SpokenConfirmationState {
  activeRequest?: ConfirmationRequest;
  spokenPrompt: string;
  createdAt: number;
  timeoutMs: number;
}

export class VoiceConfirmationManager {
  private activeState?: SpokenConfirmationState;
  private pendingResolver?: (approved: boolean) => void;
  private timeoutHandle?: NodeJS.Timeout;

  /**
   * Formats a security confirmation request into a natural spoken prompt.
   */
  public static formatSpokenPrompt(request: ConfirmationRequest): string {
    const isDelete = request.permissionClasses.includes('DELETE') ||
      request.toolName.includes('delete');

    if (isDelete) {
      return `Warning: Deleting is a permanent action. I need your confirmation before ${request.summary || request.toolName}. Do you approve?`;
    }

    if (request.toolName === 'terminal.execute' || request.permissionClasses.includes('EXECUTE')) {
      const cmd = request.parameters?.command || request.summary;
      return `Warning: Tool ${request.toolName} requires explicit spoken confirmation. I need your confirmation to execute the terminal command: ${cmd}. Do you approve?`;
    }

    return `I need your confirmation before ${request.summary || request.toolName}. Do you approve?`;
  }

  /**
   * Evaluates spoken utterance for explicit affirmation or denial.
   */
  public static evaluateResponse(utterance: string): {
    decision: 'approved' | 'denied' | 'unrecognized';
    confidence: number;
  } {
    const clean = utterance.toLowerCase().replace(/[.,!?:;"]/g, '').trim();

    const affirmatives = [
      /\b(yes|yeah|yep|confirm|confirmed|approve|approved|proceed|do it|sure|okay|ok|go ahead)\b/i,
    ];

    const negatives = [
      /\b(no|nope|cancel|cancelled|abort|aborted|stop|dont|deny|denied|nevermind|reject)\b/i,
    ];

    const isAffirmative = affirmatives.some(r => r.test(clean));
    const isNegative = negatives.some(r => r.test(clean));

    if (isAffirmative && !isNegative) {
      return { decision: 'approved', confidence: 0.99 };
    }

    if (isNegative && !isAffirmative) {
      return { decision: 'denied', confidence: 0.99 };
    }

    return { decision: 'unrecognized', confidence: 0 };
  }

  /**
   * Creates an asynchronous ConfirmationHandler compatible with Phase 7 PermissionEngine.
   */
  public createHandler(
    speakAloud: (prompt: string) => Promise<void> | void,
    timeoutMs = 30000
  ): ConfirmationHandler {
    return (request: ConfirmationRequest): Promise<boolean> => {
      return new Promise<boolean>((resolve) => {
        const spokenPrompt = VoiceConfirmationManager.formatSpokenPrompt(request);

        this.activeState = {
          activeRequest: request,
          spokenPrompt,
          createdAt: Date.now(),
          timeoutMs,
        };

        this.timeoutHandle = setTimeout(() => {
          if (this.pendingResolver) {
            this.clear();
            void speakAloud("Confirmation timed out. Action cancelled for your safety.");
            resolve(false);
          }
        }, timeoutMs);

        this.pendingResolver = resolve;
        void speakAloud(spokenPrompt);
      });
    };
  }

  /**
   * Ingests spoken utterance while confirmation is pending.
   */
  public processUtterance(utterance: string): {
    handled: boolean;
    approved?: boolean;
    verbalResponse?: string;
  } {
    if (!this.pendingResolver || !this.activeState) {
      return { handled: false };
    }

    const { decision } = VoiceConfirmationManager.evaluateResponse(utterance);

    if (decision === 'approved') {
      const resolver = this.pendingResolver;
      this.clear();
      resolver(true);
      return {
        handled: true,
        approved: true,
        verbalResponse: 'Confirmed. Executing action.',
      };
    }

    if (decision === 'denied') {
      const resolver = this.pendingResolver;
      this.clear();
      resolver(false);
      return {
        handled: true,
        approved: false,
        verbalResponse: 'Action cancelled.',
      };
    }

    return {
      handled: true,
      verbalResponse: "I didn't catch that clearly. Please say 'yes' to approve or 'no' to cancel.",
    };
  }

  public isPending(): boolean {
    return !!this.pendingResolver;
  }

  public getActiveState(): SpokenConfirmationState | undefined {
    return this.activeState;
  }

  public clear(): void {
    if (this.timeoutHandle) {
      clearTimeout(this.timeoutHandle);
      this.timeoutHandle = undefined;
    }
    this.pendingResolver = undefined;
    this.activeState = undefined;
  }
}
