import { userStore } from "../user-store";
import type {
  LetterDeck,
  LetterDeckEntry,
  VocabDeck,
  VocabDeckEntry,
} from "@/types";

// Letter Deck Repository

export const getAllLetterDecks = (): Promise<LetterDeck[]> =>
  userStore.listDecks("letter");

export const getLetterDeck = (id: number): Promise<LetterDeck | null> =>
  userStore.getDeck("letter", id);

export const createLetterDeck = (name: string): Promise<number> =>
  userStore.createDeck("letter", name);

export const updateLetterDeck = (id: number, name: string): Promise<void> =>
  userStore.renameDeck("letter", id, name);

export const deleteLetterDeck = (id: number): Promise<void> =>
  userStore.deleteDeck("letter", id);

export const getLetterDeckEntries = async (
  deckId: number,
): Promise<LetterDeckEntry[]> => {
  const entries = await userStore.listEntries("letter", deckId);
  return entries.map((e) => ({
    deckId,
    character: e.item,
    position: e.position,
  }));
};

export const addLetterDeckEntry = (
  deckId: number,
  character: string,
): Promise<void> => userStore.addEntries("letter", deckId, [character]);

export const removeLetterDeckEntry = (
  deckId: number,
  character: string,
): Promise<void> => userStore.removeEntry("letter", deckId, character);

export const getLetterDeckCharacterCount = async (
  deckId: number,
): Promise<number> => (await userStore.listEntries("letter", deckId)).length;

// Vocab Deck Repository

export const getAllVocabDecks = (): Promise<VocabDeck[]> =>
  userStore.listDecks("vocab");

export const getVocabDeck = (id: number): Promise<VocabDeck | null> =>
  userStore.getDeck("vocab", id);

export const createVocabDeck = (name: string): Promise<number> =>
  userStore.createDeck("vocab", name);

export const updateVocabDeck = (id: number, name: string): Promise<void> =>
  userStore.renameDeck("vocab", id, name);

export const deleteVocabDeck = (id: number): Promise<void> =>
  userStore.deleteDeck("vocab", id);

export const getVocabDeckEntries = async (
  deckId: number,
): Promise<VocabDeckEntry[]> => {
  const entries = await userStore.listEntries("vocab", deckId);
  return entries.map((e) => ({
    deckId,
    expressionId: Number(e.item),
    position: e.position,
  }));
};

export const addVocabDeckEntry = (
  deckId: number,
  expressionId: number,
): Promise<void> =>
  userStore.addEntries("vocab", deckId, [String(expressionId)]);

export const removeVocabDeckEntry = (
  deckId: number,
  expressionId: number,
): Promise<void> =>
  userStore.removeEntry("vocab", deckId, String(expressionId));
