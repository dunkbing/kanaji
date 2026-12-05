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
import {
  Card,
  Button,
  type PracticeType,
} from "@/components/ui";
import { IconSymbol } from "@/components/ui/icon-symbol";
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
  const { isTablet, contentPadding } = useResponsive();
  // A group is one row of six tiles: full width on phones, two per row on tablets
  const deckGridColumns = isTablet ? 2 : 1;

  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");
  const mutedColor = useThemeColor({}, "muted");
  const sunken = useThemeColor({}, "cardBackground");
  const surface = useThemeColor({}, "surface");
  const accentSoft = useThemeColor({}, "accentSoft");
  const accentText = useThemeColor({}, "accentText");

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
          getLetterDeck(deckId),
          getLetterDeckEntries(deckId),
        ]);
        setDeck(deckData);
        setEntries(entriesData);
        // Statuses for this practice type (focus alone can run before the entries load)
        setSrsStatusMap(
          await getCharactersSrsStatus(
            entriesData.map((e) => e.character),
            practiceType,
          ),
        );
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
    const characters = entries.map((e) => e.character);
    const statusMap = await getCharactersSrsStatus(characters, practiceType);
    setSrsStatusMap(statusMap);
  };

  // Reload SRS status when screen comes into focus (after returning from practice)
  // Reload when the screen gains focus (e.g. back from practice)
  useOnFocus(() => {
    loadSrsStatus();
  });

  // Split characters into groups of GROUP_SIZE
  const groups: CharacterGroup[] = (() => {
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
  })();

  const getSrsColor = (character: string): string => {
    const status = srsStatusMap.get(character) || "new";
    return srsColors[status];
  };

  const startPractice = (group: CharacterGroup) => {
    const charactersParam = encodeURIComponent(group.characters.join(","));
    const route = CHARACTER_PRACTICE_ROUTES[practiceType as 0 | 1];
    router.push(`/practice/character/${route}?characters=${charactersParam}`);
  };

  const startAllPractice = () => {
    const charactersParam = encodeURIComponent(
      entries.map((e) => e.character).join(","),
    );
    const route = CHARACTER_PRACTICE_ROUTES[practiceType as 0 | 1];
    router.push(`/practice/character/${route}?characters=${charactersParam}`);
  };

  const handleCharacterPress = (char: string) => {
    router.push(`/kanji/${encodeURIComponent(char)}`);
  };

  const counts = { new: 0, learning: 0, due: 0, mastered: 0 };
  for (const e of entries) counts[srsStatusMap.get(e.character) ?? "new"]++;
  const legend = [
    { key: "new", label: t("stats.newKanji") },
    { key: "learning", label: t("stats.learningKanji") },
    { key: "due", label: t("stats.dueKanji") },
    { key: "mastered", label: t("stats.masteredKanji") },
  ] as const;

  // One group per row: number, six tiles with a status mark, play button
  const renderGroup = ({ item }: ListRenderItemInfo<CharacterGroup>) => (
    <Card style={[styles.groupRow, deckGridColumns > 1 && styles.groupRowGrid]}>
      <View style={styles.groupLabel}>
        <ThemedText style={styles.groupNumber}>{item.index + 1}</ThemedText>
        <ThemedText style={[styles.groupRange, { color: mutedColor }]}>{item.label}</ThemedText>
      </View>
      <View style={styles.tiles}>
        {item.characters.map((char) => (
          <Pressable
            key={char}
            onPress={() => handleCharacterPress(char)}
            style={({ pressed }) => [styles.tile, { backgroundColor: sunken }, pressed && { opacity: 0.7 }]}
          >
            <ThemedText style={styles.tileText}>{char}</ThemedText>
            <View style={[styles.tileMark, { backgroundColor: getSrsColor(char) }]} />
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
      {/* Writing / Reading */}
      <View style={[styles.segment, { backgroundColor: sunken }]}>
        {([0, 1] as const).map((type) => (
          <Pressable
            key={type}
            onPress={() => setPracticeType(type)}
            style={[styles.segmentItem, practiceType === type && [styles.segmentOn, { backgroundColor: surface }]]}
          >
            <ThemedText style={[styles.segmentText, practiceType !== type && { color: mutedColor }]}>
              {t(type === 0 ? "practice.writing" : "practice.reading")}
            </ThemedText>
          </Pressable>
        ))}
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
      { text: t("common.edit"), onPress: () => router.push(`/deck/character/edit/${id}`) },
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
            await deleteLetterDeck(parseInt(id, 10));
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
          key={`deck-list-${deckGridColumns}`}
          data={groups}
          keyExtractor={(item) => String(item.index)}
          renderItem={renderGroup}
          numColumns={deckGridColumns}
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
  segment: { flexDirection: "row", borderRadius: 14, padding: 3, marginBottom: 14 },
  segmentItem: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 11 },
  segmentOn: { boxShadow: "0px 1px 3px rgba(0, 0, 0, 0.08)" },
  segmentText: { fontSize: 15, fontWeight: "700" },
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
  tiles: { flex: 1, flexDirection: "row", gap: 5 },
  tile: { flex: 1, maxWidth: 44, aspectRatio: 0.85, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingBottom: 4 },
  tileText: { fontSize: 20, lineHeight: 26, fontWeight: "600" },
  tileMark: { position: "absolute", bottom: 5, width: 12, height: 3, borderRadius: 2 },
  play: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  bottomBar: { position: "absolute", left: 0, right: 0, bottom: 0, paddingTop: 12, paddingBottom: 24 },
  emptyCard: { alignItems: "center", paddingVertical: 32 },
  emptyText: { opacity: 0.7 },
});
