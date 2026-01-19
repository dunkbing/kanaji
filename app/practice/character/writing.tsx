import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  StyleSheet,
  View,
  TouchableOpacity,
  Modal,
  Text,
  Alert,
} from "react-native";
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
import {
  PracticeSummary,
  type SessionResultItem,
} from "@/components/practice-summary";
import {
  useThemeColor,
  useEffectiveColorScheme,
} from "@/hooks/use-theme-color";
import { useResponsive } from "@/hooks/use-responsive";
import { Button, SrsRatingButtons, IconSymbol } from "@/components/ui";
import { Colors } from "@/constants/theme";
import i18n from "@/i18n";
import { StrokeEvaluator, type StrokeEvaluatorRef } from "@/components/kanji";
import { fsrs } from "@/lib/fsrs";
import { maybeRequestReview } from "@/lib/store-review";
import type { FsrsCard, FsrsCardStatus, FsrsRating, VocabDeck } from "@/types";
import {
  getLetterDeckEntries,
  getKanji,
  getCharacterStrokes,
  getExpressionsContainingCharacter,
  getFsrsCard,
  upsertFsrsCard,
  addReviewHistory,
  getAllVocabDecks,
  addVocabDeckEntry,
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
  const [vocabDecks, setVocabDecks] = useState<VocabDeck[]>([]);
  const [selectedWord, setSelectedWord] = useState<ExpressionWord | null>(null);
  const [showDeckModal, setShowDeckModal] = useState(false);

  // Summary screen state
  const [showSummary, setShowSummary] = useState(false);
  const [sessionResults, setSessionResults] = useState<SessionResultItem[]>([]);
  const [sessionStartTime] = useState(Date.now());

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

  // Bottom sheet snap points
  const snapPoints = useMemo(() => ["50%"], []);
  const [characterStartTime, setCharacterStartTime] = useState<number>(
    Date.now(),
  );

  // Repeat queue with scheduled times
  interface QueuedItem {
    item: PracticeItem;
    dueTime: number; // timestamp when this item should appear
  }
  const [repeatQueue, setRepeatQueue] = useState<QueuedItem[]>([]);

  // Load vocab decks on mount
  useEffect(() => {
    const loadVocabDecks = async () => {
      const decks = await getAllVocabDecks();
      setVocabDecks(decks);
    };
    loadVocabDecks();
  }, []);

  const handleAddToDeck = useCallback((word: ExpressionWord) => {
    setSelectedWord(word);
    setShowDeckModal(true);
  }, []);

  const handleSelectDeck = useCallback(
    async (deck: VocabDeck) => {
      if (!selectedWord) return;

      try {
        await addVocabDeckEntry(deck.id, selectedWord.id);
        setShowDeckModal(false);
        setSelectedWord(null);
        Alert.alert(
          t("common.success"),
          `${selectedWord.expression} ${t("decks.addedToDeck")} "${deck.name}"`,
        );
      } catch (error) {
        console.error("Failed to add word to deck:", error);
        Alert.alert(t("common.error"), t("common.tryAgain"));
      }
    },
    [selectedWord, t],
  );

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
        setHasReviewedInSession(false);
      }
    };
    loadCard();
  }, [currentIndex, currentItem]);

  // Initialize session item statuses when practice data first loads
  const [initialItemCount, setInitialItemCount] = useState(0);
  useEffect(() => {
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
  }, [practiceData, initialItemCount]);

  // Calculate SRS status counts from tracked statuses
  const srsStatusCounts = useMemo(() => {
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
  }, [sessionItemStatuses]);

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
        lastReview: Date.now(),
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

        const dueTime = Date.now() + delayMs;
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
  const processFromQueue = useCallback(() => {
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
        setShowSummary(true);
        void maybeRequestReview();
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
  }, [repeatQueue, sessionItemStatuses]);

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
        setShowSummary(true);
        void maybeRequestReview();
      } else if (!hasQueuedItems) {
        // No queued items but not all mastered - this shouldn't happen normally
        // but handle it gracefully by showing summary anyway
        setShowSummary(true);
        void maybeRequestReview();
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
          <TouchableOpacity
            onPress={() => bottomSheetRef.current?.snapToIndex(0)}
            style={[styles.wordsButton, { marginTop: tabletSpacing }]}
          >
            <ThemedText style={[styles.wordsButtonText, { color: tintColor }]}>
              {t("kanji.words")} ({currentItem.words.length})
            </ThemedText>
          </TouchableOpacity>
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
              <View style={styles.wordRow}>
                <View style={styles.wordContent}>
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
                <TouchableOpacity
                  style={styles.addButton}
                  onPress={() => handleAddToDeck(word)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <IconSymbol name="plus.circle" size={24} color={tintColor} />
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </BottomSheetScrollView>
      </BottomSheet>

      {/* Banner Ad */}
      <AdBanner style={styles.adBanner} />

      {/* Deck Selection Modal */}
      <Modal
        visible={showDeckModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowDeckModal(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowDeckModal(false)}
        >
          <View
            style={[styles.modalContent, { backgroundColor }]}
            onStartShouldSetResponder={() => true}
          >
            <View style={styles.modalHeader}>
              <ThemedText type="subtitle">
                {t("practice.selectDeck")}
              </ThemedText>
              <TouchableOpacity onPress={() => setShowDeckModal(false)}>
                <Text style={[styles.modalCloseText, { color: tintColor }]}>
                  {t("common.cancel")}
                </Text>
              </TouchableOpacity>
            </View>

            {vocabDecks.length === 0 ? (
              <View style={styles.emptyDecks}>
                <ThemedText style={styles.emptyDecksText}>
                  {t("decks.noVocabDecks")}
                </ThemedText>
              </View>
            ) : (
              vocabDecks.map((deck) => (
                <TouchableOpacity
                  key={deck.id}
                  style={[
                    styles.deckOption,
                    { borderBottomColor: borderColor },
                  ]}
                  onPress={() => handleSelectDeck(deck)}
                >
                  <ThemedText style={styles.deckName}>{deck.name}</ThemedText>
                  <IconSymbol
                    name="chevron.right"
                    size={16}
                    color={tintColor}
                  />
                </TouchableOpacity>
              ))
            )}
          </View>
        </TouchableOpacity>
      </Modal>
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
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    alignItems: "center",
  },
  modalContent: {
    width: "85%",
    maxHeight: "70%",
    borderRadius: 16,
    paddingVertical: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E5E7EB",
  },
  modalCloseText: {
    fontSize: 16,
  },
  emptyDecks: {
    padding: 24,
    alignItems: "center",
  },
  emptyDecksText: {
    opacity: 0.6,
  },
  deckOption: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  deckName: {
    fontSize: 16,
  },
});
