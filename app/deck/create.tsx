import { useEffect, useRef, useState } from "react";
import {
  StyleSheet,
  FlatList,
  type ListRenderItemInfo,
  ScrollView,
  View,
  BackHandler,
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
import { IconSymbol } from "@/components/ui/icon-symbol";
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
  MINNA_KANJI,
  getHiraganaCharacters,
  getKatakanaCharacters,
  createVocabDeck,
  addVocabDeckEntry,
  getVocabByClassification,
  getVocabIdsByClassification,
  getAllCharactersWithStrokes,
} from "@/db";
import type { VocabWord } from "@/db/repositories/vocabRepository";
import { HairlineColor } from "@/constants/theme";
import {
  fetchLearnedWanikaniKanji,
  WanikaniError,
} from "@/lib/wanikani-import";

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

// Step 1 picks what to study; step 2 shows the characters, the name and the create button.
type Step = "pick" | "review";

const FEATURED_CHARACTERS: { key: CharacterCategory; glyph: string }[] = [
  { key: "hiragana", glyph: "あ" },
  { key: "katakana", glyph: "ア" },
  { key: "jlpt5", glyph: "日" },
];
const FEATURED_VOCAB: { key: VocabCategory; glyph: string }[] = [
  { key: "jlpt5", glyph: "語" },
];
const EXAM_KEYS = ["jlpt4", "jlpt3", "jlpt2", "jlpt1"] as const;
const TEXTBOOK_SECTIONS = [
  "decks.sectionMinna",
  "decks.sectionGenki",
  "decks.sectionMarugoto",
];
const MORE_SECTIONS = ["decks.sectionGrade", "decks.sectionWanikani"];
const TOPIC_KEYS = Object.keys(VOCAB_TOPIC_KEYS).map(
  (key) => `other${key.slice(1)}` as VocabCategory,
);
// Counts on the pick step that need a query (textbook sizes come from the bundled lists)
const CHARACTER_COUNT_KEYS: CharacterCategory[] = [
  "hiragana",
  "katakana",
  "jlpt5",
  ...EXAM_KEYS,
];
const VOCAB_COUNT_KEYS: VocabCategory[] = [
  "jlpt5",
  ...EXAM_KEYS,
  ...TOPIC_KEYS,
];

async function fetchCharacters(category: CharacterCategory): Promise<string[]> {
  if (category === "hiragana") return getHiraganaCharacters();
  if (category === "katakana") return getKatakanaCharacters();
  const n = parseInt(category.replace(/^[a-z]+/i, ""), 10);
  if (category.startsWith("jlpt")) return getKanjiCharactersByJlptLevel(n);
  if (category.startsWith("grade")) return getKanjiCharactersByGradeLevel(n);
  if (category.startsWith("wanikani")) {
    return getKanjiCharactersByWanikaniLevel(n);
  }
  if (category.startsWith("minna")) return getKanjiCharactersByMinnaLesson(n);
  if (category.startsWith("genki")) return getKanjiCharactersByGenkiLesson(n);
  if (category.startsWith("marugoto")) {
    return getKanjiCharactersByMarugotoLevel(n);
  }
  return [];
}

function vocabClassification(category: VocabCategory): string | null {
  if (category.startsWith("jlpt")) return `n${category.replace("jlpt", "")}`;
  if (category.startsWith("other")) return `o${category.replace("other", "")}`;
  return null;
}

