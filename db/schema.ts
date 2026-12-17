// Database schema definitions for Kanaji
// Ported from kanaji-kt SQLDelight schemas

// DB row types (snake_case to match SQLite columns)
export interface LetterDeckRow {
  id: number;
  name: string;
  position: number;
}

export interface LetterDeckEntryRow {
  deck_id: number;
  character: string;
  position: number;
}

export interface VocabDeckRow {
  id: number;
  name: string;
  position: number;
}

export interface VocabDeckEntryRow {
  deck_id: number;
  expression_id: number;
  position: number;
}

export interface FsrsCardRow {
  key: string;
  practice_type: number;
  status: number;
  stability: number;
  difficulty: number;
  lapses: number;
  repeats: number;
  last_review: number | null;
  interval: number;
}

export interface ReviewHistoryRow {
  key: string;
  practice_type: number;
  timestamp: number;
  duration: number;
  grade: number;
  mistakes: number;
  deck_id: number | null;
}

// The user's own note on a kanji/kana (key = the character) or word (key = "vocab_<id>"),
// keyed like fsrs_card
export interface NoteRow {
  key: string;
  text: string;
  updated_at: number;
}

// User store shapes shared by the SQLite and SwiftData backends.
// Letter and vocab decks share one shape; an entry's `item` is the character,
// or the expression id as a string for vocab decks.
export type DeckKind = "letter" | "vocab";

export interface DeckRow {
  id: number;
  name: string;
  position: number;
}

export interface DeckEntryRow {
  item: string;
  position: number;
}

export interface DailyProgress {
  newCardsToday: number;
  reviewsToday: number;
}

// Everything in the user store, for migration and backup files
export interface UserStoreData {
  decks: (DeckRow & { kind: DeckKind })[];
  entries: (DeckEntryRow & { kind: DeckKind; deck_id: number })[];
  cards: FsrsCardRow[];
  reviews: ReviewHistoryRow[];
  // Missing in data from before notes existed
  notes?: NoteRow[];
}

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

-- The user's notes on kanji and words
CREATE TABLE IF NOT EXISTS note (
  key TEXT PRIMARY KEY NOT NULL,
  text TEXT NOT NULL,
  updated_at INTEGER NOT NULL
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
  { name: "Hiragana", position: 0 },
  { name: "Katakana", position: 1 },
  { name: "JLPT N5 Kanji", position: 2 },
  { name: "JLPT N4 Kanji", position: 3 },
  { name: "JLPT N3 Kanji", position: 4 },
];
