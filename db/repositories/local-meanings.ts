import type { SQLiteDatabase } from "expo-sqlite";

import i18n from "@/i18n";
import { L10N_LANGUAGES } from "../l10n-languages";

// Meanings in the UI language when it isn't English, empty = use English.
// Kanji: Vietnamese in kanji_meaning.meaning_vi, others (db/l10n-languages.ts) in kanji_meaning_l10n.
// Words: vocab_sense_gloss rows per sense, by language (vie, spa, por).
// Sentences: sentence_l10n (human Tatoeba translations, else Gemini).
// They come from scripts/import-l10n-meanings.ts and translate-l10n-gemini.ts.
const GLOSS_LANGUAGES: Record<string, string> = {
  vi: "vie",
  ...Object.fromEntries(
    Object.entries(L10N_LANGUAGES).map(([code, l]) => [code, l.gloss]),
  ),
};

export const meaningLanguage = (): string => i18n.language;
export const hasL10nTables = (lang: string) =>
  Object.hasOwn(L10N_LANGUAGES, lang);
// vocab_sense_gloss.language for the UI language; "" matches no rows
export const localGlossLanguage = (lang = meaningLanguage()) =>
  GLOSS_LANGUAGES[lang] ?? "";

const group = <K, R extends { key: K; meaning: string }>(rows: R[]) => {
  const map = new Map<K, string[]>();
  for (const r of rows) map.set(r.key, [...(map.get(r.key) ?? []), r.meaning]);
  return map;
};

export const getLocalKanjiMeanings = async (
  db: SQLiteDatabase,
  kanji: string[],
  lang = meaningLanguage(),
): Promise<Map<string, string[]>> => {
  if (kanji.length === 0) return new Map();
  const ph = kanji.map(() => "?").join(",");
  if (lang === "vi") {
    return group(
      await db.getAllAsync<{ key: string; meaning: string }>(
        `SELECT kanji AS key, meaning_vi AS meaning FROM kanji_meaning
         WHERE kanji IN (${ph}) AND meaning_vi IS NOT NULL AND meaning_vi != ''
         ORDER BY kanji, priority`,
        kanji,
      ),
    );
  }
  if (!hasL10nTables(lang)) return new Map();
  return group(
    await db.getAllAsync<{ key: string; meaning: string }>(
      `SELECT kanji AS key, meaning FROM kanji_meaning_l10n
       WHERE lang = ? AND kanji IN (${ph}) ORDER BY kanji, priority`,
      [lang, ...kanji],
    ),
  );
};

// A word's glosses in the UI language, all senses in order (expression ids
// are JMdict entry ids, the same as vocab_sense.entry_id)
export const getLocalExpressionMeanings = async (
  db: SQLiteDatabase,
  ids: number[],
  lang = meaningLanguage(),
): Promise<Map<number, string[]>> => {
  const gloss = localGlossLanguage(lang);
  if (ids.length === 0 || !gloss) return new Map();
  return group(
    await db.getAllAsync<{ key: number; meaning: string }>(
      `SELECT vs.entry_id AS key, g.gloss_text AS meaning
       FROM vocab_sense vs JOIN vocab_sense_gloss g ON g.sense_id = vs.id
       WHERE g.language = ? AND vs.entry_id IN (${ids.map(() => "?").join(",")})
       ORDER BY vs.entry_id, vs.id, g.ord`,
      [gloss, ...ids],
    ),
  );
};

// SQL for a sentence's translation in the UI language, English when missing.
// Use with `s` as the sentence table alias and bind meaningLanguage().
export const SENTENCE_TRANSLATION_SQL =
  "COALESCE((SELECT sl.translation FROM sentence_l10n sl WHERE sl.tatoeba_id = s.tatoeba_id AND sl.lang = ?), s.translation)";
