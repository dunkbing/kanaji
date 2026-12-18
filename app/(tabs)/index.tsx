import { useEffect, useRef, useState } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  RefreshControl,
  Pressable,
  Linking,
  type ScrollViewInstance,
} from "react-native";
import { useRouter } from "expo-router";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/components/themed-text";
import {
  useEffectiveColorScheme,
  useThemeColor,
} from "@/hooks/use-theme-color";
import { useResponsive } from "@/hooks/use-responsive";
import { Colors } from "@/constants/theme";
import { Card, Button, ProgressBar } from "@/components/ui";
import { UpcomingReviews } from "@/components/upcoming-reviews";
import { AdBanner } from "@/components/ad-banner";
import { useAppStore, usePurchaseStore } from "@/store";
import {
  getAllLetterDecks,
  getAllVocabDecks,
  getTodayReviewCount,
  getReviewStreak,
  getAccuracy,
  getTotalReviewCount,
  getLearningProgressStats,
  getUpcomingReviews,
  getWeekReviewCount,
  getMonthReviewCount,
  getMonthlyCalendarData,
  getYearlyActivityData,
  getDaysPracticedThisYear,
  getLetterDeckEntries,
  getVocabDeckEntries,
  getCharactersSrsStatus,
  getVocabSrsStatus,
  getLeechCharacters,
  getDeckSrsStats,
  type DeckSrsStats,
  type LearningProgressStats,
  type LeechCharacter,
  BASIC_HIRAGANA,
  BASIC_KATAKANA,
} from "@/db";
import { ensureDeck } from "@/db/seed-default-decks";
import { track } from "@/lib/analytics";
import {
  PATH_DECKS,
  currentPathStep,
  newCharacters,
} from "@/lib/learning-path";
import { canExplainKanji } from "@/lib/kanji-explainer";
import type { LetterDeck, VocabDeck } from "@/types";
import { HomeHero } from "@/components/home-hero";
import { useOnFocus } from "@/hooks/use-on-focus";
import { getKanjiOfTheDay } from "@/lib/widget-snapshot";
import AsyncStorage from "@react-native-async-storage/async-storage";

const QUICK_CRAM_CHARACTER_LIMIT = 30;
const QUICK_CRAM_VOCAB_LIMIT = 20;
const QUICK_CRAM_CHARACTER_PRACTICE_TYPE = 1;
const QUICK_CRAM_VOCAB_PRACTICE_TYPE = 1;
const TODAY_PLAN_PRACTICE_TYPE = 0;
const DECK_ROWS_KEY = "home_deck_rows";
// New characters per Continue session on the beginner path
const PATH_SESSION = 5;

// Kana are learned in gojūon order (the decks are stored in code point order)
const kanaOrder = (name: string) =>
  name === "Hiragana"
    ? BASIC_HIRAGANA
    : name === "Katakana"
      ? BASIC_KATAKANA
      : undefined;

type PathInfo = { name: string; learned: number; total: number };

// "#RRGGBB" plus an opacity
const alpha = (hex: string, opacity: number) =>
  hex +
  Math.round(opacity * 255)
    .toString(16)
    .padStart(2, "0");

const pickRandomItems = <T,>(items: T[], limit: number): T[] => {
  const shuffled = [...items].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, limit);
};

