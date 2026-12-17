import { useSyncExternalStore } from "react";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { getUserDatabase } from "./database";
import type {
  DeckEntryRow,
  DeckKind,
  DeckRow,
  FsrsCardRow,
  NoteRow,
  ReviewHistoryRow,
  UserStoreData,
} from "./schema";
import { DEMO_MODE } from "@/lib/demo";
import nativeUserStore, {
  type UserStoreNative as NativeApi,
} from "@/modules/user-store";
import type { EventEmitter } from "expo-modules-core";
import { useAppStore } from "@/store/appStore";

// User data access. iOS keeps it in SwiftData (synced through CloudKit when
// iCloud sync is on); Android and demo mode keep it in SQLite.
export type UserStore = Pick<
  NativeApi,
  Exclude<keyof NativeApi, "configure" | "lastSync" | keyof EventEmitter>
>;

const deckTable = (kind: DeckKind) =>
  kind === "letter" ? "letter_deck" : "vocab_deck";
const entryTable = (kind: DeckKind) =>
  kind === "letter" ? "letter_deck_entry" : "vocab_deck_entry";
// Entries are exposed as text `item`s; vocab decks store expression ids as integers
const itemColumn = (kind: DeckKind) =>
  kind === "letter" ? "character" : "expression_id";
const toItemValue = (kind: DeckKind, item: string) =>
  kind === "letter" ? item : Number(item);

