import { useState, useEffect, useCallback } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  TouchableOpacity,
  Alert,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/components/themed-text";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Card, Button } from "@/components/ui";
import { KanjiThumbnail } from "@/components/kanji";
import {
  getLetterDeck,
  getLetterDeckEntries,
  deleteLetterDeck,
  removeLetterDeckEntry,
} from "@/db";
import type { LetterDeck, LetterDeckEntry } from "@/types";

export default function DeckDetailScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");

  const [deck, setDeck] = useState<LetterDeck | null>(null);
  const [entries, setEntries] = useState<LetterDeckEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const loadDeckData = useCallback(async () => {
    if (!id) return;

    try {
      const deckId = parseInt(id, 10);
      const [deckData, entriesData] = await Promise.all([
        getLetterDeck(deckId),
        getLetterDeckEntries(deckId),
      ]);
      setDeck(deckData);
      setEntries(entriesData);
    } catch (error) {
      console.error("Failed to load deck:", error);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDeckData();
  }, [loadDeckData]);

  const handleDeleteDeck = () => {
    Alert.alert(t("decks.deleteDeck"), t("decks.confirmDelete"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          if (deck) {
            await deleteLetterDeck(deck.id);
            router.back();
          }
        },
      },
    ]);
  };

  const handleRemoveCharacter = (character: string) => {
    Alert.alert(
      t("decks.removeCharacter"),
      `Remove "${character}" from this deck?`,
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.delete"),
          style: "destructive",
          onPress: async () => {
            if (deck) {
              await removeLetterDeckEntry(deck.id, character);
              setEntries(entries.filter((e) => e.character !== character));
            }
          },
        },
      ],
    );
  };

  const handleStartPractice = (type: "writing" | "reading") => {
    router.push(`/practice/${type}?deckId=${id}`);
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
          headerRight: () => (
            <TouchableOpacity onPress={() => router.push(`/deck/character/edit/${id}`)}>
              <ThemedText style={{ color: tintColor }}>
                {t("common.edit")}
              </ThemedText>
            </TouchableOpacity>
          ),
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
                {t("decks.characters")}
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
            title={t("practice.writing")}
            onPress={() => handleStartPractice("writing")}
            variant="primary"
            size="large"
            style={styles.practiceButton}
            disabled={entries.length === 0}
          />
          <Button
            title={t("practice.reading")}
            onPress={() => handleStartPractice("reading")}
            variant="outline"
            size="large"
            style={styles.practiceButton}
            disabled={entries.length === 0}
          />
        </View>

        {/* Characters Grid */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <ThemedText type="subtitle">{t("decks.characters")}</ThemedText>
            <TouchableOpacity onPress={() => router.push(`/deck/character/edit/${id}`)}>
              <ThemedText style={{ color: tintColor }}>
                {t("decks.addCharacters")}
              </ThemedText>
            </TouchableOpacity>
          </View>

          {entries.length === 0 ? (
            <Card variant="outlined" style={styles.emptyCard}>
              <ThemedText style={styles.emptyText}>
                {t("decks.emptyDeck")}
              </ThemedText>
              <Button
                title={t("decks.addCharacters")}
                onPress={() => router.push(`/deck/character/edit/${id}`)}
                variant="outline"
                size="small"
                style={styles.addButton}
              />
            </Card>
          ) : (
            <View style={styles.charactersGrid}>
              {entries.map((entry) => (
                <TouchableOpacity
                  key={entry.character}
                  style={styles.characterItem}
                  onPress={() =>
                    router.push(`/kanji/${encodeURIComponent(entry.character)}`)
                  }
                  onLongPress={() => handleRemoveCharacter(entry.character)}
                >
                  <KanjiThumbnail character={entry.character} size={60} />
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
  addButton: {
    minWidth: 150,
  },
  charactersGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  characterItem: {
    marginBottom: 4,
  },
  dangerCard: {
    borderColor: "#FCA5A5",
  },
  dangerTitle: {
    color: "#EF4444",
    marginBottom: 12,
  },
});
