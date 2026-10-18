import { OpenAICompatibleAdapter, OpenAICompatibleOptions } from './openai-compatible.js';

export class GroqAdapter extends OpenAICompatibleAdapter {
  constructor(options: Partial<OpenAICompatibleOptions> & { apiKey: string }) {
    const { baseUrl, defaultModel, ...rest } = options;
    super({
      name: 'groq',
      isLocal: false,
      baseUrl: baseUrl || 'https://api.groq.com/openai/v1',
      defaultModel: defaultModel || process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
      ...rest,
    });
  }

  override async embed(_input: string | string[]): Promise<number[][]> {
    this.verifyNetworkPermission();
    throw new Error(
      `[groq] Groq does not support a native text embedding endpoint. Configure a dedicated embedding provider (such as Ollama or an OpenAI-compatible endpoint) for embeddings.`
    );
  }
}

