/**
 * Line-command grammar, incremental streaming LineParser, and validation.
 * Executes one command per line as soon as its newline arrives.
 * Strips `<think>...</think>` blocks, bullets, numbering, backticks, fences, and smart quotes.
 * Inspired by Freefall (MIT License — see THIRD_PARTY_NOTICES.md).
 */

import {
  DRAW_VERBS,
  DRAW_ALIASES,
  DRAW_LIMITS,
  ELEMENT_DRAW_VERBS,
  DrawOptions,
  parseDrawOptions,
} from './draw.js';
import { ElementTable, UIElement, elementDescribe, quoteString } from './elements.js';
import { MODIFIERS, normalizeKey, parseCombo } from './keys.js';
import { linkError } from './links.js';

export const ELEMENT_VERBS = new Set(['el_press', 'el_type', 'el_focus']);
export const MUTATING_VERBS = new Set([
  'click',
  'double',
  'drag',
  'type',
  'press',
  'hold',
  'scroll',
  'open',
  'copy',
  'el_press',
  'el_type',
  'el_focus',
]);
export const POINTER_VERBS = new Set(['move', 'click', 'double', 'drag', 'scroll', 'inspect']);
export const SHOW_VERBS = new Set(['point_at', 'el_point', ...DRAW_VERBS]);
export const ELEMENT_REF_VERBS = new Set([...ELEMENT_VERBS, 'el_point', ...ELEMENT_DRAW_VERBS]);
export const COORD_VERBS = new Set([...POINTER_VERBS, 'point_at', 'circle', 'arrow', 'highlight', 'copy']);
export const GUIDE_VERBS = new Set(['say', 'done', 'note', 'task', 'wait', 'inspect', ...SHOW_VERBS]);

export const MAX_WAIT_MS = 10_000;
export const MIN_COPY_PX = 8;
export const MAX_TYPE_CHARS = 2_000;
export const MAX_ACT_LINES = 12;
export const MAX_POINT_CHARS = 200;
export const MAX_OPEN_CHARS = 200;
export const MAX_LABEL_CHARS = 120;
export const MAX_ELEMENT_ID = 100_000;
export const MAX_STROKES_PER_TURN = 6;
export const MAX_STROKE_POINTS = 40;

const VERB_ALIASES: Record<string, string> = {
  doubleclick: 'double',
  double_click: 'double',
  dblclick: 'double',
  rightclick: 'click',
  right_click: 'click',
  mouse_move: 'move',
  hover: 'move',
  key: 'press',
  hotkey: 'press',
  keypress: 'press',
  sleep: 'wait',
  finish: 'done',
  write: 'type',
  ...DRAW_ALIASES,
};

const ALL_VERBS = new Set([
  'move',
  'click',
  'double',
  'drag',
  'scroll',
  'type',
  'press',
  'hold',
  'release',
  'wait',
  'inspect',
  'say',
  'done',
  'task',
  'note',
  'point',
  'focus',
  'open',
  'ink',
  'copy',
  ...DRAW_VERBS,
]);

export interface ParsedCommand {
  kind: 'command';
  verb: string;
  args: Record<string, unknown>;
  raw: string;
  index: number;
  source?: string;
}

export interface RejectedCommand {
  kind: 'rejected';
  raw: string;
  reason: string;
  index: number;
}

export type ParseResult = ParsedCommand | RejectedCommand;

export function commandElement(cmd: ParsedCommand): UIElement | undefined {
  if (!ELEMENT_REF_VERBS.has(cmd.verb)) return undefined;
  return cmd.args.element as UIElement | undefined;
}

export function describeCommand(cmd: ParsedCommand): string {
  const el = commandElement(cmd);
  if (el) {
    return `${cmd.raw} (${elementDescribe(el)})`;
  }
  return cmd.raw;
}

function normalizeSmartQuotes(text: string): string {
  return text
    .replace(/[“”„]/g, '"')
    .replace(/[‘’]/g, "'");
}

