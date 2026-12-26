/**
 * Protocol v1 JSON envelopes and binary media frame codec (`>BdI`, 13-byte header).
 * Compatible with Freefall protocol/freefall-protocol.v1.json (MIT License).
 */

export const PROTOCOL_VERSION = 1;
export const MEDIA_HEADER_BYTES = 13;

export const MEDIA_KINDS = {
  SCREEN_FRAME: 1,
  AUDIO_IN: 2,
  VOICE_OUT: 3,
} as const;

export type MediaKind = (typeof MEDIA_KINDS)[keyof typeof MEDIA_KINDS];

export interface ProtocolEnvelope<T = Record<string, unknown>> {
  type: string;
  id?: string;
  session?: string | null;
  ts?: number;
  data: T;
}

export function encodeMediaFrame(kind: MediaKind, tsSeconds: number, seq: number, payload: Buffer): Buffer {
  const header = Buffer.alloc(MEDIA_HEADER_BYTES);
  header.writeUInt8(kind, 0);
  header.writeDoubleBE(tsSeconds, 1);
  header.writeUInt32BE(seq >>> 0, 9);
  return Buffer.concat([header, payload]);
}

export function decodeMediaFrame(frame: Buffer): {
  kind: MediaKind;
  ts: number;
  seq: number;
  payload: Buffer;
} {
  if (frame.length < MEDIA_HEADER_BYTES) {
    throw new Error(`Invalid media frame: expected at least ${MEDIA_HEADER_BYTES} bytes, got ${frame.length}`);
  }
  const kind = frame.readUInt8(0) as MediaKind;
  const ts = frame.readDoubleBE(1);
  const seq = frame.readUInt32BE(9);
  const payload = frame.subarray(MEDIA_HEADER_BYTES);
  return { kind, ts, seq, payload };
}

export function createBrainEnvelope<T>(type: string, session: string, data: T, id?: string): ProtocolEnvelope<T> {
  return {
    type,
    id: id ?? `env_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    session,
    ts: Date.now() / 1000,
    data,
  };
}
