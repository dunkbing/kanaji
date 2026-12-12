import { useState, useEffect, useRef } from "react";
import { StyleSheet, View, Pressable, ScrollView } from "react-native";
import { Text } from "@/components/app-text";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import { isKana, toRomaji } from "wanakana";

import { ThemedText } from "@/components/themed-text";
import { AdBanner } from "@/components/ad-banner";
import { useThemeColor } from "@/hooks/use-theme-color";
import { useResponsive } from "@/hooks/use-responsive";
import {
  Button,
  DeckPickerBottomSheet,
  type DeckPickerBottomSheetRef,
  IconSymbol,
  ProgressBar,
  SrsRatingButtons,
  ThemedBottomSheet,
} from "@/components/ui";
import { fsrs } from "@/lib/fsrs";
import {
  LeaveLessonSheet,
  useLeaveLesson,
} from "@/components/leave-lesson-sheet";
import { sessionItems, sessionProgress } from "@/lib/session-progress";
import type { FsrsCard, FsrsRating } from "@/types";
import {
  getLetterDeckEntries,
  getKanji,
  getExpressionsContainingCharacter,
  getFsrsCard,
  upsertFsrsCard,
  addReviewHistory,
  type ExpressionWord,
} from "@/db";

// Practice type constant
const PRACTICE_TYPE_READING = 1;

interface ReadingItem {
  character: string;
  meanings: string[];
  meaningsLocal: string[];
  onReadings: string[];
  kunReadings: string[];
  words: ExpressionWord[];
}

