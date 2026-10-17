import { useState, useEffect } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  Pressable,
} from "react-native";
import { TextInput, Text } from "@/components/app-text";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/components/themed-text";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Card, Button } from "@/components/ui";
import {
  getVocabDeck,
  getVocabDeckEntries,
  updateVocabDeck,
  addVocabDeckEntry,
  removeVocabDeckEntry,
  searchVocab,
  getVocabByIds,
} from "@/db";
import type { VocabDeck, VocabDeckEntry } from "@/types";
import type { VocabWord } from "@/db/repositories/vocabRepository";

interface VocabEntryWithData extends VocabDeckEntry {
  vocab: VocabWord | null;
}

export default function EditVocabDeckScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");
  const placeholderColor = useThemeColor({}, "placeholder");
  const textColor = useThemeColor({}, "text");
  const inputBgColor = useThemeColor({}, "inputBackground");

  const [deck, setDeck] = useState<VocabDeck | null>(null);
  const [entries, setEntries] = useState<VocabEntryWithData[]>([]);
  const [deckName, setDeckName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<VocabWord[]>([]);

  useEffect(() => {
    const loadDeckData = async () => {
      if (!id) return;

      const work = async () => {
        const deckId = parseInt(id, 10);
        const [deckData, entriesData] = await Promise.all([
          getVocabDeck(deckId),
          getVocabDeckEntries(deckId),
        ]);
        setDeck(deckData);
        setDeckName(deckData?.name || "");

        // Load vocab data for all entries in one batch
        const byId = new Map(
          (await getVocabByIds(entriesData.map((e) => e.expressionId))).map(
            (v) => [v.id, v],
          ),
        );
        const entriesWithData: VocabEntryWithData[] = entriesData.map(
          (entry) => ({ ...entry, vocab: byId.get(entry.expressionId) ?? null }),
        );
        setEntries(entriesWithData);
      };
      await work()
        .catch((error) => {
          console.error("Failed to load deck:", error);
        });
      setLoading(false);
    };

    loadDeckData();
  }, [id]);

  useEffect(() => {
    const handleSearch = async () => {
      if (searchQuery.length === 0) {
        setSearchResults([]);
        return;
      }
      const work = async () => {
        const results = await searchVocab(searchQuery, 30);
        // Filter out vocab already in deck
        const filtered = results.filter(
          (vocab) => !entries.some((e) => e.expressionId === vocab.id),
        );
        setSearchResults(filtered);
      };
      await work()
        .catch((error) => {
          console.error("Search failed:", error);
        });
    };
    handleSearch();
  }, [entries, searchQuery]);

  const handleSave = async () => {
    if (!deck || !deckName.trim()) return;

    setSaving(true);
    const work = async () => {
      await updateVocabDeck(deck.id, deckName.trim());
      router.back();
    };
    await work()
      .catch((error) => {
        console.error("Failed to save deck:", error);
      });
    setSaving(false);
  };

  const handleAddVocab = async (vocab: VocabWord) => {
    if (!deck) return;

    const work = async () => {
      await addVocabDeckEntry(deck.id, vocab.id);
      setEntries([
        ...entries,
        {
          deckId: deck.id,
          expressionId: vocab.id,
          position: entries.length,
          vocab,
        },
      ]);
      // Remove from search results
      setSearchResults(searchResults.filter((v) => v.id !== vocab.id));
    };
    await work()
      .catch((error) => {
        console.error("Failed to add vocab to deck:", error);
      });
  };

  const handleRemoveVocab = async (expressionId: number) => {
    if (!deck) return;

    const work = async () => {
      await removeVocabDeckEntry(deck.id, expressionId);
      setEntries(entries.filter((e) => e.expressionId !== expressionId));
    };
    await work()
      .catch((error) => {
        console.error("Failed to remove vocab from deck:", error);
      });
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
          title: t("decks.editDeck"),
          headerRight: () => (
            <Pressable
              onPress={handleSave}
              disabled={saving}
              style={({ pressed }) => [pressed && { opacity: 0.7 }]}
            >
              <ThemedText
                style={{ color: tintColor, opacity: saving ? 0.5 : 1 }}
              >
                {t("common.save")}
              </ThemedText>
            </Pressable>
          ),
        }}
      />
      <ScrollView
        style={[styles.container, { backgroundColor }]}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        {/* Deck Name */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("decks.deckName")}
          </ThemedText>
          <TextInput
            style={[
              styles.input,
              { backgroundColor: inputBgColor, color: textColor },
            ]}
            value={deckName}
            onChangeText={setDeckName}
            placeholder={t("decks.deckName")}
            placeholderTextColor={placeholderColor}
          />
        </View>

        {/* Current Vocabulary */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("practice.vocab")} ({entries.length})
          </ThemedText>
          {entries.length === 0 ? (
            <Card variant="outlined">
              <ThemedText style={styles.emptyText}>
                {t("decks.emptyDeck")}
              </ThemedText>
            </Card>
          ) : (
            <View style={styles.vocabList}>
              {entries.map((entry) => (
                <View key={entry.expressionId} style={styles.vocabItem}>
                  <View style={styles.vocabInfo}>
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
                  <Pressable
                    style={({ pressed }) => [
                      styles.removeButton,
                      pressed && { opacity: 0.7 },
                    ]}
                    onPress={() => handleRemoveVocab(entry.expressionId)}
                  >
                    <Text style={styles.removeButtonText}>✕</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          )}
        </View>

        {/* Add Vocabulary */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("decks.addVocab")}
          </ThemedText>

          {/* Search Input */}
          <TextInput
            style={[
              styles.input,
              styles.searchInput,
              { backgroundColor: inputBgColor, color: textColor },
            ]}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder={t("search.placeholder")}
            placeholderTextColor={placeholderColor}
          />

          {searchResults.length > 0 ? (
            <View style={styles.vocabList}>
              {searchResults.map((vocab) => (
                <Pressable
                  key={vocab.id}
                  style={({ pressed }) => [
                    styles.vocabItem,
                    pressed && { opacity: 0.7 },
                  ]}
                  onPress={() => handleAddVocab(vocab)}
                >
                  <View style={styles.vocabInfo}>
                    <ThemedText style={styles.vocabExpression}>
                      {vocab.expression || vocab.kanaExpression}
                    </ThemedText>
                    {vocab.expression && (
                      <ThemedText style={styles.vocabReading}>
                        {vocab.kanaExpression}
                      </ThemedText>
                    )}
                    <ThemedText style={styles.vocabMeaning} numberOfLines={1}>
                      {vocab.meanings[0]}
                    </ThemedText>
                  </View>
                  <View
                    style={[styles.addButton, { backgroundColor: tintColor }]}
                  >
                    <Text style={styles.addButtonText}>+</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          ) : searchQuery.length > 0 ? (
            <Card variant="outlined">
              <ThemedText style={styles.emptyText}>
                {t("search.noResults")}
              </ThemedText>
            </Card>
          ) : (
            <Card variant="outlined">
              <ThemedText style={styles.emptyText}>
                {t("search.typeToSearch")}
              </ThemedText>
            </Card>
          )}
        </View>

        {/* Save Button */}
        <Button
          title={t("common.save")}
          onPress={handleSave}
          variant="primary"
          size="large"
          loading={saving}
          style={styles.saveButton}
        />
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
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    marginBottom: 12,
  },
  input: {
    height: 48,
    borderRadius: 12,
    paddingHorizontal: 16,
    fontSize: 16,
  },
  searchInput: {
    marginBottom: 12,
  },
  emptyText: {
    textAlign: "center",
    opacity: 0.7,
  },
  vocabList: {
    gap: 8,
  },
  vocabItem: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.05)",
  },
  vocabInfo: {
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
  removeButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#EF4444",
    justifyContent: "center",
    alignItems: "center",
  },
  removeButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "bold",
  },
  addButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  addButtonText: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "bold",
  },
  saveButton: {
    marginTop: 16,
  },
});
