import { useState, useEffect, useRef, useMemo } from "react";
import { StyleSheet, View, Dimensions, TouchableOpacity } from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import BottomSheet, {
  BottomSheetScrollView,
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
} from "@gorhom/bottom-sheet";

import { ThemedText } from "@/components/themed-text";
import { FuriganaText } from "@/components/furigana-text";
import { AdBanner } from "@/components/ad-banner";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Button, ProgressBar, SrsRatingButtons } from "@/components/ui";
import i18n from "@/i18n";
import { StrokeEvaluator, type StrokeEvaluatorRef } from "@/components/kanji";
import { fsrs } from "@/lib/fsrs";
import type { FsrsCard, FsrsRating } from "@/types";
import {
  getLetterDeckEntries,
  getKanji,
  getCharacterStrokes,
  getExpressionsContainingCharacter,
  getFsrsCard,
  upsertFsrsCard,
  addReviewHistory,
  type ExpressionWord,
} from "@/db";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const CANVAS_SIZE = Math.min(SCREEN_WIDTH - 64, 300);

// Practice type constant
const PRACTICE_TYPE_WRITING = 0;

interface PracticeItem {
  character: string;
  strokes: string[];
  meanings: string[];
  meaningsVi: string[];
  readings: { on: string[]; kun: string[] };
  words: ExpressionWord[];
}

