import { useState, useEffect } from "react";
import {
  StyleSheet,
  View,
  Pressable,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { Text, TextInput } from "@/components/app-text";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter, useLocalSearchParams, Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import * as wanakana from "wanakana";

import { ThemedText } from "@/components/themed-text";
import { AdBanner } from "@/components/ad-banner";
import { ReadingMistakeHelp } from "@/components/reading-mistake-help";
import { useThemeColor } from "@/hooks/use-theme-color";
import { useResponsive } from "@/hooks/use-responsive";
import { Button, ProgressBar, SrsRatingButtons } from "@/components/ui";
import { useAppStore } from "@/store";
import { fsrs } from "@/lib/fsrs";
import {
  isCorrectReading,
  normalizeTypedReading,
  pickReadingOptions,
} from "@/lib/reading-options";
import {
  LeaveLessonSheet,
  useLeaveLesson,
} from "@/components/leave-lesson-sheet";
import { sessionItems, sessionProgress } from "@/lib/session-progress";
import type { FsrsCard, FsrsRating } from "@/types";
import {
  getFsrsCard,
  upsertFsrsCard,
  addReviewHistory,
  getRandomVocab,
  getVocabByJlptLevel,
  getVocabByIds,
  getKanjiWordReadings,
  getRandomReadings,
  type VocabWord,
  type FuriganaSegment,
} from "@/db";

// Practice type constant for vocabulary reading
const PRACTICE_TYPE_VOCAB_READING = 1;

// Generate random kana options
function generateKanaOptions(
  correctAnswer: string,
  isKatakanaWord: boolean,
): string[] {
  const hiragana =
    "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん";
  const katakana =
    "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン";
  const kanaSet = isKatakanaWord ? katakana : hiragana;

  const options = new Set<string>([correctAnswer]);

  while (options.size < 8) {
    const randomIndex = Math.floor(Math.random() * kanaSet.length);
    options.add(kanaSet[randomIndex]);
  }

  return Array.from(options).sort(() => Math.random() - 0.5);
}

interface VocabPracticeItem {
  vocab: VocabWord;
  targetIndex: number; // Index of the character/segment being tested
  correctAnswer: string; // The correct reading/character
  options: string[];
  isKanaOnly: boolean;
  displaySegments: { text: string; isTarget: boolean; annotation?: string }[];
}

function prepareVocabItem(vocab: VocabWord): VocabPracticeItem | null {
  const expression = vocab.expression || vocab.kanaExpression;
  if (!expression) return null;

  // Check if it's kana-only
  const chars = [...expression];
  const hasKanji = chars.some((c) => wanakana.isKanji(c));
  const isKanaOnly = !hasKanji;

  if (isKanaOnly) {
    // For kana-only words, hide one random character
    if (chars.length === 0) return null;

    const targetIndex = Math.floor(Math.random() * chars.length);
    const targetChar = chars[targetIndex];
    const isKatakanaWord = wanakana.isKatakana(targetChar);

    const displaySegments = chars.map((char, idx) => ({
      text: idx === targetIndex ? "○" : char,
      isTarget: idx === targetIndex,
    }));

    return {
      vocab,
      targetIndex,
      correctAnswer: targetChar,
      options: generateKanaOptions(targetChar, isKatakanaWord),
      isKanaOnly: true,
      displaySegments,
    };
  } else {
    // For words with kanji, find a kanji character to test
    // Use furigana segments if available
    if (vocab.furigana.length > 0) {
      // Find segments that have annotations (kanji with readings)
      const kanjiSegments: { index: number; segment: FuriganaSegment }[] = [];
      vocab.furigana.forEach((segment, index) => {
        if (segment.annotation && segment.text) {
          kanjiSegments.push({ index, segment });
        }
      });

      if (kanjiSegments.length > 0) {
        // Pick a random kanji segment
        const randomPick =
          kanjiSegments[Math.floor(Math.random() * kanjiSegments.length)];
        const targetSegment = randomPick.segment;
        const correctAnswer = targetSegment.annotation!;

        // Generate options based on the reading
        const options = generateKanaOptions(correctAnswer, false);

        const displaySegments = vocab.furigana.map((segment, idx) => ({
          text: segment.text,
          isTarget: idx === randomPick.index,
          annotation: segment.annotation,
        }));

        return {
          vocab,
          targetIndex: randomPick.index,
          correctAnswer,
          options,
          isKanaOnly: false,
          displaySegments,
        };
      }
    }

    // Fallback: find first kanji in expression
    const kanjiIndex = chars.findIndex((c) => wanakana.isKanji(c));
    if (kanjiIndex === -1) return null;

    // Use kanaExpression to get the reading
    const kanaChars = [...vocab.kanaExpression];
    const correctAnswer = kanaChars[kanjiIndex] || vocab.kanaExpression[0];

    const displaySegments = chars.map((char, idx) => ({
      text: char,
      isTarget: idx === kanjiIndex,
    }));

    return {
      vocab,
      targetIndex: kanjiIndex,
      correctAnswer,
      options: generateKanaOptions(correctAnswer, false),
      isKanaOnly: false,
      displaySegments,
    };
  }
}

const targetText = (item: VocabPracticeItem) =>
  item.displaySegments[item.targetIndex]?.text ?? "";

// Kanji questions get real readings as wrong options instead of random kana
async function withReadingOptions(
  items: VocabPracticeItem[],
): Promise<VocabPracticeItem[]> {
  const kanjiItems = items.filter(
    (item) =>
      !item.isKanaOnly && item.displaySegments[item.targetIndex]?.annotation,
  );
  const singleKanji = [
    ...new Set(
      kanjiItems.map(targetText).filter((text) => [...text].length === 1),
    ),
  ];
  const ownReadings = await getKanjiWordReadings(singleKanji);
  const sessionReadings = kanjiItems.map((item) => item.correctAnswer);
  const lengths = [
    ...new Set(kanjiItems.map((item) => [...item.correctAnswer].length)),
  ];
  const randomReadings = new Map(
    await Promise.all(
      lengths.map(
        async (length) =>
          [length, await getRandomReadings(length, 12)] as const,
      ),
    ),
  );

  return items.map((item) => {
    if (!kanjiItems.includes(item)) return item;
    const options = pickReadingOptions({
      correct: item.correctAnswer,
      ownReadings: ownReadings.get(targetText(item)) ?? [],
      sessionReadings,
      randomReadings: randomReadings.get([...item.correctAnswer].length) ?? [],
    });
    // Too few real readings (e.g. a rare long reading): keep the kana options
    return options.length >= 4 ? { ...item, options } : item;
  });
}

export default function VocabReadingPracticeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { jlptLevel, vocabIds } = useLocalSearchParams<{
    jlptLevel?: string;
    vocabIds?: string;
    deckId?: string;
  }>();

  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const hapticsEnabled = useAppStore((state) => state.hapticsEnabled);
  const typedAnswers = useAppStore((state) => state.typedReadingAnswers);
  const setTypedAnswers = useAppStore((state) => state.setTypedReadingAnswers);
  const dividerColor = useThemeColor({}, "divider");
  const correctFill = useThemeColor({}, "tint");
  const correctColor = useThemeColor({}, "tabIconSelected");
  const { tabletTopPadding, tabletSpacing, isLandscapePhone } = useResponsive();

  const [practiceData, setPracticeData] = useState<VocabPracticeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [typedAnswer, setTypedAnswer] = useState("");
  const [currentCard, setCurrentCard] = useState<FsrsCard | null>(null);
  const [itemStartTime, setItemStartTime] = useState<number>(() => Date.now());
  const [mistakes, setMistakes] = useState(0);
  const [repeatQueue, setRepeatQueue] = useState<VocabPracticeItem[]>([]);
  const [sessionStartTime] = useState(() => Date.now());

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

        // Shuffle and prepare items
        vocabList = vocabList.sort(() => Math.random() - 0.5);

        const items: VocabPracticeItem[] = [];
        for (const vocab of vocabList) {
          const item = prepareVocabItem(vocab);
          if (item) {
            items.push(item);
          }
        }

        setPracticeData(await withReadingOptions(items));
      };
      await work().catch((error) => {
        console.error("Failed to load vocab practice data:", error);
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
          PRACTICE_TYPE_VOCAB_READING,
        );
        setCurrentCard(card);
        setItemStartTime(Date.now());
        setMistakes(0);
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
  const leaveLesson = useLeaveLesson(currentIndex > 0);
  const progress =
    sessionCount.total > 0 ? sessionCount.done / sessionCount.total : 0;

  const handleSelectAnswer = (answer: string) => {
    if (selectedAnswer) return;

    setSelectedAnswer(answer);
    const correct = isCorrectReading(answer, currentItem.correctAnswer);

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
  };

  const submitTypedAnswer = () => {
    const answer = normalizeTypedReading(typedAnswer);
    if (!answer) return;
    Keyboard.dismiss();
    handleSelectAnswer(answer);
  };

  const handleRatingSelect = async (rating: FsrsRating, card: FsrsCard) => {
    if (!currentItem) return;

    const updatedCard: FsrsCard = {
      ...fsrs.schedule(card, rating),
      key: `vocab_${currentItem.vocab.id}`,
      practiceType: PRACTICE_TYPE_VOCAB_READING,
    };

    const duration = Date.now() - itemStartTime;

    // Save card and review history together (one round trip, not two)
    await Promise.all([
      upsertFsrsCard(updatedCard),
      addReviewHistory({
        key: `vocab_${currentItem.vocab.id}`,
        practiceType: PRACTICE_TYPE_VOCAB_READING,
        timestamp: Date.now(),
        duration,
        grade: rating,
        mistakes,
        deckId: null,
      }),
    ]);

    if (rating === "again") {
      setRepeatQueue((prev) => [...prev, currentItem]);
    }

    const moveToNext = () => {
      setSelectedAnswer(null);
      setTypedAnswer("");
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

  const handleEndSession = leaveLesson.requestLeave;

  const getMeaning = () => {
    if (!currentItem) return "";
    const meanings =
      currentItem.vocab.meaningsLocal.length > 0
        ? currentItem.vocab.meaningsLocal
        : currentItem.vocab.meanings;
    return meanings.slice(0, 3).join(", ");
  };

  // A wrong pick on a single-kanji question can be explained ("Why?")
  const wrongKanji = currentItem ? targetText(currentItem) : "";
  const mistake =
    selectedAnswer &&
    !isCorrectReading(selectedAnswer, currentItem.correctAnswer) &&
    !currentItem.isKanaOnly &&
    [...wrongKanji].length === 1 &&
    wanakana.isKanji(wrongKanji)
      ? {
          word:
            currentItem.vocab.expression || currentItem.vocab.kanaExpression,
          wordReading: currentItem.vocab.kanaExpression,
          meaning: getMeaning(),
          kanji: wrongKanji,
          correct: currentItem.correctAnswer,
          picked: selectedAnswer,
        }
      : null;

  const getOptionStyle = (option: string) => {
    if (!selectedAnswer) {
      return {};
    }

    if (option === currentItem.correctAnswer) {
      return [styles.optionCorrect, { backgroundColor: correctFill }];
    }

    if (option === selectedAnswer && option !== currentItem.correctAnswer) {
      return styles.optionIncorrect;
    }

    return {};
  };

  const getOptionTextStyle = (option: string) => {
    if (!selectedAnswer) {
      return { color: textColor };
    }

    if (option === currentItem.correctAnswer) {
      return styles.optionTextCorrect;
    }

    if (option === selectedAnswer && option !== currentItem.correctAnswer) {
      return styles.optionTextIncorrect;
    }

    return { color: textColor };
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
        <Pressable
          onPress={() => setTypedAnswers(!typedAnswers)}
          accessibilityLabel={t(
            typedAnswers ? "practice.pickReading" : "practice.typeReading",
          )}
          hitSlop={8}
          style={styles.answerModeButton}
        >
          <Ionicons
            name={typedAnswers ? "grid-outline" : "keypad-outline"}
            size={20}
            color={textColor}
          />
        </Pressable>
      </View>

      {/* Main Content (lifted above the keyboard when typing answers) */}
      <KeyboardAvoidingView
        style={[styles.content, isLandscapePhone && { paddingTop: 4 }]}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {/* Word Display */}
        <View
          style={[styles.wordContainer, { marginBottom: 8 + tabletSpacing }]}
        >
          <View style={styles.wordRow}>
            {currentItem.displaySegments.map((segment, idx) => (
              <View
                key={`${segment.text}-${idx}`}
                style={styles.segmentContainer}
              >
                {/* Show circle indicator above target kanji, or furigana after answer */}
                {segment.isTarget && !currentItem.isKanaOnly && (
                  <Text style={[styles.circleIndicator, { color: textColor }]}>
                    {selectedAnswer ? segment.annotation : "○"}
                  </Text>
                )}
                {/* Show furigana for non-target segments after answer */}
                {!segment.isTarget &&
                  selectedAnswer &&
                  segment.annotation &&
                  !currentItem.isKanaOnly && (
                    <Text style={[styles.furigana, { color: textColor }]}>
                      {segment.annotation}
                    </Text>
                  )}
                {/* Show empty space for non-annotated segments */}
                {!segment.isTarget &&
                  !segment.annotation &&
                  !currentItem.isKanaOnly && (
                    <Text style={styles.furiganaPlaceholder}> </Text>
                  )}
                {/* Main character */}
                <Text style={[styles.wordText, { color: textColor }]}>
                  {currentItem.isKanaOnly && segment.isTarget && selectedAnswer
                    ? currentItem.correctAnswer
                    : segment.text}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* Meaning */}
        <ThemedText style={styles.meaningText} numberOfLines={2}>
          {getMeaning()}
        </ThemedText>

        {mistake && <ReadingMistakeHelp key={currentIndex} mistake={mistake} />}

        {/* Spacer */}
        <View style={styles.spacer} />

        {typedAnswers ? (
          /* Typed answer: romaji converts to kana while typing */
          <View
            style={[styles.typedAnswer, { marginBottom: 16 + tabletSpacing }]}
          >
            <TextInput
              value={selectedAnswer ?? typedAnswer}
              onChangeText={(text) =>
                setTypedAnswer(wanakana.toHiragana(text, { IMEMode: true }))
              }
              onSubmitEditing={submitTypedAnswer}
              editable={!selectedAnswer}
              placeholder={t("practice.typeReadingPlaceholder")}
              placeholderTextColor={dividerColor}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              style={[
                styles.typedInput,
                {
                  color: textColor,
                  borderColor: !selectedAnswer
                    ? dividerColor
                    : isCorrectReading(
                          selectedAnswer,
                          currentItem.correctAnswer,
                        )
                      ? correctColor
                      : "#EF4444",
                },
              ]}
            />
            {!selectedAnswer && (
              <Button
                title={t("practice.check")}
                onPress={submitTypedAnswer}
                variant="primary"
                size="medium"
              />
            )}
          </View>
        ) : (
          /* Options Grid (2 columns, 4 rows) */
          <View
            style={[styles.optionsGrid, { marginBottom: 16 + tabletSpacing }]}
          >
            {currentItem.options.map((option) => (
              <Pressable
                key={option}
                style={({ pressed }) => [
                  styles.optionButton,
                  // One row of options so the rating buttons fit sideways
                  isLandscapePhone && styles.optionButtonLandscape,
                  getOptionStyle(option),
                  pressed && { opacity: 0.7 },
                ]}
                onPress={() => handleSelectAnswer(option)}
                disabled={!!selectedAnswer}
              >
                <Text style={[styles.optionText, getOptionTextStyle(option)]}>
                  {option}
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        {/* SRS Rating after answering */}
        {selectedAnswer && (
          <View style={styles.srsContainer}>
            <SrsRatingButtons
              character={`vocab_${currentItem.vocab.id}`}
              practiceType={PRACTICE_TYPE_VOCAB_READING}
              onRatingSelect={handleRatingSelect}
              card={currentCard}
            />
          </View>
        )}
      </KeyboardAvoidingView>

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
          (item) => item.vocab.id,
          (item) => item.vocab.expression || item.vocab.kanaExpression,
          repeatQueue,
        )}
      />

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
  answerModeButton: {
    marginLeft: 12,
  },
  typedAnswer: {
    gap: 12,
  },
  typedInput: {
    borderWidth: 2,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 24,
    textAlign: "center",
  },
  progressText: {
    fontSize: 12,
    opacity: 0.7,
    minWidth: 50,
    textAlign: "right",
  },
  content: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  wordContainer: {
    alignItems: "center",
    marginBottom: 8,
  },
  wordRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "center",
  },
  segmentContainer: {
    alignItems: "center",
  },
  circleIndicator: {
    fontSize: 16,
    marginBottom: 2,
  },
  furigana: {
    fontSize: 14,
    marginBottom: 2,
  },
  furiganaPlaceholder: {
    fontSize: 14,
    marginBottom: 2,
  },
  wordText: {
    fontSize: 48,
    fontWeight: "300",
  },
  meaningText: {
    fontSize: 18,
    opacity: 0.8,
    textAlign: "center",
    paddingHorizontal: 20,
  },
  spacer: {
    flex: 1,
  },
  optionsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 12,
    marginBottom: 16,
  },
  optionButton: {
    width: "42%",
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  optionButtonLandscape: {
    width: "22%",
    paddingVertical: 10,
  },
  optionCorrect: {
    // backgroundColor comes from the color scheme (getOptionStyle)
  },
  optionIncorrect: {
    backgroundColor: "#EF4444",
  },
  optionText: {
    fontSize: 22,
  },
  optionTextCorrect: {
    color: "#FFFFFF",
    fontWeight: "600",
  },
  optionTextIncorrect: {
    color: "#FFFFFF",
  },
  srsContainer: {
    marginTop: 8,
  },
  // Keep clear of the answer/rating buttons so fast taps don't hit the ad.
  adBanner: {
    marginTop: 16,
    paddingBottom: 4,
  },
});
