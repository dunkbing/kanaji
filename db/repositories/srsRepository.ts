import type { DailyProgress, FsrsCardRow } from "../schema";
import { userStore } from "../user-store";
import { countStreak } from "@/lib/time";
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

const DAY = 86400000;

const toCard = (r: FsrsCardRow): FsrsCard => ({
  key: r.key,
  practiceType: r.practice_type,
  status: STATUS_MAP[r.status] || "new",
  stability: r.stability,
  difficulty: r.difficulty,
  lapses: r.lapses,
  repeats: r.repeats,
  lastReview: r.last_review,
  interval: r.interval,
});

// When a card is due: learning/relearning cards are always due (0), reviews
// after their interval; new or never-reviewed cards are never "due" (null).
export const cardDueAt = (r: FsrsCardRow): number | null => {
  if (r.status === 1 || r.status === 3) return 0;
  if (r.status === 2 && r.last_review !== null)
    return r.last_review + r.interval * DAY;
  return null;
};

/** Reviews falling due on each of the `days` local days after today. */
export const countDueByDay = (
  cards: FsrsCardRow[],
  now: Date,
  days: number,
): number[] => {
  const dayStart = (i: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + i).getTime();
  const counts = new Array<number>(days).fill(0);
  for (const card of cards) {
    const due = cardDueAt(card);
    if (due === null || due < dayStart(1)) continue;
    for (let i = 0; i < days; i++) {
      if (due < dayStart(i + 2)) {
        counts[i]++;
        break;
      }
    }
  }
  return counts;
};

// Practice types with FSRS cards: writing, reading, flashcard, JLPT, listening
const ALL_PRACTICE_TYPES = [0, 1, 2, 3, 4];

/** Reviews due on each of the next `days` days (tomorrow first), all practice types. */
export const getUpcomingReviews = async (days = 7): Promise<number[]> => {
  const lists = await Promise.all(
    ALL_PRACTICE_TYPES.map((p) => userStore.getCards(p, null)),
  );
  return countDueByDay(lists.flat(), new Date(), days);
};

// Learning/relearning cards, plus reviews due by `cutoff`
const isDue = (r: FsrsCardRow, cutoff: number): boolean => {
  const due = cardDueAt(r);
  return due !== null && due <= cutoff;
};

export const getFsrsCard = async (
  key: string,
  practiceType: number,
): Promise<FsrsCard | null> => {
  const [row] = await userStore.getCards(practiceType, [key]);
  return row ? toCard(row) : null;
};

export const upsertFsrsCard = async (card: FsrsCard): Promise<void> => {
  await userStore.upsertCard({
    key: card.key,
    practice_type: card.practiceType,
    status: STATUS_TO_NUMBER[card.status],
    stability: card.stability,
    difficulty: card.difficulty,
    lapses: card.lapses,
    repeats: card.repeats,
    last_review: card.lastReview,
    interval: card.interval,
  });
};

export const getDueCards = async (
  practiceType: number,
): Promise<FsrsCard[]> => {
  const cutoff = endOfToday();
  const rows = await userStore.getCards(practiceType, null);
  return rows
    .filter((r) => isDue(r, cutoff))
    .sort((a, b) => (a.last_review ?? 0) - (b.last_review ?? 0))
    .map(toCard);
};

export const getNewCardsCount = async (
  keys: string[],
  practiceType: number,
): Promise<number> => {
  const rows = await userStore.getCards(practiceType, keys);
  // Cards that don't exist yet are also "new"
  return rows.filter((r) => r.status === 0).length + keys.length - rows.length;
};

export const getDueCardsCount = async (
  keys: string[],
  practiceType: number,
): Promise<number> => {
  const now = Date.now();
  const rows = await userStore.getCards(practiceType, keys);
  return rows.filter((r) => isDue(r, now)).length;
};

// Review History Repository

export const addReviewHistory = async (
  review: ReviewHistory,
): Promise<void> => {
  await userStore.addReview({
    key: review.key,
    practice_type: review.practiceType,
    timestamp: review.timestamp,
    duration: review.duration,
    grade: RATING_TO_NUMBER[review.grade],
    mistakes: review.mistakes,
    deck_id: review.deckId,
  });
};

export const getReviewHistory = async (
  key: string,
  practiceType: number,
  limit = 10,
): Promise<ReviewHistory[]> => {
  const rows = await userStore.getReviews(key, practiceType, limit);
  return rows.map((r) => ({
    key: r.key,
    practiceType: r.practice_type,
    timestamp: r.timestamp,
    duration: r.duration,
    grade: RATING_MAP[r.grade] || "good",
    mistakes: r.mistakes,
    deckId: r.deck_id,
  }));
};

