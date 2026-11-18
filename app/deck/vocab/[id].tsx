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
import {
  Card,
  Button,
  PracticeTypePicker,
  type PracticeType,
} from "@/components/ui";
import { PracticeGroupCard } from "@/components/practice-group-card";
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
      };
      await work()
        .catch((error) => {
          console.error("Failed to load deck:", error);
        });
      setLoading(false);
    })();
  }, [id]);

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

  const getSrsBorderColor = (expressionId: number): string => {
    const status = srsStatusMap.get(expressionId) || "new";
    return srsColors[status];
  };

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

  const renderGroup = ({ item, index }: ListRenderItemInfo<VocabGroup>) => {
      const items = item.entries.map((entry) => ({
        id: entry.expressionId,
        displayText:
          entry.vocab?.expression || entry.vocab?.kanaExpression || "",
        borderColor: getSrsBorderColor(entry.expressionId),
      }));

      return (
        <PracticeGroupCard
          groupIndex={item.index}
          label={item.label}
          items={items}
          onPractice={() => startPractice(item)}
          onItemPress={(itemData) => handleVocabPress(itemData.id as number)}
          variant="vocab"
          style={index % 2 === 0 ? styles.groupCardLeft : styles.groupCardRight}
        />
      );
  };

  const header = (
      <>
        {/* Practice Type Selection */}
        <View style={styles.pickerRow}>
          <ThemedText type="defaultSemiBold">{t("practice.type")}:</ThemedText>
          <PracticeTypePicker
            value={practiceType}
            onChange={setPracticeType}
            types={[0, 1, 2, 3]}
          />
        </View>

        {/* SRS Legend */}
        <View style={styles.legendContainer}>
          <View style={styles.legendItem}>
            <View
              style={[styles.legendDot, { backgroundColor: srsColors.new }]}
            />
            <ThemedText style={styles.legendText}>
              {t("stats.newKanji")}
            </ThemedText>
          </View>
          <View style={styles.legendItem}>
            <View
              style={[
                styles.legendDot,
                { backgroundColor: srsColors.learning },
              ]}
            />
            <ThemedText style={styles.legendText}>
              {t("stats.learningKanji")}
            </ThemedText>
          </View>
          <View style={styles.legendItem}>
            <View
              style={[styles.legendDot, { backgroundColor: srsColors.due }]}
            />
            <ThemedText style={styles.legendText}>
              {t("stats.dueKanji")}
            </ThemedText>
          </View>
          <View style={styles.legendItem}>
            <View
              style={[
                styles.legendDot,
                { backgroundColor: srsColors.mastered },
              ]}
            />
            <ThemedText style={styles.legendText}>
              {t("stats.masteredKanji")}
            </ThemedText>
          </View>
        </View>

        {/* Practice All Button */}
        {entries.length > 0 && (
          <Card variant="elevated" style={styles.allCard}>
            <View style={styles.allCardContent}>
              <View>
                <ThemedText type="defaultSemiBold">
                  {t("practice.practiceAll")}
                </ThemedText>
                <ThemedText style={styles.allCardSubtitle}>
                  {entries.length} {t("practice.vocab").toLowerCase()}
                </ThemedText>
              </View>
              <Button
                title={t("practice.startSession")}
                onPress={startAllPractice}
                variant="primary"
                size="small"
              />
            </View>
          </Card>
        )}

        {/* Groups */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("practice.groups")}
          </ThemedText>
        </View>
      </>
  );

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
            <View style={styles.headerButtons}>
              <Pressable
                onPress={() => router.push(`/deck/vocab/edit/${id}`)}
                style={({ pressed }) => [pressed && { opacity: 0.7 }]}
              >
                <ThemedText style={{ color: tintColor }}>
                  {t("common.edit")}
                </ThemedText>
              </Pressable>
              <Pressable
                onPress={handleDeleteDeck}
                style={({ pressed }) => [pressed && { opacity: 0.7 }]}
              >
                <ThemedText style={{ color: "#EF4444" }}>
                  {t("common.delete")}
                </ThemedText>
              </Pressable>
            </View>
          ),
        }}
      />
      <SafeAreaView
        style={[styles.container, { backgroundColor }]}
        edges={["bottom"]}
      >
        <FlatList
          contentInsetAdjustmentBehavior="automatic"
          data={groups}
          keyExtractor={(item) => String(item.index)}
          renderItem={renderGroup}
          numColumns={2}
          ListHeaderComponent={header}
          ListEmptyComponent={
            <Card variant="outlined" style={styles.emptyCard}>
              <ThemedText style={styles.emptyText}>
                {t("decks.emptyDeck")}
              </ThemedText>
            </Card>
          }
          contentContainerStyle={styles.content}
          removeClippedSubviews
          initialNumToRender={10}
          windowSize={7}
        />
      </SafeAreaView>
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
  headerButtons: {
    flexDirection: "row",
    gap: 16,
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
  pickerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 16,
  },
  legendContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendText: {
    fontSize: 11,
    opacity: 0.8,
  },
  allCard: {
    marginBottom: 24,
  },
  allCardContent: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  allCardSubtitle: {
    fontSize: 12,
    opacity: 0.7,
    marginTop: 2,
  },
  emptyCard: {
    alignItems: "center",
    paddingVertical: 32,
  },
  emptyText: {
    opacity: 0.7,
  },
  groupCardLeft: {
    marginRight: 6,
  },
  groupCardRight: {
    marginLeft: 6,
  },
});
