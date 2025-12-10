import { useState, useEffect, useCallback } from "react";
import { StyleSheet, View, Text, TouchableOpacity } from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";

import { ThemedText } from "@/components/themed-text";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Button, ProgressBar, SrsRatingButtons } from "@/components/ui";
import { useAppStore } from "@/store";
import { fsrs } from "@/lib/fsrs";
import type { FsrsCard, FsrsRating } from "@/types";
import {
  getLetterDeckEntries,
  getKanji,
  getFsrsCard,
  upsertFsrsCard,
  addReviewHistory,
} from "@/db";

// Practice type constant
const PRACTICE_TYPE_READING = 1;

interface ReadingItem {
  character: string;
  correctReading: string;
  options: string[];
  meanings: string[];
}

// Helper to generate wrong options from a pool of hiragana
const HIRAGANA_POOL = [
  "あ",
  "い",
  "う",
  "え",
  "お",
  "か",
  "き",
  "く",
  "け",
  "こ",
  "さ",
  "し",
  "す",
  "せ",
  "そ",
  "た",
  "ち",
  "つ",
  "て",
  "と",
  "な",
  "に",
  "ぬ",
  "ね",
  "の",
  "は",
  "ひ",
  "ふ",
  "へ",
  "ほ",
  "ま",
  "み",
  "む",
  "め",
  "も",
  "や",
  "ゆ",
  "よ",
  "ら",
  "り",
  "る",
  "れ",
  "ろ",
  "わ",
  "を",
  "ん",
];