const sqliteStore: UserStore = {
  async listDecks(kind) {
    const db = await getUserDatabase();
    return db.getAllAsync<DeckRow>(
      `SELECT id, name, position FROM ${deckTable(kind)} ORDER BY position ASC`,
    );
  },

  async getDeck(kind, deckId) {
    const db = await getUserDatabase();
    return db.getFirstAsync<DeckRow>(
      `SELECT id, name, position FROM ${deckTable(kind)} WHERE id = ?`,
      [deckId],
    );
  },

  async createDeck(kind, name) {
    const db = await getUserDatabase();
    const max = await db.getFirstAsync<{ max_pos: number | null }>(
      `SELECT MAX(position) as max_pos FROM ${deckTable(kind)}`,
    );
    const result = await db.runAsync(
      `INSERT INTO ${deckTable(kind)} (name, position) VALUES (?, ?)`,
      [name, (max?.max_pos ?? -1) + 1],
    );
    return result.lastInsertRowId;
  },

  async renameDeck(kind, deckId, name) {
    const db = await getUserDatabase();
    await db.runAsync(`UPDATE ${deckTable(kind)} SET name = ? WHERE id = ?`, [
      name,
      deckId,
    ]);
  },

  async deleteDeck(kind, deckId) {
    const db = await getUserDatabase();
    await db.runAsync(`DELETE FROM ${deckTable(kind)} WHERE id = ?`, [deckId]);
  },

  async listEntries(kind, deckId) {
    const db = await getUserDatabase();
    return db.getAllAsync<DeckEntryRow>(
      `SELECT CAST(${itemColumn(kind)} AS TEXT) AS item, position FROM ${entryTable(kind)}
       WHERE deck_id = ? ORDER BY position ASC`,
      [deckId],
    );
  },

  async addEntries(kind, deckId, items) {
    const db = await getUserDatabase();
    const max = await db.getFirstAsync<{ max_pos: number | null }>(
      `SELECT MAX(position) as max_pos FROM ${entryTable(kind)} WHERE deck_id = ?`,
      [deckId],
    );
    const first = (max?.max_pos ?? -1) + 1;
    // Multi-row inserts (a deck can get ~1000 items at once), chunked to stay
    // under SQLite's bound-variable cap; positions as if inserted one by one
    const CHUNK = 300;
    for (let start = 0; start < items.length; start += CHUNK) {
      const chunk = items.slice(start, start + CHUNK);
      await db.runAsync(
        `INSERT OR IGNORE INTO ${entryTable(kind)} (deck_id, ${itemColumn(kind)}, position)
         VALUES ${chunk.map(() => "(?, ?, ?)").join(", ")}`,
        chunk.flatMap((item, i) => [
          deckId,
          toItemValue(kind, item),
          first + start + i,
        ]),
      );
    }
  },

  async removeEntry(kind, deckId, item) {
    const db = await getUserDatabase();
    await db.runAsync(
      `DELETE FROM ${entryTable(kind)} WHERE deck_id = ? AND ${itemColumn(kind)} = ?`,
      [deckId, toItemValue(kind, item)],
    );
  },

  async getCards(practiceType, keys) {
    if (keys?.length === 0) return [];
    const db = await getUserDatabase();
    const keyFilter = keys
      ? `AND key IN (${keys.map(() => "?").join(",")})`
      : "";
    return db.getAllAsync<FsrsCardRow>(
      `SELECT key, practice_type, status, stability, difficulty, lapses, repeats, last_review, interval
       FROM fsrs_card WHERE practice_type = ? ${keyFilter}`,
      [practiceType, ...(keys ?? [])],
    );
  },

  async upsertCard(card) {
    const db = await getUserDatabase();
    await db.runAsync(
      `INSERT INTO fsrs_card (key, practice_type, status, stability, difficulty, lapses, repeats, last_review, interval)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(key, practice_type) DO UPDATE SET
         status = excluded.status,
         stability = excluded.stability,
         difficulty = excluded.difficulty,
         lapses = excluded.lapses,
         repeats = excluded.repeats,
         last_review = excluded.last_review,
         interval = excluded.interval`,
      [
        card.key,
        card.practice_type,
        card.status,
        card.stability,
        card.difficulty,
        card.lapses,
        card.repeats,
        card.last_review,
        card.interval,
      ],
    );
  },

  async countCardsByStatus() {
    const db = await getUserDatabase();
    const rows = await db.getAllAsync<{ status: number; count: number }>(
      "SELECT status, COUNT(*) as count FROM fsrs_card GROUP BY status",
    );
    return Object.fromEntries(rows.map((r) => [String(r.status), r.count]));
  },

  async addReview(review) {
    const db = await getUserDatabase();
    await db.runAsync(
      `INSERT INTO review_history (key, practice_type, timestamp, duration, grade, mistakes, deck_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        review.key,
        review.practice_type,
        review.timestamp,
        review.duration,
        review.grade,
        review.mistakes,
        review.deck_id,
      ],
    );
  },

  async getReviews(key, practiceType, limit) {
    const db = await getUserDatabase();
    return db.getAllAsync<ReviewHistoryRow>(
      `SELECT key, practice_type, timestamp, duration, grade, mistakes, deck_id FROM review_history
       WHERE key = ? AND practice_type = ? ORDER BY timestamp DESC LIMIT ?`,
      [key, practiceType, limit],
    );
  },

  async countReviews(since, minGrade) {
    const db = await getUserDatabase();
    const result = await db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) as count FROM review_history WHERE timestamp >= ? AND grade >= ?",
      [since, minGrade],
    );
    return result?.count ?? 0;
  },

  async reviewDayCounts(since, until) {
    const db = await getUserDatabase();
    const rows = await db.getAllAsync<{ day: string; count: number }>(
      `SELECT date(timestamp / 1000, 'unixepoch', 'localtime') as day, COUNT(*) as count
       FROM review_history WHERE timestamp >= ? AND timestamp <= ? GROUP BY day`,
      [since, until],
    );
    return Object.fromEntries(rows.map((r) => [r.day, r.count]));
  },

  async todayProgress(since, practiceType) {
    const db = await getUserDatabase();
    const typeFilter = practiceType === null ? "" : "AND practice_type = ?";
    const params =
      practiceType === null ? [since, since] : [since, practiceType, since];
    // Cards reviewed since `since`, split by whether they had an earlier review
    const count = async (seenBefore: boolean) => {
      const result = await db.getFirstAsync<{ count: number }>(
        `SELECT COUNT(DISTINCT key || '_' || practice_type) as count
         FROM review_history r1
         WHERE timestamp >= ? ${typeFilter}
         AND ${seenBefore ? "" : "NOT"} EXISTS (
           SELECT 1 FROM review_history r2
           WHERE r2.key = r1.key AND r2.practice_type = r1.practice_type AND r2.timestamp < ?
         )`,
        params,
      );
      return result?.count ?? 0;
    };
    return {
      newCardsToday: await count(false),
      reviewsToday: await count(true),
    };
  },

  async getNote(key) {
    const db = await getUserDatabase();
    const row = await db.getFirstAsync<{ text: string }>(
      "SELECT text FROM note WHERE key = ?",
      [key],
    );
    return row?.text ?? null;
  },

  async setNote(key, text) {
    const db = await getUserDatabase();
    if (text.trim()) {
      await db.runAsync(
        "INSERT OR REPLACE INTO note (key, text, updated_at) VALUES (?, ?, ?)",
        [key, text, Date.now()],
      );
    } else {
      await db.runAsync("DELETE FROM note WHERE key = ?", [key]);
    }
  },

  async searchNotes(query, limit) {
    const db = await getUserDatabase();
    // instr, not LIKE, so % and _ in the query match literally
    return db.getAllAsync<NoteRow>(
      "SELECT key, text, updated_at FROM note WHERE instr(lower(text), lower(?)) > 0 ORDER BY updated_at DESC LIMIT ?",
      [query, limit],
    );
  },

  async exportAll() {
    const db = await getUserDatabase();
    const kinds: DeckKind[] = ["letter", "vocab"];
    const data: UserStoreData = {
      decks: [],
      entries: [],
      cards: [],
      reviews: [],
      notes: [],
    };
    for (const kind of kinds) {
      const decks = await db.getAllAsync<DeckRow>(
        `SELECT id, name, position FROM ${deckTable(kind)}`,
      );
      data.decks.push(...decks.map((d) => ({ ...d, kind })));
      const entries = await db.getAllAsync<DeckEntryRow & { deck_id: number }>(
        `SELECT deck_id, CAST(${itemColumn(kind)} AS TEXT) AS item, position FROM ${entryTable(kind)}`,
      );
      data.entries.push(...entries.map((e) => ({ ...e, kind })));
    }
    data.cards = await db.getAllAsync<FsrsCardRow>(
      "SELECT key, practice_type, status, stability, difficulty, lapses, repeats, last_review, interval FROM fsrs_card",
    );
    data.reviews = await db.getAllAsync<ReviewHistoryRow>(
      "SELECT key, practice_type, timestamp, duration, grade, mistakes, deck_id FROM review_history",
    );
    data.notes = await db.getAllAsync<NoteRow>(
      "SELECT key, text, updated_at FROM note",
    );
    return data;
  },

  // Merges `data` in: decks match by name, cards keep the most recent review,
  // review history is added if missing, notes keep the newest edit
  async importAll(data) {
    const db = await getUserDatabase();
    await db.withTransactionAsync(async () => {
      const localDeckId = new Map<string, number>(); // "kind|incoming id" -> local id
      for (const deck of data.decks) {
        const existing = await db.getFirstAsync<{ id: number }>(
          `SELECT id FROM ${deckTable(deck.kind)} WHERE name = ?`,
          [deck.name],
        );
        let id = existing?.id;
        if (id === undefined) {
          id = (
            await db.runAsync(
              `INSERT INTO ${deckTable(deck.kind)} (name, position) VALUES (?, ?)`,
              [deck.name, deck.position],
            )
          ).lastInsertRowId;
        } else {
          await db.runAsync(
            `UPDATE ${deckTable(deck.kind)} SET position = ? WHERE id = ?`,
            [deck.position, id],
          );
        }
        localDeckId.set(`${deck.kind}|${deck.id}`, id);
      }

      for (const entry of data.entries) {
        const deckId = localDeckId.get(`${entry.kind}|${entry.deck_id}`);
        if (deckId === undefined) continue;
        await db.runAsync(
          `INSERT OR REPLACE INTO ${entryTable(entry.kind)} (deck_id, ${itemColumn(entry.kind)}, position) VALUES (?, ?, ?)`,
          [deckId, toItemValue(entry.kind, entry.item), entry.position],
        );
      }

      for (const card of data.cards) {
        await db.runAsync(
          `INSERT INTO fsrs_card (key, practice_type, status, stability, difficulty, lapses, repeats, last_review, interval)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(key, practice_type) DO UPDATE SET
             status = excluded.status, stability = excluded.stability,
             difficulty = excluded.difficulty, lapses = excluded.lapses,
             repeats = excluded.repeats, last_review = excluded.last_review,
             interval = excluded.interval
           WHERE COALESCE(excluded.last_review, 0) > COALESCE(fsrs_card.last_review, 0)`,
          [
            card.key,
            card.practice_type,
            card.status,
            card.stability,
            card.difficulty,
            card.lapses,
            card.repeats,
            card.last_review,
            card.interval,
          ],
        );
      }

      for (const review of data.reviews) {
        await db.runAsync(
          `INSERT OR IGNORE INTO review_history (key, practice_type, timestamp, duration, grade, mistakes, deck_id)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            review.key,
            review.practice_type,
            review.timestamp,
            review.duration,
            review.grade,
            review.mistakes,
            review.deck_id,
          ],
        );
      }

      for (const note of data.notes ?? []) {
        await db.runAsync(
          `INSERT INTO note (key, text, updated_at) VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at
           WHERE excluded.updated_at > note.updated_at`,
          [note.key, note.text, note.updated_at],
        );
      }
    });
  },
};