export default function WritingPracticeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { deckId, character, characters } = useLocalSearchParams<{
    deckId?: string;
    character?: string;
    characters?: string;
  }>();

  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");
  const borderColor = useThemeColor(
    { light: "#E5E7EB", dark: "#374151" },
    "background",
  );

  const evaluatorRef = useRef<StrokeEvaluatorRef>(null);
  const bottomSheetRef = useRef<BottomSheet>(null);

  const [practiceData, setPracticeData] = useState<PracticeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isCharacterComplete, setIsCharacterComplete] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const [sessionStats, setSessionStats] = useState({
    correct: 0,
    incorrect: 0,
  });
  const [currentCard, setCurrentCard] = useState<FsrsCard | null>(null);

  // Bottom sheet snap points
  const snapPoints = useMemo(() => ["50%"], []);
  const [characterStartTime, setCharacterStartTime] = useState<number>(
    Date.now(),
  );
  const [repeatQueue, setRepeatQueue] = useState<PracticeItem[]>([]);

  useEffect(() => {
    const loadPracticeData = async () => {
      setLoading(true);
      try {
        let characterList: string[] = [];

        if (characters) {
          characterList = decodeURIComponent(characters).split(",");
        } else if (character) {
          characterList = [decodeURIComponent(character)];
        } else if (deckId) {
          const entries = await getLetterDeckEntries(parseInt(deckId, 10));
          characterList = entries.map((e) => e.character);
        } else {
          characterList = ["日", "本", "人"];
        }

        const items: PracticeItem[] = [];
        for (const char of characterList) {
          const [kanji, strokes, words] = await Promise.all([
            getKanji(char),
            getCharacterStrokes(char),
            getExpressionsContainingCharacter(char, 10),
          ]);

          if (strokes.length > 0) {
            items.push({
              character: char,
              strokes,
              meanings: kanji?.meanings || [char],
              meaningsVi: kanji?.meaningsVi || [],
              readings: {
                on: kanji?.onReadings || [],
                kun: kanji?.kunReadings || [],
              },
              words,
            });
          }
        }

        setPracticeData(items);
      } catch (error) {
        console.error("Failed to load practice data:", error);
      } finally {
        setLoading(false);
      }
    };

    loadPracticeData();
  }, [deckId, character, characters]);

  const currentItem = practiceData[currentIndex];

  // Load FSRS card when current character changes
  useEffect(() => {
    const loadCard = async () => {
      if (currentItem) {
        const card = await getFsrsCard(
          currentItem.character,
          PRACTICE_TYPE_WRITING,
        );
        setCurrentCard(card);
        setCharacterStartTime(Date.now());
        setIsCharacterComplete(false);
        setMistakes(0);
      }
    };
    loadCard();
  }, [currentIndex, currentItem]);

  const progress =
    practiceData.length > 0 ? (currentIndex + 1) / practiceData.length : 0;

  const handleCharacterComplete = (totalMistakes: number) => {
    setMistakes(totalMistakes);
    setIsCharacterComplete(true);
  };

  const handleEndSession = () => {
    router.back();
  };

  const handleRatingSelect = async (rating: FsrsRating, card: FsrsCard) => {
    if (!currentItem) return;

    // Calculate new card parameters based on rating
    const params = fsrs.updateParams(card, rating);
    const interval = fsrs.nextInterval(params);

    // Create updated card
    const updatedCard: FsrsCard = {
      key: currentItem.character,
      practiceType: PRACTICE_TYPE_WRITING,
      status: params.status,
      stability: params.stability,
      difficulty: params.difficulty,
      lapses: rating === "again" ? card.lapses + 1 : card.lapses,
      repeats: card.repeats + 1,
      lastReview: Date.now(),
      interval,
    };

    // Save to database
    await upsertFsrsCard(updatedCard);

    // Save review history
    const duration = Date.now() - characterStartTime;
    await addReviewHistory({
      key: currentItem.character,
      practiceType: PRACTICE_TYPE_WRITING,
      timestamp: Date.now(),
      duration,
      grade: rating,
      mistakes,
      deckId: deckId ? parseInt(deckId, 10) : null,
    });

    // Update session stats
    const wasCorrect = mistakes === 0;
    setSessionStats((prev) => ({
      correct: prev.correct + (wasCorrect ? 1 : 0),
      incorrect: prev.incorrect + (wasCorrect ? 0 : 1),
    }));

    // If "Again" was selected, add to repeat queue
    if (rating === "again") {
      setRepeatQueue((prev) => [...prev, currentItem]);
    }

    // Move to next character
    const moveToNext = () => {
      evaluatorRef.current?.clear();
      setIsCharacterComplete(false);
      setMistakes(0);
    };

    if (currentIndex < practiceData.length - 1) {
      setCurrentIndex((prev) => prev + 1);
      moveToNext();
    } else if (repeatQueue.length > 0 || rating === "again") {
      const newRepeatQueue =
        rating === "again" ? [...repeatQueue, currentItem] : repeatQueue;

      if (newRepeatQueue.length > 0) {
        const nextItem = newRepeatQueue[0];
        const remainingQueue = newRepeatQueue.slice(1);

        setPracticeData((prev) => [...prev, nextItem]);
        setRepeatQueue(remainingQueue);
        setCurrentIndex((prev) => prev + 1);
        moveToNext();
      } else {
        router.back();
      }
    } else {
      router.back();
    }
  };

  const handleRetry = () => {
    evaluatorRef.current?.clear();
    setIsCharacterComplete(false);
    setMistakes(0);
  };

  if (loading) {
    return (
      <SafeAreaView
        style={[styles.container, styles.centered, { backgroundColor }]}
      >
        <ThemedText>{t("common.loading")}</ThemedText>
      </SafeAreaView>
    );
  }

  if (!currentItem || practiceData.length === 0) {
    return (
      <SafeAreaView
        style={[styles.container, styles.centered, { backgroundColor }]}
      >
        <ThemedText>No practice items available</ThemedText>
        <Button
          title={t("common.back")}
          onPress={() => router.back()}
          variant="outline"
          size="medium"
          style={{ marginTop: 16 }}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor }]}>
      {/* Header */}
      <View style={styles.header}>
        <Button
          title={t("common.close")}
          onPress={handleEndSession}
          variant="ghost"
          size="small"
        />
        <View style={styles.progressContainer}>
          <ProgressBar progress={progress} height={6} />
        </View>
        <ThemedText style={styles.progressText}>
          {currentIndex + 1} / {practiceData.length}
        </ThemedText>
      </View>

      {/* Main Content */}
      <View style={styles.content}>
        {/* Character Info */}
        <View style={styles.characterInfo}>
          <ThemedText type="title" style={styles.meaning}>
            {(i18n.language === "vi" && currentItem.meaningsVi.length > 0
              ? currentItem.meaningsVi
              : currentItem.meanings
            )
              .slice(0, 3)
              .join(", ")}
          </ThemedText>
          <ThemedText style={styles.readings}>
            {currentItem.readings.on.join(", ")} /{" "}
            {currentItem.readings.kun.join(", ")}
          </ThemedText>
        </View>

        {/* Writing Canvas with Stroke Evaluator */}
        <StrokeEvaluator
          ref={evaluatorRef}
          key={`${currentItem.character}-${currentIndex}`}
          strokes={currentItem.strokes}
          character={currentItem.character}
          size={CANVAS_SIZE}
          onComplete={handleCharacterComplete}
          showHintButton={!isCharacterComplete}
          showAnswerButton={!isCharacterComplete}
        />

        {/* Words Button */}
        {currentItem.words.length > 0 && (
          <TouchableOpacity
            onPress={() => bottomSheetRef.current?.snapToIndex(0)}
            style={styles.wordsButton}
          >
            <ThemedText style={[styles.wordsButtonText, { color: tintColor }]}>
              {t("kanji.words")} ({currentItem.words.length})
            </ThemedText>
          </TouchableOpacity>
        )}

        {/* SRS Rating Buttons */}
        {isCharacterComplete && (
          <View style={styles.srsContainer}>
            <Button
              title={t("common.retry")}
              onPress={handleRetry}
              variant="ghost"
              size="small"
              style={styles.retryButton}
            />
            <SrsRatingButtons
              character={currentItem.character}
              practiceType={PRACTICE_TYPE_WRITING}
              onRatingSelect={handleRatingSelect}
              card={currentCard}
            />
          </View>
        )}
      </View>

      {/* Session Stats */}
      <View style={styles.statsBar}>
        <View style={styles.statItem}>
          <ThemedText style={styles.statIcon}>✓</ThemedText>
          <ThemedText style={styles.statValue}>
            {sessionStats.correct}
          </ThemedText>
        </View>
        <View style={styles.statItem}>
          <ThemedText style={styles.statIcon}>✗</ThemedText>
          <ThemedText style={styles.statValue}>
            {sessionStats.incorrect}
          </ThemedText>
        </View>
      </View>

      {/* Words Bottom Sheet */}
      <BottomSheet
        ref={bottomSheetRef}
        index={-1}
        snapPoints={snapPoints}
        enablePanDownToClose
        enableDynamicSizing={false}
        backdropComponent={(props: BottomSheetBackdropProps) => (
          <BottomSheetBackdrop
            {...props}
            disappearsOnIndex={-1}
            appearsOnIndex={0}
            opacity={0.5}
            pressBehavior="close"
          />
        )}
        handleIndicatorStyle={{ backgroundColor: borderColor }}
        backgroundStyle={{ backgroundColor }}
      >
        <View style={[styles.sheetHeader, { borderBottomColor: borderColor }]}>
          <ThemedText type="subtitle">{t("kanji.words")}</ThemedText>
          <TouchableOpacity
            onPress={() => bottomSheetRef.current?.close()}
            style={styles.sheetCloseButton}
          >
            <ThemedText style={styles.sheetCloseText}>×</ThemedText>
          </TouchableOpacity>
        </View>
        <BottomSheetScrollView style={styles.sheetContent}>
          {currentItem.words.map((word, index) => (
            <View key={index} style={styles.wordItem}>
              <FuriganaText
                furigana={word.furigana}
                textSize={20}
                annotationSize={11}
                hideCharacter={
                  isCharacterComplete ? undefined : currentItem.character
                }
              />
              <ThemedText style={styles.wordMeaning}>
                {i18n.language === "vi" && word.meaningVi
                  ? word.meaningVi
                  : word.meaning}
              </ThemedText>
            </View>
          ))}
        </BottomSheetScrollView>
      </BottomSheet>

      {/* Banner Ad */}
      <AdBanner style={styles.adBanner} />
    </SafeAreaView>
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
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  progressContainer: {
    flex: 1,
    justifyContent: "center",
    marginHorizontal: 12,
  },
  progressText: {
    fontSize: 12,
    opacity: 0.7,
    minWidth: 50,
    textAlign: "right",
  },
  content: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 16,
  },
  characterInfo: {
    alignItems: "center",
    marginBottom: 16,
  },
  meaning: {
    fontSize: 24,
    marginBottom: 4,
  },
  readings: {
    fontSize: 14,
    opacity: 0.7,
  },
  wordsButton: {
    marginTop: 5,
  },
  wordsButtonText: {
    fontSize: 14,
    textDecorationLine: "underline",
  },
  srsContainer: {
    width: "100%",
    alignItems: "center",
  },
  retryButton: {
    marginBottom: 10,
  },
  statsBar: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 32,
    paddingVertical: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E5E7EB",
  },
  statItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  statIcon: {
    fontSize: 20,
  },
  statValue: {
    fontSize: 18,
    fontWeight: "600",
  },
  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetCloseButton: {
    padding: 4,
  },
  sheetCloseText: {
    fontSize: 28,
    lineHeight: 28,
  },
  sheetContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
  },
  wordItem: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E5E7EB",
  },
  wordMeaning: {
    fontSize: 14,
    marginTop: 4,
    opacity: 0.7,
  },
  adBanner: {
    paddingVertical: 8,
  },
});
