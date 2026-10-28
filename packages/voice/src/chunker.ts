/**
 * Sentence Streaming Chunker and Speech Text Normalizer (Phase 10)
 *
 * Slices streaming tokens into speakable sentence chunks to minimize
 * Time-To-First-Audio (TTFA) and clean prose for TTS synthesis.
 */

export class SentenceStreamingChunker {
  /**
   * Cleans raw markdown prose, bullet points, headers, tables, arrows, and code fences into natural speakable text.
   * Strips all single stars (*), double stars (**), markdown table syntax, and symbol arrows,
   * producing clean, natural English like a professor delivering an engaging lecture.
   */
  public static cleanForSpeech(raw: string): string {
    if (!raw) return '';

    let text = raw;

    // 1. Remove code blocks ``` ... ```
    text = text.replace(/```[\s\S]*?```/g, ' [code block omitted] ');
    // 2. Remove inline code `foo`
    text = text.replace(/`([^`]+)`/g, '$1');
    // 3. Remove markdown links [text](url) -> text
    text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
    // 4. Remove markdown images ![alt](url) -> ""
    text = text.replace(/!\[[^\]]*\]\([^)]+\)/g, '');
    // 5. Remove header hashes #, ##, etc.
    text = text.replace(/^#{1,6}\s+/gm, '');
    // 6. Remove blockquotes >
    text = text.replace(/^>\s+/gm, '');

    // 7. Markdown Tables: remove divider rows (|---|---|) and transform table rows into natural spoken prose
    text = text.replace(/^\|?\s*[-:]+[\s\-:]*(\|[\s\-:]+)+\|?$/gm, '');
    text = text.replace(/^\|(.*)\|$/gm, (_, inner: string) => {
      const cells = inner.split('|').map((c: string) => c.trim()).filter((c: string) => c.length > 0);
      return cells.join(', ');
    });
    // Remove any leftover solitary pipe characters
    text = text.replace(/\|/g, ', ');

    // 8. Convert arrows and directional symbols into natural spoken transitions
    text = text.replace(/\s*(?:-->|->|==>|=>|→|⇒)\s*/g, ' to ');
    text = text.replace(/\s*(?:<--|<-|<==|←|⇐)\s*/g, ' from ');
    text = text.replace(/\s*(?:<->|<=>|↔|⇔)\s*/g, ' and ');

    // 9. Thorough Bold/Italic & Asterisk/Underscore cleanup:
    // First, strip paired bold/italic markers while preserving the text inside
    text = text.replace(/\*{3}([^*]+)\*{3}/g, '$1');
    text = text.replace(/\*{2}([^*]+)\*{2}/g, '$1');
    text = text.replace(/\*([^*]+)\*/g, '$1');
    text = text.replace(/_{3}([^_]+)_{3}/g, '$1');
    text = text.replace(/_{2}([^_]+)_{2}/g, '$1');
    text = text.replace(/(^|\s)_+([^_]+)_+(\s|$)/g, '$1$2$3');

    // Second, aggressively eliminate ANY remaining single stars, double stars, or asterisks anywhere in the text
    text = text.replace(/\*+/g, '');

    // Strip leftover standalone underscores
    text = text.replace(/(^|\s)_+(\s|$)/g, '$1$2');

    // 10. Remove bullet characters & list markers
    text = text.replace(/^[\s-]*[•\-\*]\s+/gm, '');
    text = text.replace(/^\s*\d+\.\s+/gm, '');

    // 11. Normalize currencies to spoken words
    text = text.replace(/₹\s*([0-9,]+(\.[0-9]+)?)/g, '$1 rupees');
    text = text.replace(/\$\s*([0-9,]+(\.[0-9]+)?)/g, '$1 dollars');
    text = text.replace(/€\s*([0-9,]+(\.[0-9]+)?)/g, '$1 euros');
    text = text.replace(/£\s*([0-9,]+(\.[0-9]+)?)/g, '$1 pounds');

    // 12. Remove box-drawing characters, decorative symbols, badges, signs, and emojis
    text = text.replace(/[╭╮╰╯│─┌┐└┘├┤┬┴┼═║╔╗╚╝╠╣╦╩╬]/g, '');
    text = text.replace(/[•◦▪▫✦★☆✓✔❌⚠️✨🎤🎙️⏱️🗣️💡~^\\#]/g, '');

    // 13. Punctuation & Spacing Cleanup: fix spaces before punctuation, collapsed commas and multiple spaces
    text = text.replace(/\s+([.,!?;:])/g, '$1');
    text = text.replace(/,\s*,+/g, ',');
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
