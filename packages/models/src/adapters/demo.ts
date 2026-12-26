/**
 * Keyless offline Demo provider.
 * Runs completely locally with zero API key and zero network traffic.
 * Safe by design: only allowed in `dry-run` and `guide` control modes.
 */

import { ChatRequest, ChatResponse, ChatStreamChunk } from '../types.js';
import { BaseAdapter } from './base.js';

export class DemoModelAdapter extends BaseAdapter {
  readonly name = 'demo';
  readonly isLocal = true;
  defaultModel = 'demo-scripted-v1';

  async chat(request: ChatRequest): Promise<ChatResponse> {
    const lastUser = [...request.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
    const lower = lastUser.toLowerCase();
    let content: string;

    if (lower.includes('scroll')) {
      content = 'say "Demo dry-run: scrolling down for you."\nscroll 640 360 0 360\ndone "Scrolled down in demo mode"';
    } else if (lower.includes('guide') || lower.includes('show') || lower.includes('where')) {
      content = 'say "Demo guide: highlighting the center of the screen."\ncircle 640 360 60 "Demo Target" color=cyan\ndone "Highlighted target"';
    } else if (lower.includes('notepad') || lower.includes('open')) {
      content = 'say "Demo dry-run: would open Notepad and type hello."\nopen "Notepad"\ntype "hello"\ndone "Completed demo dry-run"';
    } else {
      content = 'say "MAAYA Demo mode is active with no API key required. Running a safe dry-run."\npoint 640 360 "Demo focus"\ndone "Demo turn complete"';
    }

    const inputTokens = this.estimateTokens(lastUser);
    const outputTokens = this.estimateTokens(content);
    await this.recordUsage({
      model: this.defaultModel,
      inputTokens,
      outputTokens,
      tokenCountType: 'estimated',
      latencyMs: 2,
      mode: request.mode,
      sessionId: request.sessionId,
    });

    return {
      content,
      model: this.defaultModel,
      usage: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens },
    };
  }

  async *stream(request: ChatRequest): AsyncIterable<ChatStreamChunk> {
    const res = await this.chat(request);
    for (const line of res.content.split('\n')) {
      yield { delta: line + '\n', done: false };
    }
    yield { delta: '', done: true };
  }

  async embed(input: string | string[]): Promise<number[][]> {
    const arr = Array.isArray(input) ? input : [input];
    return arr.map(() => new Array(16).fill(0.1));
  }
}
