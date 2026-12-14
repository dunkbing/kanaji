import { getAppDataDatabase } from "../database";
import { getLookAlikeKanji, type FuriganaSegment } from "./kanjiRepository";
import {
  localGlossLanguage,
  meaningLanguage,
  SENTENCE_TRANSLATION_SQL,
} from "./local-meanings";
import type { JlptDistractors, JlptWordData } from "@/lib/jlpt-drill";
import {
  deinflect,
  posMatches,
  type InflectionReason,
  type WordClass,
} from "@/lib/deinflect";
import * as wanakana from "wanakana";

// Vocabulary sense with POS and meanings
export interface VocabSense {
  id: number;
  partsOfSpeech: string[]; // Human-readable POS: ["Ichidan verb", "transitive verb"]
  meanings: string[]; // English meanings
  meaningsLocal: string[]; // in the UI language when not English; empty = use meanings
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
  meaningsLocal: string[]; // in the UI language when not English; empty = use meanings
  partsOfSpeech: string[]; // All unique POS across senses
  inflection?: InflectionReason[]; // set by searchVocab when the query was a conjugated form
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
     WHERE entry_id = ? AND ${NOT_RARE_KANJI}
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
    gloss_local: string | null;
    pos: string | null;
    info: string | null;
  }>(
    `WITH
       Senses AS (SELECT id FROM vocab_sense WHERE entry_id = ?),
       GlossesEn AS (
         SELECT sense_id, GROUP_CONCAT(gloss_text, '|' ORDER BY ord) as glosses
         FROM vocab_sense_gloss
         WHERE sense_id IN Senses AND (language IS NULL OR language = 'eng')
         GROUP BY sense_id
       ),
       GlossesLocal AS (
         SELECT sense_id, GROUP_CONCAT(gloss_text, '|' ORDER BY ord) as glosses
         FROM vocab_sense_gloss
         WHERE sense_id IN Senses AND language = ?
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
       gv.glosses as gloss_local,
       p.explanations as pos,
       i.info as info
     FROM vocab_sense s
     LEFT JOIN GlossesEn ge ON s.id = ge.sense_id
     LEFT JOIN GlossesLocal gv ON s.id = gv.sense_id
     LEFT JOIN PosData p ON s.id = p.sense_id
     LEFT JOIN InfoData i ON s.id = i.sense_id
     WHERE s.entry_id = ?
     ORDER BY s.id`,
    [id, localGlossLanguage(), id],
  );

  const senses: VocabSense[] = sensesRaw.map((row) => ({
    id: row.sense_id,
    partsOfSpeech: row.pos ? row.pos.split("|").filter(Boolean) : [],
    meanings: row.gloss_en ? row.gloss_en.split("|").filter(Boolean) : [],
    meaningsLocal: row.gloss_local
      ? row.gloss_local.split("|").filter(Boolean)
      : [],
    info: row.info || undefined,
  }));

  // Flatten for backward compatibility
  const allMeanings = senses.flatMap((s) => s.meanings);
  const allMeaningsLocal = senses.flatMap((s) => s.meaningsLocal);
  const allPos = [...new Set(senses.flatMap((s) => s.partsOfSpeech))];

  return {
    id,
    expression: kanjiReading?.reading ?? null,
    kanaExpression: kanaReading.reading,
    furigana,
    senses,
    meanings: allMeanings,
    meaningsLocal: allMeaningsLocal,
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
    `SELECT DISTINCT s.sentence, ${SENTENCE_TRANSLATION_SQL} AS translation, s.furigana, s.score
     FROM vocab_sense_example vse
     JOIN sentence s ON vse.tatoeba_id = s.tatoeba_id
     JOIN vocab_sense vs ON vse.sense_id = vs.id
     WHERE vs.entry_id = ?
     ORDER BY s.score ASC
     LIMIT ?`,
    [meaningLanguage(), vocabId, limit],
  );

  return rows.map((row) => ({
    japanese: row.sentence,
    translation: row.translation,
    furigana: parseFurigana(row.furigana),
    score: row.score,
  }));
};

