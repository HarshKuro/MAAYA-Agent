/**
 * Safe URL/open-target validation and bounded typed-text memory.
 * Rejects dangerous URI schemes (javascript:, file:, data:, vbscript:) and control chars.
 */

const DANGEROUS_SCHEMES = /^(?:javascript|data|vbscript|file|ms-msdt|search-ms|cmd|powershell):/i;
const SAFE_HTTP = /^https?:\/\//i;
const BARE_DOMAIN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+(?::\d{2,5})?(?:\/[^\s]*)?$/i;

const KNOWN_TLDS = new Set([
  'com', 'org', 'net', 'io', 'ai', 'dev', 'app', 'co', 'edu', 'gov',
  'in', 'uk', 'de', 'fr', 'jp', 'ca', 'au', 'us', 'me', 'gg', 'tv',
  'xyz', 'info', 'biz', 'tech', 'cloud', 'run', 'sh', 'so', 'to',
]);

export function linkError(target: string): string | null {
  if (!target || !target.trim()) return 'Open target is empty.';
  if (/[\x00-\x1f\x7f]/.test(target)) return 'Open target contains control characters.';
  const trimmed = target.trim();
  if (DANGEROUS_SCHEMES.test(trimmed)) {
    return `Refused unsafe URI scheme in open target: ${trimmed.split(':')[0]}:`;
  }
  if (trimmed.includes('..') && (trimmed.includes('/') || trimmed.includes('\\'))) {
    return 'Refused path traversal in open target.';
  }
  return null;
}

export function extractInstantLink(phrase: string): string | null {
  const trimmed = phrase.trim();
  if (SAFE_HTTP.test(trimmed)) {
    return linkError(trimmed) ? null : trimmed;
  }
  if (BARE_DOMAIN.test(trimmed)) {
    const host = trimmed.split('/')[0].split(':')[0];
    const tld = host.split('.').pop()?.toLowerCase() ?? '';
    if (KNOWN_TLDS.has(tld)) {
      return `https://${trimmed}`;
    }
  }
  return null;
}

/**
 * Bounded in-memory ring of recently typed non-secret strings for undo/safety context.
 */
export class TypedTextMemory {
  private readonly items: Array<{ text: string; ts: number }> = [];
  private readonly maxItems: number;

  constructor(maxItems = 32) {
    this.maxItems = maxItems;
  }

  remember(text: string, isSecret = false): void {
    if (isSecret || !text) return;
    this.items.push({ text: text.slice(0, 200), ts: Date.now() });
    if (this.items.length > this.maxItems) {
      this.items.shift();
    }
  }

  recent(limit = 5): string[] {
    return this.items.slice(-limit).map((i) => i.text);
  }

  clear(): void {
    this.items.length = 0;
  }
}

export const sharedTypedTextMemory = new TypedTextMemory();
