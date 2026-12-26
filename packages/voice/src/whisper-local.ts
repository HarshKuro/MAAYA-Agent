/**
 * Local loopback-only Whisper STT provider & checksum-verified model downloader.
 * Security invariants (matching Freefall "Voice stays on this machine"):
 * 1. Sends audio ONLY to literal loopback (127.0.0.1 or ::1).
 * 2. Refuses HTTP redirects (`redirect: 'error'`).
 * 3. Sends NO API keys.
 * 4. Refuses Live mode while local-only voice is active.
 */

import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync, unlinkSync } from 'node:fs';
import { dirname } from 'node:path';
import { SpeechToText, SttOptions, SttResult } from './types.js';

export function assertLiteralLoopbackUrl(rawUrl: string): URL {
  const url = new URL(rawUrl);
  const host = url.hostname.toLowerCase();
  if (host !== '127.0.0.1' && host !== '[::1]' && host !== '::1') {
    throw new Error(
      `SecurityViolation: whisper-local only allows literal loopback (127.0.0.1 or ::1), refused '${url.hostname}'.`
    );
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`SecurityViolation: unsupported protocol '${url.protocol}' for whisper-local.`);
  }
  return url;
}

export class WhisperLocalSttProvider implements SpeechToText {
  readonly id = 'whisper-local';
  readonly name = 'whisper-local';
  readonly baseUrl: string;
  readonly defaultLanguage: string;

  constructor(options: { baseUrl?: string; language?: string } = {}) {
    const urlStr = options.baseUrl || process.env.MAAYA_WHISPER_LOCAL_BASE_URL || 'http://127.0.0.1:8178/v1';
    assertLiteralLoopbackUrl(urlStr);
    this.baseUrl = urlStr.replace(/\/$/, '');
    this.defaultLanguage = options.language || 'auto';
  }

  assertLiveModeDisallowed(): void {
    throw new Error(
      'LocalVoicePolicy: Live mode cannot be started while whisper-local is active because Live streams microphone audio to a cloud model.'
    );
  }

  async transcribe(audio: Buffer | Uint8Array | AsyncIterable<Uint8Array>, options?: SttOptions): Promise<SttResult> {
    assertLiteralLoopbackUrl(this.baseUrl);
    let audioBuffer: Buffer;
    if (Buffer.isBuffer(audio)) {
      audioBuffer = audio;
    } else if (audio instanceof Uint8Array) {
      audioBuffer = Buffer.from(audio);
    } else {
      const chunks: Buffer[] = [];
      for await (const c of audio) chunks.push(Buffer.from(c));
      audioBuffer = Buffer.concat(chunks);
    }
    if (!audioBuffer || audioBuffer.length === 0) {
      return { text: '', confidence: 0, language: options?.language ?? this.defaultLanguage };
    }

    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(audioBuffer)], { type: 'audio/wav' }), 'clip.wav');
    const lang = options?.language || this.defaultLanguage;
    if (lang && lang !== 'auto') {
      form.append('language', lang);
    }

    const res = await fetch(`${this.baseUrl}/audio/transcriptions`, {
      method: 'POST',
      body: form,
      redirect: 'error', // Never follow redirects off loopback
    });

    if (!res.ok) {
      throw new Error(`whisper-local error (${res.status}): ${await res.text()}`);
    }
    const data: any = await res.json();
    return {
      text: String(data.text || '').trim(),
      confidence: 0.95,
      language: lang,
    };
  }
}

export function computeBufferSha256(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

export function verifyFileSha256(filePath: string, expectedHex: string): boolean {
  if (!existsSync(filePath)) return false;
  const actual = computeBufferSha256(readFileSync(filePath));
  return actual.toLowerCase() === expectedHex.trim().toLowerCase();
}

export interface LocalModelSpec {
  id: string;
  url: string;
  sha256: string;
  sizeBytes?: number;
}

export class LocalModelDownloader {
  async downloadVerified(spec: LocalModelSpec, destPath: string): Promise<{ ok: boolean; path: string; sha256: string }> {
    if (existsSync(destPath) && verifyFileSha256(destPath, spec.sha256)) {
      return { ok: true, path: destPath, sha256: spec.sha256 };
    }
    mkdirSync(dirname(destPath), { recursive: true });
    const res = await fetch(spec.url);
    if (!res.ok || !res.body) {
      throw new Error(`Model download failed (${res.status}) for ${spec.id}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const actual = computeBufferSha256(buf);
    if (actual.toLowerCase() !== spec.sha256.toLowerCase()) {
      if (existsSync(destPath)) unlinkSync(destPath);
      throw new Error(`Checksum mismatch for ${spec.id}: expected ${spec.sha256}, got ${actual}`);
    }
    await new Promise<void>((resolve, reject) => {
      const ws = createWriteStream(destPath);
      ws.on('finish', resolve);
      ws.on('error', reject);
      ws.end(buf);
    });
    return { ok: true, path: destPath, sha256: actual };
  }
}
