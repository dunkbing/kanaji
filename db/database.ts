import * as SQLite from "expo-sqlite";
import { File, Paths } from "expo-file-system";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { USER_DATA_SCHEMA } from "./schema";

const APP_VERSION_KEY = "app_data_db_version";
const HAS_SEEDED_DECKS_KEY = "has_seeded_decks";

// Database singletons
let userDb: SQLite.SQLiteDatabase | null = null;
let appDataDb: SQLite.SQLiteDatabase | null = null;

// App data database name
const APP_DATA_DB_NAME = "kanaji_data.db";
const USER_DATA_DB_NAME = "kanaji_user.db";

// Basic hiragana characters
export const BASIC_HIRAGANA = [
  "あ",
  "い",
  "う",
  "え",
  "お",
  "か",
  "き",
  "く",
  "け",
  "こ",
  "さ",
  "し",
  "す",
  "せ",
  "そ",
  "た",
  "ち",
  "つ",
  "て",
  "と",
  "な",
  "に",
  "ぬ",
  "ね",
  "の",
  "は",
  "ひ",
  "ふ",
  "へ",
  "ほ",
  "ま",
  "み",
  "む",
  "め",
  "も",
  "や",
  "ゆ",
  "よ",
  "ら",
  "り",
  "る",
  "れ",
  "ろ",
  "わ",
  "を",
  "ん",
];

// Basic katakana characters
export const BASIC_KATAKANA = [
  "ア",
  "イ",
  "ウ",
  "エ",
  "オ",
  "カ",
  "キ",
  "ク",
  "ケ",
  "コ",
  "サ",
  "シ",
  "ス",
  "セ",
  "ソ",
  "タ",
  "チ",
  "ツ",
  "テ",
  "ト",
  "ナ",
  "ニ",
  "ヌ",
  "ネ",
  "ノ",
  "ハ",
  "ヒ",
  "フ",
  "ヘ",
  "ホ",
  "マ",
  "ミ",
  "ム",
  "メ",
  "モ",
  "ヤ",
  "ユ",
  "ヨ",
  "ラ",
  "リ",
  "ル",
  "レ",
  "ロ",
  "ワ",
  "ヲ",
  "ン",
];

// Initialize app data database (read-only, bundled with app)
export const initAppDataDatabase = async (): Promise<SQLite.SQLiteDatabase> => {
  if (appDataDb) {
    return appDataDb;
  }

  const dbFile = new File(Paths.document, "SQLite", APP_DATA_DB_NAME);
  const currentAppVersion = Constants.expoConfig?.version ?? "1.0.0";

  // Check if we need to reimport the database
  let needsReimport = false;

  try {
    if (dbFile.exists) {
      // Check stored app version
      const storedVersion = await AsyncStorage.getItem(APP_VERSION_KEY);
      if (storedVersion !== currentAppVersion) {
        console.log(
          `[database] App version changed: ${storedVersion} -> ${currentAppVersion}, reimporting database...`,
        );
        needsReimport = true;
        // Delete old database
        dbFile.delete();
      }
    }
  } catch (error) {
    console.log("[database] Error checking database version:", error);
    needsReimport = true;
  }

  // Import the database from assets
  await SQLite.importDatabaseFromAssetAsync(APP_DATA_DB_NAME, {
    assetId: require("../assets/kanaji_data.db"),
  });

  // Store the current app version
  void AsyncStorage.setItem(APP_VERSION_KEY, currentAppVersion);

  // Then open it
  appDataDb = await SQLite.openDatabaseAsync(APP_DATA_DB_NAME);

  if (needsReimport) {
    console.log("[database] App data database reimported successfully");
  }

  return appDataDb;
};

// Initialize user database
export const initUserDatabase = async (): Promise<SQLite.SQLiteDatabase> => {
  if (userDb) {
    return userDb;
  }

  userDb = await SQLite.openDatabaseAsync(USER_DATA_DB_NAME);

  // Enable foreign keys
  await userDb.execAsync("PRAGMA foreign_keys = ON;");

  // Create tables
  await userDb.execAsync(USER_DATA_SCHEMA);

  return userDb;
};

