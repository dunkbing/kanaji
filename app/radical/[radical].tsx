import { useState, useEffect } from "react";
import { StyleSheet, FlatList, View, ActivityIndicator } from "react-native";
import { Text } from "@/components/app-text";
import { useRouter, useLocalSearchParams, Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/components/themed-text";
import { AdBanner } from "@/components/ad-banner";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Button, Card } from "@/components/ui";
import {
  getKanjiByRadical,
  getRadical,
  type KanjiSearchResult,
  type Radical,
} from "@/db";

const NUM_COLUMNS = 3;

export default function RadicalDetailScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { radical } = useLocalSearchParams<{ radical: string }>();
  const decodedRadical = radical ? decodeURIComponent(radical) : "";

  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const tintColor = useThemeColor({}, "tint");

  const [radicalData, setRadicalData] = useState<Radical | null>(null);
  const [kanjiList, setKanjiList] = useState<KanjiSearchResult[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadData = async () => {
      if (!decodedRadical) return;
      try {
        const [radical, kanji] = await Promise.all([
          getRadical(decodedRadical),
          // [],
          getKanjiByRadical(decodedRadical, 9999),
        ]);
        setRadicalData(radical);
        setKanjiList(kanji);
      } catch (error) {
        console.error("Failed to load radical data:", error);
      }
      setLoading(false);
    };
    loadData();
    // language: reload meanings and translations after a language switch
  }, [decodedRadical, i18n.language]);

  const radicalMeaning = radicalData?.meaningLocal ?? radicalData?.meaning;

  // The most common kanji with this radical; a whole list (氵 has 500+) is too long a session
  const practice = (mode: "writing" | "reading") =>
    router.push(
      `/practice/character/${mode}?characters=${encodeURIComponent(
        kanjiList
          .slice(0, PRACTICE_LIMIT)
          .map((k) => k.kanji)
          .join(","),
      )}`,
    );

  const handleKanjiPress = (kanji: string) => {
    router.push(`/kanji/${encodeURIComponent(kanji)}`);
  };

  const renderKanjiItem = ({ item }: { item: KanjiSearchResult }) => (
    <Card
      variant="outlined"
      style={styles.kanjiCard}
      onPress={() => handleKanjiPress(item.kanji)}
    >
      <Text style={[styles.kanjiText, { color: textColor }]}>{item.kanji}</Text>
      <ThemedText style={styles.meaningText} numberOfLines={1}>
        {item.meaningsLocal.length > 0
          ? item.meaningsLocal[0]
          : item.meanings[0] || ""}
      </ThemedText>
      <ThemedText style={styles.readingText} numberOfLines={1}>
        {item.readings[0] || ""}
      </ThemedText>
    </Card>
  );

  const listHeader = (
    <>
      {/* Radical Display */}
      <View style={styles.radicalHeader}>
        <Text style={[styles.radicalDisplay, { color: textColor }]}>
          {decodedRadical}
        </Text>
        {radicalMeaning && (
          <ThemedText style={styles.radicalMeaning}>
            {radicalMeaning}
          </ThemedText>
        )}
        {radicalData?.nameJa && (
          <ThemedText style={styles.radicalNameJa}>
            {radicalData.nameJa}
          </ThemedText>
        )}
        {radicalData && (
          <ThemedText style={styles.radicalStrokeCount}>
            {radicalData.strokeCount} {t("kanji.strokes")}
          </ThemedText>
        )}
      </View>

      {/* Loading State */}
      {loading && (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="small" color={tintColor} />
        </View>
      )}

      {!loading && kanjiList.length > 0 && (
        <View style={styles.practiceRow}>
          <Button
            title={t("practice.writing")}
            onPress={() => practice("writing")}
            style={styles.flex}
          />
          <Button
            title={t("practice.reading")}
            onPress={() => practice("reading")}
            variant="secondary"
            style={styles.flex}
          />
        </View>
      )}

      {/* Section Title */}
      {!loading && kanjiList.length > 0 && (
        <ThemedText type="subtitle" style={styles.sectionTitle}>
          {t("kanji.words")} ({kanjiList.length})
        </ThemedText>
      )}

      {/* No Results */}
      {!loading && kanjiList.length === 0 && (
        <View style={styles.noResultsContainer}>
          <ThemedText style={styles.noResultsText}>
            {t("search.noResults")}
          </ThemedText>
        </View>
      )}
    </>
  );

  const listFooter = <AdBanner style={styles.adBanner} />;

  return (
    <>
      <Stack.Screen
        options={{
          title: `${t("kanji.radicals")}: ${decodedRadical}`,
          headerBackTitle: t("common.back"),
        }}
      />
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        data={kanjiList}
        keyExtractor={(item) => item.kanji}
        renderItem={renderKanjiItem}
        numColumns={NUM_COLUMNS}
        columnWrapperStyle={styles.columnWrapper}
        style={[styles.container, { backgroundColor }]}
        contentContainerStyle={styles.content}
        ListHeaderComponent={listHeader}
        ListFooterComponent={listFooter}
      />
    </>
  );
}

const PRACTICE_LIMIT = 20;

const styles = StyleSheet.create({
  practiceRow: { flexDirection: "row", gap: 12, marginBottom: 24 },
  flex: { flex: 1 },
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  radicalHeader: {
    alignItems: "center",
    marginBottom: 24,
  },
  radicalDisplay: {
    fontSize: 80,
  },
  radicalMeaning: {
    fontSize: 20,
    fontWeight: "600",
    marginTop: 8,
  },
  radicalNameJa: {
    fontSize: 16,
    opacity: 0.7,
    marginTop: 4,
  },
  radicalStrokeCount: {
    fontSize: 14,
    opacity: 0.5,
    marginTop: 4,
  },
  loadingContainer: {
    alignItems: "center",
    paddingVertical: 32,
  },
  sectionTitle: {
    marginBottom: 12,
  },
  columnWrapper: {
    gap: 12,
    marginBottom: 12,
  },
  kanjiCard: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 12,
  },
  kanjiText: {
    fontSize: 32,
    marginBottom: 4,
  },
  meaningText: {
    fontSize: 11,
    opacity: 0.7,
  },
  readingText: {
    fontSize: 10,
    opacity: 0.5,
  },
  noResultsContainer: {
    alignItems: "center",
    paddingVertical: 32,
  },
  noResultsText: {
    opacity: 0.6,
  },
  adBanner: {
    marginTop: 16,
  },
});
