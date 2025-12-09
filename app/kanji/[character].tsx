import { useState } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  Text,
  TouchableOpacity,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Card, Button } from "@/components/ui";
import { KanjiDisplay, AnimatedStrokeDisplay } from "@/components/kanji";

// Sample detailed kanji data
const KANJI_DETAILS: Record<
  string,
  {
    character: string;
    strokes: string[];
    meanings: string[];
    onReadings: string[];
    kunReadings: string[];
    strokeCount: number;
    jlptLevel: number;
    grade: number;
    frequency: number;
    radicals: string[];
    examples: { word: string; reading: string; meaning: string }[];
  }
> = {
  日: {
    character: "日",
    strokes: [
      "M 30 20 L 80 20",
      "M 30 20 L 30 90",
      "M 80 20 L 80 90",
      "M 30 55 L 80 55",
      "M 30 90 L 80 90",
    ],
    meanings: ["day", "sun", "Japan"],
    onReadings: ["ニチ", "ジツ"],
    kunReadings: ["ひ", "か"],
    strokeCount: 4,
    jlptLevel: 5,
    grade: 1,
    frequency: 1,
    radicals: ["日"],
    examples: [
      { word: "日本", reading: "にほん", meaning: "Japan" },
      { word: "今日", reading: "きょう", meaning: "today" },
      { word: "毎日", reading: "まいにち", meaning: "every day" },
    ],
  },
  本: {
    character: "本",
    strokes: [
      "M 20 30 L 90 30",
      "M 55 10 L 55 100",
      "M 30 55 L 80 55",
      "M 55 55 L 25 90",
      "M 55 55 L 85 90",
    ],
    meanings: ["book", "origin", "main"],
    onReadings: ["ホン"],
    kunReadings: ["もと"],
    strokeCount: 5,
    jlptLevel: 5,
    grade: 1,
    frequency: 10,
    radicals: ["木"],
    examples: [
      { word: "日本", reading: "にほん", meaning: "Japan" },
      { word: "本当", reading: "ほんとう", meaning: "truth" },
      { word: "本屋", reading: "ほんや", meaning: "bookstore" },
    ],
  },
  人: {
    character: "人",
    strokes: ["M 55 10 L 25 95", "M 55 40 L 85 95"],
    meanings: ["person", "human"],
    onReadings: ["ジン", "ニン"],
    kunReadings: ["ひと"],
    strokeCount: 2,
    jlptLevel: 5,
    grade: 1,
    frequency: 5,
    radicals: ["人"],
    examples: [
      {
        word: "日本人",
        reading: "にほんじん",
        meaning: "Japanese person",
      },
      { word: "人々", reading: "ひとびと", meaning: "people" },
      { word: "大人", reading: "おとな", meaning: "adult" },
    ],
  },
};

