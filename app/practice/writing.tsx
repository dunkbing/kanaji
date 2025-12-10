import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  StyleSheet,
  View,
  Text,
  Dimensions,
  TouchableOpacity,
} from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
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
import {
  StrokeCanvas,
  KanjiDisplay,
  AnimatedStrokeDisplay,
  type StrokeCanvasRef,
} from "@/components/kanji";
import { useAppStore } from "@/store";
import { evaluateStroke, checkStrokeDirection } from "@/lib";
import { fsrs } from "@/lib/fsrs";
import type { Point } from "@/lib/svgPath";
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

// Thresholds for stroke evaluation
const CORRECT_THRESHOLD = 80; // Below this is correct
const ALMOST_CORRECT_THRESHOLD = 120; // Between correct and this - auto-correct
const SHOW_HINT_AFTER_MISTAKES = 2; // Show hint after this many consecutive mistakes

interface PracticeItem {
  character: string;
  strokes: string[];
  meanings: string[];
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
  const textColor = useThemeColor({}, "text");
  const tintColor = useThemeColor({}, "tint");
  const borderColor = useThemeColor(
    { light: "#E5E7EB", dark: "#374151" },
    "background",
  );
  const hapticsEnabled = useAppStore((state) => state.hapticsEnabled);

  const canvasRef = useRef<StrokeCanvasRef>(null);
  const bottomSheetRef = useRef<BottomSheet>(null);

