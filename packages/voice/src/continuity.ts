/**
 * @file packages/voice/src/continuity.ts
 * Manages seamless bidirectional session state handoff between text and voice interfaces.
 */

import type { MaayaCore, Mode, Session, ChatMessage } from '@maaya/core';
import type { VoiceProvider } from './types.js';
import { VoiceSessionAdapter, type VoiceSessionAdapterOptions } from './adapter.js';

export interface SessionHandoffSummary {
  sessionId: string;
  mode: Mode;
  messageCount: number;
  lastUserMessage?: string;
  lastAssistantMessage?: string;
  transferredAt: Date;
  metadata: Record<string, unknown>;
}

export interface TransitionToVoiceOptions extends Omit<VoiceSessionAdapterOptions, 'core' | 'provider' | 'sessionId'> {
  sessionId: string;
  provider: VoiceProvider;
  greeting?: boolean;
}

export class SessionContinuityManager {
  constructor(private readonly core: MaayaCore) {}

  /**
   * Transitions an existing text session into an active voice session.
   * Preserves session history, active mode, memory attachments, and metadata.
   */
  public transitionTextToVoice(
    options: TransitionToVoiceOptions
  ): {
    adapter: VoiceSessionAdapter;
    summary: SessionHandoffSummary;
  } {
    const existingSession = this.core.getSession(options.sessionId);
    const session = existingSession || this.core.createSession(options.initialMode || 'work', options.sessionId);

    // Create adapter bound to the exact same Core session
    const adapter = new VoiceSessionAdapter({
      ...options,
      core: this.core,
      sessionId: session.id,
      provider: options.provider,
      initialMode: session.mode,
    });

    const summary = this.extractSummary(session);

    return { adapter, summary };
  }

  /**
   * Transitions an active voice session back to a text session.
   * Returns the verified session state with all spoken exchanges preserved.
   */
  public transitionVoiceToText(adapter: VoiceSessionAdapter): {
    session: Session;
    summary: SessionHandoffSummary;
  } {
    const session = adapter.getSession();
    const summary = this.extractSummary(session);

    return { session, summary };
  }

  /**
   * Extracts a structured continuity summary of the session.
   */
  public extractSummary(session: Session): SessionHandoffSummary {
    const history = session.history || [];
    let lastUserMessage: string | undefined;
    let lastAssistantMessage: string | undefined;

    for (let i = history.length - 1; i >= 0; i--) {
      const msg = history[i];
      if (!lastAssistantMessage && msg.role === 'assistant') {
        lastAssistantMessage = msg.content;
      }
      if (!lastUserMessage && msg.role === 'user') {
        lastUserMessage = msg.content;
      }
      if (lastUserMessage && lastAssistantMessage) break;
    }

    return {
      sessionId: session.id,
      mode: session.mode,
      messageCount: history.length,
      lastUserMessage,
      lastAssistantMessage,
      transferredAt: new Date(),
      metadata: { ...session.metadata },
    };
  }

  /**
   * Generates a conversational spoken catchup greeting when resuming a session in voice mode.
   */
  public generateCatchupPhrase(summary: SessionHandoffSummary): string {
    if (summary.messageCount === 0) {
      return `Starting fresh in ${summary.mode} mode. What are we working on?`;
    }

    const modeName = summary.mode;
    if (summary.lastUserMessage) {
      const snippet = summary.lastUserMessage.slice(0, 40);
      return `Resuming your ${modeName} session. Earlier you asked about "${snippet}". How can I help next?`;
    }

    return `Resuming your ${modeName} session with ${summary.messageCount} previous exchanges. Ready when you are.`;
  }
}
