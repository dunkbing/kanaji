import { Platform } from "react-native";

import i18n from "@/i18n";
import { cardDueAt } from "@/db/repositories/srsRepository";
import type { FsrsCardRow } from "@/db/schema";
import { userStore } from "@/db/user-store";
import { countStreak } from "@/lib/time";
import { setTodaySnapshot } from "@/modules/widget-data-sync";

const HOUR = 3600000;
// Practice types with FSRS cards: 0 writing, 1 reading, 2 vocab flashcard
const PRACTICE_TYPES = [0, 1, 2];
// ponytail: the widget only learns about reviews that fall due within this
// window after the app was last backgrounded; later ones show up the next
// time the app runs. Two days covers a skipped day without a big payload.
const UPCOMING_WINDOW = 48 * HOUR;
const UPCOMING_CAP = 500;

/** Read by the "Today" widget (targets/widget/today-widget.swift). */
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
    "title" | "due" | "reviewedToday" | "dayStreak" | "dueCount" | "streakCount",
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
 * Write the due / today / streak snapshot to the App Group and reload the
 * "Today" widget. Called on launch and whenever the app goes to the
 * background, which is the only time the widget can be looked at.
 */
export const syncTodayWidget = async (): Promise<void> => {
  if (Platform.OS !== "ios") return;
  try {
    const now = new Date();
    const [cardLists, reviewDayCounts] = await Promise.all([
      Promise.all(PRACTICE_TYPES.map((p) => userStore.getCards(p, null))),
      userStore.reviewDayCounts(0, Number.MAX_SAFE_INTEGER),
    ]);
    const snapshot = buildTodaySnapshot(cardLists.flat(), reviewDayCounts, now, {
      title: i18n.t("widget.title"),
      due: i18n.t("widget.due"),
      reviewedToday: i18n.t("widget.reviewedToday"),
      dayStreak: i18n.t("widget.dayStreak"),
      dueCount: i18n.t("widget.dueCount"),
      streakCount: i18n.t("widget.streakCount"),
    });
    setTodaySnapshot(JSON.stringify(snapshot));
  } catch (error) {
    console.error("[widget] Failed to sync today snapshot:", error);
  }
};
