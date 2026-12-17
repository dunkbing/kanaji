import { Database, type SQLQueryBindings } from "bun:sqlite";
import { mock } from "bun:test";

import { USER_DATA_MIGRATIONS, USER_DATA_SCHEMA } from "./schema";

// Test stand-in for ./database: expo-sqlite can't load under Bun.
// Bun keeps the first mock of a module for the whole run, so every test file
// imports this one helper instead of mocking ./database itself.
// - App data: the real bundled kanji DB, read-only
// - User data: an in-memory DB with the real schema; call resetUserDatabase()
//   in beforeEach for a clean one

const wrap = (getDb: () => Database) => ({
  getAllAsync: async (sql: string, params: SQLQueryBindings[] = []) =>
    getDb()
      .query(sql)
      .all(...params),
  getFirstAsync: async (sql: string, params: SQLQueryBindings[] = []) =>
    getDb()
      .query(sql)
      .get(...params),
  runAsync: async (sql: string, params: SQLQueryBindings[] = []) => {
    const result = getDb()
      .query(sql)
      .run(...params);
    return {
      lastInsertRowId: Number(result.lastInsertRowid),
      changes: result.changes,
    };
  },
  execAsync: async (sql: string) => {
    getDb().exec(sql);
  },
  withTransactionAsync: async (run: () => Promise<void>) => {
    getDb().exec("BEGIN");
    try {
      await run();
      getDb().exec("COMMIT");
    } catch (error) {
      getDb().exec("ROLLBACK");
      throw error;
    }
  },
});

const appDb = new Database(`${import.meta.dir}/../assets/kanaji_data.db`, {
  readonly: true,
});

let userDb = new Database(":memory:");

export const resetUserDatabase = (): void => {
  userDb = new Database(":memory:");
  userDb.exec("PRAGMA foreign_keys = ON;");
  userDb.exec(USER_DATA_SCHEMA);
  USER_DATA_MIGRATIONS.forEach((sql) => userDb.exec(sql));
  userDb.exec(`PRAGMA user_version = ${USER_DATA_MIGRATIONS.length}`);
};
resetUserDatabase();

mock.module("./database", () => ({
  MINNA_KANJI: [],
  GENKI_KANJI: [],
  MARUGOTO_LEVELS: [],
  getAppDataDatabase: async () => wrap(() => appDb),
  getUserDatabase: async () => wrap(() => userDb),
}));