export function unquoteString(text: string): string {
  const s = text.trim();
  if (s.length >= 2 && s[0] === s[s.length - 1] && (s[0] === '"' || s[0] === "'")) {
    const inner = s.slice(1, -1);
    let out = '';
    for (let i = 0; i < inner.length; i++) {
      if (inner[i] === '\\' && i + 1 < inner.length) {
        const nxt = inner[i + 1];
        if (nxt === 'n') out += '\n';
        else if (nxt === 't') out += '\t';
        else if (nxt === '"') out += '"';
        else if (nxt === "'") out += "'";
        else if (nxt === '\\') out += '\\';
        else out += '\\' + nxt;
        i++;
      } else {
        out += inner[i];
      }
    }
    return out;
  }
  return s;
}

function extractQuotedAndRest(input: string): { quoted: string | null; before: string; after: string } {
  const match = input.match(/"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'/);
  if (!match || match.index === undefined) {
    return { quoted: null, before: input.trim(), after: '' };
  }
  const raw = match[0];
  const before = input.slice(0, match.index).trim();
  const after = input.slice(match.index + raw.length).trim();
  return { quoted: unquoteString(raw), before, after };
}

function parseNums(tokens: string[]): number[] | null {
  const nums: number[] = [];
  for (const t of tokens) {
    const cleaned = t.replace(/,/g, '');
    if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
    const n = Number(cleaned);
    if (!Number.isFinite(n)) return null;
    nums.push(Math.round(n));
  }
  return nums;
}

function cleanLine(raw: string): string {
  let s = normalizeSmartQuotes(raw.trim());
  // Strip markdown bullets, numbering, and wrapping backticks
  s = s.replace(/^(?:[-*•>]+\s*|\d+[.)]\s+)/, '');
  if (s.startsWith('`') && s.endsWith('`') && s.length >= 2) {
    s = s.slice(1, -1).trim();
  }
  // Convert function-call style click(10, 20) -> click 10 20
  const fnStyle = s.match(/^([a-zA-Z_]+)\((.*)\)$/);
  if (fnStyle) {
    const v = fnStyle[1].toLowerCase();
    const mapped = VERB_ALIASES[v] ?? v;
    if (ALL_VERBS.has(mapped)) {
      s = `${fnStyle[1]} ${fnStyle[2].replace(/,/g, ' ')}`;
    }
  }
  return s.trim();
}

export interface ParseOptions {
  elements?: ElementTable;
  index?: number;
}

