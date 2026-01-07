import { getAppDataDatabase } from "../database";
import type { FuriganaSegment } from "./kanjiRepository";

// Vocabulary sense with POS and meanings
export interface VocabSense {
  id: number;
  partsOfSpeech: string[]; // Human-readable POS: ["Ichidan verb", "transitive verb"]
  meanings: string[]; // English meanings
  meaningsVi: string[]; // Vietnamese meanings
  info?: string; // Additional information
}

// Example sentence
export interface VocabSentence {
  japanese: string;
  translation: string;
  furigana: FuriganaSegment[];
  score: number;
}

// Vocabulary word type (updated with senses)
export interface VocabWord {
  id: number;
  expression: string | null; // kanji form (may be null for kana-only words)
  kanaExpression: string; // kana reading
  furigana: FuriganaSegment[]; // parsed furigana for display
  senses: VocabSense[]; // grouped meanings with POS
  // Convenience accessors for backward compatibility
  meanings: string[];
  meaningsVi: string[];
  partsOfSpeech: string[]; // All unique POS across senses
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

  // Get kanji and kana readings
  const kanjiReading = await db.getFirstAsync<{
    reading: string;
    priority: number | null;
  }>(
    `SELECT reading, priority FROM vocab_kanji_element
     WHERE entry_id = ?
     ORDER BY priority ASC NULLS LAST, element_id ASC
     LIMIT 1`,
    [id],
  );

  const kanaReading = await db.getFirstAsync<{
    reading: string;
    priority: number | null;
  }>(
    `SELECT reading, priority FROM vocab_kana_element
     WHERE entry_id = ?
     ORDER BY priority ASC NULLS LAST, element_id ASC
     LIMIT 1`,
    [id],
  );

  if (!kanaReading) return null;

  // Get furigana if both kanji and kana exist
  let furigana: FuriganaSegment[] = [];
  if (kanjiReading) {
    const furiganaRow = await db.getFirstAsync<{ furigana: string }>(
      `SELECT furigana FROM vocab_furigana
       WHERE text = ? AND reading = ?`,
      [kanjiReading.reading, kanaReading.reading],
    );
    furigana = parseFurigana(furiganaRow?.furigana ?? null);
  }

  // Get senses with glosses and POS using CTEs (optimized approach from Kanji-Dojo)
  const sensesRaw = await db.getAllAsync<{
    sense_id: number;
    gloss_en: string | null;
    gloss_vi: string | null;
    pos: string | null;
    info: string | null;
  }>(
    `WITH
       Senses AS (SELECT id FROM vocab_sense WHERE entry_id = ?),
       GlossesEn AS (
         SELECT sense_id, GROUP_CONCAT(gloss_text, '|') as glosses
         FROM vocab_sense_gloss
         WHERE sense_id IN Senses AND (language IS NULL OR language = 'eng')
         GROUP BY sense_id
       ),
       GlossesVi AS (
         SELECT sense_id, GROUP_CONCAT(gloss_text, '|') as glosses
         FROM vocab_sense_gloss
         WHERE sense_id IN Senses AND language = 'vie'
         GROUP BY sense_id
       ),
       PosData AS (
         SELECT vsp.sense_id, GROUP_CONCAT(ve.explanation, '|') as explanations
         FROM vocab_sense_part_of_speech vsp
         JOIN vocab_entity ve ON ve.name = vsp.part_of_speech
         WHERE vsp.sense_id IN Senses
         GROUP BY vsp.sense_id
       ),
       InfoData AS (
         SELECT sense_id, GROUP_CONCAT(information, '|') as info
         FROM vocab_sense_information
         WHERE sense_id IN Senses
         GROUP BY sense_id
       )
     SELECT
       s.id as sense_id,
       ge.glosses as gloss_en,
       gv.glosses as gloss_vi,
       p.explanations as pos,
       i.info as info
     FROM vocab_sense s
     LEFT JOIN GlossesEn ge ON s.id = ge.sense_id
     LEFT JOIN GlossesVi gv ON s.id = gv.sense_id
     LEFT JOIN PosData p ON s.id = p.sense_id
     LEFT JOIN InfoData i ON s.id = i.sense_id
     WHERE s.entry_id = ?
     ORDER BY s.id`,
    [id, id],
  );

  const senses: VocabSense[] = sensesRaw.map((row) => ({
    id: row.sense_id,
    partsOfSpeech: row.pos ? row.pos.split("|").filter(Boolean) : [],
    meanings: row.gloss_en ? row.gloss_en.split("|").filter(Boolean) : [],
    meaningsVi: row.gloss_vi ? row.gloss_vi.split("|").filter(Boolean) : [],
    info: row.info || undefined,
  }));

