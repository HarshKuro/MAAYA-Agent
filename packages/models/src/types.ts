export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatRequest {
  messages: ChatMessage[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  mode?: string;
  sessionId?: string;
  taskType?: 'chat' | 'embedding' | 'router' | 'critic' | string;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface ChatResponse {
  content: string;
  model: string;
  usage?: TokenUsage;
}

export interface ChatStreamChunk {
  delta: string;
  done: boolean;
  usage?: TokenUsage;
}

export interface ModelProvider {
  name: string;
  isLocal: boolean;
  defaultModel: string;
  chat(request: ChatRequest): Promise<ChatResponse>;
  stream(request: ChatRequest): AsyncIterable<ChatStreamChunk>;
  embed(input: string | string[]): Promise<number[][]>;
}

export interface ProviderConfig {
  defaultProvider?: string;
  networkMode?: 'standard' | 'local-only';
  openRouterApiKey?: string;
  groqApiKey?: string;
  ollamaBaseUrl?: string;
  lmStudioBaseUrl?: string;
  openaiCompatibleBaseUrl?: string;
  openaiCompatibleApiKey?: string;
  sarvamApiKey?: string;
  pricingTable?: Record<string, { promptPerMillion: number; completionPerMillion: number }>;
}

