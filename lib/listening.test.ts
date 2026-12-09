import { expect, test } from "bun:test";

import { pickListeningOptions } from "./listening";

const w = (id: number, expression: string | null, kanaExpression: string) => ({
  id,
  expression,
  kanaExpression,
});

const target = w(1, "橋", "はし");
const pool = [
  target,
  w(2, "箸", "はし"), // same sound
  w(3, null, "ハシ"), // same sound in katakana
  w(4, "橋", "きょう"), // same look
  w(5, "山", "やま"),
  w(6, "川", "かわ"),
  w(7, "学校", "がっこう"),
  w(8, "空", "そら"),
  w(9, "海", "うみ"),
];

test("target plus three words that neither sound nor look like it", () => {
  for (let i = 0; i < 20; i++) {
    const options = pickListeningOptions(target, pool);
    expect(options).toHaveLength(4);
    expect(options.filter((o) => o.id === 1)).toHaveLength(1);
    for (const id of [2, 3, 4])
      expect(options.some((o) => o.id === id)).toBe(false);
    expect(new Set(options.map((o) => o.id)).size).toBe(4);
  }
});

test("prefers readings of the same length", () => {
  const options = pickListeningOptions(target, pool);
  expect(options.some((o) => o.id === 7)).toBe(false); // がっこう is longest
});

test("small pool gives fewer options instead of duplicates", () => {
  expect(
    pickListeningOptions(target, [
      target,
      w(2, "箸", "はし"),
      w(5, "山", "やま"),
    ]),
  ).toHaveLength(2);
});
