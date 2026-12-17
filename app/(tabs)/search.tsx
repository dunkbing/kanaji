import { useState, useEffect, useRef, useMemo } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  Pressable,
  ActivityIndicator,
  Alert,
  useWindowDimensions,
  type TextInputInstance,
} from "react-native";
import { TextInput, Text } from "@/components/app-text";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import debounce from "lodash.debounce";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";

import { ThemedText } from "@/components/themed-text";
import { AdBanner } from "@/components/ad-banner";
import { useThemeColor } from "@/hooks/use-theme-color";
import { useResponsive } from "@/hooks/use-responsive";
import { Card } from "@/components/ui";
import { HandwritingPad, KanjiThumbnail } from "@/components/kanji";
import { DEMO_MODE, demoState } from "@/lib/demo";
import { isTextScanAvailable, recognizeText } from "@/modules/text-scan";
import {
  searchKanji,
  getRandomKanji,
  searchVocab,
  getVocabByIds,
  type KanjiSearchResult,
  type VocabWord,
} from "@/db";
import { userStore } from "@/db/user-store";

const VOCAB_NOTE_PREFIX = "vocab_";

// Keys of the user's notes that contain `query`
const noteKeys = async (query: string) =>
  query ? (await userStore.searchNotes(query, 50)).map((note) => note.key) : [];

// Items found through notes go first, without repeating them below
const notesFirst = <T,>(
  fromNotes: T[],
  results: T[],
  id: (item: T) => string,
) => {
  const seen = new Set(fromNotes.map(id));
  return [...fromNotes, ...results.filter((item) => !seen.has(id(item)))];
};

type SearchMode = "kanji" | "vocab";

const JLPT_LEVELS = [5, 4, 3, 2, 1];
const STROKE_COUNTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, "11+"] as const;

