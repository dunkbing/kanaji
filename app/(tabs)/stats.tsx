import { useEffect, useState, useMemo } from "react";
import { StyleSheet, ScrollView, View, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { Card, ProgressBar } from "@/components/ui";
import { Colors } from "@/constants/theme";
import {
  useEffectiveColorScheme,
  useThemeColor,
} from "@/hooks/use-theme-color";
import {
  getTotalReviewCount,
  getTodayReviewCount,
  getReviewStreak,
  getAccuracy,
  getWeeklyReviewCounts,
  getWeekReviewCount,
  getMonthReviewCount,
  getLearningProgressStats,
  type LearningProgressStats,
} from "@/db";

export default function StatsScreen() {
  const { t } = useTranslation();
  const colorScheme = useEffectiveColorScheme();
  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");
  const cardBgColor = useThemeColor(
    { light: "#F3F4F6", dark: "#1F2937" },
    "background",
  );
  const successColor = Colors[colorScheme].success;
  const pendingColor = colorScheme === "dark" ? "#FF9800" : "#FF9800";

  const [stats, setStats] = useState({
    totalReviews: 0,
    todayReviews: 0,
    currentStreak: 0,
    accuracy: 0,
    weekReviews: 0,
    monthReviews: 0,
  });
  const [weeklyData, setWeeklyData] = useState<number[]>([0, 0, 0, 0, 0, 0, 0]);
  const [learningProgress, setLearningProgress] =
    useState<LearningProgressStats>({
      mastered: 0,
      learning: 0,
      newCount: 0,
      total: 0,
    });

  useEffect(() => {
    loadStats();
  }, []);

  const loadStats = async () => {
    try {
      const [
        total,
        today,
        streak,
        acc,
        weekCount,
        monthCount,
        weekly,
        progress,
      ] = await Promise.all([
        getTotalReviewCount(),
        getTodayReviewCount(),
        getReviewStreak(),
        getAccuracy(),
        getWeekReviewCount(),
        getMonthReviewCount(),
        getWeeklyReviewCounts(),
        getLearningProgressStats(),
      ]);

      setStats({
        totalReviews: total,
        todayReviews: today,
        currentStreak: streak,
        accuracy: acc,
        weekReviews: weekCount,
        monthReviews: monthCount,
      });
      setWeeklyData(weekly);
      setLearningProgress(progress);
    } catch (error) {
      console.error("Failed to load stats:", error);
    }
  };

  const maxWeekly = Math.max(...weeklyData, 1);

  // Generate day labels for the last 7 days
  const dayLabels = useMemo(() => {
    const days = ["S", "M", "T", "W", "T", "F", "S"];
    const labels: string[] = [];
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const date = new Date(today);
      date.setDate(today.getDate() - i);
      labels.push(days[date.getDay()]);
    }
    return labels;
  }, []);

  // Calculate progress percentages
  const progressTotal = learningProgress.total || 1;
  const masteredProgress = learningProgress.mastered / progressTotal;
  const learningProgressValue = learningProgress.learning / progressTotal;
  const newProgress = learningProgress.newCount / progressTotal;

  // Calculate achievements based on real stats
  const achievements = useMemo(
    () => [
      {
        icon: "🔥",
        title: t("stats.achievement7Day"),
        unlocked: stats.currentStreak >= 7,
      },
      {
        icon: "📚",
        title: t("stats.achievement100Reviews"),
        unlocked: stats.totalReviews >= 100,
      },
      {
        icon: "⭐",
        title: t("stats.achievementFirstKanji"),
        unlocked: learningProgress.mastered >= 1,
      },
      {
        icon: "🏆",
        title: t("stats.achievement30Day"),
        unlocked: stats.currentStreak >= 30,
      },
      {
        icon: "🎯",
        title: t("stats.achievement90Accuracy"),
        unlocked: stats.accuracy >= 90,
      },
    ],
    [stats, learningProgress, t],
  );

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor }]}
      edges={["top"]}
    >
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
      >
        {/* Overview Stats */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("stats.overview")}
          </ThemedText>

          <View style={styles.statsGrid}>
            <Card variant="elevated" style={styles.statCard}>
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

            <Card variant="elevated" style={styles.statCard}>
              <ThemedText style={styles.statLabel}>
                {t("stats.todayReviews")}
              </ThemedText>
              <ThemedText
                type="title"
                style={[styles.statValue, { color: tintColor }]}
              >
                {stats.todayReviews}
              </ThemedText>
            </Card>

            <Card variant="elevated" style={styles.statCard}>
              <ThemedText style={styles.statLabel}>
                {t("stats.currentStreak")}
              </ThemedText>
              <ThemedText
                type="title"
                style={[styles.statValue, { color: tintColor }]}
              >
                {stats.currentStreak} {t("stats.days")}
              </ThemedText>
            </Card>

            <Card variant="elevated" style={styles.statCard}>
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

        {/* Weekly Progress Chart */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("stats.weekReviews")}
          </ThemedText>

          <Card variant="outlined" style={styles.chartCard}>
            <View style={styles.barChart}>
              {dayLabels.map((day, index) => (
                <View key={`${day}-${index}`} style={styles.barContainer}>
                  <View style={styles.barWrapper}>
                    <View
                      style={[
                        styles.bar,
                        {
                          height: `${(weeklyData[index] / maxWeekly) * 100}%`,
                          backgroundColor:
                            index === 6 ? tintColor : cardBgColor,
                        },
                      ]}
                    />
                  </View>
                  <ThemedText style={styles.barLabel}>{day}</ThemedText>
                </View>
              ))}
            </View>
          </Card>
        </View>

        {/* Learning Progress */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("stats.learningProgress")}
          </ThemedText>

          <Card variant="outlined" style={styles.progressCard}>
            <View style={styles.progressItem}>
              <View style={styles.progressHeader}>
                <ThemedText>{t("stats.masteredKanji")}</ThemedText>
                <ThemedText style={styles.progressValue}>
                  {learningProgress.mastered}
                </ThemedText>
              </View>
              <ProgressBar progress={masteredProgress} color={successColor} />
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
              <ProgressBar progress={newProgress} color="#9E9E9E" />
            </View>
          </Card>
        </View>

        {/* Achievements */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("stats.achievements")}
          </ThemedText>

          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.achievementsRow}>
              {achievements.map((achievement, index) => (
                <Card
                  key={index}
                  variant="outlined"
                  style={[
                    styles.achievementCard,
                    !achievement.unlocked
                      ? styles.lockedAchievement
                      : undefined,
                  ]}
                >
                  <Text style={styles.achievementIcon}>{achievement.icon}</Text>
                  <ThemedText style={styles.achievementTitle}>
                    {achievement.title}
                  </ThemedText>
                </Card>
              ))}
            </View>
          </ScrollView>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 100,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    marginBottom: 12,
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
  statLabel: {
    fontSize: 12,
    opacity: 0.7,
    marginBottom: 4,
  },
  statValue: {
    fontSize: 24,
    fontWeight: "bold",
  },
  chartCard: {
    padding: 16,
  },
  barChart: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    height: 120,
  },
  barContainer: {
    flex: 1,
    alignItems: "center",
  },
  barWrapper: {
    width: 24,
    height: 100,
    justifyContent: "flex-end",
  },
  bar: {
    width: "100%",
    borderRadius: 4,
    minHeight: 4,
  },
  barLabel: {
    fontSize: 10,
    marginTop: 4,
    opacity: 0.7,
  },
  progressCard: {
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
  achievementsRow: {
    flexDirection: "row",
    gap: 12,
    paddingRight: 16,
  },
  achievementCard: {
    width: 100,
    alignItems: "center",
    paddingVertical: 16,
  },
  lockedAchievement: {
    opacity: 0.5,
  },
  achievementIcon: {
    fontSize: 32,
    marginBottom: 8,
  },
  achievementTitle: {
    fontSize: 11,
    textAlign: "center",
  },
});
