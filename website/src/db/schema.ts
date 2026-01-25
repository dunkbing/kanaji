import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

// Kanji data table - basic information about each kanji
export const kanjiData = sqliteTable("kanji_data", {
  kanji: text("kanji").primaryKey(),
  frequency: integer("frequency"),
  variantFamily: text("variantFamily"),
  hanviet: text("hanviet"),
});

// Kanji readings - on'yomi and kun'yomi readings
export const kanjiReading = sqliteTable("kanji_reading", {
  kanji: text("kanji").notNull(),
  readingType: text("reading_type").notNull(), // 'on' or 'kun'
  reading: text("reading").notNull(),
});

// Kanji meanings - English and Vietnamese meanings
export const kanjiMeaning = sqliteTable("kanji_meaning", {
  kanji: text("kanji").notNull(),
  meaning: text("meaning").notNull(),
  meaningVi: text("meaning_vi"),
  priority: integer("priority").notNull(),
});

// Kanji classifications - JLPT levels, grades, WaniKani levels
export const kanjiClassification = sqliteTable("kanji_classification", {
  kanji: text("kanji").notNull(),
  class: text("class").notNull(), // 'n1'-'n5', 'g1'-'g6', 'w1'-'w60'
});

// Character strokes - SVG path data for stroke order
export const characterStroke = sqliteTable("character_stroke", {
  character: text("character").notNull(),
  strokeNumber: integer("stroke_number").notNull(),
  strokePath: text("stroke_path").notNull(),
});

// Radical table - radical information
export const radical = sqliteTable("radical", {
  radical: text("radical").primaryKey(),
  strokesCount: integer("strokesCount").notNull(),
  meaning: text("meaning"),
  meaningVi: text("meaning_vi"),
  nameJa: text("name_ja"),
});

// Kanji-radical relationship
export const kanjiRadical = sqliteTable("kanji_radical", {
  kanji: text("kanji").notNull(),
  radical: text("radical").notNull(),
  startStroke: integer("start_stroke").notNull(),
  strokesCount: integer("strokes_count").notNull(),
});

// Types for query results
export type KanjiDataRow = typeof kanjiData.$inferSelect;
export type KanjiReadingRow = typeof kanjiReading.$inferSelect;
export type KanjiMeaningRow = typeof kanjiMeaning.$inferSelect;
export type KanjiClassificationRow = typeof kanjiClassification.$inferSelect;
export type CharacterStrokeRow = typeof characterStroke.$inferSelect;
export type RadicalRow = typeof radical.$inferSelect;
export type KanjiRadicalRow = typeof kanjiRadical.$inferSelect;
