import { useState, useEffect } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  TextInput,
  TouchableOpacity,
  Text,
} from "react-native";
import { useRouter, Stack, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Card, Button } from "@/components/ui";
import { KanjiThumbnail } from "@/components/kanji";
import {
  createLetterDeck,
  addLetterDeckEntry,
  getKanjiCharactersByJlptLevel,
  getKanjiCharactersByGradeLevel,
  getKanjiCharactersByWanikaniLevel,
  getHiraganaCharacters,
  getKatakanaCharacters,
  createVocabDeck,
  addVocabDeckEntry,
  getVocabIdsByClassification,
  getVocabById,
} from "@/db";
import type { VocabWord } from "@/db/repositories/vocabRepository";

type CharacterCategory =
  | "empty"
  | "hiragana"
  | "katakana"
  | `jlpt${1 | 2 | 3 | 4 | 5}`
  | `grade${1 | 2 | 3 | 4 | 5 | 6 | 8 | 9 | 10}`
  | `wanikani${number}`;

type VocabCategory = "empty" | `jlpt${1 | 2 | 3 | 4 | 5}` | `other${number}`;

interface CategorySection<T> {
  title: string;
  description: string;
  items: { key: T; label: string }[];
}

const CHARACTER_CATEGORY_SECTIONS: CategorySection<CharacterCategory>[] = [
  {
    title: "Basic",
    description: "Japanese syllabaries and empty deck",
    items: [
      { key: "empty", label: "Empty Deck" },
      { key: "hiragana", label: "Hiragana" },
      { key: "katakana", label: "Katakana" },
    ],
  },
  {
    title: "JLPT",
    description:
      "Japanese Language Proficiency Test levels (N5 easiest → N1 hardest)",
    items: [
      { key: "jlpt5", label: "N5" },
      { key: "jlpt4", label: "N4" },
      { key: "jlpt3", label: "N3" },
      { key: "jlpt2", label: "N2" },
      { key: "jlpt1", label: "N1" },
    ],
  },
  {
    title: "Jouyou (Grade)",
    description: "Kanji taught in Japanese schools by grade level",
    items: [
      { key: "grade1", label: "Grade 1" },
      { key: "grade2", label: "Grade 2" },
      { key: "grade3", label: "Grade 3" },
      { key: "grade4", label: "Grade 4" },
      { key: "grade5", label: "Grade 5" },
      { key: "grade6", label: "Grade 6" },
      { key: "grade8", label: "Junior High" },
      { key: "grade9", label: "High School" },
      { key: "grade10", label: "Names" },
    ],
  },
  {
    title: "WaniKani",
    description: "Kanji ordered by WaniKani's radical-based learning system",
    items: Array.from({ length: 60 }, (_, i) => ({
      key: `wanikani${i + 1}` as CharacterCategory,
      label: `Level ${i + 1}`,
    })),
  },
];

// Vocab category labels mapping
const VOCAB_OTHER_CATEGORIES: { [key: string]: string } = {
  o1: "Time/Hours",
  o2: "Weekdays",
  o3: "Months",
  o4: "Numbers",
  o5: "Common Verbs",
  o6: "Colors",
  o7: "Food & Drink",
  o8: "Places",
  o9: "Transportation",
  o10: "Body Parts",
  o11: "Family",
  o12: "Nature",
};

const VOCAB_CATEGORY_SECTIONS: CategorySection<VocabCategory>[] = [
  {
    title: "Basic",
    description: "Start with an empty deck",
    items: [{ key: "empty", label: "Empty Deck" }],
  },
  {
    title: "JLPT",
    description:
      "Japanese Language Proficiency Test levels (N5 easiest → N1 hardest)",
    items: [
      { key: "jlpt5", label: "N5" },
      { key: "jlpt4", label: "N4" },
      { key: "jlpt3", label: "N3" },
      { key: "jlpt2", label: "N2" },
      { key: "jlpt1", label: "N1" },
    ],
  },
  {
    title: "Topics",
    description: "Vocabulary organized by topic",
    items: Object.entries(VOCAB_OTHER_CATEGORIES).map(([key, label]) => ({
      key: `other${key.replace("o", "")}` as VocabCategory,
      label,
    })),
  },
];

