import { useState, useEffect, useMemo, useCallback } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  Text,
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
import { Card, Button } from "@/components/ui";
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

// Practice type: 0 = writing, 1 = reading
const PRACTICE_TYPE_WRITING = 0;
const PRACTICE_TYPE_READING = 1;

type PracticeType = "writing" | "reading";

interface CharacterGroup {
  index: number;
  characters: string[];
  label: string;
}

export default function DeckPracticeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const colorScheme = useEffectiveColorScheme();

  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");

  const [deck, setDeck] = useState<LetterDeck | null>(null);
  const [entries, setEntries] = useState<LetterDeckEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [practiceType, setPracticeType] = useState<PracticeType>("writing");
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
    const practiceTypeNum =
      practiceType === "writing"
        ? PRACTICE_TYPE_WRITING
        : PRACTICE_TYPE_READING;
    const statusMap = await getCharactersSrsStatus(characters, practiceTypeNum);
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

  const getSrsBorderColor = (character: string): string => {
    const status = srsStatusMap.get(character) || "new";
    return srsColors[status];
  };

  const startPractice = (group: CharacterGroup) => {
    const charactersParam = encodeURIComponent(group.characters.join(","));
    router.push(
      `/practice/character/${practiceType}?characters=${charactersParam}`,
    );
  };

  const startAllPractice = () => {
    const charactersParam = encodeURIComponent(
      entries.map((e) => e.character).join(","),
    );
    router.push(
      `/practice/character/${practiceType}?characters=${charactersParam}`,
    );
  };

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
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.content}
        >
          {/* Practice Type Selection */}
          <View style={styles.section}>
            <ThemedText type="subtitle" style={styles.sectionTitle}>
              {t("practice.title")}
            </ThemedText>

            <View style={styles.practiceTypesRow}>
              <TouchableOpacity
                style={[
                  styles.practiceTypeCard,
                  practiceType === "writing" && {
                    borderColor: tintColor,
                    borderWidth: 2,
                  },
                ]}
                onPress={() => setPracticeType("writing")}
              >
                <Text style={styles.practiceIcon}>✏️</Text>
                <ThemedText
                  type="defaultSemiBold"
                  style={styles.practiceTypeTitle}
                >
                  {t("practice.writing")}
                </ThemedText>
                {practiceType === "writing" && (
                  <Text style={styles.checkmark}>✓</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.practiceTypeCard,
                  practiceType === "reading" && {
                    borderColor: tintColor,
                    borderWidth: 2,
                  },
                ]}
                onPress={() => setPracticeType("reading")}
              >
                <Text style={styles.practiceIcon}>📖</Text>
                <ThemedText
                  type="defaultSemiBold"
                  style={styles.practiceTypeTitle}
                >
                  {t("practice.reading")}
                </ThemedText>
                {practiceType === "reading" && (
                  <Text style={styles.checkmark}>✓</Text>
                )}
              </TouchableOpacity>
            </View>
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

            {groups.length === 0 ? (
              <Card variant="outlined" style={styles.emptyCard}>
                <ThemedText style={styles.emptyText}>
                  {t("decks.emptyDeck")}
                </ThemedText>
              </Card>
            ) : (
              <View style={styles.groupsGrid}>
                {groups.map((group) => (
                  <Card
                    key={group.index}
                    variant="outlined"
                    style={styles.groupCard}
                    onPress={() => startPractice(group)}
                  >
                    <View style={styles.groupHeader}>
                      <ThemedText
                        type="defaultSemiBold"
                        style={styles.groupTitle}
                      >
                        {t("practice.group")} {group.index + 1}
                      </ThemedText>
                      <ThemedText style={styles.groupLabel}>
                        ({group.label})
                      </ThemedText>
                    </View>

                    <View style={styles.charactersGrid}>
                      {group.characters.map((char) => (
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
                      {/* Fill empty slots to maintain grid alignment */}
                      {Array.from({
                        length: Math.max(
                          0,
                          3 - (group.characters.length % 3 || 3),
                        ),
                      }).map((_, i) => (
                        <View
                          key={`empty-${i}`}
                          style={[styles.characterWrapper, styles.emptySlot]}
                        />
                      ))}
                    </View>
                  </Card>
                ))}
              </View>
            )}
          </View>
        </ScrollView>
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
  scrollView: {
    flex: 1,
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
  practiceTypesRow: {
    flexDirection: "row",
    gap: 12,
  },
  practiceTypeCard: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 16,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    backgroundColor: "transparent",
  },
  practiceIcon: {
    fontSize: 32,
    marginBottom: 8,
  },
  practiceTypeTitle: {
    fontSize: 14,
  },
  checkmark: {
    position: "absolute",
    top: 8,
    right: 8,
    fontSize: 16,
    color: "#4CAF50",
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
  groupsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  groupCard: {
    width: "47%",
    padding: 12,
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
