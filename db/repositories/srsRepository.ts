import { getUserDatabase } from "../database";
import type {
  FsrsCard,
  FsrsCardStatus,
  FsrsRating,
  ReviewHistory,
} from "@/types";

// Status mapping
const STATUS_MAP: Record<number, FsrsCardStatus> = {
  0: "new",
  1: "learning",
  2: "review",
  3: "relearning",
};

const STATUS_TO_NUMBER: Record<FsrsCardStatus, number> = {
  new: 0,
  learning: 1,
  review: 2,
  relearning: 3,
};

// Rating mapping
const RATING_MAP: Record<number, FsrsRating> = {
  1: "again",
  2: "hard",
  3: "good",
  4: "easy",
};

const RATING_TO_NUMBER: Record<FsrsRating, number> = {
  again: 1,
  hard: 2,
  good: 3,
  easy: 4,
};

// FSRS Card Repository

export const getFsrsCard = async (
  key: string,
  practiceType: number,
): Promise<FsrsCard | null> => {
  const db = await getUserDatabase();
  const result = await db.getFirstAsync<{
    key: string;
    practice_type: number;
    status: number;
    stability: number;
    difficulty: number;
    lapses: number;
    repeats: number;
    last_review: number | null;
    interval: number;
  }>("SELECT * FROM fsrs_card WHERE key = ? AND practice_type = ?", [
    key,
    practiceType,
  ]);

  if (!result) return null;

  return {
    key: result.key,
    practiceType: result.practice_type,
    status: STATUS_MAP[result.status] || "new",
    stability: result.stability,
    difficulty: result.difficulty,
    lapses: result.lapses,
    repeats: result.repeats,
    lastReview: result.last_review,
    interval: result.interval,
  };
};

export const upsertFsrsCard = async (card: FsrsCard): Promise<void> => {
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
      card.practiceType,
      STATUS_TO_NUMBER[card.status],
      card.stability,
      card.difficulty,
      card.lapses,
      card.repeats,
      card.lastReview,
      card.interval,
    ],
  );
};

export const getDueCards = async (
  practiceType: number,
): Promise<FsrsCard[]> => {
  const db = await getUserDatabase();
  const now = Date.now();

  const results = await db.getAllAsync<{
    key: string;
    practice_type: number;
    status: number;
    stability: number;
    difficulty: number;
    lapses: number;
    repeats: number;
    last_review: number | null;
    interval: number;
  }>(
    `SELECT * FROM fsrs_card
     WHERE practice_type = ?
     AND (status IN (1, 3) OR (status = 2 AND last_review + (interval * 86400000) <= ?))
     ORDER BY last_review ASC`,
    [practiceType, now],
  );

  return results.map((r) => ({
    key: r.key,
    practiceType: r.practice_type,
    status: STATUS_MAP[r.status] || "new",
    stability: r.stability,
    difficulty: r.difficulty,
    lapses: r.lapses,
    repeats: r.repeats,
    lastReview: r.last_review,
    interval: r.interval,
  }));
};

export const getNewCardsCount = async (
  keys: string[],
  practiceType: number,
): Promise<number> => {
  if (keys.length === 0) return 0;
  const db = await getUserDatabase();

  const placeholders = keys.map(() => "?").join(",");
  const result = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) as count FROM fsrs_card
     WHERE key IN (${placeholders}) AND practice_type = ? AND status = 0`,
    [...keys, practiceType],
  );

  // Cards that don't exist in fsrs_card are also "new"
  const existingCount = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) as count FROM fsrs_card
     WHERE key IN (${placeholders}) AND practice_type = ?`,
    [...keys, practiceType],
  );

  const notInDb = keys.length - (existingCount?.count ?? 0);
  return (result?.count ?? 0) + notInDb;
};

