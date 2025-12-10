import { useState, useEffect, useCallback } from "react";
import { StyleSheet, View, Text, TouchableOpacity } from "react-native";
import { useRouter, useLocalSearchParams, Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";

import { ThemedText } from "@/components/themed-text";
import { AdBanner } from "@/components/ad-banner";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Button, ProgressBar, SrsRatingButtons } from "@/components/ui";
import { useAppStore } from "@/store";
import { fsrs } from "@/lib/fsrs";
import type { FsrsCard, FsrsRating } from "@/types";
import {
  getFsrsCard,
  upsertFsrsCard,
  addReviewHistory,
  getRandomVocab,
  getVocabByJlptLevel,
  getReadingOptions,
  type VocabWord,
  type FuriganaSegment,
} from "@/db";
import i18n from "@/i18n";

// Practice type constant for vocabulary
const PRACTICE_TYPE_VOCAB = 2;

// Practice modes
type PracticeMode = "flashcard" | "reading";

interface VocabPracticeItem {
  vocab: VocabWord;
  options?: string[]; // For reading mode
}

// Furigana text component
function FuriganaText({
  segments,
  showFurigana,
  textStyle,
}: {
  segments: FuriganaSegment[];
  showFurigana: boolean;
  textStyle?: object;
}) {
  const textColor = useThemeColor({}, "text");

  if (segments.length === 0) {
    return null;
  }

  return (
    <View style={styles.furiganaContainer}>
      {segments.map((segment, index) => (
        <View key={index} style={styles.furiganaSegment}>
          {showFurigana && segment.annotation && (
            <Text style={[styles.furiganaAnnotation, { color: textColor }]}>
              {segment.annotation}
            </Text>
          )}
          <Text style={[styles.furiganaText, textStyle, { color: textColor }]}>
            {segment.text}
          </Text>
        </View>
      ))}
    </View>
  );
}

