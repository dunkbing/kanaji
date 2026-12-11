import { describe, expect, test } from "bun:test";

import {
  autoRating,
  currentPathStep,
  newCharacters,
  pathStartFor,
} from "./learning-path";

describe("learning path", () => {
  test("onboarding answers map to a start step", () => {
    expect(pathStartFor("new")).toBe(0);
    expect(pathStartFor("kana")).toBe(2);
    expect(pathStartFor("n4")).toBe(3);
    expect(pathStartFor("n3")).toBeNull();
    expect(pathStartFor("skip")).toBeNull();
  });

  test("new characters keep the learning order", () => {
    const status = new Map([
      ["あ", "mastered" as const],
      ["う", "learning" as const],
    ]);
    expect(newCharacters(["あ", "い", "う", "え"], status)).toEqual([
      "い",
      "え",
    ]);
  });

  test("moves past finished decks but not past the last one", () => {
    expect(currentPathStep(0, (s) => s >= 1)).toBe(1);
    expect(currentPathStep(0, () => true)).toBe(0);
    expect(currentPathStep(1, () => false)).toBe(3);
  });

  test("auto rating always lets a session finish", () => {
    expect(autoRating(0, 0)).toBe("good");
    expect(autoRating(2, 0)).toBe("hard");
    expect(autoRating(5, 0)).toBe("again");
    expect(autoRating(2, 1)).toBe("good");
    expect(autoRating(5, 1)).toBe("again");
    expect(autoRating(9, 2)).toBe("good");
    expect(autoRating(1, 0, true)).toBe("again");
    expect(autoRating(1, 1, true)).toBe("again");
    expect(autoRating(1, 2, true)).toBe("good");
  });
});
