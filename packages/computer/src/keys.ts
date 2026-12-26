/**
 * Cross-platform key normalization, chord parsing, and Win32 virtual-key mapping.
 * Inspired by Freefall (MIT License — see THIRD_PARTY_NOTICES.md).
 */

export type TargetPlatform = 'windows' | 'macos' | 'linux';

export const MODIFIERS = new Set(['cmd', 'control', 'alt', 'shift', 'meta', 'super']);

const KEY_ALIASES: Record<string, string> = {
  ctrl: 'control',
  ctl: 'control',
  command: 'cmd',
  win: 'meta',
  windows: 'meta',
  super: 'meta',
  opt: 'alt',
  option: 'alt',
  esc: 'escape',
  ret: 'return',
  enter: 'return',
  del: 'delete',
  bs: 'backspace',
  bksp: 'backspace',
  spc: 'space',
  spacebar: 'space',
  pgup: 'pageup',
  page_up: 'pageup',
  pgdn: 'pagedown',
  pgdown: 'pagedown',
  page_down: 'pagedown',
  ins: 'insert',
  caps: 'capslock',
  caps_lock: 'capslock',
  plus: '=',
  equal: '=',
  equals: '=',
  minus: '-',
  dash: '-',
  up_arrow: 'up',
  down_arrow: 'down',
  left_arrow: 'left',
  right_arrow: 'right',
};

const NAMED_KEYS = new Set([
  'return',
  'tab',
  'space',
  'backspace',
  'delete',
  'escape',
  'up',
  'down',
  'left',
  'right',
  'home',
  'end',
  'pageup',
  'pagedown',
  'insert',
  'capslock',
  'printscreen',
  'f1',
  'f2',
  'f3',
  'f4',
  'f5',
  'f6',
  'f7',
  'f8',
  'f9',
  'f10',
  'f11',
  'f12',
]);

export function resolvePlatform(platform?: string | null): TargetPlatform {
  const p = (platform || '').trim().toLowerCase();
  if (p === 'macos' || p === 'darwin' || p === 'mac') return 'macos';
  if (p === 'linux') return 'linux';
  if (p === 'windows' || p === 'win32' || p === 'win') return 'windows';
  if (process.platform === 'darwin') return 'macos';
  if (process.platform === 'linux') return 'linux';
  return 'windows';
}

export function normalizeKey(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase().replace(/^["']|["']$/g, '');
  if (!cleaned) return null;
  const mapped = KEY_ALIASES[cleaned] ?? cleaned;
  if (MODIFIERS.has(mapped) || NAMED_KEYS.has(mapped)) return mapped;
  if (mapped.length === 1 && mapped >= ' ' && mapped <= '~') return mapped;
  return null;
}

export function parseCombo(raw: string): string[] | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Support both "ctrl+shift+t" and "ctrl + t", preserving trailing literal "+"
  const parts: string[] = [];
  let buf = '';
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '+' && buf.trim().length > 0) {
      parts.push(buf.trim());
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (buf.trim().length > 0) parts.push(buf.trim());
  if (parts.length === 0 || parts.length > 5) return null;

  const out: string[] = [];
  for (const part of parts) {
    const k = normalizeKey(part);
    if (!k) return null;
    out.push(k);
  }
  return out;
}

export function formatCombo(keys: readonly string[]): string {
  return keys.join('+');
}

/**
 * Translate platform-agnostic primary shortcut modifier (`cmd` <-> `control`).
 */
export function adaptComboForPlatform(keys: readonly string[], platform?: TargetPlatform): string[] {
  const target = resolvePlatform(platform);
  return keys.map((k) => {
    if (target !== 'macos' && k === 'cmd') return 'control';
    if (target === 'macos' && k === 'meta') return 'cmd';
    return k;
  });
}

/**
 * Win32 Virtual-Key codes for native SendInput execution on Windows.
 */
export const WIN32_VK: Record<string, number> = {
  backspace: 0x08,
  tab: 0x09,
  return: 0x0d,
  shift: 0x10,
  control: 0x11,
  alt: 0x12,
  capslock: 0x14,
  escape: 0x1b,
  space: 0x20,
  pageup: 0x21,
  pagedown: 0x22,
  end: 0x23,
  home: 0x24,
  left: 0x25,
  up: 0x26,
  right: 0x27,
  down: 0x28,
  printscreen: 0x2c,
  insert: 0x2d,
  delete: 0x2e,
  meta: 0x5b,
  cmd: 0x11, // mapped to VK_CONTROL on Windows
  f1: 0x70,
  f2: 0x71,
  f3: 0x72,
  f4: 0x73,
  f5: 0x74,
  f6: 0x75,
  f7: 0x76,
  f8: 0x77,
  f9: 0x78,
  f10: 0x79,
  f11: 0x7a,
  f12: 0x7b,
  ';': 0xba,
  '=': 0xbb,
  ',': 0xbc,
  '-': 0xbd,
  '.': 0xbe,
  '/': 0xbf,
  '`': 0xc0,
  '[': 0xdb,
  '\\': 0xdc,
  ']': 0xdd,
  "'": 0xde,
};

export function toWin32VirtualKey(key: string): number | null {
  const norm = normalizeKey(key);
  if (!norm) return null;
  if (WIN32_VK[norm] !== undefined) return WIN32_VK[norm];
  if (norm.length === 1) {
    const code = norm.toUpperCase().charCodeAt(0);
    if ((code >= 0x30 && code <= 0x39) || (code >= 0x41 && code <= 0x5a)) {
      return code;
    }
  }
  return null;
}
