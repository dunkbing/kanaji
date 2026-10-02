import { expect, test } from "bun:test";

import {
  isCorrectReading,
  normalizeTypedReading,
  pickReadingOptions,
} from "./reading-options";

const base = {
  correct: "がく",
  ownReadings: ["がく", "まな"],
  sessionReadings: ["せい", "ほん", "にち", "ひ", "がっこう", "がく"],
  randomReadings: ["かん", "けん", "しょう", "とう", "こう", "さん"],
};

test("includes the correct reading once, among 8 distinct options", () => {
  const options = pickReadingOptions(base);
  expect(options).toHaveLength(8);
  expect(new Set(options).size).toBe(8);
  expect(options.filter((o) => o === "がく")).toHaveLength(1);
});

test("always offers the kanji's other readings first", () => {
  for (let i = 0; i < 20; i++) {
    expect(pickReadingOptions(base)).toContain("まな");
  }
});

test("prefers session readings of similar length over random ones", () => {
  const options = pickReadingOptions({ ...base, count: 4 });
  // がく + まな, then two 2-kana session readings; no random fillers needed
  expect(options).toContain("まな");
  for (const option of options) {
    expect(["がく", "まな", "せい", "ほん", "にち"]).toContain(option);
  }
});

test("fills from random readings when the session is small", () => {
  const options = pickReadingOptions({
    ...base,
    ownReadings: [],
    sessionReadings: [],
  });
  expect(options).toHaveLength(7); // がく + 6 random readings
  expect(options).toContain("がく");
});

test("the answer can't be spotted by length alone", () => {
  const options = pickReadingOptions(base);
  const sameLength = options.filter((o) => [...o].length === 2);
  expect(sameLength.length).toBeGreaterThanOrEqual(4);
});

test("typed answers accept romaji, hiragana and katakana", () => {
  for (const typed of ["gaku", "がく", "ガク", " ga ku "]) {
    expect(isCorrectReading(typed, "がく")).toBe(true);
  }
  expect(isCorrectReading("mana", "がく")).toBe(false);
  expect(isCorrectReading("", "がく")).toBe(false);
});

test("typed answers handle ん, small kana and katakana words", () => {
  expect(isCorrectReading("nihon", "にほん")).toBe(true);
  expect(isCorrectReading("gakkou", "がっこう")).toBe(true);
  expect(isCorrectReading("kyou", "きょう")).toBe(true);
  expect(isCorrectReading("pan", "パン")).toBe(true);
  expect(normalizeTypedReading("Gaku")).toBe("がく");
});

