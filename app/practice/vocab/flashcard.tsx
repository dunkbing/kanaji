import { useState, useEffect } from "react";
import { StyleSheet, View, Pressable, ScrollView } from "react-native";
import { Text } from "@/components/app-text";
import { useRouter, useLocalSearchParams, Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { AdBanner } from "@/components/ad-banner";
import { useThemeColor } from "@/hooks/use-theme-color";
import { useResponsive } from "@/hooks/use-responsive";
import {
  Button,
  ProgressBar,
  SpeakButton,
  SrsRatingButtons,
} from "@/components/ui";
import { fsrs } from "@/lib/fsrs";
import { sessionProgress } from "@/lib/session-progress";
import type { FsrsCard, FsrsRating } from "@/types";
import {
  getFsrsCard,
  upsertFsrsCard,
  addReviewHistory,
  getRandomVocab,
  getVocabByJlptLevel,
  getVocabByIds,
  type VocabWord,
  type FuriganaSegment,
} from "@/db";

// Practice type constant for vocabulary flashcard
const PRACTICE_TYPE_VOCAB_FLASHCARD = 2;

interface FlashcardItem {
  vocab: VocabWord;
}

// Furigana display component
function FuriganaDisplay({
  segments,
  textSize = 48,
  annotationSize = 14,
}: {
  segments: FuriganaSegment[];
  textSize?: number;
  annotationSize?: number;
}) {
  const textColor = useThemeColor({}, "text");

  if (segments.length === 0) {
    return null;
  }

  return (
    <View style={styles.furiganaContainer}>
      {segments.map((segment, index) => (
        <View key={`${segment.text}-${index}`} style={styles.furiganaSegment}>
          {segment.annotation && (
            <Text
              style={[
                styles.furiganaAnnotation,
                { color: textColor, fontSize: annotationSize },
              ]}
            >
              {segment.annotation}
            </Text>
          )}
          <Text
            style={[
              styles.furiganaText,
              { color: textColor, fontSize: textSize },
            ]}
          >
            {segment.text}
          </Text>
        </View>
      ))}
    </View>
  );
}

export default function VocabFlashcardScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { jlptLevel, vocabIds, deckId } = useLocalSearchParams<{
    jlptLevel?: string;
    vocabIds?: string;
    deckId?: string;
  }>();

  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const borderColor = useThemeColor({}, "divider");
  const { tabletTopPadding, tabletSpacing } = useResponsive();

  const [practiceData, setPracticeData] = useState<FlashcardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [currentCard, setCurrentCard] = useState<FsrsCard | null>(null);
  const [itemStartTime, setItemStartTime] = useState<number>(() => Date.now());
  const [repeatQueue, setRepeatQueue] = useState<FlashcardItem[]>([]);

  const currentItem = practiceData[currentIndex];

  useEffect(() => {
    const loadPracticeData = async () => {
      setLoading(true);
      const work = async () => {
        let vocabList: VocabWord[];

        if (vocabIds) {
          const ids = decodeURIComponent(vocabIds).split(",").map(Number);
          vocabList = await getVocabByIds(ids);
        } else if (jlptLevel) {
          vocabList = await getVocabByJlptLevel(parseInt(jlptLevel, 10), 20);
        } else {
          vocabList = await getRandomVocab(20);
        }

        // Shuffle the list
        vocabList = vocabList.sort(() => Math.random() - 0.5);

        const items: FlashcardItem[] = vocabList.map((vocab) => ({ vocab }));
        setPracticeData(items);
      };
      await work().catch((error) => {
        console.error("Failed to load vocab flashcard data:", error);
      });
      setLoading(false);
    };

    loadPracticeData();
  }, [jlptLevel, vocabIds]);

  useEffect(() => {
    const loadCard = async () => {
      if (currentItem) {
        const card = await getFsrsCard(
          `vocab_${currentItem.vocab.id}`,
          PRACTICE_TYPE_VOCAB_FLASHCARD,
        );
        setCurrentCard(card);
        setItemStartTime(Date.now());
        setShowAnswer(false);
      }
    };
    loadCard();
  }, [currentIndex, currentItem]);

  const sessionCount = sessionProgress(
    practiceData,
    currentIndex,
    (item) => item.vocab.id,
    repeatQueue,
  );
  const progress =
    sessionCount.total > 0 ? sessionCount.done / sessionCount.total : 0;

  const handleShowAnswer = () => {
    setShowAnswer(true);
  };

  const handleRatingSelect = async (rating: FsrsRating, card: FsrsCard) => {
    if (!currentItem) return;

    const updatedCard: FsrsCard = {
      ...fsrs.schedule(card, rating),
      key: `vocab_${currentItem.vocab.id}`,
      practiceType: PRACTICE_TYPE_VOCAB_FLASHCARD,
    };

    const duration = Date.now() - itemStartTime;

    // Save card and review history together (one round trip, not two)
    await Promise.all([
      upsertFsrsCard(updatedCard),
      addReviewHistory({
        key: `vocab_${currentItem.vocab.id}`,
        practiceType: PRACTICE_TYPE_VOCAB_FLASHCARD,
        timestamp: Date.now(),
        duration,
        grade: rating,
        mistakes: 0,
        deckId: deckId ? parseInt(deckId, 10) : null,
      }),
    ]);

    if (rating === "again") {
      setRepeatQueue((prev) => [...prev, currentItem]);
    }

    const moveToNext = () => {
      setShowAnswer(false);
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

  const getMeanings = () => {
    if (!currentItem) return [];
    return currentItem.vocab.meaningsLocal.length > 0
      ? currentItem.vocab.meaningsLocal
      : currentItem.vocab.meanings;
  };

  const getReading = () => {
    if (!currentItem) return "";
    return (
      currentItem.vocab.kanaExpression ||
      currentItem.vocab.furigana.map((f) => f.annotation || f.text).join("")
    );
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
        <Stack.Screen options={{ title: t("practice.vocab") }} />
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

  const meanings = getMeanings();
  const reading = getReading();
  const expression =
    currentItem.vocab.expression || currentItem.vocab.kanaExpression;

  return (
    <SafeAreaView
      style={[
        styles.container,
        { backgroundColor, paddingTop: tabletTopPadding },
      ]}
    >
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
        {/* Word Display */}
        <View
          style={[styles.wordContainer, { marginBottom: 24 + tabletSpacing }]}
        >
          {currentItem.vocab.furigana.length > 0 && showAnswer ? (
            <FuriganaDisplay
              segments={currentItem.vocab.furigana}
              textSize={56}
              annotationSize={16}
            />
          ) : (
            <Text style={[styles.wordText, { color: textColor }]}>
              {expression}
            </Text>
          )}
        </View>

        {/* Answer Section */}
        {showAnswer && (
          <View style={styles.answerSection}>
            {/* Reading (if different from expression) */}
            <View style={styles.readingRow}>
              {Boolean(reading) && reading !== expression && (
                <ThemedText style={styles.readingText}>{reading}</ThemedText>
              )}
              <SpeakButton text={reading || expression} />
            </View>

            {/* Meanings */}
            <View
              style={[styles.meaningsContainer, { marginTop: tabletSpacing }]}
            >
              {meanings.slice(0, 5).map((meaning, index) => (
                <ThemedText
                  key={`${meaning}-${index}`}
                  style={styles.meaningText}
                >
                  {index + 1}. {meaning}
                </ThemedText>
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      {/* Bottom Section */}
      <View style={[styles.footer, { borderTopColor: borderColor }]}>
        {!showAnswer ? (
          <Pressable
            style={({ pressed }) => [
              styles.showAnswerButton,
              pressed && { opacity: 0.7 },
            ]}
            onPress={handleShowAnswer}
          >
            <ThemedText style={styles.showAnswerText}>
              {t("practice.iDontKnow")}
            </ThemedText>
          </Pressable>
        ) : (
          <View style={styles.srsContainer}>
            <SrsRatingButtons
              character={`vocab_${currentItem.vocab.id}`}
              practiceType={PRACTICE_TYPE_VOCAB_FLASHCARD}
              onRatingSelect={handleRatingSelect}
              card={currentCard}
            />
          </View>
        )}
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
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 40,
    paddingBottom: 20,
    alignItems: "center",
  },
  wordContainer: {
    alignItems: "center",
    marginBottom: 24,
  },
  wordText: {
    fontSize: 56,
    fontWeight: "300",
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
    marginBottom: 4,
  },
  furiganaText: {
    fontWeight: "300",
  },
  answerSection: {
    alignItems: "center",
    width: "100%",
  },
  readingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 16,
  },
  readingText: {
    fontSize: 20,
    opacity: 0.7,
  },
  meaningsContainer: {
    width: "100%",
    paddingHorizontal: 20,
  },
  meaningText: {
    fontSize: 18,
    lineHeight: 28,
    marginBottom: 4,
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
  // Keep clear of the answer/rating buttons so fast taps don't hit the ad.
  adBanner: {
    marginTop: 16,
    paddingBottom: 4,
  },
});
