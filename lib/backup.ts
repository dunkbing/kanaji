import { Share } from "react-native";
import { File, Paths } from "expo-file-system/next";
import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import { getUserDatabase } from "@/db/database";
import type {
  LetterDeckRow,
  LetterDeckEntryRow,
  VocabDeckRow,
  VocabDeckEntryRow,
  FsrsCardRow,
  ReviewHistoryRow,
} from "@/db/schema";

// Backup data structure
interface BackupData {
  version: number;
  timestamp: number;
  letterDecks: LetterDeckRow[];
  letterDeckEntries: LetterDeckEntryRow[];
  vocabDecks: VocabDeckRow[];
  vocabDeckEntries: VocabDeckEntryRow[];
  fsrsCards: FsrsCardRow[];
  reviewHistory: ReviewHistoryRow[];
}

const CURRENT_BACKUP_VERSION = 1;

/**
 * Export all user data to JSON
 */
export const exportUserData = async (): Promise<BackupData> => {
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
    version: CURRENT_BACKUP_VERSION,
    timestamp: Date.now(),
    letterDecks,
    letterDeckEntries,
    vocabDecks,
    vocabDeckEntries,
    fsrsCards,
    reviewHistory,
  };
};

/**
 * Import user data from backup JSON
 */
export const importUserData = async (data: BackupData): Promise<void> => {
  if (data.version !== CURRENT_BACKUP_VERSION) {
    throw new Error(
      `Unsupported backup version: ${data.version}. Expected: ${CURRENT_BACKUP_VERSION}`,
    );
  }

  const db = await getUserDatabase();

  await db.execAsync("BEGIN TRANSACTION");

  try {
    // Import letter decks (upsert by name)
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
    console.log("[backup] Data imported successfully");
  } catch (error) {
    await db.execAsync("ROLLBACK");
    console.error("[backup] Error importing data:", error);
    throw error;
  }
};

/**
 * Export data to a file and share it
 */
export const exportToFile = async (): Promise<boolean> => {
  try {
    const data = await exportUserData();
    const jsonString = JSON.stringify(data, null, 2);

    const timestamp = new Date().toISOString().split("T")[0];
    const filename = `kanaji-backup-${timestamp}.json`;
    const file = new File(Paths.cache, filename);

    await file.write(jsonString);

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(file.uri, {
        mimeType: "application/json",
        dialogTitle: "Export Kanaji Backup",
        UTI: "public.json",
      });
    } else {
      // Fallback to Share API
      await Share.share({
        message: jsonString,
        title: filename,
      });
    }

    return true;
  } catch (error) {
    console.error("[backup] Error exporting to file:", error);
    throw error;
  }
};

/**
 * Import data from a file
 */
export const importFromFile = async (): Promise<boolean> => {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: "application/json",
      copyToCacheDirectory: true,
    });

    if (result.canceled || !result.assets?.[0]) {
      return false;
    }

    const fileUri = result.assets[0].uri;
    const file = new File(fileUri);
    const jsonString = await file.text();

    const data = JSON.parse(jsonString) as BackupData;

    // Validate basic structure
    if (typeof data.version !== "number" || !Array.isArray(data.letterDecks)) {
      throw new Error("Invalid backup file format");
    }

    await importUserData(data);
    return true;
  } catch (error) {
    console.error("[backup] Error importing from file:", error);
    throw error;
  }
};
