import { useEffect, useState } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  Text,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Card, Button, ProgressBar } from "@/components/ui";
import {
  getAllLetterDecks,
  getTodayReviewCount,
  getReviewStreak,
  getAccuracy,
} from "@/db";
import type { LetterDeck } from "@/types";

export default function HomeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");

  const [decks, setDecks] = useState<LetterDeck[]>([]);
  const [todayReviews, setTodayReviews] = useState(0);
  const [streak, setStreak] = useState(0);
  const [accuracy, setAccuracy] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = async () => {
    try {
      const [deckList, reviews, currentStreak, acc] = await Promise.all([
        getAllLetterDecks(),
        getTodayReviewCount(),
        getReviewStreak(),
        getAccuracy(),
      ]);
      setDecks(deckList);
      setTodayReviews(reviews);
      setStreak(currentStreak);
      setAccuracy(acc);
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
  const dailyProgress = Math.min(todayReviews / dailyGoal, 1);

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor }]}
      edges={["top"]}
    >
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
                {todayReviews}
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
                {streak}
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
                {accuracy.toFixed(0)}%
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
            {todayReviews} / {dailyGoal} {t("home.reviewsDue").toLowerCase()}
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
});