export const getDueCardsCount = async (
  keys: string[],
  practiceType: number,
): Promise<number> => {
  if (keys.length === 0) return 0;
  const db = await getUserDatabase();
  const now = Date.now();

  const placeholders = keys.map(() => "?").join(",");
  const result = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) as count FROM fsrs_card
     WHERE key IN (${placeholders}) AND practice_type = ?
     AND (status IN (1, 3) OR (status = 2 AND last_review + (interval * 86400000) <= ?))`,
    [...keys, practiceType, now],
  );

  return result?.count ?? 0;
};

// Review History Repository

export const addReviewHistory = async (
  review: ReviewHistory,
): Promise<void> => {
  const db = await getUserDatabase();
  await db.runAsync(
    `INSERT INTO review_history (key, practice_type, timestamp, duration, grade, mistakes, deck_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      review.key,
      review.practiceType,
      review.timestamp,
      review.duration,
      RATING_TO_NUMBER[review.grade],
      review.mistakes,
      review.deckId,
    ],
  );
};

export const getReviewHistory = async (
  key: string,
  practiceType: number,
  limit = 10,
): Promise<ReviewHistory[]> => {
  const db = await getUserDatabase();
  const results = await db.getAllAsync<{
    key: string;
    practice_type: number;
    timestamp: number;
    duration: number;
    grade: number;
    mistakes: number;
    deck_id: number | null;
  }>(
    `SELECT * FROM review_history
     WHERE key = ? AND practice_type = ?
     ORDER BY timestamp DESC LIMIT ?`,
    [key, practiceType, limit],
  );

  return results.map((r) => ({
    key: r.key,
    practiceType: r.practice_type,
    timestamp: r.timestamp,
    duration: r.duration,
    grade: RATING_MAP[r.grade] || "good",
    mistakes: r.mistakes,
    deckId: r.deck_id,
  }));
};

export const getTodayReviewCount = async (): Promise<number> => {
  const db = await getUserDatabase();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const result = await db.getFirstAsync<{ count: number }>(
    "SELECT COUNT(*) as count FROM review_history WHERE timestamp >= ?",
    [startOfDay.getTime()],
  );

  return result?.count ?? 0;
};

export const getReviewStreak = async (): Promise<number> => {
  const db = await getUserDatabase();

  // Get distinct days with reviews, ordered by most recent
  const results = await db.getAllAsync<{ day: string }>(
    `SELECT DISTINCT date(timestamp / 1000, 'unixepoch', 'localtime') as day
     FROM review_history
     ORDER BY day DESC`,
  );

  if (results.length === 0) return 0;

  let streak = 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (let i = 0; i < results.length; i++) {
    const reviewDate = new Date(results[i].day);
    const expectedDate = new Date(today);
    expectedDate.setDate(expectedDate.getDate() - i);

    if (reviewDate.getTime() === expectedDate.getTime()) {
      streak++;
    } else if (
      i === 0 &&
      reviewDate.getTime() === expectedDate.getTime() - 86400000
    ) {
      // Allow for yesterday if no review today yet
      streak++;
    } else {
      break;
    }
  }

  return streak;
};

export const getTotalReviewCount = async (): Promise<number> => {
  const db = await getUserDatabase();
  const result = await db.getFirstAsync<{ count: number }>(
    "SELECT COUNT(*) as count FROM review_history",
  );
  return result?.count ?? 0;
};

export const getAccuracy = async (days = 30): Promise<number> => {
  const db = await getUserDatabase();
  const startTime = Date.now() - days * 86400000;

  const result = await db.getFirstAsync<{ total: number; correct: number }>(
    `SELECT
       COUNT(*) as total,
       SUM(CASE WHEN grade >= 3 THEN 1 ELSE 0 END) as correct
     FROM review_history
     WHERE timestamp >= ?`,
    [startTime],
  );

  if (!result || result.total === 0) return 0;
  return (result.correct / result.total) * 100;
};

