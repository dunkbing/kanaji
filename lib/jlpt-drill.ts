import * as wanakana from "wanakana";

import type { FuriganaSegment } from "../db/repositories/kanjiRepository";
import { pickReadingOptions } from "./reading-options";

// JLPT 文字・語彙 style questions built only from dictionary data:
// - "reading" (漢字読み): word underlined in kanji, pick its reading
// - "spelling" (表記): word underlined in hiragana, pick its kanji spelling
// The sentence must contain the word verbatim, and the sentence's own
// furigana must give the word a reading the dictionary knows, so the answer
// is never guessed. Wrong options are real readings/words from the DB.

export type JlptQuestionKind = "reading" | "spelling";

export interface JlptSentence {
  sentence: string;
  translation: string;
  furigana: FuriganaSegment[];
}

export interface JlptWordData {
  id: number;
  level: number | null; // JLPT level of the word (5 = N5 … 1 = N1)
  spellings: string[]; // the entry's kanji forms
  readings: string[]; // the entry's kana forms
  sentences: JlptSentence[];
}

// Where the word sits in its sentence; before/after are empty without one
export interface JlptTarget {
  word: string;
  reading: string;
  before: string;
  after: string;
  translation: string | null;
}

export interface JlptDistractors {
  similarReadings: string[]; // readings of real words sharing a kanji
  randomReadings: string[]; // random real word readings of similar length
  invalidReadings: string[]; // other readings of the same spelling (also right)
  spellings: string[]; // look-alike swaps, homophones, words sharing a kanji
}

export interface JlptQuestion extends JlptTarget {
  kind: JlptQuestionKind;
  vocabId: number;
  options: string[];
  answer: string;
}

const hasKanji = (text: string) => [...text].some((c) => wanakana.isKanji(c));

const shuffle = <T>(items: T[], random: () => number): T[] => {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

// The word's reading from the sentence furigana, or null when the word
// isn't there or cuts through an annotated segment (日 inside 日本)
export const readingInSentence = (
  furigana: FuriganaSegment[],
  word: string,
): string | null => {
  const text = furigana.map((s) => s.text).join("");
  const start = text.indexOf(word);
  if (start === -1) return null;
  const end = start + word.length;

  let reading = "";
  let position = 0;
  for (const segment of furigana) {
    const segStart = position;
    const segEnd = position + segment.text.length;
    position = segEnd;
    if (segEnd <= start || segStart >= end) continue;
    const inside = segStart >= start && segEnd <= end;
    if (inside) {
      reading += segment.annotation ?? segment.text;
    } else if (segment.annotation) {
      return null;
    } else {
      reading += segment.text.slice(
        Math.max(start, segStart) - segStart,
        Math.min(end, segEnd) - segStart,
      );
    }
  }
  return wanakana.toHiragana(reading);
};

// Every kanji in the sentence besides the word is at or below its level
const fitsLevel = (
  sentence: string,
  word: string,
  level: number | null,
  kanjiLevels: Map<string, number>,
): boolean =>
  [...sentence.replace(word, "")]
    .filter((c) => wanakana.isKanji(c))
    .every((c) => (kanjiLevels.get(c) ?? 0) >= (level ?? 1));

// A sentence for the word (easy kanji, then short), or the bare word
export const pickTarget = (
  word: JlptWordData,
  kanjiLevels: Map<string, number>,
  random: () => number = Math.random,
): JlptTarget | null => {
  const readings = new Set(word.readings.map((r) => wanakana.toHiragana(r)));
  const candidates: (JlptTarget & { fits: boolean; length: number })[] = [];
  for (const s of word.sentences) {
    for (const spelling of word.spellings) {
      if (!hasKanji(spelling) || !s.sentence.includes(spelling)) continue;
      const reading = readingInSentence(s.furigana, spelling);
      if (!reading || !readings.has(reading)) continue;
      const at = s.sentence.indexOf(spelling);
      candidates.push({
        word: spelling,
        reading,
        before: s.sentence.slice(0, at),
        after: s.sentence.slice(at + spelling.length),
        translation: s.translation,
        fits: fitsLevel(s.sentence, spelling, word.level, kanjiLevels),
        length: s.sentence.length,
      });
      break;
    }
  }

  if (candidates.length > 0) {
    candidates.sort(
      (a, b) => Number(b.fits) - Number(a.fits) || a.length - b.length,
    );
    const best = candidates.filter((c) => c.fits === candidates[0].fits);
    const {
      word: w,
      reading,
      before,
      after,
      translation,
    } = best[Math.floor(random() * Math.min(3, best.length))];
    return { word: w, reading, before, after, translation };
  }

  const spelling = word.spellings.find(hasKanji);
  if (!spelling || word.readings.length === 0) return null;
  return {
    word: spelling,
    reading: wanakana.toHiragana(word.readings[0]),
    before: "",
    after: "",
    translation: null,
  };
};

// Options for the target, or null when the DB can't give 3 good wrong ones.
// 表記 needs a sentence: homophones are only wrong in context.
export const buildJlptQuestion = ({
  word,
  target,
  kind,
  distractors,
  sessionReadings,
  random = Math.random,
}: {
  word: JlptWordData;
  target: JlptTarget;
  kind: JlptQuestionKind;
  distractors: JlptDistractors;
  sessionReadings: string[];
  random?: () => number;
}): JlptQuestion | null => {
  const base = { ...target, vocabId: word.id };
  const hasSentence = target.translation !== null;

  if (kind === "spelling" && hasSentence) {
    const length = [...target.word].length;
    const gap = (s: string) => Math.abs([...s].length - length);
    const wrong = [
      ...new Set(
        distractors.spellings.filter(
          (s) => hasKanji(s) && !word.spellings.includes(s) && gap(s) <= 1,
        ),
      ),
    ]
      .sort((a, b) => gap(a) - gap(b))
      .slice(0, 3);
    if (wrong.length === 3) {
      return {
        ...base,
        kind,
        answer: target.word,
        options: shuffle([target.word, ...wrong], random),
      };
    }
  }

  const correct = target.reading;
  const invalid = new Set(
    [...word.readings, ...distractors.invalidReadings].map((r) =>
      wanakana.toHiragana(r),
    ),
  );
  const length = [...correct].length;
  const usable = (readings: string[]) =>
    readings.filter(
      (r) =>
        wanakana.isHiragana(r) &&
        !invalid.has(r) &&
        Math.abs([...r].length - length) <= 1,
    );
  const options = pickReadingOptions({
    correct,
    ownReadings: usable(distractors.similarReadings),
    sessionReadings: usable(sessionReadings),
    randomReadings: usable(distractors.randomReadings),
    count: 4,
    random,
  });
  if (options.length < 4) return null;
  return { ...base, kind: "reading", answer: correct, options };
};
