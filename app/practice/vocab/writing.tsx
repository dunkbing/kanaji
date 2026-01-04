import { useState, useEffect, useRef, useMemo } from "react";
import { StyleSheet, View, Text } from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { FuriganaText } from "@/components/furigana-text";
import { AdBanner } from "@/components/ad-banner";
import { useThemeColor } from "@/hooks/use-theme-color";
import { useResponsive } from "@/hooks/use-responsive";
import { Button, ProgressBar, SrsRatingButtons } from "@/components/ui";
import i18n from "@/i18n";
import { StrokeEvaluator, type StrokeEvaluatorRef } from "@/components/kanji";
import { fsrs } from "@/lib/fsrs";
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
  const { deckId, vocabIds, jlptLevel } = useLocalSearchParams<{
    deckId?: string;
    vocabIds?: string;
    jlptLevel?: string;
  }>();
  const { canvasSize, tabletTopPadding, tabletSpacing } = useResponsive();

  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const tintColor = useThemeColor({}, "tint");
  const borderColor = useThemeColor(
    { light: "#E5E7EB", dark: "#374151" },
    "background",
  );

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

  const handleCharacterComplete = (totalMistakes: number) => {
    setMistakes((prev) => prev + totalMistakes);
    setIsCharacterComplete(true);
  };

  // Move to next character in the word
  const handleNextCharacter = () => {
    if (currentCharIndex < currentItem.characters.length - 1) {
      setCurrentCharIndex((prev) => prev + 1);
      setIsCharacterComplete(false);
      evaluatorRef.current?.clear();
    }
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
      setIsCharacterComplete(false);
      setMistakes(0);
      evaluatorRef.current?.clear();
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
        style={[styles.container, styles.centered, { backgroundColor, paddingTop: tabletTopPadding }]}
      >
        <ThemedText>{t("common.loading")}</ThemedText>
      </SafeAreaView>
    );
  }

  if (!currentItem || practiceData.length === 0) {
    return (
      <SafeAreaView
        style={[styles.container, styles.centered, { backgroundColor, paddingTop: tabletTopPadding }]}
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

  return (
    <SafeAreaView style={[styles.container, { backgroundColor, paddingTop: tabletTopPadding }]}>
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
        <View style={[styles.charProgressContainer, { marginBottom: 8 + tabletSpacing }]}>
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
            />
          )}
        </View>

        {/* Next Character / SRS Buttons */}
        {hasStrokes && isCharacterComplete && (
          <>
            {currentCharIndex < currentItem.characters.length - 1 ? (
              <Button
                title={t("common.next")}
                onPress={handleNextCharacter}
                variant="primary"
                size="small"
                style={{ marginTop: 8 }}
              />
            ) : (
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
            )}
          </>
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
