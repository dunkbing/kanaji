import * as wanakana from "wanakana";

/** What a listening question needs from a word. */
export interface ListeningWord {
  id: number;
  expression: string | null;
  kanaExpression: string;
}

const reading = (w: ListeningWord) => wanakana.toHiragana(w.kanaExpression);
export const shownText = (w: ListeningWord) => w.expression || w.kanaExpression;

/**
 * Options for "which word did you hear?": the target plus `count - 1` other
 * words. Words that sound the same (はし 橋/箸) or look the same are left out,
 * since either answer would be right. Closest reading lengths first, so the
 * answer can't be picked by length alone.
 */
export function pickListeningOptions<T extends ListeningWord>(
  target: T,
  pool: T[],
  count = 4,
  random: () => number = Math.random,
): T[] {
  const sounds = new Set([reading(target)]);
  const looks = new Set([shownText(target)]);
  const length = [...reading(target)].length;
  const candidates = pool
    .map((w) => ({ w, r: random() }))
    .sort(
      (a, b) =>
        Math.abs([...reading(a.w)].length - length) -
          Math.abs([...reading(b.w)].length - length) || a.r - b.r,
    );
  const picked: T[] = [];
  for (const { w } of candidates) {
    if (picked.length === count - 1) break;
    if (sounds.has(reading(w)) || looks.has(shownText(w))) continue;
    sounds.add(reading(w));
    looks.add(shownText(w));
    picked.push(w);
  }
  return [target, ...picked]
    .map((w) => ({ w, r: random() }))
    .sort((a, b) => a.r - b.r)
    .map(({ w }) => w);
}