export default function KanjiDetailScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { character } = useLocalSearchParams<{ character: string }>();

  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const cardBgColor = useThemeColor(
    { light: "#F3F4F6", dark: "#1F2937" },
    "background",
  );

  const [showStrokeAnimation, setShowStrokeAnimation] = useState(false);

  const decodedCharacter = decodeURIComponent(character || "");
  const kanjiData = KANJI_DETAILS[decodedCharacter];

  if (!kanjiData) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor }]}>
        <Stack.Screen options={{ title: decodedCharacter }} />
        <View style={styles.notFound}>
          <Text style={[styles.notFoundChar, { color: textColor }]}>
            {decodedCharacter}
          </Text>
          <ThemedText>Kanji details not available</ThemedText>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: kanjiData.character }} />
      <ScrollView
        style={[styles.container, { backgroundColor }]}
        contentContainerStyle={styles.content}
      >
        {/* Kanji Display */}
        <View style={styles.kanjiSection}>
          <KanjiDisplay
            character={kanjiData.character}
            strokes={kanjiData.strokes}
            size={200}
            showGrid={true}
          />
          <TouchableOpacity
            style={[styles.animateButton, { backgroundColor: cardBgColor }]}
            onPress={() => setShowStrokeAnimation(true)}
          >
            <ThemedText>▶ {t("practice.strokeOrder")}</ThemedText>
          </TouchableOpacity>
        </View>

        {/* Meanings */}
        <Card variant="outlined" style={styles.card}>
          <ThemedText type="subtitle" style={styles.cardTitle}>
            {t("kanji.meanings")}
          </ThemedText>
          <ThemedText style={styles.meanings}>
            {kanjiData.meanings.join(", ")}
          </ThemedText>
        </Card>

        {/* Readings */}
        <Card variant="outlined" style={styles.card}>
          <ThemedText type="subtitle" style={styles.cardTitle}>
            {t("kanji.readings")}
          </ThemedText>
          <View style={styles.readingsRow}>
            <View style={styles.readingCol}>
              <ThemedText style={styles.readingLabel}>
                {t("kanji.onYomi")}
              </ThemedText>
              <ThemedText style={styles.readingValue}>
                {kanjiData.onReadings.join("、")}
              </ThemedText>
            </View>
            <View style={styles.readingCol}>
              <ThemedText style={styles.readingLabel}>
                {t("kanji.kunYomi")}
              </ThemedText>
              <ThemedText style={styles.readingValue}>
                {kanjiData.kunReadings.join("、")}
              </ThemedText>
            </View>
          </View>
        </Card>

        {/* Info */}
        <Card variant="outlined" style={styles.card}>
          <View style={styles.infoGrid}>
            <View style={styles.infoItem}>
              <ThemedText style={styles.infoLabel}>
                {t("kanji.strokeCount")}
              </ThemedText>
              <ThemedText style={styles.infoValue}>
                {kanjiData.strokeCount} {t("kanji.strokes")}
              </ThemedText>
            </View>
            <View style={styles.infoItem}>
              <ThemedText style={styles.infoLabel}>
                {t("kanji.jlptLevel")}
              </ThemedText>
              <ThemedText style={styles.infoValue}>
                N{kanjiData.jlptLevel}
              </ThemedText>
            </View>
            <View style={styles.infoItem}>
              <ThemedText style={styles.infoLabel}>
                {t("kanji.grade")}
              </ThemedText>
              <ThemedText style={styles.infoValue}>
                Grade {kanjiData.grade}
              </ThemedText>
            </View>
            <View style={styles.infoItem}>
              <ThemedText style={styles.infoLabel}>
                {t("kanji.frequency")}
              </ThemedText>
              <ThemedText style={styles.infoValue}>
                #{kanjiData.frequency}
              </ThemedText>
            </View>
          </View>
        </Card>

        {/* Radicals */}
        <Card variant="outlined" style={styles.card}>
          <ThemedText type="subtitle" style={styles.cardTitle}>
            {t("kanji.radicals")}
          </ThemedText>
          <View style={styles.radicalsRow}>
            {kanjiData.radicals.map((radical, index) => (
              <View
                key={index}
                style={[styles.radicalTag, { backgroundColor: cardBgColor }]}
              >
                <Text style={[styles.radicalText, { color: textColor }]}>
                  {radical}
                </Text>
              </View>
            ))}
          </View>
        </Card>

        {/* Examples */}
        <Card variant="outlined" style={styles.card}>
          <ThemedText type="subtitle" style={styles.cardTitle}>
            {t("kanji.examples")}
          </ThemedText>
          {kanjiData.examples.map((example, index) => (
            <View key={index} style={styles.exampleItem}>
              <View style={styles.exampleRow}>
                <Text style={[styles.exampleWord, { color: textColor }]}>
                  {example.word}
                </Text>
                <ThemedText style={styles.exampleReading}>
                  {example.reading}
                </ThemedText>
              </View>
              <ThemedText style={styles.exampleMeaning}>
                {example.meaning}
              </ThemedText>
            </View>
          ))}
        </Card>

        {/* Actions */}
        <View style={styles.actions}>
          <Button
            title={t("kanji.addToDeck")}
            onPress={() => {}}
            variant="outline"
            size="medium"
            style={styles.actionButton}
          />
          <Button
            title={t("kanji.practiceThis")}
            onPress={() => router.push(`/practice/writing?character=${encodeURIComponent(kanjiData.character)}`)}
            variant="primary"
            size="medium"
            style={styles.actionButton}
          />
        </View>
      </ScrollView>

      {/* Stroke Order Animation Modal */}
      <AnimatedStrokeDisplay
        character={kanjiData.character}
        strokes={kanjiData.strokes}
        visible={showStrokeAnimation}
        onClose={() => setShowStrokeAnimation(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  notFound: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  notFoundChar: {
    fontSize: 80,
    marginBottom: 16,
  },
  kanjiSection: {
    alignItems: "center",
    marginBottom: 24,
  },
  animateButton: {
    marginTop: 12,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  card: {
    marginBottom: 16,
  },
  cardTitle: {
    marginBottom: 12,
  },
  meanings: {
    fontSize: 18,
  },
  readingsRow: {
    flexDirection: "row",
  },
  readingCol: {
    flex: 1,
  },
  readingLabel: {
    fontSize: 12,
    opacity: 0.7,
    marginBottom: 4,
  },
  readingValue: {
    fontSize: 18,
  },
  infoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  infoItem: {
    width: "50%",
    marginBottom: 12,
  },
  infoLabel: {
    fontSize: 12,
    opacity: 0.7,
    marginBottom: 2,
  },
  infoValue: {
    fontSize: 16,
    fontWeight: "500",
  },
  radicalsRow: {
    flexDirection: "row",
    gap: 8,
  },
  radicalTag: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  radicalText: {
    fontSize: 24,
  },
  exampleItem: {
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E5E7EB",
  },
  exampleRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
  },
  exampleWord: {
    fontSize: 20,
  },
  exampleReading: {
    fontSize: 14,
    opacity: 0.7,
  },
  exampleMeaning: {
    fontSize: 14,
    marginTop: 4,
    opacity: 0.7,
  },
  actions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 8,
  },
  actionButton: {
    flex: 1,
  },
});
