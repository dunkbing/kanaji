import { useState, useCallback } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  TouchableOpacity,
  Alert,
} from "react-native";
import {
  useLocalSearchParams,
  useRouter,
  Stack,
  useFocusEffect,
} from "expo-router";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/components/themed-text";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Card, Button } from "@/components/ui";
import {
  getVocabDeck,
  getVocabDeckEntries,
  deleteVocabDeck,
  removeVocabDeckEntry,
  getVocabById,
} from "@/db";
import type { VocabDeck, VocabDeckEntry } from "@/types";
import type { VocabWord } from "@/db/repositories/vocabRepository";

interface VocabEntryWithData extends VocabDeckEntry {
  vocab: VocabWord | null;
}

export default function VocabDeckDetailScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");
  const cardBgColor = useThemeColor(
    { light: "#F3F4F6", dark: "#1F2937" },
    "background"
  );

  const [deck, setDeck] = useState<VocabDeck | null>(null);
  const [entries, setEntries] = useState<VocabEntryWithData[]>([]);
  const [loading, setLoading] = useState(true);

  const loadDeckData = useCallback(async () => {
    if (!id) return;

    try {
      setLoading(true);
      const deckId = parseInt(id, 10);
      const [deckData, entriesData] = await Promise.all([
        getVocabDeck(deckId),
        getVocabDeckEntries(deckId),
      ]);
      setDeck(deckData);

      // Load vocab data for each entry
      const entriesWithData: VocabEntryWithData[] = await Promise.all(
        entriesData.map(async (entry) => {
          const vocab = await getVocabById(entry.expressionId);
          return { ...entry, vocab };
        })
      );
      setEntries(entriesWithData);
    } catch (error) {
      console.error("Failed to load deck:", error);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      loadDeckData();
    }, [loadDeckData])
  );

  const handleDeleteDeck = () => {
    Alert.alert(t("decks.deleteDeck"), t("decks.confirmDelete"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          if (deck) {
            await deleteVocabDeck(deck.id);
            router.back();
          }
        },
      },
    ]);
  };

  const handleRemoveVocab = (expressionId: number, expression: string) => {
    Alert.alert(
      t("decks.removeVocab"),
      `Remove "${expression}" from this deck?`,
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.delete"),
          style: "destructive",
          onPress: async () => {
            if (deck) {
              await removeVocabDeckEntry(deck.id, expressionId);
              setEntries(entries.filter((e) => e.expressionId !== expressionId));
            }
          },
        },
      ]
    );
  };

  const handleStartPractice = (mode: "flashcard" | "reading") => {
    const expressionIds = entries.map((e) => e.expressionId).join(",");
    router.push(`/practice/vocab?mode=${mode}&expressionIds=${expressionIds}`);
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.centered, { backgroundColor }]}>
        <ThemedText>{t("common.loading")}</ThemedText>
      </View>
    );
  }

  if (!deck) {
    return (
      <View style={[styles.container, styles.centered, { backgroundColor }]}>
        <ThemedText>Deck not found</ThemedText>
      </View>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: deck.name,
        }}
      />
      <ScrollView
        style={[styles.container, { backgroundColor }]}
        contentContainerStyle={styles.content}
      >
        {/* Deck Info */}
        <Card variant="elevated" style={styles.infoCard}>
          <View style={styles.infoRow}>
            <View style={styles.infoItem}>
              <ThemedText style={styles.infoLabel}>
                {t("practice.vocab")}
              </ThemedText>
              <ThemedText
                type="title"
                style={[styles.infoValue, { color: tintColor }]}
              >
                {entries.length}
              </ThemedText>
            </View>
            <View style={styles.infoItem}>
              <ThemedText style={styles.infoLabel}>New</ThemedText>
              <ThemedText
                type="title"
                style={[styles.infoValue, { color: tintColor }]}
              >
                {entries.length}
              </ThemedText>
            </View>
            <View style={styles.infoItem}>
              <ThemedText style={styles.infoLabel}>Due</ThemedText>
              <ThemedText
                type="title"
                style={[styles.infoValue, { color: tintColor }]}
              >
                0
              </ThemedText>
            </View>
          </View>
        </Card>

        {/* Practice Buttons */}
        <View style={styles.practiceButtons}>
          <Button
            title={t("practice.vocabFlashcard")}
            onPress={() => handleStartPractice("flashcard")}
            variant="primary"
            size="large"
            style={styles.practiceButton}
            disabled={entries.length === 0}
          />
          <Button
            title={t("practice.vocabReading")}
            onPress={() => handleStartPractice("reading")}
            variant="outline"
            size="large"
            style={styles.practiceButton}
            disabled={entries.length === 0}
          />
        </View>

        {/* Vocabulary List */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <ThemedText type="subtitle">{t("practice.vocab")}</ThemedText>
          </View>

          {entries.length === 0 ? (
            <Card variant="outlined" style={styles.emptyCard}>
              <ThemedText style={styles.emptyText}>
                {t("decks.emptyDeck")}
              </ThemedText>
            </Card>
          ) : (
            <View style={styles.vocabList}>
              {entries.map((entry) => (
                <TouchableOpacity
                  key={entry.expressionId}
                  style={[styles.vocabItem, { backgroundColor: cardBgColor }]}
                  onLongPress={() =>
                    handleRemoveVocab(
                      entry.expressionId,
                      entry.vocab?.expression || entry.vocab?.kanaExpression || ""
                    )
                  }
                >
                  <View style={styles.vocabContent}>
                    <ThemedText style={styles.vocabExpression}>
                      {entry.vocab?.expression || entry.vocab?.kanaExpression}
                    </ThemedText>
                    {entry.vocab?.expression && (
                      <ThemedText style={styles.vocabReading}>
                        {entry.vocab.kanaExpression}
                      </ThemedText>
                    )}
                    <ThemedText style={styles.vocabMeaning} numberOfLines={1}>
                      {entry.vocab?.meanings[0]}
                    </ThemedText>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        {/* Danger Zone */}
        <View style={styles.section}>
          <Card variant="outlined" style={styles.dangerCard}>
            <ThemedText type="defaultSemiBold" style={styles.dangerTitle}>
              Danger Zone
            </ThemedText>
            <Button
              title={t("decks.deleteDeck")}
              onPress={handleDeleteDeck}
              variant="danger"
              size="medium"
            />
          </Card>
        </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centered: {
    justifyContent: "center",
    alignItems: "center",
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  infoCard: {
    marginBottom: 16,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-around",
  },
  infoItem: {
    alignItems: "center",
  },
  infoLabel: {
    fontSize: 12,
    opacity: 0.7,
    marginBottom: 4,
  },
  infoValue: {
    fontSize: 24,
  },
  practiceButtons: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 24,
  },
  practiceButton: {
    flex: 1,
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
  emptyCard: {
    alignItems: "center",
    paddingVertical: 32,
  },
  emptyText: {
    opacity: 0.7,
    marginBottom: 16,
  },
  vocabList: {
    gap: 8,
  },
  vocabItem: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 8,
  },
  vocabContent: {
    flex: 1,
  },
  vocabExpression: {
    fontSize: 18,
    fontWeight: "600",
  },
  vocabReading: {
    fontSize: 14,
    opacity: 0.7,
    marginTop: 2,
  },
  vocabMeaning: {
    fontSize: 12,
    opacity: 0.6,
    marginTop: 4,
  },
  dangerCard: {
    borderColor: "#FCA5A5",
  },
  dangerTitle: {
    color: "#EF4444",
    marginBottom: 12,
  },
});