export default function ReadingPracticeScreen() {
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
  const borderColor = useThemeColor({}, "divider");
  const chipBgColor = useThemeColor({}, "chip");
  const { tabletTopPadding, tabletSpacing } = useResponsive();
  const [wordsSheetOpen, setWordsSheetOpen] = useState(false);
  const deckPickerRef = useRef<DeckPickerBottomSheetRef>(null);

  const [practiceData, setPracticeData] = useState<ReadingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [currentCard, setCurrentCard] = useState<FsrsCard | null>(null);
  const [characterStartTime, setCharacterStartTime] = useState<number>(() =>
    Date.now(),
  );
  const [repeatQueue, setRepeatQueue] = useState<ReadingItem[]>([]);
  const [sessionStartTime] = useState(() => Date.now());
  const currentItem = practiceData[currentIndex];

  useEffect(() => {
    const loadPracticeData = async () => {
      setLoading(true);
      const work = async () => {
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

        const items: ReadingItem[] = [];
        for (const char of characterList) {
          const [kanji, words] = await Promise.all([
            getKanji(char),
            getExpressionsContainingCharacter(char, 50),
          ]);

          if (kanji) {
            items.push({
              character: char,
              meanings: kanji.meanings || [],
              meaningsLocal: kanji.meaningsLocal || [],
              onReadings: kanji.onReadings || [],
              kunReadings: kanji.kunReadings || [],
              words,
            });
          } else if (isKana(char)) {
            // Kana aren't in kanji_data: the answer is the romaji
            items.push({
              character: char,
              meanings: [toRomaji(char)],
              meaningsLocal: [],
              onReadings: [],
              kunReadings: [],
              words,
            });
          }
        }

        setPracticeData(items);
      };
      await work().catch((error) => {
        console.error("Failed to load reading practice data:", error);
      });
      setLoading(false);
    };

    loadPracticeData();
  }, [character, characters, deckId]);

  const handleAddToDeck = (word: ExpressionWord) => {
    deckPickerRef.current?.openForVocab(word.id);
  };

  // Load FSRS card when current character changes
  useEffect(() => {
    const loadCard = async () => {
      if (currentItem) {
        const card = await getFsrsCard(
          currentItem.character,
          PRACTICE_TYPE_READING,
        );
        setCurrentCard(card);
        setCharacterStartTime(Date.now());
        setShowAnswer(false);
      }
    };
    loadCard();
  }, [currentIndex, currentItem, practiceData]);

  const sessionCount = sessionProgress(
    practiceData,
    currentIndex,
    (item) => item.character,
    repeatQueue,
  );
  const leaveLesson = useLeaveLesson(currentIndex > 0);
  const progress =
    sessionCount.total > 0 ? sessionCount.done / sessionCount.total : 0;

  const handleShowAnswer = () => {
    setShowAnswer(true);
  };

  const handleRatingSelect = async (rating: FsrsRating, card: FsrsCard) => {
    if (!currentItem) return;

    // Calculate new card parameters based on rating
    const updatedCard: FsrsCard = {
      ...fsrs.schedule(card, rating),
      key: currentItem.character,
      practiceType: PRACTICE_TYPE_READING,
    };

    // Save to database
    const duration = Date.now() - characterStartTime;

    // Save card and review history together (one round trip, not two)
    await Promise.all([
      upsertFsrsCard(updatedCard),
      addReviewHistory({
        key: currentItem.character,
        practiceType: PRACTICE_TYPE_READING,
        timestamp: Date.now(),
        duration,
        grade: rating,
        mistakes: 0,
        deckId: deckId ? parseInt(deckId, 10) : null,
      }),
    ]);

    // If "Again" was selected, add to repeat queue
    if (rating === "again") {
      setRepeatQueue((prev) => [...prev, currentItem]);
    }

    // Move to next character
    const moveToNext = () => {
      setShowAnswer(false);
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

  const handleEndSession = leaveLesson.requestLeave;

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

  const displayMeanings =
    currentItem.meaningsLocal.length > 0
      ? currentItem.meaningsLocal
      : currentItem.meanings;

  return (
    <SafeAreaView
      style={[
        styles.container,
        { backgroundColor, paddingTop: tabletTopPadding },
      ]}
    >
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
          {sessionCount.done} / {sessionCount.total}
        </ThemedText>
      </View>

      {/* Main Content */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Character Display */}
        <View
          style={[
            styles.characterContainer,
            { marginVertical: 20 + tabletSpacing },
          ]}
        >
          <Text style={[styles.character, { color: textColor }]}>
            {currentItem.character}
          </Text>
        </View>

        {/* Answer Section */}
        {showAnswer && (
          <View
            style={[styles.answerSection, { marginBottom: 16 + tabletSpacing }]}
          >
            {/* Meanings */}
            <ThemedText style={styles.meaningsText}>
              {displayMeanings.slice(0, 4).join(", ")}
            </ThemedText>

            {/* Readings */}
            <View style={styles.readingsContainer}>
              {currentItem.onReadings.length > 0 && (
                <View style={styles.readingRow}>
                  <ThemedText style={styles.readingLabel}>On</ThemedText>
                  <View style={styles.readingChips}>
                    {currentItem.onReadings.slice(0, 4).map((reading, idx) => (
                      <View
                        key={`${reading}-${idx}`}
                        style={[styles.chip, { backgroundColor: chipBgColor }]}
                      >
                        <ThemedText style={styles.chipText}>
                          {reading}
                        </ThemedText>
                      </View>
                    ))}
                  </View>
                </View>
              )}
              {currentItem.kunReadings.length > 0 && (
                <View style={styles.readingRow}>
                  <ThemedText style={styles.readingLabel}>Kun</ThemedText>
                  <View style={styles.readingChips}>
                    {currentItem.kunReadings.slice(0, 4).map((reading, idx) => (
                      <View
                        key={`${reading}-${idx}`}
                        style={[styles.chip, { backgroundColor: chipBgColor }]}
                      >
                        <ThemedText style={styles.chipText}>
                          {reading}
                        </ThemedText>
                      </View>
                    ))}
                  </View>
                </View>
              )}
            </View>
          </View>
        )}

        {/* Expressions Section */}
        {currentItem.words.length > 0 && (
          <View style={styles.expressionsSection}>
            <ThemedText type="subtitle" style={styles.expressionsTitle}>
              {t("kanji.expressions")} ({currentItem.words.length})
            </ThemedText>
            {currentItem.words.slice(0, 10).map((word, index) => {
              // Get reading from reading field or construct from furigana
              const reading =
                word.reading ||
                word.furigana.map((f) => f.annotation || f.text).join("");

              return (
                <View
                  key={word.id}
                  style={[styles.wordItem, { borderBottomColor: borderColor }]}
                >
                  <View style={styles.wordContent}>
                    <View style={styles.wordTextRow}>
                      <ThemedText style={styles.wordIndex}>
                        {index + 1}.{" "}
                      </ThemedText>
                      <ThemedText style={styles.wordExpression}>
                        {word.expression}
                      </ThemedText>
                      {showAnswer && reading && (
                        <ThemedText style={styles.wordReading}>
                          {" "}
                          {reading}
                        </ThemedText>
                      )}
                    </View>
                    {showAnswer && (
                      <ThemedText style={styles.wordMeaningBelow}>
                        {word.meaningLocal ? word.meaningLocal : word.meaning}
                      </ThemedText>
                    )}
                  </View>
                  <Pressable
                    style={({ pressed }) => [
                      styles.addButton,
                      pressed && { opacity: 0.7 },
                    ]}
                    onPress={() => handleAddToDeck(word)}
                  >
                    <IconSymbol
                      name="plus.circle"
                      size={24}
                      color={tintColor}
                    />
                  </Pressable>
                </View>
              );
            })}
            {currentItem.words.length > 10 && (
              <Pressable
                onPress={() => setWordsSheetOpen(true)}
                style={({ pressed }) => [
                  styles.showMoreButton,
                  pressed && { opacity: 0.7 },
                ]}
              >
                <ThemedText style={[styles.showMoreText, { color: tintColor }]}>
                  {t("common.showMore")} (+{currentItem.words.length - 10})
                </ThemedText>
              </Pressable>
            )}
          </View>
        )}
      </ScrollView>

      {/* Bottom Section */}
      <View style={[styles.footer, { borderTopColor: borderColor }]}>
        {!showAnswer ? (
          <Pressable
            style={({ pressed }) => [
              styles.showAnswerButton,
              { borderTopColor: borderColor },
              pressed && { opacity: 0.7 },
            ]}
            onPress={handleShowAnswer}
          >
            <ThemedText style={styles.showAnswerText}>
              {t("practice.showAnswer")}
            </ThemedText>
          </Pressable>
        ) : (
          <View style={styles.srsContainer}>
            <SrsRatingButtons
              character={currentItem.character}
              practiceType={PRACTICE_TYPE_READING}
              onRatingSelect={handleRatingSelect}
              card={currentCard}
            />
          </View>
        )}
      </View>

      {/* Words Bottom Sheet for showing all expressions */}
      <ThemedBottomSheet
        isPresented={wordsSheetOpen}
        onDismiss={() => setWordsSheetOpen(false)}
      >
        <View style={[styles.sheetHeader, { borderBottomColor: borderColor }]}>
          <ThemedText type="subtitle">
            {t("kanji.expressions")} ({currentItem.words.length})
          </ThemedText>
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
          {currentItem.words.map((word, index) => {
            const reading =
              word.reading ||
              word.furigana.map((f) => f.annotation || f.text).join("");

            return (
              <View
                key={word.id}
                style={[
                  styles.sheetWordItem,
                  { borderBottomColor: borderColor },
                ]}
              >
                <View style={styles.wordTextRow}>
                  <ThemedText style={styles.wordIndex}>
                    {index + 1}.{" "}
                  </ThemedText>
                  <ThemedText style={styles.wordExpression}>
                    {word.expression}
                  </ThemedText>
                  {showAnswer && reading && (
                    <ThemedText style={styles.wordReading}>
                      {" "}
                      {reading}
                    </ThemedText>
                  )}
                </View>
                {showAnswer && (
                  <ThemedText style={styles.sheetWordMeaning}>
                    {word.meaningLocal ? word.meaningLocal : word.meaning}
                  </ThemedText>
                )}
              </View>
            );
          })}
        </ScrollView>
      </ThemedBottomSheet>

      <LeaveLessonSheet
        open={leaveLesson.open}
        onKeep={leaveLesson.keep}
        onLeave={leaveLesson.leave}
        done={sessionCount.done}
        total={sessionCount.total}
        startTime={sessionStartTime}
        items={sessionItems(
          practiceData,
          currentIndex,
          (item) => item.character,
          (item) => item.character,
          repeatQueue,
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
    fontSize: 12,
    opacity: 0.7,
    minWidth: 50,
    textAlign: "right",
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  characterContainer: {
    alignItems: "center",
    marginVertical: 20,
  },
  character: {
    fontSize: 120,
    fontWeight: "300",
  },
  answerSection: {
    alignItems: "center",
    marginBottom: 16,
  },
  meaningsText: {
    fontSize: 18,
    textAlign: "center",
    marginBottom: 12,
  },
  readingsContainer: {
    width: "100%",
    gap: 8,
  },
  readingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  readingLabel: {
    fontSize: 14,
    opacity: 0.7,
    width: 30,
  },
  readingChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  chipText: {
    fontSize: 14,
  },
  expressionsSection: {
    marginTop: 8,
  },
  expressionsTitle: {
    marginBottom: 12,
  },
  wordItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  wordContent: {
    flex: 1,
  },
  wordTextRow: {
    flexDirection: "row",
    alignItems: "baseline",
    flexWrap: "wrap",
  },
  wordIndex: {
    fontSize: 16,
    opacity: 0.6,
  },
  wordExpression: {
    fontSize: 18,
  },
  wordReading: {
    fontSize: 14,
    opacity: 0.7,
  },
  wordMeaningBelow: {
    fontSize: 14,
    opacity: 0.7,
    marginTop: 4,
    marginLeft: 20,
  },
  addButton: {
    padding: 4,
  },
  showMoreButton: {
    paddingVertical: 12,
    alignItems: "center",
  },
  showMoreText: {
    fontSize: 14,
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  showAnswerButton: {
    paddingVertical: 16,
    alignItems: "center",
  },
  showAnswerText: {
    fontSize: 16,
    fontWeight: "600",
  },
  srsContainer: {
    paddingVertical: 8,
    paddingHorizontal: 16,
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
  sheetWordItem: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetWordMeaning: {
    fontSize: 14,
    opacity: 0.7,
    marginTop: 4,
    marginLeft: 24,
  },
  // Keep clear of the answer/rating buttons so fast taps don't hit the ad.
  adBanner: {
    marginTop: 16,
    paddingBottom: 4,
  },
});
