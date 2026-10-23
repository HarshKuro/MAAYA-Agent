import { ExtractedEntityCandidate } from './types.js';

export interface ExtractorOptions {
  referenceDate?: Date;
}

export class NaturalLanguageEntityExtractor {
  constructor() {}

  /**
   * Extracts structured business entities from plain English or Hindi-English (Hinglish) text.
   */
  extract(text: string, options?: ExtractorOptions): ExtractedEntityCandidate {
    const ref = options?.referenceDate || new Date();
    const cleanText = text.trim();

    const person = this.extractPerson(cleanText);
    const action = this.extractAction(cleanText);
    const { due, dueRaw } = this.extractDue(cleanText, ref);
    const { amount, currency } = this.extractAmount(cleanText);
    const topic = this.extractTopic(cleanText);
    const status = 'pending';
    const followUpRequired = this.detectFollowUpRequired(cleanText);
    const { isFinancialAmbiguous, confirmationPrompt } = this.evaluateFinancialAmbiguity(cleanText, amount, currency, person, topic);
    const project = this.extractProject(cleanText);

    return {
      person,
      action,
      due,
      dueRaw,
      topic,
      amount,
      currency: amount !== undefined ? (currency || 'INR') : undefined,
      status,
      followUpRequired,
      isFinancialAmbiguous,
      confirmationPrompt,
      project,
    };
  }

  private extractPerson(text: string): string | undefined {
    // Hinglish patterns: "Rahul ko...", "Client X ko..."
    const hinglishMatch = text.match(/^([A-Z][a-zA-Z0-9_\s]*?)\s+ko\b/i);
    if (hinglishMatch) {
      return hinglishMatch[1].trim();
    }

    // "send Client X the APK", "tell Rahul to..."
    const englishMatch = text.match(/\b(?:send|call|tell|email|ping|meet)\s+([A-Z][a-zA-Z0-9_\s]*?)(?:\s+(?:the|about|to|by|for)|$)/i);
    if (englishMatch) {
      return englishMatch[1].trim();
    }

    // "Client X: ..." or "Client X - ..."
    const prefixMatch = text.match(/^([A-Z][a-zA-Z0-9_\s]+?)\s*[:\-]/i);
    if (prefixMatch) {
      return prefixMatch[1].trim();
    }

    return undefined;
  }

  private extractAction(text: string): string | undefined {
    const lower = text.toLowerCase();
    if (lower.includes('call karna') || lower.includes('call')) {
      return 'call';
    }
    if (lower.includes('send') && (lower.includes('apk') || lower.includes('file') || lower.includes('build'))) {
      return 'send APK';
    }
    if (lower.includes('send') || lower.includes('bhejna')) {
      return 'send';
    }
    if (lower.includes('discuss karna') || lower.includes('discuss')) {
      return 'discuss';
    }
    if (lower.includes('milna hai') || lower.includes('meeting')) {
      return 'meeting';
    }
    if (lower.includes('email') || lower.includes('mail')) {
      return 'email';
    }
    return 'follow-up';
  }

  private extractDue(text: string, ref: Date): { due?: Date; dueRaw?: string } {
    const lower = text.toLowerCase();

    if (/\b(kal|tomorrow)\b/i.test(lower)) {
      const tomorrow = new Date(ref.getTime() + 24 * 60 * 60 * 1000);
      return { due: tomorrow, dueRaw: 'tomorrow' };
    }

    if (/\b(parso|day after tomorrow)\b/i.test(lower)) {
      const dayAfter = new Date(ref.getTime() + 48 * 60 * 60 * 1000);
      return { due: dayAfter, dueRaw: 'day after tomorrow' };
    }

    if (/\b(aaj|today)\b/i.test(lower)) {
      return { due: new Date(ref), dueRaw: 'today' };
    }

    if (/\b(next week|agle hafte)\b/i.test(lower)) {
      const nextWeek = new Date(ref.getTime() + 7 * 24 * 60 * 60 * 1000);
      return { due: nextWeek, dueRaw: 'next week' };
    }

    return {};
  }