export default function VocabPracticeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { mode, jlptLevel } = useLocalSearchParams<{
    mode?: string;
    jlptLevel?: string;
  }>();

  const practiceMode: PracticeMode =
    mode === "reading" ? "reading" : "flashcard";

  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const tintColor = useThemeColor({}, "tint");
  const hapticsEnabled = useAppStore((state) => state.hapticsEnabled);

  const [practiceData, setPracticeData] = useState<VocabPracticeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [sessionStats, setSessionStats] = useState({
    correct: 0,
    incorrect: 0,
  });
  const [currentCard, setCurrentCard] = useState<FsrsCard | null>(null);
  const [itemStartTime, setItemStartTime] = useState<number>(Date.now());
  const [mistakes, setMistakes] = useState(0);
  const [repeatQueue, setRepeatQueue] = useState<VocabPracticeItem[]>([]);

  const currentItem = practiceData[currentIndex];

  const loadPracticeData = useCallback(async () => {
    setLoading(true);
    try {
      let vocabList: VocabWord[];

      if (jlptLevel) {
        vocabList = await getVocabByJlptLevel(parseInt(jlptLevel, 10), 20);
      } else {
        vocabList = await getRandomVocab(20);
      }

      // Shuffle the list
      vocabList = vocabList.sort(() => Math.random() - 0.5);

      // For reading mode, generate options
      const items: VocabPracticeItem[] = [];
      for (const vocab of vocabList) {
        if (practiceMode === "reading" && vocab.kanaExpression) {
          const wrongOptions = await getReadingOptions(vocab.kanaExpression, 3);
          const options = [vocab.kanaExpression, ...wrongOptions].sort(
            () => Math.random() - 0.5,
          );
          items.push({ vocab, options });
        } else {
          items.push({ vocab });
        }
      }

      setPracticeData(items);
    } catch (error) {
      console.error("Failed to load vocab practice data:", error);
    } finally {
      setLoading(false);
    }
  }, [jlptLevel, practiceMode]);

  useEffect(() => {
    loadPracticeData();
  }, [loadPracticeData]);

  // Load FSRS card when current item changes
  useEffect(() => {
    const loadCard = async () => {
      if (currentItem) {
        const card = await getFsrsCard(
          `vocab_${currentItem.vocab.id}`,
          PRACTICE_TYPE_VOCAB,
        );
        setCurrentCard(card);
        setItemStartTime(Date.now());
        setMistakes(0);
      }
    };
    loadCard();
  }, [currentIndex, currentItem]);

  const progress =
    practiceData.length > 0 ? (currentIndex + 1) / practiceData.length : 0;

  const handleRevealAnswer = () => {
    setShowAnswer(true);
  };

  const handleSelectReading = (answer: string) => {
    if (selectedAnswer) return;

    setSelectedAnswer(answer);
    const correct = answer === currentItem.vocab.kanaExpression;

    if (hapticsEnabled) {
      Haptics.notificationAsync(
        correct
          ? Haptics.NotificationFeedbackType.Success
          : Haptics.NotificationFeedbackType.Error,
      );
    }

    if (!correct) {
      setMistakes((prev) => prev + 1);
      setSessionStats((prev) => ({
        ...prev,
        incorrect: prev.incorrect + 1,
      }));
    } else {
      setSessionStats((prev) => ({
        ...prev,
        correct: prev.correct + 1,
      }));
    }
  };

  const handleRatingSelect = async (rating: FsrsRating, card: FsrsCard) => {
    if (!currentItem) return;

    // Calculate new card parameters based on rating
    const params = fsrs.updateParams(card, rating);
    const interval = fsrs.nextInterval(params);

    // Create updated card
    const updatedCard: FsrsCard = {
      key: `vocab_${currentItem.vocab.id}`,
      practiceType: PRACTICE_TYPE_VOCAB,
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
    const duration = Date.now() - itemStartTime;
    await addReviewHistory({
      key: `vocab_${currentItem.vocab.id}`,
      practiceType: PRACTICE_TYPE_VOCAB,
      timestamp: Date.now(),
      duration,
      grade: rating,
      mistakes,
      deckId: null,
    });

    // If "Again" was selected, add to repeat queue
    if (rating === "again") {
      setRepeatQueue((prev) => [...prev, currentItem]);
    }

    // Move to next item
    const moveToNext = () => {
      setShowAnswer(false);
      setSelectedAnswer(null);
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

  const handleEndSession = () => {
    router.back();
  };

  const getMeaning = () => {
    if (!currentItem) return "";
    const meanings =
      i18n.language === "vi" && currentItem.vocab.meaningsVi.length > 0
        ? currentItem.vocab.meaningsVi
        : currentItem.vocab.meanings;
    return meanings.slice(0, 3).join(", ");
  };

  const getOptionStyle = (option: string) => {
    if (!selectedAnswer) {
      return {};
    }

    if (option === currentItem.vocab.kanaExpression) {
      return styles.optionCorrect;
    }

    if (
      option === selectedAnswer &&
      option !== currentItem.vocab.kanaExpression
    ) {
      return styles.optionIncorrect;
    }

    return {};
  };

  if (loading) {
    return (
      <SafeAreaView
        style={[styles.container, styles.centered, { backgroundColor }]}
      >
        <Stack.Screen options={{ title: t("practice.vocab") }} />
        <ThemedText>{t("common.loading")}</ThemedText>
      </SafeAreaView>
    );
  }

  if (!currentItem || practiceData.length === 0) {
    return (
      <SafeAreaView
        style={[styles.container, styles.centered, { backgroundColor }]}
      >
        <Stack.Screen options={{ title: t("practice.vocab") }} />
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

  const isReadingMode = practiceMode === "reading" && currentItem.options;
  const isCorrectAnswer = selectedAnswer === currentItem.vocab.kanaExpression;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor }]}>
      <Stack.Screen
        options={{
          title: t("practice.vocab"),
          headerShown: false,
        }}
      />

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
          <ThemedText style={styles.progressText}>
            {currentIndex + 1} / {practiceData.length}
          </ThemedText>
        </View>
        <View style={{ width: 60 }} />
      </View>

      {/* Main Content */}
      <View style={styles.content}>
        {isReadingMode ? (
          // Reading Mode
          <>
            {/* Word Display (no furigana until answered) */}
            <View style={styles.wordContainer}>
              {currentItem.vocab.furigana.length > 0 ? (
                <FuriganaText
                  segments={currentItem.vocab.furigana}
                  showFurigana={!!selectedAnswer}
                  textStyle={styles.wordText}
                />
              ) : (
                <Text style={[styles.wordText, { color: textColor }]}>
                  {currentItem.vocab.expression ||
                    currentItem.vocab.kanaExpression}
                </Text>
              )}
            </View>

            {/* Meaning (shown after answer or always) */}
            {selectedAnswer && (
              <ThemedText style={styles.meaningText}>{getMeaning()}</ThemedText>
            )}

            {/* Options */}
            <View style={styles.optionsContainer}>
              {currentItem.options?.map((option, index) => (
                <TouchableOpacity
                  key={index}
                  style={[styles.optionButton, getOptionStyle(option)]}
                  onPress={() => handleSelectReading(option)}
                  disabled={!!selectedAnswer}
                >
                  <Text
                    style={[
                      styles.optionText,
                      { color: textColor },
                      selectedAnswer &&
                        option === currentItem.vocab.kanaExpression &&
                        styles.optionTextCorrect,
                      selectedAnswer &&
                        option === selectedAnswer &&
                        !isCorrectAnswer &&
                        styles.optionTextIncorrect,
                    ]}
                  >
                    {option}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* SRS Rating after answering */}
            {selectedAnswer && (
              <View style={styles.srsContainer}>
                <SrsRatingButtons
                  character={`vocab_${currentItem.vocab.id}`}
                  practiceType={PRACTICE_TYPE_VOCAB}
                  onRatingSelect={handleRatingSelect}
                  card={currentCard}
                />
              </View>
            )}
          </>
        ) : (
          // Flashcard Mode
          <>
            {/* Front: Meaning */}
            <View style={styles.flashcardContainer}>
              {!showAnswer ? (
                <>
                  <ThemedText style={styles.flashcardMeaning}>
                    {getMeaning()}
                  </ThemedText>
                  <TouchableOpacity
                    style={[styles.revealButton, { borderColor: tintColor }]}
                    onPress={handleRevealAnswer}
                  >
                    <Text
                      style={[styles.revealButtonText, { color: tintColor }]}
                    >
                      {t("practice.showAnswer")}
                    </Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  {/* Back: Word with furigana */}
                  <View style={styles.wordContainer}>
                    {currentItem.vocab.furigana.length > 0 ? (
                      <FuriganaText
                        segments={currentItem.vocab.furigana}
                        showFurigana={true}
                        textStyle={styles.wordText}
                      />
                    ) : (
                      <Text style={[styles.wordText, { color: textColor }]}>
                        {currentItem.vocab.expression ||
                          currentItem.vocab.kanaExpression}
                      </Text>
                    )}
                  </View>

                  <ThemedText style={styles.flashcardMeaning}>
                    {getMeaning()}
                  </ThemedText>

                  {/* SRS Rating */}
                  <View style={styles.srsContainer}>
                    <SrsRatingButtons
                      character={`vocab_${currentItem.vocab.id}`}
                      practiceType={PRACTICE_TYPE_VOCAB}
                      onRatingSelect={handleRatingSelect}
                      card={currentCard}
                    />
                  </View>
                </>
              )}
            </View>
          </>
        )}
      </View>

      {/* Session Stats */}
      <View style={styles.statsBar}>
        <View style={styles.statItem}>
          <Text style={styles.statIcon}>✓</Text>
          <ThemedText style={styles.statValue}>
            {sessionStats.correct}
          </ThemedText>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statIcon}>✗</Text>
          <ThemedText style={styles.statValue}>
            {sessionStats.incorrect}
          </ThemedText>
        </View>
        <View style={styles.statItem}>
          <ThemedText style={styles.statLabel}>
            {Math.round(
              (sessionStats.correct /
                Math.max(sessionStats.correct + sessionStats.incorrect, 1)) *
                100,
            )}
            %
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
    paddingVertical: 8,
  },
  progressContainer: {
    flex: 1,
    marginHorizontal: 16,
  },
  progressText: {
    fontSize: 12,
    textAlign: "center",
    marginTop: 4,
    opacity: 0.7,
  },
  content: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 24,
    paddingTop: 32,
  },
  wordContainer: {
    alignItems: "center",
    marginBottom: 16,
  },
  wordText: {
    fontSize: 48,
    fontWeight: "300",
  },
  meaningText: {
    fontSize: 18,
    opacity: 0.7,
    marginBottom: 24,
    textAlign: "center",
  },
  furiganaContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    alignItems: "flex-end",
  },
  furiganaSegment: {
    alignItems: "center",
  },
  furiganaAnnotation: {
    fontSize: 14,
    marginBottom: 2,
  },
  furiganaText: {
    fontSize: 48,
    fontWeight: "300",
  },
  flashcardContainer: {
    flex: 1,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  flashcardMeaning: {
    fontSize: 28,
    textAlign: "center",
    marginBottom: 32,
  },
  revealButton: {
    paddingHorizontal: 32,
    paddingVertical: 16,
    borderRadius: 12,
    borderWidth: 2,
  },
  revealButtonText: {
    fontSize: 18,
    fontWeight: "600",
  },
  optionsContainer: {
    width: "100%",
    gap: 12,
    marginTop: 16,
  },
  optionButton: {
    width: "100%",
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "#E5E7EB",
    alignItems: "center",
  },
  optionCorrect: {
    borderColor: "#22C55E",
    backgroundColor: "#F0FDF4",
  },
  optionIncorrect: {
    borderColor: "#EF4444",
    backgroundColor: "#FEF2F2",
  },
  optionText: {
    fontSize: 20,
  },
  optionTextCorrect: {
    color: "#22C55E",
    fontWeight: "600",
  },
  optionTextIncorrect: {
    color: "#EF4444",
  },
  srsContainer: {
    width: "100%",
    marginTop: 24,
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
  statLabel: {
    fontSize: 18,
    fontWeight: "600",
  },
  adBanner: {
    paddingVertical: 8,
  },
});
