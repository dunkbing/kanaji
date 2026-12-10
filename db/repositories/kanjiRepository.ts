import {
  getAppDataDatabase,
  GENKI_KANJI,
  MARUGOTO_LEVELS,
  MINNA_KANJI,
} from "../database";
import type { Kanji } from "@/types";
import { mergeLookAlikes } from "@/lib/look-alikes";
import {
  getLocalExpressionMeanings,
  getLocalKanjiMeanings,
  hasL10nTables,
  meaningLanguage,
} from "./local-meanings";

// Kanji Data Repository - reads from bundled app data database

interface KanjiDataRow {
  kanji: string;
  frequency: number | null;
  variantFamily: string | null;
  hanviet: string | null;
}

interface KanjiReadingRow {
  kanji: string;
  reading_type: string;
  reading: string;
}

interface KanjiMeaningRow {
  kanji: string;
  meaning: string;
  meaning_vi: string | null;
  priority: number;
}

interface KanjiClassificationRow {
  kanji: string;
  class: string;
}

interface CharacterStrokeRow {
  character: string;
  stroke_number: number;
  stroke_path: string;
}

// Results of slow lookups in the bundled, read-only DB never change, so
// keep recent ones in memory (practice screens ask for the same kanji again).
// Callers get a fresh array each time, so sorting/shuffling it is safe.
const MEMO_LIMIT = 300;
const memoize = <A extends unknown[], T>(
  load: (...args: A) => Promise<T[]>,
): ((...args: A) => Promise<T[]>) => {
  const cache = new Map<string, Promise<T[]>>();
  return async (...args) => {
    const key = JSON.stringify(args);
    let pending = cache.get(key);
    if (!pending) {
      pending = load(...args);
      cache.set(key, pending);
      pending.catch(() => cache.delete(key));
      if (cache.size > MEMO_LIMIT) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
    }
    return (await pending).slice();
  };
};

// Get kanji by character
export const getKanji = async (character: string): Promise<Kanji | null> => {
  const db = await getAppDataDatabase();

  // Get basic kanji data
  const kanjiData = await db.getFirstAsync<KanjiDataRow>(
    "SELECT kanji, frequency, variantFamily, hanviet FROM kanji_data WHERE kanji = ?",
    [character],
  );

  if (!kanjiData) return null;

  // Get readings
  const readings = await db.getAllAsync<KanjiReadingRow>(
    "SELECT kanji, reading_type, reading FROM kanji_reading WHERE kanji = ?",
    [character],
  );

  // Get meanings
  const meanings = await db.getAllAsync<KanjiMeaningRow>(
    "SELECT kanji, meaning, meaning_vi, priority FROM kanji_meaning WHERE kanji = ? ORDER BY priority ASC",
    [character],
  );

  // Get classifications (JLPT level, grade, etc.)
  const classifications = await db.getAllAsync<KanjiClassificationRow>(
    "SELECT kanji, class FROM kanji_classification WHERE kanji = ?",
    [character],
  );

  // Get strokes
  const strokes = await db.getAllAsync<CharacterStrokeRow>(
    "SELECT character, stroke_number, stroke_path FROM character_stroke WHERE character = ? ORDER BY stroke_number ASC",
    [character],
  );

  const onReadings: string[] = [];
  const kunReadings: string[] = [];

  for (const r of readings) {
    if (r.reading_type === "on") {
      onReadings.push(r.reading);
    } else if (r.reading_type === "kun") {
      kunReadings.push(r.reading);
    }
  }

  // Extract JLPT level from classifications (stored as 'n1', 'n2', etc.)
  let jlptLevel: number | undefined;
  for (const c of classifications) {
    const match = c.class.match(/^n(\d)$/);
    if (match) {
      jlptLevel = parseInt(match[1], 10);
      break;
    }
  }

  return {
    character: kanjiData.kanji,
    meanings: meanings.map((m) => m.meaning),
    meaningsLocal:
      (await getLocalKanjiMeanings(db, [character])).get(character) ?? [],
    onReadings,
    kunReadings,
    hanviet: kanjiData.hanviet ?? undefined,
    strokeCount: strokes.length,
    strokes: strokes.map((s) => s.stroke_path),
    frequency: kanjiData.frequency ?? undefined,
    jlptLevel,
  };
};

// Get character strokes
export const getCharacterStrokes = async (
  character: string,
): Promise<string[]> => {
  const db = await getAppDataDatabase();
  const strokes = await db.getAllAsync<CharacterStrokeRow>(
    "SELECT stroke_path FROM character_stroke WHERE character = ? ORDER BY stroke_number ASC",
    [character],
  );
  return strokes.map((s) => s.stroke_path);
};

// Search kanji by reading
export const searchKanjiByReading = async (
  reading: string,
  limit = 50,
): Promise<Kanji[]> => {
  const db = await getAppDataDatabase();

  const results = await db.getAllAsync<{ kanji: string }>(
    `SELECT DISTINCT kanji FROM kanji_reading
     WHERE reading LIKE ?
     LIMIT ?`,
    [`%${reading}%`, limit],
  );

  const kanjiList: Kanji[] = [];
  for (const r of results) {
    const kanji = await getKanji(r.kanji);
    if (kanji) {
      kanjiList.push(kanji);
    }
  }

  return kanjiList;
};