function staticCount(category: string): number | undefined {
  const n = parseInt(category.replace(/^[a-z]+/i, ""), 10);
  if (category.startsWith("minna")) return MINNA_KANJI[n]?.length;
  if (category.startsWith("genki")) return GENKI_KANJI[n]?.length;
  if (category.startsWith("marugoto")) {
    return MARUGOTO_LEVELS[n - 1]?.kanji.length;
  }
  return undefined;
}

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

  const [step, setStep] = useState<Step>("pick");
  const [showMore, setShowMore] = useState(false);
  const [counts, setCounts] = useState<Map<string, number>>(new Map());
  const [deckName, setDeckName] = useState(() => t("decks.newDeck"));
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
    new Set(),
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
    setStep("pick");
    setCounts(new Map());
  }

  // Side-effect cleanup on mode switch (caches & pending work).
  useEffect(() => {
    if (pendingImmediateRef.current !== undefined) {
      clearImmediate(pendingImmediateRef.current);
    }
    characterCacheRef.current.clear();
    vocabCacheRef.current.clear();

    let cancelled = false;
    const load = (): Promise<[string, number][]> =>
      isVocabMode
        ? Promise.all(
            VOCAB_COUNT_KEYS.map(async (key): Promise<[string, number]> => {
              const ids = await getVocabIdsByClassification(
                vocabClassification(key) ?? "",
              );
              return [key, ids.length];
            }),
          )
        : Promise.all(
            CHARACTER_COUNT_KEYS.map(async (key): Promise<[string, number]> => {
              const characters = await fetchCharacters(key);
              characterCacheRef.current.set(key, characters);
              return [key, characters.length];
            }),
          );
    load()
      .then((entries) => {
        if (!cancelled) setCounts(new Map(entries));
      })
      .catch((error) => console.log("Deck counts:", error));
    return () => {
      cancelled = true;
    };
  }, [isVocabMode]);

  // Android back on the review step returns to the pick step (the header arrow does too).
  useEffect(() => {
    if (step !== "review") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setStep("pick");
      return true;
    });
    return () => sub.remove();
  }, [step]);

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
      return;
    }

    const work = async () => {
      const characters = await fetchCharacters(category);
      if (loadRequestIdRef.current !== requestId) return;
      characterCacheRef.current.set(category, characters);
      setAvailableCharacters(characters);
      setSelectedCharacters(new Set(characters));
    };
    await work().catch((error) => {
      console.error("Failed to load characters:", error);
      if (loadRequestIdRef.current !== requestId) return;
      setAvailableCharacters([]);
    });
    if (loadRequestIdRef.current !== requestId) return;
    setLoadingCharacters(false);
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
      return;
    }

    const work = async () => {
      const classification = vocabClassification(category);
      if (!classification) {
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
    await work().catch((error) => {
      console.error("Failed to load vocab:", error);
      if (loadRequestIdRef.current !== requestId) return;
      setAvailableVocab([]);
    });
    if (loadRequestIdRef.current !== requestId) return;
    setLoadingCharacters(false);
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
    if (category === "empty") return t("decks.newDeck");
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
    return t("decks.newDeck");
  };

  const handleSelectCharacterCategory = (category: CharacterCategory) => {
    setStep("review");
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
    await work().catch((error) => {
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
  };

  const handleSelectVocabCategory = (category: VocabCategory) => {
    setStep("review");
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
    await work().catch((error) => {
      console.error("Failed to create deck:", error);
    });
    setSaving(false);
  };

  const canCreate = deckName.trim().length > 0 && !loadingCharacters;

  const isWanikaniImport =
    !isVocabMode && selectedCharacterCategory === "wanikaniLearned";

  const showSelection =
    selectedCategory !== "empty" &&
    !(
      isWanikaniImport &&
      availableCharacters.length === 0 &&
      !loadingCharacters
    );

  const listHeaderSelectedCount = isVocabMode
    ? selectedVocabIds.size
    : selectedCharacters.size;

  const selectCategory = (key: string) => {
    if (isVocabMode) handleSelectVocabCategory(key as VocabCategory);
    else handleSelectCharacterCategory(key as CharacterCategory);
  };

  const countFor = (key: string) => counts.get(key) ?? staticCount(key);

  const itemLabel = (labelKey: string): string => {
    const n = labelKey.replace(/^[a-z]+_/, "");
    if (labelKey.startsWith("wanikani_")) return t("decks.level", { n });
    if (labelKey.startsWith("minna_") || labelKey.startsWith("genki_")) {
      return t("decks.lesson", { n });
    }
    if (labelKey.startsWith("marugoto_")) {
      return MARUGOTO_LEVELS[parseInt(n, 10) - 1]?.level ?? "";
    }
    return t(labelKey);
  };

  const renderChip = (key: string, label: string) => {
    const count = countFor(key);
    return (
      <Pressable
        key={key}
        style={({ pressed }) => [
          styles.categoryCard,
          { backgroundColor: cardBgColor },
          pressed && { opacity: 0.7 },
        ]}
        onPress={() => selectCategory(key)}
      >
        <ThemedText style={styles.categoryLabel}>
          {count === undefined ? label : `${label} · ${count}`}
        </ThemedText>
      </Pressable>
    );
  };

  const sections: CategorySection<string>[] = isVocabMode
    ? VOCAB_CATEGORY_SECTIONS
    : CHARACTER_CATEGORY_SECTIONS;

  const renderSection = (titleKey: string) => {
    const section = sections.find((item) => item.titleKey === titleKey);
    if (!section) return null;
    const expanded = expandedSections.has(titleKey);
    const isHorizontal = titleKey !== "decks.sectionGrade";
    return (
      <View key={titleKey} style={styles.categorySection}>
        <Pressable
          style={({ pressed }) => [
            styles.sectionHeaderRow,
            pressed && { opacity: 0.7 },
          ]}
          onPress={() => toggleSection(titleKey)}
        >
          <View style={styles.sectionHeaderText}>
            <ThemedText type="defaultSemiBold">{t(titleKey)}</ThemedText>
            <ThemedText style={styles.sectionDescription}>
              {t(section.descKey)}
            </ThemedText>
          </View>
          <Text style={[styles.chevron, { color: textColor }]}>
            {expanded ? "▼" : "▶"}
          </Text>
        </Pressable>
        {expanded && (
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
              {section.items.map((item) =>
                renderChip(item.key, itemLabel(item.labelKey)),
              )}
            </View>
          </ScrollView>
        )}
      </View>
    );
  };

  const featured = isVocabMode ? FEATURED_VOCAB : FEATURED_CHARACTERS;

  const pickHeader = (
    <View style={styles.header}>
      <ThemedText type="subtitle">{t("decks.whatToStudy")}</ThemedText>

      <ThemedText style={styles.groupLabel}>
        {t("decks.groupStart")} · {t("decks.recommended")}
      </ThemedText>
      <View style={styles.featuredRow}>
        {featured.map(({ key, glyph }) => {
          const count = countFor(key);
          return (
            <Pressable
              key={key}
              style={({ pressed }) => [
                styles.featuredCard,
                { backgroundColor: cardBgColor, borderColor: tintColor },
                pressed && { opacity: 0.7 },
              ]}
              onPress={() => selectCategory(key)}
            >
              <Text style={[styles.featuredGlyph, { color: tintColor }]}>
                {glyph}
              </Text>
              <ThemedText type="defaultSemiBold" numberOfLines={1}>
                {getCategoryDisplayName(key)}
              </ThemedText>
              <ThemedText style={styles.featuredCount}>
                {count === undefined
                  ? " "
                  : t(
                      isVocabMode ? "decks.wordCount" : "decks.characterCount",
                      {
                        count,
                      },
                    )}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      {isVocabMode ? (
        <>
          <ThemedText style={styles.groupLabel}>
            {t("decks.sectionTopics")}
          </ThemedText>
          <View style={styles.categoryGrid}>
            {TOPIC_KEYS.map((key) =>
              renderChip(key, t(VOCAB_TOPIC_KEYS[`o${key.slice(5)}`] ?? "")),
            )}
          </View>
        </>
      ) : (
        <>
          <ThemedText style={styles.groupLabel}>
            {t("decks.groupTextbook")}
          </ThemedText>
          {TEXTBOOK_SECTIONS.map(renderSection)}
        </>
      )}

      <ThemedText style={styles.groupLabel}>{t("decks.groupExam")}</ThemedText>
      <View style={styles.categoryGrid}>
        {EXAM_KEYS.map((key) => renderChip(key, getCategoryDisplayName(key)))}
      </View>

      <Pressable
        style={({ pressed }) => [styles.moreRow, pressed && { opacity: 0.7 }]}
        hitSlop={12}
        onPress={() => setShowMore((value) => !value)}
      >
        <ThemedText style={[styles.groupLabel, styles.moreLabel]}>
          {t("decks.groupMore")} {showMore ? "▲" : "▼"}
        </ThemedText>
      </Pressable>
      {showMore && (
        <>
          {!isVocabMode && MORE_SECTIONS.map(renderSection)}
          <Pressable
            style={({ pressed }) => [
              styles.emptyRow,
              pressed && { opacity: 0.7 },
            ]}
            onPress={() => selectCategory("empty")}
          >
            <ThemedText type="defaultSemiBold">
              {t("decks.startEmpty")}
            </ThemedText>
            <ThemedText style={styles.sectionDescription}>
              {t("decks.startEmptyDesc")}
            </ThemedText>
          </Pressable>
        </>
      )}
    </View>
  );

  const reviewHeader = (
    <View style={styles.header}>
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
          selectTextOnFocus
        />
      </View>

      {selectedCategory === "empty" && (
        <ThemedText style={styles.sectionDescription}>
          {t("decks.startEmptyDesc")}
        </ThemedText>
      )}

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
            // Not secureTextEntry: iOS 27's masked field crashed when RN set the cursor (Sentry KANAJI-6)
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

  const listHeader = step === "pick" ? pickHeader : reviewHeader;
  const showList = step === "review" && showSelection;
  const createTitle =
    listHeaderSelectedCount === 0
      ? t("decks.createEmpty")
      : t(
          isVocabMode ? "decks.createWithWords" : "decks.createWithCharacters",
          {
            count: listHeaderSelectedCount,
          },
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
          <KanjiThumbnail character={item} size={50} isSelected={isSelected} />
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
          title:
            step === "pick"
              ? t("decks.createDeck")
              : getCategoryDisplayName(selectedCategory),
          // iOS swipe-back would leave the screen; on step 2 back means "pick again"
          gestureEnabled: step === "pick",
          headerLeft:
            step === "review"
              ? () => (
                  <Pressable
                    onPress={() => setStep("pick")}
                    hitSlop={12}
                    style={styles.headerBack}
                    accessibilityRole="button"
                    accessibilityLabel={t("common.back")}
                  >
                    <IconSymbol
                      name="chevron.left"
                      size={24}
                      color={textColor}
                    />
                  </Pressable>
                )
              : undefined,
        }}
      />
      <SafeAreaView
        style={[styles.container, { backgroundColor }]}
        edges={["bottom"]}
      >
        {isVocabMode ? (
          <FlatList
            ref={flatListRef}
            data={showList ? availableVocab : []}
            keyExtractor={(item) => String(item.id)}
            renderItem={renderVocabItem}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentInsetAdjustmentBehavior="automatic"
            ListHeaderComponent={listHeader}
            ItemSeparatorComponent={() => <View style={styles.listGap} />}
            contentContainerStyle={styles.content}
            ListEmptyComponent={
              showList ? (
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
            data={showList ? availableCharacters : []}
            keyExtractor={(item) => item}
            renderItem={renderCharacterItem}
            numColumns={5}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentInsetAdjustmentBehavior="automatic"
            ListHeaderComponent={listHeader}
            contentContainerStyle={styles.content}
            ListEmptyComponent={
              showList ? (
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

        {step === "review" && (
          <View style={[styles.footer, { backgroundColor }]}>
            <Button
              title={createTitle}
              onPress={handleCreate}
              variant="primary"
              size="large"
              loading={saving}
              disabled={!canCreate}
            />
          </View>
        )}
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
  headerBack: {
    paddingRight: 16,
  },
  groupLabel: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.5,
    textTransform: "uppercase",
    opacity: 0.6,
    marginTop: 24,
    marginBottom: 8,
  },
  featuredRow: {
    flexDirection: "row",
    gap: 8,
  },
  featuredCard: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1.5,
    gap: 2,
  },
  featuredGlyph: {
    fontSize: 30,
    lineHeight: 40,
  },
  featuredCount: {
    fontSize: 12,
    opacity: 0.6,
  },
  moreRow: {
    alignSelf: "flex-start",
  },
  moreLabel: {
    opacity: 0.8,
  },
  emptyRow: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#9CA3AF",
    marginTop: 8,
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
