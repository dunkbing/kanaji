import { eq, asc } from "drizzle-orm";
import { db } from "./index";
import {
  kanjiData,
  kanjiReading,
  kanjiMeaning,
  kanjiClassification,
  characterStroke,
  kanjiRadical,
  radical,
} from "./schema";

export interface Character {
  character: string;
  meanings: string[];
  meaningsVi: string[];
  onReadings: string[];
  kunReadings: string[];
  hanviet: string | null;
  strokeCount: number;
  strokes: string[];
  frequency: number | null;
  jlptLevel: number | null;
  grade: number | null;
}

export interface CharacterRadical {
  radical: string;
  meaning: string | null;
  meaningVi: string | null;
  startStroke: number;
  strokesCount: number;
}

// Get character detail by character
export async function getCharacter(char: string): Promise<Character | null> {
  // Get basic kanji data
  const [data] = await db
    .select()
    .from(kanjiData)
    .where(eq(kanjiData.kanji, char))
    .limit(1);

  if (!data) return null;

  // Get readings
  const readings = await db
    .select()
    .from(kanjiReading)
    .where(eq(kanjiReading.kanji, char));

  // Get meanings sorted by priority
  const meanings = await db
    .select()
    .from(kanjiMeaning)
    .where(eq(kanjiMeaning.kanji, char))
    .orderBy(asc(kanjiMeaning.priority));

  // Get classifications
  const classifications = await db
    .select()
    .from(kanjiClassification)
    .where(eq(kanjiClassification.kanji, char));

  // Get strokes sorted by stroke number
  const strokes = await db
    .select()
    .from(characterStroke)
    .where(eq(characterStroke.character, char))
    .orderBy(asc(characterStroke.strokeNumber));

  const onReadings: string[] = [];
  const kunReadings: string[] = [];

  for (const r of readings) {
    if (r.readingType === "on") {
      onReadings.push(r.reading);
    } else if (r.readingType === "kun") {
      kunReadings.push(r.reading);
    }
  }

  // Extract JLPT level and grade from classifications
  let jlptLevel: number | null = null;
  let grade: number | null = null;

  for (const c of classifications) {
    const jlptMatch = c.class.match(/^n(\d)$/);
    if (jlptMatch) {
      jlptLevel = parseInt(jlptMatch[1], 10);
    }
    const gradeMatch = c.class.match(/^g(\d)$/);
    if (gradeMatch) {
      grade = parseInt(gradeMatch[1], 10);
    }
  }

  return {
    character: data.kanji,
    meanings: meanings.map((m) => m.meaning),
    meaningsVi: meanings.filter((m) => m.meaningVi).map((m) => m.meaningVi!),
    onReadings,
    kunReadings,
    hanviet: data.hanviet,
    strokeCount: strokes.length,
    strokes: strokes.map((s) => s.strokePath),
    frequency: data.frequency,
    jlptLevel,
    grade,
  };
}

// Get character strokes only
export async function getCharacterStrokes(char: string): Promise<string[]> {
  const strokes = await db
    .select()
    .from(characterStroke)
    .where(eq(characterStroke.character, char))
    .orderBy(asc(characterStroke.strokeNumber));

  return strokes.map((s) => s.strokePath);
}

// Get radicals for a character
export async function getCharacterRadicals(
  char: string,
): Promise<CharacterRadical[]> {
  const radicals = await db
    .select({
      radical: kanjiRadical.radical,
      startStroke: kanjiRadical.startStroke,
      strokesCount: kanjiRadical.strokesCount,
      meaning: radical.meaning,
      meaningVi: radical.meaningVi,
    })
    .from(kanjiRadical)
    .leftJoin(radical, eq(kanjiRadical.radical, radical.radical))
    .where(eq(kanjiRadical.kanji, char))
    .orderBy(asc(kanjiRadical.startStroke));

  return radicals.map((r) => ({
    radical: r.radical,
    meaning: r.meaning,
    meaningVi: r.meaningVi,
    startStroke: r.startStroke,
    strokesCount: r.strokesCount,
  }));
}

// Check if character exists
export async function characterExists(char: string): Promise<boolean> {
  const [result] = await db
    .select({ kanji: kanjiData.kanji })
    .from(kanjiData)
    .where(eq(kanjiData.kanji, char))
    .limit(1);

  return !!result;
}
