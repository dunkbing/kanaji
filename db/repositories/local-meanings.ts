import type { SQLiteDatabase } from "expo-sqlite";

import i18n from "@/i18n";

// Meanings in the UI language when it isn't English. Vietnamese lives in the
// meaning_vi columns; other languages in the *_l10n tables, filled by
// scripts/import-l10n-meanings.ts from KANJIDIC2 / JMdict / Tatoeba.
// Callers fall back to English where a list is empty.
const L10N_LANGUAGES = ["es", "pt"];

export const meaningLanguage = (): string => i18n.language;
export const hasL10nTables = (lang: string) => L10N_LANGUAGES.includes(lang);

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

// Whole-entry meanings: JMdict's non-English glosses don't line up with its
// English senses, so these are per word, not per sense. Vietnamese is per
// sense and comes from vocab_sense_gloss instead.
export const getLocalExpressionMeanings = async (
  db: SQLiteDatabase,
  ids: number[],
  lang = meaningLanguage(),
): Promise<Map<number, string[]>> => {
  if (ids.length === 0 || !hasL10nTables(lang)) return new Map();
  return group(
    await db.getAllAsync<{ key: number; meaning: string }>(
      `SELECT expression_id AS key, meaning FROM expression_meaning_l10n
       WHERE lang = ? AND expression_id IN (${ids.map(() => "?").join(",")})
       ORDER BY expression_id, priority`,
      [lang, ...ids],
    ),
  );
};

// SQL for a sentence's translation in the UI language, English when missing.
// Use with `s` as the sentence table alias and bind meaningLanguage().
export const SENTENCE_TRANSLATION_SQL =
  "COALESCE((SELECT sl.translation FROM sentence_l10n sl WHERE sl.tatoeba_id = s.tatoeba_id AND sl.lang = ?), s.translation)";