// Get kanji by JLPT level
export const getKanjiByJlptLevel = async (level: number): Promise<Kanji[]> => {
  const db = await getAppDataDatabase();

  // JLPT classifications are stored as 'n1', 'n2', etc. (not 'jlpt_n1')
  const results = await db.getAllAsync<{ kanji: string }>(
    `SELECT DISTINCT kanji FROM kanji_classification
     WHERE class = ?`,
    [`n${level}`],
  );

  const kanjiList: Kanji[] = [];
  for (const r of results) {
    const kanji = await getKanji(r.kanji);
    if (kanji) {
      kanjiList.push(kanji);
    }
  }

  return kanjiList;
};

// Get kanji characters by JLPT level (just the characters)
export const getKanjiCharactersByJlptLevel = async (
  level: number,
): Promise<string[]> => {
  const db = await getAppDataDatabase();

  // JLPT classifications are stored as 'n1', 'n2', etc. (not 'jlpt_n1')
  const results = await db.getAllAsync<{ kanji: string }>(
    `SELECT DISTINCT kanji FROM kanji_classification
     WHERE class = ?`,
    [`n${level}`],
  );

  console.log(`[kanjiRepository] JLPT N${level} kanji count:`, results.length);
  return results.map((r) => r.kanji);
};

// Get all hiragana characters
export const getHiraganaCharacters = async (): Promise<string[]> => {
  const db = await getAppDataDatabase();

  // Use Unicode range for hiragana: U+3040 to U+309F
  const results = await db.getAllAsync<{ character: string }>(
    `SELECT DISTINCT character FROM character_stroke
     WHERE unicode(character) >= 12352 AND unicode(character) <= 12447
     ORDER BY character`,
  );

  console.log("[kanjiRepository] Hiragana count:", results.length);
  return results.map((r) => r.character);
};

// Get all katakana characters
export const getKatakanaCharacters = async (): Promise<string[]> => {
  const db = await getAppDataDatabase();

  // Use Unicode range for katakana: U+30A0 to U+30FF
  const results = await db.getAllAsync<{ character: string }>(
    `SELECT DISTINCT character FROM character_stroke
     WHERE unicode(character) >= 12448 AND unicode(character) <= 12543
     ORDER BY character`,
  );

  console.log("[kanjiRepository] Katakana count:", results.length);
  return results.map((r) => r.character);
};

