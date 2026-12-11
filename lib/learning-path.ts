// "Start here" path for beginners: one deck after another, started from Home's
// Continue button. Pure helpers; Home and onboarding hold the state.
import type { SrsDisplayStatus } from "@/db/repositories/srsRepository";
import type { FsrsRating } from "@/types/srs";

export const PATH_DECKS = ["Hiragana", "Katakana", "JLPT N5", "JLPT N4"];

/** Path decks don't count toward the free deck limit. */
export const isPathDeck = (name: string) => PATH_DECKS.includes(name);

/** Path step for an onboarding answer; null = beyond the path (N3–N1) or skipped. */
export const pathStartFor = (level: string): number | null =>
  ({ new: 0, kana: 2, n4: 3 })[level] ?? null;

/** Characters not yet practiced, in learning order. */
export const newCharacters = (
  order: string[],
  status: Map<string, SrsDisplayStatus>,
): string[] => order.filter((c) => (status.get(c) ?? "new") === "new");

/** First step at or after `step` that still has new characters; stays on the last step. */
export const currentPathStep = (
  step: number,
  hasNew: (step: number) => boolean,
): number => {
  let s = step;
  while (s < PATH_DECKS.length - 1 && !hasNew(s)) s++;
  return s;
};

/**
 * Grade a written character from its mistakes (hints count as mistakes; a
 * revealed answer is Again), for users who don't pick Again/Hard/Good themselves.
 * `ratedBefore` = times it was already rated this session: the session only
 * ends when every card is graduated, so repeats get easier to pass and the
 * third rated try always passes.
 */
export const autoRating = (
  mistakes: number,
  ratedBefore: number,
  revealed = false,
): FsrsRating => {
  if (ratedBefore >= 2) return "good";
  if (revealed) return "again";
  if (mistakes === 0) return "good";
  if (ratedBefore === 1) return mistakes <= 2 ? "good" : "again";
  return mistakes <= 2 ? "hard" : "again";
};
