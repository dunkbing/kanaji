import { useState, useEffect, useCallback, useRef } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import i18n from "@/i18n";
import { SafeAreaView } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import BottomSheet, { BottomSheetScrollView } from "@gorhom/bottom-sheet";

import { ThemedText } from "@/components/themed-text";
import { FuriganaText } from "@/components/furigana-text";
import { AdBanner } from "@/components/ad-banner";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Card, Button } from "@/components/ui";
import {
  KanjiDisplay,
  AnimatedStrokeDisplay,
  DecompositionTree,
} from "@/components/kanji";
import {
  getKanji,
  getCharacterStrokes,
  getExpressionsContainingCharacter,
  getKanjiDecomposition,
  getAllLetterDecks,
  addLetterDeckEntry,
  type ExpressionWord,
  type DecompositionNode,
} from "@/db";
import type { Kanji, LetterDeck } from "@/types";

interface KanjiDetailData extends Kanji {
  strokes: string[];
}

export default function KanjiDetailScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { character } = useLocalSearchParams<{ character: string }>();

  const bottomSheetRef = useRef<BottomSheet>(null);

  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const cardBgColor = useThemeColor(
    { light: "#F3F4F6", dark: "#1F2937" },
    "background",
  );
  const sheetBgColor = useThemeColor(
    { light: "#FFFFFF", dark: "#1F2937" },
    "background",
  );
  const handleColor = useThemeColor(
    { light: "#D1D5DB", dark: "#4B5563" },
    "background",
  );

  const [loading, setLoading] = useState(true);
  const [kanjiData, setKanjiData] = useState<KanjiDetailData | null>(null);
  const [expressions, setExpressions] = useState<ExpressionWord[]>([]);
  const [decomposition, setDecomposition] = useState<DecompositionNode | null>(
    null,
  );
  const [showStrokeAnimation, setShowStrokeAnimation] = useState(false);
  const [letterDecks, setLetterDecks] = useState<LetterDeck[]>([]);

  const decodedCharacter = decodeURIComponent(character || "");

  const loadKanjiData = useCallback(async () => {
    if (!decodedCharacter) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [kanji, strokes, words, decomp] = await Promise.all([
        getKanji(decodedCharacter),
        getCharacterStrokes(decodedCharacter),
        getExpressionsContainingCharacter(decodedCharacter, 10),
        getKanjiDecomposition(decodedCharacter),
      ]);

      setExpressions(words);
      // Only show decomposition if it has children (actual breakdown)
      setDecomposition(decomp.children.length > 0 ? decomp : null);

      if (kanji) {
        setKanjiData({
          ...kanji,
          strokes: strokes.length > 0 ? strokes : kanji.strokes,
        });
      } else if (strokes.length > 0) {
        // Character has strokes but no kanji data (e.g., hiragana/katakana)
        setKanjiData({
          character: decodedCharacter,
          meanings: [],
          onReadings: [],
          kunReadings: [],
          strokeCount: strokes.length,
          strokes,
        });
      } else {
        setKanjiData(null);
      }
    } catch (error) {
      console.error("Failed to load kanji data:", error);
      setKanjiData(null);
    } finally {
      setLoading(false);
    }
  }, [decodedCharacter]);

  useEffect(() => {
    loadKanjiData();
  }, [loadKanjiData]);

  // Open deck picker
  const handleAddToDeck = useCallback(async () => {
    const decks = await getAllLetterDecks();
    setLetterDecks(decks);
    bottomSheetRef.current?.expand();
  }, []);

  // Add to deck
  const handleDeckSelect = useCallback(
    async (deckId: number) => {
      if (!kanjiData) return;

      try {
        await addLetterDeckEntry(deckId, kanjiData.character);
        bottomSheetRef.current?.close();
      } catch (error) {
        console.error("Failed to add to deck:", error);
      }
    },
    [kanjiData],
  );

  if (loading) {
    return (
      <SafeAreaView
        style={[styles.container, styles.centered, { backgroundColor }]}
      >
        <Stack.Screen
          options={{
            title: decodedCharacter,
            headerBackTitle: t("common.back"),
          }}
        />
        <ActivityIndicator size="large" />
      </SafeAreaView>
    );
  }

  if (!kanjiData) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor }]}>
        <Stack.Screen
          options={{
            title: decodedCharacter,
            headerBackTitle: t("common.back"),
          }}
        />
        <View style={styles.notFound}>
          <Text style={[styles.notFoundChar, { color: textColor }]}>
            {decodedCharacter}
          </Text>
          <ThemedText>Character details not available</ThemedText>
          <Button
            title={t("common.back")}
            onPress={() => router.back()}
            variant="outline"
            size="medium"
            style={{ marginTop: 16 }}
          />
        </View>
      </SafeAreaView>
    );
  }

  const hasReadings =
    kanjiData.onReadings.length > 0 || kanjiData.kunReadings.length > 0;
  const hasMeanings = kanjiData.meanings.length > 0;

  return (
    <GestureHandlerRootView style={[styles.container, { backgroundColor }]}>
      <Stack.Screen
        options={{
          title: kanjiData.character,
          headerBackTitle: t("common.back"),
        }}
      />
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
      >
        {/* Kanji Display */}
        <View style={styles.kanjiSection}>
          <KanjiDisplay
            character={kanjiData.character}
            strokes={kanjiData.strokes}
            size={200}
            showGrid={true}
          />
          {kanjiData.strokes.length > 0 && (
            <TouchableOpacity
              style={[styles.animateButton, { backgroundColor: cardBgColor }]}
              onPress={() => setShowStrokeAnimation(true)}
            >
              <ThemedText>▶ {t("practice.strokeOrder")}</ThemedText>
            </TouchableOpacity>
          )}

          {/* Actions */}
          <View style={styles.actions}>
            <Button
              title={t("kanji.addToDeck")}
              onPress={handleAddToDeck}
              variant="outline"
              size="medium"
              style={styles.actionButton}
            />
            {kanjiData.strokes.length > 0 && (
              <Button
                title={t("kanji.practiceThis")}
                onPress={() =>
                  router.push(
                    `/practice/character/writing?character=${encodeURIComponent(kanjiData.character)}`,
                  )
                }
                variant="primary"
                size="medium"
                style={styles.actionButton}
              />
            )}
          </View>
        </View>

        {/* Meanings */}
        {hasMeanings && (
          <Card variant="outlined" style={styles.card}>
            <ThemedText type="subtitle" style={styles.cardTitle}>
              {t("kanji.meanings")}
            </ThemedText>
            <ThemedText style={styles.meanings}>
              {i18n.language === "vi" &&
              kanjiData.meaningsVi &&
              kanjiData.meaningsVi.length > 0
                ? kanjiData.meaningsVi.join(", ")
                : kanjiData.meanings.join(", ")}
            </ThemedText>
          </Card>
        )}

        {/* Readings */}
        {hasReadings && (
          <Card variant="outlined" style={styles.card}>
            <ThemedText type="subtitle" style={styles.cardTitle}>
              {t("kanji.readings")}
            </ThemedText>
            <View style={styles.readingsRow}>
              {kanjiData.onReadings.length > 0 && (
                <View style={styles.readingCol}>
                  <ThemedText style={styles.readingLabel}>
                    {t("kanji.onYomi")}
                  </ThemedText>
                  <ThemedText style={styles.readingValue}>
                    {kanjiData.onReadings.join("、")}
                  </ThemedText>
                </View>
              )}
              {kanjiData.kunReadings.length > 0 && (
                <View style={styles.readingCol}>
                  <ThemedText style={styles.readingLabel}>
                    {t("kanji.kunYomi")}
                  </ThemedText>
                  <ThemedText style={styles.readingValue}>
                    {kanjiData.kunReadings.join("、")}
                  </ThemedText>
                </View>
              )}
            </View>
          </Card>
        )}

        {/* Info */}
        <Card variant="outlined" style={styles.card}>
          <View style={styles.infoGrid}>
            <View style={styles.infoItem}>
              <ThemedText style={styles.infoLabel}>
                {t("kanji.strokeCount")}
              </ThemedText>
              <ThemedText style={styles.infoValue}>
                {kanjiData.strokeCount} {t("kanji.strokes")}
              </ThemedText>
            </View>
            {kanjiData.jlptLevel && (
              <View style={styles.infoItem}>
                <ThemedText style={styles.infoLabel}>
                  {t("kanji.jlptLevel")}
                </ThemedText>
                <ThemedText style={styles.infoValue}>
                  N{kanjiData.jlptLevel}
                </ThemedText>
              </View>
            )}
            {kanjiData.frequency && (
              <View style={styles.infoItem}>
                <ThemedText style={styles.infoLabel}>
                  {t("kanji.frequency")}
                </ThemedText>
                <ThemedText style={styles.infoValue}>
                  #{kanjiData.frequency}
                </ThemedText>
              </View>
            )}
          </View>
        </Card>

        {/* Decomposition */}
        {decomposition && (
          <Card variant="outlined" style={styles.card}>
            <ThemedText type="subtitle" style={styles.cardTitle}>
              {t("kanji.decomposition")}
            </ThemedText>
            <DecompositionTree
              decomposition={decomposition}
              rootCharacter={kanjiData.character}
            />
          </Card>
        )}

        {/* Words containing this character */}
        {expressions.length > 0 && (
          <Card variant="outlined" style={styles.card}>
            <ThemedText type="subtitle" style={styles.cardTitle}>
              {t("kanji.words")}
            </ThemedText>
            {expressions.map((word, index) => (
              <View key={index} style={styles.wordItem}>
                {word.furigana ? (
                  <FuriganaText
                    furigana={word.furigana}
                    textSize={18}
                    annotationSize={10}
                  />
                ) : (
                  <View style={styles.wordRow}>
                    <Text style={[styles.wordExpression, { color: textColor }]}>
                      {word.expression}
                    </Text>
                    {word.reading && (
                      <ThemedText style={styles.wordReading}>
                        {word.reading}
                      </ThemedText>
                    )}
                  </View>
                )}
                <ThemedText style={styles.wordMeaning}>
                  {i18n.language === "vi" && word.meaningVi
                    ? word.meaningVi
                    : word.meaning}
                </ThemedText>
              </View>
            ))}
          </Card>
        )}

        {/* Banner Ad */}
        <AdBanner style={styles.adBanner} />
      </ScrollView>

      {/* Stroke Order Animation Modal */}
      {kanjiData.strokes.length > 0 && (
        <AnimatedStrokeDisplay
          character={kanjiData.character}
          strokes={kanjiData.strokes}
          visible={showStrokeAnimation}
          onClose={() => setShowStrokeAnimation(false)}
        />
      )}

      {/* Deck Picker Bottom Sheet */}
      <BottomSheet
        ref={bottomSheetRef}
        index={-1}
        snapPoints={["50%"]}
        enablePanDownToClose
        backgroundStyle={{ backgroundColor: sheetBgColor }}
        handleIndicatorStyle={{ backgroundColor: handleColor }}
      >
        <View style={styles.sheetHeader}>
          <ThemedText style={styles.sheetTitle}>
            {t("kanji.addToDeck")}
          </ThemedText>
        </View>
        <BottomSheetScrollView contentContainerStyle={styles.sheetContent}>
          {letterDecks.length === 0 ? (
            <View style={styles.emptyDecks}>
              <ThemedText style={styles.emptyDecksText}>
                {t("decks.emptyDeck")}
              </ThemedText>
              <Button
                title={t("decks.createDeck")}
                onPress={() => {
                  bottomSheetRef.current?.close();
                  router.push("/deck/create");
                }}
                variant="outline"
                size="small"
                style={{ marginTop: 12 }}
              />
            </View>
          ) : (
            letterDecks.map((deck) => (
              <Button
                key={deck.id}
                title={deck.name}
                onPress={() => handleDeckSelect(deck.id)}
                variant="ghost"
                size="medium"
                style={styles.deckButton}
              />
            ))
          )}
        </BottomSheetScrollView>
      </BottomSheet>
    </GestureHandlerRootView>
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
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  notFound: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  notFoundChar: {
    fontSize: 80,
    marginBottom: 16,
  },
  kanjiSection: {
    alignItems: "center",
    marginBottom: 24,
  },
  animateButton: {
    marginTop: 12,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  card: {
    marginBottom: 16,
  },
  cardTitle: {
    marginBottom: 12,
  },
  meanings: {
    fontSize: 18,
  },
  readingsRow: {
    flexDirection: "row",
  },
  readingCol: {
    flex: 1,
  },
  readingLabel: {
    fontSize: 12,
    opacity: 0.7,
    marginBottom: 4,
  },
  readingValue: {
    fontSize: 18,
  },
  infoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  infoItem: {
    width: "50%",
    marginBottom: 12,
  },
  infoLabel: {
    fontSize: 12,
    opacity: 0.7,
    marginBottom: 2,
  },
  infoValue: {
    fontSize: 16,
    fontWeight: "500",
  },
  wordItem: {
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E5E7EB",
  },
  wordRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
  },
  wordExpression: {
    fontSize: 18,
  },
  wordReading: {
    fontSize: 14,
    opacity: 0.7,
  },
  wordMeaning: {
    fontSize: 14,
    marginTop: 4,
    opacity: 0.7,
  },
  actions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 16,
    width: "100%",
  },
  actionButton: {
    flex: 1,
  },
  adBanner: {
    marginTop: 24,
  },
  sheetHeader: {
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E5E7EB",
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: "600",
    textAlign: "center",
  },
  sheetContent: {
    padding: 16,
  },
  emptyDecks: {
    alignItems: "center",
    paddingVertical: 20,
  },
  emptyDecksText: {
    opacity: 0.7,
  },
  deckButton: {
    marginBottom: 8,
  },
});
