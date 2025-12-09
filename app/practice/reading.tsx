import { useState, useEffect } from 'react';
import { StyleSheet, View, Text, TouchableOpacity, Dimensions } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';

import { ThemedText } from '@/components/themed-text';
import { useThemeColor } from '@/hooks/use-theme-color';
import { Button, Card, ProgressBar } from '@/components/ui';
import { useAppStore } from '@/store';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// Sample kanji data for reading practice
const SAMPLE_READING_DATA = [
  {
    character: '日',
    correctReading: 'ひ',
    options: ['ひ', 'つき', 'やま', 'かわ'],
    meanings: ['day', 'sun'],
  },
  {
    character: '本',
    correctReading: 'ほん',
    options: ['ほん', 'もと', 'き', 'はな'],
    meanings: ['book', 'origin'],
  },
  {
    character: '人',
    correctReading: 'ひと',
    options: ['ひと', 'にん', 'じん', 'たけ'],
    meanings: ['person'],
  },
  {
    character: '大',
    correctReading: 'おお',
    options: ['おお', 'だい', 'ちい', 'なか'],
    meanings: ['big', 'large'],
  },
  {
    character: '中',
    correctReading: 'なか',
    options: ['なか', 'ちゅう', 'そと', 'うえ'],
    meanings: ['middle', 'inside'],
  },
];

export default function ReadingPracticeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { deckId } = useLocalSearchParams<{ deckId: string }>();

  const backgroundColor = useThemeColor({}, 'background');
  const tintColor = useThemeColor({}, 'tint');
  const textColor = useThemeColor({}, 'text');
  const hapticsEnabled = useAppStore((state) => state.hapticsEnabled);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [sessionStats, setSessionStats] = useState({ correct: 0, incorrect: 0 });

  const currentItem = SAMPLE_READING_DATA[currentIndex];
  const progress = (currentIndex + 1) / SAMPLE_READING_DATA.length;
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
          : Haptics.NotificationFeedbackType.Error
      );
    }

    setSessionStats((prev) => ({
      correct: prev.correct + (correct ? 1 : 0),
      incorrect: prev.incorrect + (correct ? 0 : 1),
    }));
  };

  const handleNextCard = () => {
    if (currentIndex < SAMPLE_READING_DATA.length - 1) {
      setCurrentIndex((prev) => prev + 1);
      setSelectedAnswer(null);
      setShowResult(false);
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

  if (!currentItem) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor }]}>
        <ThemedText>No practice items available</ThemedText>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor }]}>
      {/* Header */}
      <View style={styles.header}>
        <Button
          title={t('common.close')}
          onPress={handleEndSession}
          variant="ghost"
          size="small"
        />
        <View style={styles.progressContainer}>
          <ProgressBar progress={progress} height={6} />
          <ThemedText style={styles.progressText}>
            {currentIndex + 1} / {SAMPLE_READING_DATA.length}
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
            {currentItem.meanings.join(', ')}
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
              style={[
                styles.optionButton,
                getOptionStyle(option),
              ]}
              onPress={() => handleSelectAnswer(option)}
              disabled={showResult}
            >
              <Text
                style={[
                  styles.optionText,
                  { color: textColor },
                  showResult && option === currentItem.correctReading && styles.optionTextCorrect,
                  showResult && option === selectedAnswer && !isCorrect && styles.optionTextIncorrect,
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
            <Text style={[styles.resultText, isCorrect ? styles.correctText : styles.incorrectText]}>
              {isCorrect ? '🎉 Correct!' : '❌ Incorrect'}
            </Text>
            {!isCorrect && (
              <ThemedText style={styles.correctAnswer}>
                Correct answer: {currentItem.correctReading}
              </ThemedText>
            )}
          </View>
        )}

        {/* Next Button */}
        {showResult && (
          <Button
            title={
              currentIndex < SAMPLE_READING_DATA.length - 1
                ? t('practice.nextCard')
                : t('practice.completed')
            }
            onPress={handleNextCard}
            variant="primary"
            size="large"
            style={styles.nextButton}
          />
        )}
      </View>

      {/* Session Stats */}
      <View style={styles.statsBar}>
        <View style={styles.statItem}>
          <Text style={styles.statIcon}>✓</Text>
          <ThemedText style={styles.statValue}>{sessionStats.correct}</ThemedText>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statIcon}>✗</Text>
          <ThemedText style={styles.statValue}>{sessionStats.incorrect}</ThemedText>
        </View>
        <View style={styles.statItem}>
          <ThemedText style={styles.statLabel}>
            {Math.round(
              (sessionStats.correct / Math.max(sessionStats.correct + sessionStats.incorrect, 1)) * 100
            )}%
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  progressContainer: {
    flex: 1,
    marginHorizontal: 16,
  },
  progressText: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
    opacity: 0.7,
  },
  content: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 32,
  },
  characterContainer: {
    alignItems: 'center',
    marginBottom: 32,
  },
  character: {
    fontSize: 120,
    fontWeight: '300',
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
    width: '100%',
    gap: 12,
  },
  optionButton: {
    width: '100%',
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#E5E7EB',
    alignItems: 'center',
  },
  optionSelected: {
    borderColor: '#3B82F6',
    backgroundColor: '#EFF6FF',
  },
  optionCorrect: {
    borderColor: '#22C55E',
    backgroundColor: '#F0FDF4',
  },
  optionIncorrect: {
    borderColor: '#EF4444',
    backgroundColor: '#FEF2F2',
  },
  optionText: {
    fontSize: 24,
  },
  optionTextCorrect: {
    color: '#22C55E',
    fontWeight: '600',
  },
  optionTextIncorrect: {
    color: '#EF4444',
  },
  resultContainer: {
    marginTop: 24,
    alignItems: 'center',
  },
  resultText: {
    fontSize: 24,
    fontWeight: '600',
  },
  correctText: {
    color: '#22C55E',
  },
  incorrectText: {
    color: '#EF4444',
  },
  correctAnswer: {
    marginTop: 8,
    fontSize: 16,
    opacity: 0.7,
  },
  nextButton: {
    marginTop: 32,
    minWidth: 200,
  },
  statsBar: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 32,
    paddingVertical: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E7EB',
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statIcon: {
    fontSize: 20,
  },
  statValue: {
    fontSize: 18,
    fontWeight: '600',
  },
  statLabel: {
    fontSize: 18,
    fontWeight: '600',
  },
});
