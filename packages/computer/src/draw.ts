/**
 * Drawing and Guide overlay command grammar.
 * Supports box, circle, ellipse, line, arrow, stroke, step, label, card,
 * text, pen, marker, erase, clear, answer, and `ink <verb>` prefix.
 * Enforces protocol v1 limits (12/turn, 24/10s, 8 kept, 2 answer cards/turn).
 */

export const DRAW_VERBS = new Set([
  'box',
  'highlight',
  'circle',
  'ellipse',
  'line',
  'arrow',
  'stroke',
  'step',
  'label',
  'card',
  'text',
  'pen',
  'marker',
  'erase',
  'clear',
  'answer',
]);

export const DRAW_ALIASES: Record<string, string> = {
  rect: 'box',
  rectangle: 'box',
  outline: 'box',
  badge: 'step',
  callout: 'card',
  freehand: 'stroke',
  highlighter: 'marker',
};

export const ELEMENT_DRAW_VERBS = new Set([
  'box',
  'highlight',
  'circle',
  'ellipse',
  'arrow',
  'step',
  'label',
  'card',
  'answer',
]);

export const DRAW_COLORS = new Set([
  'red', 'orange', 'yellow', 'green', 'mint', 'teal', 'cyan',
  'blue', 'indigo', 'purple', 'pink', 'brown', 'gray', 'white', 'black',
]);

export const DRAW_LIMITS = {
  maxLinesPerTurn: 12,
  maxLinesPer10s: 24,
  maxKept: 8,
  maxAnswerCardsPerTurn: 2,
  maxOnScreen: 24,
  maxLabelChars: 120,
  maxCardChars: 600,
  maxAnswerChars: 4000,
  maxStrokePoints: 48,
  maxInkMoves: 64,
} as const;

export interface DrawOptions {
  id?: string;
  color?: string;
  keep?: boolean;
  icon?: string;
  width?: number;
  speed?: string | number;
  straight?: boolean;
}

export interface DrawLimitState {
  turnCount: number;
  turnAnswers: number;
  recentTimestamps: number[];
  keptIds: Set<string>;
}

export function createDrawLimitState(): DrawLimitState {
  return {
    turnCount: 0,
    turnAnswers: 0,
    recentTimestamps: [],
    keptIds: new Set(),
  };
}

export function resetTurnDrawLimits(state: DrawLimitState): void {
  state.turnCount = 0;
  state.turnAnswers = 0;
}

export function checkAndRecordDrawLimit(
  state: DrawLimitState,
  verb: string,
  options: DrawOptions,
  nowMs = Date.now()
): string | null {
  if (verb === 'clear') {
    state.keptIds.clear();
    return null;
  }
  if (verb === 'erase') {
    if (options.id) state.keptIds.delete(options.id);
    return null;
  }

  if (state.turnCount >= DRAW_LIMITS.maxLinesPerTurn) {
    return `draw_limit: exceeded ${DRAW_LIMITS.maxLinesPerTurn} draw lines per turn`;
  }

  state.recentTimestamps = state.recentTimestamps.filter((ts) => nowMs - ts <= 10_000);
  if (state.recentTimestamps.length >= DRAW_LIMITS.maxLinesPer10s) {
    return `draw_limit: exceeded ${DRAW_LIMITS.maxLinesPer10s} draw lines per 10 seconds`;
  }

  if (verb === 'answer' && state.turnAnswers >= DRAW_LIMITS.maxAnswerCardsPerTurn) {
    return `draw_limit: exceeded ${DRAW_LIMITS.maxAnswerCardsPerTurn} answer cards per turn`;
  }

  if (options.keep) {
    const key = options.id || `auto_${nowMs}_${state.turnCount}`;
    if (!state.keptIds.has(key) && state.keptIds.size >= DRAW_LIMITS.maxKept) {
      return `draw_limit: exceeded ${DRAW_LIMITS.maxKept} kept drawings`;
    }
    state.keptIds.add(key);
  }

  state.turnCount++;
  if (verb === 'answer') state.turnAnswers++;
  state.recentTimestamps.push(nowMs);
  return null;
}

export function parseDrawOptions(tokens: string[]): { options: DrawOptions; remaining: string[] } {
  const options: DrawOptions = {};
  const remaining: string[] = [];

  for (const tok of tokens) {
    if (/^@[A-Za-z0-9_-]{1,24}$/.test(tok)) {
      options.id = tok.slice(1);
    } else if (tok === 'keep') {
      options.keep = true;
    } else if (tok === 'straight') {
      options.straight = true;
    } else if (tok.startsWith('color=')) {
      const val = tok.slice(6).toLowerCase();
      if (DRAW_COLORS.has(val) || /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(val)) {
        options.color = val;
      }
    } else if (DRAW_COLORS.has(tok.toLowerCase())) {
      options.color = tok.toLowerCase();
    } else if (tok.startsWith('icon=')) {
      options.icon = tok.slice(5);
    } else if (tok.startsWith('width=')) {
      const w = Number(tok.slice(6));
      if (Number.isFinite(w) && w >= 1 && w <= 24) options.width = w;
    } else if (tok.startsWith('speed=')) {
      const s = tok.slice(6).toLowerCase();
      if (s === 'slow' || s === 'normal' || s === 'fast') {
        options.speed = s;
      } else {
        const n = Number(s);
        if (Number.isFinite(n) && n >= 50 && n <= 4000) options.speed = n;
      }
    } else {
      remaining.push(tok);
    }
  }

  return { options, remaining };
}
