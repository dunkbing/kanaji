import { Platform } from "react-native";
import { getUserDatabase } from "@/db/database";
import type {
  LetterDeckRow,
  LetterDeckEntryRow,
  VocabDeckRow,
  VocabDeckEntryRow,
  FsrsCardRow,
  ReviewHistoryRow,
} from "@/db/schema";

// Sync data structure
interface SyncData {
  version: number;
  timestamp: number;
  letterDecks: LetterDeckRow[];
  letterDeckEntries: LetterDeckEntryRow[];
  vocabDecks: VocabDeckRow[];
  vocabDeckEntries: VocabDeckEntryRow[];
  fsrsCards: FsrsCardRow[];
  reviewHistory: ReviewHistoryRow[];
}

const SYNC_DATA_KEY = "kanaji_sync_data";
const CURRENT_SYNC_VERSION = 1;

// Dynamic import for CloudKit library (only available on iOS)
let CloudStore: {
  kvSync: () => Promise<void>;
  kvGetItem: (key: string) => Promise<string | undefined>;
  kvSetItem: (key: string, value: string) => Promise<void>;
  kvRemoveItem: (key: string) => Promise<void>;
} | null = null;

const initCloudStore = async (): Promise<boolean> => {
  if (Platform.OS !== "ios") {
    return false;
  }

  try {
    // Dynamically import react-native-cloud-store
    const module = await import("react-native-cloud-store");
    CloudStore = module;
    return true;
  } catch (error) {
    console.log("[icloud-sync] CloudStore not available:", error);
    return false;
  }
};

// Export all user data to JSON
export const exportUserData = async (): Promise<SyncData> => {
  const db = await getUserDatabase();

  const letterDecks = await db.getAllAsync<LetterDeckRow>(
    "SELECT id, name, position FROM letter_deck",
  );

  const letterDeckEntries = await db.getAllAsync<LetterDeckEntryRow>(
    "SELECT deck_id, character, position FROM letter_deck_entry",
  );

  const vocabDecks = await db.getAllAsync<VocabDeckRow>(
    "SELECT id, name, position FROM vocab_deck",
  );

  const vocabDeckEntries = await db.getAllAsync<VocabDeckEntryRow>(
    "SELECT deck_id, expression_id, position FROM vocab_deck_entry",
  );

  const fsrsCards = await db.getAllAsync<FsrsCardRow>(
    "SELECT key, practice_type, status, stability, difficulty, lapses, repeats, last_review, interval FROM fsrs_card",
  );

  const reviewHistory = await db.getAllAsync<ReviewHistoryRow>(
    "SELECT key, practice_type, timestamp, duration, grade, mistakes, deck_id FROM review_history",
  );

  return {
    version: CURRENT_SYNC_VERSION,
    timestamp: Date.now(),
    letterDecks,
    letterDeckEntries,
    vocabDecks,
    vocabDeckEntries,
    fsrsCards,
    reviewHistory,
  };
};

