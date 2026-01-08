import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { StyleSheet, View, Text } from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { FuriganaText } from "@/components/furigana-text";
import { AdBanner } from "@/components/ad-banner";
import {
  PracticeSummary,
  type SessionResultItem,
} from "@/components/practice-summary";
import {
  useThemeColor,
  useEffectiveColorScheme,
} from "@/hooks/use-theme-color";
import { useResponsive } from "@/hooks/use-responsive";
import { Button, SrsRatingButtons } from "@/components/ui";
import { Colors } from "@/constants/theme";
import i18n from "@/i18n";
import { StrokeEvaluator, type StrokeEvaluatorRef } from "@/components/kanji";
import { fsrs } from "@/lib/fsrs";
import type { FsrsCard, FsrsCardStatus, FsrsRating } from "@/types";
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

// Practice type constant for vocab writing
const PRACTICE_TYPE_VOCAB_WRITING = 0;

interface VocabPracticeItem {
  vocab: VocabWord;
  characters: string[];
  characterStrokes: Map<string, string[]>;
}

export default function VocabWritingPracticeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const colorScheme = useEffectiveColorScheme();
  const { deckId, vocabIds, jlptLevel } = useLocalSearchParams<{
    deckId?: string;
    vocabIds?: string;
    jlptLevel?: string;
  }>();
  const { canvasSize, tabletTopPadding, tabletSpacing } = useResponsive();

  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const tintColor = useThemeColor({}, "tint");
  const borderColor = useThemeColor({}, "divider");
  const mutedColor = useThemeColor({}, "muted");

  const evaluatorRef = useRef<StrokeEvaluatorRef>(null);

  const [practiceData, setPracticeData] = useState<VocabPracticeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentVocabIndex, setCurrentVocabIndex] = useState(0);
  const [currentCharIndex, setCurrentCharIndex] = useState(0);
  const [isCharacterComplete, setIsCharacterComplete] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const [sessionStats, setSessionStats] = useState({
    correct: 0,
    incorrect: 0,
  });
  const [currentCard, setCurrentCard] = useState<FsrsCard | null>(null);
  const [vocabStartTime, setVocabStartTime] = useState<number>(Date.now());

  // Repeat queue with scheduled times
  interface QueuedItem {
    item: VocabPracticeItem;
    dueTime: number;
  }
  const [repeatQueue, setRepeatQueue] = useState<QueuedItem[]>([]);

  // Summary screen state
  const [showSummary, setShowSummary] = useState(false);
  const [sessionResults, setSessionResults] = useState<SessionResultItem[]>([]);
  const [sessionStartTime] = useState(Date.now());

  // Track stroke accuracy for summary
  const [currentTotalStrokes, setCurrentTotalStrokes] = useState(0);

  // Track if user has reviewed the vocab in this session (for first-time flow)
  const [hasReviewedInSession, setHasReviewedInSession] = useState(false);

  // Track if current vocab is first-time practice
  const isFirstTimePractice = currentCard?.status === "new" || !currentCard?.lastReview;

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
          const ids = decodeURIComponent(vocabIds).split(",").map(Number);
          for (const id of ids) {
            const vocab = await getVocabById(id);
            if (vocab) {
              vocabList.push(vocab);
            }
          }
        } else if (deckId) {
          const entries = await getVocabDeckEntries(parseInt(deckId, 10));
          for (const entry of entries) {
            const vocab = await getVocabById(entry.expressionId);
            if (vocab) {
              vocabList.push(vocab);
            }
          }
        } else if (jlptLevel) {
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
  const currentStrokes = useMemo(
    () =>
      currentCharacter
        ? currentItem?.characterStrokes.get(currentCharacter) || []
        : [],
    [currentCharacter, currentItem?.characterStrokes],
  );
  const hasStrokes = currentStrokes.length > 0;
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
        setHasReviewedInSession(false);
      }
    };
    loadCard();
  }, [currentVocabIndex, currentItem]);

  // Calculate SRS status counts
  const srsStatusCounts = useMemo(() => {
    const counts = { new: 0, learning: 0, mastered: 0 };
    if (!currentCard || currentCard.status === "new" || !currentCard.lastReview) {
      counts.new = practiceData.length - currentVocabIndex;
    } else if (currentCard.status === "learning" || currentCard.status === "relearning") {
      counts.learning = 1;
      counts.new = Math.max(0, practiceData.length - currentVocabIndex - 1);
    } else {
      counts.mastered = 1;
      counts.new = Math.max(0, practiceData.length - currentVocabIndex - 1);
    }
    return counts;
  }, [currentCard, practiceData.length, currentVocabIndex]);

  const handleCharacterComplete = (totalMistakes: number, totalStrokes: number) => {
    setMistakes((prev) => prev + totalMistakes);
    setCurrentTotalStrokes((prev) => prev + totalStrokes);
    setIsCharacterComplete(true);

    // Auto-advance to next character after a short delay (if not the last character)
    if (currentCharIndex < (currentItem?.characters.length || 0) - 1) {
      setTimeout(() => {
        setCurrentCharIndex((prev) => prev + 1);
        setIsCharacterComplete(false);
        evaluatorRef.current?.clear();
      }, 600);
    }
  };

  const handleEndSession = () => {
    router.back();
  };

  // Handle "Review" button for first-time practice
  const handleReview = () => {
    setCurrentCharIndex(0);
    setIsCharacterComplete(false);
    setMistakes(0);
    setCurrentTotalStrokes(0);
    setHasReviewedInSession(true);
    evaluatorRef.current?.clear();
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

    // Add to session results
    setSessionResults((prev) => [
      ...prev,
      {
        key: `vocab_${currentItem.vocab.id}`,
        displayText: currentItem.vocab.expression || currentItem.vocab.kanaExpression,
        furigana: currentItem.vocab.furigana,
        card: updatedCard,
        mistakes,
        totalStrokes: currentTotalStrokes,
        duration,
      },
    ]);

    // Keep practicing until card reaches "review" status (mastered/green)
    // Cards in "learning" or "relearning" need more practice with Anki-like timing
    if (updatedCard.status === "learning" || updatedCard.status === "relearning") {
      let delayMs: number;
      if (rating === "again") {
        delayMs = 60 * 1000; // 1 minute
      } else if (rating === "hard") {
        delayMs = 5 * 60 * 1000; // 5 minutes
      } else {
        delayMs = 10 * 60 * 1000; // 10 minutes
      }

      const dueTime = Date.now() + delayMs;
      setRepeatQueue((prev) => {
        const newQueue = [...prev, { item: currentItem, dueTime }];
        return newQueue.sort((a, b) => a.dueTime - b.dueTime);
      });
    }

    // Move to next vocab word
    moveToNextVocab(updatedCard.status);
  };

  // Process expired items from queue
  const processExpiredFromQueue = useCallback(() => {
    const now = Date.now();
    const expiredItems = repeatQueue.filter((q) => q.dueTime <= now);

    if (expiredItems.length === 0) {
      // No expired items, show summary
      setShowSummary(true);
      return;
    }

    // Add expired item to practice data and remove from queue
    const expiredItem = expiredItems[0];
    setRepeatQueue((prev) => prev.filter((q) => q !== expiredItem));
    setPracticeData((prev) => [...prev, expiredItem.item]);
    setCurrentVocabIndex((prev) => prev + 1);
    setCurrentCharIndex(0);
    setIsCharacterComplete(false);
    setMistakes(0);
    setCurrentTotalStrokes(0);
    evaluatorRef.current?.clear();
  }, [repeatQueue]);

  const moveToNextVocab = (cardStatus?: FsrsCardStatus) => {
    const moveToNext = () => {
      setCurrentCharIndex(0);
      setIsCharacterComplete(false);
      setMistakes(0);
      setCurrentTotalStrokes(0);
      evaluatorRef.current?.clear();
    };

    const needsRepeat = cardStatus === "learning" || cardStatus === "relearning";

    if (currentVocabIndex < practiceData.length - 1) {
      setCurrentVocabIndex((prev) => prev + 1);
      moveToNext();
    } else if (repeatQueue.length > 0 || needsRepeat) {
      // Check repeat queue for expired items
      processExpiredFromQueue();
    } else {
      setShowSummary(true);
    }
  };

  const handleRetry = () => {
    setCurrentCharIndex(0);
    setIsCharacterComplete(false);
    setMistakes(0);
    evaluatorRef.current?.clear();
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
        style={[
          styles.container,
          styles.centered,
          { backgroundColor, paddingTop: tabletTopPadding },
        ]}
      >
        <ThemedText>{t("common.loading")}</ThemedText>
      </SafeAreaView>
    );
  }

  if (!currentItem || practiceData.length === 0) {
    return (
      <SafeAreaView
        style={[
          styles.container,
          styles.centered,
          { backgroundColor, paddingTop: tabletTopPadding },
        ]}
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

  // Show summary screen when session is complete
  if (showSummary) {
    return (
      <PracticeSummary
        results={sessionResults}
        totalDuration={Date.now() - sessionStartTime}
        onClose={() => router.back()}
      />
    );
  }

  return (
    <SafeAreaView
      style={[
        styles.container,
        { backgroundColor, paddingTop: tabletTopPadding },
      ]}
    >
      {/* Header with SRS Status */}
      <View style={styles.header}>
        <Button
          title={t("common.close")}
          onPress={handleEndSession}
          variant="ghost"
          size="small"
        />
        <View style={styles.srsStatusContainer}>
          <View style={styles.srsStatusItem}>
            <View
              style={[
                styles.srsStatusDot,
                { backgroundColor: Colors[colorScheme].srsNew },
              ]}
            />
            <ThemedText style={[styles.srsStatusText, { color: mutedColor }]}>
              {srsStatusCounts.new}
            </ThemedText>
          </View>
          <View style={styles.srsStatusItem}>
            <View
              style={[
                styles.srsStatusDot,
                { backgroundColor: Colors[colorScheme].srsLearning },
              ]}
            />
            <ThemedText style={[styles.srsStatusText, { color: mutedColor }]}>
              {srsStatusCounts.learning}
            </ThemedText>
          </View>
          <View style={styles.srsStatusItem}>
            <View
              style={[
                styles.srsStatusDot,
                { backgroundColor: Colors[colorScheme].srsMastered },
              ]}
            />
            <ThemedText style={[styles.srsStatusText, { color: mutedColor }]}>
              {srsStatusCounts.mastered}
            </ThemedText>
          </View>
        </View>
        <ThemedText style={styles.progressText}>
          {currentVocabIndex + 1} / {practiceData.length}
        </ThemedText>
      </View>

      {/* Main Content */}
      <View style={styles.content}>
        {/* Vocab Info */}
        <View style={[styles.vocabInfo, { marginBottom: 8 + tabletSpacing }]}>
          <FuriganaText
            furigana={currentItem.vocab.furigana}
            textSize={24}
            annotationSize={11}
            hideCharacter={!isVocabComplete ? currentCharacter : undefined}
          />
          <ThemedText style={styles.meaning}>{getMeaning()}</ThemedText>
        </View>

        {/* Character Progress Indicator */}
        <View
          style={[
            styles.charProgressContainer,
            { marginBottom: 8 + tabletSpacing },
          ]}
        >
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
            // No strokes for this character - show it and auto-advance
            <View
              style={[
                styles.noStrokesContainer,
                { width: canvasSize, height: canvasSize },
              ]}
            >
              <Text style={[styles.noStrokesChar, { color: textColor }]}>
                {currentCharacter}
              </Text>
              <ThemedText style={styles.noStrokesText}>
                No stroke data
              </ThemedText>
              <Button
                title={t("common.next")}
                onPress={() => {
                  if (currentCharIndex < currentItem.characters.length - 1) {
                    setCurrentCharIndex((prev) => prev + 1);
                    evaluatorRef.current?.clear();
                  } else {
                    setIsCharacterComplete(true);
                  }
                }}
                variant="primary"
                size="small"
                style={{ marginTop: 12 }}
              />
            </View>
          ) : (
            <StrokeEvaluator
              ref={evaluatorRef}
              key={`${currentCharacter}-${currentCharIndex}`}
              strokes={currentStrokes}
              character={currentCharacter}
              size={canvasSize}
              onComplete={handleCharacterComplete}
              showHintButton={!isCharacterComplete}
              showAnswerButton={!isCharacterComplete}
              hintMode={isFirstTimePractice && !hasReviewedInSession ? "always" : "onMistakes"}
            />
          )}
        </View>

        {/* Completion Buttons (only shown after last character is complete) */}
        {hasStrokes && isVocabComplete && (
          <View style={styles.srsContainer}>
            {isFirstTimePractice && !hasReviewedInSession ? (
              // First-time practice (first pass): show only Review button
              <>
                <View style={styles.firstTimeLabel}>
                  <ThemedText style={[styles.firstTimeLabelText, { color: mutedColor }]}>
                    {t("summary.firstTime")}
                  </ThemedText>
                </View>
                <Button
                  title={t("summary.review")}
                  onPress={handleReview}
                  variant="primary"
                  size="medium"
                  style={styles.reviewButton}
                />
              </>
            ) : (
              // After review or already practiced: show SRS rating buttons
              <>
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
              </>
            )}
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
  srsStatusContainer: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 16,
    marginHorizontal: 12,
  },
  srsStatusItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  srsStatusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  srsStatusText: {
    fontSize: 14,
    fontWeight: "500",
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
    marginBottom: 8,
  },
  meaning: {
    fontSize: 14,
    opacity: 0.7,
    marginTop: 4,
    textAlign: "center",
  },
  charProgressContainer: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
    marginBottom: 8,
  },
  charIndicator: {
    width: 32,
    height: 32,
    borderRadius: 6,
    borderWidth: 2,
    justifyContent: "center",
    alignItems: "center",
  },
  charIndicatorCurrent: {
    borderWidth: 2,
  },
  charIndicatorCompleted: {
    borderWidth: 2,
  },
  charIndicatorNoStrokes: {
    opacity: 0.5,
  },
  charIndicatorText: {
    fontSize: 18,
  },
  canvasContainer: {
    alignItems: "center",
  },
  noStrokesContainer: {
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#E5E7EB",
    borderRadius: 8,
  },
  noStrokesChar: {
    fontSize: 64,
    fontWeight: "300",
  },
  noStrokesText: {
    fontSize: 12,
    opacity: 0.6,
    marginTop: 8,
  },
  srsContainer: {
    width: "100%",
    alignItems: "center",
    marginTop: 8,
  },
  retryButton: {
    marginBottom: 8,
  },
  firstTimeLabel: {
    marginBottom: 8,
  },
  firstTimeLabelText: {
    fontSize: 12,
    textTransform: "uppercase",
  },
  reviewButton: {
    minWidth: 150,
  },
  statsBar: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 32,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E5E7EB",
  },
  statItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  statIcon: {
    fontSize: 16,
  },
  statValue: {
    fontSize: 16,
    fontWeight: "600",
  },
  adBanner: {
    paddingVertical: 4,
  },
});
