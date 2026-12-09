import {
  decodePattern,
  recognize,
  type Candidate,
  type Pattern,
  type ReferencePattern,
} from "./recognizer";

export type { Candidate, Pattern } from "./recognizer";

let references: ReferencePattern[] | null = null;

/**
 * Reference patterns for every character with stroke data (~1 MB JSON built
 * by scripts/build-handwriting-patterns.ts). Required lazily so the cost is
 * only paid the first time someone draws.
 */
export function loadReferencePatterns(): ReferencePattern[] {
  if (!references) {
    const entries: string[] = require("../../assets/handwriting-patterns.json");
    references = entries.map(decodePattern);
  }
  return references;
}

/**
 * Recognize drawn strokes (any coordinate space, e.g. canvas pixels) and
 * return the best candidates. Yields to the event loop first so the stroke
 * that triggered it is painted before the matching runs.
 */
export function recognizeHandwriting(
  drawn: Pattern,
  limit = 10,
): Promise<Candidate[]> {
  return new Promise((resolve) => {
    setTimeout(
      () => resolve(recognize(drawn, loadReferencePatterns(), limit)),
      0,
    );
  });
}
