import { useState, useEffect, useRef } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  Pressable,
  ActivityIndicator,
} from "react-native";
import { Text } from "@/components/app-text";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Ionicons from "@expo/vector-icons/Ionicons";

import { ThemedText } from "@/components/themed-text";
import { FuriganaText } from "@/components/furigana-text";
import { SentenceCard } from "@/components/sentence-card";
import { AdBanner } from "@/components/ad-banner";
import { ReportTranslationLink } from "@/components/report-translation-link";
import { useThemeColor } from "@/hooks/use-theme-color";
import {
  Card,
  Button,
  SpeakButton,
  DeckPickerBottomSheet,
  type DeckPickerBottomSheetRef,
} from "@/components/ui";
import {
  KanjiDisplay,
  AnimatedStrokeDisplay,
  DecompositionTree,
  MemoryStoryCard,
  LookAlikeCard,
} from "@/components/kanji";
import {
  getKanji,
  getCharacterStrokes,
  getExpressionsContainingCharacter,
  getKanjiDecomposition,
  getVocabByExpression,
  searchSentences,
  stripReadingMarks,
  type ExpressionWord,
  type VocabSentence,
  type DecompositionNode,
} from "@/db";
import type { Kanji } from "@/types";
import { HairlineColor } from "@/constants/theme";
import { DEMO_MODE, demoState } from "@/lib/demo";

interface KanjiDetailData extends Kanji {
  strokes: string[];
}

