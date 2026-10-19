/**
 * Text chunker with boundary-aware sliding window and token estimation.
 */

export interface ChunkOptions {
  chunkSize?: number;
  chunkOverlap?: number;
}

export interface ChunkResult {
  chunkIndex: number;
  content: string;
  tokenCount: number;
  startChar: number;
  endChar: number;
}

/**
 * Estimate token count based on typical character-to-token ratio (approx 4 chars/token).
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  // Approximation: 1 token ~ 4 characters, with a minimum of word-count / 0.75
  const charBased = Math.ceil(text.length / 4);
  const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
  const wordBased = Math.ceil(wordCount * 1.3);
  return Math.max(charBased, wordBased);
}

/**
 * Find the best split boundary near the target index.
 * Priority: paragraph break (\n\n) -> newline (\n) -> sentence boundary (. ! ?) -> whitespace -> exact cut
 */
function findBestSplitPoint(text: string, start: number, targetEnd: number): number {
  if (targetEnd >= text.length) return text.length;

  const windowStart = Math.max(start, targetEnd - 80);
  const searchSegment = text.slice(windowStart, targetEnd);

  // Look for paragraph break
  const lastDoubleNewline = searchSegment.lastIndexOf('\n\n');
  if (lastDoubleNewline !== -1) {
    return windowStart + lastDoubleNewline + 2;
  }

  // Look for single newline
  const lastNewline = searchSegment.lastIndexOf('\n');
  if (lastNewline !== -1) {
    return windowStart + lastNewline + 1;
  }

  // Look for sentence end followed by space
  const sentenceMatch = searchSegment.search(/[.!?]\s+[A-Z0-9"'](?=[^.!?]*$)/);
  if (sentenceMatch !== -1) {
    return windowStart + sentenceMatch + 2;
  }

  // Look for last space
  const lastSpace = searchSegment.lastIndexOf(' ');
  if (lastSpace !== -1) {
    return windowStart + lastSpace + 1;
  }

  return targetEnd;
}

/**
 * Chunk text into overlapping segments with boundary detection.
 */
export function chunkText(text: string, options: ChunkOptions = {}): ChunkResult[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const chunkSize = options.chunkSize ?? 500;
  const chunkOverlap = Math.min(options.chunkOverlap ?? 100, Math.floor(chunkSize / 2));

  if (normalized.length <= chunkSize) {
    return [
      {
        chunkIndex: 0,
        content: normalized,
        tokenCount: estimateTokens(normalized),
        startChar: 0,
        endChar: normalized.length,
      },
    ];
  }

  const chunks: ChunkResult[] = [];
  let start = 0;
  let chunkIndex = 0;

  while (start < normalized.length) {
    let idealEnd = start + chunkSize;
    let actualEnd = findBestSplitPoint(normalized, start, idealEnd);

    if (actualEnd <= start) {
      actualEnd = Math.min(start + chunkSize, normalized.length);
    }

    const chunkContent = normalized.slice(start, actualEnd).trim();
    if (chunkContent.length > 0) {
      chunks.push({
        chunkIndex,
        content: chunkContent,
        tokenCount: estimateTokens(chunkContent),
        startChar: start,
        endChar: actualEnd,
      });
      chunkIndex++;
    }

    if (actualEnd >= normalized.length) {
      break;
    }

    // Advance start position with overlap
    const nextStart = actualEnd - chunkOverlap;
    start = nextStart > start ? nextStart : actualEnd;
  }

  return chunks;
}
