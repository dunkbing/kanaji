import { expect, test } from "bun:test";

import { countStreak } from "./time";

const today = new Date(2026, 8, 29, 10, 0); // local time

test("streak counts consecutive local days ending today", () => {
  expect(
    countStreak(
      ["2026-09-29", "2026-09-28", "2026-09-27", "2026-09-25"],
      today,
    ),
  ).toBe(3);
});

test("streak survives when today has no reviews yet", () => {
  expect(countStreak(["2026-09-28", "2026-09-27"], today)).toBe(2);
});

test("streak is 0 after a missed day, and for no history", () => {
  expect(countStreak(["2026-09-27"], today)).toBe(0);
  expect(countStreak([], today)).toBe(0);
});
