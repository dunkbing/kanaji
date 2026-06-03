import { useState, useEffect, useRef } from "react";
import {
  StyleSheet,
  View,
  Pressable,
  ScrollView,
  Platform,
  useWindowDimensions,
} from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import { BottomSheet, RNHostView } from "@expo/ui";
import { presentationBackground } from "@expo/ui/swift-ui/modifiers";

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
import {
  Button,
  DeckPickerBottomSheet,
  type DeckPickerBottomSheetRef,
  IconSymbol,
  SrsRatingButtons,
} from "@/components/ui";
import { Colors } from "@/constants/theme";
import i18n from "@/i18n";
import { StrokeEvaluator, type StrokeEvaluatorRef } from "@/components/kanji";
import { fsrs } from "@/lib/fsrs";
import { now } from "@/lib/time";
import { maybeRequestReview } from "@/lib/store-review";
import type { FsrsCard, FsrsCardStatus, FsrsRating } from "@/types";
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

// Practice type constant
const PRACTICE_TYPE_WRITING = 0;

interface PracticeItem {
  character: string;
  strokes: string[];
  meanings: string[];
  meaningsVi: string[];
  readings: { on: string[]; kun: string[] };
  hanviet?: string;
  words: ExpressionWord[];
}

export default function WritingPracticeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const colorScheme = useEffectiveColorScheme();
  const { deckId, character, characters } = useLocalSearchParams<{
    deckId?: string;
    character?: string;
    characters?: string;
  }>();
  const { canvasSize, tabletTopPadding, tabletSpacing } = useResponsive();

  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");
  const borderColor = useThemeColor({}, "divider");
  const mutedColor = useThemeColor({}, "muted");
  const sheetBgColor = useThemeColor({}, "sheetBackground");
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const sheetHeight = Math.round(windowHeight * 0.6);
  // Leave room for the drag indicator + bottom safe-area inset so the
  // scrollable content isn't clipped by the sheet's bottom edge.
  const sheetContentHeight = sheetHeight - 64;
  // matchContents sizes the host to its content, so give it an explicit
  // width (full sheet width minus the host's 16pt side padding).
  const sheetContentWidth = windowWidth - 32;

  const evaluatorRef = useRef<StrokeEvaluatorRef>(null);
  const [wordsSheetOpen, setWordsSheetOpen] = useState(false);
  const deckPickerRef = useRef<DeckPickerBottomSheetRef>(null);
  const deckPickerTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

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
  };

  // Track stroke accuracy for summary
  const [currentTotalStrokes, setCurrentTotalStrokes] = useState(0);

  // Track if user has reviewed the character in this session (for first-time flow)
  const [hasReviewedInSession, setHasReviewedInSession] = useState(false);

  // Track if current character is first-time practice
  const isFirstTimePractice =
    currentCard?.status === "new" || !currentCard?.lastReview;

  // Track the session status of each unique item (for accurate SRS counts)
  const [sessionItemStatuses, setSessionItemStatuses] = useState<
    Map<string, FsrsCardStatus>
  >(new Map());

  const [characterStartTime, setCharacterStartTime] = useState<number>(() =>
    Date.now(),
  );

  // Repeat queue with scheduled times
  interface QueuedItem {
    item: PracticeItem;
    dueTime: number; // timestamp when this item should appear
  }
  const [repeatQueue, setRepeatQueue] = useState<QueuedItem[]>([]);

  useEffect(() => {
    return () => {
      if (deckPickerTimeoutRef.current) {
        clearTimeout(deckPickerTimeoutRef.current);
      }
    };
  }, []);

  const handleAddToDeck = (word: ExpressionWord) => {
    setWordsSheetOpen(false);

    if (deckPickerTimeoutRef.current) {
      clearTimeout(deckPickerTimeoutRef.current);
    }
    deckPickerTimeoutRef.current = setTimeout(() => {
      deckPickerRef.current?.openForVocab(word.id);
      deckPickerTimeoutRef.current = null;
    }, 250);
  };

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
              hanviet: kanji?.hanviet,
              words,
            });
          }
        }

        setPracticeData(items);
      } catch (error) {
        console.error("Failed to load practice data:", error);
      }
      setLoading(false);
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
        setHasReviewedInSession(false);
      }
    };
    loadCard();
  }, [currentIndex, currentItem]);

  // Initialize session item statuses once practice data has loaded. Computed
  // during render (the "derive state from props" pattern) so it runs a single
  // time without the extra commit a setState-in-effect would trigger.
  const [initialItemCount, setInitialItemCount] = useState(0);
  if (practiceData.length > 0 && initialItemCount === 0) {
    const statusMap = new Map<string, FsrsCardStatus>();
    for (const item of practiceData) {
      if (!statusMap.has(item.character)) {
        statusMap.set(item.character, "new");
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
    setMistakes(totalMistakes);
    setCurrentTotalStrokes(totalStrokes);
    setIsCharacterComplete(true);
  };

  const handleEndSession = () => {
    router.back();
  };

  // Handle "Review" button for first-time practice
  const handleReview = () => {
    evaluatorRef.current?.clear();
    setIsCharacterComplete(false);
    setMistakes(0);
    setHasReviewedInSession(true);
  };

  const handleRatingSelect = async (rating: FsrsRating, card: FsrsCard) => {
    if (!currentItem || !card) return;

    try {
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
        lastReview: now(),
        interval,
      };

      // Save to database
      await upsertFsrsCard(updatedCard);

      // Update session item status for accurate SRS counts
      setSessionItemStatuses((prev) => {
        const newMap = new Map(prev);
        newMap.set(currentItem.character, updatedCard.status);
        return newMap;
      });

      // Save review history
      const duration = now() - characterStartTime;
      await addReviewHistory({
        key: currentItem.character,
        practiceType: PRACTICE_TYPE_WRITING,
        timestamp: now(),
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

      // Add or update session results (update if item already exists to show latest status)
      setSessionResults((prev) => {
        const existingIndex = prev.findIndex(
          (r) => r.key === currentItem.character,
        );
        const newResult = {
          key: currentItem.character,
          displayText: currentItem.character,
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
          // Sort by due time (earliest first)
          return newQueue.sort((a, b) => a.dueTime - b.dueTime);
        });
      }

      // Update currentCard to reflect the new state (important when staying on same item)
      setCurrentCard(updatedCard);

      // Move to next character (pass addingToQueue to handle race condition)
      moveToNextCharacter(updatedCard.status, addingToQueue);
    } catch (error) {
      console.error("Failed to save rating:", error);
      // Reset UI state so user can try again
      setIsCharacterComplete(false);
      evaluatorRef.current?.clear();
    }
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
    setCurrentIndex((prev) => prev + 1);
    evaluatorRef.current?.clear();
    setIsCharacterComplete(false);
    setMistakes(0);
    setCurrentTotalStrokes(0);
  };

  const moveToNextCharacter = (
    cardStatus?: FsrsCardStatus,
    addingToQueue = false,
  ) => {
    const moveToNext = () => {
      evaluatorRef.current?.clear();
      setIsCharacterComplete(false);
      setMistakes(0);
      setCurrentTotalStrokes(0);
    };

    // Check if card is still learning (needs to be repeated)
    const needsRepeat =
      cardStatus === "learning" || cardStatus === "relearning";
    const currentItemMastered = cardStatus === "review";
    // Use addingToQueue parameter to avoid race condition with repeatQueue state
    const hasQueuedItems = repeatQueue.length > 0 || addingToQueue;

    if (currentIndex < practiceData.length - 1) {
      // More items in the main queue
      setCurrentIndex((prev) => prev + 1);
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
      const currentKey = currentItem?.character || "";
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
    evaluatorRef.current?.clear();
    setIsCharacterComplete(false);
    setMistakes(0);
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
          {currentIndex + 1} / {practiceData.length}
        </ThemedText>
      </View>

      {/* Main Content */}
      <View style={styles.content}>
        {/* Character Info */}
        <View
          style={[styles.characterInfo, { marginBottom: 16 + tabletSpacing }]}
        >
          <ThemedText type="title" style={styles.meaning}>
            {(i18n.language === "vi" && currentItem.meaningsVi.length > 0
              ? currentItem.meaningsVi
              : currentItem.meanings
            )
              .slice(0, 3)
              .join(", ")}
          </ThemedText>
          {i18n.language === "vi" && currentItem.hanviet && (
            <View style={styles.hanvietRow}>
              <ThemedText style={styles.hanvietLabel}>Hán Việt:</ThemedText>
              <ThemedText style={styles.hanviet}>
                {currentItem.hanviet}
              </ThemedText>
            </View>
          )}
          <ThemedText style={styles.readings}>
            {[
              currentItem.readings.on.join(", "),
              currentItem.readings.kun.join(", "),
            ]
              .filter(Boolean)
              .join(" /")}
          </ThemedText>
        </View>

        {/* Writing Canvas with Stroke Evaluator */}
        <View style={{ marginBottom: tabletSpacing }}>
          <StrokeEvaluator
            ref={evaluatorRef}
            key={`${currentItem.character}-${currentIndex}`}
            strokes={currentItem.strokes}
            character={currentItem.character}
            size={canvasSize}
            onComplete={handleCharacterComplete}
            showHintButton={!isCharacterComplete}
            showAnswerButton={!isCharacterComplete}
            hintMode={
              isFirstTimePractice && !hasReviewedInSession
                ? "always"
                : "onMistakes"
            }
          />
        </View>

        {/* Words Button */}
        {currentItem.words.length > 0 && (
          <Pressable
            onPress={() => setWordsSheetOpen(true)}
            style={({ pressed }) => [
              styles.wordsButton,
              { marginTop: tabletSpacing },
              pressed && { opacity: 0.7 },
            ]}
          >
            <ThemedText style={[styles.wordsButtonText, { color: tintColor }]}>
              {t("kanji.words")} ({currentItem.words.length})
            </ThemedText>
          </Pressable>
        )}

        {/* Completion Buttons */}
        {isCharacterComplete && (
          <View style={[styles.srsContainer, { marginTop: tabletSpacing }]}>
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
                  character={currentItem.character}
                  practiceType={PRACTICE_TYPE_WRITING}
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

      {/* Words Bottom Sheet */}
      <BottomSheet
        isPresented={wordsSheetOpen}
        onDismiss={() => setWordsSheetOpen(false)}
        snapPoints={[{ height: sheetHeight }]}
        modifiers={
          Platform.OS === "ios"
            ? [presentationBackground(sheetBgColor)]
            : undefined
        }
      >
        <RNHostView matchContents>
          <View
            style={[
              styles.sheetContainer,
              {
                width: sheetContentWidth,
                height: sheetContentHeight,
                backgroundColor: sheetBgColor,
              },
            ]}
          >
            <View
              style={[styles.sheetHeader, { borderBottomColor: borderColor }]}
            >
              <ThemedText type="subtitle">{t("kanji.words")}</ThemedText>
              <Pressable
                onPress={() => setWordsSheetOpen(false)}
                style={({ pressed }) => [
                  styles.sheetCloseButton,
                  pressed && { opacity: 0.7 },
                ]}
              >
                <ThemedText style={styles.sheetCloseText}>×</ThemedText>
              </Pressable>
            </View>
            <ScrollView
              style={styles.sheetContent}
              contentContainerStyle={styles.sheetScrollContent}
            >
              {currentItem.words.map((word) => (
                <View key={word.id} style={styles.wordItem}>
                  <View style={styles.wordRow}>
                    <View style={styles.wordContent}>
                      <FuriganaText
                        furigana={word.furigana}
                        textSize={20}
                        annotationSize={11}
                        hideCharacter={
                          isCharacterComplete
                            ? undefined
                            : currentItem.character
                        }
                      />
                      <ThemedText style={styles.wordMeaning}>
                        {i18n.language === "vi" && word.meaningVi
                          ? word.meaningVi
                          : word.meaning}
                      </ThemedText>
                    </View>
                    <Pressable
                      style={({ pressed }) => [
                        styles.addButton,
                        pressed && { opacity: 0.7 },
                      ]}
                      onPress={() => handleAddToDeck(word)}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                      <IconSymbol
                        name="plus.circle"
                        size={24}
                        color={tintColor}
                      />
                    </Pressable>
                  </View>
                </View>
              ))}
            </ScrollView>
          </View>
        </RNHostView>
      </BottomSheet>

      {/* Banner Ad */}
      <AdBanner style={styles.adBanner} />

      <DeckPickerBottomSheet ref={deckPickerRef} />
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
  hanvietRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 2,
  },
  hanvietLabel: {
    fontSize: 14,
    opacity: 0.6,
  },
  hanviet: {
    fontSize: 16,
    fontWeight: "500",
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
  srsContainer: {
    width: "100%",
    alignItems: "center",
  },
  retryButton: {
    marginBottom: 10,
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
  sheetContainer: {
    overflow: "hidden",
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
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  sheetScrollContent: {
    paddingBottom: 48,
  },
  wordItem: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E5E7EB",
  },
  wordRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  wordContent: {
    flex: 1,
  },
  wordMeaning: {
    fontSize: 14,
    marginTop: 4,
    opacity: 0.7,
  },
  addButton: {
    padding: 4,
    marginLeft: 12,
  },
  adBanner: {
    paddingVertical: 8,
  },
});
