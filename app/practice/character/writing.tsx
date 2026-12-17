import { useState, useEffect, useRef } from "react";
import { StyleSheet, View, Pressable, ScrollView } from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";

import { ThemedText } from "@/components/themed-text";
import { FuriganaText } from "@/components/furigana-text";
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
import { PRACTICE_CHROME_HEIGHT, useResponsive } from "@/hooks/use-responsive";
import {
  Button,
  DeckPickerBottomSheet,
  type DeckPickerBottomSheetRef,
  IconSymbol,
  SrsRatingButtons,
  ThemedBottomSheet,
} from "@/components/ui";
import { SpeakButton } from "@/components/ui/speak-button";
import { Colors, HairlineColor } from "@/constants/theme";
import i18n from "@/i18n";
import { StrokeEvaluator, type StrokeEvaluatorRef } from "@/components/kanji";
import { createNewCard, fsrs } from "@/lib/fsrs";
import { autoRating } from "@/lib/learning-path";
import { now } from "@/lib/time";
import { maybeRequestReview } from "@/lib/store-review";
import { trackFirstCharacter, trackPracticeComplete } from "@/lib/analytics";
import { queueRecallAfterTrace } from "@/lib/trace-ladder";
import {
  LeaveLessonSheet,
  useLeaveLesson,
} from "@/components/leave-lesson-sheet";
import { sessionItems, sessionProgress } from "@/lib/session-progress";
import { useAppStore } from "@/store";
import type { FsrsCard, FsrsCardStatus, FsrsRating } from "@/types";
import {
  getLetterDeckEntries,
  getKanji,
  getCharacterStrokes,
  getExpressionsContainingCharacter,
  getFsrsCard,
  upsertFsrsCard,
  addReviewHistory,
  searchSentences,
  type ExpressionWord,
  type VocabSentence,
} from "@/db";
import { SentenceCard } from "@/components/sentence-card";

// Practice type constant
const PRACTICE_TYPE_WRITING = 0;

interface PracticeItem {
  character: string;
  strokes: string[];
  meanings: string[];
  meaningsLocal: string[];
  readings: { on: string[]; kun: string[] };
  hanviet?: string;
  words: ExpressionWord[];
}

// Context word row under the readings: furigana word plus top margin
const CONTEXT_ROW_HEIGHT = 40;

