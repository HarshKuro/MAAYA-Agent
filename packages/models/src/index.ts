/**
 * MAAYA Model Provider Abstraction (Phase 2)
 */
export interface ModelMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ModelProvider {
  name: string;
  chatStream(messages: ModelMessage[]): AsyncIterable<string>;
}
