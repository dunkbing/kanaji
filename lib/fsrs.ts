/**
 * FSRS (Free Spaced Repetition Scheduler) Algorithm Implementation
 * Ported from kanaji-kt FsrsAlgorithm.kt
 *
 * FSRS-5 algorithm for optimal spaced repetition scheduling
 */

import type {
  FsrsCard,
  FsrsCardStatus,
  FsrsRating,
  FsrsCardParams,
} from "@/types";

// FSRS-5 default weights
const DEFAULT_WEIGHTS = [
  0.4072, // w0
  1.1829, // w1
  3.1262, // w2
  15.4722, // w3
  7.2102, // w4
  0.5316, // w5
  1.0651, // w6
  0.0234, // w7
  1.616, // w8
  0.1544, // w9
  1.0824, // w10
  1.9813, // w11
  0.0953, // w12
  0.2975, // w13
  2.2042, // w14
  0.2407, // w15
  2.9466, // w16
  0.5034, // w17
  0.6567, // w18
];

// Constants
const MAX_INTERVAL = 355; // Maximum interval in days
const RETENTION_TARGET = 0.9; // 90% retention target
const DECAY = -0.5;
const FACTOR = 19 / 81;

export class FsrsAlgorithm {
  private weights: number[];

  constructor(weights: number[] = DEFAULT_WEIGHTS) {
    this.weights = weights;
  }

  /**
   * Calculate initial difficulty for a new card
   */
  private initDifficulty(rating: number): number {
    const w = this.weights;
    return this.clampDifficulty(w[4] - Math.exp(w[5] * (rating - 1)) + 1);
  }

  /**
   * Calculate initial stability for a new card
   */
  private initStability(rating: number): number {
    const w = this.weights;
    return Math.max(w[rating - 1], 0.1);
  }

  /**
   * Clamp difficulty to valid range (1-10)
   */
  private clampDifficulty(d: number): number {
    return Math.min(Math.max(d, 1), 10);
  }

  /**
   * Calculate new difficulty after a review
   */
  private nextDifficulty(d: number, rating: number): number {
    const w = this.weights;
    // FSRS-5: linear damping so difficulty approaches 10 asymptotically
    const deltaD = -w[6] * (rating - 3);
    const dampedD = d + (deltaD * (10 - d)) / 9;
    // Mean-revert toward D0(Easy), not w4 (that was FSRS-4.5)
    return this.clampDifficulty(
      this.meanReversion(this.initDifficulty(4), dampedD),
    );
  }

  /**
   * Mean reversion for difficulty
   */
  private meanReversion(initial: number, current: number): number {
    const w = this.weights;
    return w[7] * initial + (1 - w[7]) * current;
  }

  /**
   * Calculate retrievability (probability of recall)
   */
  private retrievability(elapsedDays: number, stability: number): number {
    if (stability <= 0) return 0;
    return Math.pow(1 + (FACTOR * elapsedDays) / stability, DECAY);
  }

  /**
   * Calculate interval from stability
   */
  private stabilityToInterval(stability: number): number {
    const interval =
      (stability / FACTOR) * (Math.pow(RETENTION_TARGET, 1 / DECAY) - 1);
    return Math.min(Math.max(Math.round(interval), 1), MAX_INTERVAL);
  }

  /**
   * Calculate new stability after successful recall
   */
  private nextRecallStability(
    d: number,
    s: number,
    r: number,
    rating: number,
  ): number {
    const w = this.weights;
    const hardPenalty = rating === 2 ? w[15] : 1;
    const easyBonus = rating === 4 ? w[16] : 1;

    return (
      s *
      (1 +
        Math.exp(w[8]) *
          (11 - d) *
          Math.pow(s, -w[9]) *
          (Math.exp((1 - r) * w[10]) - 1) *
          hardPenalty *
          easyBonus)
    );
  }

  /**
   * Calculate new stability after forgetting (lapse)
   */
  private nextForgetStability(d: number, s: number, r: number): number {
    const w = this.weights;
    const forgetS =
      w[11] *
      Math.pow(d, -w[12]) *
      (Math.pow(s + 1, w[13]) - 1) *
      Math.exp((1 - r) * w[14]);
    // Forgetting must never make a card more stable than it was
    return Math.min(forgetS, s);
  }

  /**
   * Calculate short-term stability for learning/relearning
   */
  private shortTermStability(s: number, rating: number): number {
    const w = this.weights;
    return s * Math.exp(w[17] * (rating - 3 + w[18]));
  }

