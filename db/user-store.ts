import { useSyncExternalStore } from "react";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { getUserDatabase } from "./database";
import type {
  DeckEntryRow,
  DeckKind,
  DeckRow,
  DeletedKind,
  DeletedRow,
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

// Deletion records for Drive sync (SQLite only; iCloud syncs deletions itself)
const deckKey = (kind: DeckKind, name: string) => JSON.stringify([kind, name]);
const entryKey = (kind: DeckKind, deckName: string, item: string) =>
  JSON.stringify([kind, deckName, item]);
// Older deletion records are dropped from exports; a device offline for longer
// than this could bring such an item back, which is the accepted cost.
const DELETED_KEEP_MS = 180 * 24 * 3600 * 1000;

type Db = Awaited<ReturnType<typeof getUserDatabase>>;

const recordDeleted = (db: Db, kind: DeletedKind, key: string, at: number) =>
  db.runAsync(
    `INSERT INTO deleted_item (kind, key, deleted_at) VALUES (?, ?, ?)
     ON CONFLICT(kind, key) DO UPDATE SET deleted_at = MAX(deleted_at, excluded.deleted_at)`,
    [kind, key, at],
  );

const deletedAt = async (db: Db, kind: DeletedKind, key: string) =>
  (
    await db.getFirstAsync<{ deleted_at: number }>(
      "SELECT deleted_at FROM deleted_item WHERE kind = ? AND key = ?",
      [kind, key],
    )
  )?.deleted_at ?? -1;

const deckName = async (db: Db, kind: DeckKind, deckId: number) =>
  (
    await db.getFirstAsync<{ name: string }>(
      `SELECT name FROM ${deckTable(kind)} WHERE id = ?`,
      [deckId],
    )
  )?.name;

// Removes what a deletion record covers, unless it was edited after the deletion
const applyDeleted = async (db: Db, row: DeletedRow) => {
  const key: unknown = JSON.parse(row.key);
  if (row.kind === "note") {
    await db.runAsync("DELETE FROM note WHERE key = ? AND updated_at < ?", [
      key as string,
      row.deleted_at,
    ]);
    return;
  }
  if (!Array.isArray(key)) return;
  const [kind, name, item] = key as [DeckKind, string, string?];
  if (kind !== "letter" && kind !== "vocab") return;
  if (row.kind === "deck") {
    // Entries go too, even if the deck was made again later under the same name
    await db.runAsync(
      `DELETE FROM ${entryTable(kind)} WHERE updated_at < ? AND deck_id IN
       (SELECT id FROM ${deckTable(kind)} WHERE name = ?)`,
      [row.deleted_at, name],
    );
    await db.runAsync(
      `DELETE FROM ${deckTable(kind)} WHERE name = ? AND updated_at < ?`,
      [name, row.deleted_at],
    );
  } else if (row.kind === "entry" && item !== undefined) {
    await db.runAsync(
      `DELETE FROM ${entryTable(kind)} WHERE ${itemColumn(kind)} = ? AND updated_at < ? AND deck_id IN
       (SELECT id FROM ${deckTable(kind)} WHERE name = ?)`,
      [toItemValue(kind, item), row.deleted_at, name],
    );
  }
};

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
      `INSERT INTO ${deckTable(kind)} (name, position, updated_at) VALUES (?, ?, ?)`,
      [name, (max?.max_pos ?? -1) + 1, Date.now()],
    );
    return result.lastInsertRowId;
  },

  async renameDeck(kind, deckId, name) {
    const db = await getUserDatabase();
    const now = Date.now();
    const old = await deckName(db, kind, deckId);
    await db.withTransactionAsync(async () => {
      // Other devices drop the old name and get the deck under the new one
      if (old !== undefined && old !== name)
        await recordDeleted(db, "deck", deckKey(kind, old), now);
      await db.runAsync(
        `UPDATE ${deckTable(kind)} SET name = ?, updated_at = ? WHERE id = ?`,
        [name, now, deckId],
      );
      await db.runAsync(
        `UPDATE ${entryTable(kind)} SET updated_at = ? WHERE deck_id = ?`,
        [now, deckId],
      );
    });
  },

  async deleteDeck(kind, deckId) {
    const db = await getUserDatabase();
    const name = await deckName(db, kind, deckId);
    await db.withTransactionAsync(async () => {
      if (name !== undefined)
        await recordDeleted(db, "deck", deckKey(kind, name), Date.now());
      await db.runAsync(`DELETE FROM ${deckTable(kind)} WHERE id = ?`, [
        deckId,
      ]);
    });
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
    const now = Date.now();
    // Multi-row inserts (a deck can get ~1000 items at once), chunked to stay
    // under SQLite's bound-variable cap; positions as if inserted one by one
    const CHUNK = 300;
    for (let start = 0; start < items.length; start += CHUNK) {
      const chunk = items.slice(start, start + CHUNK);
      await db.runAsync(
        `INSERT OR IGNORE INTO ${entryTable(kind)} (deck_id, ${itemColumn(kind)}, position, updated_at)
         VALUES ${chunk.map(() => "(?, ?, ?, ?)").join(", ")}`,
        chunk.flatMap((item, i) => [
          deckId,
          toItemValue(kind, item),
          first + start + i,
          now,
        ]),
      );
    }
  },

  async removeEntry(kind, deckId, item) {
    const db = await getUserDatabase();
    const name = await deckName(db, kind, deckId);
    await db.withTransactionAsync(async () => {
      if (name !== undefined)
        await recordDeleted(
          db,
          "entry",
          entryKey(kind, name, item),
          Date.now(),
        );
      await db.runAsync(
        `DELETE FROM ${entryTable(kind)} WHERE deck_id = ? AND ${itemColumn(kind)} = ?`,
        [deckId, toItemValue(kind, item)],
      );
    });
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
      await db.withTransactionAsync(async () => {
        await recordDeleted(db, "note", JSON.stringify(key), Date.now());
        await db.runAsync("DELETE FROM note WHERE key = ?", [key]);
      });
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
      const decks = await db.getAllAsync<DeckRow & { updated_at: number }>(
        `SELECT id, name, position, updated_at FROM ${deckTable(kind)}`,
      );
      data.decks.push(...decks.map((d) => ({ ...d, kind })));
      const entries = await db.getAllAsync<
        DeckEntryRow & { deck_id: number; updated_at: number }
      >(
        `SELECT deck_id, CAST(${itemColumn(kind)} AS TEXT) AS item, position, updated_at FROM ${entryTable(kind)}`,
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
    data.deleted = await db.getAllAsync<DeletedRow>(
      "SELECT kind, key, deleted_at FROM deleted_item WHERE deleted_at >= ?",
      [Date.now() - DELETED_KEEP_MS],
    );
    return data;
  },

  // Merges `data` in: deletion records apply first, then each deck, entry and
  // note is kept, added or dropped by whichever is newest (edit vs deletion);
  // decks match by name, cards keep the most recent review, review history is
  // added if missing. Missing `updated_at` counts as 0, so a deletion beats it.
  async importAll(data) {
    const db = await getUserDatabase();
    await db.withTransactionAsync(async () => {
      for (const row of data.deleted ?? []) {
        await recordDeleted(db, row.kind, row.key, row.deleted_at);
        await applyDeleted(db, row);
      }

      const localDeckId = new Map<string, number>(); // "kind|incoming id" -> local id
      const deckNames = new Map<string, string>(); // "kind|incoming id" -> name
      for (const deck of data.decks) {
        const updatedAt = deck.updated_at ?? 0;
        const ref = `${deck.kind}|${deck.id}`;
        deckNames.set(ref, deck.name);
        const existing = await db.getFirstAsync<{
          id: number;
          updated_at: number;
        }>(
          `SELECT id, updated_at FROM ${deckTable(deck.kind)} WHERE name = ?`,
          [deck.name],
        );
        if (existing) {
          if (updatedAt > existing.updated_at) {
            await db.runAsync(
              `UPDATE ${deckTable(deck.kind)} SET position = ?, updated_at = ? WHERE id = ?`,
              [deck.position, updatedAt, existing.id],
            );
          }
          localDeckId.set(ref, existing.id);
        } else if (
          updatedAt >
          (await deletedAt(db, "deck", deckKey(deck.kind, deck.name)))
        ) {
          const id = (
            await db.runAsync(
              `INSERT INTO ${deckTable(deck.kind)} (name, position, updated_at) VALUES (?, ?, ?)`,
              [deck.name, deck.position, updatedAt],
            )
          ).lastInsertRowId;
          localDeckId.set(ref, id);
        }
      }

      for (const entry of data.entries) {
        const ref = `${entry.kind}|${entry.deck_id}`;
        const deckId = localDeckId.get(ref);
        const name = deckNames.get(ref);
        if (deckId === undefined || name === undefined) continue;
        const updatedAt = entry.updated_at ?? 0;
        const removedAt = Math.max(
          await deletedAt(db, "entry", entryKey(entry.kind, name, entry.item)),
          await deletedAt(db, "deck", deckKey(entry.kind, name)),
        );
        if (updatedAt <= removedAt) continue;
        await db.runAsync(
          `INSERT INTO ${entryTable(entry.kind)} (deck_id, ${itemColumn(entry.kind)}, position, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(deck_id, ${itemColumn(entry.kind)}) DO UPDATE SET
             position = excluded.position, updated_at = excluded.updated_at
           WHERE excluded.updated_at > ${entryTable(entry.kind)}.updated_at`,
          [
            deckId,
            toItemValue(entry.kind, entry.item),
            entry.position,
            updatedAt,
          ],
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
        if (
          note.updated_at <=
          (await deletedAt(db, "note", JSON.stringify(note.key)))
        )
          continue;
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

// SwiftData has no edit times or deletion records (CloudKit syncs deletions)
const withoutSyncFields = (data: UserStoreData): UserStoreData => ({
  decks: data.decks.map(({ id, name, position, kind }) => ({
    id,
    name,
    position,
    kind,
  })),
  entries: data.entries.map(({ item, position, kind, deck_id }) => ({
    item,
    position,
    kind,
    deck_id,
  })),
  cards: data.cards,
  reviews: data.reviews,
  notes: data.notes ?? [],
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
    importAll: (data) => call(() => native.importAll(withoutSyncFields(data))),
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

/** Tells screens to reload after a sync brought in another device's changes. */
export const notifyUserDataChanged = (): void => {
  dataVersion += 1;
  listeners.forEach((listener) => listener());
};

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

/**
 * Marks a deck the app made by itself (first-launch default) as never edited,
 * so a Drive sync merge doesn't let it override a deletion from another device.
 */
export const markDeckAsSeeded = async (
  kind: DeckKind,
  deckId: number,
): Promise<void> => {
  if (usesNativeStore) return;
  const db = await getUserDatabase();
  await db.runAsync(
    `UPDATE ${deckTable(kind)} SET updated_at = 0 WHERE id = ?`,
    [deckId],
  );
  await db.runAsync(
    `UPDATE ${entryTable(kind)} SET updated_at = 0 WHERE deck_id = ?`,
    [deckId],
  );
};
