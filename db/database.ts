import * as SQLite from 'expo-sqlite';
import { USER_DATA_SCHEMA, DEFAULT_LETTER_DECKS } from './schema';

// Database singletons
let userDb: SQLite.SQLiteDatabase | null = null;
let appDataDb: SQLite.SQLiteDatabase | null = null;

// App data database name
const APP_DATA_DB_NAME = 'kanaji_data.db';

// Initialize app data database (read-only, bundled with app)
export const initAppDataDatabase = async (): Promise<SQLite.SQLiteDatabase> => {
  if (appDataDb) {
    return appDataDb;
  }

  // Import the database from assets first
  await SQLite.importDatabaseFromAssetAsync(
    APP_DATA_DB_NAME,
    { assetId: require('../assets/kanaji_data.db') }
  );

  // Then open it
  appDataDb = await SQLite.openDatabaseAsync(APP_DATA_DB_NAME);

  return appDataDb;
};

// Initialize user database
export const initUserDatabase = async (): Promise<SQLite.SQLiteDatabase> => {
  if (userDb) {
    return userDb;
  }

  userDb = await SQLite.openDatabaseAsync('kanaji_user.db');

  // Enable foreign keys
  await userDb.execAsync('PRAGMA foreign_keys = ON;');

  // Create tables
  await userDb.execAsync(USER_DATA_SCHEMA);

  // Create default decks if they don't exist
  await createDefaultDecks(userDb);

  return userDb;
};

// Create default letter decks
const createDefaultDecks = async (db: SQLite.SQLiteDatabase): Promise<void> => {
  const existingDecks = await db.getAllAsync<{ count: number }>(
    'SELECT COUNT(*) as count FROM letter_deck'
  );

  if (existingDecks[0]?.count === 0) {
    for (const deck of DEFAULT_LETTER_DECKS) {
      await db.runAsync(
        'INSERT INTO letter_deck (name, position) VALUES (?, ?)',
        [deck.name, deck.position]
      );
    }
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
  fn: (db: SQLite.SQLiteDatabase) => Promise<T>
): Promise<T> => {
  const db = await getUserDatabase();
  await db.execAsync('BEGIN TRANSACTION');
  try {
    const result = await fn(db);
    await db.execAsync('COMMIT');
    return result;
  } catch (error) {
    await db.execAsync('ROLLBACK');
    throw error;
  }
};
