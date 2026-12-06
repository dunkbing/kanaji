import { expect, test } from "bun:test";

import {
  buildJlptQuestion,
  pickTarget,
  readingInSentence,
  type JlptWordData,
} from "./jlpt-drill";

const homework: JlptWordData = {
  id: 1,
  level: 4,
  spellings: ["宿題"],
  readings: ["しゅくだい"],
  sentences: [
    {
      // 割 is N2: kept only as a fallback
      sentence: "先生は宿題を割り当てた。",
      translation: "The teacher assigned homework.",
      furigana: [
        { text: "先生", annotation: "せんせい" },
        { text: "は" },
        { text: "宿題", annotation: "しゅくだい" },
        { text: "を" },
        { text: "割り当", annotation: "わりあ" },
        { text: "てた。" },
      ],
    },
    {
      sentence: "宿題を忘れた。",
      translation: "I forgot my homework.",
      furigana: [
        { text: "宿題", annotation: "しゅくだい" },
        { text: "を" },
        { text: "忘", annotation: "わす" },
        { text: "れた。" },
      ],
    },
  ],
};
const levels = new Map([
  ["先", 5],
  ["生", 5],
  ["宿", 4],
  ["題", 4],
  ["忘", 4],
  ["割", 2],
]);
const distractors = {
  similarReadings: ["もんだい", "しゅくはく", "わだい", "やどや"],
  randomReadings: ["けんきゅう", "しょくじ"],
  invalidReadings: [],
  spellings: ["宿泊", "問題", "宿題", "課題", "題"],
};

test("finds the word's reading in the sentence furigana, not inside a longer word", () => {
  const furigana = homework.sentences[1].furigana;
  expect(readingInSentence(furigana, "宿題")).toBe("しゅくだい");
  expect(readingInSentence(furigana, "忘れる")).toBeNull();
  expect(
    readingInSentence([{ text: "日本", annotation: "にほん" }], "日"),
  ).toBeNull();
});

test("builds 漢字読み and 表記 questions from a level-appropriate sentence", () => {
  const target = pickTarget(homework, levels, () => 0);
  expect(target).toMatchObject({
    word: "宿題",
    reading: "しゅくだい",
    before: "",
    after: "を忘れた。",
  });
  if (!target) return;

  const reading = buildJlptQuestion({
    word: homework,
    target,
    kind: "reading",
    distractors,
    sessionReadings: [],
  });
  expect(reading?.options).toHaveLength(4);
  expect(reading?.options).toContain("しゅくだい");
  // Only real readings within one kana of the answer's length
  for (const option of reading?.options ?? []) {
    expect(Math.abs([...option].length - 5)).toBeLessThanOrEqual(1);
  }

  const spelling = buildJlptQuestion({
    word: homework,
    target,
    kind: "spelling",
    distractors,
    sessionReadings: [],
  });
  expect(spelling?.kind).toBe("spelling");
  expect(spelling?.answer).toBe("宿題");
  expect([...(spelling?.options ?? [])].sort()).toEqual(
    ["宿題", "宿泊", "問題", "課題"].sort(),
  );
});
