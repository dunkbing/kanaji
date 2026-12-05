import { useState, useEffect } from "react";
import {
  StyleSheet,
  FlatList,
  type ListRenderItemInfo,
  View,
  Pressable,
  Alert,
} from "react-native";
import {
  useLocalSearchParams,
  useRouter,
  Stack,
} from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import {
  useThemeColor,
  useEffectiveColorScheme,
} from "@/hooks/use-theme-color";
import { useOnFocus } from "@/hooks/use-on-focus";
import { useResponsive } from "@/hooks/use-responsive";
import { Card, Button, type PracticeType } from "@/components/ui";
import { IconSymbol, type IconSymbolName } from "@/components/ui/icon-symbol";
import {
  getVocabDeck,
  getVocabDeckEntries,
  getVocabByIds,
  getVocabSrsStatus,
  deleteVocabDeck,
  type SrsDisplayStatus,
} from "@/db";
import { Colors } from "@/constants/theme";
import type { VocabDeck, VocabDeckEntry } from "@/types";
import type { VocabWord } from "@/db/repositories/vocabRepository";

const GROUP_SIZE = 6;

const PRACTICE_TYPES: { type: PracticeType; labelKey: string; icon: IconSymbolName }[] = [
  { type: 0, labelKey: "practice.writing", icon: "pencil.and.outline" },
  { type: 1, labelKey: "practice.reading", icon: "book.fill" },
  { type: 2, labelKey: "practice.vocabFlashcard", icon: "rectangle.fill.on.rectangle.fill" },
  { type: 3, labelKey: "practice.jlptDrill", icon: "doc.text.fill" },
];

// Vocab practice route mapping
const VOCAB_PRACTICE_ROUTES = [
  "writing",
  "reading",
  "flashcard",
  "jlpt",
] as const;

interface VocabEntryWithData extends VocabDeckEntry {
  vocab: VocabWord | null;
}

interface VocabGroup {
  index: number;
  entries: VocabEntryWithData[];
  label: string;
}

