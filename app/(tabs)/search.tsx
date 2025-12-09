import { useState, useCallback } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  TextInput,
  TouchableOpacity,
  Text,
} from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import debounce from "lodash.debounce";

import { ThemedText } from "@/components/themed-text";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Card } from "@/components/ui";
import { KanjiThumbnail } from "@/components/kanji";

// Sample kanji data for demonstration
const SAMPLE_KANJI = [
  { kanji: "日", meanings: ["day", "sun"], readings: ["ニチ", "ひ"] },
  { kanji: "本", meanings: ["book", "origin"], readings: ["ホン", "もと"] },
  { kanji: "人", meanings: ["person"], readings: ["ジン", "ひと"] },
  { kanji: "大", meanings: ["big", "large"], readings: ["ダイ", "おお"] },
  { kanji: "中", meanings: ["middle", "inside"], readings: ["チュウ", "なか"] },
  { kanji: "国", meanings: ["country"], readings: ["コク", "くに"] },
  { kanji: "年", meanings: ["year"], readings: ["ネン", "とし"] },
  { kanji: "出", meanings: ["exit", "leave"], readings: ["シュツ", "で"] },
  { kanji: "生", meanings: ["life", "birth"], readings: ["セイ", "い"] },
  { kanji: "時", meanings: ["time", "hour"], readings: ["ジ", "とき"] },
  { kanji: "行", meanings: ["go", "conduct"], readings: ["コウ", "い"] },
  { kanji: "見", meanings: ["see", "look"], readings: ["ケン", "み"] },
];

const JLPT_LEVELS = ["N5", "N4", "N3", "N2", "N1"];
const STROKE_COUNTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, "11+"];

export default function SearchScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const placeholderColor = useThemeColor(
    { light: "#9CA3AF", dark: "#6B7280" },
    "icon",
  );
  const inputBgColor = useThemeColor(
    { light: "#F3F4F6", dark: "#1F2937" },
    "background",
  );
  const tintColor = useThemeColor({}, "tint");

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<typeof SAMPLE_KANJI>([]);
  const [selectedJlpt, setSelectedJlpt] = useState<string | null>(null);
  const [selectedStrokeCount, setSelectedStrokeCount] = useState<
    number | string | null
  >(null);

  const performSearch = useCallback(
    debounce((query: string) => {
      if (!query.trim()) {
        setSearchResults([]);
        return;
      }

      // Simple search implementation
      const results = SAMPLE_KANJI.filter(
        (k) =>
          k.kanji.includes(query) ||
          k.meanings.some((m) =>
            m.toLowerCase().includes(query.toLowerCase()),
          ) ||
          k.readings.some((r) => r.includes(query)),
      );
      setSearchResults(results);
    }, 300),
    [],
  );

  const handleSearchChange = (text: string) => {
    setSearchQuery(text);
    performSearch(text);
  };

  const handleKanjiPress = (kanji: string) => {
    router.push(`/kanji/${encodeURIComponent(kanji)}`);
  };

  return (
    <View style={[styles.container, { backgroundColor }]}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {/* Search Input */}
        <View style={styles.searchContainer}>
          <TextInput
            style={[
              styles.searchInput,
              { backgroundColor: inputBgColor, color: textColor },
            ]}
            placeholder={t("search.placeholder")}
            placeholderTextColor={placeholderColor}
            value={searchQuery}
            onChangeText={handleSearchChange}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>

        {/* Filter Options */}
        <View style={styles.section}>
          <ThemedText type="defaultSemiBold" style={styles.filterTitle}>
            {t("search.byJLPT")}
          </ThemedText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.filterRow}>
              {JLPT_LEVELS.map((level) => (
                <TouchableOpacity
                  key={level}
                  style={[
                    styles.filterChip,
                    { backgroundColor: inputBgColor },
                    selectedJlpt === level && { backgroundColor: tintColor },
                  ]}
                  onPress={() =>
                    setSelectedJlpt(selectedJlpt === level ? null : level)
                  }
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      { color: textColor },
                      selectedJlpt === level && { color: "#FFFFFF" },
                    ]}
                  >
                    {level}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>
        </View>

        <View style={styles.section}>
          <ThemedText type="defaultSemiBold" style={styles.filterTitle}>
            {t("search.byStrokeCount")}
          </ThemedText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.filterRow}>
              {STROKE_COUNTS.map((count) => (
                <TouchableOpacity
                  key={count}
                  style={[
                    styles.filterChip,
                    { backgroundColor: inputBgColor },
                    selectedStrokeCount === count && {
                      backgroundColor: tintColor,
                    },
                  ]}
                  onPress={() =>
                    setSelectedStrokeCount(
                      selectedStrokeCount === count ? null : count,
                    )
                  }
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      { color: textColor },
                      selectedStrokeCount === count && { color: "#FFFFFF" },
                    ]}
                  >
                    {count}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>
        </View>

        {/* Search Results */}
        {searchResults.length > 0 && (
          <View style={styles.section}>
            <ThemedText type="subtitle" style={styles.sectionTitle}>
              Results ({searchResults.length})
            </ThemedText>
            <View style={styles.resultsGrid}>
              {searchResults.map((result) => (
                <Card
                  key={result.kanji}
                  variant="outlined"
                  style={styles.resultCard}
                  onPress={() => handleKanjiPress(result.kanji)}
                >
                  <Text style={[styles.resultKanji, { color: textColor }]}>
                    {result.kanji}
                  </Text>
                  <ThemedText style={styles.resultMeaning}>
                    {result.meanings[0]}
                  </ThemedText>
                  <ThemedText style={styles.resultReading}>
                    {result.readings[0]}
                  </ThemedText>
                </Card>
              ))}
            </View>
          </View>
        )}

        {/* Browse Kanji */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            Browse Kanji
          </ThemedText>
          <View style={styles.browseGrid}>
            {SAMPLE_KANJI.slice(0, 12).map((k) => (
              <TouchableOpacity
                key={k.kanji}
                style={styles.browseItem}
                onPress={() => handleKanjiPress(k.kanji)}
              >
                <KanjiThumbnail character={k.kanji} size={50} />
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 100,
  },
  searchContainer: {
    marginBottom: 16,
  },
  searchInput: {
    height: 48,
    borderRadius: 12,
    paddingHorizontal: 16,
    fontSize: 16,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    marginBottom: 12,
  },
  filterTitle: {
    marginBottom: 8,
    fontSize: 14,
  },
  filterRow: {
    flexDirection: "row",
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  filterChipText: {
    fontSize: 14,
    fontWeight: "500",
  },
  resultsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  resultCard: {
    width: "30%",
    alignItems: "center",
    paddingVertical: 12,
  },
  resultKanji: {
    fontSize: 32,
    marginBottom: 4,
  },
  resultMeaning: {
    fontSize: 11,
    opacity: 0.7,
  },
  resultReading: {
    fontSize: 10,
    opacity: 0.5,
  },
  browseGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  browseItem: {
    marginRight: 4,
    marginBottom: 4,
  },
});
