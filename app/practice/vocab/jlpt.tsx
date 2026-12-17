import { useState, useEffect, useEffectEvent } from "react";
import { StyleSheet, View, Pressable, ScrollView } from "react-native";
import { Text } from "@/components/app-text";
import { useRouter, useLocalSearchParams, Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";

import { ThemedText } from "@/components/themed-text";
import { AdBanner } from "@/components/ad-banner";
import { useThemeColor } from "@/hooks/use-theme-color";
import { useResponsive } from "@/hooks/use-responsive";
import { Button, ProgressBar, SrsRatingButtons } from "@/components/ui";
import { useAppStore } from "@/store";
import { fsrs } from "@/lib/fsrs";
import {
  buildJlptQuestion,
  pickTarget,
  type JlptQuestion,
  type JlptTarget,
  type JlptWordData,
} from "@/lib/jlpt-drill";
import type { FsrsCard, FsrsRating } from "@/types";
import { DEMO_MODE, demoState } from "@/lib/demo";
import { sessionProgress } from "@/lib/session-progress";
import {
  getFsrsCard,
  upsertFsrsCard,
  addReviewHistory,
  getJlptDrillVocabIds,
  getJlptDrillWords,
  getJlptDistractors,
  getJlptKanjiLevels,
} from "@/db";

// JLPT drill has its own FSRS cards (vocab_<id>, practice type 3)
const PRACTICE_TYPE_VOCAB_JLPT = 3;
const LEVEL_SESSION_SIZE = 20;

// 漢字読み / 表記 questions for the given words. Level drills only keep
// words with a sentence, like the real test.
async function buildQuestions(
  words: JlptWordData[],
  requireSentence: boolean,
): Promise<JlptQuestion[]> {
  const kanjiLevels = await getJlptKanjiLevels();
  const targets = words
    .map((word) => ({ word, target: pickTarget(word, kanjiLevels) }))
    .filter(
      (item): item is { word: JlptWordData; target: JlptTarget } =>
        item.target !== null &&
        (!requireSentence || item.target.translation !== null),
    );
  const sessionReadings = targets.map((item) => item.target.reading);

  const questions: JlptQuestion[] = [];
  for (const { word, target } of targets) {
    const kind =
      target.translation !== null &&
      !(DEMO_MODE && demoState.jlptAutoAnswer) &&
      Math.random() < 0.5
        ? "spelling"
        : "reading";
    const distractors = await getJlptDistractors(
      word.id,
      target.word,
      target.reading,
      kind === "spelling",
    );
    const question = buildJlptQuestion({
      word,
      target,
      kind,
      distractors,
      sessionReadings,
    });
    if (question) questions.push(question);
  }
  return questions;
}

export default function VocabJlptDrillScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { jlptLevel, vocabIds } = useLocalSearchParams<{
    jlptLevel?: string;
    vocabIds?: string;
    deckId?: string;
  }>();

  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const tintColor = useThemeColor({}, "tint");
  const dividerColor = useThemeColor({}, "divider");
  const correctFill = useThemeColor({}, "tint");
  const hapticsEnabled = useAppStore((state) => state.hapticsEnabled);
  const { tabletTopPadding, tabletSpacing } = useResponsive();

  const [questions, setQuestions] = useState<JlptQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [currentCard, setCurrentCard] = useState<FsrsCard | null>(null);
  const [itemStartTime, setItemStartTime] = useState<number>(() => Date.now());
  const [repeatQueue, setRepeatQueue] = useState<JlptQuestion[]>([]);

  const current = questions[currentIndex];
  const sessionCount = sessionProgress(
    questions,
    currentIndex,
    (q) => `${q.kind}:${q.vocabId}`,
    repeatQueue,
  );

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const work = async () => {
        const level = parseInt(jlptLevel ?? "5", 10);
        const ids = vocabIds
          ? decodeURIComponent(vocabIds).split(",").map(Number)
          : await getJlptDrillVocabIds(level, LEVEL_SESSION_SIZE + 10);
        const words = await getJlptDrillWords(ids);
        const built = await buildQuestions(words, !vocabIds);
        setQuestions(
          vocabIds
            ? built.sort(() => Math.random() - 0.5)
            : built.slice(0, LEVEL_SESSION_SIZE),
        );
      };
      await work().catch((error) => {
        console.error("Failed to load JLPT drill:", error);
      });
      setLoading(false);
    };
    load();
  }, [jlptLevel, vocabIds]);

  useEffect(() => {
    if (!current) return;
    getFsrsCard(`vocab_${current.vocabId}`, PRACTICE_TYPE_VOCAB_JLPT).then(
      (card) => {
        setCurrentCard(card);
        setItemStartTime(Date.now());
      },
    );
  }, [currentIndex, current]);

  const handleSelect = (option: string) => {
    if (selectedAnswer) return;
    setSelectedAnswer(option);
    if (hapticsEnabled) {
      Haptics.notificationAsync(
        option === current.answer
          ? Haptics.NotificationFeedbackType.Success
          : Haptics.NotificationFeedbackType.Error,
      );
    }
  };

  // Demo mode (store video): pick the right answer after a beat.
  const demoAnswer = useEffectEvent((answer: string) => handleSelect(answer));
  useEffect(() => {
    if (!DEMO_MODE || !demoState.jlptAutoAnswer || !current || selectedAnswer)
      return;
    const timer = setTimeout(() => demoAnswer(current.answer), 1800);
    return () => clearTimeout(timer);
  }, [current, selectedAnswer]);

  const handleRatingSelect = async (rating: FsrsRating, card: FsrsCard) => {
    if (!current) return;
    const key = `vocab_${current.vocabId}`;
    // Save card and review history together (one round trip, not two)
    await Promise.all([
      upsertFsrsCard({
        ...fsrs.schedule(card, rating),
        key,
        practiceType: PRACTICE_TYPE_VOCAB_JLPT,
      }),
      addReviewHistory({
        key,
        practiceType: PRACTICE_TYPE_VOCAB_JLPT,
        timestamp: Date.now(),
        duration: Date.now() - itemStartTime,
        grade: rating,
        mistakes: selectedAnswer === current.answer ? 0 : 1,
        deckId: null,
      }),
    ]);

    // "Again" comes back at the end of the session
    const queue = rating === "again" ? [...repeatQueue, current] : repeatQueue;
    setSelectedAnswer(null);
    if (currentIndex < questions.length - 1) {
      setRepeatQueue(queue);
      setCurrentIndex((prev) => prev + 1);
    } else if (queue.length > 0) {
      setQuestions((prev) => [...prev, queue[0]]);
      setRepeatQueue(queue.slice(1));
      setCurrentIndex((prev) => prev + 1);
    } else {
      router.back();
    }
  };

  if (loading || !current) {
    return (
      <SafeAreaView
        style={[
          styles.container,
          styles.centered,
          { backgroundColor, paddingTop: tabletTopPadding },
        ]}
      >
        <Stack.Screen options={{ headerShown: false }} />
        <ThemedText>
          {loading ? t("common.loading") : t("practice.jlptNoQuestions")}
        </ThemedText>
        {!loading && (
          <Button
            title={t("common.back")}
            onPress={() => router.back()}
            variant="outline"
            size="medium"
            style={{ marginTop: 16 }}
          />
        )}
      </SafeAreaView>
    );
  }

  const isSpelling = current.kind === "spelling";
  const hasSentence = current.translation !== null;
  const underlined = isSpelling ? current.reading : current.word;

  const optionColors = (option: string) => {
    if (!selectedAnswer) return { borderColor: dividerColor };
    if (option === current.answer) {
      return { borderColor: correctFill, backgroundColor: correctFill };
    }
    if (option === selectedAnswer) {
      return { borderColor: "#EF4444", backgroundColor: "#EF4444" };
    }
    return { borderColor: dividerColor, opacity: 0.6 };
  };

  return (
    <SafeAreaView
      style={[
        styles.container,
        { backgroundColor, paddingTop: tabletTopPadding },
      ]}
    >
      <Stack.Screen options={{ headerShown: false }} />

      <View style={styles.header}>
        <Button
          title={t("common.close")}
          onPress={() => router.back()}
          variant="ghost"
          size="small"
        />
        <View style={styles.progressContainer}>
          <ProgressBar
            progress={
              sessionCount.total > 0
                ? sessionCount.done / sessionCount.total
                : 0
            }
            height={6}
          />
        </View>
        <ThemedText style={styles.progressText}>
          {sessionCount.done} / {sessionCount.total}
        </ThemedText>
      </View>

      <ScrollView
        style={styles.content}
        contentContainerStyle={[
          styles.contentInner,
          { paddingBottom: 16 + tabletSpacing },
        ]}
      >
        <Text style={[styles.kindLabel, { color: tintColor }]}>
          {isSpelling ? "表記" : "漢字読み"}
          {jlptLevel ? ` · N${jlptLevel}` : ""}
        </Text>
        <ThemedText style={styles.instruction}>
          {t(
            isSpelling
              ? "practice.jlptSpellingPrompt"
              : "practice.jlptReadingPrompt",
          )}
        </ThemedText>

        <Text
          style={[
            hasSentence ? styles.sentence : styles.bareWord,
            { color: textColor },
          ]}
        >
          {current.before}
          <Text style={styles.underlined}>{underlined}</Text>
          {current.after}
        </Text>

        {selectedAnswer && (
          <View style={styles.feedback}>
            <ThemedText style={styles.answerLine}>
              {current.word}（{current.reading}）
            </ThemedText>
            {current.translation && (
              <ThemedText style={styles.translation}>
                {current.translation}
              </ThemedText>
            )}
          </View>
        )}

        <View style={styles.options}>
          {current.options.map((option, index) => {
            const picked = selectedAnswer !== null;
            const highlighted =
              picked &&
              (option === current.answer || option === selectedAnswer);
            return (
              <Pressable
                key={option}
                style={({ pressed }) => [
                  styles.option,
                  optionColors(option),
                  pressed && { opacity: 0.7 },
                ]}
                onPress={() => handleSelect(option)}
                disabled={picked}
              >
                <Text
                  style={[
                    styles.optionNumber,
                    { color: highlighted ? "#FFFFFF" : textColor },
                  ]}
                >
                  {index + 1}
                </Text>
                <Text
                  style={[
                    styles.optionText,
                    { color: highlighted ? "#FFFFFF" : textColor },
                  ]}
                >
                  {option}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {selectedAnswer && (
          <SrsRatingButtons
            character={`vocab_${current.vocabId}`}
            practiceType={PRACTICE_TYPE_VOCAB_JLPT}
            onRatingSelect={handleRatingSelect}
            card={currentCard}
            showExample={false}
          />
        )}
      </ScrollView>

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
  },
  contentInner: {
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 16,
  },
  kindLabel: {
    fontSize: 14,
    fontWeight: "600",
  },
  instruction: {
    fontSize: 15,
    opacity: 0.8,
  },
  sentence: {
    fontSize: 24,
    lineHeight: 40,
  },
  bareWord: {
    fontSize: 44,
    textAlign: "center",
    paddingVertical: 16,
  },
  underlined: {
    textDecorationLine: "underline",
  },
  feedback: {
    gap: 4,
  },
  answerLine: {
    fontSize: 18,
    fontWeight: "600",
  },
  translation: {
    fontSize: 15,
    opacity: 0.75,
  },
  options: {
    gap: 10,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  optionNumber: {
    fontSize: 15,
    opacity: 0.6,
    width: 16,
  },
  optionText: {
    fontSize: 22,
  },
  // Keep clear of the answer/rating buttons so fast taps don't hit the ad.
  adBanner: {
    marginTop: 16,
    paddingBottom: 4,
  },
});