export default function KanjiDetailScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { character } = useLocalSearchParams<{ character: string }>();

  const deckPickerRef = useRef<DeckPickerBottomSheetRef>(null);

  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const tintColor = useThemeColor({}, "tint");
  const cardBgColor = useThemeColor({}, "cardBackground");

  const [loading, setLoading] = useState(true);
  const [kanjiData, setKanjiData] = useState<KanjiDetailData | null>(null);
  const [expressions, setExpressions] = useState<ExpressionWord[]>([]);
  const [sentences, setSentences] = useState<VocabSentence[]>([]);
  const [decomposition, setDecomposition] = useState<DecompositionNode | null>(
    null,
  );
  const [showStrokeAnimation, setShowStrokeAnimation] = useState(
    DEMO_MODE && demoState.autoPlayStrokeOrder,
  );

  const decodedCharacter = decodeURIComponent(character || "");

  useEffect(() => {
    const loadKanjiData = async () => {
      if (!decodedCharacter) {
        setLoading(false);
        return;
      }

      setLoading(true);
      const work = async () => {
        const [kanji, strokes, words, decomp, examples] = await Promise.all([
          getKanji(decodedCharacter),
          getCharacterStrokes(decodedCharacter),
          getExpressionsContainingCharacter(decodedCharacter, 10),
          getKanjiDecomposition(decodedCharacter),
          // kana appear in nearly every sentence, so only kanji get examples
          /\p{Script=Han}/u.test(decodedCharacter)
            ? searchSentences(decodedCharacter, 3)
            : Promise.resolve([]),
        ]);

        setExpressions(words);
        setSentences(examples);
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
      };
      await work()
        .catch((error) => {
          console.error("Failed to load kanji data:", error);
          setKanjiData(null);
        });
      setLoading(false);
    };

    loadKanjiData();
  // language: reload meanings and translations after a language switch
  }, [decodedCharacter, i18n.language]);

  // Open deck picker for character
  const handleAddToDeck = () => {
    if (!kanjiData) return;
    deckPickerRef.current?.openForCharacter(kanjiData.character);
  };

  // Add word to vocab deck
  const handleAddWordToDeck = (word: ExpressionWord) => {
    return async () => {
      // Try to find the vocab ID for this expression
      const vocab = await getVocabByExpression(word.expression);
      if (vocab) {
        deckPickerRef.current?.openForVocab(vocab.id);
      }
    };
  };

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
    kanjiData.onReadings.length > 0 ||
    kanjiData.kunReadings.length > 0 ||
    (i18n.language === "vi" && kanjiData.hanviet);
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
        contentInsetAdjustmentBehavior="automatic"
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
            <Pressable
              style={({ pressed }) => [
                styles.animateButton,
                { backgroundColor: cardBgColor },
                pressed && { opacity: 0.7 },
              ]}
              onPress={() => setShowStrokeAnimation(true)}
            >
              <ThemedText>▶ {t("practice.strokeOrder")}</ThemedText>
            </Pressable>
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
              {kanjiData.meaningsLocal &&
              kanjiData.meaningsLocal.length > 0
                ? kanjiData.meaningsLocal.join(", ")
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
            {/* Hán Việt - only show when locale is Vietnamese */}
            {i18n.language === "vi" && kanjiData.hanviet && (
              <View style={styles.hanvietRow}>
                <ThemedText style={[styles.readingLabel, styles.hanvietLabel]}>
                  {t("kanji.hanviet")}
                </ThemedText>
                <ThemedText style={styles.hanvietValue}>
                  {kanjiData.hanviet}
                </ThemedText>
              </View>
            )}
            <View style={styles.readingsRow}>
              {kanjiData.onReadings.length > 0 && (
                <View style={styles.readingCol}>
                  <View style={styles.readingLabelRow}>
                    <ThemedText style={styles.readingLabel}>
                      {t("kanji.onYomi")}
                    </ThemedText>
                    <SpeakButton
                      text={kanjiData.onReadings
                        .map(stripReadingMarks)
                        .join("、")}
                      size={18}
                    />
                  </View>
                  <ThemedText style={styles.readingValue}>
                    {kanjiData.onReadings.join("、")}
                  </ThemedText>
                </View>
              )}
              {kanjiData.kunReadings.length > 0 && (
                <View style={styles.readingCol}>
                  <View style={styles.readingLabelRow}>
                    <ThemedText style={styles.readingLabel}>
                      {t("kanji.kunYomi")}
                    </ThemedText>
                    <SpeakButton
                      text={kanjiData.kunReadings
                        .map(stripReadingMarks)
                        .join("、")}
                      size={18}
                    />
                  </View>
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
            {Boolean(kanjiData.jlptLevel) && (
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

        {/* Memory story (Apple Intelligence, hidden where unavailable) */}
        {hasMeanings && (
          <MemoryStoryCard
            kanji={kanjiData}
            components={decomposition?.children.map((c) => c.character) ?? []}
          />
        )}

        {/* Easy-to-confuse kanji (shared components) */}
        <LookAlikeCard character={kanjiData.character} />

        {/* Words containing this character */}
        {expressions.length > 0 && (
          <Card variant="outlined" style={styles.card}>
            <ThemedText type="subtitle" style={styles.cardTitle}>
              {t("kanji.words")}
            </ThemedText>
            {expressions.map((word) => (
              <View key={word.id} style={styles.wordItem}>
                <View style={styles.wordHeader}>
                  <View style={styles.wordContent}>
                    {word.furigana ? (
                      <FuriganaText
                        furigana={word.furigana}
                        textSize={18}
                        annotationSize={10}
                      />
                    ) : (
                      <View style={styles.wordRow}>
                        <Text
                          style={[styles.wordExpression, { color: textColor }]}
                        >
                          {word.expression}
                        </Text>
                        {word.reading && (
                          <ThemedText style={styles.wordReading}>
                            {word.reading}
                          </ThemedText>
                        )}
                      </View>
                    )}
                  </View>
                  <SpeakButton
                    text={word.reading || word.expression}
                    style={styles.speakWordButton}
                  />
                  <Pressable
                    style={({ pressed }) => [
                      styles.addWordButton,
                      pressed && { opacity: 0.7 },
                    ]}
                    onPress={handleAddWordToDeck(word)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons
                      name="add-circle-outline"
                      size={24}
                      color={tintColor}
                    />
                  </Pressable>
                </View>
                <ThemedText style={styles.wordMeaning}>
                  {word.meaningLocal
                    ? word.meaningLocal
                    : word.meaning}
                </ThemedText>
              </View>
            ))}
          </Card>
        )}

        {/* Example sentences containing this kanji */}
        {sentences.length > 0 && (
          <Card variant="outlined" style={styles.card}>
            <ThemedText type="subtitle" style={styles.cardTitle}>
              {t("vocab.examples")}
            </ThemedText>
            {sentences.map((sentence) => (
              <SentenceCard key={sentence.japanese} sentence={sentence} />
            ))}
          </Card>
        )}

        {/* Banner Ad */}
        <ReportTranslationLink subject={kanjiData.character} />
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
      <DeckPickerBottomSheet ref={deckPickerRef} />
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
  hanvietRow: {
    marginBottom: 12,
  },
  hanvietLabel: {
    marginBottom: 4,
  },
  hanvietValue: {
    fontSize: 20,
    fontWeight: "600",
  },
  readingsRow: {
    flexDirection: "row",
  },
  readingCol: {
    flex: 1,
  },
  readingLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 4,
  },
  readingLabel: {
    fontSize: 12,
    opacity: 0.7,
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
    borderBottomColor: HairlineColor,
  },
  wordHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  wordContent: {
    flex: 1,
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
  speakWordButton: {
    marginRight: 4,
  },
  addWordButton: {
    padding: 4,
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
});
