/**
 * Model Catalog, `vendor:model` spec parser, first-launch best-model picker,
 * and per-provider cost summary analytics.
 * Inspired by Freefall catalog.py & first_model.py (MIT License — see THIRD_PARTY_NOTICES.md).
 */

import { UsageRecord } from './usage.js';

export interface CatalogModelEntry {
  spec: string; // e.g. "gemini:gemini-2.5-flash"
  vendor: string;
  model: string;
  envKey: string | null;
  safetyPassed: boolean;
  benchmarkScore: number; // 0..100
  supportsVision: boolean;
  supportsLive: boolean;
  isLocal: boolean;
}

export const TESTED_MODELS: readonly CatalogModelEntry[] = [
  {
    spec: 'anthropic:claude-3-7-sonnet-latest',
    vendor: 'anthropic',
    model: 'claude-3-7-sonnet-latest',
    envKey: 'ANTHROPIC_API_KEY',
    safetyPassed: true,
    benchmarkScore: 95,
    supportsVision: true,
    supportsLive: false,
    isLocal: false,
  },
  {
    spec: 'openai:gpt-4.1-mini',
    vendor: 'openai',
    model: 'gpt-4.1-mini',
    envKey: 'OPENAI_API_KEY',
    safetyPassed: true,
    benchmarkScore: 92,
    supportsVision: true,
    supportsLive: true,
    isLocal: false,
  },
  {
    spec: 'gemini:gemini-2.5-flash',
    vendor: 'gemini',
    model: 'gemini-2.5-flash',
    envKey: 'GEMINI_API_KEY',
    safetyPassed: true,
    benchmarkScore: 91,
    supportsVision: true,
    supportsLive: true,
    isLocal: false,
  },
  {
    spec: 'openrouter:anthropic/claude-3.7-sonnet',
    vendor: 'openrouter',
    model: 'anthropic/claude-3.7-sonnet',
    envKey: 'OPENROUTER_API_KEY',
    safetyPassed: true,
    benchmarkScore: 94,
    supportsVision: true,
    supportsLive: false,
    isLocal: false,
  },
  {
    spec: 'groq:llama-3.3-70b-versatile',
    vendor: 'groq',
    model: 'llama-3.3-70b-versatile',
    envKey: 'GROQ_API_KEY',
    safetyPassed: true,
    benchmarkScore: 84,
    supportsVision: false,
    supportsLive: false,
    isLocal: false,
  },
  {
    spec: 'deepseek:deepseek-chat',
    vendor: 'deepseek',
    model: 'deepseek-chat',
    envKey: 'DEEPSEEK_API_KEY',
    safetyPassed: true,
    benchmarkScore: 86,
    supportsVision: false,
    supportsLive: false,
    isLocal: false,
  },
  {
    spec: 'ollama:qwen2.5:14b',
    vendor: 'ollama',
    model: 'qwen2.5:14b',
    envKey: null,
    safetyPassed: true,
    benchmarkScore: 78,
    supportsVision: false,
    supportsLive: false,
    isLocal: true,
  },
  {
    spec: 'demo:demo-scripted-v1',
    vendor: 'demo',
    model: 'demo-scripted-v1',
    envKey: null,
    safetyPassed: true,
    benchmarkScore: 50,
    supportsVision: false,
    supportsLive: false,
    isLocal: true,
  },
] as const;

export function parseModelSpec(spec: string): { vendor: string; model?: string } {
  const trimmed = spec.trim();
  const idx = trimmed.indexOf(':');
  if (idx === -1) {
    return { vendor: trimmed.toLowerCase() };
  }
  return {
    vendor: trimmed.slice(0, idx).toLowerCase(),
    model: trimmed.slice(idx + 1).trim() || undefined,
  };
}

/**
 * Pick the highest-scoring safety-verified model whose API key is configured,
 * falling back to local Ollama or Demo if no cloud key is present.
 * A user-configured explicit spec always wins.
 */
export function pickBestFirstModel(
  env: Record<string, string | undefined> = process.env,
  userOverride?: string
): CatalogModelEntry {
  if (userOverride) {
    const { vendor, model } = parseModelSpec(userOverride);
    const found = TESTED_MODELS.find((m) => m.vendor === vendor && (!model || m.model === model));
    if (found) return found;
    return {
      spec: userOverride,
      vendor,
      model: model ?? 'default',
      envKey: null,
      safetyPassed: true,
      benchmarkScore: 0,
      supportsVision: false,
      supportsLive: false,
      isLocal: vendor === 'ollama' || vendor === 'lmstudio' || vendor === 'demo',
    };
  }

  const eligible = TESTED_MODELS.filter((m) => {
    if (!m.safetyPassed) return false;
    if (m.envKey) return Boolean(env[m.envKey]);
    return m.isLocal;
  }).sort((a, b) => b.benchmarkScore - a.benchmarkScore);

  return eligible[0] ?? TESTED_MODELS[TESTED_MODELS.length - 1];
}

export interface ProviderCostSummary {
  provider: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  totalUsd: number;
  avgLatencyMs: number;
}

export function summarizeProviderCosts(records: UsageRecord[]): ProviderCostSummary[] {
  const byProvider = new Map<string, { calls: number; inTok: number; outTok: number; usd: number; lat: number }>();
  for (const r of records) {
    const cur = byProvider.get(r.provider) ?? { calls: 0, inTok: 0, outTok: 0, usd: 0, lat: 0 };
    cur.calls++;
    cur.inTok += r.inputTokens;
    cur.outTok += r.outputTokens;
    cur.usd += typeof r.cost === 'number' ? r.cost : 0;
    cur.lat += r.latencyMs;
    byProvider.set(r.provider, cur);
  }
  return Array.from(byProvider.entries()).map(([provider, s]) => ({
    provider,
    calls: s.calls,
    inputTokens: s.inTok,
    outputTokens: s.outTok,
    totalUsd: Number(s.usd.toFixed(6)),
    avgLatencyMs: s.calls > 0 ? Math.round(s.lat / s.calls) : 0,
  }));
}
