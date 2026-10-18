import { OpenAICompatibleAdapter, OpenAICompatibleOptions } from './openai-compatible.js';

export class LMStudioAdapter extends OpenAICompatibleAdapter {
  constructor(options: Partial<OpenAICompatibleOptions> = {}) {
    const { baseUrl, apiKey, defaultModel, ...rest } = options;
    super({
      name: 'lmstudio',
      isLocal: true,
      baseUrl: baseUrl || 'http://127.0.0.1:1234/v1',
      apiKey: apiKey || 'not-needed',
      defaultModel: defaultModel || 'local-model',
      ...rest,
    });
  }
}