export const getWeekReviewCount = async (): Promise<number> => {
  const db = await getUserDatabase();
  const startTime = Date.now() - 7 * 86400000;

  const result = await db.getFirstAsync<{ count: number }>(
    "SELECT COUNT(*) as count FROM review_history WHERE timestamp >= ?",
    [startTime],
  );

  return result?.count ?? 0;
};

export const getMonthReviewCount = async (): Promise<number> => {
  const db = await getUserDatabase();
  const startTime = Date.now() - 30 * 86400000;

  const result = await db.getFirstAsync<{ count: number }>(
    "SELECT COUNT(*) as count FROM review_history WHERE timestamp >= ?",
    [startTime],
  );

  return result?.count ?? 0;
};

export const getYearReviewCount = async (): Promise<number> => {
  const db = await getUserDatabase();
  const startTime = Date.now() - 365 * 86400000;

  const result = await db.getFirstAsync<{ count: number }>(
    "SELECT COUNT(*) as count FROM review_history WHERE timestamp >= ?",
    [startTime],
  );

  return result?.count ?? 0;
};

export const getDaysPracticedThisYear = async (): Promise<number> => {
  const db = await getUserDatabase();
  const startTime = Date.now() - 365 * 86400000;

  const result = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(DISTINCT date(timestamp / 1000, 'unixepoch', 'localtime')) as count
     FROM review_history
     WHERE timestamp >= ?`,
    [startTime],
  );

  return result?.count ?? 0;
};

export const getDaysPracticedThisMonth = async (): Promise<number> => {
  const db = await getUserDatabase();
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const result = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(DISTINCT date(timestamp / 1000, 'unixepoch', 'localtime')) as count
     FROM review_history
     WHERE timestamp >= ?`,
    [startOfMonth.getTime()],
  );

  return result?.count ?? 0;
};

export const getMonthlyCalendarData = async (): Promise<Set<number>> => {
  const db = await getUserDatabase();
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    0,
    23,
    59,
    59,
    999,
  );

  const results = await db.getAllAsync<{ day: number }>(
    `SELECT DISTINCT CAST(strftime('%d', timestamp / 1000, 'unixepoch', 'localtime') AS INTEGER) as day
     FROM review_history
     WHERE timestamp >= ? AND timestamp <= ?`,
    [startOfMonth.getTime(), endOfMonth.getTime()],
  );

  return new Set(results.map((r) => r.day));
};

export const getYearlyActivityData = async (): Promise<Map<string, number>> => {
  const db = await getUserDatabase();
  const startTime = Date.now() - 365 * 86400000;

  const results = await db.getAllAsync<{ day: string; count: number }>(
    `SELECT date(timestamp / 1000, 'unixepoch', 'localtime') as day, COUNT(*) as count
     FROM review_history
     WHERE timestamp >= ?
     GROUP BY day`,
    [startTime],
  );

  const activityMap = new Map<string, number>();
  for (const row of results) {
    activityMap.set(row.day, row.count);
  }
  return activityMap;
};

export interface LearningProgressStats {
  mastered: number; // status = 2 (review) with high stability
  learning: number; // status = 1 (learning) or status = 3 (relearning)
  newCount: number; // status = 0 (new) or not in database
  total: number;
}

export const getLearningProgressStats =
  async (): Promise<LearningProgressStats> => {
    const db = await getUserDatabase();

    // Get counts by status
    const results = await db.getAllAsync<{ status: number; count: number }>(
      `SELECT status, COUNT(*) as count FROM fsrs_card GROUP BY status`,
    );

    let mastered = 0;
    let learning = 0;
    let newCount = 0;

    for (const row of results) {
      switch (row.status) {
        case 0: // new
          newCount += row.count;
          break;
        case 1: // learning
        case 3: // relearning
          learning += row.count;
          break;
        case 2: // review (mastered)
          mastered += row.count;
          break;
      }
    }

    const total = mastered + learning + newCount;

    return { mastered, learning, newCount, total };
  };

// SRS status types for UI display
export type SrsDisplayStatus = "new" | "learning" | "due" | "mastered";

