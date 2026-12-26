/**
 * Instant commands: ~1ms no-LLM command matcher.
 * Matched phrases become ordinary command lines that flow through the exact same
 * SafetyGate, PermissionEngine, and ControlMode as model-generated commands.
 * Inspired by Freefall (MIT License — see THIRD_PARTY_NOTICES.md).
 */

import { MAX_TYPE_CHARS } from './commands.js';
import { quoteString } from './elements.js';
import { TargetPlatform, parseCombo, resolvePlatform } from './keys.js';
import { extractInstantLink, linkError } from './links.js';

export const REPEAT_WINDOW_MS = 15_000;
export const NOTCH_PX = 120;
export const DEFAULT_NOTCHES = 3;
export const MAX_NOTCHES = 30;
export const MAX_INSTANT_OPEN_CHARS = 60;
export const PAGE_FRACTION = 0.85;
export const MAX_PAGES = 10;

const TASKY = /\b(and|then|in|into|on|onto|to|with|for|from|at|about|after|before|until|so|that|which|if)\b|[,;:!?]/i;
const POLITE_PREFIX = /^(?:please\s+|hey\s+maaya[,\s]+|maaya[,\s]+|can you\s+|could you\s+)+/i;
const PLEASE_SUFFIX = /\s+please[.!]*$/i;

const SCROLL_RE = /^scroll\s+(up|down)(?:\s+(?:by\s+)?(\d{1,3})(?:\s+(?:times|notches|steps|lines))?|\s+(a\s+(?:little\s+)?bit|a\s+little|a\s+lot|more))?$/i;
const NUM_MAP: Record<string, number> = { a: 1, one: 1, '1': 1, two: 2, three: 3, four: 4, five: 5 };
const PAGE_SCROLL_RE = /^(?:scroll|go|move)\s+(up|down)\s+(?:by\s+)?(?:(half)\s+(?:a\s+|of\s+a\s+)?|(a|one|two|three|four|five|\d{1,2})\s+(?:full\s+|whole\s+|entire\s+)?)(?:page|screen)s?$/i;
const PAGE_KEY_RE = /^page\s+(up|down)$/i;
const ANOTHER_PAGE_RE = /^(?:another|one\s+more|next)\s+(?:full\s+)?(?:page|screen)$|^another(?:\s+one)?$/i;
const TAB_RE = /^(?:(?:go|switch)\s+to\s+)?(?:the\s+)?(next|previous|prev)\s+tab$/i;
const ZOOM_RE = /^zoom\s+(in|out)$/i;
const CLICK_RE = /^(?:(double|right)[\s-]+)?click(?:\s+(?:here|there|it|that))?$/i;
const REPEAT_RE = /^(?:(again|once\s+more|one\s+more\s+time|keep\s+going|keep\s+scrolling|scroll\s+more|more)|((?:a\s+)?(?:little|tiny|bit|wee)(?:\s+bit)?\s+more))$/i;

const SHORTCUT_PATTERNS: Array<{ name: 'find' | 'back' | 'forward' | 'reload' | 'new_tab' | 'undo'; re: RegExp; browserOnly: boolean }> = [
  {
    name: 'find',
    browserOnly: true,
    re: /^(?:find|find\s+(?:on|in)\s+(?:this\s+|the\s+)?page|(?:open|show)\s+(?:the\s+)?find(?:\s+bar)?|search\s+(?:on\s+)?(?:this|the)\s+page|abr[ea]\s+(?:la\s+)?barra\s+de\s+b[uú]squeda|buscar\s+en\s+(?:la|esta)\s+p[aá]gina)$/i,
  },
  {
    name: 'back',
    browserOnly: true,
    re: /^(?:(?:go\s+)?back|go\s+back\s+a\s+page|(?:ir\s+)?atr[aá]s|vuelve\s+atr[aá]s|volver(?:\s+atr[aá]s)?|regresar)$/i,
  },
  {
    name: 'forward',
    browserOnly: true,
    re: /^(?:go\s+forward|(?:ir\s+)?adelante|avanzar)$/i,
  },
  {
    name: 'reload',
    browserOnly: true,
    re: /^(?:(?:reload|refresh)(?:\s+(?:the|this)\s+page)?|(?:recarga|recargar|actualiza|actualizar)(?:\s+(?:la|esta)\s+p[aá]gina)?)$/i,
  },
  {
    name: 'new_tab',
    browserOnly: true,
    re: /^(?:(?:open\s+)?(?:a\s+)?new\s+tab|(?:abr[ea]\s+)?(?:una\s+)?nueva\s+pesta[nñ]a)$/i,
  },
  {
    name: 'undo',
    browserOnly: false,
    re: /^(?:undo(?:\s+(?:that|it|this))?|deshac(?:er|e)(?:\s+eso)?)$/i,
  },
];

