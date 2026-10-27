import { ModelProvider, ProviderConfig } from './types.js';
import { CostCalculator, InMemoryUsageRecorder, UsageRecorder } from './usage.js';
import { OllamaAdapter } from './adapters/ollama.js';
import { LMStudioAdapter } from './adapters/lmstudio.js';
import { OpenRouterAdapter } from './adapters/openrouter.js';
import { GroqAdapter } from './adapters/groq.js';
import { OpenAICompatibleAdapter } from './adapters/openai-compatible.js';
import { SarvamAdapter } from './adapters/sarvam.js';
import { MockModelProvider } from './adapters/mock.js';


export class ModelProviderRegistry {
  private providers = new Map<string, ModelProvider>();
  private defaultProviderName: string;
  readonly usageRecorder: UsageRecorder;
  readonly costCalculator: CostCalculator;
  readonly networkMode: 'standard' | 'local-only';

  constructor(config: ProviderConfig = {}, usageRecorder?: UsageRecorder) {
    this.usageRecorder = usageRecorder || new InMemoryUsageRecorder();
    this.costCalculator = new CostCalculator(config.pricingTable);
    this.networkMode = config.networkMode || (process.env.NETWORK_MODE as 'standard' | 'local-only') || 'standard';
    this.defaultProviderName = config.defaultProvider || process.env.DEFAULT_PROVIDER || 'ollama';

    this.registerDefaults(config);
  }

  private registerDefaults(config: ProviderConfig): void {
    // 1. Ollama
    this.register(
      new OllamaAdapter({
        baseUrl: config.ollamaBaseUrl || process.env.OLLAMA_BASE_URL,
        usageRecorder: this.usageRecorder,
        costCalculator: this.costCalculator,
        networkMode: this.networkMode,
      })
    );

    // 2. LM Studio
    this.register(
      new LMStudioAdapter({
        baseUrl: config.lmStudioBaseUrl || process.env.LMSTUDIO_BASE_URL,
        usageRecorder: this.usageRecorder,
        costCalculator: this.costCalculator,
        networkMode: this.networkMode,
      })
    );

    // 3. OpenRouter
    const openRouterKey = config.openRouterApiKey || process.env.OPENROUTER_API_KEY;
    if (openRouterKey) {
      this.register(
        new OpenRouterAdapter({
          apiKey: openRouterKey,
          usageRecorder: this.usageRecorder,
          costCalculator: this.costCalculator,
          networkMode: this.networkMode,
        })
      );
    }

    // 4. Groq
    const groqKey = config.groqApiKey || process.env.GROQ_API_KEY;
    if (groqKey) {
      this.register(
        new GroqAdapter({
          apiKey: groqKey,
          usageRecorder: this.usageRecorder,
          costCalculator: this.costCalculator,
          networkMode: this.networkMode,
        })
      );
    }

    // 5. OpenAI Compatible
    const compatBaseUrl = config.openaiCompatibleBaseUrl || process.env.OPENAI_COMPATIBLE_BASE_URL;
    if (compatBaseUrl) {
      this.register(
        new OpenAICompatibleAdapter({
          baseUrl: compatBaseUrl,
          apiKey: config.openaiCompatibleApiKey || process.env.OPENAI_COMPATIBLE_API_KEY,
          usageRecorder: this.usageRecorder,
          costCalculator: this.costCalculator,
          networkMode: this.networkMode,
        })
      );
    }

    // 6. Sarvam AI
    const sarvamKey = config.sarvamApiKey || process.env.SARVAM_API_KEY;
    if (sarvamKey) {
      this.register(
        new SarvamAdapter({
          apiKey: sarvamKey,
          usageRecorder: this.usageRecorder,
          costCalculator: this.costCalculator,
          networkMode: this.networkMode,
        })
      );
    }

    // 7. Mock
    this.register(
      new MockModelProvider({
        usageRecorder: this.usageRecorder,
        costCalculator: this.costCalculator,
        networkMode: this.networkMode,
      }),
      'mock'
    );
  }

  register(provider: ModelProvider, alias?: string): void {
    this.providers.set(provider.name.toLowerCase(), provider);
    if (alias) {
      this.providers.set(alias.toLowerCase(), provider);
    }
  }

  get(name?: string): ModelProvider {
    const targetName = (name || this.defaultProviderName).toLowerCase();
    const provider = this.providers.get(targetName);

    if (!provider) {
      const available = Array.from(this.providers.keys()).join(', ');
      throw new Error(`Provider '${targetName}' not found or unconfigured. Configured providers: [${available}]`);
    }

    if (this.networkMode === 'local-only' && !provider.isLocal) {
      throw new Error(
        `Local-only mode is active (network.mode = "local-only"). Cloud provider '${provider.name}' is blocked.`
      );
    }

    return provider;
  }

  getDefault(): ModelProvider {
    return this.get(this.defaultProviderName);
  }

  setDefault(name: string): void {
    if (!this.providers.has(name.toLowerCase())) {
      throw new Error(`Cannot set unknown provider '${name}' as default.`);
    }
    this.defaultProviderName = name.toLowerCase();
  }

  getAll(): ModelProvider[] {
    return Array.from(this.providers.values());
  }

  has(name: string): boolean {
    return this.providers.has(name.toLowerCase());
  }
}

export function createModelProvider(config: ProviderConfig = {}, usageRecorder?: UsageRecorder): ModelProvider {
  const registry = new ModelProviderRegistry(config, usageRecorder);
  return registry.getDefault();
}
