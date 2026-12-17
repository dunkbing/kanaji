import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";
import { useTranslation } from "react-i18next";

import { BugReportModal } from "@/components/bug-report-modal";
import { ThemedText } from "@/components/themed-text";
import { Card, Button } from "@/components/ui";
import { IconSymbol } from "@/components/ui/icon-symbol";
import {
  useColors,
  useEffectiveColorScheme,
  useThemeColor,
} from "@/hooks/use-theme-color";
import {
  FLAVOR_SCALES,
  type Flavor,
  type ThemeColors,
} from "@/constants/theme";
import { useAppStore } from "@/store";
import { localDay } from "@/lib/time";

// Hero art: accent gradient with two hills (mockups/ui-proposal.html, after Heo's home).
// Matcha's dark art is hand-tuned; other schemes derive it from their scale.
const artFor = (
  flavor: Flavor,
  scheme: "light" | "dark",
  colors: ThemeColors,
) => {
  const b = FLAVOR_SCALES[flavor];
  if (scheme === "light")
    return { top: b[100], bottom: b[200], hill: b[300], hill2: b[400] };
  if (flavor === "matcha")
    return {
      top: "#1F2B1A",
      bottom: "#2B3F22",
      hill: "#2F4A24",
      hill2: "#3B6D25",
    };
  return {
    top: colors.surfaceVariant,
    bottom: colors.border,
    hill: b[700],
    hill2: b[600],
  };
};

// Dark text on the mango day circles (white is under 3:1)
const DONE_TEXT = "#3A2A0A";

// Same greeting in every UI language: it's a Japanese app
const greeting = (hour: number) =>
  hour < 11 ? "おはよう!" : hour < 18 ? "こんにちは!" : "こんばんは!";

/** Monday..Sunday of the current week. */
const thisWeek = (now: Date) => {
  const monday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - ((now.getDay() + 6) % 7),
  );
  return Array.from(
    { length: 7 },
    (_, i) =>
      new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i),
  );
};

// Daily goal ring drawn around the 字 seal
const RING_SIZE = 116;
const RING_STROKE = 8;
const RING_R = (RING_SIZE - RING_STROKE) / 2;
const RING_LENGTH = 2 * Math.PI * RING_R;

