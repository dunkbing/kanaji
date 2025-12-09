// Spaced Repetition System (FSRS) types ported from kanaji-kt

export type FsrsCardStatus = 'new' | 'learning' | 'review' | 'relearning';

export type FsrsRating = 'again' | 'hard' | 'good' | 'easy';

export const FsrsRatingValues: Record<FsrsRating, number> = {
  again: 1,
  hard: 2,
  good: 3,
  easy: 4,
};

export interface FsrsCard {
  key: string; // Character or expression ID
  practiceType: number; // 0 = reading, 1 = writing
  status: FsrsCardStatus;
  stability: number;
  difficulty: number;
  lapses: number;
  repeats: number;
  lastReview: number | null; // timestamp
  interval: number; // in days
}

export interface FsrsCardParams {
  stability: number;
  difficulty: number;
  status: FsrsCardStatus;
}

export interface ReviewHistory {
  key: string;
  practiceType: number;
  timestamp: number;
  duration: number; // in milliseconds
  grade: FsrsRating;
  mistakes: number;
  deckId: number | null;
}

// Deck types
export interface LetterDeck {
  id: number;
  name: string;
  position: number;
}

export interface LetterDeckEntry {
  deckId: number;
  character: string;
  position: number;
}

export interface VocabDeck {
  id: number;
  name: string;
  position: number;
}

export interface VocabDeckEntry {
  deckId: number;
  expressionId: number;
  position: number;
}

// Practice queue item
export interface PracticeQueueItem<T> {
  item: T;
  isNew: boolean;
  practiceType: number;
}

// Daily limits
export interface DailyLimits {
  newCardsPerDay: number;
  reviewsPerDay: number;
  combinedLimit: boolean;
}

// Review statistics
export interface ReviewStats {
  totalReviews: number;
  todayReviews: number;
  weekReviews: number;
  monthReviews: number;
  accuracy: number;
  currentStreak: number;
  longestStreak: number;
}

// SRS status for a deck
export interface DeckSrsStatus {
  newCount: number;
  learningCount: number;
  reviewCount: number;
  dueCount: number;
}
