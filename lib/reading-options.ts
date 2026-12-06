import * as wanakana from "wanakana";

// Options for a "pick the reading" question: the correct reading plus wrong
// ones a learner could really mix up, taken in this order:
// 1. the kanji's other readings (学 in 学生: まな when the answer is がく)
// 2. other words' readings from the same session, of similar length
// 3. random real readings of the same length
// Distractors used to be random single kana, so a multi-kana answer was the
// only long option and could be picked by length alone.

interface ReadingOptionsInput {
  correct: string;
  ownReadings: string[];
  sessionReadings: string[];
  randomReadings: string[];
  count?: number;
  random?: () => number;
}

const shuffle = <T>(items: T[], random: () => number): T[] => {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

export const pickReadingOptions = ({
  correct,
  ownReadings,
  sessionReadings,
  randomReadings,
  count = 8,
  random = Math.random,
}: ReadingOptionsInput): string[] => {
  const lengthGap = (reading: string) =>
    Math.abs([...reading].length - [...correct].length);
  const similar = shuffle(sessionReadings, random)
    .filter((r) => lengthGap(r) <= 1)
    .sort((a, b) => lengthGap(a) - lengthGap(b));

  const options = new Set([correct]);
  for (const reading of [
    ...shuffle(ownReadings, random),
    ...similar,
    ...shuffle(randomReadings, random),
  ]) {
    if (options.size >= count) break;
    if (reading) options.add(reading);
  }
  return shuffle([...options], random);
};

// Typed answers: romaji or either kana script, compared as hiragana
// (gaku, がく and ガク all match がく)
export const normalizeTypedReading = (text: string): string =>
  wanakana.toHiragana(text.replace(/\s+/g, ""));

export const isCorrectReading = (answer: string, correct: string): boolean =>
  normalizeTypedReading(answer) === normalizeTypedReading(correct);
