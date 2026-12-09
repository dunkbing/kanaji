import { expect, mock, test } from "bun:test";

import type { FsrsCardRow } from "@/db/schema";
import "@/db/test-database";

// Bun keeps the first mock of a module for the whole run, so stub what the real
// user store needs (same stand-ins as db/user-store.test.ts) instead of mocking
// the store itself, which would break other tests that use it.
mock.module("react-native", () => ({ Platform: { OS: "ios" } }));
mock.module("@/i18n", () => ({ default: { t: (k: string) => k } }));
mock.module("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => undefined },
}));
mock.module("@/lib/demo", () => ({ DEMO_MODE: false }));
mock.module("@/modules/user-store", () => ({ default: null }));
mock.module("@/store/appStore", () => ({ useAppStore: {} }));
mock.module("@/modules/widget-data-sync", () => ({
  setTodaySnapshot: () => {},
  setKanjiOfTheDay: () => {},
}));

const { buildTodaySnapshot, buildKanjiOfTheDay, pickDailyKanji } =
  await import("./widget-snapshot");

const DAY = 86400000;
const now = new Date(2026, 9, 7, 10, 0); // local time
const labels = {
  title: "",
  due: "",
  reviewedToday: "",
  dayStreak: "",
  dueCount: "",
  streakCount: "",
};

const card = (
  status: number,
  lastReview: number | null,
  interval: number,
): FsrsCardRow => ({
  key: "学",
  practice_type: 0,
  status,
  stability: 1,
  difficulty: 5,
  lapses: 0,
  repeats: 1,
  last_review: lastReview,
  interval,
});

test("splits cards into due now and due later, ignoring new cards", () => {
  const t = now.getTime();
  const snapshot = buildTodaySnapshot(
    [
      card(0, null, 0), // new: never due
      card(1, t - 1000, 0), // learning: due now
      card(2, t - 3 * DAY, 2), // overdue review
      card(2, t - DAY + 3600000, 1), // due in an hour
      card(2, t, 10), // due far beyond the window
    ],
    {},
    now,
    labels,
  );
  expect(snapshot.dueNow).toBe(2);
  expect(snapshot.upcoming).toEqual([t + 3600000]);
});

test("today's reviews, streak and last review day", () => {
  const snapshot = buildTodaySnapshot(
    [],
    { "2026-10-07": 4, "2026-10-06": 2, "2026-10-05": 1, "2026-10-01": 9 },
    now,
    labels,
  );
  expect(snapshot.todayReviews).toBe(4);
  expect(snapshot.streak).toBe(3);
  expect(snapshot.lastReviewDay).toBe("2026-10-07");
});

test("kanji of the day is fixed per local day and covers the coming days", async () => {
  const pool = ["一", "二", "三", "四", "五", "六", "七"];
  const fromToday = pickDailyKanji(pool, new Date(2026, 11, 31, 23, 0), 3);
  expect(fromToday.map((d) => d.day)).toEqual([
    "2026-12-31",
    "2027-01-01",
    "2027-01-02",
  ]);
  const fromTomorrow = pickDailyKanji(pool, new Date(2027, 0, 1, 8, 0), 2);
  expect(fromTomorrow).toEqual(fromToday.slice(1));

  const data = await buildKanjiOfTheDay(now, "Kanji of the day");
  expect(data.days).toHaveLength(14);
  for (const d of data.days) {
    expect(d.level).toMatch(/^N[1-5]$/);
    expect(d.meaning.length).toBeGreaterThan(0);
  }
});
