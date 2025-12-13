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

// Get vocabulary words by classification (category)
export const getVocabByClassification = async (
  classification: string,
  limit = 10000,
): Promise<VocabWord[]> => {
  const db = await getAppDataDatabase();

  const rows = await db.getAllAsync<{
    expression_id: number;
    expression: string | null;
    kana_expression: string | null;
    furigana: string | null;
    meaning: string | null;
    meaning_vi: string | null;
  }>(
    `WITH ids AS (
       SELECT DISTINCT expression_id
       FROM expression_classification
       WHERE classification = ?
       LIMIT ?
     ),
     best AS (
       SELECT er.expression_id, er.expression, er.kana_expression, er.furigana
       FROM expression_reading er
       INNER JOIN (
         SELECT expression_id, MIN(rank) as min_rank
         FROM expression_reading
         WHERE expression_id IN (SELECT expression_id FROM ids)
         GROUP BY expression_id
       ) best_rank
       ON er.expression_id = best_rank.expression_id AND er.rank = best_rank.min_rank
     )
     SELECT best.expression_id, best.expression, best.kana_expression, best.furigana,
            em.meaning, em.meaning_vi
     FROM best
     LEFT JOIN expression_meaning em ON em.expression_id = best.expression_id
     ORDER BY best.expression_id, em.priority ASC`,
    [classification, limit],
  );

  const vocabById = new Map<number, VocabWord>();
  for (const row of rows) {
    let vocab = vocabById.get(row.expression_id);
    if (!vocab) {
      vocab = {
        id: row.expression_id,
        expression: row.expression,
        kanaExpression: row.kana_expression || "",
        furigana: parseFurigana(row.furigana),
        meanings: [],
        meaningsVi: [],
      };
      vocabById.set(row.expression_id, vocab);
    }

    if (row.meaning) vocab.meanings.push(row.meaning);
    if (row.meaning_vi) vocab.meaningsVi.push(row.meaning_vi);
  }

  return [...vocabById.values()];
};

// Get multiple vocabulary words by IDs
export const getVocabByIds = async (ids: number[]): Promise<VocabWord[]> => {
  if (ids.length === 0) return [];

  const db = await getAppDataDatabase();
  const placeholders = ids.map(() => "?").join(",");

  // Get best reading for each expression (lowest rank)
  const readings = await db.getAllAsync<{
    expression_id: number;
    expression: string | null;
    kana_expression: string | null;
    furigana: string | null;
  }>(
    `SELECT er.expression_id, er.expression, er.kana_expression, er.furigana
     FROM expression_reading er
     INNER JOIN (
       SELECT expression_id, MIN(rank) as min_rank
       FROM expression_reading
       WHERE expression_id IN (${placeholders})
       GROUP BY expression_id
     ) best ON er.expression_id = best.expression_id AND er.rank = best.min_rank`,
    ids,
  );

  // Get all meanings for these expressions
  const meanings = await db.getAllAsync<{
    expression_id: number;
    meaning: string;
    meaning_vi: string;
  }>(
    `SELECT expression_id, meaning, meaning_vi FROM expression_meaning
     WHERE expression_id IN (${placeholders})
     ORDER BY expression_id, priority ASC`,
    ids,
  );

  // Group meanings by expression_id
  const meaningsByExpressionId = new Map<
    number,
    { meaning: string; meaning_vi: string }[]
  >();
  for (const m of meanings) {
    if (!meaningsByExpressionId.has(m.expression_id)) {
      meaningsByExpressionId.set(m.expression_id, []);
    }
    meaningsByExpressionId.get(m.expression_id)!.push(m);
  }

  // Build vocab list
  const vocabList: VocabWord[] = [];
  for (const reading of readings) {
    const expressionMeanings =
      meaningsByExpressionId.get(reading.expression_id) || [];
    vocabList.push({
      id: reading.expression_id,
      expression: reading.expression,
      kanaExpression: reading.kana_expression || "",
      furigana: parseFurigana(reading.furigana),
      meanings: expressionMeanings.map((m) => m.meaning),
      meaningsVi: expressionMeanings.map((m) => m.meaning_vi),
    });
  }

  return vocabList;
};
