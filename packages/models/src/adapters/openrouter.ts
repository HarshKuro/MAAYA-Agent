import { OpenAICompatibleAdapter, OpenAICompatibleOptions } from './openai-compatible.js';

export class OpenRouterAdapter extends OpenAICompatibleAdapter {
  constructor(options: Partial<OpenAICompatibleOptions> & { apiKey: string }) {
    const { baseUrl, defaultModel, defaultEmbeddingModel, headers, ...rest } = options;
    super({
      name: 'openrouter',
      isLocal: false,
      baseUrl: baseUrl || 'https://openrouter.ai/api/v1',
      defaultModel: defaultModel || 'meta-llama/llama-3.3-70b-instruct',
      defaultEmbeddingModel: defaultEmbeddingModel || 'openai/text-embedding-3-small',
      headers: {
        'HTTP-Referer': 'https://github.com/maaya-system/maaya',
        'X-Title': 'MAAYA Personal AI Operating Agent',
        ...(headers || {}),
      },
      ...rest,
    });
  }
}
