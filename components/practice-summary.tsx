import React, { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { StyleSheet, View, Pressable, ScrollView } from "react-native";
import { Text } from "@/components/app-text";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import Svg, { Circle, Path } from "react-native-svg";

import { ThemedText } from "@/components/themed-text";
import { FuriganaText } from "@/components/furigana-text";
import { Button } from "@/components/ui";
import {
  useThemeColor,
  useEffectiveColorScheme,
} from "@/hooks/use-theme-color";
import { Colors } from "@/constants/theme";
import { formatInterval } from "@/lib/fsrs";
import type { FsrsCard } from "@/types";
import type { FuriganaSegment } from "@/db";
import { useAppStore } from "@/store";
import {
  formatTime,
  requestNotificationPermissions,
  scheduleDailyReminder,
} from "@/lib/notifications";
import { track } from "@/lib/analytics";

const REMINDER_PROMPTED_KEY = "reminder_prompted";

/** Offered once, after a finished session, to anyone without the daily reminder. */
function ReminderPrompt() {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  const {
    notificationsEnabled,
    reminderHour,
    reminderMinute,
    setNotificationsEnabled,
  } = useAppStore();
  const surface = useThemeColor({}, "accentSoft");
  const muted = useThemeColor({}, "muted");

  useEffect(() => {
    if (notificationsEnabled) return;
    void AsyncStorage.getItem(REMINDER_PROMPTED_KEY).then((v) =>
      setVisible(v !== "true"),
    );
    // Only on mount: turning reminders on below must not re-run this
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!visible) return null;

  const answer = async (yes: boolean) => {
    setVisible(false);
    await AsyncStorage.setItem(REMINDER_PROMPTED_KEY, "true");
    track("reminder_prompt", { answer: yes ? "yes" : "no" });
    if (!yes || !(await requestNotificationPermissions())) return;
    setNotificationsEnabled(true);
    await scheduleDailyReminder(
      reminderHour,
      reminderMinute,
      t("settings.notificationTitle"),
      t("settings.notificationBody"),
    );
  };

  return (
    <View style={[styles.reminder, { backgroundColor: surface }]}>
      <ThemedText style={styles.reminderTitle}>
        {t("onboarding.reminderTitle")}
      </ThemedText>
      <ThemedText style={{ color: muted }}>
        {t("onboarding.reminderBody", {
          time: formatTime(reminderHour, reminderMinute),
        })}
      </ThemedText>
      <View style={styles.reminderButtons}>
        <Button
          title={t("onboarding.reminderNo")}
          onPress={() => answer(false)}
          variant="ghost"
          style={{ flex: 1 }}
        />
        <Button
          title={t("onboarding.reminderYes")}
          onPress={() => answer(true)}
          variant="primary"
          style={{ flex: 1 }}
        />
      </View>
    </View>
  );
}

export interface SessionResultItem {
  key: string; // character or vocab key
  displayText: string; // character or expression to display
  furigana?: FuriganaSegment[]; // optional furigana for vocab
  card: FsrsCard | null;
  mistakes: number;
  totalStrokes?: number; // total strokes for accuracy calculation (writing practice)
  duration: number; // ms
}

interface PracticeSummaryProps {
  results: SessionResultItem[];
  totalDuration: number; // ms
  onClose: () => void;
  onItemPress?: (item: SessionResultItem) => void;
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}

function getGradeLabel(accuracy: number): string {
  if (accuracy >= 90) return "A";
  if (accuracy >= 80) return "B";
  if (accuracy >= 70) return "C";
  if (accuracy >= 60) return "D";
  return "F";
}

function GradeCircle({
  accuracy,
  size = 48,
}: {
  accuracy: number;
  size?: number;
}) {
  const colorScheme = useEffectiveColorScheme();
  const strokeWidth = 4;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = accuracy / 100;
  const strokeDashoffset = circumference * (1 - progress);

  const gradeColor =
    accuracy >= 70
      ? Colors[colorScheme].success
      : accuracy >= 50
        ? Colors[colorScheme].srsDue
        : Colors[colorScheme].error;

  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={Colors[colorScheme].divider}
          strokeWidth={strokeWidth}
          fill="transparent"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={gradeColor}
          strokeWidth={strokeWidth}
          fill="transparent"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          rotation="-90"
          origin={`${size / 2}, ${size / 2}`}
        />
      </Svg>
      <Text style={[styles.gradeText, { color: gradeColor }]}>
        {getGradeLabel(accuracy)}
      </Text>
    </View>
  );
}

function ChartIcon({ color }: { color: string }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 3v18h18M7 16l4-4 4 4 6-6"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function PracticeSummary({
  results,
  totalDuration,
  onClose,
  onItemPress,
}: PracticeSummaryProps) {
  const { t } = useTranslation();
  const colorScheme = useEffectiveColorScheme();
  const backgroundColor = useThemeColor({}, "background");
  const borderColor = useThemeColor({}, "divider");
  const mutedColor = useThemeColor({}, "muted");
  const router = useRouter();

  const stats = (() => {
    const totalCards = results.length;
    const totalMistakes = results.reduce((acc, r) => acc + r.mistakes, 0);

    // Check if we have stroke data (writing practice)
    const hasStrokeData = results.some(
      (r) => r.totalStrokes !== undefined && r.totalStrokes > 0,
    );

    let accuracy: number;
    if (hasStrokeData) {
      // Stroke-based accuracy: (totalStrokes - totalMistakes) / totalStrokes
      const totalStrokes = results.reduce(
        (acc, r) => acc + (r.totalStrokes || 0),
        0,
      );
      const correctStrokes = Math.max(0, totalStrokes - totalMistakes);
      accuracy =
        totalStrokes > 0
          ? Math.round((correctStrokes / totalStrokes) * 100)
          : 0;
    } else {
      // Card-based accuracy: cards with no mistakes / total cards
      const correctCards = results.filter((r) => r.mistakes === 0).length;
      accuracy =
        totalCards > 0 ? Math.round((correctCards / totalCards) * 100) : 0;
    }

    return {
      totalCards,
      accuracy,
      totalMistakes,
      hasStrokeData,
    };
  })();

  const handleItemPress = (item: SessionResultItem) => {
    if (onItemPress) {
      onItemPress(item);
    } else if (item.key.startsWith("vocab_")) {
      // Navigate to vocab detail if available
    } else {
      // Navigate to kanji detail
      router.push(`/kanji/${encodeURIComponent(item.displayText)}`);
    }
  };

  const getNextReviewText = (card: FsrsCard | null): string => {
    if (!card || !card.lastReview) return t("practice.neverReviewed");

    return formatInterval(card.interval);
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor }]}>
      {/* Header Stats */}
      <View style={[styles.statsHeader, { borderBottomColor: borderColor }]}>
        <View style={styles.statColumn}>
          <ThemedText style={[styles.statLabel, { color: mutedColor }]}>
            {t("summary.timeSpent")}
          </ThemedText>
          <ThemedText style={styles.statValue}>
            {formatDuration(totalDuration)}
          </ThemedText>
        </View>
        <View style={styles.statColumn}>
          <ThemedText style={[styles.statLabel, { color: mutedColor }]}>
            {t("summary.cardsReviewed")}
          </ThemedText>
          <ThemedText style={styles.statValue}>{stats.totalCards}</ThemedText>
        </View>
        <View style={styles.statColumn}>
          <ThemedText style={[styles.statLabel, { color: mutedColor }]}>
            {t("practice.accuracy")}
          </ThemedText>
          <ThemedText style={styles.statValue}>{stats.accuracy}%</ThemedText>
        </View>
        <GradeCircle accuracy={stats.accuracy} />
      </View>

      {/* Results List */}
      <ScrollView
        style={styles.resultsList}
        contentContainerStyle={styles.resultsContent}
      >
        {results.map((item, index) => (
          <Pressable
            key={`${item.key}-${index}`}
            style={({ pressed }) => [
              styles.resultItem,
              { borderBottomColor: borderColor },
              pressed && { opacity: 0.7 },
            ]}
            onPress={() => handleItemPress(item)}
          >
            <View style={styles.resultIndex}>
              <ThemedText style={[styles.indexText, { color: mutedColor }]}>
                {index + 1}
              </ThemedText>
            </View>
            <View style={styles.resultContent}>
              {item.furigana ? (
                <FuriganaText
                  furigana={item.furigana}
                  textSize={28}
                  annotationSize={12}
                />
              ) : (
                <ThemedText style={styles.characterText}>
                  {item.displayText}
                </ThemedText>
              )}
              <View style={styles.resultStats}>
                <ChartIcon color={mutedColor} />
                <ThemedText style={[styles.reviewText, { color: mutedColor }]}>
                  {t("summary.totalReviews")} {item.card?.repeats || 1} ·{" "}
                  {t("summary.nextReview")} {getNextReviewText(item.card)}
                </ThemedText>
              </View>
            </View>
            <View style={styles.chevron}>
              <Text style={{ color: mutedColor, fontSize: 20 }}>›</Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>

      {/* SRS Status Legend */}
      <View style={[styles.legendContainer, { borderTopColor: borderColor }]}>
        <View style={styles.legendItem}>
          <View
            style={[
              styles.legendDot,
              { backgroundColor: Colors[colorScheme].srsNew },
            ]}
          />
          <ThemedText style={[styles.legendText, { color: mutedColor }]}>
            {results.filter((r) => !r.card || r.card.status === "new").length}
          </ThemedText>
        </View>
        <View style={styles.legendItem}>
          <View
            style={[
              styles.legendDot,
              { backgroundColor: Colors[colorScheme].srsLearning },
            ]}
          />
          <ThemedText style={[styles.legendText, { color: mutedColor }]}>
            {
              results.filter(
                (r) =>
                  r.card?.status === "learning" ||
                  r.card?.status === "relearning",
              ).length
            }
          </ThemedText>
        </View>
        <View style={styles.legendItem}>
          <View
            style={[
              styles.legendDot,
              { backgroundColor: Colors[colorScheme].srsMastered },
            ]}
          />
          <ThemedText style={[styles.legendText, { color: mutedColor }]}>
            {results.filter((r) => r.card?.status === "review").length}
          </ThemedText>
        </View>
      </View>

      {/* Close Button */}
      <View style={styles.footer}>
        <ReminderPrompt />
        <Button
          title={t("common.done")}
          onPress={onClose}
          variant="primary"
          size="large"
          style={styles.closeButton}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  statsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingVertical: 24,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  statColumn: {
    alignItems: "center",
  },
  statLabel: {
    fontSize: 12,
    marginBottom: 4,
  },
  statValue: {
    fontSize: 24,
    // ThemedText's default lineHeight (24) clips the top of 24pt digits on iOS
    lineHeight: 32,
    fontWeight: "700",
  },
  gradeText: {
    fontSize: 20,
    fontWeight: "700",
  },
  resultsList: {
    flex: 1,
  },
  resultsContent: {
    paddingBottom: 16,
  },
  resultItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 16,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  resultIndex: {
    width: 32,
    alignItems: "center",
  },
  indexText: {
    fontSize: 14,
  },
  resultContent: {
    flex: 1,
    marginLeft: 8,
  },
  characterText: {
    fontSize: 28,
    // ThemedText's default lineHeight (24) is shorter than the glyph and clips its top on iOS
    lineHeight: 36,
    fontWeight: "500",
  },
  resultStats: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
    gap: 6,
  },
  reviewText: {
    fontSize: 12,
  },
  chevron: {
    paddingLeft: 12,
  },
  legendContainer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 24,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendText: {
    fontSize: 14,
  },
  footer: {
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  reminder: { borderRadius: 16, padding: 16, marginBottom: 12, gap: 4 },
  reminderTitle: { fontWeight: "700", fontSize: 16 },
  reminderButtons: { flexDirection: "row", gap: 10, marginTop: 8 },
  closeButton: {
    width: "100%",
  },
});
