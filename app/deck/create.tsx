import { useEffect, useRef, useState } from "react";
import {
  StyleSheet,
  FlatList,
  type ListRenderItemInfo,
  ScrollView,
  View,
  Pressable,
  type FlatList as FlatListType,
} from "react-native";
import { TextInput, Text } from "@/components/app-text";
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
  getKanjiCharactersByMinnaLesson,
  getKanjiCharactersByGenkiLesson,
  getKanjiCharactersByMarugotoLevel,
  GENKI_KANJI,
  MARUGOTO_LEVELS,
  getHiraganaCharacters,
  getKatakanaCharacters,
  createVocabDeck,
  addVocabDeckEntry,
  getVocabByClassification,
  getAllCharactersWithStrokes,
} from "@/db";
import type { VocabWord } from "@/db/repositories/vocabRepository";
import { HairlineColor } from "@/constants/theme";
import { fetchLearnedWanikaniKanji, WanikaniError } from "@/lib/wanikani-import";

type CharacterCategory =
  | "empty"
  | "hiragana"
  | "katakana"
  | `jlpt${1 | 2 | 3 | 4 | 5}`
  | `grade${1 | 2 | 3 | 4 | 5 | 6 | 8 | 9 | 10}`
  | `wanikani${number}`
  | "wanikaniLearned"
  | `minna${number}`
  | `genki${number}`
  | `marugoto${number}`;

type VocabCategory = "empty" | `jlpt${1 | 2 | 3 | 4 | 5}` | `other${number}`;

interface CategorySection<T> {
  titleKey: string;
  descKey: string;
  items: { key: T; labelKey: string }[];
}

// Keys for vocab topic translations
const VOCAB_TOPIC_KEYS: { [key: string]: string } = {
  o1: "decks.topicTimeHours",
  o2: "decks.topicWeekdays",
  o3: "decks.topicMonths",
  o4: "decks.topicNumbers",
  o5: "decks.topicVerbs",
  o6: "decks.topicColors",
  o7: "decks.topicFood",
  o8: "decks.topicPlaces",
  o9: "decks.topicTransportation",
  o10: "decks.topicBodyParts",
  o11: "decks.topicFamily",
  o12: "decks.topicNature",
};

const CHARACTER_CATEGORY_SECTIONS: CategorySection<CharacterCategory>[] = [
  {
    titleKey: "decks.sectionBasic",
    descKey: "decks.sectionBasicDesc",
    items: [
      { key: "empty", labelKey: "decks.emptyDeck" },
      { key: "hiragana", labelKey: "decks.hiragana" },
      { key: "katakana", labelKey: "decks.katakana" },
    ],
  },
  {
    titleKey: "decks.sectionMinna",
    descKey: "decks.sectionMinnaDesc",
    items: Array.from({ length: 50 }, (_, i) => ({
      key: `minna${i + 1}` as CharacterCategory,
      labelKey: `minna_${i + 1}`, // Special handling needed
    })),
  },
  {
    titleKey: "decks.sectionGenki",
    descKey: "decks.sectionGenkiDesc",
    items: Object.keys(GENKI_KANJI).map((lesson) => ({
      key: `genki${lesson}` as CharacterCategory,
      labelKey: `genki_${lesson}`, // Special handling needed
    })),
  },
  {
    titleKey: "decks.sectionMarugoto",
    descKey: "decks.sectionMarugotoDesc",
    items: MARUGOTO_LEVELS.map((_, i) => ({
      key: `marugoto${i + 1}` as CharacterCategory,
      labelKey: `marugoto_${i + 1}`, // Special handling needed
    })),
  },
  {
    titleKey: "decks.sectionJlpt",
    descKey: "decks.sectionJlptDesc",
    items: [
      { key: "jlpt5", labelKey: "decks.jlptN5" },
      { key: "jlpt4", labelKey: "decks.jlptN4" },
      { key: "jlpt3", labelKey: "decks.jlptN3" },
      { key: "jlpt2", labelKey: "decks.jlptN2" },
      { key: "jlpt1", labelKey: "decks.jlptN1" },
    ],
  },
  {
    titleKey: "decks.sectionGrade",
    descKey: "decks.sectionGradeDesc",
    items: [
      { key: "grade1", labelKey: "decks.grade1" },
      { key: "grade2", labelKey: "decks.grade2" },
      { key: "grade3", labelKey: "decks.grade3" },
      { key: "grade4", labelKey: "decks.grade4" },
      { key: "grade5", labelKey: "decks.grade5" },
      { key: "grade6", labelKey: "decks.grade6" },
      { key: "grade8", labelKey: "decks.grade8" },
      { key: "grade9", labelKey: "decks.grade9" },
      { key: "grade10", labelKey: "decks.grade10" },
    ],
  },
  {
    titleKey: "decks.sectionWanikani",
    descKey: "decks.sectionWanikaniDesc",
    items: [
      { key: "wanikaniLearned", labelKey: "decks.wanikaniLearned" },
      ...Array.from({ length: 60 }, (_, i) => ({
        key: `wanikani${i + 1}` as CharacterCategory,
        labelKey: `wanikani_${i + 1}`, // Special handling needed
      })),
    ],
  },
];

