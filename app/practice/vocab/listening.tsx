import { useState, useEffect, useEffectEvent } from "react";
import { StyleSheet, View, Pressable } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter, useLocalSearchParams, Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import * as Speech from "expo-speech";
import { SPEECH_LANGUAGE, checkJapaneseVoice } from "@/hooks/use-speech";

import { ThemedText } from "@/components/themed-text";
import { AdBanner } from "@/components/ad-banner";
import { useThemeColor } from "@/hooks/use-theme-color";
import { useResponsive } from "@/hooks/use-responsive";
import { Button, Card, SrsRatingButtons } from "@/components/ui";
import { useAppStore } from "@/store";
import { fsrs } from "@/lib/fsrs";
import { DEMO_MODE, demoState } from "@/lib/demo";
import { pickListeningOptions, shownText } from "@/lib/listening";
import { sessionProgress } from "@/lib/session-progress";
import type { FsrsCard, FsrsRating } from "@/types";
import {
  getFsrsCard,
  upsertFsrsCard,
  addReviewHistory,
  getVocabByJlptLevel,
  getVocabByIds,
  type VocabWord,
} from "@/db";

// Practice type for vocabulary listening (own SRS track)
const PRACTICE_TYPE_VOCAB_LISTENING = 4;

interface ListeningItem {
  vocab: VocabWord;
  options: VocabWord[];
}

const meaningOf = (vocab: VocabWord) =>
  (vocab.meaningsLocal.length > 0 ? vocab.meaningsLocal : vocab.meanings)
    .slice(0, 3)
    .join(", ");

// The kana reading: the voice can misread kanji
const speak = (vocab: VocabWord, slow = false) => {
  Speech.stop().catch(() => {});
  void checkJapaneseVoice();
  Speech.speak(vocab.kanaExpression, {
    language: SPEECH_LANGUAGE,
    rate: slow ? 0.55 : 0.95,
    useApplicationAudioSession: false,
  });
};