export default function VocabDeckDetailScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id, practiceType: initialPracticeType } = useLocalSearchParams<{
    id: string;
    practiceType?: string;
  }>();
  const colorScheme = useEffectiveColorScheme();

  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");
  const mutedColor = useThemeColor({}, "muted");
  const sunken = useThemeColor({}, "cardBackground");
  const accentSoft = useThemeColor({}, "accentSoft");
  const accentText = useThemeColor({}, "accentText");
  const { isTablet, contentPadding } = useResponsive();
  const columns = isTablet ? 2 : 1;

  const [deck, setDeck] = useState<VocabDeck | null>(null);
  const [entries, setEntries] = useState<VocabEntryWithData[]>([]);
  const [loading, setLoading] = useState(true);
  const [practiceType, setPracticeType] = useState<PracticeType>(() => {
    const index = VOCAB_PRACTICE_ROUTES.findIndex(
      (route) => route === initialPracticeType,
    );
    return index === -1 ? 0 : (index as PracticeType);
  });
  const [srsStatusMap, setSrsStatusMap] = useState<
    Map<number, SrsDisplayStatus>
  >(new Map());

  // SRS colors based on theme
  const srsColors = {
    new: Colors[colorScheme].srsNew,
    learning: Colors[colorScheme].srsLearning,
    due: Colors[colorScheme].srsDue,
    mastered: Colors[colorScheme].srsMastered,
  };

  useEffect(() => {
    (async () => {
      if (!id) return;

      const work = async () => {
        const deckId = parseInt(id, 10);
        const [deckData, entriesData] = await Promise.all([
          getVocabDeck(deckId),
          getVocabDeckEntries(deckId),
        ]);
        setDeck(deckData);

        // Load vocab data in batch (avoids N+1 queries)
        const expressionIds = entriesData.map((e) => e.expressionId);
        const vocabList = await getVocabByIds(expressionIds);
        const vocabById = new Map<number, VocabWord>();
        for (const vocab of vocabList) vocabById.set(vocab.id, vocab);

        const entriesWithData: VocabEntryWithData[] = entriesData.map(
          (entry) => ({
            ...entry,
            vocab: vocabById.get(entry.expressionId) ?? null,
          }),
        );
        setEntries(entriesWithData);
        // Statuses for this practice type (focus alone can run before the entries load)
        setSrsStatusMap(await getVocabSrsStatus(expressionIds, practiceType));
      };
      await work()
        .catch((error) => {
          console.error("Failed to load deck:", error);
        });
      setLoading(false);
    })();
  }, [id, practiceType]);

  const loadSrsStatus = async () => {
    if (!entries.length) return;
    const expressionIds = entries.map((e) => e.expressionId);
    const statusMap = await getVocabSrsStatus(expressionIds, practiceType);
    setSrsStatusMap(statusMap);
  };

  // Reload SRS status when screen comes into focus (after returning from practice)
  // Reload when the screen gains focus (e.g. back from practice)
  useOnFocus(() => {
    loadSrsStatus();
  });

  // Split vocab into groups of GROUP_SIZE
  const groups: VocabGroup[] = (() => {
    const result: VocabGroup[] = [];
    for (let i = 0; i < entries.length; i += GROUP_SIZE) {
      const groupEntries = entries.slice(i, i + GROUP_SIZE);
      result.push({
        index: result.length,
        entries: groupEntries,
        label: `${i + 1}-${Math.min(i + GROUP_SIZE, entries.length)}`,
      });
    }
    return result;
  })();

  const getSrsColor = (expressionId: number): string =>
    srsColors[srsStatusMap.get(expressionId) ?? "new"];

  const startPractice = (group: VocabGroup) => {
    const vocabIds = group.entries.map((e) => e.expressionId).join(",");
    router.push(
      `/practice/vocab/${VOCAB_PRACTICE_ROUTES[practiceType]}?vocabIds=${vocabIds}`,
    );
  };

  const startAllPractice = () => {
    const vocabIds = entries.map((e) => e.expressionId).join(",");
    router.push(
      `/practice/vocab/${VOCAB_PRACTICE_ROUTES[practiceType]}?vocabIds=${vocabIds}`,
    );
  };

  const handleVocabPress = (expressionId: number) => {
    router.push(`/vocab/${expressionId}`);
  };

  const counts = { new: 0, learning: 0, due: 0, mastered: 0 };
  for (const e of entries) counts[srsStatusMap.get(e.expressionId) ?? "new"]++;
  const legend = [
    { key: "new", label: t("stats.newKanji") },
    { key: "learning", label: t("stats.learningKanji") },
    { key: "due", label: t("stats.dueKanji") },
    { key: "mastered", label: t("stats.masteredKanji") },
  ] as const;

  // One group per row: number, word chips with a status mark, play button
  const renderGroup = ({ item }: ListRenderItemInfo<VocabGroup>) => (
    <Card style={[styles.groupRow, columns > 1 && styles.groupRowGrid]}>
      <View style={styles.groupLabel}>
        <ThemedText style={styles.groupNumber}>{item.index + 1}</ThemedText>
        <ThemedText style={[styles.groupRange, { color: mutedColor }]}>{item.label}</ThemedText>
      </View>
      <View style={styles.words}>
        {item.entries.map((entry) => (
          <Pressable
            key={entry.expressionId}
            onPress={() => handleVocabPress(entry.expressionId)}
            style={({ pressed }) => [styles.word, { backgroundColor: sunken }, pressed && { opacity: 0.7 }]}
          >
            <View style={[styles.wordMark, { backgroundColor: getSrsColor(entry.expressionId) }]} />
            <ThemedText style={styles.wordText} numberOfLines={1}>
              {entry.vocab?.expression || entry.vocab?.kanaExpression || ""}
            </ThemedText>
          </Pressable>
        ))}
      </View>
      <Pressable
        onPress={() => startPractice(item)}
        accessibilityRole="button"
        accessibilityLabel={t("practice.startSession")}
        style={({ pressed }) => [styles.play, { backgroundColor: accentSoft }, pressed && { opacity: 0.7 }]}
      >
        <IconSymbol name="play.fill" size={14} color={accentText} />
      </Pressable>
    </Card>
  );

  const header = (
    <>
      {/* Practice type: four pills */}
      <View style={styles.types}>
        {PRACTICE_TYPES.map(({ type, labelKey, icon }) => {
          const on = practiceType === type;
          return (
            <Pressable
              key={type}
              onPress={() => setPracticeType(type)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[styles.type, { backgroundColor: on ? accentSoft : sunken }]}
            >
              <IconSymbol name={icon} size={15} color={on ? accentText : mutedColor} />
              <ThemedText style={[styles.typeText, { color: on ? accentText : mutedColor }]} numberOfLines={1}>
                {t(labelKey)}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      {/* Status summary: one stacked bar with counts */}
      {entries.length > 0 && (
        <Card style={styles.summary}>
          <View style={[styles.summaryBar, { backgroundColor: sunken }]}>
            {legend.map(({ key }) => (
              <View key={key} style={{ flex: counts[key], backgroundColor: srsColors[key] }} />
            ))}
          </View>
          <View style={styles.legendRow}>
            {legend.map(({ key, label }) => (
              <View key={key} style={styles.legendItem}>
                <ThemedText style={styles.legendCount}>{counts[key]}</ThemedText>
                <View style={styles.legendLabelRow}>
                  <View style={[styles.legendDot, { backgroundColor: srsColors[key] }]} />
                  <ThemedText style={[styles.legendText, { color: mutedColor }]} numberOfLines={1}>
                    {label}
                  </ThemedText>
                </View>
              </View>
            ))}
          </View>
        </Card>
      )}

      <ThemedText type="subtitle" style={styles.sectionTitle}>
        {t("practice.groups")}
      </ThemedText>
    </>
  );

  // Edit and Delete live in the "…" menu
  const showMenu = () => {
    Alert.alert(deck?.name ?? "", undefined, [
      { text: t("common.edit"), onPress: () => router.push(`/deck/vocab/edit/${id}`) },
      { text: t("common.delete"), style: "destructive", onPress: handleDeleteDeck },
      { text: t("common.cancel"), style: "cancel" },
    ]);
  };

  const handleDeleteDeck = () => {
    Alert.alert(t("decks.deleteDeck"), t("decks.confirmDelete"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          if (!id) return;
          const work = async () => {
            await deleteVocabDeck(parseInt(id, 10));
            router.back();
          };
          await work()
            .catch((error) => {
              console.error("Failed to delete deck:", error);
            });
        },
      },
    ]);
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
          headerBackTitle: t("common.back"),
          headerRight: () => (
            <Pressable
              onPress={showMenu}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={t("common.edit")}
              style={({ pressed }) => [pressed && { opacity: 0.7 }]}
            >
              <IconSymbol name="ellipsis.circle" size={24} color={tintColor} />
            </Pressable>
          ),
        }}
      />
      <SafeAreaView
        style={[styles.container, { backgroundColor }]}
        edges={["bottom"]}
      >
        <FlatList
          contentInsetAdjustmentBehavior="automatic"
          key={`vocab-list-${columns}`}
          data={groups}
          keyExtractor={(item) => String(item.index)}
          renderItem={renderGroup}
          numColumns={columns}
          ListHeaderComponent={header}
          ListEmptyComponent={
            <Card variant="outlined" style={styles.emptyCard}>
              <ThemedText style={styles.emptyText}>
                {t("decks.emptyDeck")}
              </ThemedText>
            </Card>
          }
          contentContainerStyle={[styles.content, { padding: contentPadding }]}
          removeClippedSubviews
          initialNumToRender={10}
          windowSize={7}
        />
        {entries.length > 0 && (
          <View style={[styles.bottomBar, { paddingHorizontal: contentPadding }]}>
            <Button
              title={`${t("practice.practiceAll")} · ${entries.length}`}
              onPress={startAllPractice}
              size="large"
            />
          </View>
        )}
      </SafeAreaView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { justifyContent: "center", alignItems: "center" },
  content: { paddingBottom: 110 },
  sectionTitle: { marginTop: 20, marginBottom: 10 },
  types: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 14 },
  type: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 14, flexGrow: 1, flexBasis: "45%" },
  typeText: { fontSize: 14, fontWeight: "700", flexShrink: 1 },
  summary: { gap: 12 },
  summaryBar: { flexDirection: "row", height: 10, borderRadius: 5, overflow: "hidden" },
  legendRow: { flexDirection: "row" },
  legendItem: { flex: 1 },
  legendCount: { fontSize: 20, lineHeight: 26, fontWeight: "800" },
  legendLabelRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  legendDot: { width: 7, height: 7, borderRadius: 4 },
  legendText: { fontSize: 12, flexShrink: 1 },
  groupRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 10 },
  groupRowGrid: { flex: 1, marginHorizontal: 5 },
  groupLabel: { width: 44 },
  groupNumber: { fontSize: 16, lineHeight: 20, fontWeight: "800" },
  groupRange: { fontSize: 11, lineHeight: 14 },
  words: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 5 },
  word: { flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "100%", borderRadius: 10, paddingVertical: 5, paddingHorizontal: 9 },
  wordMark: { width: 3, height: 14, borderRadius: 2 },
  wordText: { fontSize: 16, lineHeight: 22, fontWeight: "600", flexShrink: 1 },
  play: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  bottomBar: { position: "absolute", left: 0, right: 0, bottom: 0, paddingTop: 12, paddingBottom: 24 },
  emptyCard: { alignItems: "center", paddingVertical: 32 },
  emptyText: { opacity: 0.7 },
});
