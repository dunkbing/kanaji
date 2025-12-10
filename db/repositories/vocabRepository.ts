import { getAppDataDatabase } from "../database";
import type { FuriganaSegment } from "./kanjiRepository";

// Vocabulary word type
export interface VocabWord {
  id: number;
  expression: string | null; // kanji form (may be null for kana-only words)
  kanaExpression: string; // kana reading
  furigana: FuriganaSegment[]; // parsed furigana for display
  meanings: string[];
  meaningsVi: string[];
}

// Parse furigana JSON from database
function parseFurigana(furiganaJson: string | null): FuriganaSegment[] {
  if (!furiganaJson) return [];
  try {
    const parsed = JSON.parse(furiganaJson) as { t: string; a?: string }[];
    return parsed.map((item) => ({
      text: item.t,
      annotation: item.a,
    }));
  } catch {
    return [];
  }
}

// Get vocabulary word by ID
export const getVocabById = async (id: number): Promise<VocabWord | null> => {
  const db = await getAppDataDatabase();

  // Get best reading (lowest rank)
  const reading = await db.getFirstAsync<{
    expression_id: number;
    expression: string | null;
    kana_expression: string | null;
    furigana: string | null;
  }>(
    `SELECT expression_id, expression, kana_expression, furigana
     FROM expression_reading
     WHERE expression_id = ?
     ORDER BY rank ASC
     LIMIT 1`,
    [id],
  );

  if (!reading) return null;

  // Get meanings
  const meanings = await db.getAllAsync<{
    meaning: string;
    meaning_vi: string;
  }>(
    `SELECT meaning, meaning_vi FROM expression_meaning
     WHERE expression_id = ?
     ORDER BY priority ASC`,
    [id],
  );

  return {
    id,
    expression: reading.expression,
    kanaExpression: reading.kana_expression || "",
    furigana: parseFurigana(reading.furigana),
    meanings: meanings.map((m) => m.meaning),
    meaningsVi: meanings.map((m) => m.meaning_vi),
  };
};

// Search vocabulary
export const searchVocab = async (
  query: string,
  limit = 50,
): Promise<VocabWord[]> => {
  const db = await getAppDataDatabase();

  if (!query.trim()) return [];

  // Search in readings and meanings
  const results = await db.getAllAsync<{ expression_id: number }>(
    `SELECT DISTINCT expression_id FROM (
       SELECT expression_id FROM expression_reading
       WHERE expression LIKE ? OR kana_expression LIKE ?
       UNION
       SELECT expression_id FROM expression_meaning
       WHERE meaning LIKE ? OR meaning_vi LIKE ?
     )
     LIMIT ?`,
    [`%${query}%`, `%${query}%`, `%${query}%`, `%${query}%`, limit],
  );

  const vocabList: VocabWord[] = [];
  for (const r of results) {
    const vocab = await getVocabById(r.expression_id);
    if (vocab) {
      vocabList.push(vocab);
    }
  }

  return vocabList;
};

// Get random vocabulary for flashcard practice
export const getRandomVocab = async (count = 10): Promise<VocabWord[]> => {
  const db = await getAppDataDatabase();

  // Get random expressions that have both expression and kana
  const results = await db.getAllAsync<{ expression_id: number }>(
    `SELECT DISTINCT er.expression_id
     FROM expression_reading er
     WHERE er.kana_expression IS NOT NULL
     AND er.expression IS NOT NULL
     AND LENGTH(er.expression) > 0
     ORDER BY RANDOM()
     LIMIT ?`,
    [count],
  );

  const vocabList: VocabWord[] = [];
  for (const r of results) {
    const vocab = await getVocabById(r.expression_id);
    if (vocab) {
      vocabList.push(vocab);
    }
  }

  return vocabList;
};

// Get vocabulary by JLPT level
export const getVocabByJlptLevel = async (
  level: number,
  limit = 10000,
): Promise<VocabWord[]> => {
  const db = await getAppDataDatabase();

  const results = await db.getAllAsync<{ expression_id: number }>(
    `SELECT DISTINCT expression_id FROM expression_classification
     WHERE classification = ?
     LIMIT ?`,
    [`n${level}`, limit],
  );

  const vocabList: VocabWord[] = [];
  for (const r of results) {
    const vocab = await getVocabById(r.expression_id);
    if (vocab) {
      vocabList.push(vocab);
    }
  }

  return vocabList;
};

// Get vocabulary containing a specific kanji
export const getVocabWithKanji = async (
  kanji: string,
  limit = 20,
): Promise<VocabWord[]> => {
  const db = await getAppDataDatabase();

  const results = await db.getAllAsync<{ expression_id: number }>(
    `SELECT DISTINCT expression_id FROM expression_reading
     WHERE expression LIKE ?
     ORDER BY LENGTH(expression) ASC
     LIMIT ?`,
    [`%${kanji}%`, limit],
  );

  const vocabList: VocabWord[] = [];
  for (const r of results) {
    const vocab = await getVocabById(r.expression_id);
    if (vocab) {
      vocabList.push(vocab);
    }
  }

  return vocabList;
};

// Get count of vocabulary
export const getVocabCount = async (): Promise<number> => {
  const db = await getAppDataDatabase();

  const result = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) as count FROM expression`,
  );

  return result?.count ?? 0;
};

// Get vocabulary count by JLPT level
export const getVocabCountByJlptLevel = async (
  level: number,
): Promise<number> => {
  const db = await getAppDataDatabase();

  const result = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(DISTINCT expression_id) as count FROM expression_classification
     WHERE classification = ?`,
    [`n${level}`],
  );

  return result?.count ?? 0;
};

// Get wrong answer options for reading picker (similar kana length)
export const getReadingOptions = async (
  correctReading: string,
  count = 3,
): Promise<string[]> => {
  const db = await getAppDataDatabase();

  const length = correctReading.length;

  const results = await db.getAllAsync<{ kana_expression: string }>(
    `SELECT DISTINCT kana_expression FROM expression_reading
     WHERE kana_expression IS NOT NULL
     AND LENGTH(kana_expression) = ?
     AND kana_expression != ?
     ORDER BY RANDOM()
     LIMIT ?`,
    [length, correctReading, count],
  );

  return results.map((r) => r.kana_expression);
};

// Get all vocab classifications (categories)
export const getVocabClassifications = async (): Promise<
  { classification: string; count: number }[]
> => {
  const db = await getAppDataDatabase();

  const results = await db.getAllAsync<{
    classification: string;
    count: number;
  }>(
    `SELECT classification, COUNT(DISTINCT expression_id) as count
     FROM expression_classification
     GROUP BY classification
     ORDER BY classification`,
  );

  return results;
};

// Get vocab IDs by classification
export const getVocabIdsByClassification = async (
  classification: string,
  limit = 10000,
): Promise<number[]> => {
  const db = await getAppDataDatabase();

  const results = await db.getAllAsync<{ expression_id: number }>(
    `SELECT DISTINCT expression_id FROM expression_classification
     WHERE classification = ?
     LIMIT ?`,
    [classification, limit],
  );

  return results.map((r) => r.expression_id);
};