export default function SearchScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { searchGridColumns, contentPadding, isLandscapePhone, screenHeight } =
    useResponsive();
  const { width: windowWidth } = useWindowDimensions();
  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const placeholderColor = useThemeColor({}, "placeholder");
  const inputBgColor = useThemeColor({}, "inputBackground");
  const tintColor = useThemeColor({}, "tint");

  // Calculate responsive card width based on columns (accounting for gap)
  const resultCardWidth =
    `${Math.floor(100 / searchGridColumns) - 2}%` as const;

  const [searchMode, setSearchMode] = useState<SearchMode>("kanji");
  const [searchQuery, setSearchQuery] = useState("");
  const [kanjiResults, setKanjiResults] = useState<KanjiSearchResult[]>([]);
  const [vocabResults, setVocabResults] = useState<VocabWord[]>([]);
  const [browseKanji, setBrowseKanji] = useState<KanjiSearchResult[]>([]);
  const [selectedJlpt, setSelectedJlpt] = useState<number | null>(null);
  const [selectedStrokeCount, setSelectedStrokeCount] = useState<
    number | null | "11+"
  >(null);
  const [isSearching, setIsSearching] = useState(false);
  const [showHandwriting, setShowHandwriting] = useState(
    () => DEMO_MODE && demoState.searchDraw !== null,
  );
  const [isDrawing, setIsDrawing] = useState(false);
  const searchInputRef = useRef<TextInputInstance>(null);

  // Load random kanji for browse section on mount
  useEffect(() => {
    const loadBrowseKanji = async () => {
      const kanji = await getRandomKanji(12);
      setBrowseKanji(kanji);
    };
    loadBrowseKanji();
  }, []);

  // Create debounced kanji search function
  // useMemo is needed: React Compiler skips this component (try/catch), and a
  // new debounce per render gets cancelled by the cleanup effect below
  const debouncedKanjiSearch = useMemo(
    () =>
      debounce(
        async (
          query: string,
          jlpt: number | null,
          strokes: number | null | "11+",
          lang: string,
        ) => {
          if (!query.trim() && !jlpt && strokes === null) {
            setKanjiResults([]);
            setIsSearching(false);
            return;
          }

          setIsSearching(true);
          const work = async () => {
            const filters = {
              jlptLevel: jlpt || undefined,
              strokeCount:
                strokes === "11+"
                  ? null
                  : strokes === null
                    ? undefined
                    : strokes,
              language: lang,
            };
            const [results, keys] = await Promise.all([
              searchKanji({
                ...filters,
                query: query.trim() || undefined,
                limit: 50,
              }),
              noteKeys(query.trim()),
            ]);
            const noted = keys.filter((key) => /^\p{Script=Han}$/u.test(key));
            // Two or more kanji in the query list exactly those kanji, in order
            const fromNotes = noted.length
              ? (
                  await searchKanji({
                    ...filters,
                    query: noted.length > 1 ? noted.join("") : noted[0],
                    limit: noted.length,
                  })
                ).filter((r) => noted.includes(r.kanji))
              : [];
            setKanjiResults(notesFirst(fromNotes, results, (r) => r.kanji));
          };
          await work()
            .catch((error) => {
              console.error("Kanji search error:", error);
              setKanjiResults([]);
            })
            .finally(() => {
              setIsSearching(false);
            });
        },
        300,
      ),
    [],
  );

  // Create debounced vocab search function
  const debouncedVocabSearch = useMemo(
    () =>
      debounce(async (query: string) => {
        if (!query.trim()) {
          setVocabResults([]);
          setIsSearching(false);
          return;
        }

        setIsSearching(true);
        const work = async () => {
          const [results, keys] = await Promise.all([
            searchVocab(query.trim(), 50),
            noteKeys(query.trim()),
          ]);
          const fromNotes = await getVocabByIds(
            keys
              .filter((key) => key.startsWith(VOCAB_NOTE_PREFIX))
              .map((key) => Number(key.slice(VOCAB_NOTE_PREFIX.length))),
          );
          setVocabResults(
            notesFirst(fromNotes, results, (word) => String(word.id)),
          );
        };
        await work()
          .catch((error) => {
            console.error("Vocab search error:", error);
            setVocabResults([]);
          })
          .finally(() => {
            setIsSearching(false);
          });
      }, 300),
    [],
  );

  // Cleanup debounce on unmount
  useEffect(() => {
    return () => {
      debouncedKanjiSearch.cancel();
      debouncedVocabSearch.cancel();
    };
  }, [debouncedKanjiSearch, debouncedVocabSearch]);

  // After a language switch, rerun the current search so results match the new language
  const searchLanguage = useRef(i18n.language);
  useEffect(() => {
    if (searchLanguage.current === i18n.language) return;
    searchLanguage.current = i18n.language;
    if (searchMode === "kanji") {
      debouncedKanjiSearch(
        searchQuery,
        selectedJlpt,
        selectedStrokeCount,
        i18n.language,
      );
    } else {
      debouncedVocabSearch(searchQuery);
    }
  }, [
    i18n.language,
    searchMode,
    searchQuery,
    selectedJlpt,
    selectedStrokeCount,
    debouncedKanjiSearch,
    debouncedVocabSearch,
  ]);

  const performKanjiSearch = (
    query: string,
    jlpt: number | null,
    strokes: number | null | "11+",
  ) => {
    debouncedKanjiSearch(query, jlpt, strokes, i18n.language);
  };

  const performVocabSearch = (query: string) => {
    debouncedVocabSearch(query);
  };

  const handleSearchChange = (text: string) => {
    setSearchQuery(text);
    if (searchMode === "kanji") {
      performKanjiSearch(text, selectedJlpt, selectedStrokeCount);
    } else {
      performVocabSearch(text);
    }
  };

  const handleModeChange = (mode: SearchMode) => {
    if (mode === searchMode) return;
    setSearchMode(mode);
    // Clear results when switching modes
    setKanjiResults([]);
    setVocabResults([]);
    // Re-search with current query in new mode
    if (searchQuery.trim()) {
      if (mode === "kanji") {
        performKanjiSearch(searchQuery, selectedJlpt, selectedStrokeCount);
      } else {
        performVocabSearch(searchQuery);
      }
    }
  };

  const handleJlptSelect = (level: number) => {
    const newJlpt = selectedJlpt === level ? null : level;
    setSelectedJlpt(newJlpt);
    performKanjiSearch(searchQuery, newJlpt, selectedStrokeCount);
  };

  const handleStrokeCountSelect = (count: number | "11+") => {
    const newStroke = selectedStrokeCount === count ? null : count;
    setSelectedStrokeCount(newStroke);
    performKanjiSearch(searchQuery, selectedJlpt, newStroke);
  };

  const handleKanjiPress = (kanji: string) => {
    router.push(`/kanji/${encodeURIComponent(kanji)}`);
  };

  const handleVocabPress = (vocabId: number) => {
    router.push(`/vocab/${vocabId}`);
  };

  // Kanji mode: a drawn kanji opens its page (and stays as the query for the
  // way back); kana have no page, so they search by reading instead. Vocab
  // mode: characters are appended so whole words can be written.
  const handleHandwritingSelect = (character: string) => {
    if (searchMode === "vocab") {
      handleSearchChange(searchQuery + character);
      return;
    }
    handleSearchChange(character);
    const code = character.codePointAt(0) ?? 0;
    const isKana = code >= 0x3040 && code <= 0x30ff;
    if (!isKana) handleKanjiPress(character);
  };

  // Photo of Japanese text -> its kanji, in text order, as a kanji search
  const [isScanning, setIsScanning] = useState(false);
  const scanPhoto = async (useCamera: boolean) => {
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"] };
    if (useCamera) {
      const { granted } = await ImagePicker.requestCameraPermissionsAsync();
      if (!granted) return;
    }
    const result = useCamera
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
    const uri = result.assets?.[0]?.uri;
    if (result.canceled || !uri) return;
    setIsScanning(true);
    try {
      const text = await recognizeText(uri);
      const kanji = [...new Set(text.match(/\p{Script=Han}/gu) ?? [])].join("");
      if (!kanji) {
        Alert.alert(t("search.scan"), t("search.scanNoKanji"));
        return;
      }
      if (searchMode !== "kanji") handleModeChange("kanji");
      handleSearchChange(kanji);
    } catch (error) {
      console.error("[scan] Text recognition failed:", error);
      Alert.alert(t("search.scan"), t("search.scanError"));
    } finally {
      setIsScanning(false);
    }
  };
  const handleScan = () => {
    searchInputRef.current?.blur();
    Alert.alert(t("search.scan"), t("search.scanDesc"), [
      { text: t("search.scanCamera"), onPress: () => scanPhoto(true) },
      { text: t("search.scanLibrary"), onPress: () => scanPhoto(false) },
      { text: t("common.cancel"), style: "cancel" },
    ]);
  };

  const handleClearSearch = () => {
    setSearchQuery("");
    setKanjiResults([]);
    setVocabResults([]);
    debouncedKanjiSearch.cancel();
    debouncedVocabSearch.cancel();
    searchInputRef.current?.focus();
  };

  const hasActiveFilters =
    searchQuery.trim() || selectedJlpt || selectedStrokeCount !== null;

  const currentResults = searchMode === "kanji" ? kanjiResults : vocabResults;

  return (
    <View style={[styles.container, { backgroundColor }]}>
      {/* Top-level Tab Switch */}
      <View style={[styles.topTabsContainer, { backgroundColor }]}>
        <Pressable
          style={({ pressed }) => [
            styles.topTab,
            searchMode === "kanji" && [
              styles.topTabActive,
              { borderBottomColor: tintColor },
            ],
            pressed && { opacity: 0.7 },
          ]}
          onPress={() => handleModeChange("kanji")}
        >
          <Text
            style={[
              styles.topTabText,
              { color: searchMode === "kanji" ? tintColor : textColor },
              searchMode === "kanji" && styles.topTabTextActive,
            ]}
          >
            {t("search.kanji")}
          </Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [
            styles.topTab,
            searchMode === "vocab" && [
              styles.topTabActive,
              { borderBottomColor: tintColor },
            ],
            pressed && { opacity: 0.7 },
          ]}
          onPress={() => handleModeChange("vocab")}
        >
          <Text
            style={[
              styles.topTabText,
              { color: searchMode === "vocab" ? tintColor : textColor },
              searchMode === "vocab" && styles.topTabTextActive,
            ]}
          >
            {t("search.vocab")}
          </Text>
        </Pressable>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.content, { padding: contentPadding }]}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={!isDrawing}
      >
        {/* Search Input */}
        <View style={styles.searchContainer}>
          <View style={styles.searchInputWrapper}>
            <TextInput
              ref={searchInputRef}
              style={[
                styles.searchInput,
                { backgroundColor: inputBgColor, color: textColor },
              ]}
              placeholder={
                searchMode === "kanji"
                  ? t("search.placeholder")
                  : t("search.placeholderVocab")
              }
              placeholderTextColor={placeholderColor}
              value={searchQuery}
              onChangeText={handleSearchChange}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Pressable
              style={({ pressed }) => [
                styles.handwritingButton,
                pressed && { opacity: 0.7 },
              ]}
              onPress={() => {
                searchInputRef.current?.blur();
                setShowHandwriting((v) => !v);
              }}
              hitSlop={{ top: 10, bottom: 10, left: 6, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel={t("search.handwriting")}
              accessibilityState={{ selected: showHandwriting }}
            >
              <Ionicons
                name={showHandwriting ? "pencil" : "pencil-outline"}
                size={20}
                color={showHandwriting ? tintColor : placeholderColor}
              />
            </Pressable>
            {isTextScanAvailable && (
              <Pressable
                style={({ pressed }) => [
                  styles.scanButton,
                  pressed && { opacity: 0.7 },
                ]}
                onPress={handleScan}
                disabled={isScanning}
                hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel={t("search.scan")}
              >
                {isScanning ? (
                  <ActivityIndicator size="small" color={tintColor} />
                ) : (
                  <Ionicons
                    name="camera-outline"
                    size={21}
                    color={placeholderColor}
                  />
                )}
              </Pressable>
            )}
            {searchQuery.length > 0 && (
              <Pressable
                style={({ pressed }) => [
                  styles.clearButton,
                  isTextScanAvailable && { right: 76 },
                  pressed && { opacity: 0.7 },
                ]}
                onPress={handleClearSearch}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons
                  name="close-circle"
                  size={20}
                  color={placeholderColor}
                />
              </Pressable>
            )}
          </View>
        </View>

        {showHandwriting && (
          <View style={styles.section}>
            <HandwritingPad
              size={
                isLandscapePhone
                  ? // Fit between the search bar and the floating tab bar
                    Math.max(150, Math.min(screenHeight - 220, 300))
                  : Math.min(windowWidth - contentPadding * 2, 300)
              }
              horizontal={isLandscapePhone}
              onSelect={handleHandwritingSelect}
              onDrawingChange={setIsDrawing}
            />
          </View>
        )}

        {/* Filter Options (Kanji mode only) */}
        {searchMode === "kanji" && (
          <>
            <View style={styles.section}>
              <ThemedText type="defaultSemiBold" style={styles.filterTitle}>
                {t("search.byJLPT")}
              </ThemedText>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.filterRow}>
                  {JLPT_LEVELS.map((level) => (
                    <Pressable
                      key={level}
                      style={({ pressed }) => [
                        styles.filterChip,
                        { backgroundColor: inputBgColor },
                        selectedJlpt === level && {
                          backgroundColor: tintColor,
                        },
                        pressed && { opacity: 0.7 },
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
                    </Pressable>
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
                    <Pressable
                      key={count}
                      style={({ pressed }) => [
                        styles.filterChip,
                        { backgroundColor: inputBgColor },
                        selectedStrokeCount === count && {
                          backgroundColor: tintColor,
                        },
                        pressed && { opacity: 0.7 },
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
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
            </View>
          </>
        )}

        {/* Loading Indicator */}
        {isSearching && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="small" color={tintColor} />
          </View>
        )}

        {/* Kanji Search Results */}
        {searchMode === "kanji" && kanjiResults.length > 0 && (
          <View style={styles.section}>
            <ThemedText type="subtitle" style={styles.sectionTitle}>
              {t("search.title")} ({kanjiResults.length})
            </ThemedText>
            <View style={styles.resultsGrid}>
              {kanjiResults.map((result) => (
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
                    {result.meaningsLocal.length > 0
                      ? result.meaningsLocal[0]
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

        {/* Vocab Search Results */}
        {searchMode === "vocab" && vocabResults.length > 0 && (
          <View style={styles.section}>
            <ThemedText type="subtitle" style={styles.sectionTitle}>
              {t("search.title")} ({vocabResults.length})
            </ThemedText>
            <View style={styles.vocabResultsList}>
              {vocabResults.map((vocab) => (
                <Card
                  key={vocab.id}
                  variant="outlined"
                  style={styles.vocabResultCard}
                  onPress={() => handleVocabPress(vocab.id)}
                >
                  <View style={styles.vocabResultContent}>
                    <View style={styles.vocabMainRow}>
                      <Text
                        style={[styles.vocabExpression, { color: textColor }]}
                      >
                        {vocab.expression || vocab.kanaExpression}
                      </Text>
                      {vocab.expression && (
                        <Text
                          style={[
                            styles.vocabReading,
                            { color: placeholderColor },
                          ]}
                        >
                          {vocab.kanaExpression}
                        </Text>
                      )}
                    </View>
                    {vocab.inflection && (
                      <Text
                        style={[styles.vocabInflection, { color: tintColor }]}
                      >
                        {vocab.inflection
                          .map((r) => t(`search.inflection.${r}`))
                          .join(" · ")}
                      </Text>
                    )}
                    <ThemedText style={styles.vocabMeaning} numberOfLines={2}>
                      {vocab.meaningsLocal.length > 0
                        ? vocab.meaningsLocal.slice(0, 3).join("; ")
                        : vocab.meanings.slice(0, 3).join("; ")}
                    </ThemedText>
                  </View>
                </Card>
              ))}
            </View>
          </View>
        )}

        {/* No Results Message */}
        {((searchMode === "kanji" && hasActiveFilters) ||
          (searchMode === "vocab" && searchQuery.trim())) &&
          !isSearching &&
          currentResults.length === 0 && (
            <View style={styles.noResultsContainer}>
              <ThemedText style={styles.noResultsText}>
                {t("search.noResults")}
              </ThemedText>
            </View>
          )}

        {/* Browse Kanji (only show in kanji mode when no active search/filters) */}
        {searchMode === "kanji" &&
          !hasActiveFilters &&
          browseKanji.length > 0 && (
            <View style={styles.section}>
              <ThemedText type="subtitle" style={styles.sectionTitle}>
                {t("search.browseKanji")}
              </ThemedText>
              <View style={styles.browseGrid}>
                {browseKanji.map((k) => (
                  <Pressable
                    key={k.kanji}
                    style={({ pressed }) => [
                      styles.browseItem,
                      pressed && { opacity: 0.7 },
                    ]}
                    onPress={() => handleKanjiPress(k.kanji)}
                  >
                    <KanjiThumbnail character={k.kanji} size={50} />
                  </Pressable>
                ))}
              </View>
            </View>
          )}

        <AdBanner style={styles.adBanner} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topTabsContainer: {
    flexDirection: "row",
    paddingHorizontal: 16,
    paddingTop: 8,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(128, 128, 128, 0.2)",
  },
  topTab: {
    flex: 1,
    paddingVertical: 12,
    alignItems: "center",
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  topTabActive: {
    borderBottomWidth: 2,
  },
  topTabText: {
    fontSize: 16,
    fontWeight: "500",
  },
  topTabTextActive: {
    fontWeight: "600",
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
  searchInputWrapper: {
    position: "relative",
  },
  searchInput: {
    height: 48,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingRight: isTextScanAvailable ? 108 : 76,
    fontSize: 16,
  },
  handwritingButton: {
    position: "absolute",
    right: 12,
    top: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "center",
  },
  scanButton: {
    position: "absolute",
    right: 44,
    top: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "center",
  },
  clearButton: {
    position: "absolute",
    right: 44,
    top: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "center",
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
  vocabResultsList: {
    gap: 8,
  },
  vocabResultCard: {
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  vocabResultContent: {
    gap: 4,
  },
  vocabMainRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
  },
  vocabExpression: {
    fontSize: 20,
    fontWeight: "500",
  },
  vocabReading: {
    fontSize: 14,
  },
  vocabInflection: {
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 2,
  },
  vocabMeaning: {
    fontSize: 13,
    opacity: 0.7,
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
