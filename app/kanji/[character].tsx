import { useState, useEffect, useRef, type ReactNode } from "react";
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
import { NoteCard } from "@/components/note-card";
import { useKeyboardShown } from "@/hooks/use-keyboard-shown";
import { AdBanner } from "@/components/ad-banner";
import { ReportTranslationLink } from "@/components/report-translation-link";
import {
  useEffectiveColorScheme,
  useThemeColor,
} from "@/hooks/use-theme-color";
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
import { IconSymbol } from "@/components/ui/icon-symbol";
import { DEMO_MODE, demoState } from "@/lib/demo";

const TAG_COLORS = {
  light: {
    on: ["#E5ECF6", "#3F6AA3"],
    kun: ["#E7F0E9", "#4D7A5A"],
    hanviet: ["#FDEEDC", "#A8651A"],
  },
  dark: {
    on: ["#1F2A38", "#8FB2E0"],
    kun: ["#1F2D23", "#8FC19B"],
    hanviet: ["#352818", "#E6B77A"],
  },
} as const;

/** A reading row: 音 / 訓 tag, label, values and a speak button. */
function ReadingRow({
  tag,
  label,
  tone,
  speak,
  children,
}: {
  tag: string;
  label: string;
  tone: keyof (typeof TAG_COLORS)["light"];
  speak?: string;
  children: ReactNode;
}) {
  const scheme = useEffectiveColorScheme();
  const [bg, fg] = TAG_COLORS[scheme][tone];
  const muted = useThemeColor({}, "muted");
  return (
    <View style={styles.readingRow}>
      <View style={[styles.tag, { backgroundColor: bg }]}>
        <Text style={[styles.tagText, { color: fg }]}>{tag}</Text>
      </View>
      <View style={styles.flex}>
        <ThemedText style={[styles.readingLabel, { color: muted }]}>
          {label}
        </ThemedText>
        {children}
      </View>
      {speak ? <SpeakButton text={speak} size={18} /> : null}
    </View>
  );
}

/**
 * Dictionary readings without the raw notation: "か.く" shows か with the
 * okurigana く dimmed, and the "-" affix marks are dimmed too.
 */
