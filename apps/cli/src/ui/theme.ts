/**
 * Unified UI Theme & Terminal Rendering System
 * Defines colors, status glyphs, box formatting, and layout primitives
 * used consistently across all MAAYA CLI commands.
 */

const isColorSupported = (): boolean => {
  if (process.env.NO_COLOR) return false;
  if (process.env.FORCE_COLOR) return true;
  return Boolean(process.stdout && process.stdout.isTTY);
};

const wrap = (open: number, close: number) => (text: string): string => {
  if (!isColorSupported()) return text;
  return `\x1b[${open}m${text}\x1b[${close}m`;
};

export const colors = {
  reset: wrap(0, 0),
  bold: wrap(1, 22),
  dim: wrap(2, 22),
  italic: wrap(3, 23),
  underline: wrap(4, 24),

  // Standard foregrounds
  black: wrap(30, 39),
  red: wrap(31, 39),
  green: wrap(32, 39),
  yellow: wrap(33, 39),
  blue: wrap(34, 39),
  magenta: wrap(35, 39),
  cyan: wrap(36, 39),
  white: wrap(37, 39),
  gray: wrap(90, 39),

  // Custom role-based semantic colors
  brand: (s: string) => colors.bold(colors.cyan(s)),
  success: (s: string) => colors.green(s),
  warning: (s: string) => colors.yellow(s),
  danger: (s: string) => colors.bold(colors.red(s)),
  info: (s: string) => colors.blue(s),
  muted: (s: string) => colors.gray(s),
  highlight: (s: string) => colors.bold(colors.white(s)),
};

export const glyphs = {
  online: colors.success('●'),
  offline: colors.muted('○'),
  overdue: colors.danger('!'),
  blocking: colors.warning('!'),
  arrow: colors.cyan('→'),
  bullet: colors.muted('•'),
  check: colors.success('✓'),
  cross: colors.danger('✗'),
  warning: '⚠️',
  info: 'ℹ',
  sparkle: '✨',
  lightbulb: '💡',
  gear: '⚙️',
  shield: '🛡️',
  books: '📚',
  money: '💳',
  calendar: '📅',
};

export interface BoxOptions {
  width?: number;
  padding?: number;
  borderColor?: (s: string) => string;
  titleColor?: (s: string) => string;
}

/**
 * Removes ANSI escape codes to compute visible string width
 */
export function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\x1b\[[0-9;]*m/g, '');
}

export function visibleLength(text: string): number {
  return stripAnsi(text).length;
}

export function padRight(text: string, length: number): string {
  const vis = visibleLength(text);
  if (vis >= length) return text;
  return text + ' '.repeat(length - vis);
}

export function divider(length = 60, char = '─'): string {
  return colors.muted(char.repeat(length));
}

/**
 * Renders a crisp rounded box with title and content lines
 */
export function drawBox(lines: string[], options: BoxOptions = {}): string {
  const width = options.width || 60;
  const border = options.borderColor || colors.muted;
  const innerWidth = width - 4; // 2 border chars + 2 pad spaces

  const top = border(`╭${'─'.repeat(width - 2)}╮`);
  const bottom = border(`╰${'─'.repeat(width - 2)}╯`);

  const formattedLines = lines.map((line) => {
    const padded = padRight(line, innerWidth);
    return `${border('│')} ${padded} ${border('│')}`;
  });

  return [top, ...formattedLines, bottom].join('\n');
}

/**
 * Renders the signature MAAYA command-center header banner
 */
export function drawHeader(mode?: string, statusText = 'ONLINE'): string {
  const modeLabel = mode ? `Mode: ${mode.toUpperCase()}` : undefined;
  const bannerLines = [
    colors.brand('MAAYA'),
    colors.muted('Personal Intelligence System'),
  ];
  if (modeLabel) {
    bannerLines.push(colors.dim(modeLabel));
  }

  const box = drawBox(bannerLines, {
    width: 60,
    borderColor: colors.cyan,
  });

  const statusLine = `\n  ${glyphs.online} ${colors.bold(statusText)}\n`;
  return `${box}${statusLine}`;
}

/**
 * Renders a subtle mode badge suitable for interactive prompts and status lines
 */
export function formatModeBadge(mode: string): string {
  const m = mode.toLowerCase();
  if (m === 'work') {
    return colors.bold(colors.blue('[work]'));
  }
  if (m === 'personal') {
    return colors.bold(colors.green('[personal]'));
  }
  if (m === 'study') {
    return colors.bold(colors.magenta('[study]'));
  }
  return colors.bold(colors.cyan(`[${m}]`));
}

/**
 * Renders a visually distinct block for Phase 5 MAAYA Insight
 */
export function formatInsightBlock(insight: string, citations?: string[]): string {
  const innerLines = [
    `${colors.bold(colors.yellow('⚡ MAAYA INSIGHT'))}`,
    colors.muted('─'.repeat(54)),
    ...insight.split('\n').map((l) => `  ${l}`),
  ];

  if (citations && citations.length > 0) {
    innerLines.push('');
    innerLines.push(colors.muted(`  Citations: ${citations.join(', ')}`));
  }

  return '\n' + drawBox(innerLines, {
    width: 60,
    borderColor: colors.yellow,
  }) + '\n';
}

/**
 * Renders an aligned table layout for tabular summaries
 */
export function formatTable(
  headers: string[],
  rows: string[][],
  columnWidths?: number[]
): string {
  const widths = columnWidths || headers.map((h, i) => {
    let max = visibleLength(h);
    for (const r of rows) {
      if (r[i]) {
        max = Math.max(max, visibleLength(r[i]));
      }
    }
    return max + 2;
  });

  const headerLine = headers.map((h, i) => padRight(colors.bold(h), widths[i])).join(' ');
  const sepLine = widths.map((w) => '─'.repeat(w)).join(' ');
  const rowLines = rows.map((r) =>
    r.map((cell, i) => padRight(cell || '', widths[i])).join(' ')
  );

  return [headerLine, colors.muted(sepLine), ...rowLines].join('\n');
}
