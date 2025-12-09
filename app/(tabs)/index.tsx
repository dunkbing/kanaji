import { useEffect, useMemo, useState } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  Text,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/components/themed-text";
import {
  useEffectiveColorScheme,
  useThemeColor,
} from "@/hooks/use-theme-color";
import { Colors } from "@/constants/theme";
import { Card, Button, ProgressBar } from "@/components/ui";
import {
  getAllLetterDecks,
  getTodayReviewCount,
  getReviewStreak,
  getAccuracy,
  getTotalReviewCount,
  getWeeklyReviewCounts,
  getLearningProgressStats,
  getWeekReviewCount,
  getMonthReviewCount,
} from "@/db";
import type { LetterDeck } from "@/types";
import type { LearningProgressStats } from "@/db";

export default function HomeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const colorScheme = useEffectiveColorScheme();
  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");
  const cardBgColor = useThemeColor(
    { light: "#F3F4F6", dark: "#1F2937" },
    "background",
  );
  const successColor = Colors[colorScheme].success;
  const pendingColor = "#FF9800";

  const [decks, setDecks] = useState<LetterDeck[]>([]);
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
  const [refreshing, setRefreshing] = useState(false);

  const loadData = async () => {
    try {
      const [
        deckList,
        total,
        today,
        streak,
        acc,
        weekCount,
        monthCount,
        weekly,
        progress,
      ] = await Promise.all([
        getAllLetterDecks(),
        getTotalReviewCount(),
        getTodayReviewCount(),
        getReviewStreak(),
        getAccuracy(),
        getWeekReviewCount(),
        getMonthReviewCount(),
        getWeeklyReviewCounts(),
        getLearningProgressStats(),
      ]);

      setDecks(deckList);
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
      console.error("Failed to load home data:", error);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  // Calculate daily progress (assuming goal of 50 reviews/day)
  const dailyGoal = 50;
  const dailyProgress = Math.min(stats.todayReviews / dailyGoal, 1);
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

  // Calculate achievements based on stats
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
    <View style={[styles.container, { backgroundColor }]}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <ThemedText type="title" style={styles.title}>
            {t("home.title")}
          </ThemedText>
          <ThemedText style={styles.subtitle}>{t("home.subtitle")}</ThemedText>
        </View>

        {/* Today's Progress */}
        <Card variant="elevated" style={styles.progressCard}>
          <ThemedText type="subtitle" style={styles.cardTitle}>
            {t("home.todayProgress")}
          </ThemedText>

          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <ThemedText
                type="title"
                style={[styles.statNumber, { color: tintColor }]}
              >
                {stats.todayReviews}
              </ThemedText>
              <ThemedText style={styles.statLabel}>
                {t("home.reviewsDue")}
              </ThemedText>
            </View>

            <View style={styles.statItem}>
              <ThemedText
                type="title"
                style={[styles.statNumber, { color: tintColor }]}
              >
                {stats.currentStreak}
              </ThemedText>
              <ThemedText style={styles.statLabel}>
                {t("home.streak")}
              </ThemedText>
            </View>

            <View style={styles.statItem}>
              <ThemedText
                type="title"
                style={[styles.statNumber, { color: tintColor }]}
              >
                {stats.accuracy.toFixed(0)}%
              </ThemedText>
              <ThemedText style={styles.statLabel}>
                {t("practice.accuracy")}
              </ThemedText>
            </View>
          </View>

          <ProgressBar
            progress={dailyProgress}
            height={10}
            style={styles.progressBar}
          />
          <ThemedText style={styles.progressText}>
            {stats.todayReviews} / {dailyGoal}{" "}
            {t("home.reviewsDue").toLowerCase()}
          </ThemedText>
        </Card>

        {/* Quick Actions */}
        <View style={styles.actionsRow}>
          <Button
            title={t("home.startPractice")}
            onPress={() => router.push("/(tabs)/practice")}
            variant="primary"
            size="large"
            style={styles.actionButton}
          />
        </View>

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
                {t("stats.weekReviews")}
              </ThemedText>
              <ThemedText
                type="title"
                style={[styles.statValue, { color: tintColor }]}
              >
                {stats.weekReviews}
              </ThemedText>
            </Card>

            <Card variant="elevated" style={styles.statCard}>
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

          <Card variant="outlined" style={styles.learningProgressCard}>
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

        {/* Decks Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <ThemedText type="subtitle">{t("decks.myDecks")}</ThemedText>
            <Button
              title={t("decks.createDeck")}
              onPress={() => router.push("/deck/create")}
              variant="outline"
              size="small"
            />
          </View>

          {decks.length === 0 ? (
            <Card variant="outlined">
              <ThemedText style={styles.emptyText}>
                {t("decks.emptyDeck")}
              </ThemedText>
            </Card>
          ) : (
            decks.slice(0, 5).map((deck) => (
              <Card
                key={deck.id}
                variant="outlined"
                style={styles.deckCard}
                onPress={() => router.push(`/deck/${deck.id}`)}
              >
                <View style={styles.deckRow}>
                  <ThemedText type="defaultSemiBold">{deck.name}</ThemedText>
                  <ThemedText style={styles.deckCount}>
                    {/* Character count would go here */}
                  </ThemedText>
                </View>
              </Card>
            ))
          )}
        </View>

        {/* Quick Practice Shortcuts */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("practice.title")}
          </ThemedText>

          <View style={styles.practiceGrid}>
            <Card
              variant="outlined"
              style={styles.practiceCard}
              onPress={() => router.push("/practice/writing")}
            >
              <Text style={styles.practiceIcon}>✏️</Text>
              <ThemedText type="defaultSemiBold">
                {t("practice.writing")}
              </ThemedText>
            </Card>

            <Card
              variant="outlined"
              style={styles.practiceCard}
              onPress={() => router.push("/practice/reading")}
            >
              <Text style={styles.practiceIcon}>📖</Text>
              <ThemedText type="defaultSemiBold">
                {t("practice.reading")}
              </ThemedText>
            </Card>
          </View>
        </View>
      </ScrollView>
    </View>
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
  header: {
    marginBottom: 24,
  },
  title: {
    fontSize: 32,
    fontWeight: "bold",
  },
  subtitle: {
    fontSize: 16,
    opacity: 0.7,
    marginTop: 4,
  },
  progressCard: {
    marginBottom: 16,
  },
  cardTitle: {
    marginBottom: 16,
  },
  statsRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    marginBottom: 16,
  },
  statItem: {
    alignItems: "center",
  },
  statNumber: {
    fontSize: 28,
    fontWeight: "bold",
  },
  statLabel: {
    fontSize: 12,
    opacity: 0.7,
    marginTop: 4,
  },
  progressBar: {
    marginBottom: 8,
  },
  progressText: {
    fontSize: 12,
    textAlign: "center",
    opacity: 0.7,
  },
  actionsRow: {
    marginBottom: 24,
  },
  actionButton: {
    width: "100%",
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
  deckCard: {
    marginBottom: 8,
  },
  deckRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  deckCount: {
    opacity: 0.7,
  },
  practiceGrid: {
    flexDirection: "row",
    gap: 12,
  },
  practiceCard: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 20,
  },
  practiceIcon: {
    fontSize: 32,
    marginBottom: 8,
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