function Readings({ readings, dim }: { readings: string[]; dim: string }) {
  return (
    <ThemedText style={styles.readingValue}>
      {readings.map((reading, i) => {
        const [stem, okurigana = ""] = reading.split(".");
        const prefix = stem.startsWith("-") ? "-" : "";
        const suffix =
          okurigana.endsWith("-") || (!okurigana && stem.endsWith("-"))
            ? "-"
            : "";
        const core = stem.replace(/^-|-$/g, "");
        return (
          <Text key={reading}>
            {i > 0 ? "、" : ""}
            <Text style={{ color: dim }}>{prefix}</Text>
            {core}
            <Text style={{ color: dim }}>
              {okurigana.replace(/-$/, "")}
              {suffix}
            </Text>
          </Text>
        );
      })}
    </ThemedText>
  );
}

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
  const accentSoft = useThemeColor({}, "accentSoft");
  const accentText = useThemeColor({}, "accentText");
  const mutedColor = useThemeColor({}, "muted");
  const placeholder = useThemeColor({}, "placeholder");
  const surface = useThemeColor({}, "surface");
  const dividerColor = useThemeColor({}, "divider");

  const [loading, setLoading] = useState(true);
  // The floating action bar would cover the note box while typing
  const keyboardShown = useKeyboardShown();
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
      await work().catch((error) => {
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
        // Keeps the note box above the keyboard (iOS)
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        style={styles.container}
        contentContainerStyle={styles.content}
      >
        {/* Kanji, meaning and key facts in one view */}
        <View style={styles.hero}>
          <Card style={styles.kanjiCard}>
            <KanjiDisplay
              character={kanjiData.character}
              strokes={kanjiData.strokes}
              size={150}
              showGrid={true}
            />
            {kanjiData.strokes.length > 0 && (
              <Pressable
                style={({ pressed }) => [
                  styles.replay,
                  { backgroundColor: accentSoft },
                  pressed && { opacity: 0.7 },
                ]}
                onPress={() => setShowStrokeAnimation(true)}
                accessibilityRole="button"
                accessibilityLabel={t("practice.strokeOrder")}
              >
                <IconSymbol name="play.fill" size={14} color={accentText} />
              </Pressable>
            )}
          </Card>
          <View style={styles.heroSide}>
            {hasMeanings && (
              <ThemedText style={styles.meaning} numberOfLines={3}>
                {(kanjiData.meaningsLocal?.length
                  ? kanjiData.meaningsLocal
                  : kanjiData.meanings
                ).join(", ")}
              </ThemedText>
            )}
            <View style={styles.facts}>
              {Boolean(kanjiData.jlptLevel) && (
                <ThemedText
                  style={[
                    styles.fact,
                    { backgroundColor: accentSoft, color: accentText },
                  ]}
                >
                  N{kanjiData.jlptLevel}
                </ThemedText>
              )}
              <ThemedText
                style={[
                  styles.fact,
                  { backgroundColor: cardBgColor, color: mutedColor },
                ]}
              >
                {kanjiData.strokeCount} {t("kanji.strokes")}
              </ThemedText>
              {kanjiData.frequency && (
                <ThemedText
                  style={[
                    styles.fact,
                    { backgroundColor: cardBgColor, color: mutedColor },
                  ]}
                  accessibilityLabel={`${t("kanji.frequency")} ${kanjiData.frequency}`}
                >
                  #{kanjiData.frequency}
                </ThemedText>
              )}
            </View>
          </View>
        </View>

        {/* Readings: 音 / 訓 tags, okurigana dimmed */}
        {hasReadings && (
          <Card style={[styles.card, styles.readingsCard]}>
            {i18n.language === "vi" && kanjiData.hanviet && (
              <ReadingRow tag="漢" label={t("kanji.hanviet")} tone="hanviet">
                <ThemedText style={styles.readingValue}>
                  {kanjiData.hanviet}
                </ThemedText>
              </ReadingRow>
            )}
            {kanjiData.onReadings.length > 0 && (
              <ReadingRow
                tag="音"
                label={t("kanji.onYomi")}
                tone="on"
                speak={kanjiData.onReadings.map(stripReadingMarks).join("、")}
              >
                <Readings readings={kanjiData.onReadings} dim={placeholder} />
              </ReadingRow>
            )}
            {kanjiData.kunReadings.length > 0 && (
              <ReadingRow
                tag="訓"
                label={t("kanji.kunYomi")}
                tone="kun"
                speak={kanjiData.kunReadings.map(stripReadingMarks).join("、")}
              >
                <Readings readings={kanjiData.kunReadings} dim={placeholder} />
              </ReadingRow>
            )}
          </Card>
        )}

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
                  {word.meaningLocal ? word.meaningLocal : word.meaning}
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

        <NoteCard noteKey={kanjiData.character} />

        {/* Easy-to-confuse kanji (shared components) */}
        <LookAlikeCard character={kanjiData.character} />

        {/* Banner Ad */}
        <ReportTranslationLink subject={kanjiData.character} />
        <AdBanner style={styles.adBanner} />
      </ScrollView>

      {/* Actions: add to deck (icon) and practice */}
      {!keyboardShown && (
        <View
          style={[
            styles.actionBar,
            { backgroundColor: surface, borderTopColor: dividerColor },
          ]}
        >
          <Pressable
            onPress={handleAddToDeck}
            accessibilityRole="button"
            accessibilityLabel={t("kanji.addToDeck")}
            style={({ pressed }) => [
              styles.addButton,
              { backgroundColor: cardBgColor },
              pressed && { opacity: 0.7 },
            ]}
          >
            <Ionicons name="add" size={26} color={textColor} />
          </Pressable>
          {kanjiData.strokes.length > 0 && (
            <Button
              title={t("kanji.practiceThis")}
              onPress={() =>
                router.push(
                  `/practice/character/writing?character=${encodeURIComponent(kanjiData.character)}`,
                )
              }
              size="large"
              style={styles.flex}
            />
          )}
        </View>
      )}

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
  flex: { flex: 1 },
  cardTitle: { marginBottom: 10 },
  hero: {
    flexDirection: "row",
    gap: 16,
    alignItems: "center",
    marginBottom: 16,
  },
  kanjiCard: { padding: 8, alignItems: "center", justifyContent: "center" },
  replay: {
    position: "absolute",
    right: 8,
    bottom: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  heroSide: { flex: 1, gap: 10 },
  meaning: { fontSize: 24, lineHeight: 30, fontWeight: "800" },
  facts: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  fact: {
    fontSize: 12,
    fontWeight: "800",
    borderRadius: 8,
    overflow: "hidden",
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  readingsCard: { paddingVertical: 4 },
  readingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
  },
  tag: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  tagText: { fontSize: 16, fontWeight: "600" },
  readingLabel: { fontSize: 11, lineHeight: 14 },
  readingValue: { fontSize: 19, lineHeight: 28 },
  actionBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 30,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  addButton: {
    width: 54,
    height: 54,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  container: {
    flex: 1,
  },
  centered: {
    justifyContent: "center",
    alignItems: "center",
  },
  content: {
    padding: 16,
    paddingBottom: 120,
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
  card: {
    marginBottom: 16,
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
  adBanner: {
    marginTop: 24,
  },
});