export interface CharacterSrsStatus {
  character: string;
  status: SrsDisplayStatus;
}

export const getCharactersSrsStatus = async (
  characters: string[],
  practiceType: number,
): Promise<Map<string, SrsDisplayStatus>> => {
  if (characters.length === 0) return new Map();

  const db = await getUserDatabase();
  const now = Date.now();
  const placeholders = characters.map(() => "?").join(",");

  const results = await db.getAllAsync<{
    key: string;
    status: number;
    last_review: number | null;
    interval: number;
  }>(
    `SELECT key, status, last_review, interval FROM fsrs_card
     WHERE key IN (${placeholders}) AND practice_type = ?`,
    [...characters, practiceType],
  );

  const statusMap = new Map<string, SrsDisplayStatus>();

  // First, mark all characters as 'new' by default
  for (const char of characters) {
    statusMap.set(char, "new");
  }

  // Update with actual status from database
  for (const row of results) {
    let displayStatus: SrsDisplayStatus;

    switch (row.status) {
      case 0: // new
        displayStatus = "new";
        break;
      case 1: // learning
      case 3: // relearning
        displayStatus = "learning";
        break;
      case 2: // review
        // Check if due for review
        if (
          row.last_review &&
          row.last_review + row.interval * 86400000 <= now
        ) {
          displayStatus = "due";
        } else {
          displayStatus = "mastered";
        }
        break;
      default:
        displayStatus = "new";
    }

    statusMap.set(row.key, displayStatus);
  }

  return statusMap;
};

// Get deck-specific SRS stats
export interface DeckSrsStats {
  total: number;
  mastered: number;
  due: number;
  newCount: number;
  lastReview: number | null;
}

export const getDeckSrsStats = async (
  deckId: number,
  practiceType: number,
): Promise<DeckSrsStats> => {
  const db = await getUserDatabase();
  const now = Date.now();

  // Get all characters in the deck
  const deckEntries = await db.getAllAsync<{ character: string }>(
    `SELECT character FROM letter_deck_entry WHERE deck_id = ?`,
    [deckId],
  );

  if (deckEntries.length === 0) {
    return { total: 0, mastered: 0, due: 0, newCount: 0, lastReview: null };
  }

  const characters = deckEntries.map((e) => e.character);
  const placeholders = characters.map(() => "?").join(",");

  // Get SRS cards for these characters
  const results = await db.getAllAsync<{
    key: string;
    status: number;
    last_review: number | null;
    interval: number;
  }>(
    `SELECT key, status, last_review, interval FROM fsrs_card
     WHERE key IN (${placeholders}) AND practice_type = ?`,
    [...characters, practiceType],
  );

  // Create a map for quick lookup
  const cardMap = new Map<
    string,
    { status: number; lastReview: number | null; interval: number }
  >();
  let latestReview: number | null = null;

  for (const row of results) {
    cardMap.set(row.key, {
      status: row.status,
      lastReview: row.last_review,
      interval: row.interval,
    });
    if (row.last_review && (!latestReview || row.last_review > latestReview)) {
      latestReview = row.last_review;
    }
  }

  let mastered = 0;
  let due = 0;
  let newCount = 0;

  for (const char of characters) {
    const card = cardMap.get(char);
    if (!card) {
      // No SRS card = new
      newCount++;
    } else {
      switch (card.status) {
        case 0: // new
          newCount++;
          break;
        case 1: // learning
        case 3: // relearning
          due++;
          break;
        case 2: // review
          if (
            card.lastReview &&
            card.lastReview + card.interval * 86400000 <= now
          ) {
            due++;
          } else {
            mastered++;
          }
          break;
        default:
          newCount++;
      }
    }
  }

  return {
    total: characters.length,
    mastered,
    due,
    newCount,
    lastReview: latestReview,
  };
};

