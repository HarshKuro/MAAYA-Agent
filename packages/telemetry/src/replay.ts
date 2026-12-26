/**
 * Replay analyzer for Six Clocks JSONL telemetry logs.
 * Computes median and p95 latency across all six stages and renders a clean table.
 */

import { existsSync, readFileSync } from 'node:fs';
import { SixClocksSample } from './clocks.js';

export interface LatencyStats {
  count: number;
  medianMs: number;
  p95Ms: number;
}

export interface SixClocksSummary {
  runs: number;
  successRate: number;
  observation: LatencyStats;
  transport: LatencyStats;
  inference: LatencyStats;
  dispatch: LatencyStats;
  appResponse: LatencyStats;
  feedback: LatencyStats;
  total: LatencyStats;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

function stats(values: number[]): LatencyStats {
  return {
    count: values.length,
    medianMs: percentile(values, 50),
    p95Ms: percentile(values, 95),
  };
}

export function loadRunLog(filePath: string): SixClocksSample[] {
  if (!existsSync(filePath)) return [];
  const lines = readFileSync(filePath, 'utf8').split(/\r?\n/).filter(Boolean);
  const out: SixClocksSample[] = [];
  for (const line of lines) {
    try {
      out.push(JSON.parse(line));
    } catch {
      // Skip corrupt JSONL line
    }
  }
  return out;
}

export function summarizeSixClocks(samples: SixClocksSample[]): SixClocksSummary {
  const okCount = samples.filter((s) => s.ok).length;
  return {
    runs: samples.length,
    successRate: samples.length > 0 ? Math.round((okCount / samples.length) * 1000) / 10 : 0,
    observation: stats(samples.map((s) => s.observationMs)),
    transport: stats(samples.map((s) => s.transportMs)),
    inference: stats(samples.map((s) => s.inferenceMs)),
    dispatch: stats(samples.map((s) => s.dispatchMs)),
    appResponse: stats(samples.map((s) => s.appResponseMs)),
    feedback: stats(samples.map((s) => s.feedbackMs)),
    total: stats(samples.map((s) => s.totalMs)),
  };
}

export function formatReplayTable(samples: SixClocksSample[]): string {
  const s = summarizeSixClocks(samples);
  const rows = [
    ['Stage', 'Median (ms)', 'p95 (ms)'],
    ['Observation', String(s.observation.medianMs), String(s.observation.p95Ms)],
    ['Transport', String(s.transport.medianMs), String(s.transport.p95Ms)],
    ['Inference', String(s.inference.medianMs), String(s.inference.p95Ms)],
    ['Dispatch', String(s.dispatch.medianMs), String(s.dispatch.p95Ms)],
    ['App Response', String(s.appResponse.medianMs), String(s.appResponse.p95Ms)],
    ['Feedback', String(s.feedback.medianMs), String(s.feedback.p95Ms)],
    ['Total', String(s.total.medianMs), String(s.total.p95Ms)],
  ];
  return [
    `MAAYA Six Clocks Replay (${s.runs} actions, ${s.successRate}% ok)`,
    ...rows.map((r) => `  ${r[0].padEnd(14)} ${r[1].padStart(12)} ${r[2].padStart(10)}`),
  ].join('\n');
}