// Get kanji count by JLPT level
export const getKanjiCountByJlptLevel = async (
  level: number,
): Promise<number> => {
  const db = await getAppDataDatabase();

  // JLPT classifications are stored as 'n1', 'n2', etc. (not 'jlpt_n1')
  const result = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(DISTINCT kanji) as count FROM kanji_classification
     WHERE class = ?`,
    [`n${level}`],
  );

  return result?.count ?? 0;
};

// Get kanji characters by grade level (Jouyou kanji)
export const getKanjiCharactersByGradeLevel = async (
  grade: number,
): Promise<string[]> => {
  const db = await getAppDataDatabase();

  // Grade classifications are stored as 'g1', 'g2', etc.
  const results = await db.getAllAsync<{ kanji: string }>(
    `SELECT DISTINCT kanji FROM kanji_classification
     WHERE class = ?`,
    [`g${grade}`],
  );

  console.log(`[kanjiRepository] Grade ${grade} kanji count:`, results.length);
  return results.map((r) => r.kanji);
};

// Get kanji characters by WaniKani level
export const getKanjiCharactersByWanikaniLevel = async (
  level: number,
): Promise<string[]> => {
  const db = await getAppDataDatabase();

  // WaniKani classifications are stored as 'w1', 'w2', etc.
  const results = await db.getAllAsync<{ kanji: string }>(
    `SELECT DISTINCT kanji FROM kanji_classification
     WHERE class = ?`,
    [`w${level}`],
  );

  console.log(
    `[kanjiRepository] WaniKani level ${level} kanji count:`,
    results.length,
  );
  return results.map((r) => r.kanji);
};

// Get kanji characters by Minna no Nihongo lesson
export const getKanjiCharactersByMinnaLesson = async (
  lesson: number,
): Promise<string[]> => {
  const characters = MINNA_KANJI[lesson] || [];
  console.log(
    `[kanjiRepository] Minna lesson ${lesson} kanji count:`,
    characters.length,
  );
  return characters;
};

// Get kanji characters by Genki (3rd edition) lesson (3-23)
export const getKanjiCharactersByGenkiLesson = async (
  lesson: number,
): Promise<string[]> => GENKI_KANJI[lesson] ?? [];

// Get kanji characters by Marugoto book (1-based index into MARUGOTO_LEVELS)
export const getKanjiCharactersByMarugotoLevel = async (
  index: number,
): Promise<string[]> => MARUGOTO_LEVELS[index - 1]?.kanji ?? [];

// Get total kanji count
export const getTotalKanjiCount = async (): Promise<number> => {
  const db = await getAppDataDatabase();

  const result = await db.getFirstAsync<{ count: number }>(
    "SELECT COUNT(*) as count FROM kanji_data",
  );

  return result?.count ?? 0;
};

// Get characters with stroke data
export const getAllCharactersWithStrokes = async (): Promise<string[]> => {
  const db = await getAppDataDatabase();

  const results = await db.getAllAsync<{ character: string }>(
    "SELECT DISTINCT character FROM character_stroke ORDER BY character",
  );

  return results.map((r) => r.character);
};

// Search characters (kanji, hiragana, katakana)
export const searchCharacters = async (
  query: string,
  limit = 50,
): Promise<string[]> => {
  const db = await getAppDataDatabase();

  // If query is a single character, search exact match first
  if (query.length === 1) {
    const exact = await db.getFirstAsync<{ character: string }>(
      "SELECT character FROM character_stroke WHERE character = ?",
      [query],
    );
    if (exact) {
      return [exact.character];
    }
  }

  // Search in kanji meanings
  const meaningResults = await db.getAllAsync<{ kanji: string }>(
    `SELECT DISTINCT kanji FROM kanji_meaning
     WHERE meaning LIKE ? OR (? = 'vi' AND meaning_vi LIKE ?)
     UNION
     SELECT kanji FROM kanji_meaning_l10n WHERE lang = ? AND meaning LIKE ?
     LIMIT ?`,
    [
      `%${query}%`,
      meaningLanguage(),
      `%${query}%`,
      meaningLanguage(),
      `%${query}%`,
      limit,
    ],
  );

  // Search in kanji readings
  const readingResults = await db.getAllAsync<{ kanji: string }>(
    `SELECT DISTINCT kanji FROM kanji_reading
     WHERE reading LIKE ?
     LIMIT ?`,
    [`%${query}%`, limit],
  );

  // Combine and deduplicate
  const characters = new Set<string>();
  for (const r of meaningResults) {
    characters.add(r.kanji);
  }
  for (const r of readingResults) {
    characters.add(r.kanji);
  }

  return Array.from(characters).slice(0, limit);
};

// Furigana segment type for rendering
export interface FuriganaSegment {
  text: string;
  annotation?: string;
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

// Expression/word type for words containing a character
export interface ExpressionWord {
  id: number;
  expression: string;
  reading: string;
  furigana: FuriganaSegment[];
  meaning: string;
  meaningLocal: string; // in the UI language when not English; empty = use meaning
}

// Get expressions/words containing a specific character
// Scans ~95k expressions with LIKE '%x%', hence memoized (per UI language)
const loadExpressionsContainingCharacter = memoize(
  async (
    character: string,
    limit: number,
    lang: string,
  ): Promise<ExpressionWord[]> => {
    const db = await getAppDataDatabase();

    const results = await db.getAllAsync<{
      expression_id: number;
      expression: string;
      kana_expression: string | null;
      furigana: string | null;
      meanings: string;
      meanings_vi: string;
    }>(
      `SELECT er.expression_id, er.expression, er.kana_expression, er.furigana,
            GROUP_CONCAT(em.meaning, '; ') as meanings,
            GROUP_CONCAT(em.meaning_vi, '; ') as meanings_vi
     FROM expression_reading er
     JOIN expression_meaning em ON er.expression_id = em.expression_id
     WHERE er.expression LIKE ? AND er.expression != ?
     GROUP BY er.expression_id
     ORDER BY er.rank ASC, LENGTH(er.expression) ASC
     LIMIT ?`,
      [`%${character}%`, character, limit],
    );

    const local = await getLocalExpressionMeanings(
      db,
      results.map((r) => r.expression_id),
      lang,
    );
    return results.map((r) => ({
      id: r.expression_id,
      expression: r.expression,
      reading: r.kana_expression || "",
      furigana: parseFurigana(r.furigana),
      meaning: r.meanings,
      meaningLocal:
        lang === "vi"
          ? r.meanings_vi
          : (local.get(r.expression_id) ?? []).slice(0, 3).join("; "),
    }));
  },
);

export const getExpressionsContainingCharacter = (
  character: string,
  limit = 20,
): Promise<ExpressionWord[]> =>
  loadExpressionsContainingCharacter(character, limit, meaningLanguage());

// Search result type for search screen
export interface KanjiSearchResult {
  kanji: string;
  meanings: string[];
  meaningsLocal: string[]; // in the UI language when not English; empty = use meanings
  readings: string[];
  strokeCount: number;
  jlptLevel?: number;
}

// Readings are stored as katakana on'yomi (ガク) and hiragana kun'yomi with
// okurigana and affix marks (まな.ぶ, -しる). Search matches either kana
// script and ignores the marks, so がく and まなぶ both find 学.
const shiftKana = (text: string, from: number, to: number, offset: number) =>
  Array.from(text, (ch) => {
    const code = ch.codePointAt(0) ?? 0;
    return code >= from && code <= to
      ? String.fromCodePoint(code + offset)
      : ch;
  }).join("");
const toKatakana = (text: string) => shiftKana(text, 0x3041, 0x3096, 0x60);
const toHiragana = (text: string) => shiftKana(text, 0x30a1, 0x30f6, -0x60);
const BARE_READING = "REPLACE(REPLACE(reading, '.', ''), '-', '')";
// Same as BARE_READING for a single reading: まな.ぶ → まなぶ, -しる → しる
export const stripReadingMarks = (reading: string) =>
  reading.replaceAll(".", "").replaceAll("-", "");

// Advanced search with filters - optimized with batch queries
export const searchKanji = async (options: {
  query?: string;
  jlptLevel?: number;
  strokeCount?: number | null; // null for 11+
  limit?: number;
  language?: string; // UI language: picks which meanings the query matches
}): Promise<KanjiSearchResult[]> => {
  const db = await getAppDataDatabase();
  const {
    query,
    jlptLevel,
    strokeCount,
    limit = 50,
    language = "en",
  } = options;

  // If no filters and no query, return empty
  if (!jlptLevel && strokeCount === undefined && (!query || !query.trim())) {
    return [];
  }

  // Build dynamic query with all filters
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  // Base query with stroke counts
  let baseQuery = `
    WITH stroke_counts AS (
      SELECT character, COUNT(*) as stroke_count
      FROM character_stroke
      GROUP BY character
    )
    SELECT DISTINCT kd.kanji
    FROM kanji_data kd
    INNER JOIN stroke_counts sc ON kd.kanji = sc.character
  `;

  // Add JLPT filter join
  if (jlptLevel) {
    baseQuery += ` INNER JOIN kanji_classification kc ON kd.kanji = kc.kanji AND kc.class = ?`;
    params.push(`n${jlptLevel}`);
  }

  // Add stroke count filter
  if (strokeCount !== undefined) {
    if (strokeCount === null) {
      conditions.push("sc.stroke_count >= 11");
    } else {
      conditions.push("sc.stroke_count = ?");
      params.push(strokeCount);
    }
  }

  // Add query filter (search in meanings, readings and Hán Việt)
  // Vietnamese keyboards can send decomposed accents (NFD) and SQLite's LIKE
  // only ignores case for ASCII, so match the DB's lowercase NFC text
  const q = query?.trim().normalize("NFC").toLowerCase() ?? "";
  // Ranks exact kanji / Hán Việt / reading matches first so the LIMIT doesn't cut them
  let orderBy = "";
  const kana = [toHiragana(q), toKatakana(q)];
  // Vietnamese meanings and Hán Việt readings match only in the Vietnamese UI
  const vi = language === "vi";
  // Several kanji (typed, pasted or scanned from a photo): list each one in text order
  const chars = Array.from(q.replace(/\s/g, ""));
  const multiKanji =
    chars.length > 1 && chars.every((c) => /\p{Script=Han}/u.test(c));
  if (multiKanji) {
    const unique = [...new Set(chars)];
    conditions.push(`kd.kanji IN (${unique.map(() => "?").join(",")})`);
    params.push(...unique);
    orderBy = "ORDER BY instr(?, kd.kanji)";
  } else if (q) {
    const meaningFilter = vi ? "meaning_vi LIKE ?" : "meaning LIKE ?";

    // es/pt also match their own meanings (English still matches too)
    const l10n = hasL10nTables(language);

    conditions.push(`(
      kd.kanji = ? OR
      ${vi ? "kd.hanviet LIKE ? OR" : ""}
      kd.kanji IN (SELECT kanji FROM kanji_meaning WHERE ${meaningFilter}) OR
      ${l10n ? "kd.kanji IN (SELECT kanji FROM kanji_meaning_l10n WHERE lang = ? AND meaning LIKE ?) OR" : ""}
      kd.kanji IN (SELECT kanji FROM kanji_reading WHERE ${BARE_READING} LIKE ? OR ${BARE_READING} LIKE ?)
    )`);
    params.push(
      q,
      ...(vi ? [`%${q}%`] : []),
      `%${q}%`,
      ...(l10n ? [language, `%${q}%`] : []),
      ...kana.map((k) => `%${k}%`),
    );

    orderBy = `ORDER BY
      CASE WHEN kd.kanji = ? THEN 0
           ${vi ? "WHEN ', ' || kd.hanviet || ',' LIKE ? THEN 1" : ""}
           WHEN kd.kanji IN (SELECT kanji FROM kanji_reading WHERE ${BARE_READING} IN (?, ?)) THEN 1
           ELSE 2 END,
      kd.frequency IS NULL, kd.frequency`;
  }

  if (conditions.length > 0) {
    baseQuery += ` WHERE ${conditions.join(" AND ")}`;
  }

  baseQuery += ` ${orderBy} LIMIT ?`;
  if (multiKanji) params.push(chars.join(""));
  else if (q) params.push(q, ...(vi ? [`%, ${q},%`] : []), ...kana);
  params.push(multiKanji ? Math.max(limit, new Set(chars).size) : limit);

  const kanjiList = await db.getAllAsync<{ kanji: string }>(baseQuery, params);

  if (kanjiList.length === 0) {
    return [];
  }

  // Batch queries to avoid N+1
  const kanjiChars = kanjiList.map((k) => k.kanji);
  const placeholders = kanjiChars.map(() => "?").join(",");

  const [allMeanings, allReadings, allStrokes, allJlpt] = await Promise.all([
    db.getAllAsync<{
      kanji: string;
      meaning: string;
      meaning_vi: string | null;
      priority: number;
    }>(
      `SELECT kanji, meaning, meaning_vi, priority FROM kanji_meaning
       WHERE kanji IN (${placeholders}) ORDER BY kanji, priority ASC`,
      kanjiChars,
    ),
    db.getAllAsync<{ kanji: string; reading: string }>(
      `SELECT kanji, reading FROM kanji_reading WHERE kanji IN (${placeholders})`,
      kanjiChars,
    ),
    db.getAllAsync<{ character: string; count: number }>(
      `SELECT character, COUNT(*) as count FROM character_stroke
       WHERE character IN (${placeholders}) GROUP BY character`,
      kanjiChars,
    ),
    db.getAllAsync<{ kanji: string; class: string }>(
      `SELECT kanji, class FROM kanji_classification
       WHERE kanji IN (${placeholders}) AND class LIKE 'n%'`,
      kanjiChars,
    ),
  ]);

  // Group data by kanji
  const meaningsByKanji = new Map<
    string,
    { meaning: string; meaning_vi: string | null }[]
  >();
  const readingsByKanji = new Map<string, string[]>();
  const strokesByKanji = new Map<string, number>();
  const jlptByKanji = new Map<string, number>();

  for (const m of allMeanings) {
    if (!meaningsByKanji.has(m.kanji)) {
      meaningsByKanji.set(m.kanji, []);
    }
    const arr = meaningsByKanji.get(m.kanji)!;
    if (arr.length < 3) {
      arr.push({ meaning: m.meaning, meaning_vi: m.meaning_vi });
    }
  }

  for (const r of allReadings) {
    if (!readingsByKanji.has(r.kanji)) {
      readingsByKanji.set(r.kanji, []);
    }
    const arr = readingsByKanji.get(r.kanji)!;
    if (arr.length < 4) {
      arr.push(r.reading);
    }
  }

  for (const s of allStrokes) {
    strokesByKanji.set(s.character, s.count);
  }

  for (const j of allJlpt) {
    jlptByKanji.set(j.kanji, parseInt(j.class.replace("n", ""), 10));
  }

  const local = await getLocalKanjiMeanings(db, kanjiChars);
  return kanjiList.map(({ kanji }) => {
    const meanings = meaningsByKanji.get(kanji) || [];
    return {
      kanji,
      meanings: meanings.map((m) => m.meaning),
      meaningsLocal: (local.get(kanji) ?? []).slice(0, 3),
      readings: readingsByKanji.get(kanji) || [],
      strokeCount: strokesByKanji.get(kanji) || 0,
      jlptLevel: jlptByKanji.get(kanji),
    };
  });
};

// Get random kanji for browse section - optimized with batch queries
export const getRandomKanji = async (
  count = 12,
): Promise<KanjiSearchResult[]> => {
  const db = await getAppDataDatabase();

  // Get random kanji that have stroke data
  const kanjiList = await db.getAllAsync<{ kanji: string }>(
    `SELECT DISTINCT kd.kanji FROM kanji_data kd
     INNER JOIN character_stroke cs ON kd.kanji = cs.character
     ORDER BY RANDOM()
     LIMIT ?`,
    [count],
  );

  if (kanjiList.length === 0) {
    return [];
  }

  // Batch queries to avoid N+1
  const kanjiChars = kanjiList.map((k) => k.kanji);
  const placeholders = kanjiChars.map(() => "?").join(",");

  const [allMeanings, allReadings, allStrokes, allJlpt] = await Promise.all([
    db.getAllAsync<{
      kanji: string;
      meaning: string;
      meaning_vi: string | null;
      priority: number;
    }>(
      `SELECT kanji, meaning, meaning_vi, priority FROM kanji_meaning
       WHERE kanji IN (${placeholders}) ORDER BY kanji, priority ASC`,
      kanjiChars,
    ),
    db.getAllAsync<{ kanji: string; reading: string }>(
      `SELECT kanji, reading FROM kanji_reading WHERE kanji IN (${placeholders})`,
      kanjiChars,
    ),
    db.getAllAsync<{ character: string; count: number }>(
      `SELECT character, COUNT(*) as count FROM character_stroke
       WHERE character IN (${placeholders}) GROUP BY character`,
      kanjiChars,
    ),
    db.getAllAsync<{ kanji: string; class: string }>(
      `SELECT kanji, class FROM kanji_classification
       WHERE kanji IN (${placeholders}) AND class LIKE 'n%'`,
      kanjiChars,
    ),
  ]);

  // Group data by kanji
  const meaningsByKanji = new Map<
    string,
    { meaning: string; meaning_vi: string | null }[]
  >();
  const readingsByKanji = new Map<string, string[]>();
  const strokesByKanji = new Map<string, number>();
  const jlptByKanji = new Map<string, number>();

  for (const m of allMeanings) {
    if (!meaningsByKanji.has(m.kanji)) {
      meaningsByKanji.set(m.kanji, []);
    }
    const arr = meaningsByKanji.get(m.kanji)!;
    if (arr.length < 3) {
      arr.push({ meaning: m.meaning, meaning_vi: m.meaning_vi });
    }
  }

  for (const r of allReadings) {
    if (!readingsByKanji.has(r.kanji)) {
      readingsByKanji.set(r.kanji, []);
    }
    const arr = readingsByKanji.get(r.kanji)!;
    if (arr.length < 4) {
      arr.push(r.reading);
    }
  }

  for (const s of allStrokes) {
    strokesByKanji.set(s.character, s.count);
  }

  for (const j of allJlpt) {
    jlptByKanji.set(j.kanji, parseInt(j.class.replace("n", ""), 10));
  }

  const local = await getLocalKanjiMeanings(db, kanjiChars);
  return kanjiList.map(({ kanji }) => {
    const meanings = meaningsByKanji.get(kanji) || [];
    return {
      kanji,
      meanings: meanings.map((m) => m.meaning),
      meaningsLocal: (local.get(kanji) ?? []).slice(0, 3),
      readings: readingsByKanji.get(kanji) || [],
      strokeCount: strokesByKanji.get(kanji) || 0,
      jlptLevel: jlptByKanji.get(kanji),
    };
  });
};

// Radical type
export interface Radical {
  radical: string;
  strokeCount: number;
  meaning?: string;
  meaningLocal?: string; // in the UI language when not English
  nameJa?: string;
}

// Get all radicals grouped by stroke count
export const getAllRadicals = async (): Promise<Map<number, Radical[]>> => {
  const db = await getAppDataDatabase();

  const results = await db.getAllAsync<{
    radical: string;
    strokesCount: number;
    meaning: string | null;
    meaning_local: string | null;
    name_ja: string | null;
  }>(
    `SELECT r.radical, r.strokesCount, r.meaning, COALESCE(CASE WHEN ? = 'vi' THEN r.meaning_vi END, (SELECT rl.meaning FROM radical_l10n rl WHERE rl.radical = r.radical AND rl.lang = ?)) AS meaning_local, r.name_ja FROM radical r ORDER BY r.strokesCount ASC, r.radical ASC`,
    [meaningLanguage(), meaningLanguage()],
  );

  const grouped = new Map<number, Radical[]>();

  for (const row of results) {
    const strokeCount = row.strokesCount;
    if (!grouped.has(strokeCount)) {
      grouped.set(strokeCount, []);
    }
    grouped.get(strokeCount)!.push({
      radical: row.radical,
      strokeCount,
      meaning: row.meaning ?? undefined,
      meaningLocal: row.meaning_local ?? undefined,
      nameJa: row.name_ja ?? undefined,
    });
  }

  return grouped;
};

// Get a single radical by character
export const getRadical = async (radical: string): Promise<Radical | null> => {
  const db = await getAppDataDatabase();

  const result = await db.getFirstAsync<{
    radical: string;
    strokesCount: number;
    meaning: string | null;
    meaning_local: string | null;
    name_ja: string | null;
  }>(
    `SELECT r.radical, r.strokesCount, r.meaning, COALESCE(CASE WHEN ? = 'vi' THEN r.meaning_vi END, (SELECT rl.meaning FROM radical_l10n rl WHERE rl.radical = r.radical AND rl.lang = ?)) AS meaning_local, r.name_ja FROM radical r WHERE r.radical = ?`,
    [meaningLanguage(), meaningLanguage(), radical],
  );

  if (!result) return null;

  return {
    radical: result.radical,
    strokeCount: result.strokesCount,
    meaning: result.meaning ?? undefined,
    meaningLocal: result.meaning_local ?? undefined,
    nameJa: result.name_ja ?? undefined,
  };
};

// Decomposition node for tree visualization
export interface DecompositionNode {
  character: string;
  children: DecompositionNode[];
}

interface KanjiRadicalRow {
  kanji: string;
  radical: string;
  start_stroke: number;
  strokes_count: number;
}

// Get kanji decomposition as a tree structure
export const getKanjiDecomposition = async (
  character: string,
  maxDepth = 4,
): Promise<DecompositionNode> => {
  const db = await getAppDataDatabase();

  const buildTree = async (
    char: string,
    depth: number,
    visited: Set<string>,
  ): Promise<DecompositionNode> => {
    // Prevent infinite recursion and limit depth
    if (depth >= maxDepth || visited.has(char)) {
      return { character: char, children: [] };
    }

    visited.add(char);

    // Get all radicals for this character
    const radicals = await db.getAllAsync<KanjiRadicalRow>(
      `SELECT kanji, radical, start_stroke, strokes_count
       FROM kanji_radical
       WHERE kanji = ? AND radical != ?
       ORDER BY start_stroke ASC`,
      [char, char], // Exclude the character itself as a radical
    );

    if (radicals.length === 0) {
      return { character: char, children: [] };
    }

    // Find direct children (non-overlapping maximal components)
    const directChildren: KanjiRadicalRow[] = [];
    const seenRadicals = new Set<string>(); // Track unique radical characters

    for (const radical of radicals) {
      // Skip if we've already added this radical character
      if (seenRadicals.has(radical.radical)) {
        continue;
      }

      const radicalEnd = radical.start_stroke + radical.strokes_count;

      // Check if this radical is contained within another radical
      let isContained = false;
      for (const other of radicals) {
        if (other === radical || other.radical === radical.radical) continue;
        const otherEnd = other.start_stroke + other.strokes_count;

        // Check if radical is strictly contained in other
        if (
          radical.start_stroke >= other.start_stroke &&
          radicalEnd <= otherEnd &&
          radical.strokes_count < other.strokes_count
        ) {
          isContained = true;
          break;
        }
      }

      if (!isContained) {
        // Check if this doesn't overlap with already selected children
        let overlaps = false;
        for (const selected of directChildren) {
          const selectedEnd = selected.start_stroke + selected.strokes_count;
          // Check for overlap
          if (!(
            radicalEnd <= selected.start_stroke ||
            radical.start_stroke >= selectedEnd
          )) {
            // They overlap - keep the larger one
            if (radical.strokes_count > selected.strokes_count) {
              const idx = directChildren.indexOf(selected);
              seenRadicals.delete(selected.radical);
              directChildren.splice(idx, 1);
            } else {
              overlaps = true;
            }
            break;
          }
        }

        if (!overlaps) {
          directChildren.push(radical);
          seenRadicals.add(radical.radical);
        }
      }
    }

    // Build children recursively
    const children: DecompositionNode[] = [];
    for (const child of directChildren) {
      const childNode = await buildTree(
        child.radical,
        depth + 1,
        new Set(visited),
      );
      children.push(childNode);
    }

    return { character: char, children };
  };

  return buildTree(character, 0, new Set());
};

// SQLite caps bound variables per statement; stay well under it
const KANJI_CHUNK_SIZE = 500;

// Get kanji containing a specific radical
export const getKanjiByRadical = async (
  radical: string,
  limit = 50,
): Promise<KanjiSearchResult[]> => {
  const db = await getAppDataDatabase();

  const kanjiList = await db.getAllAsync<{ kanji: string }>(
    // Common kanji first (frequency rank; unranked last)
    `SELECT DISTINCT r.kanji FROM kanji_radical r
     LEFT JOIN kanji_data d ON d.kanji = r.kanji
     WHERE r.radical = ?
     ORDER BY d.frequency IS NULL, d.frequency
     LIMIT ?`,
    [radical, limit],
  );

  // Batched per chunk; each kanji keeps the rows the old per-kanji queries
  // returned (3 meanings by priority, first 4 readings, first JLPT class)
  const meaningsByKanji = new Map<
    string,
    { meaning: string; meaning_vi: string | null }[]
  >();
  const readingsByKanji = new Map<string, string[]>();
  const strokesByKanji = new Map<string, number>();
  const jlptByKanji = new Map<string, number>();

  const chars = kanjiList.map((k) => k.kanji);
  for (let start = 0; start < chars.length; start += KANJI_CHUNK_SIZE) {
    const chunk = chars.slice(start, start + KANJI_CHUNK_SIZE);
    const placeholders = chunk.map(() => "?").join(",");
    const [meanings, readings, strokes, jlpt] = await Promise.all([
      db.getAllAsync<{
        kanji: string;
        meaning: string;
        meaning_vi: string | null;
      }>(
        `SELECT kanji, meaning, meaning_vi FROM kanji_meaning
         WHERE kanji IN (${placeholders}) ORDER BY kanji, priority ASC`,
        chunk,
      ),
      db.getAllAsync<{ kanji: string; reading: string }>(
        `SELECT kanji, reading FROM kanji_reading
         WHERE kanji IN (${placeholders}) ORDER BY kanji, reading_type, reading`,
        chunk,
      ),
      db.getAllAsync<{ character: string; count: number }>(
        `SELECT character, COUNT(*) as count FROM character_stroke
         WHERE character IN (${placeholders}) GROUP BY character`,
        chunk,
      ),
      db.getAllAsync<{ kanji: string; class: string }>(
        `SELECT kanji, class FROM kanji_classification
         WHERE kanji IN (${placeholders}) AND class LIKE 'n%'
         ORDER BY kanji, class`,
        chunk,
      ),
    ]);

    for (const m of meanings) {
      const list = meaningsByKanji.get(m.kanji) ?? [];
      if (list.length < 3) list.push(m);
      meaningsByKanji.set(m.kanji, list);
    }
    for (const r of readings) {
      const list = readingsByKanji.get(r.kanji) ?? [];
      if (list.length < 4) list.push(r.reading);
      readingsByKanji.set(r.kanji, list);
    }
    for (const s of strokes) strokesByKanji.set(s.character, s.count);
    for (const j of jlpt) {
      if (!jlptByKanji.has(j.kanji)) {
        jlptByKanji.set(j.kanji, parseInt(j.class.replace("n", ""), 10));
      }
    }
  }

  const local = await getLocalKanjiMeanings(db, chars);
  return chars.map((kanji) => {
    const meanings = meaningsByKanji.get(kanji) ?? [];
    return {
      kanji,
      meanings: meanings.map((m) => m.meaning),
      meaningsLocal: (local.get(kanji) ?? []).slice(0, 3),
      readings: readingsByKanji.get(kanji) ?? [],
      strokeCount: strokesByKanji.get(kanji) || 0,
      jlptLevel: jlptByKanji.get(kanji),
    };
  });
};

// Meaning of each kanji component: the radical's name if it has one,
// otherwise the component's own kanji meaning. Components with neither
// (rare variant shapes) are left out.
export const getComponentMeanings = async (
  components: string[],
  language: "en" | "vi" | "ja",
): Promise<Map<string, string>> => {
  if (components.length === 0) return new Map();
  const db = await getAppDataDatabase();
  const placeholders = components.map(() => "?").join(",");
  const pick = (en: string | null, vi: string | null) =>
    (language === "vi" && vi) || en || "";

  const radicals = await db.getAllAsync<{
    radical: string;
    meaning: string | null;
    meaning_vi: string | null;
  }>(
    `SELECT radical, meaning, meaning_vi FROM radical WHERE radical IN (${placeholders})`,
    components,
  );
  const kanjiMeanings = await db.getAllAsync<{
    kanji: string;
    meaning: string;
    meaning_vi: string | null;
  }>(
    `SELECT kanji, meaning, meaning_vi FROM kanji_meaning
     WHERE kanji IN (${placeholders}) ORDER BY priority DESC`,
    components,
  );

  const meanings = new Map<string, string>();
  // Highest priority last, so the most common meaning wins
  for (const m of kanjiMeanings)
    meanings.set(m.kanji, pick(m.meaning, m.meaning_vi));
  for (const r of radicals) {
    const meaning = pick(r.meaning, r.meaning_vi);
    if (meaning) meanings.set(r.radical, meaning);
  }
  return meanings;
};

// A kanji's readings as they appear over it in words: on'yomi in hiragana
// (ガク → がく) and kun'yomi without okurigana or affix marks (まな.ぶ → まな)
export const getKanjiWordReadings = async (
  kanji: string[],
): Promise<Map<string, string[]>> => {
  if (kanji.length === 0) return new Map();
  const db = await getAppDataDatabase();
  const rows = await db.getAllAsync<{ kanji: string; reading: string }>(
    `SELECT kanji, reading FROM kanji_reading WHERE kanji IN (${kanji
      .map(() => "?")
      .join(",")})`,
    kanji,
  );
  const readings = new Map<string, string[]>();
  for (const row of rows) {
    const reading = toHiragana(row.reading.split(".")[0].replaceAll("-", ""));
    const list = readings.get(row.kanji) ?? [];
    if (reading && !list.includes(reading)) list.push(reading);
    readings.set(row.kanji, list);
  }
  return readings;
};

// Random real on'yomi of a given length in hiragana, as quiz distractors
export const getRandomReadings = async (
  length: number,
  limit: number,
): Promise<string[]> => {
  const db = await getAppDataDatabase();
  const rows = await db.getAllAsync<{ reading: string }>(
    `SELECT DISTINCT reading FROM kanji_reading
     WHERE reading_type = 'on' AND length(reading) = ?
     ORDER BY RANDOM() LIMIT ?`,
    [length, limit],
  );
  return rows.map((r) => toHiragana(r.reading));
};

// Kanji that are easy to confuse with `kanji` (未/末, 読/続, 待/持): most
// shared components (Jaccard ≥ 0.5 over kanji_radical), similar stroke
// count, common kanji only. Its own components (木 in 休) don't count.
// Simple kanji without components (土/士, 日/目) come from a hand-made list,
// shown first (see lib/look-alikes.ts).
// Aggregates every character_stroke row per call, hence memoized
const loadLookAlikeKanji = memoize(
  async (kanji: string, limit: number): Promise<string[]> => {
    const db = await getAppDataDatabase();
    const rows = await db.getAllAsync<{ kanji: string }>(
      `WITH mine AS (
       SELECT DISTINCT radical FROM kanji_radical WHERE kanji = ? AND radical <> ?
     ),
     strokes AS (
       SELECT character, COUNT(*) AS n FROM character_stroke GROUP BY character
     ),
     candidates AS (
       SELECT kr.kanji, COUNT(DISTINCT kr.radical) AS shared
       FROM kanji_radical kr JOIN mine ON kr.radical = mine.radical
       WHERE kr.kanji <> ? AND kr.kanji NOT IN (SELECT radical FROM mine)
       GROUP BY kr.kanji
     ),
     scored AS (
       SELECT c.kanji, c.shared * 1.0 / (
         (SELECT COUNT(*) FROM mine)
         + (SELECT COUNT(DISTINCT radical) FROM kanji_radical
            WHERE kanji = c.kanji AND radical <> c.kanji)
         - c.shared
       ) AS score
       FROM candidates c
     )
     SELECT s.kanji FROM scored s
     JOIN kanji_data kd ON kd.kanji = s.kanji
     JOIN strokes a ON a.character = s.kanji
     JOIN strokes b ON b.character = ?
     WHERE s.score >= 0.5 AND kd.frequency IS NOT NULL AND abs(a.n - b.n) <= 3
     ORDER BY s.score DESC, kd.frequency
     LIMIT ?`,
      [kanji, kanji, kanji, kanji, limit],
    );
    return mergeLookAlikes(
      kanji,
      rows.map((r) => r.kanji),
      limit,
    );
  },
);

export const getLookAlikeKanji = (
  kanji: string,
  limit = 6,
): Promise<string[]> => loadLookAlikeKanji(kanji, limit);