// Get vocab deck SRS stats
export const getVocabDeckSrsStats = async (
  deckId: number,
  practiceType: number,
): Promise<DeckSrsStats> => {
  const db = await getUserDatabase();
  const now = Date.now();

  // Get all expression IDs in the deck
  const deckEntries = await db.getAllAsync<{ expression_id: number }>(
    `SELECT expression_id FROM vocab_deck_entry WHERE deck_id = ?`,
    [deckId],
  );

  if (deckEntries.length === 0) {
    return { total: 0, mastered: 0, due: 0, newCount: 0, lastReview: null };
  }

  const vocabKeys = deckEntries.map((e) => `vocab_${e.expression_id}`);
  const placeholders = vocabKeys.map(() => "?").join(",");

  // Get SRS cards for these vocab items
  const results = await db.getAllAsync<{
    key: string;
    status: number;
    last_review: number | null;
    interval: number;
  }>(
    `SELECT key, status, last_review, interval FROM fsrs_card
     WHERE key IN (${placeholders}) AND practice_type = ?`,
    [...vocabKeys, practiceType],
  );

  // Create a map for quick lookup
  const cardMap = new Map<
    string,
    { status: number; lastReview: number | null; interval: number }
  >();
  let latestReview: number | null = null;

  for (const row of results) {
    cardMap.set(row.key, {
      status: row.status,
      lastReview: row.last_review,
      interval: row.interval,
    });
    if (row.last_review && (!latestReview || row.last_review > latestReview)) {
      latestReview = row.last_review;
    }
  }

  let mastered = 0;
  let due = 0;
  let newCount = 0;

  for (const key of vocabKeys) {
    const card = cardMap.get(key);
    if (!card) {
      // No SRS card = new
      newCount++;
    } else {
      switch (card.status) {
        case 0: // new
          newCount++;
          break;
        case 1: // learning
        case 3: // relearning
          due++;
          break;
        case 2: // review
          if (
            card.lastReview &&
            card.lastReview + card.interval * 86400000 <= now
          ) {
            due++;
          } else {
            mastered++;
          }
          break;
        default:
          newCount++;
      }
    }
  }

  return {
    total: deckEntries.length,
    mastered,
    due,
    newCount,
    lastReview: latestReview,
  };
};

// Daily limits tracking

export interface DailyProgress {
  newCardsToday: number;
  reviewsToday: number;
}

/**
 * Get today's practice progress for daily limits
 * - newCardsToday: count of cards reviewed for the first time today
 * - reviewsToday: count of cards that were already known and reviewed today
 */
