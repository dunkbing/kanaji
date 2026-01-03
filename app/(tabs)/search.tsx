import { useState, useCallback, useEffect } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  TextInput,
  TouchableOpacity,
  Text,
  ActivityIndicator,
} from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import debounce from "lodash.debounce";

import { ThemedText } from "@/components/themed-text";
import { AdBanner } from "@/components/ad-banner";
import i18n from "@/i18n";
import { useThemeColor } from "@/hooks/use-theme-color";
import { useResponsive } from "@/hooks/use-responsive";
import { Card } from "@/components/ui";
import { KanjiThumbnail } from "@/components/kanji";
import { searchKanji, getRandomKanji, type KanjiSearchResult } from "@/db";

const JLPT_LEVELS = [5, 4, 3, 2, 1];
const STROKE_COUNTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, "11+"] as const;

export default function SearchScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { searchGridColumns, contentPadding } = useResponsive();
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

  // Calculate responsive card width based on columns (accounting for gap)
  const resultCardWidth = `${Math.floor(100 / searchGridColumns) - 2}%` as const;

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<KanjiSearchResult[]>([]);
  const [browseKanji, setBrowseKanji] = useState<KanjiSearchResult[]>([]);
  const [selectedJlpt, setSelectedJlpt] = useState<number | null>(null);
  const [selectedStrokeCount, setSelectedStrokeCount] = useState<
    number | null | "11+"
  >(null);
  const [isSearching, setIsSearching] = useState(false);

  // Load random kanji for browse section on mount
  useEffect(() => {
    const loadBrowseKanji = async () => {
      const kanji = await getRandomKanji(12);
      setBrowseKanji(kanji);
    };
    loadBrowseKanji();
  }, []);

  const performSearch = useCallback(
    debounce(
      async (
        query: string,
        jlpt: number | null,
        strokes: number | null | "11+",
      ) => {
        // If no query and no filters, clear results
        if (!query.trim() && !jlpt && strokes === null) {
          setSearchResults([]);
          setIsSearching(false);
          return;
        }

        setIsSearching(true);
        try {
          const results = await searchKanji({
            query: query.trim() || undefined,
            jlptLevel: jlpt || undefined,
            strokeCount:
              strokes === "11+" ? null : strokes === null ? undefined : strokes,
            limit: 50,
          });
          setSearchResults(results);
        } catch (error) {
          console.error("Search error:", error);
          setSearchResults([]);
        } finally {
          setIsSearching(false);
        }
      },
      300,
    ),
    [],
  );

  const handleSearchChange = (text: string) => {
    setSearchQuery(text);
    performSearch(text, selectedJlpt, selectedStrokeCount);
  };

  const handleJlptSelect = (level: number) => {
    const newJlpt = selectedJlpt === level ? null : level;
    setSelectedJlpt(newJlpt);
    performSearch(searchQuery, newJlpt, selectedStrokeCount);
  };

  const handleStrokeCountSelect = (count: number | "11+") => {
    const newStroke = selectedStrokeCount === count ? null : count;
    setSelectedStrokeCount(newStroke);
    performSearch(searchQuery, selectedJlpt, newStroke);
  };

  const handleKanjiPress = (kanji: string) => {
    router.push(`/kanji/${encodeURIComponent(kanji)}`);
  };

  const hasActiveFilters =
    searchQuery.trim() || selectedJlpt || selectedStrokeCount !== null;

  return (
    <View style={[styles.container, { backgroundColor }]}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.content, { padding: contentPadding }]}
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
                  onPress={() => handleJlptSelect(level)}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      { color: textColor },
                      selectedJlpt === level && { color: "#FFFFFF" },
                    ]}
                  >
                    N{level}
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
                  onPress={() => handleStrokeCountSelect(count)}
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

        {/* Loading Indicator */}
        {isSearching && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="small" color={tintColor} />
          </View>
        )}

        {/* Search Results */}
        {searchResults.length > 0 && (
          <View style={styles.section}>
            <ThemedText type="subtitle" style={styles.sectionTitle}>
              {t("search.title")} ({searchResults.length})
            </ThemedText>
            <View style={styles.resultsGrid}>
              {searchResults.map((result) => (
                <Card
                  key={result.kanji}
                  variant="outlined"
                  style={[styles.resultCard, { width: resultCardWidth }]}
                  onPress={() => handleKanjiPress(result.kanji)}
                >
                  <Text style={[styles.resultKanji, { color: textColor }]}>
                    {result.kanji}
                  </Text>
                  <ThemedText style={styles.resultMeaning} numberOfLines={1}>
                    {i18n.language === "vi" && result.meaningsVi.length > 0
                      ? result.meaningsVi[0]
                      : result.meanings[0] || ""}
                  </ThemedText>
                  <ThemedText style={styles.resultReading} numberOfLines={1}>
                    {result.readings[0] || ""}
                  </ThemedText>
                </Card>
              ))}
            </View>
          </View>
        )}

        {/* No Results Message */}
        {hasActiveFilters && !isSearching && searchResults.length === 0 && (
          <View style={styles.noResultsContainer}>
            <ThemedText style={styles.noResultsText}>
              {t("search.noResults")}
            </ThemedText>
          </View>
        )}

        {/* Browse Kanji (only show when no active search/filters) */}
        {!hasActiveFilters && browseKanji.length > 0 && (
          <View style={styles.section}>
            <ThemedText type="subtitle" style={styles.sectionTitle}>
              Browse Kanji
            </ThemedText>
            <View style={styles.browseGrid}>
              {browseKanji.map((k) => (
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
        )}

        {/* Banner Ad */}
        <AdBanner style={styles.adBanner} />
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
  loadingContainer: {
    alignItems: "center",
    paddingVertical: 16,
  },
  resultsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  resultCard: {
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
  noResultsContainer: {
    alignItems: "center",
    paddingVertical: 32,
  },
  noResultsText: {
    opacity: 0.6,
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
  adBanner: {
    marginTop: 16,
  },
});
