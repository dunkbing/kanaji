// Dictionary languages beyond English and Vietnamese. To add one: add it here,
// run scripts/import-l10n-meanings.ts (human Tatoeba sentences), then
// scripts/translate-l10n-gemini.ts <cache-dir> <code> and again with --write.
// The app picks it up when the UI language (i18n code) matches the key.
export type L10nLanguage = {
  name: string; // how the Gemini prompt names the target language
  gloss: string; // vocab_sense_gloss.language (JMdict ISO 639-2 code)
  tatoeba: string; // Tatoeba per-language export code
};

export const L10N_LANGUAGES: Record<string, L10nLanguage> = {
  es: { name: "Spanish (neutral, understood in Spain and Latin America)", gloss: "spa", tatoeba: "spa" },
  pt: { name: "Brazilian Portuguese", gloss: "por", tatoeba: "por" },
};
