import { useState, useEffect, useRef } from "react";
import { StyleSheet, View, ScrollView } from "react-native";
import { Text } from "@/components/app-text";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { FuriganaText } from "@/components/furigana-text";
import { useAppStore } from "@/store";
import { AdBanner } from "@/components/ad-banner";
import { PracticeContent } from "@/components/practice-content";
import {
  PracticeSummary,
  sessionAccuracy,
  type SessionResultItem,
} from "@/components/practice-summary";
import {
  useThemeColor,
  useEffectiveColorScheme,
} from "@/hooks/use-theme-color";
import { useResponsive } from "@/hooks/use-responsive";
import { Button, SrsRatingButtons } from "@/components/ui";
import { Colors, HairlineColor } from "@/constants/theme";
import { StrokeEvaluator, type StrokeEvaluatorRef } from "@/components/kanji";
import { fsrs } from "@/lib/fsrs";
import { now } from "@/lib/time";
import {
  LeaveLessonSheet,
  useLeaveLesson,
} from "@/components/leave-lesson-sheet";
import { sessionItems, sessionProgress } from "@/lib/session-progress";
import { maybeRequestReview } from "@/lib/store-review";
import { trackPracticeComplete } from "@/lib/analytics";
import type { FsrsCard, FsrsCardStatus, FsrsRating } from "@/types";
import {
  getCharacterStrokes,
  getFsrsCard,
  upsertFsrsCard,
  addReviewHistory,
  getVocabByIds,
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
  const { canvasSize, tabletTopPadding, tabletSpacing, isLandscapePhone } =
    useResponsive();

  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const tintColor = useThemeColor({}, "tint");
  const correctColor = useThemeColor({}, "tabIconSelected");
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
  const [vocabStartTime, setVocabStartTime] = useState<number>(() =>
    Date.now(),
  );

  // Repeat queue with scheduled times
  interface QueuedItem {
    item: VocabPracticeItem;
    dueTime: number;
  }
  const [repeatQueue, setRepeatQueue] = useState<QueuedItem[]>([]);

  // Summary screen state
  const [showSummary, setShowSummary] = useState(false);
  const [sessionResults, setSessionResults] = useState<SessionResultItem[]>([]);
  const [sessionStartTime] = useState(() => Date.now());
  const [sessionEndTime, setSessionEndTime] = useState(0);

  // Snapshot the end time when the session completes so the summary's duration
  // is fixed at completion rather than recomputed on every render.
  const finishSession = () => {
    setSessionEndTime(now());
    setShowSummary(true);
    void maybeRequestReview();
    void trackPracticeComplete("vocab_writing", sessionResults.length);
  };

  // Track stroke accuracy for summary
  const [currentTotalStrokes, setCurrentTotalStrokes] = useState(0);

  // Track if user has reviewed the vocab in this session (for first-time flow)
  const [hasReviewedInSession, setHasReviewedInSession] = useState(false);

  // Track the session status of each unique item (for accurate SRS counts)
  const [sessionItemStatuses, setSessionItemStatuses] = useState<
    Map<string, FsrsCardStatus>
  >(new Map());

  // Track if current vocab is first-time practice
  const isFirstTimePractice =
    currentCard?.status === "new" || !currentCard?.lastReview;

  // Get characters from vocab expression (kanji or kana)
  const getCharactersFromVocab = (vocab: VocabWord): string[] => {
    const text = vocab.expression || vocab.kanaExpression;
    return [...text];
  };

  useEffect(() => {
    const loadPracticeData = async () => {
      setLoading(true);
      const work = async () => {
        let vocabList: VocabWord[] = [];

        if (vocabIds) {
          const ids = decodeURIComponent(vocabIds).split(",").map(Number);
          vocabList.push(...(await getVocabByIds(ids)));
        } else if (deckId) {
          const entries = await getVocabDeckEntries(parseInt(deckId, 10));
          vocabList.push(
            ...(await getVocabByIds(entries.map((e) => e.expressionId))),
          );
        } else if (jlptLevel) {
          vocabList = await getVocabByJlptLevel(parseInt(jlptLevel, 10), 20);
        }

        // Shuffle and prepare items
        vocabList = vocabList.sort(() => Math.random() - 0.5);

        // Load strokes for every distinct character in parallel
        const allChars = [
          ...new Set(vocabList.flatMap(getCharactersFromVocab)),
        ];
        const strokesByChar = new Map(
          await Promise.all(
            allChars.map(
              async (char) => [char, await getCharacterStrokes(char)] as const,
            ),
          ),
        );

        const items: VocabPracticeItem[] = [];
        for (const vocab of vocabList) {
          const characters = getCharactersFromVocab(vocab);
          const characterStrokes = new Map<string, string[]>();
          for (const char of characters) {
            const strokes = strokesByChar.get(char) ?? [];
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
      };
      await work().catch((error) => {
        console.error("Failed to load vocab practice data:", error);
      });
      setLoading(false);
    };

    loadPracticeData();
  }, [deckId, vocabIds, jlptLevel]);

  const currentItem = practiceData[currentVocabIndex];
  const sessionCount = sessionProgress(
    practiceData,
    currentVocabIndex,
    (item) => item.vocab.id,
    repeatQueue.map((queued) => queued.item),
  );
  const leaveLesson = useLeaveLesson(sessionResults.length > 0 && !showSummary);
  const currentCharacter = currentItem?.characters[currentCharIndex];
  const currentStrokes = currentCharacter
    ? currentItem?.characterStrokes.get(currentCharacter) || []
    : [];
  const hasStrokes = currentStrokes.length > 0;
  const isVocabComplete =
    currentCharIndex >= (currentItem?.characters.length || 0) - 1 &&
    isCharacterComplete;
  const kanaOnlyPrompts = useAppStore((state) => state.kanaOnlyPrompts);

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

  // Initialize session item statuses once practice data has loaded. Computed
  // during render (the "derive state from props" pattern) so it runs a single
  // time without the extra commit a setState-in-effect would trigger.
  const [initialItemCount, setInitialItemCount] = useState(0);
  if (practiceData.length > 0 && initialItemCount === 0) {
    const statusMap = new Map<string, FsrsCardStatus>();
    for (const item of practiceData) {
      const key = `vocab_${item.vocab.id}`;
      if (!statusMap.has(key)) {
        statusMap.set(key, "new");
      }
    }
    setSessionItemStatuses(statusMap);
    setInitialItemCount(statusMap.size);
  }

  // Calculate SRS status counts from tracked statuses
  const srsStatusCounts = (() => {
    const counts = { new: 0, learning: 0, mastered: 0 };
    for (const status of sessionItemStatuses.values()) {
      if (status === "new") {
        counts.new += 1;
      } else if (status === "learning" || status === "relearning") {
        counts.learning += 1;
      } else {
        counts.mastered += 1;
      }
    }
    return counts;
  })();

  const handleCharacterComplete = (
    totalMistakes: number,
    totalStrokes: number,
  ) => {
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

  const handleEndSession = leaveLesson.requestLeave;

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
    if (!currentItem || !card) return;

    const work = async () => {
      // Calculate new card parameters based on rating
      const updatedCard: FsrsCard = {
        ...fsrs.schedule(card, rating, now()),
        key: `vocab_${currentItem.vocab.id}`,
        practiceType: PRACTICE_TYPE_VOCAB_WRITING,
      };

      const duration = now() - vocabStartTime;

      // Save card and review history together (one round trip, not two)
      await Promise.all([
        upsertFsrsCard(updatedCard),
        addReviewHistory({
          key: `vocab_${currentItem.vocab.id}`,
          practiceType: PRACTICE_TYPE_VOCAB_WRITING,
          timestamp: now(),
          duration,
          grade: rating,
          mistakes,
          deckId: deckId ? parseInt(deckId, 10) : null,
        }),
      ]);

      // Update session item status for accurate SRS counts
      setSessionItemStatuses((prev) => {
        const newMap = new Map(prev);
        newMap.set(`vocab_${currentItem.vocab.id}`, updatedCard.status);
        return newMap;
      });

      // Update session stats
      const wasCorrect = mistakes === 0;
      setSessionStats((prev) => ({
        correct: prev.correct + (wasCorrect ? 1 : 0),
        incorrect: prev.incorrect + (wasCorrect ? 0 : 1),
      }));

      // Add or update session results (update if item already exists to show latest status)
      const resultKey = `vocab_${currentItem.vocab.id}`;
      setSessionResults((prev) => {
        const existingIndex = prev.findIndex((r) => r.key === resultKey);
        const newResult = {
          key: resultKey,
          displayText:
            currentItem.vocab.expression || currentItem.vocab.kanaExpression,
          furigana: currentItem.vocab.furigana,
          card: updatedCard,
          mistakes,
          totalStrokes: currentTotalStrokes,
          duration,
        };
        if (existingIndex >= 0) {
          // Update existing entry with latest status
          const updated = [...prev];
          updated[existingIndex] = newResult;
          return updated;
        }
        return [...prev, newResult];
      });

      // Track if we're adding to the queue (needed to avoid race condition)
      const addingToQueue =
        updatedCard.status === "learning" ||
        updatedCard.status === "relearning";

      // Keep practicing until card reaches "review" status (mastered/green)
      // Cards in "learning" or "relearning" need more practice with FSRS-calculated timing
      if (addingToQueue) {
        // Use FSRS-calculated interval (in days) converted to milliseconds
        const delayMs = Math.max(
          updatedCard.interval * 24 * 60 * 60 * 1000,
          60 * 1000,
        ); // minimum 1 minute

        const dueTime = now() + delayMs;
        setRepeatQueue((prev) => {
          const newQueue = [...prev, { item: currentItem, dueTime }];
          return newQueue.sort((a, b) => a.dueTime - b.dueTime);
        });
      }

      // Update currentCard to reflect the new state (important when staying on same item)
      setCurrentCard(updatedCard);

      // Move to next vocab word (pass addingToQueue to handle race condition)
      moveToNextVocab(updatedCard.status, addingToQueue);
    };
    await work().catch((error) => {
      console.error("Failed to save rating:", error);
      // Reset UI state so user can try again
      setIsCharacterComplete(false);
      evaluatorRef.current?.clear();
    });
  };

  // Process items from repeat queue (show immediately, don't wait for due time)
  const processFromQueue = () => {
    if (repeatQueue.length === 0) {
      // Check if all items are mastered before showing summary
      let allMastered = sessionItemStatuses.size > 0;
      for (const status of sessionItemStatuses.values()) {
        if (
          status === "new" ||
          status === "learning" ||
          status === "relearning"
        ) {
          allMastered = false;
          break;
        }
      }

      if (allMastered) {
        finishSession();
      }
      return;
    }

    // Show next item from queue immediately
    const nextItem = repeatQueue[0];
    setRepeatQueue((prev) => prev.slice(1));
    setPracticeData((prev) => [...prev, nextItem.item]);
    setCurrentVocabIndex((prev) => prev + 1);
    setCurrentCharIndex(0);
    setIsCharacterComplete(false);
    setMistakes(0);
    setCurrentTotalStrokes(0);
    evaluatorRef.current?.clear();
  };

  const moveToNextVocab = (
    cardStatus?: FsrsCardStatus,
    addingToQueue = false,
  ) => {
    const moveToNext = () => {
      setCurrentCharIndex(0);
      setIsCharacterComplete(false);
      setMistakes(0);
      setCurrentTotalStrokes(0);
      evaluatorRef.current?.clear();
    };

    const needsRepeat =
      cardStatus === "learning" || cardStatus === "relearning";
    const currentItemMastered = cardStatus === "review";
    // Use addingToQueue parameter to avoid race condition with repeatQueue state
    const hasQueuedItems = repeatQueue.length > 0 || addingToQueue;

    if (currentVocabIndex < practiceData.length - 1) {
      setCurrentVocabIndex((prev) => prev + 1);
      moveToNext();
    } else if (repeatQueue.length > 0) {
      // Process next item from queue immediately (only if queue already has items)
      processFromQueue();
    } else if (needsRepeat) {
      // Item needs repeat but queue state hasn't updated yet (async)
      // Just reset UI to practice same item again
      moveToNext();
    } else {
      // At the end with empty queue - check if all items are mastered
      // Check other items from state (current item status from parameter since state hasn't updated yet)
      let allOthersMastered = true;
      const currentKey = currentItem ? `vocab_${currentItem.vocab.id}` : "";
      for (const [key, status] of sessionItemStatuses.entries()) {
        if (key === currentKey) continue; // Skip current, we use cardStatus param
        if (
          status === "new" ||
          status === "learning" ||
          status === "relearning"
        ) {
          allOthersMastered = false;
          break;
        }
      }

      // Only show summary if truly all items are mastered and no queued items
      if (currentItemMastered && allOthersMastered && !hasQueuedItems) {
        finishSession();
      } else if (!hasQueuedItems) {
        // No queued items but not all mastered - this shouldn't happen normally
        // but handle it gracefully by showing summary anyway
        finishSession();
      } else {
        // Items in queue (or being added), process them
        processFromQueue();
      }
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
      currentItem.vocab.meaningsLocal.length > 0
        ? currentItem.vocab.meaningsLocal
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
        totalDuration={sessionEndTime - sessionStartTime}
        onClose={() => router.back()}
      />
    );
  }

  const vocabInfo = (
    <>
      {/* Vocab Info */}
      <View style={[styles.vocabInfo, { marginBottom: 8 + tabletSpacing }]}>
        <FuriganaText
          furigana={currentItem.vocab.furigana}
          textSize={24}
          annotationSize={11}
          hideCharacters={
            // The current character and the ones still to write
            isVocabComplete
              ? undefined
              : currentItem.characters.slice(currentCharIndex).join("")
          }
        />
        <ThemedText style={styles.meaning}>
          {kanaOnlyPrompts && !isVocabComplete ? "?" : getMeaning()}
        </ThemedText>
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
              key={`${char}-${index}`}
              style={[
                styles.charIndicator,
                isCurrentChar && styles.charIndicatorCurrent,
                isCompleted && styles.charIndicatorCompleted,
                !charHasStrokes && styles.charIndicatorNoStrokes,
                {
                  borderColor: isCurrentChar
                    ? tintColor
                    : isCompleted
                      ? correctColor
                      : borderColor,
                  backgroundColor: isCompleted
                    ? `${correctColor}20`
                    : "transparent",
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
                        ? correctColor
                        : textColor,
                  },
                ]}
              >
                {isCompleted || (isCurrentChar && isCharacterComplete)
                  ? char
                  : "?"}
              </Text>
            </View>
          );
        })}
      </View>
    </>
  );

  const completionControls = (
    <>
      {/* Completion Buttons (only shown after last character is complete) */}
      {isVocabComplete && (
        <View style={styles.srsContainer}>
          {isFirstTimePractice && !hasReviewedInSession ? (
            // First-time practice (first pass): show only Review button
            <>
              <View style={styles.firstTimeLabel}>
                <ThemedText
                  style={[styles.firstTimeLabelText, { color: mutedColor }]}
                >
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
    </>
  );

  const writingCanvas = (
    <>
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
            <ThemedText style={styles.noStrokesText}>No stroke data</ThemedText>
            {!isCharacterComplete && (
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
            )}
          </View>
        ) : (
          <StrokeEvaluator
            ref={evaluatorRef}
            key={`${currentCharacter}-${currentCharIndex}`}
            strokes={currentStrokes}
            character={currentCharacter}
            size={canvasSize}
            onComplete={handleCharacterComplete}
            horizontal={isLandscapePhone}
            // Rating buttons on the right, under the thumb of most users
            sideContent={completionControls}
            showHintButton={!isCharacterComplete}
            showAnswerButton={!isCharacterComplete}
            hintMode={
              isFirstTimePractice && !hasReviewedInSession
                ? "always"
                : "onMistakes"
            }
          />
        )}
      </View>
    </>
  );

  const statsBar = (
    <>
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
    </>
  );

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

      {/* Main Content: controls beside the canvas on landscape phones */}
      {isLandscapePhone ? (
        <View style={styles.landscapeContent}>
          <ScrollView
            style={styles.landscapeSide}
            contentContainerStyle={styles.landscapeSideContent}
          >
            {vocabInfo}
            {/* No evaluator (and so no side column) without stroke data */}
            {!hasStrokes && completionControls}
            {statsBar}
          </ScrollView>
          {writingCanvas}
        </View>
      ) : (
        <>
          <PracticeContent style={styles.content}>
            {vocabInfo}
            {writingCanvas}
            {completionControls}
          </PracticeContent>
          {statsBar}
        </>
      )}

      <LeaveLessonSheet
        open={leaveLesson.open}
        onKeep={leaveLesson.keep}
        onLeave={leaveLesson.leave}
        done={sessionCount.done}
        total={sessionCount.total}
        startTime={sessionStartTime}
        accuracy={sessionAccuracy(sessionResults)}
        items={sessionItems(
          practiceData,
          currentVocabIndex,
          (item) => item.vocab.id,
          (item) => item.vocab.expression || item.vocab.kanaExpression,
          repeatQueue.map((queued) => queued.item),
        )}
      />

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
    alignItems: "center",
    paddingHorizontal: 16,
  },
  landscapeContent: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingHorizontal: 16,
  },
  landscapeSide: {
    flex: 1,
    alignSelf: "stretch",
  },
  landscapeSideContent: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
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
    borderColor: HairlineColor,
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
    borderTopColor: HairlineColor,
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