// Import user data from JSON (merges with existing data)
export const importUserData = async (data: SyncData): Promise<void> => {
  if (data.version !== CURRENT_SYNC_VERSION) {
    console.warn("[icloud-sync] Data version mismatch, skipping import");
    return;
  }

  const db = await getUserDatabase();

  await db.execAsync("BEGIN TRANSACTION");

  try {
    // Import letter decks (upsert by name to avoid duplicates)
    for (const deck of data.letterDecks) {
      const existing = await db.getFirstAsync<{ id: number }>(
        "SELECT id FROM letter_deck WHERE name = ?",
        [deck.name],
      );

      if (existing) {
        await db.runAsync("UPDATE letter_deck SET position = ? WHERE id = ?", [
          deck.position,
          existing.id,
        ]);
      } else {
        await db.runAsync(
          "INSERT INTO letter_deck (name, position) VALUES (?, ?)",
          [deck.name, deck.position],
        );
      }
    }

    // Get deck ID mapping (name -> local id)
    const localDecks = await db.getAllAsync<{ id: number; name: string }>(
      "SELECT id, name FROM letter_deck",
    );
    const deckNameToId = new Map(localDecks.map((d) => [d.name, d.id]));
    const remoteDeckIdToName = new Map(
      data.letterDecks.map((d) => [d.id, d.name]),
    );

    // Import letter deck entries
    for (const entry of data.letterDeckEntries) {
      const deckName = remoteDeckIdToName.get(entry.deck_id);
      if (!deckName) continue;

      const localDeckId = deckNameToId.get(deckName);
      if (!localDeckId) continue;

      await db.runAsync(
        "INSERT OR REPLACE INTO letter_deck_entry (deck_id, character, position) VALUES (?, ?, ?)",
        [localDeckId, entry.character, entry.position],
      );
    }

    // Import vocab decks
    for (const deck of data.vocabDecks) {
      const existing = await db.getFirstAsync<{ id: number }>(
        "SELECT id FROM vocab_deck WHERE name = ?",
        [deck.name],
      );

      if (existing) {
        await db.runAsync("UPDATE vocab_deck SET position = ? WHERE id = ?", [
          deck.position,
          existing.id,
        ]);
      } else {
        await db.runAsync(
          "INSERT INTO vocab_deck (name, position) VALUES (?, ?)",
          [deck.name, deck.position],
        );
      }
    }

    // Get vocab deck ID mapping
    const localVocabDecks = await db.getAllAsync<{ id: number; name: string }>(
      "SELECT id, name FROM vocab_deck",
    );
    const vocabDeckNameToId = new Map(
      localVocabDecks.map((d) => [d.name, d.id]),
    );
    const remoteVocabDeckIdToName = new Map(
      data.vocabDecks.map((d) => [d.id, d.name]),
    );

    // Import vocab deck entries
    for (const entry of data.vocabDeckEntries) {
      const deckName = remoteVocabDeckIdToName.get(entry.deck_id);
      if (!deckName) continue;

      const localDeckId = vocabDeckNameToId.get(deckName);
      if (!localDeckId) continue;

      await db.runAsync(
        "INSERT OR REPLACE INTO vocab_deck_entry (deck_id, expression_id, position) VALUES (?, ?, ?)",
        [localDeckId, entry.expression_id, entry.position],
      );
    }

    // Import FSRS cards (merge: keep the one with more recent last_review)
    for (const card of data.fsrsCards) {
      const existing = await db.getFirstAsync<FsrsCardRow>(
        "SELECT * FROM fsrs_card WHERE key = ? AND practice_type = ?",
        [card.key, card.practice_type],
      );

      if (existing) {
        // Keep the more recent one based on last_review
        const existingLastReview = existing.last_review ?? 0;
        const newLastReview = card.last_review ?? 0;

        if (newLastReview > existingLastReview) {
          await db.runAsync(
            `UPDATE fsrs_card SET
              status = ?, stability = ?, difficulty = ?,
              lapses = ?, repeats = ?, last_review = ?, interval = ?
            WHERE key = ? AND practice_type = ?`,
            [
              card.status,
              card.stability,
              card.difficulty,
              card.lapses,
              card.repeats,
              card.last_review,
              card.interval,
              card.key,
              card.practice_type,
            ],
          );
        }
      } else {
        await db.runAsync(
          `INSERT INTO fsrs_card
            (key, practice_type, status, stability, difficulty, lapses, repeats, last_review, interval)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
    }

    // Import review history (insert only if not exists)
    for (const entry of data.reviewHistory) {
      await db.runAsync(
        `INSERT OR IGNORE INTO review_history
          (key, practice_type, timestamp, duration, grade, mistakes, deck_id)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          entry.key,
          entry.practice_type,
          entry.timestamp,
          entry.duration,
          entry.grade,
          entry.mistakes,
          entry.deck_id,
        ],
      );
    }

    await db.execAsync("COMMIT");
    console.log("[icloud-sync] Data imported successfully");
  } catch (error) {
    await db.execAsync("ROLLBACK");
    console.error("[icloud-sync] Error importing data:", error);
    throw error;
  }
};

// Sync data to iCloud
export const syncToICloud = async (): Promise<boolean> => {
  if (Platform.OS !== "ios") {
    return false;
  }

  const initialized = await initCloudStore();
  if (!initialized || !CloudStore) {
    console.log("[icloud-sync] CloudStore not available");
    return false;
  }

  try {
    const data = await exportUserData();
    const jsonData = JSON.stringify(data);

    await CloudStore.kvSetItem(SYNC_DATA_KEY, jsonData);
    await CloudStore.kvSync();

    console.log("[icloud-sync] Data synced to iCloud");
    return true;
  } catch (error) {
    console.error("[icloud-sync] Error syncing to iCloud:", error);
    return false;
  }
};

// Sync data from iCloud
export const syncFromICloud = async (): Promise<boolean> => {
  if (Platform.OS !== "ios") {
    return false;
  }

  const initialized = await initCloudStore();
  if (!initialized || !CloudStore) {
    console.log("[icloud-sync] CloudStore not available");
    return false;
  }

  try {
    await CloudStore.kvSync();
    const jsonData = await CloudStore.kvGetItem(SYNC_DATA_KEY);

    if (!jsonData) {
      console.log("[icloud-sync] No data found in iCloud");
      return false;
    }

    const data = JSON.parse(jsonData) as SyncData;
    await importUserData(data);

    console.log("[icloud-sync] Data synced from iCloud");
    return true;
  } catch (error) {
    console.error("[icloud-sync] Error syncing from iCloud:", error);
    return false;
  }
};

// Full sync (download then upload)
export const performFullSync = async (): Promise<boolean> => {
  if (Platform.OS !== "ios") {
    return false;
  }

  try {
    // First, sync from iCloud to get any changes from other devices
    await syncFromICloud();

    // Then, sync to iCloud with merged data
    await syncToICloud();

    return true;
  } catch (error) {
    console.error("[icloud-sync] Error performing full sync:", error);
    return false;
  }
};

// Check if iCloud sync is available
export const isICloudSyncAvailable = async (): Promise<boolean> => {
  if (Platform.OS !== "ios") {
    return false;
  }

  return initCloudStore();
};
