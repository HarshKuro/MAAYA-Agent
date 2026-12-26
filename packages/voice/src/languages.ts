/**
 * ISO 639-1 language selection for STT and planner hints.
 * Spoken input may be in any supported language (including Indian English / Hinglish);
 * computer-control command lines always remain English.
 */

export interface LanguageInfo {
  code: string;
  name: string;
  bcp47: string;
}

export const SUPPORTED_LANGUAGES: readonly LanguageInfo[] = [
  { code: 'en', name: 'English', bcp47: 'en-US' },
  { code: 'en-in', name: 'Indian English', bcp47: 'en-IN' },
  { code: 'hi', name: 'Hindi / Hinglish', bcp47: 'hi-IN' },
  { code: 'es', name: 'Spanish', bcp47: 'es-ES' },
  { code: 'fr', name: 'French', bcp47: 'fr-FR' },
  { code: 'de', name: 'German', bcp47: 'de-DE' },
  { code: 'pt-br', name: 'Portuguese (Brazil)', bcp47: 'pt-BR' },
  { code: 'ar', name: 'Arabic', bcp47: 'ar-SA' },
  { code: 'zh', name: 'Chinese', bcp47: 'zh-CN' },
  { code: 'ja', name: 'Japanese', bcp47: 'ja-JP' },
  { code: 'ko', name: 'Korean', bcp47: 'ko-KR' },
  { code: 'ru', name: 'Russian', bcp47: 'ru-RU' },
] as const;

export function normalizeSttLanguage(input?: string | null): LanguageInfo {
  const norm = (input || 'en').trim().toLowerCase().replace('_', '-');
  const exact = SUPPORTED_LANGUAGES.find(
    (l) => l.code === norm || l.bcp47.toLowerCase() === norm
  );
  if (exact) return exact;
  const base = norm.split('-')[0];
  const byBase = SUPPORTED_LANGUAGES.find((l) => l.code === base);
  return byBase ?? SUPPORTED_LANGUAGES[0];
}

export function buildPlannerLanguageHint(lang: LanguageInfo): string {
  if (lang.code === 'en') return '';
  return `User speech language is ${lang.name} (${lang.bcp47}). Understand their request in ${lang.name}, reply in ${lang.name} inside say "...", and keep all computer command verbs in English.`;
}
