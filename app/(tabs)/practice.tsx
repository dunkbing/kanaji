import { useState } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  Pressable,
  RefreshControl,
} from "react-native";
import { Text } from "@/components/app-text";
import { type Href, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import Svg, { Circle } from "react-native-svg";

import { ThemedText } from "@/components/themed-text";
import {
  useThemeColor,
  useEffectiveColorScheme,
} from "@/hooks/use-theme-color";
import { useOnFocus } from "@/hooks/use-on-focus";
import {
  Card,
  Button,
  IconSymbol,
  PracticeTypePicker,
  type PracticeType,
} from "@/components/ui";
import { MAXIMUM_FREE_DECK, useAppStore, usePurchaseStore } from "@/store";
import {
  getAllLetterDecks,
  getLetterDeckCharacterCount,
  getDeckSrsStats,
  getLetterDeckEntries,
  getAllVocabDecks,
  getVocabDeckEntries,
  getVocabDeckSrsStats,
  getPracticeQueue,
  getRemainingDailyAllowance,
  type DeckSrsStats,
  type SrsDisplayStatus,
} from "@/db";
import { Colors } from "@/constants/theme";
import type { LetterDeck, VocabDeck } from "@/types";


interface DeckWithStats extends LetterDeck {
  characterCount: number;
  srsStats: DeckSrsStats | null;
}

interface VocabDeckWithStats extends VocabDeck {
  vocabCount: number;
  srsStats: DeckSrsStats | null;
}

// Completion ring component
function CompletionRing({
  completion,
  size = 100,
  strokeWidth = 8,
  stats,
}: {
  completion: number;
  size?: number;
  strokeWidth?: number;
  stats: DeckSrsStats;
}) {
  const colorScheme = useEffectiveColorScheme();
  const tintColor = Colors[colorScheme].tint;
  const successColor = Colors[colorScheme].success;
  const dueColor = Colors[colorScheme].srsDue;
  const trackColor = Colors[colorScheme].grid;

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;

  // Calculate stroke dash arrays for each segment
  const total = stats.total || 1;
  const masteredPercent = stats.mastered / total;
  const duePercent = stats.due / total;
  const newPercent = stats.newCount / total;

  const masteredLength = masteredPercent * circumference;
  const dueLength = duePercent * circumference;
  const newLength = newPercent * circumference;

  // Rotation offsets (start from top, -90 degrees)
  const masteredOffset = 0;
  const dueOffset = masteredLength;
  const newOffset = masteredLength + dueLength;

  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Svg width={size} height={size}>
        {/* Background circle */}
        <Circle
          cx={center}
          cy={center}
          r={radius}
          stroke={trackColor}
          strokeWidth={strokeWidth}
          fill="none"
        />
        {/* Mastered (green) */}
        {stats.mastered > 0 && (
          <Circle
            cx={center}
            cy={center}
            r={radius}
            stroke={successColor}
            strokeWidth={strokeWidth}
            fill="none"
            strokeDasharray={`${masteredLength} ${circumference}`}
            strokeDashoffset={-masteredOffset}
            strokeLinecap="round"
            transform={`rotate(-90 ${center} ${center})`}
          />
        )}
        {/* Due (yellow/gold) */}
        {stats.due > 0 && (
          <Circle
            cx={center}
            cy={center}
            r={radius}
            stroke={dueColor}
            strokeWidth={strokeWidth}
            fill="none"
            strokeDasharray={`${dueLength} ${circumference}`}
            strokeDashoffset={-dueOffset}
            strokeLinecap="round"
            transform={`rotate(-90 ${center} ${center})`}
          />
        )}
        {/* New (blue) */}
        {stats.newCount > 0 && (
          <Circle
            cx={center}
            cy={center}
            r={radius}
            stroke={tintColor}
            strokeWidth={strokeWidth}
            fill="none"
            strokeDasharray={`${newLength} ${circumference}`}
            strokeDashoffset={-newOffset}
            strokeLinecap="round"
            transform={`rotate(-90 ${center} ${center})`}
          />
        )}
      </Svg>
      <View style={styles.ringCenter}>
        <ThemedText style={styles.ringLabel}>Completion</ThemedText>
        <ThemedText style={[styles.ringPercent, { color: tintColor }]}>
          {Math.round(completion * 100)}%
        </ThemedText>
      </View>
    </View>
  );
}