const VOCAB_CATEGORY_SECTIONS: CategorySection<VocabCategory>[] = [
  {
    titleKey: "decks.sectionBasic",
    descKey: "decks.sectionBasicVocabDesc",
    items: [{ key: "empty", labelKey: "decks.emptyDeck" }],
  },
  {
    titleKey: "decks.sectionJlpt",
    descKey: "decks.sectionJlptDesc",
    items: [
      { key: "jlpt5", labelKey: "decks.jlptN5" },
      { key: "jlpt4", labelKey: "decks.jlptN4" },
      { key: "jlpt3", labelKey: "decks.jlptN3" },
      { key: "jlpt2", labelKey: "decks.jlptN2" },
      { key: "jlpt1", labelKey: "decks.jlptN1" },
    ],
  },
  {
    titleKey: "decks.sectionTopics",
    descKey: "decks.sectionTopicsDesc",
    items: Object.entries(VOCAB_TOPIC_KEYS).map(([key, labelKey]) => ({
      key: `other${key.replace("o", "")}` as VocabCategory,
      labelKey,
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
  const placeholderColor = useThemeColor({}, "placeholder");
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
    new Set(["decks.sectionBasic"]),
  );
  // WaniKani token is kept in memory only, never persisted or logged.
  const [wanikaniToken, setWanikaniToken] = useState("");
  const [wanikaniMessage, setWanikaniMessage] = useState<string | null>(null);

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

  // Reset selections during render when switching between character/vocab mode
  // (the documented "adjust state when input changes" pattern — avoids the extra
  // commit a setState-in-effect would cause).
  const [prevIsVocabMode, setPrevIsVocabMode] = useState(isVocabMode);
  if (isVocabMode !== prevIsVocabMode) {
    setPrevIsVocabMode(isVocabMode);
    setAvailableCharacters([]);
    setAvailableVocab([]);
    setSelectedCharacters(new Set());
    setSelectedVocabIds(new Set());
    setSelectedCharacterCategory("empty");
    setSelectedVocabCategory("empty");
    setLoadingCharacters(false);
  }

  // Side-effect cleanup on mode switch (caches & pending work).
  useEffect(() => {
    if (pendingImmediateRef.current !== undefined) {
      clearImmediate(pendingImmediateRef.current);
    }
    characterCacheRef.current.clear();
    vocabCacheRef.current.clear();
  }, [isVocabMode]);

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

  const scrollToSelection = () => {
    setTimeout(() => {
      flatListRef.current?.scrollToOffset({ offset: 400, animated: true });
    }, 80);
  };

  const loadCharactersForCategory = async (
    category: CharacterCategory,
    requestId: number,
  ) => {
      const cached = characterCacheRef.current.get(category);
      if (cached) {
        if (loadRequestIdRef.current !== requestId) return;
        setAvailableCharacters(cached);
        setSelectedCharacters(new Set(cached));
        setLoadingCharacters(false);
        scrollToSelection();
        return;
      }

      const work = async () => {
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
        } else if (category.startsWith("minna")) {
          const lesson = parseInt(category.replace("minna", ""), 10);
          characters = await getKanjiCharactersByMinnaLesson(lesson);
        } else if (category.startsWith("genki")) {
          const lesson = parseInt(category.replace("genki", ""), 10);
          characters = await getKanjiCharactersByGenkiLesson(lesson);
        } else if (category.startsWith("marugoto")) {
          const index = parseInt(category.replace("marugoto", ""), 10);
          characters = await getKanjiCharactersByMarugotoLevel(index);
        }

        if (loadRequestIdRef.current !== requestId) return;
        characterCacheRef.current.set(category, characters);
        setAvailableCharacters(characters);
        setSelectedCharacters(new Set(characters));
      };
      await work()
        .catch((error) => {
          console.error("Failed to load characters:", error);
          if (loadRequestIdRef.current !== requestId) return;
          setAvailableCharacters([]);
        });
      if (loadRequestIdRef.current !== requestId) return;
      setLoadingCharacters(false);
      scrollToSelection();
  };

  const loadVocabForCategory = async (
    category: VocabCategory,
    requestId: number,
  ) => {
      const cached = vocabCacheRef.current.get(category);
      if (cached) {
        if (loadRequestIdRef.current !== requestId) return;
        setAvailableVocab(cached);
        setSelectedVocabIds(new Set(cached.map((v) => v.id)));
        setLoadingCharacters(false);
        scrollToSelection();
        return;
      }

      const work = async () => {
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
      };
      await work()
        .catch((error) => {
          console.error("Failed to load vocab:", error);
          if (loadRequestIdRef.current !== requestId) return;
          setAvailableVocab([]);
        });
      if (loadRequestIdRef.current !== requestId) return;
      setLoadingCharacters(false);
      scrollToSelection();
  };

  const handleToggleCharacter = (character: string) => {
    setSelectedCharacters((prev) => {
      const next = new Set(prev);
      if (next.has(character)) next.delete(character);
      else next.add(character);
      return next;
    });
  };

  const handleToggleVocab = (vocabId: number) => {
    setSelectedVocabIds((prev) => {
      const next = new Set(prev);
      if (next.has(vocabId)) next.delete(vocabId);
      else next.add(vocabId);
      return next;
    });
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

  const getCategoryDisplayName = (
    category: CharacterCategory | VocabCategory,
  ): string => {
      if (category === "empty") return "New Deck";
      if (category === "hiragana") return t("decks.hiragana");
      if (category === "katakana") return t("decks.katakana");
      if (category === "wanikaniLearned") {
        return `WaniKani ${t("decks.wanikaniLearned")}`;
      }
      if (category.startsWith("jlpt")) {
        const level = category.replace("jlpt", "");
        return `JLPT N${level}`;
      }
      if (category.startsWith("grade")) {
        const grade = category.replace("grade", "");
        return t(`decks.grade${grade}`);
      }
      if (category.startsWith("wanikani")) {
        const level = category.replace("wanikani", "");
        return `WaniKani ${t("decks.level", { n: level })}`;
      }
      if (category.startsWith("minna")) {
        const lesson = category.replace("minna", "");
        return `Minna ${t("decks.lesson", { n: lesson })}`;
      }
      if (category.startsWith("genki")) {
        const lesson = category.replace("genki", "");
        return `Genki ${t("decks.lesson", { n: lesson })}`;
      }
      if (category.startsWith("marugoto")) {
        const index = parseInt(category.replace("marugoto", ""), 10);
        return `Marugoto ${MARUGOTO_LEVELS[index - 1]?.level ?? ""}`.trim();
      }
      if (category.startsWith("other")) {
        const num = category.replace("other", "");
        const topicKey = `o${num}`;
        return t(VOCAB_TOPIC_KEYS[topicKey] || "decks.emptyDeck");
      }
      return "New Deck";
  };

  const handleSelectCharacterCategory = (category: CharacterCategory) => {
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
      setDeckName(getCategoryDisplayName(category));
      setWanikaniMessage(null);

      // "wanikaniLearned" waits for the user to paste a token and tap Import.
      if (category === "empty" || category === "wanikaniLearned") {
        setLoadingCharacters(false);
        return;
      }

      setLoadingCharacters(true);
      pendingImmediateRef.current = setImmediate(() => {
        void loadCharactersForCategory(category, requestId);
      });
  };

  const handleWanikaniImport = async () => {
    const token = wanikaniToken.trim();
    if (!token) return;
    const requestId = ++loadRequestIdRef.current;
    setLoadingCharacters(true);
    setWanikaniMessage(null);
    setAvailableCharacters([]);
    setSelectedCharacters(new Set());

    let message = ""; // always set by work() or its catch
    let characters: string[] = [];
    const work = async () => {
      const [learned, withStrokes] = await Promise.all([
        fetchLearnedWanikaniKanji(token, fetch),
        getAllCharactersWithStrokes(),
      ]);
      const strokeSet = new Set(withStrokes);
      characters = learned.filter((c) => strokeSet.has(c));
      const skipped = learned.length - characters.length;
      if (learned.length === 0) {
        message = t("decks.wanikaniErrorEmpty");
      } else {
        message = t("decks.wanikaniImported", { count: characters.length });
        if (skipped > 0) {
          message += ` ${t("decks.wanikaniSkipped", { count: skipped })}`;
        }
      }
    };
    await work()
      .catch((error) => {
        const kind = error instanceof WanikaniError ? error.kind : "server";
        message =
          kind === "unauthorized"
            ? t("decks.wanikaniErrorUnauthorized")
            : kind === "network"
              ? t("decks.wanikaniErrorNetwork")
              : t("decks.wanikaniErrorServer");
      });

    if (loadRequestIdRef.current !== requestId) return;
    setAvailableCharacters(characters);
    setSelectedCharacters(new Set(characters));
    setWanikaniMessage(message);
    setLoadingCharacters(false);
    if (characters.length > 0) scrollToSelection();
  };

  const handleSelectVocabCategory = (category: VocabCategory) => {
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
      setDeckName(getCategoryDisplayName(category));

      if (category === "empty") {
        setLoadingCharacters(false);
        return;
      }

      setLoadingCharacters(true);
      pendingImmediateRef.current = setImmediate(() => {
        void loadVocabForCategory(category, requestId);
      });
  };

  const handleCreate = async () => {
    if (!deckName.trim()) return;

    setSaving(true);
    const work = async () => {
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
    };
    await work()
      .catch((error) => {
        console.error("Failed to create deck:", error);
      });
    setSaving(false);
  };

  const canCreate = deckName.trim().length > 0;

  const isWanikaniImport =
    !isVocabMode && selectedCharacterCategory === "wanikaniLearned";

  const showSelection =
    selectedCategory !== "empty" &&
    !(isWanikaniImport && availableCharacters.length === 0 && !loadingCharacters);

  const listHeaderSelectedCount = isVocabMode
    ? selectedVocabIds.size
    : selectedCharacters.size;

  const listHeader = (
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
            placeholderTextColor={placeholderColor}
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
          ).map((section) => {
            const sectionTitle = t(section.titleKey);
            const isHorizontal =
              section.titleKey === "decks.sectionWanikani" ||
              section.titleKey === "decks.sectionTopics" ||
              section.titleKey === "decks.sectionMinna" ||
              section.titleKey === "decks.sectionGenki" ||
              section.titleKey === "decks.sectionMarugoto";
            return (
              <View key={section.titleKey} style={styles.categorySection}>
                <Pressable
                  style={({ pressed }) => [
                    styles.sectionHeaderRow,
                    pressed && { opacity: 0.7 },
                  ]}
                  onPress={() => toggleSection(section.titleKey)}
                >
                  <View style={styles.sectionHeaderText}>
                    <ThemedText type="defaultSemiBold">
                      {sectionTitle}
                    </ThemedText>
                    <ThemedText style={styles.sectionDescription}>
                      {t(section.descKey)}
                    </ThemedText>
                  </View>
                  <Text style={[styles.chevron, { color: textColor }]}>
                    {expandedSections.has(section.titleKey) ? "▼" : "▶"}
                  </Text>
                </Pressable>

                {expandedSections.has(section.titleKey) && (
                  <ScrollView
                    horizontal={isHorizontal}
                    showsHorizontalScrollIndicator={false}
                    style={isHorizontal ? styles.horizontalScroll : undefined}
                  >
                    <View
                      style={[
                        styles.categoryGrid,
                        isHorizontal && styles.horizontalGrid,
                      ]}
                    >
                      {section.items.map((cat) => {
                        const isSelected = selectedCategory === cat.key;
                        // Handle WaniKani, Minna, Genki and Marugoto levels specially
                        let label: string;
                        if (cat.labelKey.startsWith("wanikani_")) {
                          label = t("decks.level", {
                            n: cat.labelKey.replace("wanikani_", ""),
                          });
                        } else if (cat.labelKey.startsWith("minna_")) {
                          label = t("decks.lesson", {
                            n: cat.labelKey.replace("minna_", ""),
                          });
                        } else if (cat.labelKey.startsWith("genki_")) {
                          label = t("decks.lesson", {
                            n: cat.labelKey.replace("genki_", ""),
                          });
                        } else if (cat.labelKey.startsWith("marugoto_")) {
                          const index = parseInt(
                            cat.labelKey.replace("marugoto_", ""),
                            10,
                          );
                          label = MARUGOTO_LEVELS[index - 1]?.level ?? "";
                        } else {
                          label = t(cat.labelKey);
                        }
                        return (
                          <Pressable
                            key={cat.key}
                            style={({ pressed }) => [
                              styles.categoryCard,
                              { backgroundColor: cardBgColor },
                              isSelected && {
                                borderColor: tintColor,
                                borderWidth: 2,
                              },
                              cat.key === "empty" && styles.emptyDeckCard,
                              pressed && { opacity: 0.7 },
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
                              {label}
                            </ThemedText>
                          </Pressable>
                        );
                      })}
                    </View>
                  </ScrollView>
                )}
              </View>
            );
          })}
        </View>

        {/* WaniKani learned-kanji import */}
        {isWanikaniImport && (
          <View style={styles.section}>
            <ThemedText type="subtitle" style={styles.sectionTitle}>
              {t("decks.wanikaniTokenLabel")}
            </ThemedText>
            <ThemedText style={[styles.sectionDescription, styles.tokenHelp]}>
              {t("decks.wanikaniTokenHelp")}
            </ThemedText>
            <TextInput
              style={[
                styles.input,
                styles.tokenInput,
                { backgroundColor: inputBgColor, color: textColor },
              ]}
              value={wanikaniToken}
              onChangeText={setWanikaniToken}
              placeholder={t("decks.wanikaniTokenLabel")}
              placeholderTextColor={placeholderColor}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              secureTextEntry
              onSubmitEditing={() => void handleWanikaniImport()}
            />
            <Button
              title={
                loadingCharacters
                  ? t("decks.wanikaniImporting")
                  : t("decks.wanikaniImport")
              }
              onPress={() => void handleWanikaniImport()}
              variant="primary"
              loading={loadingCharacters}
              disabled={!wanikaniToken.trim() || loadingCharacters}
            />
            {wanikaniMessage && (
              <ThemedText style={styles.tokenMessage}>
                {wanikaniMessage}
              </ThemedText>
            )}
          </View>
        )}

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
                  <Pressable
                    onPress={handleSelectAll}
                    style={({ pressed }) => [
                      styles.selectionButton,
                      pressed && { opacity: 0.7 },
                    ]}
                  >
                    <ThemedText style={{ color: tintColor, fontSize: 12 }}>
                      {t("common.all")}
                    </ThemedText>
                  </Pressable>
                  <Pressable
                    onPress={handleDeselectAll}
                    style={({ pressed }) => [
                      styles.selectionButton,
                      pressed && { opacity: 0.7 },
                    ]}
                  >
                    <ThemedText style={{ color: tintColor, fontSize: 12 }}>
                      {t("common.none")}
                    </ThemedText>
                  </Pressable>
                </View>
              </View>
              <ThemedText style={styles.selectedCountText}>
                ({listHeaderSelectedCount} {t("decks.selected")})
              </ThemedText>
            </View>
          </View>
        )}
      </View>
  );

  const renderVocabItem = ({ item }: ListRenderItemInfo<VocabWord>) => {
      const isSelected = selectedVocabIds.has(item.id);

      // Get the reading - prefer kanaExpression, fall back to constructing from furigana
      const reading =
        item.kanaExpression ||
        item.furigana.map((f) => f.annotation || f.text).join("");

      // Only show reading if expression exists and is different from reading
      const showReading = item.expression && item.expression !== reading;

      return (
        <Pressable
          style={({ pressed }) => [
            styles.vocabItem,
            { backgroundColor: cardBgColor },
            isSelected && { borderColor: tintColor },
            pressed && { opacity: 1 },
          ]}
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
        </Pressable>
      );
  };

  const renderCharacterItem = ({ item }: ListRenderItemInfo<string>) => {
      const isSelected = selectedCharacters.has(item);
      return (
        <View style={styles.characterCell}>
          <Pressable
            style={({ pressed }) => [
              styles.characterTouch,
              pressed && { opacity: 1 },
            ]}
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
          </Pressable>
        </View>
      );
  };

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
            contentInsetAdjustmentBehavior="automatic"
            automaticallyAdjustKeyboardInsets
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
              ) : undefined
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
            contentInsetAdjustmentBehavior="automatic"
            automaticallyAdjustKeyboardInsets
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
              ) : undefined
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
    borderTopColor: HairlineColor,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    marginBottom: 12,
  },
  tokenHelp: {
    marginTop: 0,
    marginBottom: 12,
  },
  tokenInput: {
    marginBottom: 12,
  },
  tokenMessage: {
    marginTop: 12,
    fontSize: 14,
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