function generateOptions(
  correctReading: string,
  allReadings: string[],
): string[] {
  const options = [correctReading];

  // Try to add readings from other characters first
  const otherReadings = allReadings.filter((r) => r !== correctReading);
  while (options.length < 4 && otherReadings.length > 0) {
    const index = Math.floor(Math.random() * otherReadings.length);
    const reading = otherReadings.splice(index, 1)[0];
    if (!options.includes(reading)) {
      options.push(reading);
    }
  }

  // Fill remaining with random hiragana if needed
  while (options.length < 4) {
    const randomHiragana =
      HIRAGANA_POOL[Math.floor(Math.random() * HIRAGANA_POOL.length)];
    if (!options.includes(randomHiragana)) {
      options.push(randomHiragana);
    }
  }

  // Shuffle options
  return options.sort(() => Math.random() - 0.5);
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
  const hapticsEnabled = useAppStore((state) => state.hapticsEnabled);

  const [practiceData, setPracticeData] = useState<ReadingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [sessionStats, setSessionStats] = useState({
    correct: 0,
    incorrect: 0,
  });
  const [currentCard, setCurrentCard] = useState<FsrsCard | null>(null);
  const [characterStartTime, setCharacterStartTime] = useState<number>(
    Date.now(),
  );
  const [mistakes, setMistakes] = useState(0);
  const [repeatQueue, setRepeatQueue] = useState<ReadingItem[]>([]);
  const currentItem = practiceData[currentIndex];

  const loadPracticeData = useCallback(async () => {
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

      // Load kanji data and collect all readings
      const allReadings: string[] = [];
      const itemsData: { char: string; kanji: any }[] = [];

      for (const char of characterList) {
        const kanji = await getKanji(char);
        if (kanji) {
          itemsData.push({ char, kanji });
          allReadings.push(
            ...(kanji.kunReadings || []),
            ...(kanji.onReadings || []),
          );
        }
      }

      // Create reading items
      const items: ReadingItem[] = [];
      for (const { char, kanji } of itemsData) {
        const readings = [
          ...(kanji.kunReadings || []),
          ...(kanji.onReadings || []),
        ];
        if (readings.length > 0) {
          const correctReading = readings[0]; // Use first reading as correct answer
          items.push({
            character: char,
            correctReading,
            options: generateOptions(correctReading, allReadings),
            meanings: kanji.meanings || [char],
          });
        }
      }

      setPracticeData(items);
    } catch (error) {
      console.error("Failed to load reading practice data:", error);
    } finally {
      setLoading(false);
    }
  }, [character, characters, deckId]);

  useEffect(() => {
    loadPracticeData();
  }, [loadPracticeData]);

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
        setMistakes(0);
      }
    };
    loadCard();
  }, [currentIndex, currentItem, practiceData]);

  const progress =
    practiceData.length > 0 ? (currentIndex + 1) / practiceData.length : 0;
  const isCorrect = selectedAnswer === currentItem?.correctReading;

  const handleSelectAnswer = (answer: string) => {
    if (showResult) return;

    setSelectedAnswer(answer);
    setShowResult(true);

    const correct = answer === currentItem.correctReading;
    if (hapticsEnabled) {
      Haptics.notificationAsync(
        correct
          ? Haptics.NotificationFeedbackType.Success
          : Haptics.NotificationFeedbackType.Error,
      );
    }

    if (!correct) {
      setMistakes((prev) => prev + 1);
    }

    setSessionStats((prev) => ({
      correct: prev.correct + (correct ? 1 : 0),
      incorrect: prev.incorrect + (correct ? 0 : 1),
    }));
  };

  const handleRatingSelect = async (rating: FsrsRating, card: FsrsCard) => {
    if (!currentItem) return;

    // Calculate new card parameters based on rating
    const params = fsrs.updateParams(card, rating);
    const interval = fsrs.nextInterval(params);

    // Create updated card
    const updatedCard: FsrsCard = {
      key: currentItem.character,
      practiceType: PRACTICE_TYPE_READING,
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
      practiceType: PRACTICE_TYPE_READING,
      timestamp: Date.now(),
      duration,
      grade: rating,
      mistakes,
      deckId: deckId ? parseInt(deckId, 10) : null,
    });

    // If "Again" was selected, add to repeat queue
    if (rating === "again") {
      setRepeatQueue((prev) => [...prev, currentItem]);
    }

    // Move to next character
    const moveToNext = () => {
      setSelectedAnswer(null);
      setShowResult(false);
      setMistakes(0);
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

  const handleEndSession = () => {
    router.back();
  };

  const getOptionStyle = (option: string) => {
    if (!showResult) {
      return selectedAnswer === option ? styles.optionSelected : {};
    }

    if (option === currentItem.correctReading) {
      return styles.optionCorrect;
    }

    if (option === selectedAnswer && !isCorrect) {
      return styles.optionIncorrect;
    }

    return {};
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
          <ThemedText style={styles.progressText}>
            {currentIndex + 1} / {practiceData.length}
          </ThemedText>
        </View>
        <View style={{ width: 60 }} />
      </View>

      {/* Main Content */}
      <View style={styles.content}>
        {/* Character Display */}
        <View style={styles.characterContainer}>
          <Text style={[styles.character, { color: textColor }]}>
            {currentItem.character}
          </Text>
          <ThemedText style={styles.meaning}>
            {currentItem.meanings.join(", ")}
          </ThemedText>
        </View>

        {/* Question */}
        <ThemedText style={styles.question}>
          Select the correct reading:
        </ThemedText>

        {/* Answer Options */}
        <View style={styles.optionsContainer}>
          {currentItem.options.map((option, index) => (
            <TouchableOpacity
              key={index}
              style={[styles.optionButton, getOptionStyle(option)]}
              onPress={() => handleSelectAnswer(option)}
              disabled={showResult}
            >
              <Text
                style={[
                  styles.optionText,
                  { color: textColor },
                  showResult &&
                    option === currentItem.correctReading &&
                    styles.optionTextCorrect,
                  showResult &&
                    option === selectedAnswer &&
                    !isCorrect &&
                    styles.optionTextIncorrect,
                ]}
              >
                {option}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Result Feedback */}
        {showResult && (
          <View style={styles.resultContainer}>
            <Text
              style={[
                styles.resultText,
                isCorrect ? styles.correctText : styles.incorrectText,
              ]}
            >
              {isCorrect ? "🎉 Correct!" : "❌ Incorrect"}
            </Text>
            {!isCorrect && (
              <ThemedText style={styles.correctAnswer}>
                Correct answer: {currentItem.correctReading}
              </ThemedText>
            )}
          </View>
        )}

        {/* SRS Rating Buttons */}
        {showResult && (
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
  characterContainer: {
    alignItems: "center",
    marginBottom: 32,
  },
  character: {
    fontSize: 120,
    fontWeight: "300",
  },
  meaning: {
    fontSize: 18,
    opacity: 0.7,
    marginTop: 8,
  },
  question: {
    fontSize: 18,
    marginBottom: 24,
  },
  optionsContainer: {
    width: "100%",
    gap: 12,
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
  optionSelected: {
    borderColor: "#3B82F6",
    backgroundColor: "#EFF6FF",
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
    fontSize: 24,
  },
  optionTextCorrect: {
    color: "#22C55E",
    fontWeight: "600",
  },
  optionTextIncorrect: {
    color: "#EF4444",
  },
  resultContainer: {
    marginTop: 24,
    alignItems: "center",
  },
  resultText: {
    fontSize: 24,
    fontWeight: "600",
  },
  correctText: {
    color: "#22C55E",
  },
  incorrectText: {
    color: "#EF4444",
  },
  correctAnswer: {
    marginTop: 8,
    fontSize: 16,
    opacity: 0.7,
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
});
