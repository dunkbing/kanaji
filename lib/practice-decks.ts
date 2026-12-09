import {
  getAllLetterDecks,
  getAllVocabDecks,
  getDeckSrsStats,
  getVocabDeckSrsStats,
  type DeckSrsStats,
} from "@/db";
import type { LetterDeck, VocabDeck } from "@/types";

export interface DeckWithStats extends LetterDeck {
  characterCount: number;
  srsStats: DeckSrsStats | null;
}

export interface VocabDeckWithStats extends VocabDeck {
  vocabCount: number;
  srsStats: DeckSrsStats | null;
}

// Last loaded lists per practice type, so the Practice tab can draw at once
// and refresh behind it (each deck costs a few calls into the native store)
const letterCache = new Map<number, DeckWithStats[]>();
const vocabCache = new Map<number, VocabDeckWithStats[]>();

export const cachedLetterDecks = (practiceType: number) =>
  letterCache.get(practiceType);
export const cachedVocabDecks = (practiceType: number) =>
  vocabCache.get(practiceType);

export const loadLetterDecks = async (
  practiceType: number,
): Promise<DeckWithStats[]> => {
  const decks = await getAllLetterDecks();
  const result = await Promise.all(
    decks.map(async (deck) => {
      const srsStats = await getDeckSrsStats(deck.id, practiceType);
      return { ...deck, characterCount: srsStats.total, srsStats };
    }),
  );
  letterCache.set(practiceType, result);
  return result;
};

export const loadVocabDecks = async (
  practiceType: number,
): Promise<VocabDeckWithStats[]> => {
  const decks = await getAllVocabDecks();
  const result = await Promise.all(
    decks.map(async (deck) => {
      const srsStats = await getVocabDeckSrsStats(deck.id, practiceType);
      return { ...deck, vocabCount: srsStats.total, srsStats };
    }),
  );
  vocabCache.set(practiceType, result);
  return result;
};

/** Warm the cache at startup so the first visit to the Practice tab isn't empty. */
export const prefetchPracticeDecks = () =>
  Promise.all([loadLetterDecks(0), loadVocabDecks(0)]).catch((error) => {
    console.error("Failed to prefetch practice decks:", error);
  });
