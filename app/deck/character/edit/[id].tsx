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
import { KanjiThumbnail } from "@/components/kanji";
import {
  getLetterDeck,
  getLetterDeckEntries,
  updateLetterDeck,
  addLetterDeckEntry,
  removeLetterDeckEntry,
  searchCharacters,
} from "@/db";
import type { LetterDeck, LetterDeckEntry } from "@/types";

export default function EditDeckScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");
  const placeholderColor = useThemeColor({}, "placeholder");
  const textColor = useThemeColor({}, "text");
  const inputBgColor = useThemeColor({}, "inputBackground");

  const [deck, setDeck] = useState<LetterDeck | null>(null);
  const [entries, setEntries] = useState<LetterDeckEntry[]>([]);
  const [deckName, setDeckName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<string[]>([]);

  useEffect(() => {
    const loadDeckData = async () => {
      if (!id) return;

      const work = async () => {
        const deckId = parseInt(id, 10);
        const [deckData, entriesData] = await Promise.all([
          getLetterDeck(deckId),
          getLetterDeckEntries(deckId),
        ]);
        setDeck(deckData);
        setEntries(entriesData);
        setDeckName(deckData?.name || "");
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
        const results = await searchCharacters(searchQuery, 30);
        // Filter out characters already in deck
        const filtered = results.filter(
          (char) => !entries.some((e) => e.character === char),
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
      await updateLetterDeck(deck.id, deckName.trim());
      router.back();
    };
    await work()
      .catch((error) => {
        console.error("Failed to save deck:", error);
      });
    setSaving(false);
  };

  const handleToggleCharacter = async (character: string) => {
    if (!deck) return;

    const isInDeck = entries.some((e) => e.character === character);

    const work = async () => {
      if (isInDeck) {
        await removeLetterDeckEntry(deck.id, character);
        setEntries(entries.filter((e) => e.character !== character));
      } else {
        await addLetterDeckEntry(deck.id, character);
        setEntries([
          ...entries,
          { deckId: deck.id, character, position: entries.length },
        ]);
      }
    };
    await work()
      .catch((error) => {
        console.error("Failed to update deck entry:", error);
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

        {/* Current Characters */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            Current Characters ({entries.length})
          </ThemedText>
          {entries.length === 0 ? (
            <Card variant="outlined">
              <ThemedText style={styles.emptyText}>
                {t("decks.emptyDeck")}
              </ThemedText>
            </Card>
          ) : (
            <View style={styles.charactersGrid}>
              {entries.map((entry) => (
                <Pressable
                  key={entry.character}
                  style={({ pressed }) => [
                    styles.characterItem,
                    styles.selectedCharacter,
                    pressed && { opacity: 0.7 },
                  ]}
                  onPress={() => handleToggleCharacter(entry.character)}
                >
                  <KanjiThumbnail
                    character={entry.character}
                    size={50}
                    isSelected={true}
                  />
                  <View
                    style={[
                      styles.removeButton,
                      { backgroundColor: "#EF4444" },
                    ]}
                  >
                    <Text style={styles.removeButtonText}>✕</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          )}
        </View>

        {/* Add Characters */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("decks.addCharacters")}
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
            placeholder="Search kanji by meaning or reading..."
            placeholderTextColor={placeholderColor}
          />

          {searchResults.length > 0 ? (
            <View style={styles.charactersGrid}>
              {searchResults.map((character) => (
                <Pressable
                  key={character}
                  style={({ pressed }) => [
                    styles.characterItem,
                    pressed && { opacity: 0.7 },
                  ]}
                  onPress={() => handleToggleCharacter(character)}
                >
                  <KanjiThumbnail character={character} size={50} />
                </Pressable>
              ))}
            </View>
          ) : searchQuery.length > 0 ? (
            <Card variant="outlined">
              <ThemedText style={styles.emptyText}>
                No characters found
              </ThemedText>
            </Card>
          ) : (
            <Card variant="outlined">
              <ThemedText style={styles.emptyText}>
                Type to search for kanji to add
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
  charactersGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  characterItem: {
    position: "relative",
  },
  selectedCharacter: {
    opacity: 1,
  },
  removeButton: {
    position: "absolute",
    top: -4,
    right: -4,
    width: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: "center",
    alignItems: "center",
  },
  removeButtonText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "bold",
  },
  saveButton: {
    marginTop: 16,
  },
});