  // Flatten for backward compatibility
  const allMeanings = senses.flatMap((s) => s.meanings);
  const allMeaningsVi = senses.flatMap((s) => s.meaningsVi);
  const allPos = [...new Set(senses.flatMap((s) => s.partsOfSpeech))];

  return {
    id,
    expression: kanjiReading?.reading ?? null,
    kanaExpression: kanaReading.reading,
    furigana,
    senses,
    meanings: allMeanings,
    meaningsVi: allMeaningsVi,
    partsOfSpeech: allPos,
  };
};

// Get vocabulary word by expression (kanji form)
export const getVocabByExpression = async (
  expression: string,
): Promise<{ id: number } | null> => {
  const db = await getAppDataDatabase();

  // Look up by kanji reading first
  const kanjiMatch = await db.getFirstAsync<{ entry_id: number }>(
    `SELECT entry_id FROM vocab_kanji_element WHERE reading = ? LIMIT 1`,
    [expression],
  );

  if (kanjiMatch) {
    return { id: kanjiMatch.entry_id };
  }

  // Fall back to kana reading
  const kanaMatch = await db.getFirstAsync<{ entry_id: number }>(
    `SELECT entry_id FROM vocab_kana_element WHERE reading = ? LIMIT 1`,
    [expression],
  );

  if (kanaMatch) {
    return { id: kanaMatch.entry_id };
  }

  return null;
};

// Get example sentences for a vocabulary word
export const getVocabSentences = async (
  vocabId: number,
  limit = 5,
): Promise<VocabSentence[]> => {
  const db = await getAppDataDatabase();

  const rows = await db.getAllAsync<{
    sentence: string;
    translation: string;
    furigana: string;
    score: number;
  }>(
    `SELECT DISTINCT s.sentence, s.translation, s.furigana, s.score
     FROM vocab_sense_example vse
     JOIN sentence s ON vse.tatoeba_id = s.tatoeba_id
     JOIN vocab_sense vs ON vse.sense_id = vs.id
     WHERE vs.entry_id = ?
     ORDER BY s.score ASC
     LIMIT ?`,
    [vocabId, limit],
  );

  return rows.map((row) => ({
    japanese: row.sentence,
    translation: row.translation,
    furigana: parseFurigana(row.furigana),
    score: row.score,
  }));
};

// Search vocabulary
export const searchVocab = async (
  query: string,
  limit = 50,
): Promise<VocabWord[]> => {
  const db = await getAppDataDatabase();

  if (!query.trim()) return [];

  // Search in kanji and kana readings, and glosses
  const results = await db.getAllAsync<{ entry_id: number }>(
    `SELECT DISTINCT entry_id FROM (
       SELECT entry_id FROM vocab_kanji_element
       WHERE reading LIKE ?
       UNION
       SELECT entry_id FROM vocab_kana_element
       WHERE reading LIKE ?
       UNION
       SELECT vs.entry_id FROM vocab_sense vs
       JOIN vocab_sense_gloss vsg ON vsg.sense_id = vs.id
       WHERE vsg.gloss_text LIKE ?
     )
     LIMIT ?`,
    [`%${query}%`, `%${query}%`, `%${query}%`, limit],
  );

  const vocabList: VocabWord[] = [];
  for (const r of results) {
    const vocab = await getVocabById(r.entry_id);
    if (vocab) {
      vocabList.push(vocab);
    }
  }

  return vocabList;
};

// Search sentences containing text
export const searchSentences = async (
  text: string,
  limit = 20,
  offset = 0,
): Promise<VocabSentence[]> => {
  const db = await getAppDataDatabase();

  const rows = await db.getAllAsync<{
    sentence: string;
    translation: string;
    furigana: string;
    score: number;
  }>(
    `SELECT sentence, translation, furigana, score
     FROM sentence
     WHERE sentence LIKE ?
     ORDER BY score ASC
     LIMIT ? OFFSET ?`,
    [`%${text}%`, limit, offset],
  );

  return rows.map((row) => ({
    japanese: row.sentence,
    translation: row.translation,
    furigana: parseFurigana(row.furigana),
    score: row.score,
  }));
};

// Get random vocabulary for flashcard practice
export const getRandomVocab = async (count = 10): Promise<VocabWord[]> => {
  const db = await getAppDataDatabase();

  // Get random entries that have both kanji and kana readings
  const results = await db.getAllAsync<{ entry_id: number }>(
    `SELECT DISTINCT vke.entry_id
     FROM vocab_kanji_element vke
     JOIN vocab_kana_element vkae ON vkae.entry_id = vke.entry_id
     ORDER BY RANDOM()
     LIMIT ?`,
    [count],
  );

  const vocabList: VocabWord[] = [];
  for (const r of results) {
    const vocab = await getVocabById(r.entry_id);
    if (vocab) {
      vocabList.push(vocab);
    }
  }

  return vocabList;
};