export const getTodayProgress = async (
  practiceType?: number,
): Promise<DailyProgress> => {
  const db = await getUserDatabase();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const startTimestamp = startOfDay.getTime();

  // Query to get new cards (first review) and reviews (repeat reviews) today
  // A "new card" is one where this is the first review ever (no earlier review exists)
  // A "review" is one where the card was reviewed before today

  const practiceTypeFilter = practiceType !== undefined
    ? "AND practice_type = ?"
    : "";
  const params: (number | string)[] = practiceType !== undefined
    ? [startTimestamp, practiceType, startTimestamp, practiceType]
    : [startTimestamp, startTimestamp];

  // Get cards reviewed today that had no review before today (new cards)
  const newCardsQuery = practiceType !== undefined
    ? `SELECT COUNT(DISTINCT key) as count
       FROM review_history r1
       WHERE timestamp >= ?
       AND practice_type = ?
       AND NOT EXISTS (
         SELECT 1 FROM review_history r2
         WHERE r2.key = r1.key
         AND r2.practice_type = r1.practice_type
         AND r2.timestamp < ?
       )`
    : `SELECT COUNT(DISTINCT key || '_' || practice_type) as count
       FROM review_history r1
       WHERE timestamp >= ?
       AND NOT EXISTS (
         SELECT 1 FROM review_history r2
         WHERE r2.key = r1.key
         AND r2.practice_type = r1.practice_type
         AND r2.timestamp < ?
       )`;

  const newCardsParams = practiceType !== undefined
    ? [startTimestamp, practiceType, startTimestamp]
    : [startTimestamp, startTimestamp];

  const newCardsResult = await db.getFirstAsync<{ count: number }>(
    newCardsQuery,
    newCardsParams,
  );

  // Get cards reviewed today that had a review before today (review cards)
  const reviewsQuery = practiceType !== undefined
    ? `SELECT COUNT(DISTINCT key) as count
       FROM review_history r1
       WHERE timestamp >= ?
       AND practice_type = ?
       AND EXISTS (
         SELECT 1 FROM review_history r2
         WHERE r2.key = r1.key
         AND r2.practice_type = r1.practice_type
         AND r2.timestamp < ?
       )`
    : `SELECT COUNT(DISTINCT key || '_' || practice_type) as count
       FROM review_history r1
       WHERE timestamp >= ?
       AND EXISTS (
         SELECT 1 FROM review_history r2
         WHERE r2.key = r1.key
         AND r2.practice_type = r1.practice_type
         AND r2.timestamp < ?
       )`;

  const reviewsParams = practiceType !== undefined
    ? [startTimestamp, practiceType, startTimestamp]
    : [startTimestamp, startTimestamp];

  const reviewsResult = await db.getFirstAsync<{ count: number }>(
    reviewsQuery,
    reviewsParams,
  );

  return {
    newCardsToday: newCardsResult?.count ?? 0,
    reviewsToday: reviewsResult?.count ?? 0,
  };
};

/**
 * Get remaining daily allowance based on limits
 */
export const getRemainingDailyAllowance = async (
  newCardsLimit: number,
  reviewsLimit: number,
  practiceType?: number,
): Promise<{ newCardsRemaining: number; reviewsRemaining: number }> => {
  const progress = await getTodayProgress(practiceType);
  return {
    newCardsRemaining: Math.max(0, newCardsLimit - progress.newCardsToday),
    reviewsRemaining: Math.max(0, reviewsLimit - progress.reviewsToday),
  };
};

// Get SRS status for vocab items (using vocab_${id} keys)
export const getVocabSrsStatus = async (
  expressionIds: number[],
  practiceType: number,
): Promise<Map<number, SrsDisplayStatus>> => {
  if (expressionIds.length === 0) return new Map();

  const db = await getUserDatabase();
  const now = Date.now();
  const vocabKeys = expressionIds.map((id) => `vocab_${id}`);
  const placeholders = vocabKeys.map(() => "?").join(",");

  const results = await db.getAllAsync<{
    key: string;
    status: number;
    last_review: number | null;
    interval: number;
  }>(
    `SELECT key, status, last_review, interval FROM fsrs_card
     WHERE key IN (${placeholders}) AND practice_type = ?`,
    [...vocabKeys, practiceType],
  );

  const statusMap = new Map<number, SrsDisplayStatus>();

  // First, mark all as 'new' by default
  for (const id of expressionIds) {
    statusMap.set(id, "new");
  }

  // Update with actual status from database
  for (const row of results) {
    // Extract expression ID from key (vocab_123 -> 123)
    const idMatch = row.key.match(/^vocab_(\d+)$/);
    if (!idMatch) continue;
    const expressionId = parseInt(idMatch[1], 10);

    let displayStatus: SrsDisplayStatus;

    switch (row.status) {
      case 0: // new
        displayStatus = "new";
        break;
      case 1: // learning
      case 3: // relearning
        displayStatus = "learning";
        break;
      case 2: // review
        // Check if due for review
        if (
          row.last_review &&
          row.last_review + row.interval * 86400000 <= now
        ) {
          displayStatus = "due";
        } else {
          displayStatus = "mastered";
        }
        break;
      default:
        displayStatus = "new";
    }

    statusMap.set(expressionId, displayStatus);
  }

  return statusMap;
};
