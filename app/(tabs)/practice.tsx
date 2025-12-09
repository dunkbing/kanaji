import { useEffect, useState, useCallback } from "react";
import { StyleSheet, ScrollView, View, Text } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Card, Button } from "@/components/ui";
import { getAllLetterDecks, getLetterDeckCharacterCount } from "@/db";
import type { LetterDeck } from "@/types";

interface DeckWithCount extends LetterDeck {
  characterCount: number;
}

export default function PracticeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");

  const [decks, setDecks] = useState<DeckWithCount[]>([]);
  const [selectedDeckId, setSelectedDeckId] = useState<number | null>(null);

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

  const startWritingPractice = () => {
    if (selectedDeckId) {
      router.push(`/practice/writing?deckId=${selectedDeckId}`);
    }
  };

  const startReadingPractice = () => {
    if (selectedDeckId) {
      router.push(`/practice/reading?deckId=${selectedDeckId}`);
    }
  };

  // Navigate to deck detail page
  const handleDeckPress = (deckId: number) => {
    router.push(`/deck/${deckId}`);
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
        {/* Practice Type Selection */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("practice.selectDeck")}
          </ThemedText>

          {decks.map((deck) => (
            <Card
              key={deck.id}
              variant={selectedDeckId === deck.id ? "elevated" : "outlined"}
              style={[
                styles.deckCard,
                selectedDeckId === deck.id
                  ? { borderColor: tintColor, borderWidth: 2 }
                  : undefined,
              ]}
              onPress={() => setSelectedDeckId(deck.id)}
            >
              <View style={styles.deckRow}>
                <View>
                  <ThemedText type="defaultSemiBold">{deck.name}</ThemedText>
                  <ThemedText style={styles.deckCount}>
                    {deck.characterCount} {t("decks.characters").toLowerCase()}
                  </ThemedText>
                </View>
                {selectedDeckId === deck.id && (
                  <Text style={styles.checkmark}>✓</Text>
                )}
              </View>
            </Card>
          ))}
        </View>

        {/* Practice Types */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("practice.title")}
          </ThemedText>

          <View style={styles.practiceButtons}>
            <Card variant="outlined" style={styles.practiceCard}>
              <Text style={styles.practiceIcon}>✏️</Text>
              <ThemedText type="defaultSemiBold" style={styles.practiceTitle}>
                {t("practice.writing")}
              </ThemedText>
              <ThemedText style={styles.practiceDescription}>
                Practice writing kanji stroke by stroke
              </ThemedText>
              <Button
                title={t("practice.startSession")}
                onPress={startWritingPractice}
                variant="primary"
                size="medium"
                disabled={!selectedDeckId}
                style={styles.startButton}
              />
            </Card>

            <Card variant="outlined" style={styles.practiceCard}>
              <Text style={styles.practiceIcon}>📖</Text>
              <ThemedText type="defaultSemiBold" style={styles.practiceTitle}>
                {t("practice.reading")}
              </ThemedText>
              <ThemedText style={styles.practiceDescription}>
                Practice reading and recognizing kanji
              </ThemedText>
              <Button
                title={t("practice.startSession")}
                onPress={startReadingPractice}
                variant="primary"
                size="medium"
                disabled={!selectedDeckId}
                style={styles.startButton}
              />
            </Card>
          </View>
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
              const isSelected = deck?.id === selectedDeckId;

              return (
                <Card
                  key={item.name}
                  variant={isSelected ? "elevated" : "outlined"}
                  style={[
                    styles.quickStartCard,
                    isSelected && { borderColor: tintColor, borderWidth: 2 },
                  ]}
                  onPress={() => deck && handleDeckPress(deck.id)}
                >
                  <Text style={styles.quickStartIcon}>{item.icon}</Text>
                  <ThemedText style={styles.quickStartName}>
                    {item.name}
                  </ThemedText>
                  <ThemedText style={styles.quickStartCount}>
                    {deck?.characterCount ?? 0} chars
                  </ThemedText>
                  {isSelected && <Text style={styles.quickStartCheck}>✓</Text>}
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
  checkmark: {
    fontSize: 20,
    color: "#4CAF50",
  },
  practiceButtons: {
    gap: 12,
  },
  practiceCard: {
    alignItems: "center",
    paddingVertical: 20,
  },
  practiceIcon: {
    fontSize: 40,
    marginBottom: 8,
  },
  practiceTitle: {
    marginBottom: 4,
  },
  practiceDescription: {
    fontSize: 12,
    opacity: 0.7,
    textAlign: "center",
    marginBottom: 12,
  },
  startButton: {
    minWidth: 150,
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
  quickStartCheck: {
    position: "absolute",
    top: 4,
    right: 8,
    fontSize: 16,
    color: "#4CAF50",
  },
});