// The SwiftData store is opened once the persisted iCloud setting has loaded,
// and reopened whenever that setting changes.
let configuredSync: boolean | null = null;
let configuring: Promise<void> = Promise.resolve();

const configureNative = (native: NativeApi, sync: boolean): Promise<void> => {
  if (configuredSync === sync) return configuring;
  configuredSync = sync;
  configuring = configuring
    .catch(() => undefined)
    .then(() => native.configure(sync));
  return configuring;
};

const settingsLoaded = (): Promise<void> =>
  useAppStore.persist.hasHydrated()
    ? Promise.resolve()
    : new Promise((resolve) => {
        const unsubscribe = useAppStore.persist.onFinishHydration(() => {
          unsubscribe();
          resolve();
        });
      });

const createNativeStore = (native: NativeApi): UserStore => {
  useAppStore.subscribe((state) => {
    if (configuredSync !== null) {
      void configureNative(native, state.iCloudSyncEnabled);
    }
  });

  const ready = async () => {
    if (configuredSync === null) {
      await settingsLoaded();
      await configureNative(native, useAppStore.getState().iCloudSyncEnabled);
    }
    await configuring;
  };

  const call = <R>(run: () => Promise<R>): Promise<R> => ready().then(run);

  return {
    listDecks: (kind) => call(() => native.listDecks(kind)),
    getDeck: (kind, deckId) => call(() => native.getDeck(kind, deckId)),
    createDeck: (kind, name) => call(() => native.createDeck(kind, name)),
    renameDeck: (kind, deckId, name) =>
      call(() => native.renameDeck(kind, deckId, name)),
    deleteDeck: (kind, deckId) => call(() => native.deleteDeck(kind, deckId)),
    listEntries: (kind, deckId) => call(() => native.listEntries(kind, deckId)),
    addEntries: (kind, deckId, items) =>
      call(() => native.addEntries(kind, deckId, items)),
    removeEntry: (kind, deckId, item) =>
      call(() => native.removeEntry(kind, deckId, item)),
    getCards: async (practiceType, keys) => {
      if (keys?.length === 0) return [];
      return call(() => native.getCards(practiceType, keys));
    },
    upsertCard: (card) => call(() => native.upsertCard(card)),
    countCardsByStatus: () => call(() => native.countCardsByStatus()),
    addReview: (review) => call(() => native.addReview(review)),
    getReviews: (key, practiceType, limit) =>
      call(() => native.getReviews(key, practiceType, limit)),
    countReviews: (since, minGrade) =>
      call(() => native.countReviews(since, minGrade)),
    reviewDayCounts: (since, until) =>
      call(() => native.reviewDayCounts(since, until)),
    todayProgress: (since, practiceType) =>
      call(() => native.todayProgress(since, practiceType)),
    getNote: (key) => call(() => native.getNote(key)),
    setNote: (key, text) => call(() => native.setNote(key, text)),
    searchNotes: (query, limit) => call(() => native.searchNotes(query, limit)),
    exportAll: () => call(() => native.exportAll()),
    importAll: (data) => call(() => native.importAll(data)),
  };
};