export default function VocabListeningPracticeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { jlptLevel, vocabIds } = useLocalSearchParams<{
    jlptLevel?: string;
    vocabIds?: string;
  }>();

  const backgroundColor = useThemeColor({}, "background");
  const mutedColor = useThemeColor({}, "muted");
  const sunken = useThemeColor({}, "cardBackground");
  const tintColor = useThemeColor({}, "tint");
  const accentSoft = useThemeColor({}, "accentSoft");
  const accentText = useThemeColor({}, "accentText");
  const correctColor = useThemeColor({}, "tabIconSelected");
  const wrongColor = useThemeColor({}, "srsDue");
  const hapticsEnabled = useAppStore((state) => state.hapticsEnabled);
  const { tabletTopPadding } = useResponsive();

  const [items, setItems] = useState<ListeningItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [currentCard, setCurrentCard] = useState<FsrsCard | null>(null);
  const [itemStartTime, setItemStartTime] = useState(() => Date.now());
  const [repeatQueue, setRepeatQueue] = useState<ListeningItem[]>([]);

  const currentItem = items[currentIndex];
  const answered = selected !== null;
  const correct = answered && selected === currentItem?.vocab.id;

  useEffect(() => {
    const load = async () => {
      const shuffle = <T,>(list: T[]) => list.sort(() => Math.random() - 0.5);
      // Wrong options are JLPT words (common ones), not random dictionary entries
      const level = jlptLevel ? parseInt(jlptLevel, 10) : null;
      const common = shuffle(
        level
          ? await getVocabByJlptLevel(level, 300)
          : [
              ...(await getVocabByJlptLevel(5, 150)),
              ...(await getVocabByJlptLevel(4, 150)),
            ],
      ).filter((w) => w.kanaExpression);
      const words = shuffle(
        vocabIds
          ? await getVocabByIds(
              decodeURIComponent(vocabIds).split(",").map(Number),
            )
          : common.slice(0, 20),
      ).filter((w) => w.kanaExpression);
      const pool = [...words, ...common];
      setItems(
        words
          .map((vocab) => ({
            vocab,
            options: pickListeningOptions(vocab, pool),
          }))
          .filter((item) => item.options.length >= 2),
      );
    };
    load()
      .catch((error) =>
        console.error("Failed to load listening practice:", error),
      )
      .finally(() => setLoading(false));
  }, [jlptLevel, vocabIds]);

  // New question: load its card and play the word
  useEffect(() => {
    if (!currentItem) return;
    speak(currentItem.vocab);
    getFsrsCard(
      `vocab_${currentItem.vocab.id}`,
      PRACTICE_TYPE_VOCAB_LISTENING,
    ).then((card) => {
      setCurrentCard(card);
      setItemStartTime(Date.now());
    });
  }, [currentIndex, currentItem]);

  useEffect(() => () => void Speech.stop().catch(() => {}), []);

  const handleSelect = (vocab: VocabWord) => {
    if (answered || !currentItem) return;
    setSelected(vocab.id);
    const right = vocab.id === currentItem.vocab.id;
    if (hapticsEnabled) {
      Haptics.notificationAsync(
        right
          ? Haptics.NotificationFeedbackType.Success
          : Haptics.NotificationFeedbackType.Error,
      );
    }
  };

  // Store screenshots: answer by itself
  const demoAnswer = useEffectEvent((vocab: VocabWord) => handleSelect(vocab));
  useEffect(() => {
    if (
      !DEMO_MODE ||
      !demoState.jlptAutoAnswer ||
      !currentItem ||
      selected !== null
    )
      return;
    const timer = setTimeout(() => demoAnswer(currentItem.vocab), 1800);
    return () => clearTimeout(timer);
  }, [currentItem, selected]);

  const handleRatingSelect = async (rating: FsrsRating, card: FsrsCard) => {
    if (!currentItem) return;
    const key = `vocab_${currentItem.vocab.id}`;
    await Promise.all([
      upsertFsrsCard({
        ...fsrs.schedule(card, rating),
        key,
        practiceType: PRACTICE_TYPE_VOCAB_LISTENING,
      }),
      addReviewHistory({
        key,
        practiceType: PRACTICE_TYPE_VOCAB_LISTENING,
        timestamp: Date.now(),
        duration: Date.now() - itemStartTime,
        grade: rating,
        mistakes: correct ? 0 : 1,
        deckId: null,
      }),
    ]);

    // "Again" comes back at the end of the session
    const queue =
      rating === "again" ? [...repeatQueue, currentItem] : repeatQueue;
    setSelected(null);
    if (currentIndex < items.length - 1) {
      setRepeatQueue(queue);
      setCurrentIndex((i) => i + 1);
    } else if (queue.length > 0) {
      setItems((prev) => [...prev, queue[0]]);
      setRepeatQueue(queue.slice(1));
      setCurrentIndex((i) => i + 1);
    } else {
      router.back();
    }
  };

  if (loading || !currentItem) {
    return (
      <SafeAreaView
        style={[
          styles.container,
          styles.centered,
          { backgroundColor, paddingTop: tabletTopPadding },
        ]}
      >
        <Stack.Screen options={{ title: t("practice.listening") }} />
        <ThemedText>
          {loading ? t("common.loading") : t("search.noResults")}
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

  const sessionCount = sessionProgress(
    items,
    currentIndex,
    (item) => item.vocab.id,
    repeatQueue,
  );
  const progress =
    sessionCount.total > 0 ? sessionCount.done / sessionCount.total : 0;

  return (
    <SafeAreaView
      style={[
        styles.container,
        { backgroundColor, paddingTop: tabletTopPadding },
      ]}
    >
      <Stack.Screen
        options={{ title: t("practice.listening"), headerShown: false }}
      />

      {/* Header: close, session progress, count */}
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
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
        <View style={[styles.progressTrack, { backgroundColor: sunken }]}>
          <View style={{ flex: progress, backgroundColor: tintColor }} />
          <View style={{ flex: 1 - progress }} />
        </View>
        <ThemedText style={styles.progressText}>
          {sessionCount.done} / {sessionCount.total}
        </ThemedText>
      </View>

      <View style={styles.content}>
        <ThemedText style={[styles.prompt, { color: mutedColor }]}>
          {t("practice.listeningPrompt")}
        </ThemedText>

        {/* Play, and play slowly */}
        <View style={styles.players}>
          <Pressable
            onPress={() => speak(currentItem.vocab)}
            accessibilityRole="button"
            accessibilityLabel={t("common.listen")}
            style={({ pressed }) => [
              styles.play,
              { backgroundColor: tintColor },
              pressed && { transform: [{ scale: 0.96 }] },
            ]}
          >
            <Ionicons name="volume-high" size={44} color="#FFFFFF" />
          </Pressable>
          <Pressable
            onPress={() => speak(currentItem.vocab, true)}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.slow,
              { backgroundColor: accentSoft },
              pressed && { opacity: 0.7 },
            ]}
          >
            <Ionicons name="speedometer-outline" size={16} color={accentText} />
            <ThemedText style={[styles.slowText, { color: accentText }]}>
              {t("practice.playSlow")}
            </ThemedText>
          </Pressable>
        </View>

        {/* After answering: the word, its reading and meaning */}
        <View style={styles.answer}>
          {answered && (
            <>
              <ThemedText style={styles.answerReading}>
                {currentItem.vocab.kanaExpression}
              </ThemedText>
              <ThemedText
                style={[styles.answerMeaning, { color: mutedColor }]}
                numberOfLines={2}
              >
                {meaningOf(currentItem.vocab)}
              </ThemedText>
            </>
          )}
        </View>

        <View style={styles.options}>
          {currentItem.options.map((option) => {
            const isAnswer = option.id === currentItem.vocab.id;
            const isPicked = option.id === selected;
            const border =
              answered && isAnswer
                ? correctColor
                : answered && isPicked
                  ? wrongColor
                  : "transparent";
            return (
              <Pressable
                key={option.id}
                onPress={() => handleSelect(option)}
                disabled={answered}
                style={({ pressed }) => [
                  pressed && { opacity: 0.8 },
                  styles.optionWrap,
                ]}
              >
                <Card
                  style={[
                    styles.option,
                    {
                      borderColor: border,
                      borderWidth: answered && (isAnswer || isPicked) ? 2 : 1,
                    },
                  ]}
                >
                  <ThemedText
                    style={styles.optionText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {shownText(option)}
                  </ThemedText>
                  {answered && option.expression && (
                    <ThemedText
                      style={[styles.optionReading, { color: mutedColor }]}
                      numberOfLines={1}
                    >
                      {option.kanaExpression}
                    </ThemedText>
                  )}
                  {answered && (isAnswer || isPicked) && (
                    <Ionicons
                      name={isAnswer ? "checkmark-circle" : "close-circle"}
                      size={20}
                      color={isAnswer ? correctColor : wrongColor}
                      style={styles.optionMark}
                    />
                  )}
                </Card>
              </Pressable>
            );
          })}
        </View>

        {answered && (
          <View style={styles.rating}>
            <SrsRatingButtons
              character={`vocab_${currentItem.vocab.id}`}
              practiceType={PRACTICE_TYPE_VOCAB_LISTENING}
              onRatingSelect={handleRatingSelect}
              card={currentCard}
            />
          </View>
        )}
      </View>

      <AdBanner style={styles.adBanner} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { justifyContent: "center", alignItems: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  closeButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  progressTrack: {
    flex: 1,
    flexDirection: "row",
    height: 6,
    borderRadius: 3,
    overflow: "hidden",
    marginHorizontal: 12,
  },
  progressText: {
    fontSize: 13,
    fontWeight: "700",
    opacity: 0.7,
    minWidth: 44,
    textAlign: "right",
  },
  content: { flex: 1, paddingHorizontal: 20, paddingTop: 16 },
  prompt: { textAlign: "center", fontSize: 15, fontWeight: "700" },
  players: { alignItems: "center", gap: 14, marginTop: 24 },
  play: {
    width: 112,
    height: 112,
    borderRadius: 56,
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0px 4px 0px rgba(0, 0, 0, 0.22)",
  },
  slow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 16,
  },
  slowText: { fontSize: 14, fontWeight: "700" },
  answer: {
    minHeight: 72,
    alignItems: "center",
    justifyContent: "center",
    marginVertical: 12,
  },
  answerReading: { fontSize: 22, lineHeight: 30, fontWeight: "600" },
  answerMeaning: { fontSize: 15, textAlign: "center", marginTop: 2 },
  options: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 12,
  },
  optionWrap: { width: "48%" },
  option: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 84,
    paddingVertical: 12,
  },
  optionText: { fontSize: 26, lineHeight: 34, fontWeight: "600" },
  optionReading: { fontSize: 13, lineHeight: 18 },
  optionMark: { position: "absolute", top: 6, right: 6 },
  rating: { marginTop: 16 },
  adBanner: { marginTop: 12, paddingBottom: 4 },
});
