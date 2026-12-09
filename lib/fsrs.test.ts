import { expect, test } from "bun:test";

import { createNewCard, formatInterval, fsrs, fuzzInterval } from "./fsrs";
import type { FsrsCard } from "@/types";

const DAY = 86400000;
const noFuzz = () => 0.5;

test("new card: good/easy graduate, again/hard stay learning", () => {
  const card = createNewCard("日", 0);
  expect(fsrs.schedule(card, "again").status).toBe("learning");
  expect(fsrs.schedule(card, "hard").status).toBe("learning");
  expect(fsrs.schedule(card, "good").status).toBe("review");
  const easy = fsrs.schedule(card, "easy", Date.now(), noFuzz);
  const good = fsrs.schedule(card, "good", Date.now(), noFuzz);
  expect(easy.interval).toBeGreaterThan(good.interval);
});

test("review card: hard <= good < easy, lapse counted only from review", () => {
  const now = Date.now();
  const card: FsrsCard = {
    ...createNewCard("月", 0),
    status: "review",
    stability: 10,
    difficulty: 5,
    lastReview: now - 10 * DAY,
    interval: 10,
  };
  const o = fsrs.getIntervalOptions(card, now);
  expect(o.hard).toBeLessThanOrEqual(o.good);
  expect(o.good).toBeLessThan(o.easy);

  const lapsed = fsrs.schedule(card, "again", now);
  expect(lapsed.status).toBe("relearning");
  expect(lapsed.lapses).toBe(1);
  // Forgetting never increases stability
  expect(lapsed.stability).toBeLessThanOrEqual(card.stability);

  const learning = { ...card, status: "learning" as const };
  expect(fsrs.schedule(learning, "again", now).lapses).toBe(0);
});

test("difficulty stays within 1..10 after repeated ratings", () => {
  let card = fsrs.schedule(createNewCard("火", 0), "good");
  for (let i = 0; i < 30; i++) card = fsrs.schedule(card, "again");
  expect(card.difficulty).toBeLessThanOrEqual(10);
  for (let i = 0; i < 30; i++) card = fsrs.schedule(card, "easy");
  expect(card.difficulty).toBeGreaterThanOrEqual(1);
});

test("fuzz keeps intervals near the original and leaves short ones alone", () => {
  expect(fuzzInterval(1)).toBe(1);
  for (const ivl of [3, 10, 100]) {
    expect(fuzzInterval(ivl, () => 0)).toBeGreaterThanOrEqual(2);
    expect(fuzzInterval(ivl, () => 0)).toBeLessThanOrEqual(ivl);
    expect(fuzzInterval(ivl, () => 0.999)).toBeGreaterThanOrEqual(ivl);
    expect(fuzzInterval(ivl, () => 0.999)).toBeLessThanOrEqual(
      Math.round(ivl * 1.15 + 1),
    );
  }
});

test("formatInterval gives compact labels and rounds across unit boundaries", () => {
  expect(
    [
      0,
      1 / 1440,
      10 / 1440,
      59.6 / 1440,
      6 / 24,
      23.7 / 24,
      4,
      60,
      345,
      548,
    ].map(formatInterval),
  ).toEqual(["<1m", "1m", "10m", "1h", "6h", "1d", "4d", "2mo", "1y", "1.5y"]);
});