const BROWSER_NAMES = new Set([
  'chrome', 'msedge', 'edge', 'arc', 'orion', 'zen', 'zen browser', 'duckduckgo',
  'librewolf', 'tor browser', 'mullvad browser', 'waterfox', 'floorp', 'vivaldi',
  'sigmaos', 'dia', 'comet', 'thorium', 'yandex', 'whale', 'epiphany', 'gnome web',
]);

const BROWSER_FAMILY = /^(?:google\s+chrome|chromium|microsoft\s+edge|mozilla\s+firefox|firefox|safari|brave(?:\s+browser)?|opera)(?:\s.*)?$/i;

export function isBrowserApp(app?: string | null): boolean {
  if (!app) return false;
  const norm = app.trim().toLowerCase().replace(/\.exe$/, '').trim();
  return BROWSER_NAMES.has(norm) || BROWSER_FAMILY.test(norm);
}

export interface InstantContext {
  pointerX?: number;
  pointerY?: number;
  frameWidth?: number;
  frameHeight?: number;
  activeApp?: string | null;
  platform?: TargetPlatform;
  lastScroll?: { dx: number; dy: number; ts: number } | null;
  nowMs?: number;
}

export interface InstantMatch {
  kind: 'open' | 'scroll' | 'press' | 'click' | 'type' | 'repeat';
  lines: string[];
  scrollDelta?: { dx: number; dy: number };
}

function shortcutKeys(name: 'find' | 'back' | 'forward' | 'reload' | 'new_tab' | 'undo', platform: TargetPlatform): string[] {
  const mac = platform === 'macos';
  if (name === 'back') return mac ? ['cmd', '['] : ['alt', 'left'];
  if (name === 'forward') return mac ? ['cmd', ']'] : ['alt', 'right'];
  const key = { find: 'f', reload: 'r', new_tab: 't', undo: 'z' }[name];
  return [mac ? 'cmd' : 'control', key];
}