export function parseLine(rawLine: string, opts: ParseOptions = {}): ParseResult | null {
  const idx = opts.index ?? 0;
  const cleaned = cleanLine(rawLine);
  if (!cleaned || cleaned.startsWith('```') || cleaned.startsWith('#')) {
    return null;
  }

  const spaceIdx = cleaned.search(/\s/);
  const rawVerb = (spaceIdx === -1 ? cleaned : cleaned.slice(0, spaceIdx)).toLowerCase();
  let rest = spaceIdx === -1 ? '' : cleaned.slice(spaceIdx + 1).trim();

  let verb = VERB_ALIASES[rawVerb] ?? rawVerb;
  const isRightClickAlias = rawVerb === 'rightclick' || rawVerb === 'right_click';

  if (verb === 'ink') {
    const subSpace = rest.search(/\s/);
    const subRaw = (subSpace === -1 ? rest : rest.slice(0, subSpace)).toLowerCase();
    const subVerb = DRAW_ALIASES[subRaw] ?? subRaw;
    if (!DRAW_VERBS.has(subVerb)) {
      return { kind: 'rejected', raw: cleaned, reason: `Unknown ink verb: ${subRaw}`, index: idx };
    }
    verb = subVerb;
    rest = subSpace === -1 ? '' : rest.slice(subSpace + 1).trim();
  }

  if (!ALL_VERBS.has(verb)) {
    return null; // Prose line, ignored
  }

  const ok = (v: string, args: Record<string, unknown>, rawStr = cleaned): ParsedCommand => ({
    kind: 'command',
    verb: v,
    args,
    raw: rawStr,
    index: idx,
  });

  const reject = (reason: string): RejectedCommand => ({
    kind: 'rejected',
    raw: cleaned,
    reason,
    index: idx,
  });

  const resolveEl = (elId: number): UIElement | RejectedCommand => {
    if (!opts.elements) {
      return reject(`Element #${elId} referenced without an active element table`);
    }
    if (elId < 0 || elId > MAX_ELEMENT_ID) {
      return reject(`Element id #${elId} out of range`);
    }
    const el = opts.elements.get(elId);
    if (!el) return reject(`Element #${elId} not found in current element table`);
    return el;
  };

  // Element-targeted click/press/focus/type
  const elMatch = rest.match(/^#(\d{1,6})\b(.*)$/s);
  if (elMatch && (verb === 'press' || verb === 'click' || verb === 'focus' || verb === 'type')) {
    const elId = Number(elMatch[1]);
    const tail = elMatch[2].trim();
    const el = resolveEl(elId);
    if ('kind' in el) return el;

    if (verb === 'press' || verb === 'click') {
      return ok('el_press', { elementId: elId, element: el }, `press #${elId}`);
    }
    if (verb === 'focus') {
      return ok('el_focus', { elementId: elId, element: el }, `focus #${elId}`);
    }
    if (verb === 'type') {
      const text = unquoteString(tail);
      if (!text) return reject('type #N requires text');
      if (text.length > MAX_TYPE_CHARS) return reject(`type exceeds ${MAX_TYPE_CHARS} characters`);
      return ok('el_type', { elementId: elId, element: el, text }, `type #${elId} ${quoteString(text)}`);
    }
  }

  // Drawing verbs
  if (DRAW_VERBS.has(verb)) {
    return parseDrawCommand(verb, rest, cleaned, idx, opts.elements);
  }

  switch (verb) {
    case 'move': {
      const nums = parseNums(rest.split(/[\s,]+/).filter(Boolean));
      if (!nums || nums.length !== 2) return reject('move expects X Y');
      return ok('move', { x: nums[0], y: nums[1] });
    }
    case 'click': {
      const tokens = rest.replace(/,/g, ' ').split(/\s+/).filter(Boolean);
      if (tokens.length < 2) return reject('click expects X Y [left|right|middle] [xN]');
      const xy = parseNums(tokens.slice(0, 2));
      if (!xy) return reject('click coordinates must be numbers');
      let button: 'left' | 'right' | 'middle' = isRightClickAlias ? 'right' : 'left';
      let count = 1;
      for (const tok of tokens.slice(2)) {
        const lower = tok.toLowerCase();
        if (lower === 'left' || lower === 'right' || lower === 'middle') {
          button = lower;
        } else if (/^x([1-3])$/.test(lower)) {
          count = Number(lower.slice(1));
        } else {
          return reject(`Invalid click modifier: ${tok}`);
        }
      }
      return ok('click', { x: xy[0], y: xy[1], button, count });
    }
    case 'double': {
      const nums = parseNums(rest.split(/[\s,]+/).filter(Boolean));
      if (!nums || nums.length !== 2) return reject('double expects X Y');
      return ok('double', { x: nums[0], y: nums[1], button: 'left', count: 2 });
    }
    case 'drag': {
      const nums = parseNums(rest.split(/[\s,]+/).filter(Boolean));
      if (!nums || nums.length !== 4) return reject('drag expects X1 Y1 X2 Y2');
      return ok('drag', { x1: nums[0], y1: nums[1], x2: nums[2], y2: nums[3] });
    }
    case 'scroll': {
      const nums = parseNums(rest.split(/[\s,]+/).filter(Boolean));
      if (!nums || nums.length !== 4) return reject('scroll expects X Y DX DY');
      return ok('scroll', { x: nums[0], y: nums[1], dx: nums[2], dy: nums[3] });
    }
    case 'inspect':
    case 'copy': {
      const nums = parseNums(rest.split(/[\s,]+/).filter(Boolean));
      if (!nums || nums.length !== 4) return reject(`${verb} expects X Y W H`);
      if (verb === 'copy' && (nums[2] < MIN_COPY_PX || nums[3] < MIN_COPY_PX)) {
        return reject(`copy region must be at least ${MIN_COPY_PX}x${MIN_COPY_PX}px`);
      }
      return ok(verb, { x: nums[0], y: nums[1], width: nums[2], height: nums[3] });
    }
    case 'type': {
      const text = unquoteString(rest);
      if (!text) return reject('type requires text');
      if (text.length > MAX_TYPE_CHARS) return reject(`type exceeds ${MAX_TYPE_CHARS} characters`);
      return ok('type', { text }, `type ${quoteString(text)}`);
    }
    case 'press': {
      const keys = parseCombo(rest);
      if (!keys) return reject(`Invalid key combo: ${rest}`);
      return ok('press', { keys });
    }
    case 'hold':
    case 'release': {
      const tokens = rest.toLowerCase().split(/\s+/).filter(Boolean);
      if (tokens[0] === 'mouse') {
        const btn = tokens[1] || 'left';
        if (btn !== 'left' && btn !== 'right' && btn !== 'middle') {
          return reject(`Invalid mouse button: ${btn}`);
        }
        return ok(verb, { target: 'mouse', button: btn });
      }
      const key = normalizeKey(rest);
      if (!key) return reject(`Invalid key for ${verb}: ${rest}`);
      if (verb === 'hold' && !MODIFIERS.has(key) && key.length !== 1) {
        return ok(verb, { target: 'key', key });
      }
      return ok(verb, { target: 'key', key });
    }
    case 'wait': {
      const ms = Number(rest.replace(/ms$/i, '').trim());
      if (!Number.isFinite(ms) || ms < 0 || ms > MAX_WAIT_MS) {
        return reject(`wait must be between 0 and ${MAX_WAIT_MS} ms`);
      }
      return ok('wait', { ms: Math.round(ms) });
    }
    case 'say':
    case 'done':
    case 'note': {
      const text = unquoteString(rest);
      if (!text && verb !== 'done') return reject(`${verb} requires text`);
      return ok(verb, { text });
    }
    case 'open': {
      const target = unquoteString(rest);
      if (!target) return reject('open requires a target app, folder, or URL');
      if (target.length > MAX_OPEN_CHARS) return reject(`open target exceeds ${MAX_OPEN_CHARS} characters`);
      const err = linkError(target);
      if (err) return reject(err);
      return ok('open', { target }, `open ${quoteString(target)}`);
    }
    case 'task': {
      const m = rest.match(/^(add|activate|dismiss|done)\s+(.+)$/i);
      if (!m) return reject('task expects: add "...", activate ID, dismiss ID, or done ID');
      const action = m[1].toLowerCase();
      const val = unquoteString(m[2]);
      return ok('task', { action, value: val });
    }
    case 'point': {
      // point #N ["label"] | point X Y ["label"] | point "Click the Apply button"
      const elM = rest.match(/^#(\d{1,6})\b(.*)$/s);
      if (elM) {
        const elId = Number(elM[1]);
        const el = resolveEl(elId);
        if ('kind' in el) return el;
        const { quoted } = extractQuotedAndRest(elM[2]);
        return ok('el_point', {
          elementId: elId,
          element: el,
          label: quoted ? quoted.slice(0, MAX_LABEL_CHARS) : undefined,
        });
      }
      const { quoted, before } = extractQuotedAndRest(rest);
      if (before) {
        const nums = parseNums(before.split(/[\s,]+/).filter(Boolean));
        if (nums && nums.length === 2) {
          return ok('point_at', {
            x: nums[0],
            y: nums[1],
            label: quoted ? quoted.slice(0, MAX_LABEL_CHARS) : undefined,
          });
        }
      }
      const desc = quoted ?? unquoteString(rest);
      if (!desc) return reject('point requires coordinates, #N, or a description');
      if (desc.length > MAX_POINT_CHARS) return reject(`point description exceeds ${MAX_POINT_CHARS} characters`);
      return ok('point', { description: desc });
    }
    default:
      return reject(`Unsupported verb: ${verb}`);
  }
}

function parseDrawCommand(
  verb: string,
  rest: string,
  raw: string,
  index: number,
  elements?: ElementTable
): ParseResult {
  const ok = (args: Record<string, unknown>): ParsedCommand => ({
    kind: 'command',
    verb,
    args,
    raw,
    index,
  });
  const reject = (reason: string): RejectedCommand => ({
    kind: 'rejected',
    raw,
    reason,
    index,
  });

  if (verb === 'clear') {
    return ok({});
  }

  const { quoted, before, after } = extractQuotedAndRest(rest);
  const rawTokens = [...before.split(/[\s,]+/), ...after.split(/[\s,]+/)].filter(Boolean);
  const { options, remaining } = parseDrawOptions(rawTokens);

  const attachOptions = (args: Record<string, unknown>, opts: DrawOptions) => ({
    ...args,
    ...(Object.keys(opts).length > 0 ? { options: opts } : {}),
  });

  // Check #N element anchor
  if (remaining.length > 0 && /^#\d{1,6}$/.test(remaining[0])) {
    if (!ELEMENT_DRAW_VERBS.has(verb)) {
      return reject(`${verb} does not support #N element targeting`);
    }
    const elId = Number(remaining[0].slice(1));
    if (!elements) return reject(`Element #${elId} referenced without an active element table`);
    const el = elements.get(elId);
    if (!el) return reject(`Element #${elId} not found`);
    return ok(attachOptions({ elementId: elId, element: el, text: quoted ?? undefined }, options));
  }

  if (verb === 'erase') {
    if (options.id) return ok(attachOptions({ targetId: options.id }, options));
    const nums = parseNums(remaining);
    if (nums && nums.length === 4) {
      return ok(attachOptions({ x: nums[0], y: nums[1], width: nums[2], height: nums[3] }, options));
    }
    return reject('erase expects @id or X Y W H');
  }

  if (verb === 'answer') {
    if (!quoted) return reject('answer requires quoted markdown text');
    if (quoted.length > DRAW_LIMITS.maxAnswerChars) {
      return reject(`answer exceeds ${DRAW_LIMITS.maxAnswerChars} characters`);
    }
    const nums = remaining.length === 2 ? parseNums(remaining) : null;
    return ok(
      attachOptions(
        { text: quoted, ...(nums ? { x: nums[0], y: nums[1] } : {}) },
        options
      )
    );
  }

  const nums = parseNums(remaining);
  if (!nums) return reject(`${verb} received invalid numeric arguments`);

  switch (verb) {
    case 'box':
    case 'highlight':
    case 'ellipse':
      if (nums.length !== 4) return reject(`${verb} expects X Y W H`);
      return ok(attachOptions({ x: nums[0], y: nums[1], width: nums[2], height: nums[3], label: quoted ?? undefined }, options));
    case 'circle':
      if (nums.length !== 3) return reject('circle expects X Y R');
      return ok(attachOptions({ x: nums[0], y: nums[1], radius: nums[2], label: quoted ?? undefined }, options));
    case 'line':
    case 'arrow':
      if (nums.length !== 4) return reject(`${verb} expects X1 Y1 X2 Y2`);
      return ok(attachOptions({ x1: nums[0], y1: nums[1], x2: nums[2], y2: nums[3], label: quoted ?? undefined }, options));
    case 'step':
      if (nums.length !== 3 || nums[0] < 1 || nums[0] > 99) return reject('step expects K (1-99) X Y');
      return ok(attachOptions({ step: nums[0], x: nums[1], y: nums[2], label: quoted ?? undefined }, options));
    case 'label':
    case 'card':
    case 'text': {
      if (nums.length !== 2 || !quoted) return reject(`${verb} expects X Y "text"`);
      const maxLen = verb === 'card' ? DRAW_LIMITS.maxCardChars : DRAW_LIMITS.maxLabelChars;
      if (quoted.length > maxLen) return reject(`${verb} text exceeds ${maxLen} characters`);
      return ok(attachOptions({ x: nums[0], y: nums[1], text: quoted }, options));
    }
    case 'stroke':
      if (nums.length < 4 || nums.length % 2 !== 0 || nums.length / 2 > DRAW_LIMITS.maxStrokePoints) {
        return reject(`stroke expects 2..${DRAW_LIMITS.maxStrokePoints} coordinate pairs`);
      }
      return ok(attachOptions({ points: nums }, options));
    case 'pen':
    case 'marker':
      if (nums.length < 4 || nums.length % 2 !== 0 || (nums.length - 2) / 2 > DRAW_LIMITS.maxInkMoves) {
        return reject(`${verb} expects X Y followed by 1..${DRAW_LIMITS.maxInkMoves} DX DY moves`);
      }
      return ok(attachOptions({ x: nums[0], y: nums[1], deltas: nums.slice(2) }, options));
    default:
      return reject(`Unsupported draw verb: ${verb}`);
  }
}

/**
 * Incremental line parser for streamed LLM output.
 * Buffers partial chunks, strips `<think>...</think>` reasoning blocks,
 * and emits parsed commands immediately when each newline arrives.
 */
export class LineParser {
  private buffer = '';
  private inThink = false;
  private commandIndex = 0;
  readonly prose: string[] = [];
  readonly elements?: ElementTable;

  constructor(elements?: ElementTable) {
    this.elements = elements;
  }

  feed(chunk: string): ParseResult[] {
    this.buffer += chunk;
    const results: ParseResult[] = [];

    while (true) {
      if (this.inThink) {
        const endIdx = this.buffer.indexOf('</think>');
        if (endIdx === -1) {
          // Keep tail in case `</think>` spans chunks
          if (this.buffer.length > 16) {
            this.buffer = this.buffer.slice(-16);
          }
          break;
        }
        this.buffer = this.buffer.slice(endIdx + '</think>'.length);
        this.inThink = false;
      }

      const thinkIdx = this.buffer.indexOf('<think>');
      const nlIdx = this.buffer.indexOf('\n');

      if (thinkIdx !== -1 && (nlIdx === -1 || thinkIdx < nlIdx)) {
        const before = this.buffer.slice(0, thinkIdx);
        if (before.trim()) {
          const parsed = this.parseSingle(before);
          if (parsed) results.push(parsed);
        }
        this.buffer = this.buffer.slice(thinkIdx + '<think>'.length);
        this.inThink = true;
        continue;
      }

      if (nlIdx === -1) break;

      const line = this.buffer.slice(0, nlIdx);
      this.buffer = this.buffer.slice(nlIdx + 1);
      const parsed = this.parseSingle(line);
      if (parsed) results.push(parsed);
    }

    return results;
  }

  flush(): ParseResult[] {
    if (this.inThink || !this.buffer.trim()) {
      this.buffer = '';
      return [];
    }
    const line = this.buffer;
    this.buffer = '';
    const parsed = this.parseSingle(line);
    return parsed ? [parsed] : [];
  }

  private parseSingle(line: string): ParseResult | null {
    const trimmed = line.trim();
    if (!trimmed) return null;
    const res = parseLine(trimmed, { elements: this.elements, index: this.commandIndex });
    if (res === null) {
      this.prose.push(trimmed);
      return null;
    }
    this.commandIndex++;
    return res;
  }
}
