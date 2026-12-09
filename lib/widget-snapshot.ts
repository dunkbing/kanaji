import { Platform } from "react-native";

import i18n from "@/i18n";
import {
  getKanji,
  getKanjiCharactersByJlptLevel,
} from "@/db/repositories/kanjiRepository";
import { cardDueAt } from "@/db/repositories/srsRepository";
import type { FsrsCardRow } from "@/db/schema";
import { userStore } from "@/db/user-store";
import { countStreak, localDay } from "@/lib/time";
import { setTodaySnapshot } from "@/modules/widget-data-sync";

const HOUR = 3600000;
// Practice types with FSRS cards: 0 writing, 1 reading, 2 vocab flashcard
const PRACTICE_TYPES = [0, 1, 2];
// ponytail: the widget only learns about reviews that fall due within this
// window after the app was last backgrounded; later ones show up the next
// time the app runs. Two days covers a skipped day without a big payload.
const UPCOMING_WINDOW = 48 * HOUR;
const UPCOMING_CAP = 500;

/** Read by the "Today" widget: targets/widget/today-widget.swift and TodayWidgetProvider.kt. */
export interface TodaySnapshot {
  updatedAt: number;
  /** Cards due at `updatedAt` (learning/relearning + overdue reviews) */
  dueNow: number;
  /** Sorted due times (ms) of reviews falling due within UPCOMING_WINDOW */
  upcoming: number[];
  /** Reviews done on the local day of `updatedAt` */
  todayReviews: number;
  /** Streak as of `updatedAt` (ends today or yesterday) */
  streak: number;
  /** Local "YYYY-MM-DD" of the latest review, so the widget can drop a broken streak */
  lastReviewDay: string | null;
  /** Labels in the app's language; `{due}` / `{streak}` are filled in by the widget */
  labels: Record<
    | "title"
    | "due"
    | "reviewedToday"
    | "dayStreak"
    | "dueCount"
    | "streakCount",
    string
  >;
}

export const buildTodaySnapshot = (
  cards: FsrsCardRow[],
  reviewDayCounts: Record<string, number>,
  now: Date,
  labels: TodaySnapshot["labels"],
): TodaySnapshot => {
  const t = now.getTime();
  let dueNow = 0;
  const upcoming: number[] = [];
  for (const card of cards) {
    const due = cardDueAt(card);
    if (due === null) continue;
    if (due <= t) dueNow++;
    else if (due <= t + UPCOMING_WINDOW) upcoming.push(due);
  }
  upcoming.sort((a, b) => a - b);

  const days = Object.keys(reviewDayCounts).sort().reverse();
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  return {
    updatedAt: t,
    dueNow,
    upcoming: upcoming.slice(0, UPCOMING_CAP),
    todayReviews: reviewDayCounts[todayKey] ?? 0,
    streak: countStreak(days, now),
    lastReviewDay: days[0] ?? null,
    labels,
  };
};

/**
 * Write the due / today / streak snapshot for the "Today" widget (iOS and
 * Android) and redraw it. Called on launch and whenever the app goes to the
 * background, which is the only time the widget can be looked at.
 */
export const syncTodayWidget = async (): Promise<void> => {
  if (Platform.OS === "web") return;
  try {
    const now = new Date();
    const [cardLists, reviewDayCounts] = await Promise.all([
      Promise.all(PRACTICE_TYPES.map((p) => userStore.getCards(p, null))),
      userStore.reviewDayCounts(0, Number.MAX_SAFE_INTEGER),
    ]);
    const snapshot = buildTodaySnapshot(
      cardLists.flat(),
      reviewDayCounts,
      now,
      {
        title: i18n.t("widget.title"),
        due: i18n.t("widget.due"),
        reviewedToday: i18n.t("widget.reviewedToday"),
        dayStreak: i18n.t("widget.dayStreak"),
        dueCount: i18n.t("widget.dueCount"),
        streakCount: i18n.t("widget.streakCount"),
      },
    );
    setTodaySnapshot(JSON.stringify(snapshot));
  } catch (error) {
    console.error("[widget] Failed to sync today snapshot:", error);
  }
};

// Android "Kanji of the day" widget: the app writes the coming days ahead,
// so the widget changes at midnight without the app running.
const KANJI_DAYS = 14;

/** Read by the Android widget (modules/widget-data-sync/android, KanjiWidgetProvider). */
export interface KanjiOfTheDay {
  label: string;
  days: {
    day: string;
    kanji: string;
    reading: string;
    meaning: string;
    level: string;
  }[];
}

/** The same kanji for a given local day, whatever day the app wrote it on. */
export const pickDailyKanji = (
  pool: string[],
  start: Date,
  count: number,
): { day: string; kanji: string }[] =>
  Array.from({ length: count }, (_, i) => {
    const date = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + i,
    );
    const day = localDay(date);
    // FNV-1a, so neighbouring days land far apart in the pool
    let hash = 2166136261;
    for (const c of day) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
    return { day, kanji: pool[(hash >>> 0) % pool.length] };
  });

type DailyKanji = KanjiOfTheDay["days"][number];

const kanjiPool = async (): Promise<string[]> => {
  const levels = await Promise.all(
    [5, 4, 3, 2, 1].map(getKanjiCharactersByJlptLevel),
  );
  return [...new Set(levels.flat())].sort();
};

const describeDay = async ({
  day,
  kanji,
}: {
  day: string;
  kanji: string;
}): Promise<DailyKanji> => {
  const k = await getKanji(kanji);
  const meanings = k?.meaningsLocal?.length
    ? k.meaningsLocal
    : (k?.meanings ?? []);
  return {
    day,
    kanji,
    reading: k?.kunReadings[0] ?? k?.onReadings[0] ?? "",
    meaning: meanings.slice(0, 2).join(", "),
    level: k?.jlptLevel ? `N${k.jlptLevel}` : "",
  };
};

export const buildKanjiOfTheDay = async (
  now: Date,
  label: string,
): Promise<KanjiOfTheDay> => {
  const pool = await kanjiPool();
  const days = await Promise.all(
    pickDailyKanji(pool, now, KANJI_DAYS).map(describeDay),
  );
  return { label, days };
};

/** Today's kanji of the day, as on the Android widget and the notification. */
export const getKanjiOfTheDay = async (now: Date): Promise<DailyKanji> =>
  describeDay(pickDailyKanji(await kanjiPool(), now, 1)[0]);
