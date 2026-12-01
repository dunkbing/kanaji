// Kanji-related data types ported from kanaji-kt

export interface KanjiData {
  kanji: string;
  frequency: number | null;
  variantFamily: string | null;
}

export interface KanjiReading {
  kanji: string;
  readingType: "on" | "kun";
  reading: string;
}

export interface KanjiMeaning {
  kanji: string;
  meaning: string;
  meaningVi: string | null;
  priority: number;
}

export interface KanjiClassification {
  kanji: string;
  classificationType: "jlpt" | "grade" | "frequency";
  classificationValue: string;
}

export interface CharacterStroke {
  character: string;
  strokeNumber: number;
  strokePath: string; // SVG path command
}

export interface CharacterRadical {
  kanji: string;
  radical: string;
  startStroke: number;
  strokesCount: number;
}

export interface Radical {
  radical: string;
  strokesCount: number;
  meaning: string | null;
}

// Full kanji info combining all related data
export interface KanjiInfo {
  kanji: string;
  meanings: KanjiMeaning[];
  onReadings: string[];
  kunReadings: string[];
  strokeCount: number;
  strokes: CharacterStroke[];
  jlptLevel: number | null;
  grade: number | null;
  frequency: number | null;
  radicals: CharacterRadical[];
}

// Expression/Vocabulary types
export interface Expression {
  id: number;
  expression: string;
}

export interface ExpressionReading {
  expressionId: number;
  reading: string;
  furigana: string | null;
  priority: number;
}

export interface ExpressionMeaning {
  expressionId: number;
  meaning: string;
  meaningVi: string | null;
  priority: number;
}

export interface ExpressionClassification {
  expressionId: number;
  classificationType: string;
  classificationValue: string;
}

// Vocabulary word combining expression data
export interface VocabWord {
  id: number;
  expression: string;
  readings: {
    reading: string;
    furigana: string | null;
  }[];
  meanings: string[];
  meaningsLocal: string[];
  jlptLevel: number | null;
}

// Character types (hiragana, katakana, kanji)
export type CharacterType = "hiragana" | "katakana" | "kanji";

export interface Character {
  character: string;
  type: CharacterType;
  readings?: string[];
  meanings?: string[];
  strokeCount?: number;
}

// Practice types
export type PracticeType = "writing" | "reading";
export type VocabPracticeType = "flashcard" | "writing" | "reading";

// JLPT Levels
export type JLPTLevel = 1 | 2 | 3 | 4 | 5;

// School grades
export type SchoolGrade = 1 | 2 | 3 | 4 | 5 | 6;

// Simplified Kanji type for repository
export interface Kanji {
  character: string;
  meanings: string[];
  meaningsLocal?: string[];
  onReadings: string[];
  kunReadings: string[];
  hanviet?: string; // Sino-Vietnamese reading (âm Hán Việt)
  strokeCount: number;
  strokes: string[];
  frequency?: number;
  jlptLevel?: number;
}
