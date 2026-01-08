import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  StyleSheet,
  FlatList,
  type ListRenderItemInfo,
  ScrollView,
  View,
  TextInput,
  TouchableOpacity,
  Text,
  type FlatList as FlatListType,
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
  getVocabByClassification,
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
  const inputBgColor = useThemeColor({}, "inputBackground");
  const cardBgColor = useThemeColor({}, "card");

  const [deckName, setDeckName] = useState("New Deck");
  const [selectedCharacterCategory, setSelectedCharacterCategory] =
    useState<CharacterCategory>("empty");
  const [selectedVocabCategory, setSelectedVocabCategory] =
    useState<VocabCategory>("empty");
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

  const selectedCategory = isVocabMode
    ? selectedVocabCategory
    : selectedCharacterCategory;

  const characterCacheRef = useRef(new Map<CharacterCategory, string[]>());
  const vocabCacheRef = useRef(new Map<VocabCategory, VocabWord[]>());
  const pendingImmediateRef = useRef<number | undefined>(undefined);
  const loadRequestIdRef = useRef(0);
  const flatListRef = useRef<FlatListType>(null);

  useEffect(() => {
    return () => {
      if (pendingImmediateRef.current !== undefined) {
        clearImmediate(pendingImmediateRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setAvailableCharacters([]);
    setAvailableVocab([]);
    setSelectedCharacters(new Set());
    setSelectedVocabIds(new Set());
    setSelectedCharacterCategory("empty");
    setSelectedVocabCategory("empty");
    setLoadingCharacters(false);
    if (pendingImmediateRef.current !== undefined) {
      clearImmediate(pendingImmediateRef.current);
    }
    characterCacheRef.current.clear();
    vocabCacheRef.current.clear();
  }, [isVocabMode]);

  const toggleSection = useCallback((title: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(title)) {
        next.delete(title);
      } else {
        next.add(title);
      }
      return next;
    });
  }, []);

  const scrollToSelection = useCallback(() => {
    setTimeout(() => {
      flatListRef.current?.scrollToOffset({ offset: 400, animated: true });
    }, 80);
  }, []);

  const loadCharactersForCategory = useCallback(
    async (category: CharacterCategory, requestId: number) => {
      const cached = characterCacheRef.current.get(category);
      if (cached) {
        if (loadRequestIdRef.current !== requestId) return;
        setAvailableCharacters(cached);
        setSelectedCharacters(new Set(cached));
        setLoadingCharacters(false);
        scrollToSelection();
        return;
      }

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

        if (loadRequestIdRef.current !== requestId) return;
        characterCacheRef.current.set(category, characters);
        setAvailableCharacters(characters);
        setSelectedCharacters(new Set(characters));
      } catch (error) {
        console.error("Failed to load characters:", error);
        if (loadRequestIdRef.current !== requestId) return;
        setAvailableCharacters([]);
      }
      if (loadRequestIdRef.current !== requestId) return;
      setLoadingCharacters(false);
      scrollToSelection();
    },
    [scrollToSelection],
  );

  const loadVocabForCategory = useCallback(
    async (category: VocabCategory, requestId: number) => {
      const cached = vocabCacheRef.current.get(category);
      if (cached) {
        if (loadRequestIdRef.current !== requestId) return;
        setAvailableVocab(cached);
        setSelectedVocabIds(new Set(cached.map((v) => v.id)));
        setLoadingCharacters(false);
        scrollToSelection();
        return;
      }

      try {
        let classification: string;

        if (category.startsWith("jlpt")) {
          const level = category.replace("jlpt", "");
          classification = `n${level}`;
        } else if (category.startsWith("other")) {
          const num = category.replace("other", "");
          classification = `o${num}`;
        } else {
          if (loadRequestIdRef.current !== requestId) return;
          setAvailableVocab([]);
          return;
        }

        const vocabList = await getVocabByClassification(classification);
        if (loadRequestIdRef.current !== requestId) return;
        vocabCacheRef.current.set(category, vocabList);
        setAvailableVocab(vocabList);
        setSelectedVocabIds(new Set(vocabList.map((v) => v.id)));
      } catch (error) {
        console.error("Failed to load vocab:", error);
        if (loadRequestIdRef.current !== requestId) return;
        setAvailableVocab([]);
      }
      if (loadRequestIdRef.current !== requestId) return;
      setLoadingCharacters(false);
      scrollToSelection();
    },
    [scrollToSelection],
  );

  const handleToggleCharacter = useCallback((character: string) => {
    setSelectedCharacters((prev) => {
      const next = new Set(prev);
      if (next.has(character)) next.delete(character);
      else next.add(character);
      return next;
    });
  }, []);

  const handleToggleVocab = useCallback((vocabId: number) => {
    setSelectedVocabIds((prev) => {
      const next = new Set(prev);
      if (next.has(vocabId)) next.delete(vocabId);
      else next.add(vocabId);
      return next;
    });
  }, []);

  const handleSelectAll = useCallback(() => {
    if (isVocabMode) {
      setSelectedVocabIds(new Set(availableVocab.map((v) => v.id)));
    } else {
      setSelectedCharacters(new Set(availableCharacters));
    }
  }, [availableCharacters, availableVocab, isVocabMode]);

  const handleDeselectAll = useCallback(() => {
    if (isVocabMode) {
      setSelectedVocabIds(new Set());
    } else {
      setSelectedCharacters(new Set());
    }
  }, [isVocabMode]);

  const handleSelectCharacterCategory = useCallback(
    (category: CharacterCategory) => {
      if (category === selectedCharacterCategory) return;

      if (pendingImmediateRef.current !== undefined) {
        clearImmediate(pendingImmediateRef.current);
      }
      const requestId = ++loadRequestIdRef.current;

      setSelectedCharacterCategory(category);
      setSelectedCharacters(new Set());
      setSelectedVocabIds(new Set());
      setAvailableCharacters([]);
      setAvailableVocab([]);

      if (category === "empty") {
        setLoadingCharacters(false);
        return;
      }

      setLoadingCharacters(true);
      pendingImmediateRef.current = setImmediate(() => {
        void loadCharactersForCategory(category, requestId);
      });
    },
    [loadCharactersForCategory, selectedCharacterCategory],
  );

  const handleSelectVocabCategory = useCallback(
    (category: VocabCategory) => {
      if (category === selectedVocabCategory) return;

      if (pendingImmediateRef.current !== undefined) {
        clearImmediate(pendingImmediateRef.current);
      }
      const requestId = ++loadRequestIdRef.current;

      setSelectedVocabCategory(category);
      setSelectedCharacters(new Set());
      setSelectedVocabIds(new Set());
      setAvailableCharacters([]);
      setAvailableVocab([]);

      if (category === "empty") {
        setLoadingCharacters(false);
        return;
      }

      setLoadingCharacters(true);
      pendingImmediateRef.current = setImmediate(() => {
        void loadVocabForCategory(category, requestId);
      });
    },
    [loadVocabForCategory, selectedVocabCategory],
  );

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

  const canCreate = deckName.trim().length > 0;

  const listHeader = useMemo(() => {
    const showSelection = selectedCategory !== "empty";
    const selectedCount = isVocabMode
      ? selectedVocabIds.size
      : selectedCharacters.size;

    return (
      <View style={styles.header}>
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

          {(isVocabMode
            ? VOCAB_CATEGORY_SECTIONS
            : CHARACTER_CATEGORY_SECTIONS
          ).map((section) => (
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
                    {section.items.map((cat) => {
                      const isSelected = selectedCategory === cat.key;
                      return (
                        <TouchableOpacity
                          key={cat.key}
                          style={[
                            styles.categoryCard,
                            { backgroundColor: cardBgColor },
                            isSelected && {
                              borderColor: tintColor,
                              borderWidth: 2,
                            },
                            cat.key === "empty" && styles.emptyDeckCard,
                          ]}
                          onPress={() => {
                            if (isVocabMode) {
                              handleSelectVocabCategory(
                                cat.key as VocabCategory,
                              );
                            } else {
                              handleSelectCharacterCategory(
                                cat.key as CharacterCategory,
                              );
                            }
                          }}
                        >
                          <ThemedText style={styles.categoryLabel}>
                            {cat.label}
                          </ThemedText>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>
              )}
            </View>
          ))}
        </View>

        {/* Character/Vocab Selection Header */}
        {showSelection && (
          <View style={styles.section}>
            <View style={styles.selectionHeader}>
              <View style={styles.selectionHeaderRow}>
                <ThemedText type="subtitle">
                  {isVocabMode
                    ? t("decks.selectVocab")
                    : t("decks.selectCharacters")}
                </ThemedText>
                <View style={styles.selectionButtonsRow}>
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
              <ThemedText style={styles.selectedCountText}>
                ({selectedCount} {t("decks.selected")})
              </ThemedText>
            </View>
          </View>
        )}
      </View>
    );
  }, [
    cardBgColor,
    deckName,
    expandedSections,
    handleDeselectAll,
    handleSelectAll,
    handleSelectCharacterCategory,
    handleSelectVocabCategory,
    inputBgColor,
    isVocabMode,
    selectedCategory,
    selectedCharacters.size,
    selectedVocabIds.size,
    t,
    textColor,
    tintColor,
    toggleSection,
  ]);

  const showSelection = selectedCategory !== "empty";

  const renderVocabItem = useCallback(
    ({ item }: ListRenderItemInfo<VocabWord>) => {
      const isSelected = selectedVocabIds.has(item.id);

      // Get the reading - prefer kanaExpression, fall back to constructing from furigana
      const reading =
        item.kanaExpression ||
        item.furigana.map((f) => f.annotation || f.text).join("");

      // Only show reading if expression exists and is different from reading
      const showReading = item.expression && item.expression !== reading;

      return (
        <TouchableOpacity
          style={[
            styles.vocabItem,
            { backgroundColor: cardBgColor },
            isSelected && { borderColor: tintColor },
          ]}
          activeOpacity={1}
          onPress={() => handleToggleVocab(item.id)}
        >
          <View style={styles.vocabContent}>
            <View style={styles.vocabTopRow}>
              <ThemedText style={styles.vocabExpression} numberOfLines={1}>
                {item.expression || reading}
              </ThemedText>
              {showReading && (
                <ThemedText style={styles.vocabReadingInline} numberOfLines={1}>
                  {reading}
                </ThemedText>
              )}
            </View>
            <ThemedText style={styles.vocabMeaning} numberOfLines={1}>
              {item.meanings[0]}
            </ThemedText>
          </View>

          <View
            style={[
              styles.checkbox,
              isSelected
                ? { backgroundColor: tintColor, borderColor: tintColor }
                : { borderColor: "#9CA3AF" },
            ]}
          >
            {isSelected && <Text style={styles.checkboxCheck}>✓</Text>}
          </View>
        </TouchableOpacity>
      );
    },
    [cardBgColor, handleToggleVocab, selectedVocabIds, tintColor],
  );

  const renderCharacterItem = useCallback(
    ({ item }: ListRenderItemInfo<string>) => {
      const isSelected = selectedCharacters.has(item);
      return (
        <View style={styles.characterCell}>
          <TouchableOpacity
            style={styles.characterTouch}
            activeOpacity={1}
            onPress={() => handleToggleCharacter(item)}
          >
            <KanjiThumbnail
              character={item}
              size={50}
              isSelected={isSelected}
            />
            {isSelected && (
              <View style={[styles.checkmark, { backgroundColor: tintColor }]}>
                <Text style={styles.checkmarkText}>✓</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      );
    },
    [handleToggleCharacter, selectedCharacters, tintColor],
  );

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
        {isVocabMode ? (
          <FlatList
            ref={flatListRef}
            data={showSelection ? availableVocab : []}
            keyExtractor={(item) => String(item.id)}
            renderItem={renderVocabItem}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={listHeader}
            ItemSeparatorComponent={() => <View style={styles.listGap} />}
            contentContainerStyle={styles.content}
            ListEmptyComponent={
              showSelection ? (
                <Card variant="outlined">
                  <ThemedText style={styles.emptyText}>
                    {loadingCharacters
                      ? t("common.loading")
                      : t("decks.noVocabFound")}
                  </ThemedText>
                </Card>
              ) : null
            }
          />
        ) : (
          <FlatList
            ref={flatListRef}
            data={showSelection ? availableCharacters : []}
            keyExtractor={(item) => item}
            renderItem={renderCharacterItem}
            numColumns={5}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={listHeader}
            contentContainerStyle={styles.content}
            ListEmptyComponent={
              showSelection ? (
                <Card variant="outlined">
                  <ThemedText style={styles.emptyText}>
                    {loadingCharacters
                      ? t("common.loading")
                      : t("decks.noCharactersFound")}
                  </ThemedText>
                </Card>
              ) : null
            }
          />
        )}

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
  header: {},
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
  selectionHeader: {
    gap: 8,
  },
  selectionHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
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
  selectionButtonsRow: {
    flexDirection: "row",
    gap: 12,
  },
  selectedCountText: {
    opacity: 0.7,
    fontSize: 12,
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
  listGap: {
    height: 8,
  },
  characterCell: {
    flex: 1,
    alignItems: "center",
    marginBottom: 8,
  },
  characterTouch: {
    position: "relative",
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
  vocabItem: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: "transparent",
  },
  vocabContent: {
    flex: 1,
  },
  vocabTopRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
  },
  vocabExpression: {
    fontSize: 18,
    fontWeight: "600",
    flexShrink: 1,
  },
  vocabReadingInline: {
    fontSize: 14,
    opacity: 0.7,
    flexShrink: 1,
  },
  vocabMeaning: {
    fontSize: 12,
    opacity: 0.6,
    marginTop: 4,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    justifyContent: "center",
    alignItems: "center",
    marginLeft: 12,
  },
  checkboxCheck: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "bold",
  },
});
