/**
 * Sarvam AI Model Adapter
 *
 * Provides chat completions using Sarvam AI's flagship Indian language model:
 * sarvam-105b via OpenAI-compatible endpoint with `api-subscription-key` authentication.
 */

import { OpenAICompatibleAdapter, OpenAICompatibleOptions } from './openai-compatible.js';

export class SarvamAdapter extends OpenAICompatibleAdapter {
  constructor(options: Partial<OpenAICompatibleOptions> & { apiKey: string }) {
    const { baseUrl, defaultModel, headers, ...rest } = options;
    super({
      name: 'sarvam',
      isLocal: false,
      baseUrl: baseUrl || 'https://api.sarvam.ai/v1',
      defaultModel: defaultModel || process.env.SARVAM_MODEL || 'sarvam-105b',
      headers: {
        'api-subscription-key': options.apiKey,
        ...(headers || {}),
      },
      ...rest,
    });
  }

  override async chat(request: any): Promise<any> {
    return super.chat({
      ...request,
      maxTokens: request.maxTokens ?? 4096,
    });
  }

  override async *stream(request: any): AsyncIterable<any> {
    yield* super.stream({
      ...request,
      maxTokens: request.maxTokens ?? 4096,
    });
  }

  override async embed(_input: string | string[]): Promise<number[][]> {
    this.verifyNetworkPermission();
    throw new Error(
      `[sarvam] Sarvam AI text embedding should be configured via dedicated embedding models or Ollama/OpenAI-compatible endpoints.`
    );
  }
}