  const [practiceData, setPracticeData] = useState<PracticeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [currentStrokeIndex, setCurrentStrokeIndex] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const [consecutiveMistakes, setConsecutiveMistakes] = useState(0);
  const [completedStrokes, setCompletedStrokes] = useState<boolean[]>([]);
  const [sessionStats, setSessionStats] = useState({
    correct: 0,
    incorrect: 0,
  });
  const [showStrokeAnimation, setShowStrokeAnimation] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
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
          // Characters passed directly (from group selection)
          characterList = decodeURIComponent(characters).split(",");
        } else if (character) {
          // Single character practice (from kanji detail screen)
          characterList = [decodeURIComponent(character)];
        } else if (deckId) {
          // Load characters from deck
          const entries = await getLetterDeckEntries(parseInt(deckId, 10));
          characterList = entries.map((e) => e.character);
        } else {
          // Default sample characters if no deck or character
          characterList = ["日", "本", "人"];
        }

        // Load kanji data for each character
        const items: PracticeItem[] = [];
        for (const char of characterList) {
          const [kanji, strokes, words] = await Promise.all([
            getKanji(char),
            getCharacterStrokes(char),
            getExpressionsContainingCharacter(char, 10),
          ]);

          // Debug: log the first stroke to see the format
          if (strokes.length > 0) {
            console.log(
              `[writing] Loaded strokes for ${char}:`,
              strokes.length,
              "strokes",
            );
            console.log(
              `[writing] First stroke sample:`,
              strokes[0]?.substring(0, 100),
            );

            items.push({
              character: char,
              strokes,
              meanings: kanji?.meanings || [char],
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
      }
    };
    loadCard();
  }, [currentIndex, currentItem, practiceData]);

  const totalStrokes = currentItem?.strokes.length || 0;
  const isCharacterComplete = currentStrokeIndex >= totalStrokes;

  const progress =
    practiceData.length > 0
      ? (currentIndex + currentStrokeIndex / Math.max(totalStrokes, 1)) /
        practiceData.length
      : 0;

  const showFeedback = (message: string) => {
    setFeedbackMessage(message);
    setTimeout(() => setFeedbackMessage(null), 1500);
  };

  const handleStrokeComplete = useCallback(
    (points: Point[], userPathString: string) => {
      if (!currentItem || isCharacterComplete) return;

      const referenceStroke = currentItem.strokes[currentStrokeIndex];
      const result = evaluateStroke(points, referenceStroke, 109);
      // Use generous tolerance (30 units out of 109, ~27% of canvas) for direction check
      const directionCorrect = checkStrokeDirection(
        points,
        referenceStroke,
        30,
      );

      console.log("Stroke evaluation:", {
        refStroke: referenceStroke?.substring(0, 60) + "...",
        userPointsCount: points.length,
        error: result.error,
        isCorrect: result.isCorrect,
        directionCorrect,
        lengthError: result.lengthError,
        positionError: result.positionError,
        scaleError: result.scaleError,
        pointError: result.pointError,
      });

      if (result.error < CORRECT_THRESHOLD) {
        // Correct stroke - use the reference stroke for clean display (no overlay feedback)
        if (hapticsEnabled) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }
        canvasRef.current?.addCompletedStroke(referenceStroke, "#4CAF50"); // Green, use reference
        setCompletedStrokes((prev) => [...prev, true]);
        setConsecutiveMistakes(0);

        // For the last stroke, delay the index update to let the animation play
        const isLastStroke = currentStrokeIndex === totalStrokes - 1;
        if (isLastStroke) {
          setTimeout(() => {
            setCurrentStrokeIndex((prev) => prev + 1);
          }, 300); // Match animation duration
        } else {
          setCurrentStrokeIndex((prev) => prev + 1);
        }
      } else if (result.error < ALMOST_CORRECT_THRESHOLD) {
        // Almost correct - show hint briefly then add correct stroke
        if (hapticsEnabled) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }
        canvasRef.current?.clearCurrentStroke();
        canvasRef.current?.showErrorHint("shape", referenceStroke);
        const newConsecutiveMistakes = consecutiveMistakes + 1;
        setMistakes((prev) => prev + 1);
        setConsecutiveMistakes(newConsecutiveMistakes);
        setCompletedStrokes((prev) => [...prev, false]);
      } else {
        // Incorrect stroke
        if (hapticsEnabled) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        }

        const newConsecutiveMistakes = consecutiveMistakes + 1;
        setMistakes((prev) => prev + 1);
        setConsecutiveMistakes(newConsecutiveMistakes);
        setCompletedStrokes((prev) => [...prev, false]);

        // Determine what kind of hint to show
        if (!directionCorrect) {
          // Wrong direction - show direction hint
          canvasRef.current?.showErrorHint("direction", referenceStroke);
          showFeedback(t("practice.wrongDirection"));
        } else if (result.positionError > 50) {
          // Wrong position
          canvasRef.current?.showErrorHint("position", referenceStroke);
          showFeedback(t("practice.wrongPosition"));
        } else {
          // Wrong shape
          canvasRef.current?.showErrorHint("shape", referenceStroke);
          showFeedback(t("practice.tryAgain"));
        }

        // Clear the user's stroke after showing hint
        canvasRef.current?.clearCurrentStroke();

        // Auto-show guide after too many mistakes
        if (newConsecutiveMistakes >= SHOW_HINT_AFTER_MISTAKES) {
          setShowHint(true);
        }
      }
    },
    [
      currentItem,
      isCharacterComplete,
      currentStrokeIndex,
      hapticsEnabled,
      totalStrokes,
      consecutiveMistakes,
      t,
    ],
  );

  const handleShowHint = () => {
    setShowHint(true);
    setTimeout(() => setShowHint(false), 3000);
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
      setCurrentStrokeIndex(0);
      setMistakes(0);
      setConsecutiveMistakes(0);
      setCompletedStrokes([]);
      setShowHint(false);
      canvasRef.current?.clear();
    };

    if (currentIndex < practiceData.length - 1) {
      // More characters in main queue
      setCurrentIndex((prev) => prev + 1);
      moveToNext();
    } else if (repeatQueue.length > 0 || rating === "again") {
      // Process repeat queue - add current item to practice data and continue
      const newRepeatQueue =
        rating === "again" ? [...repeatQueue, currentItem] : repeatQueue;

      if (newRepeatQueue.length > 0) {
        // Take first item from repeat queue and add to practice data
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
      // Session complete
      router.back();
    }
  };

  const handleRetry = () => {
    setCurrentStrokeIndex(0);
    setMistakes(0);
    setConsecutiveMistakes(0);
    setCompletedStrokes([]);
    setShowHint(false);
    canvasRef.current?.clear();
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
            {currentItem.meanings.join(", ")}
          </ThemedText>
          <ThemedText style={styles.readings}>
            {currentItem.readings.on.join(", ")} /{" "}
            {currentItem.readings.kun.join(", ")}
          </ThemedText>
        </View>

        {/* Writing Canvas */}
        <View style={styles.canvasContainer}>
          {isCharacterComplete ? (
            <View style={styles.completedContainer}>
              <KanjiDisplay
                character={currentItem.character}
                strokes={currentItem.strokes}
                size={CANVAS_SIZE}
                showGrid={true}
              />
            </View>
          ) : (
            <View>
              <StrokeCanvas
                ref={canvasRef}
                size={CANVAS_SIZE}
                referenceStrokes={currentItem.strokes}
                currentStrokeIndex={currentStrokeIndex}
                showGuide={showHint}
                showGrid={true}
                onStrokeComplete={handleStrokeComplete}
              />
              {/* Feedback overlay */}
              {feedbackMessage && (
                <View style={styles.feedbackOverlay} pointerEvents="none">
                  <Text style={styles.feedbackText}>{feedbackMessage}</Text>
                </View>
              )}
            </View>
          )}
        </View>

        {/* Stroke Progress & Words Button */}
        <View style={styles.strokeProgressRow}>
          <TouchableOpacity onPress={() => setShowStrokeAnimation(true)}>
            <ThemedText
              style={[
                styles.strokeText,
                { color: tintColor, textDecorationLine: "underline" },
              ]}
            >
              {t("practice.strokeOrder")}: {currentStrokeIndex} / {totalStrokes}
            </ThemedText>
          </TouchableOpacity>
          {currentItem.words.length > 0 && (
            <TouchableOpacity
              onPress={() => bottomSheetRef.current?.snapToIndex(0)}
            >
              <ThemedText
                style={[styles.wordsButtonText, { color: tintColor }]}
              >
                {t("kanji.words")} ({currentItem.words.length})
              </ThemedText>
            </TouchableOpacity>
          )}
        </View>
        <View style={styles.strokeDots}>
          {currentItem.strokes.map((_, index) => (
            <View
              key={index}
              style={[
                styles.strokeDot,
                index < currentStrokeIndex && styles.strokeDotComplete,
                index === currentStrokeIndex && styles.strokeDotCurrent,
                completedStrokes[index] === false && styles.strokeDotError,
                {
                  backgroundColor:
                    index < currentStrokeIndex ? tintColor : undefined,
                },
              ]}
            />
          ))}
        </View>

        {/* Action Buttons */}
        {isCharacterComplete ? (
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
        ) : (
          <View style={styles.actions}>
            <Button
              title={t("practice.hint")}
              onPress={handleShowHint}
              variant="outline"
              size="medium"
              style={styles.actionButton}
            />
            <Button
              title={t("practice.showAnswer")}
              onPress={() => {
                // Add all remaining strokes as completed
                for (let i = currentStrokeIndex; i < totalStrokes; i++) {
                  canvasRef.current?.addCompletedStroke(
                    currentItem.strokes[i],
                    "#9E9E9E",
                  );
                }
                setCurrentStrokeIndex(totalStrokes);
              }}
              variant="secondary"
              size="medium"
              style={styles.actionButton}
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

      {/* Stroke Order Animation Modal */}
      <AnimatedStrokeDisplay
        character={currentItem.character}
        strokes={currentItem.strokes}
        visible={showStrokeAnimation}
        onClose={() => setShowStrokeAnimation(false)}
      />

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
    paddingVertical: 8,
    marginTop: 16,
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
  canvasContainer: {
    marginBottom: 16,
  },
  completedContainer: {
    alignItems: "center",
  },
  feedbackOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.3)",
    borderRadius: 8,
  },
  feedbackText: {
    fontSize: 32,
    fontWeight: "bold",
    color: "#FFFFFF",
    textShadowColor: "rgba(0,0,0,0.5)",
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 2,
  },
  strokeProgressRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    width: "100%",
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  strokeText: {
    fontSize: 14,
  },
  strokeDots: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    marginBottom: 16,
  },
  strokeDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: "#9CA3AF",
  },
  strokeDotComplete: {
    borderColor: "transparent",
  },
  strokeDotCurrent: {
    borderColor: "#3B82F6",
  },
  strokeDotError: {
    backgroundColor: "#EF4444",
    borderColor: "#EF4444",
  },
  actions: {
    flexDirection: "row",
    gap: 12,
  },
  actionButton: {
    minWidth: 120,
  },
  srsContainer: {
    width: "100%",
    alignItems: "center",
  },
  retryButton: {
    marginBottom: 12,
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
  wordsButtonText: {
    fontSize: 14,
    textDecorationLine: "underline",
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