const startOfToday = (): number => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

const countReviewsSince = (since: number): Promise<number> =>
  userStore.countReviews(since, 0);

// Local "YYYY-MM-DD" -> number of reviews that day
const reviewDays = (
  since = 0,
  until = Number.MAX_SAFE_INTEGER,
): Promise<Record<string, number>> => userStore.reviewDayCounts(since, until);

export const getTodayReviewCount = (): Promise<number> =>
  countReviewsSince(startOfToday());

export const getReviewStreak = async (): Promise<number> => {
  const days = Object.keys(await reviewDays())
    .sort()
    .reverse();
  return countStreak(days, new Date());
};

export const getTotalReviewCount = (): Promise<number> => countReviewsSince(0);

export const getAccuracy = async (days = 30): Promise<number> => {
  const since = Date.now() - days * DAY;
  const total = await countReviewsSince(since);
  if (total === 0) return 0;
  const correct = await userStore.countReviews(since, 3);
  return (correct / total) * 100;
};

export const getWeekReviewCount = (): Promise<number> =>
  countReviewsSince(Date.now() - 7 * DAY);

export const getMonthReviewCount = (): Promise<number> =>
  countReviewsSince(Date.now() - 30 * DAY);

export const getYearReviewCount = (): Promise<number> =>
  countReviewsSince(Date.now() - 365 * DAY);

export const getDaysPracticedThisYear = async (): Promise<number> =>
  Object.keys(await reviewDays(Date.now() - 365 * DAY)).length;

export const getDaysPracticedThisMonth = async (): Promise<number> => {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  return Object.keys(await reviewDays(startOfMonth.getTime())).length;
};

export const getMonthlyCalendarData = async (): Promise<Set<number>> => {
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
  const days = await reviewDays(startOfMonth.getTime(), endOfMonth.getTime());
  return new Set(Object.keys(days).map((day) => parseInt(day.slice(8), 10)));
};

export const getYearlyActivityData = async (): Promise<Map<string, number>> =>
  new Map(Object.entries(await reviewDays(Date.now() - 365 * DAY)));

export interface LearningProgressStats {
  mastered: number; // status = 2 (review) with high stability
  learning: number; // status = 1 (learning) or status = 3 (relearning)
  newCount: number; // status = 0 (new) or not in database
  total: number;
}

export const getLearningProgressStats =
  async (): Promise<LearningProgressStats> => {
    const counts = await userStore.countCardsByStatus();
    const count = (status: number) => counts[String(status)] ?? 0;

    const mastered = count(2); // review
    const learning = count(1) + count(3); // learning + relearning
    const newCount = count(0);

    const total = mastered + learning + newCount;

    return { mastered, learning, newCount, total };
  };

// SRS status types for UI display
export type SrsDisplayStatus = "new" | "learning" | "due" | "mastered";

export interface CharacterSrsStatus {
  character: string;
  status: SrsDisplayStatus;
}

interface CardRow {
  key: string;
  status: number;
  last_review: number | null;
  interval: number;
}

/**
 * Cards due any time today count as due now, so a card scheduled for 3pm
 * shows up in the morning session instead of forcing a second session.
 */
const endOfToday = (): number => {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d.getTime();
};

const dueAt = (row: CardRow): number =>
  (row.last_review ?? 0) + row.interval * 86400000;

const classifyCard = (
  row: CardRow | undefined,
  cutoff: number,
): SrsDisplayStatus => {
  switch (row?.status) {
    case 1: // learning
    case 3: // relearning
      return "learning";
    case 2: // review
      return row.last_review && dueAt(row) <= cutoff ? "due" : "mastered";
    default:
      return "new";
  }
};

const getCardRows = async (
  keys: string[],
  practiceType: number,
): Promise<Map<string, CardRow>> => {
  const rows = await userStore.getCards(practiceType, keys);
  return new Map(rows.map((r) => [r.key, r]));
};

const getKeysSrsStatus = async (
  keys: string[],
  practiceType: number,
): Promise<Map<string, SrsDisplayStatus>> => {
  const rows = await getCardRows(keys, practiceType);
  const cutoff = endOfToday();
  return new Map(keys.map((k) => [k, classifyCard(rows.get(k), cutoff)]));
};