export default function HomeScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { isTablet, contentPadding } = useResponsive();
  const colorScheme = useEffectiveColorScheme();
  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");
  const cardBgColor = useThemeColor({}, "cardBackground");
  const borderColor = useThemeColor({}, "divider");
  const mutedColor = useThemeColor({}, "muted");
  const accentSoft = useThemeColor({}, "accentSoft");
  const srsDue = useThemeColor({}, "srsDue");
  const srsMastered = useThemeColor({}, "srsMastered");
  const srsNew = useThemeColor({}, "srsNew");
  const accentText = useThemeColor({}, "accentText");
  const successColor = Colors[colorScheme].success;
  const pendingColor = useThemeColor({}, "srsLearning");

  const { isPremium, setShowPaywall } = usePurchaseStore();
  const reviewsPerDay = useAppStore((state) => state.reviewsPerDay);
  const dailyGoal = useAppStore((state) => state.dailyGoal);

  const [pathInfo, setPathInfo] = useState<PathInfo | null>(null);
  const startingPath = useRef(false);
  const [deckRows, setDeckRows] = useState<
    { deck: LetterDeck; first: string; stats: DeckSrsStats }[]
  >([]);
  const [kanjiOfTheDay, setKanjiOfTheDay] =
    useState<Awaited<ReturnType<typeof getKanjiOfTheDay>>>();
  const [stats, setStats] = useState({
    totalReviews: 0,
    todayReviews: 0,
    currentStreak: 0,
    accuracy: 0,
    weekReviews: 0,
    monthReviews: 0,
  });
  const [upcoming, setUpcoming] = useState<number[]>([]);
  const [learningProgress, setLearningProgress] =
    useState<LearningProgressStats>({
      mastered: 0,
      learning: 0,
      newCount: 0,
      total: 0,
    });
  const [monthlyCalendar, setMonthlyCalendar] = useState<Set<number>>(
    new Set(),
  );
  const [yearlyActivity, setYearlyActivity] = useState<Map<string, number>>(
    new Map(),
  );
  const [daysPracticedYear, setDaysPracticedYear] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [quickCram, setQuickCram] = useState({
    characters: [] as string[],
    vocabIds: [] as number[],
    characterCount: 0,
    vocabCount: 0,
  });
  const [todayPlan, setTodayPlan] = useState({
    characters: [] as string[],
    dueCount: 0,
    masteredCount: 0,
    target: 0,
  });

  const [leeches, setLeeches] = useState<LeechCharacter[]>([]);
  // Until the first load, sections keep their final size with blank placeholders
  const [loaded, setLoaded] = useState(false);
  const [placeholderDecks, setPlaceholderDecks] = useState(1);
  useEffect(() => {
    AsyncStorage.getItem(DECK_ROWS_KEY).then((n) => {
      if (n) setPlaceholderDecks(Number(n));
    });
  }, []);

  const yearActivityScrollRef = useRef<ScrollViewInstance>(null);

  const buildQuickCram = async (
    letterDecks: LetterDeck[],
    vocabDecks: VocabDeck[],
  ) => {
    const letterEntries = await Promise.all(
      letterDecks.map((deck) => getLetterDeckEntries(deck.id)),
    );
    const characters = Array.from(
      new Set(
        letterEntries.flatMap((entries) => entries.map((e) => e.character)),
      ),
    );

    let masteredCharacters: string[] = [];
    if (characters.length > 0) {
      const statusMap = await getCharactersSrsStatus(
        characters,
        QUICK_CRAM_CHARACTER_PRACTICE_TYPE,
      );
      masteredCharacters = characters.filter(
        (char) => statusMap.get(char) === "mastered",
      );
    }

    const vocabEntries = await Promise.all(
      vocabDecks.map((deck) => getVocabDeckEntries(deck.id)),
    );
    const vocabIds = Array.from(
      new Set(
        vocabEntries.flatMap((entries) => entries.map((e) => e.expressionId)),
      ),
    );

    let masteredVocabIds: number[] = [];
    if (vocabIds.length > 0) {
      const statusMap = await getVocabSrsStatus(
        vocabIds,
        QUICK_CRAM_VOCAB_PRACTICE_TYPE,
      );
      masteredVocabIds = vocabIds.filter(
        (id) => statusMap.get(id) === "mastered",
      );
    }

    return {
      characters: pickRandomItems(
        masteredCharacters,
        QUICK_CRAM_CHARACTER_LIMIT,
      ),
      vocabIds: pickRandomItems(masteredVocabIds, QUICK_CRAM_VOCAB_LIMIT),
      characterCount: masteredCharacters.length,
      vocabCount: masteredVocabIds.length,
    };
  };

  const buildTodayPlan = async (
    letterDecks: LetterDeck[],
    targetPerDay: number,
  ) => {
    const letterEntries = await Promise.all(
      letterDecks.map((deck) => getLetterDeckEntries(deck.id)),
    );
    const characters = Array.from(
      new Set(
        letterEntries.flatMap((entries) => entries.map((e) => e.character)),
      ),
    );

    if (characters.length === 0) {
      return {
        characters: [],
        dueCount: 0,
        masteredCount: 0,
        target: targetPerDay,
      };
    }

    const statusMap = await getCharactersSrsStatus(
      characters,
      TODAY_PLAN_PRACTICE_TYPE,
    );

    const dueCharacters = characters.filter((char) => {
      const status = statusMap.get(char);
      return status === "due" || status === "learning";
    });
    const masteredCharacters = characters.filter(
      (char) => statusMap.get(char) === "mastered",
    );

    const target = Math.max(10, targetPerDay);
    const masteredLimit = Math.max(5, Math.floor(target * 0.2));
    const plannedDue = dueCharacters.slice(0, target);
    const remaining = Math.max(0, target - plannedDue.length);
    const plannedMastered = pickRandomItems(
      masteredCharacters,
      Math.min(remaining, masteredLimit),
    );

    return {
      characters: [...plannedDue, ...plannedMastered],
      dueCount: plannedDue.length,
      masteredCount: plannedMastered.length,
      target,
    };
  };

  // Beginner path: the first deck from the saved step that still has new
  // characters. A deck that doesn't exist yet is created on Continue, so a
  // deleted one doesn't come back on its own.
  const loadPath = async (deckList: LetterDeck[]): Promise<PathInfo | null> => {
    const { pathStep, setPathStep } = useAppStore.getState();
    if (pathStep === null) return null;
    const steps = await Promise.all(
      PATH_DECKS.map(async (name, i) => {
        if (i < pathStep) return null;
        const deck = deckList.find((d) => d.name === name);
        const order =
          kanaOrder(name) ??
          (deck
            ? (await getLetterDeckEntries(deck.id)).map((e) => e.character)
            : null);
        if (!order) return { name, learned: 0, total: 0, remaining: 1 };
        const status = await getCharactersSrsStatus(
          order,
          TODAY_PLAN_PRACTICE_TYPE,
        );
        const remaining = newCharacters(order, status).length;
        return {
          name,
          learned: order.length - remaining,
          total: order.length,
          remaining,
        };
      }),
    );
    const step = currentPathStep(pathStep, (s) => steps[s]?.remaining !== 0);
    if (step !== pathStep) {
      setPathStep(step);
      track("path_step", { deck: PATH_DECKS[step] });
    }
    const info = steps[step];
    return info && info.remaining > 0
      ? { name: info.name, learned: info.learned, total: info.total }
      : null;
  };

  const handleContinuePath = async () => {
    if (!pathInfo || startingPath.current) return;
    startingPath.current = true;
    try {
      const deck = await ensureDeck(pathInfo.name);
      const order = kanaOrder(pathInfo.name) ?? deck.characters;
      const status = await getCharactersSrsStatus(
        order,
        TODAY_PLAN_PRACTICE_TYPE,
      );
      const next = newCharacters(order, status).slice(0, PATH_SESSION);
      if (next.length > 0) {
        track("path_continue", {
          deck: pathInfo.name,
          learned: pathInfo.learned,
        });
        router.push(
          `/practice/character/writing?deckId=${deck.id}&characters=${encodeURIComponent(
            next.join(","),
          )}`,
        );
      }
    } catch (error) {
      console.error("[path]", error);
    } finally {
      startingPath.current = false;
    }
  };

  const loadData = async () => {
    const work = async () => {
      const [
        deckList,
        vocabDeckList,
        total,
        today,
        streak,
        acc,
        weekCount,
        monthCount,
        progress,
        monthCalendar,
        yearActivity,
        yearDays,
        upcomingCounts,
      ] = await Promise.all([
        getAllLetterDecks(),
        getAllVocabDecks(),
        getTotalReviewCount(),
        getTodayReviewCount(),
        getReviewStreak(),
        getAccuracy(),
        getWeekReviewCount(),
        getMonthReviewCount(),
        getLearningProgressStats(),
        getMonthlyCalendarData(),
        getYearlyActivityData(),
        getDaysPracticedThisYear(),
        getUpcomingReviews(),
      ]);

      const path = await loadPath(deckList);
      // The deck being learned on the path comes first
      const ordered = path
        ? [
            ...deckList.filter((d) => d.name === path.name),
            ...deckList.filter((d) => d.name !== path.name),
          ]
        : deckList;
      const rows = await Promise.all(
        ordered.slice(0, 5).map(async (deck) => {
          const [entries, deckStats] = await Promise.all([
            getLetterDeckEntries(deck.id),
            getDeckSrsStats(deck.id, TODAY_PLAN_PRACTICE_TYPE),
          ]);
          return {
            deck,
            first: entries[0]?.character ?? "",
            stats: deckStats,
          };
        }),
      );
      const kotd = await getKanjiOfTheDay(new Date()).catch(() => undefined);
      const leechList = await getLeechCharacters();
      const cramData = await buildQuickCram(deckList, vocabDeckList);
      const planData = await buildTodayPlan(deckList, reviewsPerDay);

      // Set everything in one render so sections don't grow one by one
      setDeckRows(rows);
      setKanjiOfTheDay(kotd);
      setStats({
        totalReviews: total,
        todayReviews: today,
        currentStreak: streak,
        accuracy: acc,
        weekReviews: weekCount,
        monthReviews: monthCount,
      });
      setLearningProgress(progress);
      setUpcoming(upcomingCounts);
      setMonthlyCalendar(monthCalendar);
      setYearlyActivity(yearActivity);
      setDaysPracticedYear(yearDays);
      setLeeches(leechList);
      setQuickCram(cramData);
      setTodayPlan(planData);
      setPathInfo(path);
      AsyncStorage.setItem(DECK_ROWS_KEY, String(rows.length));
    };
    await work().catch((error) => {
      console.error("Failed to load home data:", error);
    });
    setLoaded(true);
  };

  // Reload on focus (back from onboarding, practice or Settings) and on iCloud changes
  useOnFocus(() => {
    loadData();
  });

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  // Generate monthly calendar data
  const calendarData = (() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const today = now.getDate();

    // First day of month (0 = Sunday, 1 = Monday, etc.)
    const firstDay = new Date(year, month, 1).getDay();
    // Adjust to Monday start (0 = Monday, 6 = Sunday)
    const startOffset = firstDay === 0 ? 6 : firstDay - 1;

    // Days in month
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    // Month name
    const monthName = now.toLocaleString("default", { month: "short" });

    // Week day labels (Japanese kanji)
    const weekDays = ["月", "火", "水", "木", "金", "土", "日"];

    return {
      year,
      month,
      today,
      startOffset,
      daysInMonth,
      monthName,
      weekDays,
    };
  })();

  // Generate yearly activity grid (GitHub-style)
  const yearlyGridData = (() => {
    const weeks: { date: string; count: number; month: number }[][] = [];
    const monthLabels: { weekIndex: number; label: string }[] = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Start from 52 weeks ago, aligned to Sunday
    const startDate = new Date(today);
    startDate.setDate(today.getDate() - 364);
    // Align to start of week (Sunday)
    const dayOfWeek = startDate.getDay();
    startDate.setDate(startDate.getDate() - dayOfWeek);

    let currentDate = new Date(startDate);
    let lastMonth = -1;

    // Helper to format date as YYYY-MM-DD in local time (matches database format)
    const formatLocalDate = (date: Date) => {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const day = String(date.getDate()).padStart(2, "0");
      return `${year}-${month}-${day}`;
    };

    const monthNames = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ];

    for (let week = 0; week < 53; week++) {
      const weekData: { date: string; count: number; month: number }[] = [];
      for (let day = 0; day < 7; day++) {
        const dateStr = formatLocalDate(currentDate);
        const count = yearlyActivity.get(dateStr) || 0;
        const month = currentDate.getMonth();

        // Track month changes (check first day of each week)
        if (day === 0 && month !== lastMonth) {
          monthLabels.push({ weekIndex: week, label: monthNames[month] });
          lastMonth = month;
        }

        weekData.push({ date: dateStr, count, month });
        currentDate.setDate(currentDate.getDate() + 1);
      }
      weeks.push(weekData);
    }

    return { weeks, monthLabels };
  })();

  const weekDayLabels = ["", "Mon", "", "Wed", "", "Fri", ""];

  // Calculate progress percentages
  const progressTotal = learningProgress.total || 1;
  const masteredProgress = learningProgress.mastered / progressTotal;
  const learningProgressValue = learningProgress.learning / progressTotal;
  const newProgress = learningProgress.newCount / progressTotal;

  const handleQuickCramCharacters = () => {
    if (quickCram.characters.length === 0) return;
    router.push(
      `/practice/character/reading?characters=${encodeURIComponent(
        quickCram.characters.join(","),
      )}`,
    );
  };

  const handleQuickCramVocab = () => {
    if (quickCram.vocabIds.length === 0) return;
    router.push(
      `/practice/vocab/reading?vocabIds=${encodeURIComponent(
        quickCram.vocabIds.join(","),
      )}`,
    );
  };

  const handleStartLeeches = () => {
    router.push(
      `/practice/character/writing?characters=${encodeURIComponent(
        leeches.map((l) => l.character).join(","),
      )}`,
    );
  };

  // Nothing due: point to the first deck that still has new characters
  const newDeck = deckRows.find((row) => row.stats.newCount > 0);

  const handleStartTodayPlan = () => {
    if (todayPlan.characters.length === 0) return;
    router.push(
      `/practice/character/writing?characters=${encodeURIComponent(
        todayPlan.characters.join(","),
      )}`,
    );
  };

  return (
    <View style={[styles.container, { backgroundColor }]}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.content, { padding: contentPadding }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <HomeHero
          dueCount={todayPlan.dueCount}
          todayReviews={stats.todayReviews}
          dailyGoal={dailyGoal}
          streak={stats.currentStreak}
          accuracy={stats.accuracy}
          activity={yearlyActivity}
          startCount={todayPlan.characters.length}
          reviewCount={todayPlan.masteredCount}
          onStart={handleStartTodayPlan}
          continueTitle={
            pathInfo
              ? pathInfo.total > 0
                ? t("home.continuePath", {
                    deck: pathInfo.name,
                    learned: pathInfo.learned,
                    total: pathInfo.total,
                  })
                : t("home.startPath", { deck: pathInfo.name })
              : undefined
          }
          onContinue={pathInfo ? handleContinuePath : undefined}
          onLearnNew={
            newDeck
              ? () => router.push(`/deck/character/${newDeck.deck.id}`)
              : undefined
          }
          onSettings={() => router.push("/settings")}
          loading={!loaded}
        />

        {/* Get Premium Button */}
        {!isPremium && (
          <Pressable
            style={({ pressed }) => [
              styles.premiumButton,
              { backgroundColor: accentSoft },
              pressed && { opacity: 0.7 },
            ]}
            onPress={() => setShowPaywall(true)}
          >
            <IconSymbol name="star.fill" size={16} color={accentText} />
            <ThemedText
              style={[styles.premiumButtonText, { color: accentText }]}
            >
              {t("settings.getPremium")}
            </ThemedText>
          </Pressable>
        )}

        {/* Kanji of the day (same as the widget and the notification) */}
        {(!loaded || kanjiOfTheDay) && (
          <View style={styles.section}>
            <ThemedText type="subtitle" style={styles.sectionTitle}>
              {t("widget.kanjiOfTheDay")}
            </ThemedText>
            <Card
              style={styles.kotdCard}
              onPress={
                kanjiOfTheDay
                  ? () =>
                      router.push(
                        `/kanji/${encodeURIComponent(kanjiOfTheDay.kanji)}`,
                      )
                  : undefined
              }
            >
              <View style={[styles.kotdTile, { backgroundColor: accentSoft }]}>
                <ThemedText style={[styles.kotdKanji, { color: accentText }]}>
                  {kanjiOfTheDay?.kanji ?? " "}
                </ThemedText>
              </View>
              <View style={styles.flex}>
                <ThemedText style={styles.kotdMeaning} numberOfLines={1}>
                  {kanjiOfTheDay?.meaning ?? " "}
                </ThemedText>
                <ThemedText style={[styles.kotdReading, { color: mutedColor }]}>
                  {kanjiOfTheDay?.reading ?? " "}
                </ThemedText>
              </View>
              {kanjiOfTheDay?.level ? (
                <ThemedText
                  style={[
                    styles.levelBadge,
                    { borderColor, color: mutedColor },
                  ]}
                >
                  {kanjiOfTheDay.level}
                </ThemedText>
              ) : null}
            </Card>
          </View>
        )}

        {/* Hard to remember: characters forgotten repeatedly after learning */}
        {leeches.length > 0 && (
          <View style={styles.section}>
            <ThemedText type="subtitle" style={styles.sectionTitle}>
              {t("home.leechTitle")}
            </ThemedText>
            <Card style={styles.planCard}>
              <ThemedText
                style={[styles.planDescription, { color: mutedColor }]}
              >
                {canExplainKanji(i18n.language)
                  ? t("home.leechDescriptionStory")
                  : t("home.leechDescription")}
              </ThemedText>
              <View style={styles.leechRow}>
                {leeches.slice(0, 12).map((leech) => (
                  <Pressable
                    key={leech.character}
                    onPress={() =>
                      router.push(
                        `/kanji/${encodeURIComponent(leech.character)}`,
                      )
                    }
                    style={({ pressed }) => [
                      styles.leechChip,
                      { backgroundColor: cardBgColor },
                      pressed && { opacity: 0.7 },
                    ]}
                  >
                    <ThemedText style={styles.leechCharacter}>
                      {leech.character}
                    </ThemedText>
                    <ThemedText style={[styles.leechLapses, { color: srsDue }]}>
                      ×{leech.lapses}
                    </ThemedText>
                  </Pressable>
                ))}
              </View>
              <Button
                title={t("home.leechPractice")}
                onPress={handleStartLeeches}
                variant="secondary"
                size="medium"
              />
            </Card>
          </View>
        )}

        {/* Decks: progress at a glance (writing) */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <ThemedText type="subtitle">{t("decks.myDecks")}</ThemedText>
            <Pressable
              onPress={() => router.push("/deck/create")}
              style={({ pressed }) => [pressed && { opacity: 0.7 }]}
            >
              <ThemedText style={[styles.sectionLink, { color: tintColor }]}>
                + {t("decks.createDeck")}
              </ThemedText>
            </Pressable>
          </View>

          {!loaded ? (
            <Card style={styles.deckList}>
              {Array.from({ length: placeholderDecks }, (_, index) => (
                <View
                  key={index}
                  style={[
                    styles.deckRow,
                    index > 0 && {
                      borderTopWidth: 1,
                      borderTopColor: borderColor,
                    },
                  ]}
                >
                  <View
                    style={[styles.deckTile, { backgroundColor: cardBgColor }]}
                  >
                    <ThemedText style={styles.deckTileText}> </ThemedText>
                  </View>
                  <View style={styles.flex}>
                    <ThemedText style={styles.deckName}> </ThemedText>
                    <ThemedText style={styles.deckSub}> </ThemedText>
                    <View
                      style={[styles.deckBar, { backgroundColor: cardBgColor }]}
                    />
                  </View>
                </View>
              ))}
            </Card>
          ) : deckRows.length === 0 ? (
            <Card>
              <ThemedText style={styles.emptyText}>
                {t("decks.noCharacterDecks")}
              </ThemedText>
            </Card>
          ) : (
            <Card style={styles.deckList}>
              {deckRows.map(({ deck, first, stats: deckStats }, index) => (
                <Pressable
                  key={deck.id}
                  onPress={() => router.push(`/deck/character/${deck.id}`)}
                  style={({ pressed }) => [
                    styles.deckRow,
                    index > 0 && {
                      borderTopWidth: 1,
                      borderTopColor: borderColor,
                    },
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <View
                    style={[styles.deckTile, { backgroundColor: cardBgColor }]}
                  >
                    <ThemedText style={styles.deckTileText}>{first}</ThemedText>
                  </View>
                  <View style={styles.flex}>
                    <ThemedText style={styles.deckName} numberOfLines={1}>
                      {deck.name}
                    </ThemedText>
                    <ThemedText style={[styles.deckSub, { color: mutedColor }]}>
                      {deckStats.total} · {deckStats.mastered}{" "}
                      {t("stats.masteredKanji")}
                    </ThemedText>
                    <View
                      style={[styles.deckBar, { backgroundColor: cardBgColor }]}
                    >
                      <View
                        style={{
                          flex: deckStats.mastered,
                          backgroundColor: srsMastered,
                        }}
                      />
                      <View
                        style={{ flex: deckStats.due, backgroundColor: srsDue }}
                      />
                      <View style={{ flex: deckStats.newCount }} />
                    </View>
                  </View>
                  {deckStats.due > 0 && (
                    <ThemedText
                      style={[
                        styles.duePill,
                        { color: srsDue, backgroundColor: `${srsDue}22` },
                      ]}
                    >
                      {deckStats.due}
                    </ThemedText>
                  )}
                </Pressable>
              ))}
            </Card>
          )}
        </View>

        {/* Quick cram: short reading sessions from learned items */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("home.quickCramTitle")}
          </ThemedText>
          <View style={styles.quickRow}>
            <Card
              style={[
                styles.quickTile,
                quickCram.characters.length === 0 && styles.disabled,
              ]}
              onPress={
                quickCram.characters.length > 0
                  ? handleQuickCramCharacters
                  : undefined
              }
            >
              <View style={[styles.quickIcon, { backgroundColor: accentSoft }]}>
                <IconSymbol name="sparkles" size={18} color={accentText} />
              </View>
              <ThemedText style={styles.quickTitle}>
                {t("home.cramCharacters")}
              </ThemedText>
              <ThemedText style={[styles.quickSub, { color: mutedColor }]}>
                {quickCram.characterCount} {t("home.learnedCharacters")}
              </ThemedText>
            </Card>
            <Card
              style={[
                styles.quickTile,
                quickCram.vocabIds.length === 0 && styles.disabled,
              ]}
              onPress={
                quickCram.vocabIds.length > 0 ? handleQuickCramVocab : undefined
              }
            >
              <View style={[styles.quickIcon, { backgroundColor: accentSoft }]}>
                <IconSymbol
                  name="rectangle.fill.on.rectangle.fill"
                  size={18}
                  color={accentText}
                />
              </View>
              <ThemedText style={styles.quickTitle}>
                {t("home.cramWords")}
              </ThemedText>
              <ThemedText style={[styles.quickSub, { color: mutedColor }]}>
                {quickCram.vocabCount} {t("home.learnedWords")}
              </ThemedText>
            </Card>
          </View>
        </View>

        {/* Overview Stats */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("stats.overview")}
          </ThemedText>
          <View style={styles.statsGrid}>
            <Card
              variant="elevated"
              style={[styles.statCard, isTablet && styles.statCardTablet]}
            >
              <ThemedText style={styles.statLabel}>
                {t("stats.totalReviews")}
              </ThemedText>
              <ThemedText
                type="title"
                style={[styles.statValue, { color: tintColor }]}
              >
                {stats.totalReviews}
              </ThemedText>
            </Card>

            <Card
              variant="elevated"
              style={[styles.statCard, isTablet && styles.statCardTablet]}
            >
              <ThemedText style={styles.statLabel}>
                {t("stats.weekReviews")}
              </ThemedText>
              <ThemedText
                type="title"
                style={[styles.statValue, { color: tintColor }]}
              >
                {stats.weekReviews}
              </ThemedText>
            </Card>

            <Card
              variant="elevated"
              style={[styles.statCard, isTablet && styles.statCardTablet]}
            >
              <ThemedText style={styles.statLabel}>
                {t("stats.monthReviews")}
              </ThemedText>
              <ThemedText
                type="title"
                style={[styles.statValue, { color: tintColor }]}
              >
                {stats.monthReviews}
              </ThemedText>
            </Card>

            <Card
              variant="elevated"
              style={[styles.statCard, isTablet && styles.statCardTablet]}
            >
              <ThemedText style={styles.statLabel}>
                {t("stats.accuracy")}
              </ThemedText>
              <ThemedText
                type="title"
                style={[styles.statValue, { color: tintColor }]}
              >
                {stats.accuracy.toFixed(0)}%
              </ThemedText>
            </Card>
          </View>
        </View>

        {/* Reviews coming up in the next week */}
        {upcoming.some((n) => n > 0) && (
          <View style={styles.section}>
            <ThemedText type="subtitle" style={styles.sectionTitle}>
              {t("home.upcomingReviews")}
            </ThemedText>
            <UpcomingReviews counts={upcoming} />
          </View>
        )}

        {/* Below the fold: render after the first load so the first frame
            (which the splash screen waits for) stays small */}
        {loaded && (
          <>
            {/* This Month Calendar */}
            <View style={styles.section}>
              <View style={styles.calendarHeader}>
                <ThemedText type="subtitle">{t("stats.thisMonth")}</ThemedText>
                <ThemedText style={styles.calendarMonthYear}>
                  {calendarData.monthName}, {calendarData.year}
                </ThemedText>
              </View>

              <Card variant="outlined" style={styles.calendarCard}>
                {/* Week day headers */}
                <View style={styles.calendarWeekDays}>
                  {calendarData.weekDays.map((day) => (
                    <ThemedText key={day} style={styles.calendarWeekDay}>
                      {day}
                    </ThemedText>
                  ))}
                </View>

                {/* Calendar grid */}
                <View style={styles.calendarGrid}>
                  {/* Empty cells for offset */}
                  {Array.from({ length: calendarData.startOffset }).map(
                    (_, i) => (
                      <View key={`empty-${i}`} style={styles.calendarDay} />
                    ),
                  )}

                  {/* Day cells */}
                  {Array.from({ length: calendarData.daysInMonth }).map(
                    (_, i) => {
                      const dayNum = i + 1;
                      const hasPractice = monthlyCalendar.has(dayNum);
                      const isToday = dayNum === calendarData.today;

                      return (
                        <View
                          key={dayNum}
                          style={[
                            styles.calendarDay,
                            isToday && [
                              styles.calendarDayToday,
                              { borderColor: tintColor },
                            ],
                          ]}
                        >
                          <ThemedText
                            style={[
                              styles.calendarDayText,
                              isToday && { color: tintColor },
                            ]}
                          >
                            {dayNum}
                          </ThemedText>
                          {hasPractice && (
                            <View
                              style={[
                                styles.calendarDot,
                                { backgroundColor: tintColor },
                              ]}
                            />
                          )}
                        </View>
                      );
                    },
                  )}
                </View>
              </Card>
            </View>

            {/* This Year Activity */}
            <View style={styles.section}>
              <ThemedText type="subtitle" style={styles.sectionTitle}>
                {t("stats.thisYear")}
              </ThemedText>

              <Card variant="outlined" style={styles.yearActivityCard}>
                <View style={styles.yearGridContainer}>
                  {/* Week day labels on the left */}
                  <View style={styles.weekDayLabels}>
                    {weekDayLabels.map((label, index) => (
                      <ThemedText
                        key={`${label}-${index}`}
                        style={styles.weekDayLabel}
                      >
                        {label}
                      </ThemedText>
                    ))}
                  </View>

                  <ScrollView
                    ref={yearActivityScrollRef}
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    onContentSizeChange={(contentWidth) => {
                      // Scroll to show current month (grid ends at today)
                      // Each week is 12px (10px cell + 2px gap), show last ~3 months
                      const scrollPosition = Math.max(0, contentWidth - 200);
                      yearActivityScrollRef.current?.scrollTo({
                        x: scrollPosition,
                        animated: false,
                      });
                    }}
                  >
                    <View>
                      {/* Month labels on top */}
                      <View style={styles.monthLabelsRow}>
                        {yearlyGridData.monthLabels.map((item) => (
                          <ThemedText
                            key={item.weekIndex}
                            style={[
                              styles.monthLabel,
                              { left: item.weekIndex * 12 },
                            ]}
                          >
                            {item.label}
                          </ThemedText>
                        ))}
                      </View>

                      {/* Activity grid */}
                      <View style={styles.yearGrid}>
                        {yearlyGridData.weeks.map((week, weekIndex) => (
                          <View
                            key={week[0]?.date ?? `w-${weekIndex}`}
                            style={styles.yearWeekColumn}
                          >
                            {week.map((day, dayIndex) => {
                              const intensity =
                                day.count > 0 ? Math.min(day.count / 10, 1) : 0;
                              const bgColor =
                                day.count > 0
                                  ? alpha(tintColor, 0.3 + intensity * 0.7)
                                  : cardBgColor;

                              return (
                                <View
                                  key={`${weekIndex}-${dayIndex}`}
                                  style={[
                                    styles.yearDayCell,
                                    { backgroundColor: bgColor },
                                  ]}
                                />
                              );
                            })}
                          </View>
                        ))}
                      </View>
                    </View>
                  </ScrollView>
                </View>

                <View style={styles.yearFooter}>
                  <ThemedText style={styles.yearDaysPracticed}>
                    {t("stats.daysPracticed")}: {daysPracticedYear}/365
                  </ThemedText>
                  <View style={styles.yearLegend}>
                    <ThemedText style={styles.yearLegendText}>Less</ThemedText>
                    <View
                      style={[
                        styles.yearLegendCell,
                        { backgroundColor: cardBgColor },
                      ]}
                    />
                    <View
                      style={[
                        styles.yearLegendCell,
                        { backgroundColor: alpha(tintColor, 0.3) },
                      ]}
                    />
                    <View
                      style={[
                        styles.yearLegendCell,
                        { backgroundColor: alpha(tintColor, 0.6) },
                      ]}
                    />
                    <View
                      style={[
                        styles.yearLegendCell,
                        { backgroundColor: tintColor },
                      ]}
                    />
                    <ThemedText style={styles.yearLegendText}>More</ThemedText>
                  </View>
                </View>
              </Card>
            </View>

            {/* Learning Progress */}
            <View style={styles.section}>
              <ThemedText type="subtitle" style={styles.sectionTitle}>
                {t("stats.learningProgress")}
              </ThemedText>

              <Card variant="outlined" style={styles.learningProgressCard}>
                <View style={styles.progressItem}>
                  <View style={styles.progressHeader}>
                    <ThemedText>{t("stats.masteredKanji")}</ThemedText>
                    <ThemedText style={styles.progressValue}>
                      {learningProgress.mastered}
                    </ThemedText>
                  </View>
                  <ProgressBar
                    progress={masteredProgress}
                    color={successColor}
                  />
                </View>

                <View style={styles.progressItem}>
                  <View style={styles.progressHeader}>
                    <ThemedText>{t("stats.learningKanji")}</ThemedText>
                    <ThemedText style={styles.progressValue}>
                      {learningProgress.learning}
                    </ThemedText>
                  </View>
                  <ProgressBar
                    progress={learningProgressValue}
                    color={pendingColor}
                  />
                </View>

                <View style={styles.progressItem}>
                  <View style={styles.progressHeader}>
                    <ThemedText>{t("stats.newKanji")}</ThemedText>
                    <ThemedText style={styles.progressValue}>
                      {learningProgress.newCount}
                    </ThemedText>
                  </View>
                  <ProgressBar progress={newProgress} color={srsNew} />
                </View>
              </Card>
            </View>

            {/* Learning Guide */}
            <View style={styles.section}>
              <ThemedText type="subtitle" style={styles.sectionTitle}>
                {t("guide.title")}
              </ThemedText>

              <Card variant="outlined" style={styles.guideCard}>
                <View style={styles.guideItem}>
                  <ThemedText type="defaultSemiBold">
                    {t("guide.howToLearnTitle")}
                  </ThemedText>
                  <ThemedText style={styles.guideText}>
                    {t("guide.howToLearnDesc")}
                  </ThemedText>
                </View>

                <View style={styles.guideDivider} />

                <View style={styles.guideItem}>
                  <ThemedText type="defaultSemiBold">
                    {t("guide.srsTitle")}
                  </ThemedText>
                  <ThemedText style={styles.guideText}>
                    {t("guide.srsDesc")}
                  </ThemedText>
                  <Pressable
                    style={({ pressed }) => [pressed && { opacity: 0.7 }]}
                    onPress={() =>
                      Linking.openURL(
                        "https://github.com/open-spaced-repetition/fsrs4anki/wiki/ABC-of-FSRS",
                      )
                    }
                  >
                    <ThemedText
                      style={[styles.guideLink, { color: tintColor }]}
                    >
                      {t("guide.learnMore")}
                    </ThemedText>
                  </Pressable>
                </View>

                <View style={styles.guideDivider} />

                <View style={styles.guideItem}>
                  <ThemedText type="defaultSemiBold">
                    {t("guide.ratingsTitle")}
                  </ThemedText>
                  <ThemedText style={styles.guideText}>
                    {t("guide.ratingsDesc")}
                  </ThemedText>
                </View>

                <View style={styles.guideDivider} />

                <View style={styles.guideItem}>
                  <ThemedText type="defaultSemiBold">
                    {t("guide.tipsTitle")}
                  </ThemedText>
                  <ThemedText style={styles.guideText}>
                    {t("guide.tipsDesc")}
                  </ThemedText>
                </View>
              </Card>
            </View>
          </>
        )}

        {/* Banner Ad */}
        <AdBanner style={{ marginTop: 8 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  disabled: { opacity: 0.5 },
  sectionLink: { fontSize: 14, fontWeight: "700" },
  kotdCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 12,
  },
  kotdTile: {
    width: 60,
    height: 60,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  kotdKanji: { fontSize: 36, lineHeight: 44, fontWeight: "600" },
  kotdMeaning: { fontSize: 16, fontWeight: "700" },
  kotdReading: { fontSize: 14, marginTop: 2 },
  levelBadge: {
    fontSize: 12,
    fontWeight: "800",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  deckList: { paddingVertical: 4, paddingHorizontal: 0 },
  deckRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  deckTile: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  deckTileText: { fontSize: 22, lineHeight: 30, fontWeight: "600" },
  deckName: { fontSize: 15, fontWeight: "700" },
  deckSub: { fontSize: 13, lineHeight: 18 },
  deckBar: {
    flexDirection: "row",
    height: 5,
    borderRadius: 3,
    overflow: "hidden",
    marginTop: 6,
  },
  duePill: {
    fontSize: 13,
    fontWeight: "800",
    borderRadius: 10,
    overflow: "hidden",
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  quickRow: { flexDirection: "row", gap: 10 },
  quickTile: { flex: 1, gap: 6 },
  quickIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  quickTitle: { fontSize: 15, fontWeight: "700" },
  quickSub: { fontSize: 12, lineHeight: 16 },
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingBottom: 100,
  },
  premiumButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 12,
    gap: 6,
    marginBottom: 16,
  },
  premiumButtonText: {
    fontSize: 13,
    fontWeight: "600",
  },
  statLabel: {
    fontSize: 12,
    opacity: 0.7,
    marginTop: 4,
  },
  planCard: {
    gap: 12,
  },
  planDescription: {
    fontSize: 13,
    opacity: 0.7,
  },
  leechRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  leechChip: {
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  leechCharacter: {
    fontSize: 24,
    lineHeight: 32,
  },
  leechLapses: {
    fontSize: 11,
    lineHeight: 14,
    opacity: 0.6,
  },
  section: {
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  sectionTitle: {
    marginBottom: 12,
  },
  emptyText: {
    textAlign: "center",
    opacity: 0.7,
  },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  statCard: {
    width: "47%",
    alignItems: "center",
    paddingVertical: 16,
  },
  statCardTablet: {
    width: "23%",
  },
  statValue: {
    fontSize: 24,
    fontWeight: "bold",
  },
  learningProgressCard: {
    gap: 16,
  },
  progressItem: {
    gap: 8,
  },
  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  progressValue: {
    fontWeight: "600",
  },
  calendarHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  calendarMonthYear: {
    opacity: 0.7,
  },
  calendarCard: {
    padding: 16,
  },
  calendarWeekDays: {
    flexDirection: "row",
    marginBottom: 8,
  },
  calendarWeekDay: {
    flex: 1,
    textAlign: "center",
    fontSize: 14,
    opacity: 0.7,
  },
  calendarGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  calendarDay: {
    width: "14.28%",
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  calendarDayToday: {
    borderWidth: 2,
    borderRadius: 20,
  },
  calendarDayText: {
    fontSize: 16,
  },
  calendarDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    position: "absolute",
    top: 4,
  },
  yearActivityCard: {
    padding: 12,
  },
  yearGridContainer: {
    flexDirection: "row",
  },
  weekDayLabels: {
    marginRight: 4,
    marginTop: 18,
  },
  weekDayLabel: {
    fontSize: 9,
    height: 12,
    lineHeight: 12,
    opacity: 0.7,
  },
  monthLabelsRow: {
    height: 20,
    flexDirection: "row",
    position: "relative",
    marginBottom: 4,
  },
  monthLabel: {
    fontSize: 10,
    opacity: 0.7,
    position: "absolute",
    paddingRight: 8,
  },
  yearGrid: {
    flexDirection: "row",
    gap: 2,
  },
  yearWeekColumn: {
    flexDirection: "column",
    gap: 2,
  },
  yearDayCell: {
    width: 10,
    height: 10,
    borderRadius: 2,
  },
  yearFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 12,
  },
  yearDaysPracticed: {
    fontSize: 12,
    opacity: 0.7,
  },
  yearLegend: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  yearLegendText: {
    fontSize: 10,
    opacity: 0.7,
  },
  yearLegendCell: {
    width: 10,
    height: 10,
    borderRadius: 2,
  },
  guideCard: {
    padding: 16,
  },
  guideItem: {
    gap: 4,
  },
  guideText: {
    fontSize: 13,
    opacity: 0.8,
    lineHeight: 18,
  },
  guideLink: {
    fontSize: 13,
    marginTop: 4,
  },
  guideDivider: {
    height: 1,
    backgroundColor: "rgba(128, 128, 128, 0.2)",
    marginVertical: 12,
  },
});
