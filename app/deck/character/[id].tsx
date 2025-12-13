import { useState, useEffect, useMemo, useCallback } from "react";
import {
  StyleSheet,
  FlatList,
  type ListRenderItemInfo,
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
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import {
  useThemeColor,
  useEffectiveColorScheme,
} from "@/hooks/use-theme-color";
import {
  Card,
  Button,
  PracticeTypePicker,
  type PracticeType,
} from "@/components/ui";
import { KanjiThumbnail } from "@/components/kanji";
import {
  getLetterDeck,
  getLetterDeckEntries,
  getCharactersSrsStatus,
  deleteLetterDeck,
  type SrsDisplayStatus,
} from "@/db";
import { Colors } from "@/constants/theme";
import type { LetterDeck, LetterDeckEntry } from "@/types";

const GROUP_SIZE = 6;

// Practice route mapping (index corresponds to PracticeType: 0 = writing, 1 = reading)
const CHARACTER_PRACTICE_ROUTES = ["writing", "reading"] as const;

interface CharacterGroup {
  index: number;
  characters: string[];
  label: string;
}

export default function DeckPracticeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id, practiceType: initialPracticeType } = useLocalSearchParams<{
    id: string;
    practiceType?: string;
  }>();
  const colorScheme = useEffectiveColorScheme();

  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");

  const [deck, setDeck] = useState<LetterDeck | null>(null);
  const [entries, setEntries] = useState<LetterDeckEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [practiceType, setPracticeType] = useState<PracticeType>(
    initialPracticeType === "reading" ? 1 : 0,
  );
  const [srsStatusMap, setSrsStatusMap] = useState<
    Map<string, SrsDisplayStatus>
  >(new Map());

  // SRS colors based on theme
  const srsColors = useMemo(
    () => ({
      new: Colors[colorScheme].srsNew,
      learning: Colors[colorScheme].srsLearning,
      due: Colors[colorScheme].srsDue,
      mastered: Colors[colorScheme].srsMastered,
    }),
    [colorScheme],
  );

  useEffect(() => {
    (async () => {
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
    })();
  }, [id]);

  const loadSrsStatus = useCallback(async () => {
    if (!entries.length) return;
    const characters = entries.map((e) => e.character);
    const statusMap = await getCharactersSrsStatus(characters, practiceType);
    setSrsStatusMap(statusMap);
  }, [entries, practiceType]);

  // Reload SRS status when screen comes into focus (after returning from practice)
  useFocusEffect(
    useCallback(() => {
      loadSrsStatus();
    }, [loadSrsStatus]),
  );

  // Split characters into groups of GROUP_SIZE
  const groups: CharacterGroup[] = useMemo(() => {
    const result: CharacterGroup[] = [];
    for (let i = 0; i < entries.length; i += GROUP_SIZE) {
      const groupCharacters = entries
        .slice(i, i + GROUP_SIZE)
        .map((e) => e.character);
      result.push({
        index: result.length,
        characters: groupCharacters,
        label: `${i + 1}-${Math.min(i + GROUP_SIZE, entries.length)}`,
      });
    }
    return result;
  }, [entries]);

  const getSrsBorderColor = useCallback(
    (character: string): string => {
      const status = srsStatusMap.get(character) || "new";
      return srsColors[status];
    },
    [srsColors, srsStatusMap],
  );

  const startPractice = useCallback(
    (group: CharacterGroup) => {
      const charactersParam = encodeURIComponent(group.characters.join(","));
      const route = CHARACTER_PRACTICE_ROUTES[practiceType as 0 | 1];
      router.push(
        `/practice/character/${route}?characters=${charactersParam}`,
      );
    },
    [practiceType, router],
  );

  const startAllPractice = useCallback(() => {
    const charactersParam = encodeURIComponent(
      entries.map((e) => e.character).join(","),
    );
    const route = CHARACTER_PRACTICE_ROUTES[practiceType as 0 | 1];
    router.push(
      `/practice/character/${route}?characters=${charactersParam}`,
    );
  }, [entries, practiceType, router]);

  const renderGroup = useCallback(
    ({ item, index }: ListRenderItemInfo<CharacterGroup>) => {
      const emptySlots = Math.max(0, 3 - (item.characters.length % 3 || 3));
      return (
        <Card
          variant="outlined"
          style={[
            styles.groupCard,
            index % 2 === 0 ? styles.groupCardLeft : styles.groupCardRight,
          ]}
          onPress={() => startPractice(item)}
        >
          <View style={styles.groupHeader}>
            <ThemedText type="defaultSemiBold" style={styles.groupTitle}>
              {t("practice.group")} {item.index + 1}
            </ThemedText>
            <ThemedText style={styles.groupLabel}>({item.label})</ThemedText>
          </View>

          <View style={styles.charactersGrid}>
            {item.characters.map((char) => (
              <View
                key={char}
                style={[
                  styles.characterWrapper,
                  {
                    borderColor: getSrsBorderColor(char),
                    borderWidth: 2,
                    borderRadius: 6,
                  },
                ]}
              >
                <KanjiThumbnail character={char} size={32} />
              </View>
            ))}
            {Array.from({ length: emptySlots }).map((_, i) => (
              <View
                key={`empty-${item.index}-${i}`}
                style={[styles.characterWrapper, styles.emptySlot]}
              />
            ))}
          </View>
        </Card>
      );
    },
    [getSrsBorderColor, startPractice, t],
  );

  const header = useMemo(
    () => (
      <>
        {/* Practice Type Selection */}
        <View style={styles.pickerRow}>
          <ThemedText type="defaultSemiBold">{t("practice.type")}:</ThemedText>
          <PracticeTypePicker value={practiceType} onChange={setPracticeType} />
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
                  {entries.length} {t("decks.characters").toLowerCase()}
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
    ),
    [entries.length, practiceType, srsColors, startAllPractice, t],
  );

  const handleDeleteDeck = () => {
    Alert.alert(t("decks.deleteDeck"), t("decks.confirmDelete"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          if (!id) return;
          try {
            await deleteLetterDeck(parseInt(id, 10));
            router.back();
          } catch (error) {
            console.error("Failed to delete deck:", error);
          }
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
              <TouchableOpacity
                onPress={() => router.push(`/deck/character/edit/${id}`)}
              >
                <ThemedText style={{ color: tintColor }}>
                  {t("common.edit")}
                </ThemedText>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleDeleteDeck}>
                <ThemedText style={{ color: "#EF4444" }}>
                  {t("common.delete")}
                </ThemedText>
              </TouchableOpacity>
            </View>
          ),
        }}
      />
      <SafeAreaView
        style={[styles.container, { backgroundColor }]}
        edges={["bottom"]}
      >
        <FlatList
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
  groupCard: {
    flex: 1,
    padding: 12,
    marginBottom: 12,
  },
  groupCardLeft: {
    marginRight: 6,
  },
  groupCardRight: {
    marginLeft: 6,
  },
  groupHeader: {
    marginBottom: 8,
  },
  groupTitle: {
    fontSize: 13,
  },
  groupLabel: {
    fontSize: 11,
    opacity: 0.6,
  },
  charactersGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
  },
  characterWrapper: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  emptySlot: {
    opacity: 0,
  },
});
