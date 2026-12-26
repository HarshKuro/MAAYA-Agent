/**
 * Benchmark harness (`maaya bench`) and Doctor diagnostics (`maaya doctor --ping`).
 */

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { ModelProviderRegistry, pickBestFirstModel } from '@maaya/models';
import { FakeFrameSource, ScreenCapturer } from '@maaya/screen';

export interface BenchResult {
  suite: 'capture' | 'provider' | 'live';
  iterations: number;
  medianMs: number;
  p95Ms: number;
  droppedAudioChunks?: number;
}

function calcLatency(latencies: number[]): { medianMs: number; p95Ms: number } {
  const sorted = [...latencies].sort((a, b) => a - b);
  const med = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const p95 = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)] ?? 0;
  return { medianMs: Math.round(med * 100) / 100, p95Ms: Math.round(p95 * 100) / 100 };
}

export async function runCaptureBenchmark(iterations = 20): Promise<BenchResult> {
  const samples = Array.from({ length: iterations }, (_, i) => ({
    width: 1280,
    height: 720,
    jpegBytes: Buffer.alloc(1024, i % 255),
    activeApp: 'BenchApp',
  }));
  const cap = new ScreenCapturer(new FakeFrameSource(samples));
  const times: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const t0 = performance.now();
    await cap.captureOnce(1000 + i * 50);
    times.push(performance.now() - t0);
  }
  return { suite: 'capture', iterations, ...calcLatency(times) };
}

export async function runProviderBenchmark(providerSpec = 'demo', iterations = 5): Promise<BenchResult> {
  const reg = new ModelProviderRegistry();
  const provider = reg.get(providerSpec);
  const times: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const t0 = performance.now();
    await provider.chat({ messages: [{ role: 'user', content: 'scroll down' }] });
    times.push(performance.now() - t0);
  }
  return { suite: 'provider', iterations, ...calcLatency(times) };
}

export interface DoctorReport {
  platform: string;
  nodeVersion: string;
  detectedKeyNames: string[]; // NEVER key values!
  recommendedModel: string;
  configuredProviders: string[];
  pingResults: Array<{ spec: string; ok: boolean; latencyMs: number; error?: string }>;
  problems: string[];
  ready: boolean;
}

const KNOWN_KEY_VARS = [
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'OPENROUTER_API_KEY',
  'GROQ_API_KEY',
  'DEEPSEEK_API_KEY',
  'SARVAM_API_KEY',
  'VERCEL_AI_GATEWAY_API_KEY',
];

export async function runDoctorDiagnostics(options: {
  ping?: boolean;
  pingSpec?: string;
  readinessPath?: string;
  env?: Record<string, string | undefined>;
} = {}): Promise<DoctorReport> {
  const env = options.env ?? process.env;
  const detectedKeyNames = KNOWN_KEY_VARS.filter((k) => Boolean(env[k]));
  const recommended = pickBestFirstModel(env);
  const reg = new ModelProviderRegistry();
  const configuredProviders = reg.getAll().map((p) => p.name);
  const pingResults: DoctorReport['pingResults'] = [];
  const problems: string[] = [];

  if (options.ping) {
    const specs = options.pingSpec ? [options.pingSpec] : ['demo'];
    for (const spec of specs) {
      const t0 = performance.now();
      try {
        const provider = reg.get(spec);
        const res = await provider.chat({
          messages: [{ role: 'user', content: 'Reply with OK' }],
          maxTokens: 20,
        });
        const ok = Boolean(res.content && res.content.trim().length > 0);
        pingResults.push({
          spec,
          ok,
          latencyMs: Math.round(performance.now() - t0),
          ...(ok ? {} : { error: 'Inconclusive: model returned empty text within 20 tokens' }),
        });
        if (!ok) problems.push(`Ping failed for ${spec}: empty response`);
      } catch (err: any) {
        pingResults.push({
          spec,
          ok: false,
          latencyMs: Math.round(performance.now() - t0),
          error: err?.message || String(err),
        });
        problems.push(`Ping failed for ${spec}: ${err?.message || err}`);
      }
    }
  }

  const report: DoctorReport = {
    platform: process.platform,
    nodeVersion: process.version,
    detectedKeyNames,
    recommendedModel: recommended.spec,
    configuredProviders,
    pingResults,
    problems,
    ready: problems.length === 0,
  };

  if (options.readinessPath) {
    mkdirSync(dirname(options.readinessPath), { recursive: true });
    writeFileSync(options.readinessPath, JSON.stringify(report, null, 2), 'utf8');
  }

  return report;
}
