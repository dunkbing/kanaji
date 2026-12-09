// Dictionary languages beyond English and Vietnamese. To add one: add it here,
// run scripts/import-l10n-meanings.ts (human Tatoeba sentences), then
// scripts/translate-l10n-gemini.ts <cache-dir> <code> and again with --write.
// The app picks it up when the UI language (i18n code) matches the key.
// zh-Hant isn't sent to Gemini: scripts/convert-l10n-hant.ts makes it from the
// zh-Hans results (OpenCC, Taiwan phrasing), then --write as usual.
export type L10nLanguage = {
  name: string; // how the Gemini prompt names the target language
  gloss: string; // vocab_sense_gloss.language (JMdict ISO 639-2 code; zhs/zht are ours, JMdict has no Chinese)
  tatoeba?: string; // Tatoeba per-language export code (Chinese skips it: cmn mixes both scripts)
};

export const L10N_LANGUAGES: Record<string, L10nLanguage> = {
  es: {
    name: "Spanish (neutral, understood in Spain and Latin America)",
    gloss: "spa",
    tatoeba: "spa",
  },
  pt: { name: "Brazilian Portuguese", gloss: "por", tatoeba: "por" },
  "zh-Hans": {
    name: "Simplified Chinese (as used in mainland China)",
    gloss: "zhs",
  },
  "zh-Hant": { name: "Traditional Chinese (as used in Taiwan)", gloss: "zht" },
};
