import { useState, useEffect } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  Text,
  ActivityIndicator,
} from "react-native";
import { useRouter, useLocalSearchParams, Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/components/themed-text";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Card } from "@/components/ui";
import i18n from "@/i18n";
import { getKanjiByRadical, type KanjiSearchResult } from "@/db";

export default function RadicalDetailScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { radical } = useLocalSearchParams<{ radical: string }>();
  const decodedRadical = radical ? decodeURIComponent(radical) : "";

  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const tintColor = useThemeColor({}, "tint");

  const [kanjiList, setKanjiList] = useState<KanjiSearchResult[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadKanji = async () => {
      if (!decodedRadical) return;
      try {
        const kanji = await getKanjiByRadical(decodedRadical, 9999);
        setKanjiList(kanji);
      } catch (error) {
        console.error("Failed to load kanji by radical:", error);
      } finally {
        setLoading(false);
      }
    };
    loadKanji();
  }, [decodedRadical]);

  const handleKanjiPress = (kanji: string) => {
    router.push(`/kanji/${encodeURIComponent(kanji)}`);
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: `${t("kanji.radicals")}: ${decodedRadical}`,
        }}
      />
      <ScrollView
        style={[styles.container, { backgroundColor }]}
        contentContainerStyle={styles.content}
      >
        {/* Radical Display */}
        <View style={styles.radicalHeader}>
          <Text style={[styles.radicalDisplay, { color: textColor }]}>
            {decodedRadical}
          </Text>
        </View>

        {/* Loading State */}
        {loading && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="small" color={tintColor} />
          </View>
        )}

        {/* Kanji List */}
        {!loading && kanjiList.length > 0 && (
          <View style={styles.section}>
            <ThemedText type="subtitle" style={styles.sectionTitle}>
              {t("kanji.words")} ({kanjiList.length})
            </ThemedText>
            <View style={styles.kanjiGrid}>
              {kanjiList.map((result) => (
                <Card
                  key={result.kanji}
                  variant="outlined"
                  style={styles.kanjiCard}
                  onPress={() => handleKanjiPress(result.kanji)}
                >
                  <Text style={[styles.kanjiText, { color: textColor }]}>
                    {result.kanji}
                  </Text>
                  <ThemedText style={styles.meaningText} numberOfLines={1}>
                    {i18n.language === "vi" && result.meaningsVi.length > 0
                      ? result.meaningsVi[0]
                      : result.meanings[0] || ""}
                  </ThemedText>
                  <ThemedText style={styles.readingText} numberOfLines={1}>
                    {result.readings[0] || ""}
                  </ThemedText>
                </Card>
              ))}
            </View>
          </View>
        )}

        {/* No Results */}
        {!loading && kanjiList.length === 0 && (
          <View style={styles.noResultsContainer}>
            <ThemedText style={styles.noResultsText}>
              {t("search.noResults")}
            </ThemedText>
          </View>
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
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
  loadingContainer: {
    alignItems: "center",
    paddingVertical: 32,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    marginBottom: 12,
  },
  kanjiGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  kanjiCard: {
    width: "30%",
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
});
