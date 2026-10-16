import { EventEmitter } from 'node:events';
import { Mode } from './mode.js';
import { NormalizedUserMessage } from './message.js';

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: Date;
  mode: Mode;
}

export interface Session {
  id: string;
  mode: Mode;
  createdAt: Date;
  updatedAt: Date;
  history: ChatMessage[];
  metadata: Record<string, unknown>;
}

export interface ModeChangeEvent {
  sessionId: string;
  previousMode: Mode;
  newMode: Mode;
  timestamp: Date;
}

export class SessionManager extends EventEmitter {
  private sessions = new Map<string, Session>();

  createSession(mode: Mode = 'work', id?: string): Session {
    const sessionId = id || `sess_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const session: Session = {
      id: sessionId,
      mode,
      createdAt: new Date(),
      updatedAt: new Date(),
      history: [],
      metadata: {},
    };
    this.sessions.set(sessionId, session);
    return session;
  }

  getSession(sessionId: string): Session | undefined {
    return this.sessions.get(sessionId);
  }

  getOrCreateSession(sessionId: string, defaultMode: Mode = 'work'): Session {
    let session = this.sessions.get(sessionId);
    if (!session) {
      session = this.createSession(defaultMode, sessionId);
    }
    return session;
  }

  setMode(sessionId: string, newMode: Mode): Session {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Session not found: ${sessionId}`);
    }

    if (session.mode !== newMode) {
      const previousMode = session.mode;
      session.mode = newMode;
      session.updatedAt = new Date();

      const event: ModeChangeEvent = {
        sessionId,
        previousMode,
        newMode,
        timestamp: new Date(),
      };
      this.emit('modeChanged', event);
    }

    return session;
  }

  addMessage(sessionId: string, message: ChatMessage): void {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.history.push(message);
      session.updatedAt = new Date();
    }
  }
}