const VOCAB_PRACTICE_ROUTES = [
  "writing",
  "reading",
  "flashcard",
  "jlpt",
] as const;

// Format relative time
function formatLastReview(
  timestamp: number | null,
  t: (key: string) => string,
): string {
  if (!timestamp) return t("practice.neverReviewed");

  const now = Date.now();
  const diff = now - timestamp;
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));

  if (days === 0) return t("practice.lastReviewToday");
  if (days === 1) return t("practice.lastReviewYesterday");
  return t("practice.lastReviewDaysAgo").replace("{days}", String(days));
}

export default function PracticeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");
  const textColor = useThemeColor({}, "text");
  const colorScheme = useEffectiveColorScheme();
  const successColor = Colors[colorScheme].success;
  const cardBgColor = useThemeColor({}, "cardBackground");
  const dueColor = Colors[colorScheme].srsDue;
  const mutedColor = useThemeColor({}, "muted");
  const newCardsPerDay = useAppStore((s) => s.newCardsPerDay);
  const reviewsPerDay = useAppStore((s) => s.reviewsPerDay);

  const { isPremium, setShowPaywall, bonusDeckSlots } = usePurchaseStore();

  const [decks, setDecks] = useState<DeckWithStats[]>([]);
  const [vocabDecks, setVocabDecks] = useState<VocabDeckWithStats[]>([]);
  const [expandedDeckId, setExpandedDeckId] = useState<number | null>(null);
  const [expandedVocabDeckId, setExpandedVocabDeckId] = useState<number | null>(
    null,
  );
  const [practiceType, setPracticeType] = useState<PracticeType>(0);
  const [vocabPracticeType, setVocabPracticeType] = useState<PracticeType>(0);
  const [activeTab, setActiveTab] = useState<"characters" | "vocab">(
    "characters",
  );
  const [refreshing, setRefreshing] = useState(false);
  // Today's remaining new/review allowance for the selected practice types
  const [allowance, setAllowance] = useState({
    newCards: Infinity,
    reviews: Infinity,
  });
  const [vocabAllowance, setVocabAllowance] = useState({
    newCards: Infinity,
    reviews: Infinity,
  });

  const loadAllowances = async () => {
    const [chars, vocab] = await Promise.all([
      getRemainingDailyAllowance(newCardsPerDay, reviewsPerDay, practiceType),
      getRemainingDailyAllowance(
        newCardsPerDay,
        reviewsPerDay,
        vocabPracticeType,
      ),
    ]);
    setAllowance({
      newCards: chars.newCardsRemaining,
      reviews: chars.reviewsRemaining,
    });
    setVocabAllowance({
      newCards: vocab.newCardsRemaining,
      reviews: vocab.reviewsRemaining,
    });
  };

  const loadDecks = async () => {
    const work = async () => {
      const deckList = await getAllLetterDecks();
      const decksWithStats = await Promise.all(
        deckList.map(async (deck) => {
          const characterCount = await getLetterDeckCharacterCount(deck.id);
          const srsStats = await getDeckSrsStats(deck.id, practiceType);
          return {
            ...deck,
            characterCount,
            srsStats,
          };
        }),
      );
      setDecks(decksWithStats);
    };
    await work()
      .catch((error) => {
        console.error("Failed to load decks:", error);
      });
  };

  const loadVocabDecks = async () => {
    const work = async () => {
      const deckList = await getAllVocabDecks();
      const decksWithStats = await Promise.all(
        deckList.map(async (deck) => {
          const entries = await getVocabDeckEntries(deck.id);
          const srsStats = await getVocabDeckSrsStats(
            deck.id,
            vocabPracticeType,
          );
          return {
            ...deck,
            vocabCount: entries.length,
            srsStats,
          };
        }),
      );
      setVocabDecks(decksWithStats);
    };
    await work()
      .catch((error) => {
        console.error("Failed to load vocab decks:", error);
      });
  };

  // Reload when screen gains focus
  // Reload when the screen gains focus (e.g. back from practice)
  useOnFocus(() => {
    loadDecks();
    loadVocabDecks();
    loadAllowances();
  });

  // Pull to refresh handler
  const onRefresh = async () => {
    setRefreshing(true);
    const work = async () => {
      await Promise.all([loadDecks(), loadVocabDecks(), loadAllowances()]);
    };
    await work()
      .catch((error) => {
        console.error("Failed to refresh:", error);
      });
    setRefreshing(false);
  };

  const handleDeckPress = (deckId: number) => {
    setExpandedDeckId(expandedDeckId === deckId ? null : deckId);
  };

  const handleVocabDeckPress = (deckId: number) => {
    setExpandedVocabDeckId(expandedVocabDeckId === deckId ? null : deckId);
  };

  const handleChevronPress = (deckId: number) => {
    const practiceTypeStr = practiceType === 0 ? "writing" : "reading";
    router.push(`/deck/character/${deckId}?practiceType=${practiceTypeStr}`);
  };

  const handleVocabChevronPress = (deckId: number) => {
    router.push(
      `/deck/vocab/${deckId}?practiceType=${VOCAB_PRACTICE_ROUTES[vocabPracticeType]}`,
    );
  };

  // Cap New/Due sessions at what's left of today's limits (per practice type)
  const getSessionLimit = async (
    status: SrsDisplayStatus | "all",
    type: PracticeType,
  ): Promise<number> => {
    if (status !== "new" && status !== "due") return Infinity;
    const { newCardsRemaining, reviewsRemaining } =
      await getRemainingDailyAllowance(newCardsPerDay, reviewsPerDay, type);
    return status === "new" ? newCardsRemaining : reviewsRemaining;
  };

  const handlePracticeByStatus = async (
    deckId: number,
    status: SrsDisplayStatus | "all",
  ) => {
    const work = async () => {
      const entries = await getLetterDeckEntries(deckId);
      const characters = await getPracticeQueue(
        entries.map((e) => e.character),
        practiceType,
        status,
        await getSessionLimit(status, practiceType),
      );
      if (characters.length === 0) return;

      const practiceRoute =
        practiceType === 0
          ? "/practice/character/writing"
          : "/practice/character/reading";
      router.push(
        `${practiceRoute}?deckId=${deckId}&characters=${encodeURIComponent(
          characters.join(","),
        )}`,
      );
    };
    await work()
      .catch((error) => {
        console.error("Failed to start practice:", error);
      });
  };

  const handleVocabPracticeByStatus = async (
    deckId: number,
    status: SrsDisplayStatus | "all",
  ) => {
    const work = async () => {
      const entries = await getVocabDeckEntries(deckId);
      const keys = await getPracticeQueue(
        entries.map((e) => `vocab_${e.expressionId}`),
        vocabPracticeType,
        status,
        await getSessionLimit(status, vocabPracticeType),
      );
      if (keys.length === 0) return;

      const vocabIds = keys.map((k) => k.slice("vocab_".length));
      const practiceRoute = `/practice/vocab/${VOCAB_PRACTICE_ROUTES[vocabPracticeType]}`;
      router.push(
        `${practiceRoute}?deckId=${deckId}&vocabIds=${encodeURIComponent(
          vocabIds.join(","),
        )}` as Href,
      );
    };
    await work()
      .catch((error) => {
        console.error("Failed to start vocab practice:", error);
      });
  };

  return (
    <View style={[styles.container, { backgroundColor }]}>
      {/* Top-level Tab Switch */}
      <View style={[styles.topTabsContainer, { backgroundColor }]}>
        <Pressable
          style={({ pressed }) => [
            styles.topTab,
            activeTab === "characters" && [
              styles.topTabActive,
              { borderBottomColor: tintColor },
            ],
            pressed && { opacity: 0.7 },
          ]}
          onPress={() => setActiveTab("characters")}
        >
          <Text
            style={[
              styles.topTabText,
              { color: activeTab === "characters" ? tintColor : textColor },
              activeTab === "characters" && styles.topTabTextActive,
            ]}
          >
            {t("search.kanji")}
          </Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [
            styles.topTab,
            activeTab === "vocab" && [
              styles.topTabActive,
              { borderBottomColor: tintColor },
            ],
            pressed && { opacity: 0.7 },
          ]}
          onPress={() => setActiveTab("vocab")}
        >
          <Text
            style={[
              styles.topTabText,
              { color: activeTab === "vocab" ? tintColor : textColor },
              activeTab === "vocab" && styles.topTabTextActive,
            ]}
          >
            {t("search.vocab")}
          </Text>
        </Pressable>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={tintColor}
          />
        }
      >
        {activeTab === "characters" ? (
          <>
            {/* Practice Type Picker */}
            <View style={styles.pickerRow}>
              <ThemedText style={styles.pickerLabel}>
                {t("practice.type")}:
              </ThemedText>
              <PracticeTypePicker
                value={practiceType}
                onChange={setPracticeType}
              />
              <View style={styles.pickerSpacer} />
              <Pressable
                style={({ pressed }) => [
                  styles.addButton,
                  { backgroundColor: tintColor },
                  pressed && { opacity: 0.8 },
                ]}
                onPress={() => {
                  if (
                    !isPremium &&
                    decks.length >= MAXIMUM_FREE_DECK + bonusDeckSlots.character
                  ) {
                    setShowPaywall(true, "character");
                  } else {
                    router.push("/deck/create?type=character");
                  }
                }}
              >
                <Text style={styles.addButtonText}>+</Text>
              </Pressable>
            </View>

            {/* Deck List */}
            {decks.map((deck) => {
              const isExpanded = expandedDeckId === deck.id;
              const stats = deck.srsStats;
              const completion = stats
                ? stats.mastered / (stats.total || 1)
                : 0;

              return (
                <Card
                  key={deck.id}
                  variant="outlined"
                  style={[
                    styles.deckCard,
                    isExpanded && styles.deckCardExpanded,
                  ]}
                >
                  {/* Deck Header */}
                  <Pressable
                    style={({ pressed }) => [
                      styles.deckHeader,
                      pressed && { opacity: 0.7 },
                    ]}
                    onPress={() => handleDeckPress(deck.id)}
                  >
                    <View style={styles.deckInfo}>
                      <ThemedText
                        type="defaultSemiBold"
                        style={styles.deckName}
                      >
                        {deck.name}
                      </ThemedText>
                      <ThemedText style={styles.lastReview}>
                        {formatLastReview(stats?.lastReview ?? null, t)}
                      </ThemedText>
                    </View>
                    <View style={styles.deckRight}>
                      <View style={styles.countBadges}>
                        <Text style={[styles.countBadge, { color: dueColor }]}>
                          {stats?.due ?? 0}
                        </Text>
                        <Text style={styles.countDivider}>|</Text>
                        <Text style={[styles.countBadge, { color: tintColor }]}>
                          {stats?.newCount ?? 0}
                        </Text>
                      </View>
                      <Pressable
                        style={({ pressed }) => [
                          styles.detailButton,
                          pressed && { opacity: 0.7 },
                        ]}
                        onPress={() => handleChevronPress(deck.id)}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      >
                        <ThemedText
                          style={[styles.detailText, { color: tintColor }]}
                        >
                          {t("common.detail")}
                        </ThemedText>
                        <IconSymbol name="eye" size={14} color={tintColor} />
                      </Pressable>
                    </View>
                  </Pressable>

                  {/* Expanded Content */}
                  {isExpanded && stats && (
                    <View style={styles.expandedContent}>
                      <View style={styles.statsSection}>
                        {/* Stats List */}
                        <View style={styles.statsList}>
                          <Pressable
                            style={({ pressed }) => [
                              styles.statRow,
                              { backgroundColor: cardBgColor },
                              pressed && { opacity: 0.7 },
                            ]}
                            onPress={() =>
                              handlePracticeByStatus(deck.id, "all")
                            }
                            disabled={stats.total === 0}
                          >
                            <View
                              style={[
                                styles.statDot,
                                { backgroundColor: mutedColor },
                              ]}
                            />
                            <ThemedText style={styles.statLabel}>
                              Total
                            </ThemedText>
                            <ThemedText
                              style={[styles.statValue, { color: tintColor }]}
                            >
                              {stats.total}
                            </ThemedText>
                            <Text
                              style={[styles.statChevron, { color: textColor }]}
                            >
                              ›
                            </Text>
                          </Pressable>

                          <Pressable
                            style={({ pressed }) => [
                              styles.statRow,
                              { backgroundColor: cardBgColor },
                              pressed && { opacity: 0.7 },
                            ]}
                            onPress={() =>
                              handlePracticeByStatus(deck.id, "mastered")
                            }
                            disabled={stats.mastered === 0}
                          >
                            <View
                              style={[
                                styles.statDot,
                                { backgroundColor: successColor },
                              ]}
                            />
                            <ThemedText style={styles.statLabel}>
                              Done
                            </ThemedText>
                            <ThemedText
                              style={[styles.statValue, { color: tintColor }]}
                            >
                              {stats.mastered}
                            </ThemedText>
                            <Text
                              style={[styles.statChevron, { color: textColor }]}
                            >
                              ›
                            </Text>
                          </Pressable>

                          <Pressable
                            style={({ pressed }) => [
                              styles.statRow,
                              { backgroundColor: cardBgColor },
                              pressed && { opacity: 0.7 },
                            ]}
                            onPress={() =>
                              handlePracticeByStatus(deck.id, "due")
                            }
                            disabled={stats.due === 0}
                          >
                            <View
                              style={[
                                styles.statDot,
                                { backgroundColor: dueColor },
                              ]}
                            />
                            <ThemedText style={styles.statLabel}>
                              Due
                            </ThemedText>
                            <ThemedText
                              style={[styles.statValue, { color: tintColor }]}
                            >
                              {stats.due}
                            </ThemedText>
                            <Text
                              style={[styles.statChevron, { color: textColor }]}
                            >
                              ›
                            </Text>
                          </Pressable>

                          <Pressable
                            style={({ pressed }) => [
                              styles.statRow,
                              { backgroundColor: cardBgColor },
                              pressed && { opacity: 0.7 },
                            ]}
                            onPress={() =>
                              handlePracticeByStatus(deck.id, "new")
                            }
                            disabled={stats.newCount === 0}
                          >
                            <View
                              style={[
                                styles.statDot,
                                { backgroundColor: tintColor },
                              ]}
                            />
                            <ThemedText style={styles.statLabel}>
                              New
                            </ThemedText>
                            <ThemedText
                              style={[styles.statValue, { color: tintColor }]}
                            >
                              {stats.newCount}
                            </ThemedText>
                            <Text
                              style={[styles.statChevron, { color: textColor }]}
                            >
                              ›
                            </Text>
                          </Pressable>
                        </View>

                        {/* Completion Ring */}
                        <CompletionRing
                          completion={completion}
                          size={120}
                          strokeWidth={10}
                          stats={stats}
                        />
                      </View>

                      {/* Daily Practice Buttons */}
                      <View style={styles.dailyPractice}>
                        <ThemedText
                          style={[
                            styles.dailyPracticeTitle,
                            { color: tintColor },
                          ]}
                        >
                          Daily practice
                        </ThemedText>
                        <View style={styles.practiceButtons}>
                          <Button
                            title={`New (${Math.min(stats.newCount, allowance.newCards)})`}
                            onPress={() =>
                              handlePracticeByStatus(deck.id, "new")
                            }
                            variant="primary"
                            size="medium"
                            style={styles.practiceButton}
                            disabled={
                              Math.min(stats.newCount, allowance.newCards) === 0
                            }
                          />
                          <Button
                            title={`Due (${Math.min(stats.due, allowance.reviews)})`}
                            onPress={() =>
                              handlePracticeByStatus(deck.id, "due")
                            }
                            variant="primary"
                            size="medium"
                            style={styles.practiceButton}
                            disabled={
                              Math.min(stats.due, allowance.reviews) === 0
                            }
                          />
                        </View>
                      </View>
                    </View>
                  )}
                </Card>
              );
            })}

            {decks.length === 0 && (
              <Card variant="outlined">
                <ThemedText style={styles.emptyText}>
                  {t("decks.emptyDeck")}
                </ThemedText>
              </Card>
            )}
          </>
        ) : (
          <>
            {/* Practice Type Picker for Vocab */}
            <View style={styles.pickerRow}>
              <ThemedText style={styles.pickerLabel}>
                {t("practice.type")}:
              </ThemedText>
              <PracticeTypePicker
                value={vocabPracticeType}
                onChange={setVocabPracticeType}
                types={[0, 1, 2, 3]}
              />
              <View style={styles.pickerSpacer} />
              <Pressable
                style={({ pressed }) => [
                  styles.addButton,
                  { backgroundColor: tintColor },
                  pressed && { opacity: 0.8 },
                ]}
                onPress={() => {
                  if (
                    !isPremium &&
                    vocabDecks.length >= MAXIMUM_FREE_DECK + bonusDeckSlots.vocab
                  ) {
                    setShowPaywall(true, "vocab");
                  } else {
                    router.push("/deck/create?type=vocab");
                  }
                }}
              >
                <Text style={styles.addButtonText}>+</Text>
              </Pressable>
            </View>

            {/* Vocab Deck List */}
            {vocabDecks.map((deck) => {
              const isExpanded = expandedVocabDeckId === deck.id;
              const stats = deck.srsStats;
              const completion = stats
                ? stats.mastered / (stats.total || 1)
                : 0;

              return (
                <Card
                  key={deck.id}
                  variant="outlined"
                  style={[
                    styles.deckCard,
                    isExpanded && styles.deckCardExpanded,
                  ]}
                >
                  {/* Deck Header */}
                  <Pressable
                    style={({ pressed }) => [
                      styles.deckHeader,
                      pressed && { opacity: 0.7 },
                    ]}
                    onPress={() => handleVocabDeckPress(deck.id)}
                  >
                    <View style={styles.deckInfo}>
                      <ThemedText
                        type="defaultSemiBold"
                        style={styles.deckName}
                      >
                        {deck.name}
                      </ThemedText>
                      <ThemedText style={styles.lastReview}>
                        {formatLastReview(stats?.lastReview ?? null, t)}
                      </ThemedText>
                    </View>
                    <View style={styles.deckRight}>
                      <View style={styles.countBadges}>
                        <Text style={[styles.countBadge, { color: dueColor }]}>
                          {stats?.due ?? 0}
                        </Text>
                        <Text style={styles.countDivider}>|</Text>
                        <Text style={[styles.countBadge, { color: tintColor }]}>
                          {stats?.newCount ?? 0}
                        </Text>
                      </View>
                      <Pressable
                        style={({ pressed }) => [
                          styles.detailButton,
                          pressed && { opacity: 0.7 },
                        ]}
                        onPress={() => handleVocabChevronPress(deck.id)}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      >
                        <ThemedText
                          style={[styles.detailText, { color: tintColor }]}
                        >
                          {t("common.detail")}
                        </ThemedText>
                        <IconSymbol name="eye" size={14} color={tintColor} />
                      </Pressable>
                    </View>
                  </Pressable>

                  {/* Expanded Content */}
                  {isExpanded && stats && (
                    <View style={styles.expandedContent}>
                      <View style={styles.statsSection}>
                        {/* Stats List */}
                        <View style={styles.statsList}>
                          <Pressable
                            style={({ pressed }) => [
                              styles.statRow,
                              { backgroundColor: cardBgColor },
                              pressed && { opacity: 0.7 },
                            ]}
                            onPress={() =>
                              handleVocabPracticeByStatus(deck.id, "all")
                            }
                            disabled={stats.total === 0}
                          >
                            <View
                              style={[
                                styles.statDot,
                                { backgroundColor: mutedColor },
                              ]}
                            />
                            <ThemedText style={styles.statLabel}>
                              Total
                            </ThemedText>
                            <ThemedText
                              style={[styles.statValue, { color: tintColor }]}
                            >
                              {stats.total}
                            </ThemedText>
                            <Text
                              style={[styles.statChevron, { color: textColor }]}
                            >
                              ›
                            </Text>
                          </Pressable>

                          <Pressable
                            style={({ pressed }) => [
                              styles.statRow,
                              { backgroundColor: cardBgColor },
                              pressed && { opacity: 0.7 },
                            ]}
                            onPress={() =>
                              handleVocabPracticeByStatus(deck.id, "mastered")
                            }
                            disabled={stats.mastered === 0}
                          >
                            <View
                              style={[
                                styles.statDot,
                                { backgroundColor: successColor },
                              ]}
                            />
                            <ThemedText style={styles.statLabel}>
                              Done
                            </ThemedText>
                            <ThemedText
                              style={[styles.statValue, { color: tintColor }]}
                            >
                              {stats.mastered}
                            </ThemedText>
                            <Text
                              style={[styles.statChevron, { color: textColor }]}
                            >
                              ›
                            </Text>
                          </Pressable>

                          <Pressable
                            style={({ pressed }) => [
                              styles.statRow,
                              { backgroundColor: cardBgColor },
                              pressed && { opacity: 0.7 },
                            ]}
                            onPress={() =>
                              handleVocabPracticeByStatus(deck.id, "due")
                            }
                            disabled={stats.due === 0}
                          >
                            <View
                              style={[
                                styles.statDot,
                                { backgroundColor: dueColor },
                              ]}
                            />
                            <ThemedText style={styles.statLabel}>
                              Due
                            </ThemedText>
                            <ThemedText
                              style={[styles.statValue, { color: tintColor }]}
                            >
                              {stats.due}
                            </ThemedText>
                            <Text
                              style={[styles.statChevron, { color: textColor }]}
                            >
                              ›
                            </Text>
                          </Pressable>

                          <Pressable
                            style={({ pressed }) => [
                              styles.statRow,
                              { backgroundColor: cardBgColor },
                              pressed && { opacity: 0.7 },
                            ]}
                            onPress={() =>
                              handleVocabPracticeByStatus(deck.id, "new")
                            }
                            disabled={stats.newCount === 0}
                          >
                            <View
                              style={[
                                styles.statDot,
                                { backgroundColor: tintColor },
                              ]}
                            />
                            <ThemedText style={styles.statLabel}>
                              New
                            </ThemedText>
                            <ThemedText
                              style={[styles.statValue, { color: tintColor }]}
                            >
                              {stats.newCount}
                            </ThemedText>
                            <Text
                              style={[styles.statChevron, { color: textColor }]}
                            >
                              ›
                            </Text>
                          </Pressable>
                        </View>

                        {/* Completion Ring */}
                        <CompletionRing
                          completion={completion}
                          size={120}
                          strokeWidth={10}
                          stats={stats}
                        />
                      </View>

                      {/* Daily Practice Buttons */}
                      <View style={styles.dailyPractice}>
                        <ThemedText
                          style={[
                            styles.dailyPracticeTitle,
                            { color: tintColor },
                          ]}
                        >
                          Daily practice
                        </ThemedText>
                        <View style={styles.practiceButtons}>
                          <Button
                            title={`New (${Math.min(stats.newCount, vocabAllowance.newCards)})`}
                            onPress={() =>
                              handleVocabPracticeByStatus(deck.id, "new")
                            }
                            variant="primary"
                            size="medium"
                            style={styles.practiceButton}
                            disabled={
                              Math.min(
                                stats.newCount,
                                vocabAllowance.newCards,
                              ) === 0
                            }
                          />
                          <Button
                            title={`Due (${Math.min(stats.due, vocabAllowance.reviews)})`}
                            onPress={() =>
                              handleVocabPracticeByStatus(deck.id, "due")
                            }
                            variant="primary"
                            size="medium"
                            style={styles.practiceButton}
                            disabled={
                              Math.min(stats.due, vocabAllowance.reviews) === 0
                            }
                          />
                        </View>
                      </View>
                    </View>
                  )}
                </Card>
              );
            })}

            {vocabDecks.length === 0 && (
              <Card variant="outlined">
                <ThemedText style={styles.emptyText}>
                  {t("decks.emptyDeck")}
                </ThemedText>
              </Card>
            )}

            {/* Quick Practice Section */}
            <ThemedText type="subtitle" style={styles.vocabSectionTitle}>
              {t("practice.quickPractice")}
            </ThemedText>

            {/* JLPT Level Options */}
            <View style={styles.jlptRow}>
              {[5, 4, 3, 2, 1].map((level) => (
                <Pressable
                  key={level}
                  style={({ pressed }) => [
                    styles.jlptButton,
                    { backgroundColor: cardBgColor },
                    pressed && { opacity: 0.7 },
                  ]}
                  onPress={() => {
                    router.push(
                      `/practice/vocab/${VOCAB_PRACTICE_ROUTES[vocabPracticeType]}?jlptLevel=${level}`,
                    );
                  }}
                >
                  <Text style={[styles.jlptButtonText, { color: textColor }]}>
                    N{level}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topTabsContainer: {
    flexDirection: "row",
    paddingHorizontal: 16,
    paddingTop: 8,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(128, 128, 128, 0.2)",
  },
  topTab: {
    flex: 1,
    paddingVertical: 12,
    alignItems: "center",
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  topTabActive: {
    borderBottomWidth: 2,
  },
  topTabText: {
    fontSize: 16,
    fontWeight: "500",
  },
  topTabTextActive: {
    fontWeight: "600",
  },
  scrollView: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 100,
  },
  pickerRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
    gap: 12,
  },
  pickerLabel: {
    fontSize: 14,
    opacity: 0.7,
  },
  pickerSpacer: {
    flex: 1,
  },
  addButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: "center",
    alignItems: "center",
  },
  addButtonText: {
    color: "#FFFFFF",
    fontSize: 24,
    fontWeight: "400",
    marginTop: -2,
  },
  pickerButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1.5,
    gap: 8,
  },
  pickerIcon: {
    fontSize: 16,
  },
  pickerText: {
    fontSize: 14,
    fontWeight: "500",
  },
  pickerArrow: {
    fontSize: 10,
    opacity: 0.6,
  },
  pickerOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    alignItems: "center",
  },
  pickerModal: {
    width: 280,
    borderRadius: 12,
    padding: 16,
    boxShadow: "0px 4px 8px rgba(0, 0, 0, 0.3)",
  },
  pickerTitle: {
    fontSize: 16,
    fontWeight: "600",
    marginBottom: 12,
    textAlign: "center",
  },
  pickerOption: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 8,
    gap: 12,
  },
  pickerOptionIcon: {
    fontSize: 20,
  },
  pickerOptionText: {
    flex: 1,
    fontSize: 16,
  },
  pickerCheck: {
    fontSize: 18,
    fontWeight: "600",
  },
  deckCard: {
    marginBottom: 12,
    padding: 0,
    overflow: "hidden",
  },
  deckCardExpanded: {
    // Extra styles if needed
  },
  deckHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
  },
  deckInfo: {
    flex: 1,
  },
  deckName: {
    fontSize: 18,
  },
  lastReview: {
    fontSize: 12,
    opacity: 0.6,
    marginTop: 2,
  },
  deckRight: {
    flexDirection: "column",
    alignItems: "flex-end",
    gap: 4,
  },
  countBadges: {
    flexDirection: "row",
    alignItems: "center",
  },
  countBadge: {
    fontSize: 16,
    fontWeight: "600",
  },
  countDivider: {
    color: "#8E8E93",
    marginHorizontal: 6,
  },
  detailButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 2,
  },
  detailText: {
    fontSize: 12,
  },
  expandedContent: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  statsSection: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 16,
  },
  statsList: {
    flex: 1,
    marginRight: 16,
    gap: 8,
  },
  statRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  statDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 10,
  },
  statLabel: {
    flex: 1,
    fontSize: 14,
  },
  statValue: {
    fontSize: 16,
    fontWeight: "600",
    marginRight: 8,
  },
  statChevron: {
    fontSize: 16,
    opacity: 0.5,
  },
  ringCenter: {
    position: "absolute",
    alignItems: "center",
  },
  ringLabel: {
    fontSize: 10,
    opacity: 0.6,
  },
  ringPercent: {
    fontSize: 20,
    fontWeight: "bold",
  },
  dailyPractice: {
    marginTop: 8,
  },
  dailyPracticeTitle: {
    fontSize: 16,
    fontWeight: "600",
    marginBottom: 12,
  },
  practiceButtons: {
    flexDirection: "row",
    gap: 12,
  },
  practiceButton: {
    flex: 1,
  },
  emptyText: {
    textAlign: "center",
    opacity: 0.7,
  },
  vocabSection: {
    marginTop: 24,
  },
  sectionTitle: {
    marginBottom: 12,
  },
  vocabCard: {
    marginBottom: 12,
    padding: 0,
  },
  vocabOption: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
  },
  vocabOptionInfo: {
    flex: 1,
  },
  vocabOptionDesc: {
    fontSize: 12,
    opacity: 0.6,
    marginTop: 2,
  },
  jlptTitle: {
    fontSize: 14,
    opacity: 0.7,
    marginTop: 8,
    marginBottom: 8,
  },
  jlptSectionTitle: {
    marginTop: 16,
    marginBottom: 12,
  },
  vocabSectionTitle: {
    marginVertical: 12,
  },
  jlptRow: {
    flexDirection: "row",
    gap: 8,
  },
  jlptButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
  },
  jlptButtonText: {
    fontWeight: "600",
    fontSize: 14,
  },
});
