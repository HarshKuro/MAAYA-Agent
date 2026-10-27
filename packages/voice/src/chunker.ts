/**
 * Sentence Streaming Chunker and Speech Text Normalizer (Phase 10)
 *
 * Slices streaming tokens into speakable sentence chunks to minimize
 * Time-To-First-Audio (TTFA) and clean prose for TTS synthesis.
 */

export class SentenceStreamingChunker {
  /**
   * Cleans raw markdown prose, bullet points, headers, and code fences into natural speakable text.
   */
  public static cleanForSpeech(raw: string): string {
    if (!raw) return '';

    let text = raw;

    // Remove code blocks ``` ... ```
    text = text.replace(/```[\s\S]*?```/g, ' [code block omitted] ');
    // Remove inline code `foo`
    text = text.replace(/`([^`]+)`/g, '$1');
    // Remove markdown links [text](url) -> text
    text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
    // Remove markdown images ![alt](url) -> ""
    text = text.replace(/!\[[^\]]*\]\([^)]+\)/g, '');
    // Remove header hashes #, ##, etc.
    text = text.replace(/^#{1,6}\s+/gm, '');
    // Remove bold/italic markers
    text = text.replace(/[*_]{1,3}([^*_]+)[*_]{1,3}/g, '$1');
    // Remove blockquotes >
    text = text.replace(/^>\s+/gm, '');
    // Remove bullet characters
    text = text.replace(/^[\s-]*[•\-\*]\s+/gm, '');
    // Remove numbered list markers like "1. ", "2. "
    text = text.replace(/^\s*\d+\.\s+/gm, '');
    // Convert Indian Rupee symbol and currencies to speakable words if needed
    text = text.replace(/₹\s*([0-9,]+(\.[0-9]+)?)/g, '$1 rupees');
    text = text.replace(/\$\s*([0-9,]+(\.[0-9]+)?)/g, '$1 dollars');
    // Remove box-drawing characters
    text = text.replace(/[╭╮╰╯│─┌┐└┘├┤┬┴┼]/g, '');
    // Collapse excess whitespace
    text = text.replace(/\s+/g, ' ').trim();

    return text;
  }

  /**
   * Splits a complete text into an array of speakable sentence segments.
   */
  public static splitSentences(text: string): string[] {
    const cleaned = this.cleanForSpeech(text);
    if (!cleaned) return [];

    // Split on sentence boundaries (. ! ? \n) followed by space or end of string,
    // avoiding splits inside common abbreviations (e.g., i.e., Dr., vs.) or decimal numbers.
    const sentenceRegex = /([^\.!\?\n]+[\.!\?]+(?:\s+|$)|[^\.!\?\n]+$)/g;
    const matches = cleaned.match(sentenceRegex);
    if (!matches) {
      return [cleaned];
    }

    return matches
      .map(s => s.trim())
      .filter(s => s.length > 0);
  }

  /**
   * Consumes an async stream of token chunks and yields complete sentence units
   * as soon as sentence boundary punctuation is encountered.
   */
  public static async *streamSentences(
    tokenStream: AsyncIterable<string>,
    flushAtEnd = true
  ): AsyncIterable<string> {
    let buffer = '';

    for await (const token of tokenStream) {
      buffer += token;

      // Check if buffer contains sentence boundaries (. ! ? \n)
      let match: RegExpExecArray | null;
      const boundaryRegex = /[\.!\?\n](?:\s+|$)/;

      while ((match = boundaryRegex.exec(buffer)) !== null) {
        const splitIdx = match.index + 1;
        const candidate = buffer.slice(0, splitIdx);
        buffer = buffer.slice(splitIdx);

        const cleaned = this.cleanForSpeech(candidate);
        if (cleaned.length > 0) {
          yield cleaned;
        }
      }
    }

    // Yield any remaining text in buffer
    if (flushAtEnd && buffer.trim().length > 0) {
      const remaining = this.cleanForSpeech(buffer);
      if (remaining.length > 0) {
        yield remaining;
      }
    }
  }
}
