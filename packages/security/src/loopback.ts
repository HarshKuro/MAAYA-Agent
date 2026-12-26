/**
 * Loopback-only network guard, constant-time bearer token auth, and
 * Protocol v1 HMAC-SHA256 owner_proof verification.
 */

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost']);

export function isLoopbackHost(host: string): boolean {
  return LOOPBACK_HOSTS.has(host.trim().toLowerCase());
}

export function assertLoopbackHost(host: string, allowRemote = false): void {
  if (allowRemote) return;
  if (!isLoopbackHost(host)) {
    throw new Error(`SecurityViolation: Local service must bind to loopback (127.0.0.1 / ::1), refused '${host}'.`);
  }
}

export function generateAuthToken(bytes = 32): string {
  return randomBytes(bytes).toString('hex');
}

export function verifyBearerToken(expected: string, provided?: string | null): boolean {
  if (!expected || !provided) return false;
  const clean = provided.startsWith('Bearer ') ? provided.slice(7).trim() : provided.trim();
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(clean, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function computeOwnerProof(ownerToken: string, nonce: string): string {
  return createHmac('sha256', ownerToken)
    .update(`maaya owner app\n${nonce}`)
    .digest('hex');
}

export function verifyOwnerProof(ownerToken: string, nonce: string, proof: string): boolean {
  if (!/^[A-Za-z0-9]{32,128}$/.test(nonce) || !/^[0-9a-f]{64}$/.test(proof)) {
    return false;
  }
  const expected = computeOwnerProof(ownerToken, nonce);
  return timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(proof, 'utf8'));
}