export default function WritingPracticeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const colorScheme = useEffectiveColorScheme();
  const { deckId, character, characters } = useLocalSearchParams<{
    deckId?: string;
    character?: string;
    characters?: string;
  }>();
  const {
    canvasSize: baseCanvasSize,
    screenHeight,
    adHeight,
    tabletTopPadding,
    tabletSpacing,
    isLandscapePhone,
  } = useResponsive();

  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");
  const borderColor = useThemeColor({}, "divider");
  const mutedColor = useThemeColor({}, "muted");
  const sunkenColor = useThemeColor({}, "cardBackground");

  const evaluatorRef = useRef<StrokeEvaluatorRef>(null);
  const [wordsSheetOpen, setWordsSheetOpen] = useState(false);
  const [sheetSentences, setSheetSentences] = useState<{
    character: string;
    rows: VocabSentence[];
  } | null>(null);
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
    void trackPracticeComplete("writing", sessionResults.length);
  };

  // Track stroke accuracy for summary
  const [currentTotalStrokes, setCurrentTotalStrokes] = useState(0);

  const traceNewFirst = useAppStore((state) => state.traceNewFirst);
  const autoRate = useAppStore((state) => state.autoRate);
  const seenTips = useAppStore((state) => state.seenTips);
  const markTipSeen = useAppStore((state) => state.markTipSeen);
  // Times each character was rated this session (auto grading eases repeats)
  const ratedCounts = useRef(new Map<string, number>());
  const autoRatingBusy = useRef(false);
  const kanaOnlyPrompts = useAppStore((state) => state.kanaOnlyPrompts);
  // Characters already traced this session (their next rep is recall)
  const [tracedCharacters, setTracedCharacters] = useState<Set<string>>(
    new Set(),
  );
  // Which character currentCard was loaded for (avoids using the previous
  // item's card, and flashing the trace outline, while the next one loads)
  const [cardLoadedFor, setCardLoadedFor] = useState<string | null>(null);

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
      const load = async () => {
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

        // All characters in parallel; a deck can hold dozens.
        const loaded = await Promise.all(
          characterList.map(async (char) => {
            const [kanji, strokes, words] = await Promise.all([
              getKanji(char),
              getCharacterStrokes(char),
              getExpressionsContainingCharacter(char, 10),
            ]);
            return { char, kanji, strokes, words };
          }),
        );

        const items: PracticeItem[] = [];
        for (const { char, kanji, strokes, words } of loaded) {
          if (strokes.length > 0) {
            items.push({
              character: char,
              strokes,
              meanings: kanji?.meanings || [char],
              meaningsLocal: kanji?.meaningsLocal || [],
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
      };
      await load().catch((error) => {
        console.error("Failed to load practice data:", error);
      });
      setLoading(false);
    };

    loadPracticeData();
  }, [deckId, character, characters]);

  const currentItem = practiceData[currentIndex];

  // The most common word with this kanji, its kanji blanked until written: it
  // tells which kanji the readings mean (今 → ○日 きょう), unlike a list of every reading.
  // Words come sorted by frequency; kana have no use for one.
  // The row sits above the canvas (beside it on landscape phones), so the
  // canvas gives up its height where the screen is short, and very short
  // screens (iPhone SE) skip the row rather than push the buttons off screen.
  const roomForContextRow =
    isLandscapePhone ||
    screenHeight - adHeight - PRACTICE_CHROME_HEIGHT - CONTEXT_ROW_HEIGHT >=
      200;
  // Kana-only prompts: the meaning stays hidden until the character is written
  const hideMeaning = kanaOnlyPrompts && !isCharacterComplete;
  const contextWord =
    roomForContextRow && /\p{Script=Han}/u.test(currentItem?.character ?? "")
      ? currentItem.words.find((word) => word.furigana.length > 0)
      : undefined;
  const canvasSize =
    contextWord && !isLandscapePhone
      ? Math.min(
          baseCanvasSize,
          screenHeight - adHeight - PRACTICE_CHROME_HEIGHT - CONTEXT_ROW_HEIGHT,
        )
      : baseCanvasSize;

  // First rep of a new character is a trace rep: outline shown, not rated
  const isTraceRep =
    traceNewFirst &&
    isFirstTimePractice &&
    cardLoadedFor === currentItem?.character &&
    !tracedCharacters.has(currentItem.character);

  // Load FSRS card when current character changes
  useEffect(() => {
    const loadCard = async () => {
      if (currentItem) {
        const card = await getFsrsCard(
          currentItem.character,
          PRACTICE_TYPE_WRITING,
        );
        setCurrentCard(card);
        setCardLoadedFor(currentItem.character);
        setCharacterStartTime(Date.now());
        setIsCharacterComplete(false);
        setMistakes(0);
      }
    };
    loadCard();
  }, [currentIndex, currentItem]);

  // Example sentences for the words sheet, fetched when it opens (kanji only:
  // kana appear in nearly every sentence)
  const sheetCharacter = currentItem?.character;
  useEffect(() => {
    if (!wordsSheetOpen || !sheetCharacter) return;
    if (!/\p{Script=Han}/u.test(sheetCharacter)) return;
    let cancelled = false;
    searchSentences(sheetCharacter, 3)
      .then(
        (rows) =>
          !cancelled && setSheetSentences({ character: sheetCharacter, rows }),
      )
      .catch((error) => console.error("Failed to load sentences:", error));
    return () => {
      cancelled = true;
    };
  }, [wordsSheetOpen, sheetCharacter]);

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

  const sessionCount = sessionProgress(
    practiceData,
    currentIndex,
    (item) => item.character,
    repeatQueue.map((queued) => queued.item),
  );
  const leaveLesson = useLeaveLesson(sessionResults.length > 0 && !showSummary);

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

  // One-time tips for beginners: trace rep, first recall, auto grading
  const tip = !currentItem
    ? undefined
    : !isCharacterComplete
      ? isTraceRep
        ? "trace"
        : tracedCharacters.has(currentItem.character)
          ? "recall"
          : undefined
      : autoRate && !isTraceRep
        ? "autoGrade"
        : undefined;
  // Only for auto-graded users (new installs), not long-time ones
  const showTip = autoRate && tip !== undefined && !seenTips.includes(tip);

  const handleAutoNext = async () => {
    if (!currentItem || autoRatingBusy.current) return;
    autoRatingBusy.current = true;
    const character = currentItem.character;
    const rated = ratedCounts.current.get(character) ?? 0;
    try {
      await handleRatingSelect(
        autoRating(mistakes, rated, revealed),
        currentCard ?? createNewCard(character, PRACTICE_TYPE_WRITING),
      );
      ratedCounts.current.set(character, rated + 1);
      markTipSeen("autoGrade");
    } finally {
      autoRatingBusy.current = false;
    }
  };

  const [revealed, setRevealed] = useState(false);

  const handleCharacterComplete = (
    totalMistakes: number,
    totalStrokes: number,
    answerRevealed: boolean,
  ) => {
    setRevealed(answerRevealed);
    if (tip && showTip) markTipSeen(tip);
    setMistakes(totalMistakes);
    setCurrentTotalStrokes(totalStrokes);
    setIsCharacterComplete(true);
    void trackFirstCharacter();
  };

  const handleEndSession = leaveLesson.requestLeave;

  // After a trace rep: bring the character back later to write from memory
  const handleTraceContinue = () => {
    if (!currentItem) return;
    setTracedCharacters((prev) => new Set(prev).add(currentItem.character));
    setPracticeData((prev) => queueRecallAfterTrace(prev, currentIndex));
    setCurrentIndex((prev) => prev + 1);
    evaluatorRef.current?.clear();
    setIsCharacterComplete(false);
    setMistakes(0);
    setCurrentTotalStrokes(0);
  };

  const handleRatingSelect = async (rating: FsrsRating, card: FsrsCard) => {
    if (!currentItem || !card) return;

    const saveRating = async () => {
      // Calculate new card parameters based on rating
      const updatedCard: FsrsCard = {
        ...fsrs.schedule(card, rating, now()),
        key: currentItem.character,
        practiceType: PRACTICE_TYPE_WRITING,
      };

      // Save card and review history together (one round trip instead of two)
      const duration = now() - characterStartTime;
      await Promise.all([
        upsertFsrsCard(updatedCard),
        addReviewHistory({
          key: currentItem.character,
          practiceType: PRACTICE_TYPE_WRITING,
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
        newMap.set(currentItem.character, updatedCard.status);
        return newMap;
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
    };
    await saveRating().catch((error) => {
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

  const characterInfo = (
    <>
      {/* Character Info */}
      <View
        style={[styles.characterInfo, { marginBottom: 16 + tabletSpacing }]}
      >
        <ThemedText type="title" style={styles.meaning}>
          {hideMeaning
            ? "?"
            : (currentItem.meaningsLocal.length > 0
                ? currentItem.meaningsLocal
                : currentItem.meanings
              )
                .slice(0, 3)
                .join(", ")}
        </ThemedText>
        {i18n.language === "vi" && currentItem.hanviet && (
          <View style={styles.hanvietRow}>
            <ThemedText style={styles.hanvietLabel}>Hán Việt:</ThemedText>
            <ThemedText style={styles.hanviet}>
              {hideMeaning ? "?" : currentItem.hanviet}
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
        {contextWord && (
          <View style={styles.contextRow}>
            <FuriganaText
              furigana={contextWord.furigana}
              textSize={18}
              annotationSize={10}
              hideCharacters={
                isCharacterComplete ? undefined : currentItem.character
              }
            />
            <ThemedText
              style={[styles.contextMeaning, { color: mutedColor }]}
              numberOfLines={1}
            >
              {hideMeaning
                ? ""
                : (contextWord.meaningLocal
                    ? contextWord.meaningLocal
                    : contextWord.meaning
                  ).split(";")[0]}
            </ThemedText>
            <SpeakButton
              text={contextWord.reading || contextWord.expression}
              size={18}
            />
          </View>
        )}
      </View>
    </>
  );

  const completionControls = (
    <>
      {showTip && (
        <ThemedText style={[styles.tipText, { color: mutedColor }]}>
          {t(`practice.tip.${tip}`)}
        </ThemedText>
      )}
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
          {isTraceRep ? (
            // Trace rep of a new character: not rated, recall comes later
            <>
              <View style={styles.firstTimeLabel}>
                <ThemedText
                  style={[styles.firstTimeLabelText, { color: mutedColor }]}
                >
                  {t("summary.firstTime")}
                </ThemedText>
              </View>
              <ThemedText style={[styles.traceDoneText, { color: mutedColor }]}>
                {t("practice.traceDone")}
              </ThemedText>
              <Button
                title={t("common.continue")}
                onPress={handleTraceContinue}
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
              {autoRate ? (
                <Button
                  title={t("common.next")}
                  onPress={handleAutoNext}
                  variant="primary"
                  size="medium"
                  style={styles.reviewButton}
                />
              ) : (
                <SrsRatingButtons
                  character={currentItem.character}
                  practiceType={PRACTICE_TYPE_WRITING}
                  onRatingSelect={handleRatingSelect}
                  card={currentCard}
                />
              )}
            </>
          )}
        </View>
      )}
    </>
  );

  const writingCanvas = (
    <>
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
          trace={isTraceRep}
          horizontal={isLandscapePhone}
          // Rating buttons on the right, under the thumb of most users
          sideContent={completionControls}
        />
      </View>
    </>
  );

  const statsBar = (
    <>
      {/* Session Stats */}
      <View style={styles.statsBar}>
        <View style={styles.statItem}>
          <ThemedText
            style={[
              styles.statIcon,
              { color: Colors[colorScheme].srsMastered },
            ]}
          >
            ✓
          </ThemedText>
          <ThemedText style={styles.statValue}>
            {sessionStats.correct}
          </ThemedText>
        </View>
        <View style={styles.statItem}>
          <ThemedText
            style={[styles.statIcon, { color: Colors[colorScheme].srsDue }]}
          >
            ✗
          </ThemedText>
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
        <Pressable
          onPress={handleEndSession}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
          style={({ pressed }) => [
            styles.closeButton,
            pressed && { opacity: 0.6 },
          ]}
        >
          <Ionicons name="close" size={24} color={mutedColor} />
        </Pressable>
        {/* Session progress: mastered, then learning; the rest is new */}
        <View
          style={[styles.sessionBar, { backgroundColor: sunkenColor }]}
          accessible
          accessibilityLabel={`${srsStatusCounts.mastered} / ${srsStatusCounts.learning} / ${srsStatusCounts.new}`}
        >
          <View
            style={{
              flex: srsStatusCounts.mastered,
              backgroundColor: Colors[colorScheme].srsMastered,
            }}
          />
          <View
            style={{
              flex: srsStatusCounts.learning,
              backgroundColor: Colors[colorScheme].srsLearning,
            }}
          />
          <View style={{ flex: srsStatusCounts.new }} />
        </View>
        <ThemedText style={styles.progressText}>
          {sessionCount.done} / {sessionCount.total}
        </ThemedText>
      </View>

      {/* Main Content: controls beside the canvas on landscape phones */}
      {isLandscapePhone ? (
        <View style={styles.landscapeContent}>
          <ScrollView
            style={styles.landscapeSide}
            contentContainerStyle={styles.landscapeSideContent}
          >
            {characterInfo}
            {statsBar}
          </ScrollView>
          {writingCanvas}
        </View>
      ) : (
        <>
          <PracticeContent style={styles.content}>
            {characterInfo}
            {writingCanvas}
            {completionControls}
          </PracticeContent>
          {statsBar}
        </>
      )}

      {/* Words Bottom Sheet */}
      <ThemedBottomSheet
        isPresented={wordsSheetOpen}
        onDismiss={() => setWordsSheetOpen(false)}
      >
        <View style={[styles.sheetHeader, { borderBottomColor: borderColor }]}>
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
                    hideCharacters={
                      isCharacterComplete ? undefined : currentItem.character
                    }
                  />
                  <ThemedText style={styles.wordMeaning}>
                    {word.meaningLocal ? word.meaningLocal : word.meaning}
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
                  <IconSymbol name="plus.circle" size={24} color={tintColor} />
                </Pressable>
              </View>
            </View>
          ))}
          {/* Sentences would give the kanji away, so only once it's written */}
          {isCharacterComplete &&
            sheetSentences?.character === currentItem.character &&
            sheetSentences.rows.length > 0 && (
              <>
                <ThemedText type="subtitle" style={styles.sheetSectionTitle}>
                  {t("vocab.examples")}
                </ThemedText>
                {sheetSentences.rows.map((sentence) => (
                  <SentenceCard key={sentence.japanese} sentence={sentence} />
                ))}
              </>
            )}
        </ScrollView>
      </ThemedBottomSheet>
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
          currentIndex,
          (item) => item.character,
          (item) => item.character,
          repeatQueue.map((queued) => queued.item),
        )}
      />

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
    fontSize: 13,
    fontWeight: "700",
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
  // Full brightness: the Japanese should not look dimmer than the English (issue #18)
  readings: {
    fontSize: 15,
  },
  contextRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    marginTop: 6,
    maxWidth: "100%",
  },
  contextMeaning: {
    fontSize: 13,
    flexShrink: 1,
    marginBottom: 2,
  },
  wordsButton: {
    marginTop: 5,
  },
  wordsButtonText: {
    fontSize: 14,
    textDecorationLine: "underline",
  },
  closeButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  sessionBar: {
    flex: 1,
    flexDirection: "row",
    height: 6,
    borderRadius: 3,
    overflow: "hidden",
    marginHorizontal: 12,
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
  tipText: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    marginBottom: 8,
    paddingHorizontal: 16,
  },
  traceDoneText: {
    fontSize: 14,
    textAlign: "center",
    marginBottom: 12,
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
    borderTopColor: HairlineColor,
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
    fontSize: 16,
    fontWeight: "800",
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
  sheetSectionTitle: {
    marginTop: 20,
    marginBottom: 4,
  },
  wordItem: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: HairlineColor,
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