export default function CreateDeckScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { type } = useLocalSearchParams<{ type?: string }>();
  const isVocabMode = type === "vocab";

  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");
  const textColor = useThemeColor({}, "text");
  const inputBgColor = useThemeColor(
    { light: "#F3F4F6", dark: "#1F2937" },
    "background",
  );
  const cardBgColor = useThemeColor(
    { light: "#FFFFFF", dark: "#1E1E1E" },
    "background",
  );

  const [deckName, setDeckName] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<
    CharacterCategory | VocabCategory
  >("empty");
  const [availableCharacters, setAvailableCharacters] = useState<string[]>([]);
  const [availableVocab, setAvailableVocab] = useState<VocabWord[]>([]);
  const [selectedCharacters, setSelectedCharacters] = useState<Set<string>>(
    new Set(),
  );
  const [selectedVocabIds, setSelectedVocabIds] = useState<Set<number>>(
    new Set(),
  );
  const [saving, setSaving] = useState(false);
  const [loadingCharacters, setLoadingCharacters] = useState(false);
  const [expandedSections, setExpandedSections] = useState<Set<string>>(
    new Set(["Basic"]),
  );

  const categorySections = isVocabMode
    ? VOCAB_CATEGORY_SECTIONS
    : CHARACTER_CATEGORY_SECTIONS;

  useEffect(() => {
    if (selectedCategory && selectedCategory !== "empty") {
      if (isVocabMode) {
        loadVocabForCategory(selectedCategory as VocabCategory);
      } else {
        loadCharactersForCategory(selectedCategory as CharacterCategory);
      }
    } else if (selectedCategory === "empty") {
      setAvailableCharacters([]);
      setSelectedCharacters(new Set());
      setAvailableVocab([]);
      setSelectedVocabIds(new Set());
    }
  }, [selectedCategory, isVocabMode]);

  const toggleSection = (title: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(title)) {
        next.delete(title);
      } else {
        next.add(title);
      }
      return next;
    });
  };

  const loadCharactersForCategory = async (category: CharacterCategory) => {
    setLoadingCharacters(true);
    try {
      let characters: string[] = [];

      if (category === "hiragana") {
        characters = await getHiraganaCharacters();
      } else if (category === "katakana") {
        characters = await getKatakanaCharacters();
      } else if (category.startsWith("jlpt")) {
        const level = parseInt(category.replace("jlpt", ""), 10);
        characters = await getKanjiCharactersByJlptLevel(level);
      } else if (category.startsWith("grade")) {
        const grade = parseInt(category.replace("grade", ""), 10);
        characters = await getKanjiCharactersByGradeLevel(grade);
      } else if (category.startsWith("wanikani")) {
        const level = parseInt(category.replace("wanikani", ""), 10);
        characters = await getKanjiCharactersByWanikaniLevel(level);
      }

      setAvailableCharacters(characters);
    } catch (error) {
      console.error("Failed to load characters:", error);
      setAvailableCharacters([]);
    } finally {
      setLoadingCharacters(false);
    }
  };

  const loadVocabForCategory = async (category: VocabCategory) => {
    setLoadingCharacters(true);
    try {
      let classification: string;

      if (category.startsWith("jlpt")) {
        const level = category.replace("jlpt", "");
        classification = `n${level}`;
      } else if (category.startsWith("other")) {
        const num = category.replace("other", "");
        classification = `o${num}`;
      } else {
        setAvailableVocab([]);
        setLoadingCharacters(false);
        return;
      }

      const vocabIds = await getVocabIdsByClassification(classification);
      const vocabList: VocabWord[] = [];
      for (const id of vocabIds) {
        const vocab = await getVocabById(id);
        if (vocab) {
          vocabList.push(vocab);
        }
      }

      setAvailableVocab(vocabList);
    } catch (error) {
      console.error("Failed to load vocab:", error);
      setAvailableVocab([]);
    } finally {
      setLoadingCharacters(false);
    }
  };

  const handleToggleCharacter = (character: string) => {
    const newSelected = new Set(selectedCharacters);
    if (newSelected.has(character)) {
      newSelected.delete(character);
    } else {
      newSelected.add(character);
    }
    setSelectedCharacters(newSelected);
  };

  const handleToggleVocab = (vocabId: number) => {
    const newSelected = new Set(selectedVocabIds);
    if (newSelected.has(vocabId)) {
      newSelected.delete(vocabId);
    } else {
      newSelected.add(vocabId);
    }
    setSelectedVocabIds(newSelected);
  };

  const handleSelectAll = () => {
    if (isVocabMode) {
      setSelectedVocabIds(new Set(availableVocab.map((v) => v.id)));
    } else {
      setSelectedCharacters(new Set(availableCharacters));
    }
  };

  const handleDeselectAll = () => {
    if (isVocabMode) {
      setSelectedVocabIds(new Set());
    } else {
      setSelectedCharacters(new Set());
    }
  };

  const handleCreate = async () => {
    if (!deckName.trim()) return;

    setSaving(true);
    try {
      if (isVocabMode) {
        // Create vocab deck
        const deckId = await createVocabDeck(deckName.trim());

        // Add selected vocab to the deck
        for (const vocabId of selectedVocabIds) {
          await addVocabDeckEntry(deckId, vocabId);
        }

        // Navigate to the new vocab deck
        router.replace(`/deck/vocab/${deckId}`);
      } else {
        // Create character deck
        const deckId = await createLetterDeck(deckName.trim());

        // Add selected characters to the deck
        for (const character of selectedCharacters) {
          await addLetterDeckEntry(deckId, character);
        }

        // Navigate to the new deck
        router.replace(`/deck/character/${deckId}`);
      }
    } catch (error) {
      console.error("Failed to create deck:", error);
    } finally {
      setSaving(false);
    }
  };

  // Allow creating empty deck if category is "empty", otherwise require selected items
  const canCreate =
    deckName.trim().length > 0 &&
    (selectedCategory === "empty" ||
      (isVocabMode ? selectedVocabIds.size > 0 : selectedCharacters.size > 0));

  return (
    <>
      <Stack.Screen
        options={{
          title: t("decks.createDeck"),
        }}
      />
      <SafeAreaView
        style={[styles.container, { backgroundColor }]}
        edges={["bottom"]}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.content}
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
              placeholderTextColor="#9CA3AF"
              autoFocus
            />
          </View>

          {/* Category Selection */}
          <View style={styles.section}>
            <ThemedText type="subtitle" style={styles.sectionTitle}>
              {t("decks.selectCategory")}
            </ThemedText>

            {categorySections.map((section) => (
              <View key={section.title} style={styles.categorySection}>
                <TouchableOpacity
                  style={styles.sectionHeaderRow}
                  onPress={() => toggleSection(section.title)}
                >
                  <View style={styles.sectionHeaderText}>
                    <ThemedText type="defaultSemiBold">
                      {section.title}
                    </ThemedText>
                    <ThemedText style={styles.sectionDescription}>
                      {section.description}
                    </ThemedText>
                  </View>
                  <Text style={[styles.chevron, { color: textColor }]}>
                    {expandedSections.has(section.title) ? "▼" : "▶"}
                  </Text>
                </TouchableOpacity>

                {expandedSections.has(section.title) && (
                  <ScrollView
                    horizontal={
                      section.title === "WaniKani" || section.title === "Topics"
                    }
                    showsHorizontalScrollIndicator={false}
                    style={
                      section.title === "WaniKani" || section.title === "Topics"
                        ? styles.horizontalScroll
                        : undefined
                    }
                  >
                    <View
                      style={[
                        styles.categoryGrid,
                        (section.title === "WaniKani" ||
                          section.title === "Topics") &&
                          styles.horizontalGrid,
                      ]}
                    >
                      {section.items.map((cat) => (
                        <TouchableOpacity
                          key={cat.key}
                          style={[
                            styles.categoryCard,
                            { backgroundColor: cardBgColor },
                            selectedCategory === cat.key && {
                              borderColor: tintColor,
                              borderWidth: 2,
                            },
                            cat.key === "empty" && styles.emptyDeckCard,
                          ]}
                          onPress={() => setSelectedCategory(cat.key)}
                        >
                          <ThemedText style={styles.categoryLabel}>
                            {cat.label}
                          </ThemedText>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </ScrollView>
                )}
              </View>
            ))}
          </View>

          {/* Character/Vocab Selection */}
          {selectedCategory && selectedCategory !== "empty" && (
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <ThemedText type="subtitle">
                  {isVocabMode
                    ? `${t("decks.selectVocab")} (${selectedVocabIds.size} ${t("decks.selected")})`
                    : `${t("decks.selectCharacters")} (${selectedCharacters.size} ${t("decks.selected")})`}
                </ThemedText>
                <View style={styles.selectionButtons}>
                  <TouchableOpacity
                    onPress={handleSelectAll}
                    style={styles.selectionButton}
                  >
                    <ThemedText style={{ color: tintColor, fontSize: 12 }}>
                      {t("common.all")}
                    </ThemedText>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={handleDeselectAll}
                    style={styles.selectionButton}
                  >
                    <ThemedText style={{ color: tintColor, fontSize: 12 }}>
                      {t("common.none")}
                    </ThemedText>
                  </TouchableOpacity>
                </View>
              </View>

              {loadingCharacters ? (
                <Card variant="outlined">
                  <ThemedText style={styles.emptyText}>
                    {t("common.loading")}
                  </ThemedText>
                </Card>
              ) : isVocabMode ? (
                availableVocab.length === 0 ? (
                  <Card variant="outlined">
                    <ThemedText style={styles.emptyText}>
                      {t("decks.noVocabFound")}
                    </ThemedText>
                  </Card>
                ) : (
                  <View style={styles.vocabList}>
                    {availableVocab.map((vocab) => (
                      <TouchableOpacity
                        key={vocab.id}
                        style={[
                          styles.vocabItem,
                          { backgroundColor: cardBgColor },
                          selectedVocabIds.has(vocab.id) && {
                            borderColor: tintColor,
                            borderWidth: 2,
                          },
                        ]}
                        onPress={() => handleToggleVocab(vocab.id)}
                      >
                        <View style={styles.vocabContent}>
                          <ThemedText style={styles.vocabExpression}>
                            {vocab.expression || vocab.kanaExpression}
                          </ThemedText>
                          <ThemedText style={styles.vocabReading}>
                            {vocab.kanaExpression}
                          </ThemedText>
                          <ThemedText
                            style={styles.vocabMeaning}
                            numberOfLines={1}
                          >
                            {vocab.meanings[0]}
                          </ThemedText>
                        </View>
                        {selectedVocabIds.has(vocab.id) && (
                          <View
                            style={[
                              styles.checkmark,
                              { backgroundColor: tintColor },
                            ]}
                          >
                            <Text style={styles.checkmarkText}>✓</Text>
                          </View>
                        )}
                      </TouchableOpacity>
                    ))}
                  </View>
                )
              ) : availableCharacters.length === 0 ? (
                <Card variant="outlined">
                  <ThemedText style={styles.emptyText}>
                    {t("decks.noCharactersFound")}
                  </ThemedText>
                </Card>
              ) : (
                <View style={styles.charactersGrid}>
                  {availableCharacters.slice(0, 100).map((character) => (
                    <TouchableOpacity
                      key={character}
                      style={[
                        styles.characterItem,
                        selectedCharacters.has(character) &&
                          styles.selectedCharacter,
                      ]}
                      onPress={() => handleToggleCharacter(character)}
                    >
                      <KanjiThumbnail
                        character={character}
                        size={50}
                        isSelected={selectedCharacters.has(character)}
                      />
                      {selectedCharacters.has(character) && (
                        <View
                          style={[
                            styles.checkmark,
                            { backgroundColor: tintColor },
                          ]}
                        >
                          <Text style={styles.checkmarkText}>✓</Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  ))}
                  {availableCharacters.length > 100 && (
                    <ThemedText style={styles.moreText}>
                      +{availableCharacters.length - 100} more
                    </ThemedText>
                  )}
                </View>
              )}
            </View>
          )}
        </ScrollView>

        {/* Fixed Create Button at Bottom */}
        <View style={[styles.footer, { backgroundColor }]}>
          <Button
            title={t("decks.createDeck")}
            onPress={handleCreate}
            variant="primary"
            size="large"
            loading={saving}
            disabled={!canCreate}
          />
        </View>
      </SafeAreaView>
    </>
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
    paddingBottom: 16,
  },
  footer: {
    padding: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E5E7EB",
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    marginBottom: 12,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingVertical: 8,
  },
  sectionHeaderText: {
    flex: 1,
    marginRight: 8,
    flexShrink: 1,
  },
  sectionDescription: {
    fontSize: 12,
    opacity: 0.6,
    marginTop: 2,
    flexWrap: "wrap",
  },
  categorySection: {
    marginBottom: 12,
  },
  chevron: {
    fontSize: 12,
    opacity: 0.6,
  },
  selectionButtons: {
    flexDirection: "row",
    gap: 12,
  },
  selectionButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  input: {
    height: 48,
    borderRadius: 12,
    paddingHorizontal: 16,
    fontSize: 16,
  },
  categoryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  horizontalGrid: {
    flexWrap: "nowrap",
  },
  horizontalScroll: {
    marginTop: 8,
  },
  categoryCard: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "transparent",
  },
  emptyDeckCard: {
    borderStyle: "dashed",
    borderWidth: 1,
    borderColor: "#9CA3AF",
  },
  categoryLabel: {
    fontSize: 14,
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
  checkmark: {
    position: "absolute",
    top: -4,
    right: -4,
    width: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: "center",
    alignItems: "center",
  },
  checkmarkText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "bold",
  },
  moreText: {
    width: "100%",
    textAlign: "center",
    opacity: 0.7,
    marginTop: 8,
  },
  vocabList: {
    gap: 8,
  },
  vocabItem: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "transparent",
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
});
