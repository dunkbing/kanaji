// Database schema definitions for Kanaji
// Ported from kanaji-kt SQLDelight schemas

// App Data Database Schema (static kanji/vocab data)
export const APP_DATA_SCHEMA = `
-- Character stroke paths (SVG)
CREATE TABLE IF NOT EXISTS character_stroke (
  character TEXT NOT NULL,
  stroke_number INTEGER NOT NULL,
  stroke_path TEXT NOT NULL,
  PRIMARY KEY (character, stroke_number)
);

-- Basic kanji metadata
CREATE TABLE IF NOT EXISTS kanji_data (
  kanji TEXT PRIMARY KEY NOT NULL,
  frequency INTEGER,
  variant_family TEXT
);

-- Kanji readings (on'yomi and kun'yomi)
CREATE TABLE IF NOT EXISTS kanji_reading (
  kanji TEXT NOT NULL,
  reading_type TEXT NOT NULL CHECK (reading_type IN ('on', 'kun')),
  reading TEXT NOT NULL,
  PRIMARY KEY (kanji, reading_type, reading)
);

-- Kanji meanings
CREATE TABLE IF NOT EXISTS kanji_meaning (
  kanji TEXT NOT NULL,
  meaning TEXT NOT NULL,
  meaning_vi TEXT,
  priority INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (kanji, meaning)
);

-- Kanji classifications (JLPT, grade, etc.)
CREATE TABLE IF NOT EXISTS kanji_classification (
  kanji TEXT NOT NULL,
  classification_type TEXT NOT NULL,
  classification_value TEXT NOT NULL,
  PRIMARY KEY (kanji, classification_type)
);

-- Kanji radicals
CREATE TABLE IF NOT EXISTS kanji_radical (
  kanji TEXT NOT NULL,
  radical TEXT NOT NULL,
  start_stroke INTEGER NOT NULL,
  strokes_count INTEGER NOT NULL,
  PRIMARY KEY (kanji, radical, start_stroke)
);

-- Radical data
CREATE TABLE IF NOT EXISTS radical (
  radical TEXT PRIMARY KEY NOT NULL,
  strokes_count INTEGER NOT NULL,
  meaning TEXT
);

-- Expression/vocabulary
CREATE TABLE IF NOT EXISTS expression (
  id INTEGER PRIMARY KEY NOT NULL,
  expression TEXT NOT NULL
);

-- Expression readings
CREATE TABLE IF NOT EXISTS expression_reading (
  expression_id INTEGER NOT NULL,
  reading TEXT NOT NULL,
  furigana TEXT,
  priority INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (expression_id, reading),
  FOREIGN KEY (expression_id) REFERENCES expression(id)
);

-- Expression meanings
CREATE TABLE IF NOT EXISTS expression_meaning (
  expression_id INTEGER NOT NULL,
  meaning TEXT NOT NULL,
  meaning_vi TEXT,
  priority INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (expression_id, meaning),
  FOREIGN KEY (expression_id) REFERENCES expression(id)
);

-- Expression classifications
CREATE TABLE IF NOT EXISTS expression_classification (
  expression_id INTEGER NOT NULL,
  classification_type TEXT NOT NULL,
  classification_value TEXT NOT NULL,
  PRIMARY KEY (expression_id, classification_type),
  FOREIGN KEY (expression_id) REFERENCES expression(id)
);

-- Create indexes for faster lookups
CREATE INDEX IF NOT EXISTS idx_kanji_reading_kanji ON kanji_reading(kanji);
CREATE INDEX IF NOT EXISTS idx_kanji_meaning_kanji ON kanji_meaning(kanji);
CREATE INDEX IF NOT EXISTS idx_kanji_classification_type ON kanji_classification(classification_type, classification_value);
CREATE INDEX IF NOT EXISTS idx_character_stroke_char ON character_stroke(character);
CREATE INDEX IF NOT EXISTS idx_expression_reading_id ON expression_reading(expression_id);
CREATE INDEX IF NOT EXISTS idx_expression_meaning_id ON expression_meaning(expression_id);
`;

// User Data Database Schema (practice progress)
export const USER_DATA_SCHEMA = `
-- Letter (kanji/kana) practice decks
CREATE TABLE IF NOT EXISTS letter_deck (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);

-- Letter deck entries
CREATE TABLE IF NOT EXISTS letter_deck_entry (
  deck_id INTEGER NOT NULL,
  character TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (deck_id, character),
  FOREIGN KEY (deck_id) REFERENCES letter_deck(id) ON DELETE CASCADE
);

-- Vocabulary practice decks
CREATE TABLE IF NOT EXISTS vocab_deck (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);

-- Vocabulary deck entries
CREATE TABLE IF NOT EXISTS vocab_deck_entry (
  deck_id INTEGER NOT NULL,
  expression_id INTEGER NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (deck_id, expression_id),
  FOREIGN KEY (deck_id) REFERENCES vocab_deck(id) ON DELETE CASCADE
);

-- FSRS card state
CREATE TABLE IF NOT EXISTS fsrs_card (
  key TEXT NOT NULL,
  practice_type INTEGER NOT NULL,
  status INTEGER NOT NULL DEFAULT 0,
  stability REAL NOT NULL DEFAULT 0,
  difficulty REAL NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  repeats INTEGER NOT NULL DEFAULT 0,
  last_review INTEGER,
  interval REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (key, practice_type)
);

-- Review history
CREATE TABLE IF NOT EXISTS review_history (
  key TEXT NOT NULL,
  practice_type INTEGER NOT NULL,
  timestamp INTEGER NOT NULL,
  duration INTEGER NOT NULL DEFAULT 0,
  grade INTEGER NOT NULL,
  mistakes INTEGER NOT NULL DEFAULT 0,
  deck_id INTEGER,
  PRIMARY KEY (key, practice_type, timestamp)
);

-- User preferences
CREATE TABLE IF NOT EXISTS user_preferences (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_fsrs_card_status ON fsrs_card(status);
CREATE INDEX IF NOT EXISTS idx_fsrs_card_last_review ON fsrs_card(last_review);
CREATE INDEX IF NOT EXISTS idx_review_history_timestamp ON review_history(timestamp);
CREATE INDEX IF NOT EXISTS idx_letter_deck_entry_deck ON letter_deck_entry(deck_id);
CREATE INDEX IF NOT EXISTS idx_vocab_deck_entry_deck ON vocab_deck_entry(deck_id);
`;

// Default decks to create
export const DEFAULT_LETTER_DECKS = [
  { name: 'Hiragana', position: 0 },
  { name: 'Katakana', position: 1 },
  { name: 'JLPT N5 Kanji', position: 2 },
  { name: 'JLPT N4 Kanji', position: 3 },
  { name: 'JLPT N3 Kanji', position: 4 },
];