const usesNativeStore =
  Platform.OS === "ios" && nativeUserStore !== null && !DEMO_MODE;

export const userStore: UserStore =
  usesNativeStore && nativeUserStore
    ? createNativeStore(nativeUserStore)
    : sqliteStore;

// Sync status for the UI. Only the iOS SwiftData store syncs.
let lastSync = usesNativeStore ? (nativeUserStore?.lastSync() ?? null) : null;
let dataVersion = 0;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
if (usesNativeStore && nativeUserStore) {
  nativeUserStore.addListener("onSync", (event) => {
    lastSync = event.lastSync;
    listeners.forEach((listener) => listener());
  });
  nativeUserStore.addListener("onRemoteChange", () => {
    dataVersion += 1;
    listeners.forEach((listener) => listener());
  });
}

/** Epoch ms of the last CloudKit sync; null if never synced. */
export const useLastSync = () =>
  useSyncExternalStore(subscribe, () => lastSync);
/** Bumps when another device's changes arrive, so screens can reload. */
export const useUserDataVersion = () =>
  useSyncExternalStore(subscribe, () => dataVersion);

const MIGRATED_KEY = "user_store_migrated_from_sqlite";

// One-time copy of the SQLite user data into SwiftData on the first launch of
// the SwiftData version. The SQLite file is left untouched as a fallback, and
// the import merges, so retrying after a failed attempt is safe.
export const migrateSQLiteToUserStore = async (): Promise<void> => {
  if (!usesNativeStore) return;
  if ((await AsyncStorage.getItem(MIGRATED_KEY)) === "true") return;

  const data = await sqliteStore.exportAll();
  if (
    data.decks.length > 0 ||
    data.cards.length > 0 ||
    data.reviews.length > 0 ||
    (data.notes?.length ?? 0) > 0
  ) {
    await userStore.importAll(data);
  }
  await AsyncStorage.setItem(MIGRATED_KEY, "true");
  console.log(
    `[user-store] Migrated ${data.decks.length} decks, ${data.cards.length} cards, ${data.reviews.length} reviews from SQLite`,
  );
};