// Rare, irregular, outdated and search-only spellings (洋杯 for コップ) are never the shown form
const NOT_RARE_KANJI = `NOT EXISTS (
  SELECT 1 FROM vocab_kanji_information ki
  WHERE ki.element_id = vocab_kanji_element.element_id
    AND ki.information IN ('rK', 'sK', 'iK', 'oK', 'io')
)`;

// Search vocabulary: exact and dictionary-form matches first (食べました → 食べる,
// romaji taberu → たべる), then words whose readings or meanings contain the query
export const searchVocab = async (
  query: string,
  limit = 50,
): Promise<VocabWord[]> => {
  const db = await getAppDataDatabase();
  const q = query.trim();
  if (!q) return [];

  const hiragana = wanakana.isRomaji(q) ? wanakana.toHiragana(q) : "";
  const kanaForms = wanakana.isKana(hiragana)
    ? [hiragana, wanakana.toKatakana(hiragana)]
    : [];
  const japanese = wanakana.isJapanese(q) ? q : kanaForms[0];

  type Candidate = {
    term: string;
    wordClass?: WordClass | "vs-noun";
    reasons: InflectionReason[];
  };
  const candidates: Candidate[] = [q, ...kanaForms].map((term) => ({
    term,
    reasons: [],
  }));
  if (japanese) {
    const forms = deinflect(japanese).sort(
      (a, b) => a.reasons.length - b.reasons.length,
    );
    for (const f of forms) {
      candidates.push(f);
      // 勉強しました → 勉強 (a noun that takes する)
      if (f.wordClass === "vs" && f.term.length > 2)
        candidates.push({
          term: f.term.slice(0, -2),
          wordClass: "vs-noun",
          reasons: f.reasons,
        });
    }
  }

  const terms = [...new Set(candidates.map((c) => c.term))];
  const marks = terms.map(() => "?").join(",");
  // Easiest JLPT level first (行った: 行く before 行う), then JMdict priority
  const exactRows = await db.getAllAsync<{
    entry_id: number;
    reading: string;
    pos: string | null;
  }>(
    `SELECT e.entry_id, e.reading, p.part_of_speech AS pos
     FROM (
       SELECT entry_id, reading, priority FROM vocab_kanji_element WHERE reading IN (${marks})
       UNION ALL
       SELECT entry_id, reading, priority FROM vocab_kana_element WHERE reading IN (${marks})
     ) e
     LEFT JOIN (
       SELECT jmdict_seq, MAX(CAST(substr(deck, 2) AS INTEGER)) AS jlpt
       FROM vocab_deck_card WHERE deck LIKE 'n%' GROUP BY jmdict_seq
     ) j ON j.jmdict_seq = e.entry_id
     LEFT JOIN vocab_sense s ON s.entry_id = e.entry_id
     LEFT JOIN vocab_sense_part_of_speech p ON p.sense_id = s.id
     ORDER BY j.jlpt DESC NULLS LAST, e.priority ASC NULLS LAST`,
    [...terms, ...terms],
  );

  // Exact matches, then the fewest conjugation steps, then row order
  const matches: {
    id: number;
    reasons: InflectionReason[];
    rank: number;
    candidate: number;
  }[] = [];
  candidates.forEach((c, ci) => {
    exactRows.forEach((row, ri) => {
      if (row.reading !== c.term) return;
      const cls = c.wordClass;
      if (
        cls === "vs-noun"
          ? row.pos !== "vs"
          : cls && !(row.pos && posMatches(cls, row.pos))
      )
        return;
      const rank = ci < 1 + kanaForms.length ? -1 : c.reasons.length;
      matches.push({
        id: row.entry_id,
        reasons: c.reasons,
        rank: rank * 1e6 + ri,
        candidate: ci,
      });
    });
  });
  matches.sort((a, b) => a.rank - b.rank);
  // A noun that takes する (勉強しました → 勉強) only when no verb or adjective matched,
  // so しました stays 為る and does not also find 揣摩 (しま)
  const suruNounOnly = candidates.every(
    (c, ci) =>
      c.wordClass === undefined ||
      c.wordClass === "vs-noun" ||
      !matches.some((m) => m.candidate === ci),
  );
  const inflections = new Map<number, InflectionReason[]>();
  for (const m of matches) {
    if (candidates[m.candidate].wordClass === "vs-noun" && !suruNounOnly)
      continue;
    if (!inflections.has(m.id)) inflections.set(m.id, m.reasons);
  }

  // Readings in any script the query was typed as, meanings in English and the UI language
  const readingTerms = [q, ...kanaForms].map((t) => `%${t}%`);
  const readingWhere = readingTerms.map(() => "reading LIKE ?").join(" OR ");
  const results = await db.getAllAsync<{ entry_id: number }>(
    `SELECT DISTINCT entry_id FROM (
       SELECT entry_id FROM vocab_kanji_element
       WHERE ${readingWhere}
       UNION
       SELECT entry_id FROM vocab_kana_element
       WHERE ${readingWhere}
       UNION
       SELECT vs.entry_id FROM vocab_sense vs
       JOIN vocab_sense_gloss vsg ON vsg.sense_id = vs.id
       WHERE vsg.gloss_text LIKE ?
         -- English plus the UI language, not every stored language
         AND (vsg.language IS NULL OR vsg.language IN ('eng', ?))
     )
     LIMIT ?`,
    [...readingTerms, ...readingTerms, `%${q}%`, localGlossLanguage(), limit],
  );

  const ids = [...inflections.keys(), ...results.map((r) => r.entry_id)];
  const words = await getVocabByIds([...new Set(ids)].slice(0, limit));
  return words.map((w) => {
    const inflection = inflections.get(w.id);
    return inflection?.length ? { ...w, inflection } : w;
  });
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
    `SELECT s.sentence, ${SENTENCE_TRANSLATION_SQL} AS translation, s.furigana, s.score
     FROM sentence s
     WHERE s.sentence LIKE ?
     ORDER BY s.score ASC
     LIMIT ? OFFSET ?`,
    [meaningLanguage(), `%${text}%`, limit, offset],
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

  return getVocabByIds(results.map((r) => r.entry_id));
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

  return getVocabByIds(results.map((r) => r.jmdict_seq));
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

  return getVocabByIds(results.map((r) => r.entry_id));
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

// SQLite caps bound variables per statement; stay well under it
const ID_CHUNK_SIZE = 500;

// Get multiple vocabulary words by IDs: same words as getVocabById for each
// id, in the order given, skipping ids without a kana reading
export const getVocabByIds = async (ids: number[]): Promise<VocabWord[]> => {
  const unique = [...new Set(ids)].filter(Number.isInteger);
  if (unique.length === 0) return [];

  const db = await getAppDataDatabase();
  const words = new Map<number, VocabWord>();

  for (let start = 0; start < unique.length; start += ID_CHUNK_SIZE) {
    const chunk = unique.slice(start, start + ID_CHUNK_SIZE);
    const idList = `WITH ids(id) AS (VALUES ${chunk.map(() => "(?)").join(",")})`;

    // Main kanji and kana forms (same pick as getVocabById) and their furigana
    const forms = await db.getAllAsync<{
      entry_id: number;
      kana: string;
      kanji: string | null;
      furigana: string | null;
    }>(
      `${idList},
       Kanji AS (
         SELECT entry_id, reading, ROW_NUMBER() OVER (
           PARTITION BY entry_id ORDER BY priority ASC NULLS LAST, element_id ASC
         ) AS rn
         FROM vocab_kanji_element WHERE entry_id IN ids AND ${NOT_RARE_KANJI}
       ),
       Kana AS (
         SELECT entry_id, reading, ROW_NUMBER() OVER (
           PARTITION BY entry_id ORDER BY priority ASC NULLS LAST, element_id ASC
         ) AS rn
         FROM vocab_kana_element WHERE entry_id IN ids
       )
       SELECT ka.entry_id, ka.reading AS kana, kj.reading AS kanji, f.furigana
       FROM Kana ka
       LEFT JOIN Kanji kj ON kj.entry_id = ka.entry_id AND kj.rn = 1
       LEFT JOIN vocab_furigana f ON f.text = kj.reading AND f.reading = ka.reading
       WHERE ka.rn = 1`,
      chunk,
    );
    if (forms.length === 0) continue;

    // Senses with glosses, POS and info, as in getVocabById
    const sensesRaw = await db.getAllAsync<{
      entry_id: number;
      sense_id: number;
      gloss_en: string | null;
      gloss_local: string | null;
      pos: string | null;
      info: string | null;
    }>(
      `${idList},
       Senses AS (SELECT id, entry_id FROM vocab_sense WHERE entry_id IN ids),
       SenseIds AS (SELECT id FROM Senses),
       GlossesEn AS (
         SELECT sense_id, GROUP_CONCAT(gloss_text, '|' ORDER BY ord) as glosses
         FROM vocab_sense_gloss
         WHERE sense_id IN SenseIds AND (language IS NULL OR language = 'eng')
         GROUP BY sense_id
       ),
       GlossesLocal AS (
         SELECT sense_id, GROUP_CONCAT(gloss_text, '|' ORDER BY ord) as glosses
         FROM vocab_sense_gloss
         WHERE sense_id IN SenseIds AND language = ?
         GROUP BY sense_id
       ),
       PosData AS (
         SELECT vsp.sense_id, GROUP_CONCAT(ve.explanation, '|') as explanations
         FROM vocab_sense_part_of_speech vsp
         JOIN vocab_entity ve ON ve.name = vsp.part_of_speech
         WHERE vsp.sense_id IN SenseIds
         GROUP BY vsp.sense_id
       ),
       InfoData AS (
         SELECT sense_id, GROUP_CONCAT(information, '|') as info
         FROM vocab_sense_information
         WHERE sense_id IN SenseIds
         GROUP BY sense_id
       )
       SELECT
         s.entry_id,
         s.id as sense_id,
         ge.glosses as gloss_en,
         gv.glosses as gloss_local,
         p.explanations as pos,
         i.info as info
       FROM Senses s
       LEFT JOIN GlossesEn ge ON s.id = ge.sense_id
       LEFT JOIN GlossesLocal gv ON s.id = gv.sense_id
       LEFT JOIN PosData p ON s.id = p.sense_id
       LEFT JOIN InfoData i ON s.id = i.sense_id
       ORDER BY s.entry_id, s.id`,
      [...chunk, localGlossLanguage()],
    );

    const sensesByEntry = new Map<number, VocabSense[]>();
    for (const row of sensesRaw) {
      const senses = sensesByEntry.get(row.entry_id) ?? [];
      senses.push({
        id: row.sense_id,
        partsOfSpeech: row.pos ? row.pos.split("|").filter(Boolean) : [],
        meanings: row.gloss_en ? row.gloss_en.split("|").filter(Boolean) : [],
        meaningsLocal: row.gloss_local
          ? row.gloss_local.split("|").filter(Boolean)
          : [],
        info: row.info || undefined,
      });
      sensesByEntry.set(row.entry_id, senses);
    }

    for (const form of forms) {
      const senses = sensesByEntry.get(form.entry_id) ?? [];
      words.set(form.entry_id, {
        id: form.entry_id,
        expression: form.kanji,
        kanaExpression: form.kana,
        furigana: form.kanji ? parseFurigana(form.furigana) : [],
        senses,
        meanings: senses.flatMap((s) => s.meanings),
        meaningsLocal: senses.flatMap((s) => s.meaningsLocal),
        partsOfSpeech: [...new Set(senses.flatMap((s) => s.partsOfSpeech))],
      });
    }
  }

  return ids.flatMap((id) => {
    const word = words.get(id);
    return word ? [word] : [];
  });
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

// --- JLPT drill (漢字読み / 表記) ---

const SENTENCE_MAX_LENGTH = 40;

// JLPT level per kanji (n5 → 5 … n1 → 1), loaded once
let jlptKanjiLevels: Map<string, number> | null = null;
export const getJlptKanjiLevels = async (): Promise<Map<string, number>> => {
  if (jlptKanjiLevels) return jlptKanjiLevels;
  const db = await getAppDataDatabase();
  const rows = await db.getAllAsync<{ kanji: string; level: number }>(
    `SELECT kanji, MAX(CAST(substr(class, 2) AS INTEGER)) AS level
     FROM kanji_classification
     WHERE class IN ('n1', 'n2', 'n3', 'n4', 'n5')
     GROUP BY kanji`,
  );
  jlptKanjiLevels = new Map(rows.map((r) => [r.kanji, r.level]));
  return jlptKanjiLevels;
};

// Random JLPT words of a level that have a sentence containing them verbatim
export const getJlptDrillVocabIds = async (
  level: number,
  limit: number,
): Promise<number[]> => {
  const db = await getAppDataDatabase();
  const rows = await db.getAllAsync<{ id: number }>(
    `SELECT DISTINCT c.jmdict_seq AS id
     FROM vocab_deck_card c
     JOIN vocab_sense vs ON vs.entry_id = c.jmdict_seq
     JOIN vocab_sense_example e ON e.sense_id = vs.id
     JOIN sentence s ON s.tatoeba_id = e.tatoeba_id
     WHERE c.deck = ? AND e.reading = c.kanji
       AND instr(s.sentence, e.reading) > 0
       AND length(s.sentence) <= ?
     ORDER BY RANDOM()
     LIMIT ?`,
    [`n${level}`, SENTENCE_MAX_LENGTH, limit],
  );
  return rows.map((r) => r.id);
};

// Spellings, readings, level and candidate sentences of each word (in
// order). Sentences come from its dictionary examples, else any sentence
// containing its main spelling.
export const getJlptDrillWords = async (
  ids: number[],
): Promise<JlptWordData[]> => {
  if (ids.length === 0) return [];
  const db = await getAppDataDatabase();
  const inIds = ids.map(() => "?").join(",");
  type Form = { id: number; reading: string };
  const [spellings, readings, levels, examples] = await Promise.all([
    db.getAllAsync<Form>(
      `SELECT entry_id AS id, reading FROM vocab_kanji_element
       WHERE entry_id IN (${inIds}) ORDER BY element_id`,
      ids,
    ),
    db.getAllAsync<Form>(
      `SELECT entry_id AS id, reading FROM vocab_kana_element
       WHERE entry_id IN (${inIds}) ORDER BY element_id`,
      ids,
    ),
    db.getAllAsync<{ id: number; level: number }>(
      `SELECT jmdict_seq AS id, MAX(CAST(substr(deck, 2) AS INTEGER)) AS level
       FROM vocab_deck_card
       WHERE jmdict_seq IN (${inIds}) AND deck IN ('n1', 'n2', 'n3', 'n4', 'n5')
       GROUP BY jmdict_seq`,
      ids,
    ),
    db.getAllAsync<{
      id: number;
      sentence: string;
      translation: string;
      furigana: string;
    }>(
      `SELECT DISTINCT vs.entry_id AS id, s.sentence, ${SENTENCE_TRANSLATION_SQL} AS translation, s.furigana
       FROM vocab_sense vs
       JOIN vocab_sense_example e ON e.sense_id = vs.id
       JOIN sentence s ON s.tatoeba_id = e.tatoeba_id
       WHERE vs.entry_id IN (${inIds}) AND instr(s.sentence, e.reading) > 0
         AND e.reading IN (
           SELECT reading FROM vocab_kanji_element WHERE entry_id = vs.entry_id
         )
         AND length(s.sentence) <= ?`,
      [meaningLanguage(), ...ids, SENTENCE_MAX_LENGTH],
    ),
  ]);

  const byId = <T extends { id: number }>(rows: T[]) => {
    const map = new Map<number, T[]>();
    for (const row of rows) map.set(row.id, [...(map.get(row.id) ?? []), row]);
    return map;
  };
  const spellingsById = byId(spellings);
  const readingsById = byId(readings);
  const examplesById = byId(examples);
  const levelById = new Map(levels.map((r) => [r.id, r.level]));

  const words: JlptWordData[] = [];
  for (const id of ids) {
    const forms = (spellingsById.get(id) ?? []).map((r) => r.reading);
    const kana = (readingsById.get(id) ?? []).map((r) => r.reading);
    if (forms.length === 0 || kana.length === 0) continue;
    let rows = (examplesById.get(id) ?? []).slice(0, 20);
    if (rows.length === 0) {
      rows = (
        await db.getAllAsync<{
          sentence: string;
          translation: string;
          furigana: string;
        }>(
          `SELECT sentence, translation, furigana FROM sentence
           WHERE instr(sentence, ?) > 0 AND length(sentence) <= ?
           LIMIT 20`,
          [forms[0], SENTENCE_MAX_LENGTH],
        )
      ).map((r) => ({ ...r, id }));
    }
    words.push({
      id,
      level: levelById.get(id) ?? null,
      spellings: forms,
      readings: kana,
      sentences: rows.map((r) => ({
        sentence: r.sentence,
        translation: r.translation,
        furigana: parseFurigana(r.furigana),
      })),
    });
  }
  return words;
};

// Real-word wrong options for a word (JLPT vocabulary first)
// Look-alike swaps cost a query per kanji, so only 表記 questions ask.
export const getJlptDistractors = async (
  id: number,
  word: string,
  reading: string,
  withLookAlikes: boolean,
): Promise<JlptDistractors> => {
  const db = await getAppDataDatabase();
  const kanji = [
    ...new Set([...word].filter((c) => /\p{Script=Han}/u.test(c))),
  ];
  const length = [...reading].length;

  // Words sharing one of its kanji: their readings and spellings
  const shared = (
    await Promise.all(
      kanji.map((k) =>
        db.getAllAsync<{ spelling: string; kana: string }>(
          `SELECT DISTINCT ke.reading AS spelling, ka.reading AS kana
           FROM vocab_kanji_element ke
           JOIN vocab_kana_element ka ON ka.entry_id = ke.entry_id
           WHERE instr(ke.reading, ?) > 0 AND ke.entry_id <> ?
             AND ke.priority IS NOT NULL
             AND abs(length(ka.reading) - ?) <= 1
           ORDER BY ke.entry_id IN (SELECT jmdict_seq FROM vocab_deck_card) DESC,
             RANDOM()
           LIMIT 8`,
          [k, id, length],
        ),
      ),
    )
  ).flat();

  // Same reading, other word (きかん: 期間 / 機関)
  const homophones = await db.getAllAsync<{ spelling: string }>(
    `SELECT DISTINCT ke.reading AS spelling
     FROM vocab_kana_element ka
     JOIN vocab_kanji_element ke ON ke.entry_id = ka.entry_id
     WHERE ka.reading = ? AND ka.entry_id <> ? AND ke.priority IS NOT NULL
     LIMIT 6`,
    [reading, id],
  );

  // A look-alike kanji swapped in, when that makes a real word (待つ → 持つ)
  const swaps = !withLookAlikes
    ? []
    : (
        await Promise.all(
          kanji.map(async (k) =>
            (await getLookAlikeKanji(k, 6)).map((other) =>
              word.replaceAll(k, other),
            ),
          ),
        )
      ).flat();
  const lookAlikes =
    swaps.length === 0
      ? []
      : await db.getAllAsync<{ spelling: string }>(
          `SELECT DISTINCT reading AS spelling FROM vocab_kanji_element
           WHERE reading IN (${swaps.map(() => "?").join(",")})`,
          swaps,
        );

  // Other readings of the same spelling are right too (一日: ついたち)
  const sameSpelling = await db.getAllAsync<{ kana: string }>(
    `SELECT DISTINCT ka.reading AS kana
     FROM vocab_kanji_element ke
     JOIN vocab_kana_element ka ON ka.entry_id = ke.entry_id
     WHERE ke.reading = ?`,
    [word],
  );

  return {
    similarReadings: shared.map((r) => r.kana),
    randomReadings: await getReadingOptions(reading, 12),
    invalidReadings: sameSpelling.map((r) => r.kana),
    spellings: [
      ...lookAlikes.map((r) => r.spelling),
      ...homophones.map((r) => r.spelling),
      ...shared.map((r) => r.spelling),
    ],
  };
};
