import { useEffect, useState, useCallback } from "react";
import { StyleSheet, ScrollView, View, Text } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Card } from "@/components/ui";
import { getAllLetterDecks, getLetterDeckCharacterCount } from "@/db";
import type { LetterDeck } from "@/types";

interface DeckWithCount extends LetterDeck {
  characterCount: number;
}

export default function PracticeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const backgroundColor = useThemeColor({}, "background");

  const [decks, setDecks] = useState<DeckWithCount[]>([]);

  const loadDecks = useCallback(async () => {
    try {
      const deckList = await getAllLetterDecks();
      const decksWithCount = await Promise.all(
        deckList.map(async (deck) => ({
          ...deck,
          characterCount: await getLetterDeckCharacterCount(deck.id),
        })),
      );
      setDecks(decksWithCount);
    } catch (error) {
      console.error("Failed to load decks:", error);
    }
  }, []);

  useEffect(() => {
    loadDecks();
  }, [loadDecks]);

  // Navigate to group selection screen for practice
  const handleDeckPress = (deckId: number) => {
    router.push(`/practice/deck/${deckId}`);
  };

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor }]}
      edges={["top"]}
    >
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
      >
        {/* Deck Selection */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("practice.selectDeck")}
          </ThemedText>

          {decks.map((deck) => (
            <Card
              key={deck.id}
              variant="outlined"
              style={styles.deckCard}
              onPress={() => handleDeckPress(deck.id)}
            >
              <View style={styles.deckRow}>
                <View>
                  <ThemedText type="defaultSemiBold">{deck.name}</ThemedText>
                  <ThemedText style={styles.deckCount}>
                    {deck.characterCount} {t("decks.characters").toLowerCase()}
                  </ThemedText>
                </View>
                <Text style={styles.chevron}>›</Text>
              </View>
            </Card>
          ))}
        </View>

        {/* Quick Start Options */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            Quick Start
          </ThemedText>

          <View style={styles.quickStartGrid}>
            {[
              { name: "Hiragana", icon: "あ" },
              { name: "Katakana", icon: "ア" },
              { name: "JLPT N5", icon: "日" },
              { name: "JLPT N4", icon: "語" },
            ].map((item) => {
              const deck = decks.find((d) => d.name === item.name);

              return (
                <Card
                  key={item.name}
                  variant="outlined"
                  style={styles.quickStartCard}
                  onPress={() => deck && handleDeckPress(deck.id)}
                >
                  <Text style={styles.quickStartIcon}>{item.icon}</Text>
                  <ThemedText style={styles.quickStartName}>
                    {item.name}
                  </ThemedText>
                  <ThemedText style={styles.quickStartCount}>
                    {deck?.characterCount ?? 0} chars
                  </ThemedText>
                </Card>
              );
            })}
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
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    marginBottom: 12,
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
    fontSize: 12,
    opacity: 0.7,
    marginTop: 2,
  },
  chevron: {
    fontSize: 24,
    opacity: 0.5,
  },
  quickStartGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  quickStartCard: {
    width: "47%",
    alignItems: "center",
    paddingVertical: 16,
  },
  quickStartIcon: {
    fontSize: 32,
    marginBottom: 4,
  },
  quickStartName: {
    fontSize: 12,
    fontWeight: "600",
  },
  quickStartCount: {
    fontSize: 10,
    opacity: 0.6,
    marginTop: 2,
  },
});