  /**
   * Update card parameters based on review rating
   */
  updateParams(
    card: FsrsCard,
    rating: FsrsRating,
    now: number = Date.now(),
  ): FsrsCardParams {
    const ratingNum =
      rating === "again"
        ? 1
        : rating === "hard"
          ? 2
          : rating === "good"
            ? 3
            : 4;

    // For new cards
    if (card.status === "new") {
      const difficulty = this.initDifficulty(ratingNum);
      const stability = this.initStability(ratingNum);
      // Again/Hard → learning, Good/Easy → review (graduate immediately)
      const status: FsrsCardStatus = ratingNum <= 2 ? "learning" : "review";

      return { difficulty, stability, status };
    }

    // Calculate elapsed days since last review
    const elapsedMs = card.lastReview ? now - card.lastReview : 0;
    const elapsedDays = elapsedMs / (1000 * 60 * 60 * 24);

    // Calculate retrievability
    const r = this.retrievability(elapsedDays, card.stability);

    // Update difficulty
    const newDifficulty = this.nextDifficulty(card.difficulty, ratingNum);

    // Update stability based on rating
    let newStability: number;
    let newStatus: FsrsCardStatus;

    if (ratingNum === 1) {
      // Again - card is forgotten
      if (card.status === "review") {
        newStability = this.nextForgetStability(
          card.difficulty,
          card.stability,
          r,
        );
        newStatus = "relearning";
      } else {
        newStability = this.shortTermStability(card.stability, ratingNum);
        newStatus = card.status === "learning" ? "learning" : "relearning";
      }
    } else if (card.status === "learning" || card.status === "relearning") {
      // In learning phase
      newStability = this.shortTermStability(card.stability, ratingNum);
      newStatus = ratingNum >= 3 ? "review" : card.status;
    } else {
      // Review phase - successful recall
      newStability = this.nextRecallStability(
        card.difficulty,
        card.stability,
        r,
        ratingNum,
      );
      newStatus = "review";
    }

    return {
      difficulty: newDifficulty,
      stability: Math.max(newStability, 0.1),
      status: newStatus,
    };
  }

  /**
   * Calculate next review interval in days
   */
  nextInterval(params: FsrsCardParams): number {
    if (params.status === "learning" || params.status === "relearning") {
      // Short intervals for learning cards (in minutes, converted to fraction of day)
      if (params.stability < 1) {
        return 1 / 1440; // 1 minute
      }
      return Math.min(params.stability / 24, 1); // Convert hours to days, max 1 day
    }

    return this.stabilityToInterval(params.stability);
  }

  /**
   * Get all possible intervals for rating options
   */
  getIntervalOptions(
    card: FsrsCard,
    now: number = Date.now(),
  ): Record<FsrsRating, number> {
    const options = this.scheduleOptions(card, now);
    return {
      again: options.again.interval,
      hard: options.hard.interval,
      good: options.good.interval,
      easy: options.easy.interval,
    };
  }

  /**
   * Params + interval for every rating, with review intervals kept in order
   * (hard <= good < easy) so a harsher rating never schedules further out.
   */
  private scheduleOptions(
    card: FsrsCard,
    now: number,
  ): Record<FsrsRating, { params: FsrsCardParams; interval: number }> {
    const option = (rating: FsrsRating) => {
      const params = this.updateParams(card, rating, now);
      return { params, interval: this.nextInterval(params) };
    };
    const again = option("again");
    const hard = option("hard");
    const good = option("good");
    const easy = option("easy");

    if (hard.params.status === "review" && good.params.status === "review") {
      hard.interval = Math.min(hard.interval, good.interval);
      good.interval = Math.max(good.interval, hard.interval + 1);
    }
    if (good.params.status === "review" && easy.params.status === "review") {
      easy.interval = Math.min(
        Math.max(easy.interval, good.interval + 1),
        MAX_INTERVAL,
      );
    }
    return { again, hard, good, easy };
  }

  /**
   * Apply a rating and return the updated card, ready to save.
   * Review intervals get a small random fuzz so cards learned together
   * don't all come due on the same day.
   */
  schedule(
    card: FsrsCard,
    rating: FsrsRating,
    now: number = Date.now(),
    random: () => number = Math.random,
  ): FsrsCard {
    const { params, interval } = this.scheduleOptions(card, now)[rating];
    return {
      ...card,
      status: params.status,
      stability: params.stability,
      difficulty: params.difficulty,
      // A lapse is forgetting a graduated card, not failing while still learning
      lapses:
        rating === "again" && card.status === "review"
          ? card.lapses + 1
          : card.lapses,
      repeats: card.repeats + 1,
      lastReview: now,
      interval:
        params.status === "review" ? fuzzInterval(interval, random) : interval,
    };
  }
}

/**
 * FSRS fuzz: spread intervals >= 2.5 days by a few percent (wider for short
 * intervals), never below 2 days or above MAX_INTERVAL.
 */
export function fuzzInterval(
  interval: number,
  random: () => number = Math.random,
): number {
  if (interval < 2.5) return interval;
  const ranges = [
    { start: 2.5, end: 7, factor: 0.15 },
    { start: 7, end: 20, factor: 0.1 },
    { start: 20, end: Infinity, factor: 0.05 },
  ];
  let delta = 1;
  for (const { start, end, factor } of ranges) {
    delta += factor * Math.max(Math.min(interval, end) - start, 0);
  }
  const min = Math.max(2, Math.round(interval - delta));
  const max = Math.min(Math.round(interval + delta), MAX_INTERVAL);
  return Math.floor(random() * (max - min + 1)) + min;
}

// Export singleton instance
export const fsrs = new FsrsAlgorithm();

/**
 * Compact Anki-style interval label ("<1m", "10m", "6h", "4d", "2mo", "1.5y").
 * Each unit is rounded before choosing it, so 59.6 minutes reads "1h", not "60m".
 */
export function formatInterval(days: number): string {
  const minutes = Math.round(days * 1440);
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(days * 24);
  if (hours < 24) return `${hours}h`;
  const wholeDays = Math.round(days);
  if (wholeDays < 30) return `${wholeDays}d`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months}mo`;
  return `${Math.max(1, Number((days / 365).toFixed(1)))}y`;
}

/**
 * Create a new FsrsCard for a character/expression
 */
export function createNewCard(key: string, practiceType: number): FsrsCard {
  return {
    key,
    practiceType,
    status: "new",
    stability: 0,
    difficulty: 0,
    lapses: 0,
    repeats: 0,
    lastReview: null,
    interval: 0,
  };
}
