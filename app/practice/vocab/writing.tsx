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
  getCharacterStrokes,
  getFsrsCard,
  upsertFsrsCard,
  addReviewHistory,
  getVocabById,
  getVocabByJlptLevel,
  getVocabDeckEntries,
  type VocabWord,
} from "@/db";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const CANVAS_SIZE = Math.min(SCREEN_WIDTH - 64, 300);

// Practice type constant for vocab writing
const PRACTICE_TYPE_VOCAB_WRITING = 0; // Use same as character writing

// Thresholds for stroke evaluation
const CORRECT_THRESHOLD = 80;
const ALMOST_CORRECT_THRESHOLD = 120;
const SHOW_HINT_AFTER_MISTAKES = 2;

interface VocabPracticeItem {
  vocab: VocabWord;
  characters: string[];
  characterStrokes: Map<string, string[]>;
}

export default function VocabWritingPracticeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { deckId, vocabIds, jlptLevel } = useLocalSearchParams<{
    deckId?: string;
    vocabIds?: string;
    jlptLevel?: string;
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

  const [practiceData, setPracticeData] = useState<VocabPracticeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentVocabIndex, setCurrentVocabIndex] = useState(0);
  const [currentCharIndex, setCurrentCharIndex] = useState(0);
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
  const [vocabStartTime, setVocabStartTime] = useState<number>(Date.now());
  const [repeatQueue, setRepeatQueue] = useState<VocabPracticeItem[]>([]);

  // Get characters from vocab expression (kanji or kana)
  const getCharactersFromVocab = (vocab: VocabWord): string[] => {
    const text = vocab.expression || vocab.kanaExpression;
    return [...text];
  };

  useEffect(() => {
    const loadPracticeData = async () => {
      setLoading(true);
      try {
        let vocabList: VocabWord[] = [];

        if (vocabIds) {
          // Load specific vocab items
          const ids = decodeURIComponent(vocabIds).split(",").map(Number);
          for (const id of ids) {
            const vocab = await getVocabById(id);
            if (vocab) {
              vocabList.push(vocab);
            }
          }
        } else if (deckId) {
          // Load vocab from deck
          const entries = await getVocabDeckEntries(parseInt(deckId, 10));
          for (const entry of entries) {
            const vocab = await getVocabById(entry.expressionId);
            if (vocab) {
              vocabList.push(vocab);
            }
          }
        } else if (jlptLevel) {
          // Load vocab by JLPT level
          vocabList = await getVocabByJlptLevel(parseInt(jlptLevel, 10), 20);
        }

        // Shuffle and prepare items
        vocabList = vocabList.sort(() => Math.random() - 0.5);

        const items: VocabPracticeItem[] = [];
        for (const vocab of vocabList) {
          const characters = getCharactersFromVocab(vocab);
          const characterStrokes = new Map<string, string[]>();

          // Load strokes for each character
          for (const char of characters) {
            const strokes = await getCharacterStrokes(char);
            if (strokes.length > 0) {
              characterStrokes.set(char, strokes);
            }
          }

          // Only include if we have strokes for at least one character
          if (characterStrokes.size > 0) {
            items.push({
              vocab,
              characters,
              characterStrokes,
            });
          }
        }

        setPracticeData(items);
      } catch (error) {
        console.error("Failed to load vocab practice data:", error);
      } finally {
        setLoading(false);
      }
    };

    loadPracticeData();
  }, [deckId, vocabIds, jlptLevel]);

  const currentItem = practiceData[currentVocabIndex];
  const currentCharacter = currentItem?.characters[currentCharIndex];
  const currentStrokes = currentCharacter
    ? currentItem?.characterStrokes.get(currentCharacter) || []
    : [];
  const totalStrokes = currentStrokes.length;
  const isCharacterComplete = currentStrokeIndex >= totalStrokes;
  const isVocabComplete =
    currentCharIndex >= (currentItem?.characters.length || 0) - 1 &&
    isCharacterComplete;

  // Load FSRS card when current vocab changes
  useEffect(() => {
    const loadCard = async () => {
      if (currentItem) {
        const card = await getFsrsCard(
          `vocab_${currentItem.vocab.id}`,
          PRACTICE_TYPE_VOCAB_WRITING,
        );
        setCurrentCard(card);
        setVocabStartTime(Date.now());
      }
    };
    loadCard();
  }, [currentVocabIndex, currentItem]);

  // Calculate overall progress
  const calculateProgress = () => {
    if (practiceData.length === 0) return 0;

    let totalChars = 0;
    let completedChars = 0;

    for (let i = 0; i < practiceData.length; i++) {
      const item = practiceData[i];
      const numChars = item.characters.length;
      totalChars += numChars;

      if (i < currentVocabIndex) {
        completedChars += numChars;
      } else if (i === currentVocabIndex) {
        completedChars += currentCharIndex + (isCharacterComplete ? 1 : 0);
      }
    }

    return totalChars > 0 ? completedChars / totalChars : 0;
  };

  const progress = calculateProgress();

  const showFeedback = (message: string) => {
    setFeedbackMessage(message);
    setTimeout(() => setFeedbackMessage(null), 1500);
  };

  const handleStrokeComplete = useCallback(
    (points: Point[], _userPathString: string) => {
      if (!currentItem || isCharacterComplete || currentStrokes.length === 0)
        return;

      const referenceStroke = currentStrokes[currentStrokeIndex];
      const result = evaluateStroke(points, referenceStroke, 109);
      const directionCorrect = checkStrokeDirection(
        points,
        referenceStroke,
        30,
      );

      if (result.error < CORRECT_THRESHOLD) {
        // Correct stroke
        if (hapticsEnabled) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }
        canvasRef.current?.addCompletedStroke(referenceStroke, "#4CAF50");
        setCompletedStrokes((prev) => [...prev, true]);
        setConsecutiveMistakes(0);

        const isLastStroke = currentStrokeIndex === totalStrokes - 1;
        if (isLastStroke) {
          setTimeout(() => {
            setCurrentStrokeIndex((prev) => prev + 1);
          }, 300);
        } else {
          setCurrentStrokeIndex((prev) => prev + 1);
        }
      } else if (result.error < ALMOST_CORRECT_THRESHOLD) {
        // Almost correct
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

        if (!directionCorrect) {
          canvasRef.current?.showErrorHint("direction", referenceStroke);
          showFeedback(t("practice.wrongDirection"));
        } else if (result.positionError > 50) {
          canvasRef.current?.showErrorHint("position", referenceStroke);
          showFeedback(t("practice.wrongPosition"));
        } else {
          canvasRef.current?.showErrorHint("shape", referenceStroke);
          showFeedback(t("practice.tryAgain"));
        }

        canvasRef.current?.clearCurrentStroke();

        if (newConsecutiveMistakes >= SHOW_HINT_AFTER_MISTAKES) {
          setShowHint(true);
        }
      }
    },
    [
      currentItem,
      isCharacterComplete,
      currentStrokes,
      currentStrokeIndex,
      hapticsEnabled,
      totalStrokes,
      consecutiveMistakes,
      t,
    ],
  );

  // Move to next character in the word
  const handleNextCharacter = () => {
    if (currentCharIndex < currentItem.characters.length - 1) {
      setCurrentCharIndex((prev) => prev + 1);
      setCurrentStrokeIndex(0);
      setCompletedStrokes([]);
      setConsecutiveMistakes(0);
      setShowHint(false);
      canvasRef.current?.clear();
    }
  };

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
      key: `vocab_${currentItem.vocab.id}`,
      practiceType: PRACTICE_TYPE_VOCAB_WRITING,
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
    const duration = Date.now() - vocabStartTime;
    await addReviewHistory({
      key: `vocab_${currentItem.vocab.id}`,
      practiceType: PRACTICE_TYPE_VOCAB_WRITING,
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

    // Move to next vocab word
    const moveToNext = () => {
      setCurrentCharIndex(0);
      setCurrentStrokeIndex(0);
      setMistakes(0);
      setConsecutiveMistakes(0);
      setCompletedStrokes([]);
      setShowHint(false);
      canvasRef.current?.clear();
    };

    if (currentVocabIndex < practiceData.length - 1) {
      setCurrentVocabIndex((prev) => prev + 1);
      moveToNext();
    } else if (repeatQueue.length > 0 || rating === "again") {
      const newRepeatQueue =
        rating === "again" ? [...repeatQueue, currentItem] : repeatQueue;

      if (newRepeatQueue.length > 0) {
        const nextItem = newRepeatQueue[0];
        const remainingQueue = newRepeatQueue.slice(1);

        setPracticeData((prev) => [...prev, nextItem]);
        setRepeatQueue(remainingQueue);
        setCurrentVocabIndex((prev) => prev + 1);
        moveToNext();
      } else {
        router.back();
      }
    } else {
      router.back();
    }
  };

  const handleRetry = () => {
    setCurrentCharIndex(0);
    setCurrentStrokeIndex(0);
    setMistakes(0);
    setConsecutiveMistakes(0);
    setCompletedStrokes([]);
    setShowHint(false);
    canvasRef.current?.clear();
  };

  // Get meaning based on language
  const getMeaning = () => {
    if (!currentItem) return "";
    const meanings =
      i18n.language === "vi" && currentItem.vocab.meaningsVi.length > 0
        ? currentItem.vocab.meaningsVi
        : currentItem.vocab.meanings;
    return meanings.slice(0, 3).join(", ");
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
        <ThemedText>{t("search.noResults")}</ThemedText>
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

  // Check if current character has strokes
  const hasStrokes = currentStrokes.length > 0;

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
          {currentVocabIndex + 1} / {practiceData.length}
        </ThemedText>
      </View>

      {/* Main Content */}
      <View style={styles.content}>
        {/* Vocab Info */}
        <View style={styles.vocabInfo}>
          <FuriganaText
            furigana={currentItem.vocab.furigana}
            textSize={32}
            annotationSize={14}
            hideCharacter={!isVocabComplete ? currentCharacter : undefined}
          />
          <ThemedText style={styles.meaning}>{getMeaning()}</ThemedText>
        </View>

        {/* Character Progress Indicator */}
        <View style={styles.charProgressContainer}>
          {currentItem.characters.map((char, index) => {
            const isCurrentChar = index === currentCharIndex;
            const isCompleted = index < currentCharIndex;
            const charHasStrokes = currentItem.characterStrokes.has(char);

            return (
              <View
                key={index}
                style={[
                  styles.charIndicator,
                  isCurrentChar && styles.charIndicatorCurrent,
                  isCompleted && styles.charIndicatorCompleted,
                  !charHasStrokes && styles.charIndicatorNoStrokes,
                  {
                    borderColor: isCurrentChar
                      ? tintColor
                      : isCompleted
                        ? "#4CAF50"
                        : borderColor,
                    backgroundColor: isCompleted ? "#4CAF5020" : "transparent",
                  },
                ]}
              >
                <Text
                  style={[
                    styles.charIndicatorText,
                    {
                      color: isCurrentChar
                        ? tintColor
                        : isCompleted
                          ? "#4CAF50"
                          : textColor,
                    },
                  ]}
                >
                  {char}
                </Text>
              </View>
            );
          })}
        </View>

        {/* Writing Canvas */}
        <View style={styles.canvasContainer}>
          {!hasStrokes ? (
            // No strokes for this character - show it and allow skipping
            <View style={styles.noStrokesContainer}>
              <Text style={[styles.noStrokesChar, { color: textColor }]}>
                {currentCharacter}
              </Text>
              <ThemedText style={styles.noStrokesText}>
                No stroke data available
              </ThemedText>
              {currentCharIndex < currentItem.characters.length - 1 ? (
                <Button
                  title={t("common.next")}
                  onPress={handleNextCharacter}
                  variant="primary"
                  size="medium"
                  style={{ marginTop: 16 }}
                />
              ) : (
                <View style={styles.srsContainer}>
                  <SrsRatingButtons
                    character={`vocab_${currentItem.vocab.id}`}
                    practiceType={PRACTICE_TYPE_VOCAB_WRITING}
                    onRatingSelect={handleRatingSelect}
                    card={currentCard}
                  />
                </View>
              )}
            </View>
          ) : isCharacterComplete ? (
            <View style={styles.completedContainer}>
              <KanjiDisplay
                character={currentCharacter}
                strokes={currentStrokes}
                size={CANVAS_SIZE}
                showGrid={true}
              />
              {currentCharIndex < currentItem.characters.length - 1 ? (
                <Button
                  title={t("common.next")}
                  onPress={handleNextCharacter}
                  variant="primary"
                  size="medium"
                  style={{ marginTop: 16 }}
                />
              ) : null}
            </View>
          ) : (
            <View>
              <StrokeCanvas
                ref={canvasRef}
                size={CANVAS_SIZE}
                referenceStrokes={currentStrokes}
                currentStrokeIndex={currentStrokeIndex}
                showGuide={showHint}
                showGrid={true}
                onStrokeComplete={handleStrokeComplete}
              />
              {feedbackMessage && (
                <View style={styles.feedbackOverlay} pointerEvents="none">
                  <Text style={styles.feedbackText}>{feedbackMessage}</Text>
                </View>
              )}
            </View>
          )}
        </View>

        {/* Stroke Progress */}
        {hasStrokes && !isCharacterComplete && (
          <>
            <View style={styles.strokeProgressRow}>
              <TouchableOpacity onPress={() => setShowStrokeAnimation(true)}>
                <ThemedText
                  style={[
                    styles.strokeText,
                    { color: tintColor, textDecorationLine: "underline" },
                  ]}
                >
                  {t("practice.strokeOrder")}: {currentStrokeIndex} /{" "}
                  {totalStrokes}
                </ThemedText>
              </TouchableOpacity>
            </View>
            <View style={styles.strokeDots}>
              {currentStrokes.map((_, index) => (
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
          </>
        )}

        {/* Action Buttons */}
        {isVocabComplete ? (
          <View style={styles.srsContainer}>
            <Button
              title={t("common.retry")}
              onPress={handleRetry}
              variant="ghost"
              size="small"
              style={styles.retryButton}
            />
            <SrsRatingButtons
              character={`vocab_${currentItem.vocab.id}`}
              practiceType={PRACTICE_TYPE_VOCAB_WRITING}
              onRatingSelect={handleRatingSelect}
              card={currentCard}
            />
          </View>
        ) : hasStrokes && !isCharacterComplete ? (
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
                    currentStrokes[i],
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
        ) : null}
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
      {hasStrokes && (
        <AnimatedStrokeDisplay
          character={currentCharacter}
          strokes={currentStrokes}
          visible={showStrokeAnimation}
          onClose={() => setShowStrokeAnimation(false)}
        />
      )}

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
  vocabInfo: {
    alignItems: "center",
    marginBottom: 12,
  },
  meaning: {
    fontSize: 16,
    opacity: 0.7,
    marginTop: 8,
    textAlign: "center",
  },
  charProgressContainer: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    marginBottom: 16,
  },
  charIndicator: {
    width: 40,
    height: 40,
    borderRadius: 8,
    borderWidth: 2,
    justifyContent: "center",
    alignItems: "center",
  },
  charIndicatorCurrent: {
    borderWidth: 3,
  },
  charIndicatorCompleted: {
    borderWidth: 2,
  },
  charIndicatorNoStrokes: {
    opacity: 0.5,
  },
  charIndicatorText: {
    fontSize: 24,
  },
  canvasContainer: {
    marginBottom: 16,
  },
  completedContainer: {
    alignItems: "center",
  },
  noStrokesContainer: {
    width: CANVAS_SIZE,
    height: CANVAS_SIZE,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#E5E7EB",
    borderRadius: 8,
  },
  noStrokesChar: {
    fontSize: 80,
    fontWeight: "300",
  },
  noStrokesText: {
    fontSize: 14,
    opacity: 0.6,
    marginTop: 16,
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
    justifyContent: "center",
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
    flexWrap: "wrap",
    maxWidth: CANVAS_SIZE,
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
  adBanner: {
    paddingVertical: 8,
  },
});