// Get vocabulary by JLPT level (uses vocab_deck_card table)
export const getVocabByJlptLevel = async (
  level: number,
  limit = 10000,
): Promise<VocabWord[]> => {
  const db = await getAppDataDatabase();

  const results = await db.getAllAsync<{ jmdict_seq: number }>(
    `SELECT DISTINCT jmdict_seq
     FROM vocab_deck_card
     WHERE deck = ?
     LIMIT ?`,
    [`n${level}`, limit],
  );

  const vocabList: VocabWord[] = [];
  for (const r of results) {
    const vocab = await getVocabById(r.jmdict_seq);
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

  const results = await db.getAllAsync<{ entry_id: number }>(
    `SELECT DISTINCT entry_id FROM vocab_kanji_element
     WHERE reading LIKE ?
     ORDER BY LENGTH(reading) ASC
     LIMIT ?`,
    [`%${kanji}%`, limit],
  );

  const vocabList: VocabWord[] = [];
  for (const r of results) {
    const vocab = await getVocabById(r.entry_id);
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
    `SELECT COUNT(*) as count FROM vocab_entry`,
  );

  return result?.count ?? 0;
};

// Get vocabulary count by JLPT level
export const getVocabCountByJlptLevel = async (
  level: number,
): Promise<number> => {
  const db = await getAppDataDatabase();

  const result = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(DISTINCT jmdict_seq) as count FROM vocab_deck_card
     WHERE deck = ?`,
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

  const results = await db.getAllAsync<{ reading: string }>(
    `SELECT DISTINCT reading FROM vocab_kana_element
     WHERE LENGTH(reading) = ?
     AND reading != ?
     ORDER BY RANDOM()
     LIMIT ?`,
    [length, correctReading, count],
  );

  return results.map((r) => r.reading);
};

// Get all vocab classifications (JLPT levels from vocab_deck_card)
export const getVocabClassifications = async (): Promise<
  { classification: string; count: number }[]
> => {
  const db = await getAppDataDatabase();

  const results = await db.getAllAsync<{
    classification: string;
    count: number;
  }>(
    `SELECT deck as classification, COUNT(DISTINCT jmdict_seq) as count
     FROM vocab_deck_card
     WHERE deck LIKE 'n%'
     GROUP BY deck
     ORDER BY deck`,
  );

  return results;
};

// Get vocab IDs by classification (JLPT level)
export const getVocabIdsByClassification = async (
  classification: string,
  limit = 10000,
): Promise<number[]> => {
  const db = await getAppDataDatabase();

  const results = await db.getAllAsync<{ jmdict_seq: number }>(
    `SELECT DISTINCT jmdict_seq FROM vocab_deck_card
     WHERE deck = ?
     LIMIT ?`,
    [classification, limit],
  );

  return results.map((r) => r.jmdict_seq);
};

// Get vocabulary words by classification (JLPT level)
export const getVocabByClassification = async (
  classification: string,
  limit = 10000,
): Promise<VocabWord[]> => {
  const ids = await getVocabIdsByClassification(classification, limit);
  return getVocabByIds(ids);
};

// Get multiple vocabulary words by IDs
export const getVocabByIds = async (ids: number[]): Promise<VocabWord[]> => {
  if (ids.length === 0) return [];

  const db = await getAppDataDatabase();
  const placeholders = ids.map(() => "?").join(",");

  // Get kanji readings
  const kanjiReadings = await db.getAllAsync<{
    entry_id: number;
    reading: string;
  }>(
    `SELECT vke.entry_id, vke.reading
     FROM vocab_kanji_element vke
     INNER JOIN (
       SELECT entry_id, MIN(element_id) as min_id
       FROM vocab_kanji_element
       WHERE entry_id IN (${placeholders})
       GROUP BY entry_id
     ) best ON vke.entry_id = best.entry_id AND vke.element_id = best.min_id`,
    ids,
  );

  // Get kana readings
  const kanaReadings = await db.getAllAsync<{
    entry_id: number;
    reading: string;
  }>(
    `SELECT vkae.entry_id, vkae.reading
     FROM vocab_kana_element vkae
     INNER JOIN (
       SELECT entry_id, MIN(element_id) as min_id
       FROM vocab_kana_element
       WHERE entry_id IN (${placeholders})
       GROUP BY entry_id
     ) best ON vkae.entry_id = best.entry_id AND vkae.element_id = best.min_id`,
    ids,
  );

  // Get furigana for all pairs
  const furiganaMap = new Map<string, FuriganaSegment[]>();
  const kanjiByEntry = new Map(
    kanjiReadings.map((r) => [r.entry_id, r.reading]),
  );
  const kanaByEntry = new Map(kanaReadings.map((r) => [r.entry_id, r.reading]));

  for (const [entryId, kanji] of kanjiByEntry) {
    const kana = kanaByEntry.get(entryId);
    if (kana) {
      const furiganaRow = await db.getFirstAsync<{ furigana: string }>(
        `SELECT furigana FROM vocab_furigana WHERE text = ? AND reading = ?`,
        [kanji, kana],
      );
      if (furiganaRow) {
        furiganaMap.set(`${entryId}`, parseFurigana(furiganaRow.furigana));
      }
    }
  }

  // Get all senses for these entries using CTEs (optimized batch loading)
  const sensesRaw = await db.getAllAsync<{
    entry_id: number;
    sense_id: number;
    gloss_en: string | null;
    gloss_vi: string | null;
    pos: string | null;
  }>(
    `WITH
       Senses AS (SELECT id, entry_id FROM vocab_sense WHERE entry_id IN (${placeholders})),
       SenseIds AS (SELECT id FROM Senses),
       GlossesEn AS (
         SELECT sense_id, GROUP_CONCAT(gloss_text, '|') as glosses
         FROM vocab_sense_gloss
         WHERE sense_id IN SenseIds AND (language IS NULL OR language = 'eng')
         GROUP BY sense_id
       ),
       GlossesVi AS (
         SELECT sense_id, GROUP_CONCAT(gloss_text, '|') as glosses
         FROM vocab_sense_gloss
         WHERE sense_id IN SenseIds AND language = 'vie'
         GROUP BY sense_id
       ),
       PosData AS (
         SELECT vsp.sense_id, GROUP_CONCAT(ve.explanation, '|') as explanations
         FROM vocab_sense_part_of_speech vsp
         JOIN vocab_entity ve ON ve.name = vsp.part_of_speech
         WHERE vsp.sense_id IN SenseIds
         GROUP BY vsp.sense_id
       )
     SELECT
       s.entry_id,
       s.id as sense_id,
       ge.glosses as gloss_en,
       gv.glosses as gloss_vi,
       p.explanations as pos
     FROM Senses s
     LEFT JOIN GlossesEn ge ON s.id = ge.sense_id
     LEFT JOIN GlossesVi gv ON s.id = gv.sense_id
     LEFT JOIN PosData p ON s.id = p.sense_id
     ORDER BY s.entry_id, s.id`,
    ids,
  );

  // Group senses by entry_id
  const sensesByEntry = new Map<number, VocabSense[]>();
  for (const row of sensesRaw) {
    if (!sensesByEntry.has(row.entry_id)) {
      sensesByEntry.set(row.entry_id, []);
    }
    sensesByEntry.get(row.entry_id)!.push({
      id: row.sense_id,
      partsOfSpeech: row.pos ? row.pos.split("|").filter(Boolean) : [],
      meanings: row.gloss_en ? row.gloss_en.split("|").filter(Boolean) : [],
      meaningsVi: row.gloss_vi ? row.gloss_vi.split("|").filter(Boolean) : [],
    });
  }

  // Build vocab list
  const vocabList: VocabWord[] = [];
  for (const id of ids) {
    const kana = kanaByEntry.get(id);
    if (!kana) continue;

    const kanji = kanjiByEntry.get(id) ?? null;
    const senses = sensesByEntry.get(id) ?? [];
    const furigana = furiganaMap.get(`${id}`) ?? [];

    const allMeanings = senses.flatMap((s) => s.meanings);
    const allMeaningsVi = senses.flatMap((s) => s.meaningsVi);
    const allPos = [...new Set(senses.flatMap((s) => s.partsOfSpeech))];

    vocabList.push({
      id,
      expression: kanji,
      kanaExpression: kana,
      furigana,
      senses,
      meanings: allMeanings,
      meaningsVi: allMeaningsVi,
      partsOfSpeech: allPos,
    });
  }

  return vocabList;
};

// Get POS explanation from entity name
export const getPosExplanation = async (
  posName: string,
): Promise<string | null> => {
  const db = await getAppDataDatabase();

  const result = await db.getFirstAsync<{ explanation: string }>(
    `SELECT explanation FROM vocab_entity WHERE name = ?`,
    [posName],
  );

  return result?.explanation ?? null;
};

// Get sentence count
export const getSentenceCount = async (): Promise<number> => {
  const db = await getAppDataDatabase();

  const result = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) as count FROM sentence`,
  );

  return result?.count ?? 0;
};