export function matchInstantCommand(rawPhrase: string, ctx: InstantContext = {}): InstantMatch | null {
  let phrase = rawPhrase.trim().replace(/[.!?]+$/, '').trim();
  phrase = phrase.replace(POLITE_PREFIX, '').replace(PLEASE_SUFFIX, '').trim();
  if (!phrase) return null;

  const platform = resolvePlatform(ctx.platform);
  const px = Math.round(ctx.pointerX ?? Math.round((ctx.frameWidth ?? 1280) / 2));
  const py = Math.round(ctx.pointerY ?? Math.round((ctx.frameHeight ?? 720) / 2));
  const frameH = ctx.frameHeight ?? 720;
  const now = ctx.nowMs ?? Date.now();

  // 1. Repeat scroll ("again", "a little more", "another page")
  const repM = phrase.match(REPEAT_RE);
  if (repM && ctx.lastScroll && now - ctx.lastScroll.ts <= REPEAT_WINDOW_MS) {
    const scale = repM[2] ? 0.5 : 1.0;
    const dx = Math.round(ctx.lastScroll.dx * scale);
    const dy = Math.round(ctx.lastScroll.dy * scale);
    return {
      kind: 'repeat',
      lines: [`scroll ${px} ${py} ${dx} ${dy}`],
      scrollDelta: { dx, dy },
    };
  }

  if (ANOTHER_PAGE_RE.test(phrase)) {
    if (ctx.lastScroll && now - ctx.lastScroll.ts <= REPEAT_WINDOW_MS) {
      return {
        kind: 'repeat',
        lines: [`scroll ${px} ${py} ${ctx.lastScroll.dx} ${ctx.lastScroll.dy}`],
        scrollDelta: { dx: ctx.lastScroll.dx, dy: ctx.lastScroll.dy },
      };
    }
    const dy = Math.round(frameH * PAGE_FRACTION);
    return {
      kind: 'scroll',
      lines: [`scroll ${px} ${py} 0 ${dy}`],
      scrollDelta: { dx: 0, dy },
    };
  }

  // 2. Page scroll
  const pageM = phrase.match(PAGE_SCROLL_RE);
  if (pageM) {
    const dir = pageM[1].toLowerCase() === 'up' ? -1 : 1;
    const pages = pageM[2]
      ? 0.5
      : Math.min(MAX_PAGES, NUM_MAP[pageM[3].toLowerCase()] ?? Number(pageM[3]));
    const dy = Math.round(dir * pages * frameH * PAGE_FRACTION);
    return { kind: 'scroll', lines: [`scroll ${px} ${py} 0 ${dy}`], scrollDelta: { dx: 0, dy } };
  }

  const pageKeyM = phrase.match(PAGE_KEY_RE);
  if (pageKeyM) {
    const dir = pageKeyM[1].toLowerCase() === 'up' ? -1 : 1;
    const dy = Math.round(dir * frameH * PAGE_FRACTION);
    return { kind: 'scroll', lines: [`scroll ${px} ${py} 0 ${dy}`], scrollDelta: { dx: 0, dy } };
  }

  // 3. Notch scroll
  const scrollM = phrase.match(SCROLL_RE);
  if (scrollM) {
    const dir = scrollM[1].toLowerCase() === 'up' ? -1 : 1;
    let notches = DEFAULT_NOTCHES;
    if (scrollM[2]) {
      notches = Math.max(1, Math.min(MAX_NOTCHES, Number(scrollM[2])));
    } else if (scrollM[3]) {
      const qual = scrollM[3].toLowerCase();
      notches = qual.includes('lot') ? 8 : qual.includes('little') || qual.includes('bit') ? 2 : DEFAULT_NOTCHES;
    }
    const dy = dir * notches * NOTCH_PX;
    return { kind: 'scroll', lines: [`scroll ${px} ${py} 0 ${dy}`], scrollDelta: { dx: 0, dy } };
  }

  // 4. Tabs
  const tabM = phrase.match(TAB_RE);
  if (tabM) {
    const isNext = tabM[1].toLowerCase() === 'next';
    const combo = isNext ? 'control+tab' : 'control+shift+tab';
    return { kind: 'press', lines: [`press ${combo}`] };
  }

  // 5. Zoom
  const zoomM = phrase.match(ZOOM_RE);
  if (zoomM) {
    const mod = platform === 'macos' ? 'cmd' : 'control';
    const key = zoomM[1].toLowerCase() === 'in' ? '=' : '-';
    return { kind: 'press', lines: [`press ${mod}+${key}`] };
  }

  // 6. Browser / global shortcuts (English + Spanish)
  for (const sc of SHORTCUT_PATTERNS) {
    if (sc.re.test(phrase)) {
      if (sc.browserOnly && !isBrowserApp(ctx.activeApp)) {
        return null;
      }
      const keys = shortcutKeys(sc.name, platform);
      return { kind: 'press', lines: [`press ${keys.join('+')}`] };
    }
  }

  // 7. Click at current pointer
  const clickM = phrase.match(CLICK_RE);
  if (clickM) {
    const mod = (clickM[1] || '').toLowerCase();
    if (mod === 'double') return { kind: 'click', lines: [`double ${px} ${py}`] };
    if (mod === 'right') return { kind: 'click', lines: [`click ${px} ${py} right`] };
    return { kind: 'click', lines: [`click ${px} ${py}`] };
  }

  // 8. Press key chord
  const pressM = phrase.match(/^press\s+(.+)$/i);
  if (pressM) {
    const keys = parseCombo(pressM[1].replace(/\s+/g, '+'));
    if (keys) {
      return { kind: 'press', lines: [`press ${keys.join('+')}`] };
    }
  }

  // 9. Type literal text ("type hello world")
  const typeM = phrase.match(/^type\s+(.+)$/i);
  if (typeM) {
    const text = typeM[1].trim();
    // Reject task-like phrases ("type a reply to Anna")
    if (!/^(?:a|an|the)\s+(?:reply|message|email|note|letter)\b/i.test(text) && text.length <= MAX_TYPE_CHARS) {
      return { kind: 'type', lines: [`type ${quoteString(text)}`] };
    }
  }

  // 10. Open app, folder, or URL ("open Notepad", "open github.com")
  const openM = phrase.match(/^(?:open|launch|start)\s+(.+)$/i);
  if (openM) {
    const targetRaw = openM[1].trim();
    const link = extractInstantLink(targetRaw);
    if (link) {
      return { kind: 'open', lines: [`open ${quoteString(link)}`] };
    }
    if (!TASKY.test(targetRaw) && targetRaw.length <= MAX_INSTANT_OPEN_CHARS && !linkError(targetRaw)) {
      return { kind: 'open', lines: [`open ${quoteString(targetRaw)}`] };
    }
  }

  return null;
}
