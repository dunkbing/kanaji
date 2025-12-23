import { useState, useEffect, useCallback } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  Text,
  ActivityIndicator,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import i18n from "@/i18n";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { AdBanner } from "@/components/ad-banner";
import { PosChips } from "@/components/pos-chips";
import { SentenceCard } from "@/components/sentence-card";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Card, Button } from "@/components/ui";
import {
  getVocabById,
  getVocabSentences,
  type VocabWord,
  type VocabSentence,
} from "@/db";

export default function VocabDetailScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const tintColor = useThemeColor({}, "tint");
  const borderColor = useThemeColor({}, "border");

  const [loading, setLoading] = useState(true);
  const [vocab, setVocab] = useState<VocabWord | null>(null);
  const [sentences, setSentences] = useState<VocabSentence[]>([]);

  const loadVocabData = useCallback(async () => {
    if (!id) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const vocabId = parseInt(id, 10);
      const [data, sentenceData] = await Promise.all([
        getVocabById(vocabId),
        getVocabSentences(vocabId, 5),
      ]);
      setVocab(data);
      setSentences(sentenceData);
    } catch (error) {
      console.error("Failed to load vocab data:", error);
      setVocab(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadVocabData();
  }, [loadVocabData]);

  if (loading) {
    return (
      <SafeAreaView
        style={[styles.container, styles.centered, { backgroundColor }]}
      >
        <Stack.Screen
          options={{
            title: t("practice.vocab"),
            headerBackTitle: t("common.back"),
          }}
        />
        <ActivityIndicator size="large" />
      </SafeAreaView>
    );
  }

  if (!vocab) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor }]}>
        <Stack.Screen
          options={{
            title: t("practice.vocab"),
            headerBackTitle: t("common.back"),
          }}
        />
        <View style={styles.notFound}>
          <ThemedText>Vocabulary not found</ThemedText>
          <Button
            title={t("common.back")}
            onPress={() => router.back()}
            variant="outline"
            size="medium"
            style={{ marginTop: 16 }}
          />
        </View>
      </SafeAreaView>
    );
  }

  const displayExpression = vocab.expression || vocab.kanaExpression;
  const hasFurigana = vocab.furigana.length > 0 && vocab.expression;

  // Get meanings based on language
  const getMeaningsForSense = (sense: (typeof vocab.senses)[0]) => {
    return i18n.language === "vi" && sense.meaningsVi.length > 0
      ? sense.meaningsVi
      : sense.meanings;
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: displayExpression,
          headerBackTitle: t("common.back"),
        }}
      />
      <ScrollView
        style={[styles.container, { backgroundColor }]}
        contentContainerStyle={styles.content}
      >
        {/* Expression Display */}
        <View style={styles.expressionSection}>
          {hasFurigana ? (
            <View style={styles.furiganaContainer}>
              {vocab.furigana.map((segment, index) => (
                <View key={index} style={styles.furiganaSegment}>
                  {segment.annotation && (
                    <Text style={[styles.annotation, { color: tintColor }]}>
                      {segment.annotation}
                    </Text>
                  )}
                  <Text style={[styles.segmentText, { color: textColor }]}>
                    {segment.text}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={[styles.expression, { color: textColor }]}>
              {displayExpression}
            </Text>
          )}
          {vocab.expression && vocab.kanaExpression !== vocab.expression && (
            <ThemedText style={styles.kanaReading}>
              {vocab.kanaExpression}
            </ThemedText>
          )}
        </View>

        {/* Part of Speech */}
        {vocab.partsOfSpeech.length > 0 && (
          <PosChips partsOfSpeech={vocab.partsOfSpeech} style={styles.posChips} />
        )}

        {/* Senses with Meanings */}
        {vocab.senses.length > 0 && (
          <Card variant="outlined" style={styles.card}>
            <ThemedText type="subtitle" style={styles.cardTitle}>
              {t("kanji.meanings")}
            </ThemedText>
            {vocab.senses.map((sense, senseIndex) => {
              const meanings = getMeaningsForSense(sense);
              if (meanings.length === 0) return null;

              return (
                <View key={sense.id} style={styles.senseBlock}>
                  {/* Show sense-specific POS if different from main */}
                  {sense.partsOfSpeech.length > 0 && vocab.senses.length > 1 && (
                    <PosChips
                      partsOfSpeech={sense.partsOfSpeech}
                      style={styles.sensePosChips}
                    />
                  )}
                  <View style={styles.meaningsList}>
                    {meanings.map((meaning, index) => (
                      <View key={index} style={styles.meaningItem}>
                        <ThemedText style={styles.meaningNumber}>
                          {senseIndex * 10 + index + 1}.
                        </ThemedText>
                        <ThemedText style={styles.meaningText}>
                          {meaning}
                        </ThemedText>
                      </View>
                    ))}
                  </View>
                  {sense.info && (
                    <ThemedText style={styles.senseInfo}>
                      {sense.info}
                    </ThemedText>
                  )}
                </View>
              );
            })}
          </Card>
        )}

        {/* Reading */}
        <Card variant="outlined" style={styles.card}>
          <ThemedText type="subtitle" style={styles.cardTitle}>
            {t("kanji.readings")}
          </ThemedText>
          <ThemedText style={styles.readingValue}>
            {vocab.kanaExpression}
          </ThemedText>
        </Card>

        {/* Example Sentences */}
        {sentences.length > 0 && (
          <Card variant="outlined" style={styles.card}>
            <ThemedText type="subtitle" style={styles.cardTitle}>
              {t("vocab.examples")}
            </ThemedText>
            {sentences.map((sentence, index) => (
              <View key={index}>
                <SentenceCard sentence={sentence} />
                {index < sentences.length - 1 && (
                  <View style={[styles.divider, { backgroundColor: borderColor }]} />
                )}
              </View>
            ))}
          </Card>
        )}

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
            onPress={() =>
              router.push(`/practice/vocab/reading?vocabIds=${vocab.id}`)
            }
            variant="primary"
            size="medium"
            style={styles.actionButton}
          />
        </View>

        {/* Banner Ad */}
        <AdBanner style={styles.adBanner} />
      </ScrollView>
    </>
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
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  notFound: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  expressionSection: {
    alignItems: "center",
    marginBottom: 16,
  },
  furiganaContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
  },
  furiganaSegment: {
    alignItems: "center",
  },
  annotation: {
    fontSize: 14,
    marginBottom: 2,
  },
  segmentText: {
    fontSize: 48,
  },
  expression: {
    fontSize: 48,
    fontWeight: "500",
  },
  kanaReading: {
    fontSize: 20,
    opacity: 0.7,
    marginTop: 8,
  },
  posChips: {
    justifyContent: "center",
    marginBottom: 16,
  },
  card: {
    marginBottom: 16,
  },
  cardTitle: {
    marginBottom: 12,
  },
  senseBlock: {
    marginBottom: 12,
  },
  sensePosChips: {
    marginBottom: 8,
  },
  meaningsList: {
    gap: 6,
  },
  meaningItem: {
    flexDirection: "row",
    gap: 8,
  },
  meaningNumber: {
    fontSize: 16,
    opacity: 0.5,
    width: 28,
  },
  meaningText: {
    fontSize: 16,
    flex: 1,
  },
  senseInfo: {
    fontSize: 13,
    fontStyle: "italic",
    opacity: 0.7,
    marginTop: 4,
  },
  readingValue: {
    fontSize: 24,
  },
  divider: {
    height: 1,
    marginVertical: 8,
  },
  actions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 8,
  },
  actionButton: {
    flex: 1,
  },
  adBanner: {
    marginTop: 24,
  },
});
