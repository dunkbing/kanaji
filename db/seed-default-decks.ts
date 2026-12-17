import AsyncStorage from "@react-native-async-storage/async-storage";

import { BASIC_HIRAGANA, BASIC_KATAKANA, getAppDataDatabase } from "./database";
import { markDeckAsSeeded, userStore } from "./user-store";
import { getLetterDeckEntries } from "./repositories/deckRepository";

const HAS_SEEDED_DECKS_KEY = "has_seeded_decks";

// Seed default decks with characters (call after both DBs are initialized).
// One run per launch, so onboarding can await it without racing a second seed.
let seeding: Promise<void> | null = null;
export const seedDefaultDecks = (): Promise<void> => (seeding ??= seed());

const seed = async (): Promise<void> => {
  const hasSeeded = await AsyncStorage.getItem(HAS_SEEDED_DECKS_KEY);
  if (hasSeeded === "true") {
    return;
  }

  const existingDecks = await userStore.listDecks("letter");

  if (existingDecks.length > 0) {
    await AsyncStorage.setItem(HAS_SEEDED_DECKS_KEY, "true");

    for (const deck of existingDecks) {
      if ((await userStore.listEntries("letter", deck.id)).length === 0) {
        await populateDeck(deck.id, deck.name);
      }
    }
    return;
  }

  const defaultDecks = ["JLPT N5"];

  for (const name of defaultDecks) {
    const deckId = await userStore.createDeck("letter", name);
    await populateDeck(deckId, name);
    await markDeckAsSeeded("letter", deckId);
  }

  // Mark as seeded so we don't recreate if user deletes all decks
  await AsyncStorage.setItem(HAS_SEEDED_DECKS_KEY, "true");

  console.log("[database] Default decks created and populated");
};

// Populate a deck with characters based on its name
const populateDeck = async (
  deckId: number,
  deckName: string,
): Promise<void> => {
  const appDb = await getAppDataDatabase();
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

  await userStore.addEntries("letter", deckId, characters);
};

/** The letter deck with this name (Hiragana, Katakana, JLPT Nx), created and filled if missing. */
export const ensureDeck = async (
  name: string,
): Promise<{ id: number; characters: string[] }> => {
  const existing = (await userStore.listDecks("letter")).find(
    (d) => d.name === name,
  );
  const id = existing?.id ?? (await userStore.createDeck("letter", name));
  let entries = await getLetterDeckEntries(id);
  if (entries.length === 0) {
    await populateDeck(id, name);
    entries = await getLetterDeckEntries(id);
  }
  return { id, characters: entries.map((e) => e.character) };
};