export function HomeHero({
  dueCount,
  todayReviews,
  dailyGoal,
  streak,
  accuracy,
  activity,
  startCount,
  reviewCount,
  onStart,
  continueTitle,
  onContinue,
  onLearnNew,
  loading,
  onSettings,
}: {
  dueCount: number;
  todayReviews: number;
  /** Reviews per day the goal ring fills up to */
  dailyGoal: number;
  streak: number;
  accuracy: number;
  /** Reviews per local day ("YYYY-MM-DD") */
  activity: Map<string, number>;
  /** Characters in today's session; 0 hides the Start button */
  startCount: number;
  /** Mastered cards added to today's session for review */
  reviewCount: number;
  onStart: () => void;
  /** Beginner path: next lesson, shown when nothing is due */
  continueTitle?: string;
  onContinue?: () => void;
  /** Opens a deck with new cards; shown when nothing is due */
  onLearnNew?: () => void;
  /** Data not loaded yet: keep the button's space, show nothing */
  loading?: boolean;
  onSettings: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [showBugReport, setShowBugReport] = useState(false);
  const scheme = useEffectiveColorScheme();
  const colors = useColors();
  const flavor = useAppStore((s) => s.flavor);
  const art = artFor(flavor, scheme, colors);
  const surface = useThemeColor({}, "surface");
  const muted = useThemeColor({}, "muted");
  const learning = useThemeColor({}, "srsLearning");
  const sunken = useThemeColor({}, "cardBackground");
  const placeholder = useThemeColor({}, "placeholder");

  const now = new Date();
  const today = localDay(now);
  const week = thisWeek(now);
  const practiced = week.filter(
    (d) => (activity.get(localDay(d)) ?? 0) > 0,
  ).length;
  const chipBg =
    scheme === "dark" ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.7)";
  const goalDone = Math.min(todayReviews / Math.max(dailyGoal, 1), 1);

  return (
    <View>
      <View style={styles.hero}>
        <Svg
          style={StyleSheet.absoluteFill}
          viewBox="0 0 350 300"
          preserveAspectRatio="none"
        >
          <Defs>
            <LinearGradient id="sky" x1="0" y1="0" x2="0.4" y2="1">
              <Stop offset="0" stopColor={art.top} />
              <Stop offset="1" stopColor={art.bottom} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="350" height="300" fill="url(#sky)" />
          <Path d="M0 200 Q90 140 180 180 T350 160 V300 H0z" fill={art.hill} />
          <Path
            d="M0 245 Q110 195 210 235 T350 220 V300 H0z"
            fill={art.hill2}
            opacity={0.75}
          />
        </Svg>

        <View style={styles.top}>
          <View>
            <ThemedText style={[styles.date, { color: muted }]}>
              {now.toLocaleDateString(i18n.language, {
                weekday: "long",
                month: "long",
                day: "numeric",
              })}
            </ThemedText>
            <ThemedText style={styles.greeting}>
              {greeting(now.getHours())}
            </ThemedText>
          </View>
          <View style={styles.iconRow}>
            <Pressable
              onPress={() => setShowBugReport(true)}
              accessibilityRole="button"
              accessibilityLabel={t("bugReport.title")}
              style={({ pressed }) => [
                styles.iconButton,
                { backgroundColor: chipBg },
                pressed && { opacity: 0.7 },
              ]}
            >
              <IconSymbol name="ladybug.fill" size={20} color={muted} />
            </Pressable>
            <Pressable
              onPress={onSettings}
              accessibilityRole="button"
              accessibilityLabel={t("settings.title")}
              style={({ pressed }) => [
                styles.iconButton,
                { backgroundColor: chipBg },
                pressed && { opacity: 0.7 },
              ]}
            >
              <IconSymbol name="gearshape.fill" size={20} color={muted} />
            </Pressable>
          </View>
        </View>

        <View
          style={styles.ring}
          accessible
          accessibilityLabel={t("home.dailyGoal", {
            done: todayReviews,
            goal: dailyGoal,
          })}
        >
          <Svg width={RING_SIZE} height={RING_SIZE}>
            <Circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_R}
              stroke={chipBg}
              strokeWidth={RING_STROKE}
              fill="none"
            />
            {goalDone > 0 && (
              <Circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_R}
                stroke={learning}
                strokeWidth={RING_STROKE}
                strokeLinecap="round"
                strokeDasharray={`${RING_LENGTH} ${RING_LENGTH}`}
                strokeDashoffset={RING_LENGTH * (1 - goalDone)}
                fill="none"
                transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
              />
            )}
          </Svg>
        </View>
        <View style={[styles.seal, { backgroundColor: surface }]}>
          <ThemedText
            style={[
              styles.sealText,
              {
                color:
                  scheme === "light"
                    ? colors.accentText
                    : FLAVOR_SCALES[flavor][400],
              },
            ]}
          >
            字
          </ThemedText>
        </View>

        <View style={styles.main}>
          <ThemedText style={[styles.label, { color: muted }]}>
            {t("home.todayPlanDue")}
          </ThemedText>
          <ThemedText style={styles.big}>{dueCount}</ThemedText>
          <View style={styles.chips}>
            <ThemedText style={[styles.chip, { backgroundColor: chipBg }]}>
              🔥 {t("widget.streakCount").replace("{streak}", String(streak))}
            </ThemedText>
            <ThemedText style={[styles.chip, { backgroundColor: chipBg }]}>
              ✓ {todayReviews}/{dailyGoal}
            </ThemedText>
            <ThemedText style={[styles.chip, { backgroundColor: chipBg }]}>
              🎯 {accuracy.toFixed(0)}%
            </ThemedText>
          </View>
        </View>
      </View>

      <Card style={styles.week}>
        <View style={styles.weekHeader}>
          <ThemedText style={[styles.weekLabel, { color: muted }]}>
            {t("home.thisWeek")}
          </ThemedText>
          <ThemedText style={styles.weekCount}>{practiced}/7</ThemedText>
        </View>
        <View style={styles.days}>
          <View style={[styles.track, { backgroundColor: sunken }]} />
          {week.map((d) => {
            const key = localDay(d);
            const done = (activity.get(key) ?? 0) > 0;
            const isToday = key === today;
            return (
              <View
                key={key}
                style={[
                  styles.day,
                  {
                    backgroundColor: done
                      ? learning
                      : isToday
                        ? surface
                        : sunken,
                  },
                  isToday &&
                    !done && { borderWidth: 2.5, borderColor: learning },
                ]}
              >
                <ThemedText
                  style={[
                    styles.dayText,
                    {
                      color: done
                        ? DONE_TEXT
                        : isToday
                          ? learning
                          : placeholder,
                    },
                  ]}
                >
                  {d.toLocaleDateString(i18n.language, { weekday: "narrow" })}
                </ThemedText>
              </View>
            );
          })}
        </View>
        {loading ? (
          <View style={styles.hidden} pointerEvents="none">
            <Button title=" " onPress={onStart} size="large" />
          </View>
        ) : onContinue && dueCount === 0 ? (
          <Button
            title={continueTitle ?? ""}
            onPress={onContinue}
            size="large"
          />
        ) : startCount > 0 ? (
          <Button
            title={
              reviewCount > 0
                ? t("home.startPlan", { due: dueCount, review: reviewCount })
                : t("home.todayPlanStart")
            }
            onPress={onStart}
            size="large"
          />
        ) : onLearnNew ? (
          <Button
            title={t("home.learnNew")}
            onPress={onLearnNew}
            size="large"
          />
        ) : (
          <ThemedText style={[styles.allDone, { color: muted }]}>
            {t("home.allDone")}
          </ThemedText>
        )}
      </Card>
      <BugReportModal
        visible={showBugReport}
        onClose={() => setShowBugReport(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: { opacity: 0 },
  hero: {
    height: 290,
    borderRadius: 30,
    overflow: "hidden",
    paddingHorizontal: 22,
    paddingTop: 20,
  },
  top: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  date: { fontSize: 14, fontWeight: "700" },
  greeting: { fontSize: 28, lineHeight: 36, fontWeight: "600" },
  iconRow: { flexDirection: "row", gap: 8 },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  seal: {
    position: "absolute",
    right: 22,
    top: 86,
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: "center",
    justifyContent: "center",
    transform: [{ rotate: "-8deg" }],
    boxShadow: "0px 4px 0px rgba(60, 80, 40, 0.18)",
  },
  ring: {
    position: "absolute",
    right: 22 - (RING_SIZE - 96) / 2,
    top: 86 - (RING_SIZE - 96) / 2,
  },
  sealText: { fontSize: 60, lineHeight: 72, fontWeight: "600" },
  main: { position: "absolute", left: 22, bottom: 52 },
  label: { fontSize: 14, fontWeight: "700" },
  big: { fontSize: 52, lineHeight: 58, fontWeight: "800" },
  chips: { flexDirection: "row", gap: 6, marginTop: 6 },
  chip: {
    fontSize: 13,
    fontWeight: "800",
    borderRadius: 12,
    overflow: "hidden",
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  week: { marginTop: -40, marginHorizontal: 8, marginBottom: 24, gap: 14 },
  weekHeader: { flexDirection: "row", justifyContent: "space-between" },
  weekLabel: { fontSize: 14, fontWeight: "700" },
  weekCount: { fontSize: 14, fontWeight: "800" },
  days: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  track: {
    position: "absolute",
    left: 14,
    right: 14,
    height: 4,
    borderRadius: 2,
  },
  day: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  dayText: { fontSize: 12, fontWeight: "800" },
  allDone: {
    textAlign: "center",
    fontSize: 15,
    fontWeight: "700",
    paddingVertical: 6,
  },
});
