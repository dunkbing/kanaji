import { getUserDatabase } from '../database';
import type { LetterDeck, LetterDeckEntry, VocabDeck, VocabDeckEntry } from '@/types';

// Letter Deck Repository

export const getAllLetterDecks = async (): Promise<LetterDeck[]> => {
  const db = await getUserDatabase();
  const results = await db.getAllAsync<LetterDeck>(
    'SELECT id, name, position FROM letter_deck ORDER BY position ASC'
  );
  return results;
};

export const getLetterDeck = async (id: number): Promise<LetterDeck | null> => {
  const db = await getUserDatabase();
  const results = await db.getAllAsync<LetterDeck>(
    'SELECT id, name, position FROM letter_deck WHERE id = ?',
    [id]
  );
  return results[0] || null;
};

export const createLetterDeck = async (name: string): Promise<number> => {
  const db = await getUserDatabase();
  const maxPosition = await db.getFirstAsync<{ max_pos: number | null }>(
    'SELECT MAX(position) as max_pos FROM letter_deck'
  );
  const position = (maxPosition?.max_pos ?? -1) + 1;

  const result = await db.runAsync(
    'INSERT INTO letter_deck (name, position) VALUES (?, ?)',
    [name, position]
  );
  return result.lastInsertRowId;
};

export const updateLetterDeck = async (id: number, name: string): Promise<void> => {
  const db = await getUserDatabase();
  await db.runAsync('UPDATE letter_deck SET name = ? WHERE id = ?', [name, id]);
};

export const deleteLetterDeck = async (id: number): Promise<void> => {
  const db = await getUserDatabase();
  await db.runAsync('DELETE FROM letter_deck WHERE id = ?', [id]);
};

export const getLetterDeckEntries = async (deckId: number): Promise<LetterDeckEntry[]> => {
  const db = await getUserDatabase();
  const results = await db.getAllAsync<{ deck_id: number; character: string; position: number }>(
    'SELECT deck_id, character, position FROM letter_deck_entry WHERE deck_id = ? ORDER BY position ASC',
    [deckId]
  );
  return results.map((r) => ({
    deckId: r.deck_id,
    character: r.character,
    position: r.position,
  }));
};

export const addLetterDeckEntry = async (deckId: number, character: string): Promise<void> => {
  const db = await getUserDatabase();
  const maxPosition = await db.getFirstAsync<{ max_pos: number | null }>(
    'SELECT MAX(position) as max_pos FROM letter_deck_entry WHERE deck_id = ?',
    [deckId]
  );
  const position = (maxPosition?.max_pos ?? -1) + 1;

  await db.runAsync(
    'INSERT OR IGNORE INTO letter_deck_entry (deck_id, character, position) VALUES (?, ?, ?)',
    [deckId, character, position]
  );
};

export const removeLetterDeckEntry = async (deckId: number, character: string): Promise<void> => {
  const db = await getUserDatabase();
  await db.runAsync('DELETE FROM letter_deck_entry WHERE deck_id = ? AND character = ?', [
    deckId,
    character,
  ]);
};

export const getLetterDeckCharacterCount = async (deckId: number): Promise<number> => {
  const db = await getUserDatabase();
  const result = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) as count FROM letter_deck_entry WHERE deck_id = ?',
    [deckId]
  );
  return result?.count ?? 0;
};

// Vocab Deck Repository

export const getAllVocabDecks = async (): Promise<VocabDeck[]> => {
  const db = await getUserDatabase();
  const results = await db.getAllAsync<VocabDeck>(
    'SELECT id, name, position FROM vocab_deck ORDER BY position ASC'
  );
  return results;
};

export const getVocabDeck = async (id: number): Promise<VocabDeck | null> => {
  const db = await getUserDatabase();
  const results = await db.getAllAsync<VocabDeck>(
    'SELECT id, name, position FROM vocab_deck WHERE id = ?',
    [id]
  );
  return results[0] || null;
};

export const createVocabDeck = async (name: string): Promise<number> => {
  const db = await getUserDatabase();
  const maxPosition = await db.getFirstAsync<{ max_pos: number | null }>(
    'SELECT MAX(position) as max_pos FROM vocab_deck'
  );
  const position = (maxPosition?.max_pos ?? -1) + 1;

  const result = await db.runAsync(
    'INSERT INTO vocab_deck (name, position) VALUES (?, ?)',
    [name, position]
  );
  return result.lastInsertRowId;
};

export const updateVocabDeck = async (id: number, name: string): Promise<void> => {
  const db = await getUserDatabase();
  await db.runAsync('UPDATE vocab_deck SET name = ? WHERE id = ?', [name, id]);
};

export const deleteVocabDeck = async (id: number): Promise<void> => {
  const db = await getUserDatabase();
  await db.runAsync('DELETE FROM vocab_deck WHERE id = ?', [id]);
};

export const getVocabDeckEntries = async (deckId: number): Promise<VocabDeckEntry[]> => {
  const db = await getUserDatabase();
  const results = await db.getAllAsync<{
    deck_id: number;
    expression_id: number;
    position: number;
  }>(
    'SELECT deck_id, expression_id, position FROM vocab_deck_entry WHERE deck_id = ? ORDER BY position ASC',
    [deckId]
  );
  return results.map((r) => ({
    deckId: r.deck_id,
    expressionId: r.expression_id,
    position: r.position,
  }));
};

export const addVocabDeckEntry = async (deckId: number, expressionId: number): Promise<void> => {
  const db = await getUserDatabase();
  const maxPosition = await db.getFirstAsync<{ max_pos: number | null }>(
    'SELECT MAX(position) as max_pos FROM vocab_deck_entry WHERE deck_id = ?',
    [deckId]
  );
  const position = (maxPosition?.max_pos ?? -1) + 1;

  await db.runAsync(
    'INSERT OR IGNORE INTO vocab_deck_entry (deck_id, expression_id, position) VALUES (?, ?, ?)',
    [deckId, expressionId, position]
  );
};

export const removeVocabDeckEntry = async (deckId: number, expressionId: number): Promise<void> => {
  const db = await getUserDatabase();
  await db.runAsync('DELETE FROM vocab_deck_entry WHERE deck_id = ? AND expression_id = ?', [
    deckId,
    expressionId,
  ]);
};