export const getCharactersSrsStatus = getKeysSrsStatus;

// Get deck-specific SRS stats
export interface DeckSrsStats {
  total: number;
  mastered: number;
  due: number; // includes learning/relearning
  newCount: number;
  lastReview: number | null;
}

const getKeysSrsStats = async (
  keys: string[],
  practiceType: number,
): Promise<DeckSrsStats> => {
  const rows = await getCardRows(keys, practiceType);
  const cutoff = endOfToday();
  const stats: DeckSrsStats = {
    total: keys.length,
    mastered: 0,
    due: 0,
    newCount: 0,
    lastReview: null,
  };
  for (const key of keys) {
    const row = rows.get(key);
    const status = classifyCard(row, cutoff);
    if (status === "new") stats.newCount++;
    else if (status === "mastered") stats.mastered++;
    else stats.due++;
    if (row?.last_review && row.last_review > (stats.lastReview ?? 0)) {
      stats.lastReview = row.last_review;
    }
  }
  return stats;
};

export const getDeckSrsStats = async (
  deckId: number,
  practiceType: number,
): Promise<DeckSrsStats> => {
  const entries = await userStore.listEntries("letter", deckId);
  return getKeysSrsStats(
    entries.map((e) => e.item),
    practiceType,
  );
};

// Get vocab deck SRS stats
export const getVocabDeckSrsStats = async (
  deckId: number,
  practiceType: number,
): Promise<DeckSrsStats> => {
  const entries = await userStore.listEntries("vocab", deckId);
  return getKeysSrsStats(
    entries.map((e) => `vocab_${e.item}`),
    practiceType,
  );
};

/**
 * Pick which cards to practice for a status filter, in the order they should
 * be studied, capped at `limit`:
 * - "due": learning cards first, then reviews most overdue relative to their
 *   interval (the ones most likely forgotten)
 * - "new" / "mastered" / "all": deck order
 */
export const getPracticeQueue = async (
  keys: string[],
  practiceType: number,
  status: SrsDisplayStatus | "all",
  limit: number = Infinity,
): Promise<string[]> => {
  if (status === "all") return keys.slice(0, limit);

  const rows = await getCardRows(keys, practiceType);
  const cutoff = endOfToday();
  const now = Date.now();
  const matching = keys.filter((k) => {
    const s = classifyCard(rows.get(k), cutoff);
    return status === "due" ? s === "due" || s === "learning" : s === status;
  });

  if (status === "due") {
    // Learning cards have overdueness Infinity so they sort first
    const overdueness = (k: string) => {
      const row = rows.get(k);
      if (!row || row.status !== 2) return Infinity;
      return (now - (row.last_review ?? 0)) / Math.max(row.interval, 1);
    };
    matching.sort((a, b) => overdueness(b) - overdueness(a));
  }
  return matching.slice(0, limit);
};

// Daily limits tracking

/**
 * Get today's practice progress for daily limits
 * - newCardsToday: count of cards reviewed for the first time today
 * - reviewsToday: count of cards that were already known and reviewed today
 */
export const getTodayProgress = (
  practiceType?: number,
): Promise<DailyProgress> =>
  userStore.todayProgress(startOfToday(), practiceType ?? null);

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
  const statuses = await getKeysSrsStatus(
    expressionIds.map((id) => `vocab_${id}`),
    practiceType,
  );
  return new Map(
    expressionIds.map((id) => [id, statuses.get(`vocab_${id}`) ?? "new"]),
  );
};

// Cards forgotten again and again after being learned ("leeches", as in Anki).
// More of the same drilling rarely helps; they need a new way to remember.
export const LEECH_LAPSES = 4;

export interface LeechCharacter {
  character: string;
  lapses: number;
}

// Character practice types: 0 = writing, 1 = reading
const CHARACTER_PRACTICE_TYPES = [0, 1];

// Characters (not vocab) that are leeches in writing or reading, worst first
export const getLeechCharacters = async (): Promise<LeechCharacter[]> => {
  const worst = new Map<string, number>();
  for (const practiceType of CHARACTER_PRACTICE_TYPES) {
    for (const card of await userStore.getCards(practiceType, null)) {
      if (card.key.startsWith("vocab_") || card.lapses < LEECH_LAPSES) continue;
      worst.set(card.key, Math.max(worst.get(card.key) ?? 0, card.lapses));
    }
  }
  return [...worst]
    .map(([character, lapses]) => ({ character, lapses }))
    .sort((a, b) => b.lapses - a.lapses);
};