  private extractAmount(text: string): { amount?: number; currency?: string } {
    // 15k, 15K, 15,000, 15000, ₹15k, Rs. 15000, 15 thousand, 15 hazaar
    const kMatch = text.match(/(?:₹|rs\.?|inr)?\s*([0-9]+(?:\.[0-9]+)?)\s*k\b/i);
    if (kMatch) {
      return { amount: Math.round(parseFloat(kMatch[1]) * 1000), currency: 'INR' };
    }

    const commaMatch = text.match(/(?:₹|rs\.?|inr)?\s*([0-9]{1,3}(?:,[0-9]{3})+)/i);
    if (commaMatch) {
      return { amount: parseFloat(commaMatch[1].replace(/,/g, '')), currency: 'INR' };
    }

    const regularMatch = text.match(/(?:₹|rs\.?|inr)\s*([0-9]+)/i);
    if (regularMatch) {
      return { amount: parseFloat(regularMatch[1]), currency: 'INR' };
    }

    const thousandMatch = text.match(/([0-9]+)\s*(?:thousand|hazaar)\b/i);
    if (thousandMatch) {
      return { amount: parseFloat(thousandMatch[1]) * 1000, currency: 'INR' };
    }

    return {};
  }

  private extractTopic(text: string): string | undefined {
    const lower = text.toLowerCase();

    if (lower.includes('website') && lower.includes('payment')) {
      return 'website payment';
    }
    if (lower.includes('website')) {
      return 'website';
    }
    if (lower.includes('apk')) {
      return 'APK';
    }
    if (lower.includes('payment')) {
      return 'payment';
    }
    return undefined;
  }

  private extractProject(text: string): string | undefined {
    const lower = text.toLowerCase();
    if (lower.includes('website')) return 'Website';
    if (lower.includes('apk') || lower.includes('app')) return 'Mobile App';
    return undefined;
  }

  private detectFollowUpRequired(text: string): boolean {
    const lower = text.toLowerCase();
    return (
      lower.includes('call') ||
      lower.includes('karna hai') ||
      lower.includes('discuss') ||
      lower.includes('bhejna') ||
      lower.includes('send') ||
      lower.includes('follow up') ||
      lower.includes('follow-up')
    );
  }

  private evaluateFinancialAmbiguity(
    text: string,
    amount?: number,
    currency?: string,
    person?: string,
    topic?: string
  ): { isFinancialAmbiguous?: boolean; confirmationPrompt?: string } {
    if (amount === undefined) {
      return { isFinancialAmbiguous: false };
    }

    const lower = text.toLowerCase();

    // Clear confirmation phrases: "received 15k", "paid 15k", "invoiced 15k"
    const isExplicitBooking =
      lower.includes('received') ||
      lower.includes('paid') ||
      lower.includes('invoiced') ||
      lower.includes('billed') ||
      lower.includes('transfer ho gaya');

    if (isExplicitBooking) {
      return { isFinancialAmbiguous: false };
    }

    // If it's conversational / discussion / uncommitted (e.g. "discuss karna hai", "baat karni hai", "quote"):
    const isConversational =
      lower.includes('discuss') ||
      lower.includes('baat') ||
      lower.includes('quote') ||
      lower.includes('tentative') ||
      lower.includes('remaining');

    const formattedAmount = `${currency === 'INR' ? '₹' : ''}${amount.toLocaleString('en-IN')}`;
    const subject = person ? `${person}${topic ? ` (${topic})` : ''}` : topic || 'this item';

    return {
      isFinancialAmbiguous: true,
      confirmationPrompt: `Ambiguous financial statement detected: ${formattedAmount} for ${subject}. Would you like to confirm and record this as a tracked receivable, or treat it strictly as a discussion note?`,
    };
  }
}
