import { useEffect, useState, useCallback } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  Text,
  TouchableOpacity,
} from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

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
  const tintColor = useThemeColor({}, "tint");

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
    <View style={[styles.container, { backgroundColor }]}>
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
      </ScrollView>

      {/* Floating Action Button */}
      <TouchableOpacity
        style={[styles.fab, { backgroundColor: tintColor }]}
        onPress={() => router.push("/deck/create")}
        activeOpacity={0.8}
      >
        <Text style={styles.fabIcon}>+</Text>
      </TouchableOpacity>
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
  fab: {
    position: "absolute",
    bottom: 100,
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  fabIcon: {
    color: "#FFFFFF",
    fontSize: 28,
    fontWeight: "300",
  },
});
