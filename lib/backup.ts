import { Share } from "react-native";
import { File, Paths } from "expo-file-system";
import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import { userStore } from "@/db/user-store";
import { stampRestore } from "@/lib/restore-stamp";
import type {
  DeckKind,
  LetterDeckRow,
  LetterDeckEntryRow,
  VocabDeckRow,
  VocabDeckEntryRow,
  FsrsCardRow,
  NoteRow,
  ReviewHistoryRow,
  UserStoreData,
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
  // Missing in backups made before notes existed
  notes?: NoteRow[];
}

const CURRENT_BACKUP_VERSION = 1;

/**
 * Export all user data to JSON
 */
const exportUserData = async (): Promise<BackupData> => {
  const data = await userStore.exportAll();
  const decksOf = (kind: DeckKind) =>
    data.decks
      .filter((d) => d.kind === kind)
      .map(({ id, name, position }) => ({ id, name, position }));
  const entriesOf = (kind: DeckKind) =>
    data.entries.filter((e) => e.kind === kind);

  return {
    version: CURRENT_BACKUP_VERSION,
    timestamp: Date.now(),
    letterDecks: decksOf("letter"),
    letterDeckEntries: entriesOf("letter").map((e) => ({
      deck_id: e.deck_id,
      character: e.item,
      position: e.position,
    })),
    vocabDecks: decksOf("vocab"),
    vocabDeckEntries: entriesOf("vocab").map((e) => ({
      deck_id: e.deck_id,
      expression_id: Number(e.item),
      position: e.position,
    })),
    fsrsCards: data.cards,
    reviewHistory: data.reviews,
    notes: data.notes ?? [],
  };
};

/**
 * Import user data from backup JSON (merges with existing data)
 */
const importUserData = async (data: BackupData): Promise<void> => {
  if (data.version !== CURRENT_BACKUP_VERSION) {
    throw new Error(
      `Unsupported backup version: ${data.version}. Expected: ${CURRENT_BACKUP_VERSION}`,
    );
  }

  const local = await userStore.exportAll();
  const restored: UserStoreData = {
    decks: [
      ...data.letterDecks.map((d) => ({ ...d, kind: "letter" as const })),
      ...data.vocabDecks.map((d) => ({ ...d, kind: "vocab" as const })),
    ],
    entries: [
      ...data.letterDeckEntries.map((e) => ({
        kind: "letter" as const,
        deck_id: e.deck_id,
        item: e.character,
        position: e.position,
      })),
      ...data.vocabDeckEntries.map((e) => ({
        kind: "vocab" as const,
        deck_id: e.deck_id,
        item: String(e.expression_id),
        position: e.position,
      })),
    ],
    cards: data.fsrsCards,
    reviews: data.reviewHistory,
    notes: data.notes ?? [],
  };
  await userStore.importAll(
    stampRestore(
      restored,
      new Set((local.notes ?? []).map((n) => n.key)),
      Date.now(),
    ),
  );
  console.log("[backup] Data imported successfully");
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