// Seed default decks with characters (call after both DBs are initialized)
export const seedDefaultDecks = async (): Promise<void> => {
  const hasSeeded = await AsyncStorage.getItem(HAS_SEEDED_DECKS_KEY);
  if (hasSeeded === "true") {
    return;
  }

  const [db, appDb] = await Promise.all([
    getUserDatabase(),
    getAppDataDatabase(),
  ]);

  const existingDecks = await db.getAllAsync<{ count: number }>(
    "SELECT COUNT(*) as count FROM letter_deck",
  );

  if (existingDecks[0]?.count > 0) {
    await AsyncStorage.setItem(HAS_SEEDED_DECKS_KEY, "true");

    const decksWithEntries = await db.getAllAsync<{
      id: number;
      name: string;
      entry_count: number;
    }>(
      `SELECT ld.id, ld.name, COUNT(lde.character) as entry_count
       FROM letter_deck ld
       LEFT JOIN letter_deck_entry lde ON ld.id = lde.deck_id
       GROUP BY ld.id`,
    );

    for (const deck of decksWithEntries) {
      if (deck.entry_count === 0) {
        // empty, populate it
        await populateDeck(db, appDb, deck.id, deck.name);
      }
    }
    return;
  }

  const defaultDecks = [
    { name: "Hiragana", position: 0 },
    { name: "Katakana", position: 1 },
    { name: "JLPT N5", position: 2 },
  ];

  for (const deck of defaultDecks) {
    const result = await db.runAsync(
      "INSERT INTO letter_deck (name, position) VALUES (?, ?)",
      [deck.name, deck.position],
    );
    const deckId = result.lastInsertRowId;
    await populateDeck(db, appDb, deckId, deck.name);
  }

  // Mark as seeded so we don't recreate if user deletes all decks
  await AsyncStorage.setItem(HAS_SEEDED_DECKS_KEY, "true");

  console.log("[database] Default decks created and populated");
};

// Populate a deck with characters based on its name
const populateDeck = async (
  userDb: SQLite.SQLiteDatabase,
  appDb: SQLite.SQLiteDatabase,
  deckId: number,
  deckName: string,
): Promise<void> => {
  let characters: string[] = [];

  if (deckName === "Hiragana") {
    // Try to get from DB first, fallback to hardcoded
    const dbChars = await appDb.getAllAsync<{ character: string }>(
      `SELECT DISTINCT character FROM character_stroke
       WHERE unicode(character) >= 12352 AND unicode(character) <= 12447
       ORDER BY character`,
    );
    characters =
      dbChars.length > 0 ? dbChars.map((r) => r.character) : BASIC_HIRAGANA;
  } else if (deckName === "Katakana") {
    const dbChars = await appDb.getAllAsync<{ character: string }>(
      `SELECT DISTINCT character FROM character_stroke
       WHERE unicode(character) >= 12448 AND unicode(character) <= 12543
       ORDER BY character`,
    );
    characters =
      dbChars.length > 0 ? dbChars.map((r) => r.character) : BASIC_KATAKANA;
  } else if (deckName.startsWith("JLPT N")) {
    const level = parseInt(deckName.replace("JLPT N", ""), 10);
    if (!isNaN(level)) {
      // JLPT classifications are stored as 'n1', 'n2', etc. (not 'jlpt_n1')
      const dbChars = await appDb.getAllAsync<{ kanji: string }>(
        `SELECT DISTINCT kanji FROM kanji_classification WHERE class = ?`,
        [`n${level}`],
      );
      characters = dbChars.map((r) => r.kanji);
      console.log(
        `[database] Found ${characters.length} kanji for JLPT N${level}`,
      );
    }
  }

  console.log(
    `[database] Populating deck "${deckName}" with ${characters.length} characters`,
  );

  // Add characters to deck
  for (let i = 0; i < characters.length; i++) {
    await userDb.runAsync(
      "INSERT OR IGNORE INTO letter_deck_entry (deck_id, character, position) VALUES (?, ?, ?)",
      [deckId, characters[i], i],
    );
  }
};

// Get user database instance
export const getUserDatabase = async (): Promise<SQLite.SQLiteDatabase> => {
  if (!userDb) {
    return initUserDatabase();
  }
  return userDb;
};

// Get app data database instance
export const getAppDataDatabase = async (): Promise<SQLite.SQLiteDatabase> => {
  if (!appDataDb) {
    return initAppDataDatabase();
  }
  return appDataDb;
};

// Close databases
export const closeDatabase = async (): Promise<void> => {
  if (userDb) {
    await userDb.closeAsync();
    userDb = null;
  }
  if (appDataDb) {
    await appDataDb.closeAsync();
    appDataDb = null;
  }
};

// Transaction helper
export const withTransaction = async <T>(
  fn: (db: SQLite.SQLiteDatabase) => Promise<T>,
): Promise<T> => {
  const db = await getUserDatabase();
  await db.execAsync("BEGIN TRANSACTION");
  try {
    const result = await fn(db);
    await db.execAsync("COMMIT");
    return result;
  } catch (error) {
    await db.execAsync("ROLLBACK");
    throw error;
  }
};
