import { useState, useEffect, useCallback, useRef } from "react";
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
import { GestureHandlerRootView } from "react-native-gesture-handler";
import BottomSheet, { BottomSheetScrollView } from "@gorhom/bottom-sheet";

import { ThemedText } from "@/components/themed-text";
import { AdBanner } from "@/components/ad-banner";
import { PosChips } from "@/components/pos-chips";
import { SentenceCard } from "@/components/sentence-card";
import { FuriganaText } from "@/components/furigana-text";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Card, Button } from "@/components/ui";
import {
  getVocabById,
  getVocabSentences,
  getAllVocabDecks,
  addVocabDeckEntry,
  type VocabWord,
  type VocabSentence,
} from "@/db";
import type { VocabDeck } from "@/types";

export default function VocabDetailScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const bottomSheetRef = useRef<BottomSheet>(null);

  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const borderColor = useThemeColor({}, "border");
  const sheetBgColor = useThemeColor(
    { light: "#FFFFFF", dark: "#1F2937" },
    "background",
  );
  const handleColor = useThemeColor(
    { light: "#D1D5DB", dark: "#4B5563" },
    "background",
  );

  const [loading, setLoading] = useState(true);
  const [vocab, setVocab] = useState<VocabWord | null>(null);
  const [sentences, setSentences] = useState<VocabSentence[]>([]);
  const [vocabDecks, setVocabDecks] = useState<VocabDeck[]>([]);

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

  // Open deck picker
  const handleAddToDeck = useCallback(async () => {
    const decks = await getAllVocabDecks();
    setVocabDecks(decks);
    bottomSheetRef.current?.expand();
  }, []);

  // Add to deck
  const handleDeckSelect = useCallback(
    async (deckId: number) => {
      if (!vocab) return;

      try {
        await addVocabDeckEntry(deckId, vocab.id);
        bottomSheetRef.current?.close();
      } catch (error) {
        console.error("Failed to add to deck:", error);
      }
    },
    [vocab],
  );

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
    <GestureHandlerRootView style={[styles.container, { backgroundColor }]}>
      <Stack.Screen
        options={{
          title: displayExpression,
          headerBackTitle: t("common.back"),
        }}
      />
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
      >
        {/* Expression Display */}
        <View style={styles.expressionSection}>
          {hasFurigana ? (
            <FuriganaText
              furigana={vocab.furigana}
              textSize={48}
              annotationSize={14}
            />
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

          {/* Actions */}
          <View style={styles.actions}>
            <Button
              title={t("kanji.addToDeck")}
              onPress={handleAddToDeck}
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
        </View>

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
                  {sense.partsOfSpeech.length > 0 &&
                    vocab.senses.length > 1 && (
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
                  <View
                    style={[styles.divider, { backgroundColor: borderColor }]}
                  />
                )}
              </View>
            ))}
          </Card>
        )}

        {/* Banner Ad */}
        <AdBanner style={styles.adBanner} />
      </ScrollView>

      {/* Deck Picker Bottom Sheet */}
      <BottomSheet
        ref={bottomSheetRef}
        index={-1}
        snapPoints={["50%"]}
        enablePanDownToClose
        backgroundStyle={{ backgroundColor: sheetBgColor }}
        handleIndicatorStyle={{ backgroundColor: handleColor }}
      >
        <View style={styles.sheetHeader}>
          <ThemedText style={styles.sheetTitle}>
            {t("kanji.addToDeck")}
          </ThemedText>
        </View>
        <BottomSheetScrollView contentContainerStyle={styles.sheetContent}>
          {vocabDecks.length === 0 ? (
            <View style={styles.emptyDecks}>
              <ThemedText style={styles.emptyDecksText}>
                {t("decks.noVocabDecks")}
              </ThemedText>
              <Button
                title={t("decks.createDeck")}
                onPress={() => {
                  bottomSheetRef.current?.close();
                  router.push("/deck/create?type=vocab");
                }}
                variant="outline"
                size="small"
                style={{ marginTop: 12 }}
              />
            </View>
          ) : (
            vocabDecks.map((deck) => (
              <Button
                key={deck.id}
                title={deck.name}
                onPress={() => handleDeckSelect(deck.id)}
                variant="ghost"
                size="medium"
                style={styles.deckButton}
              />
            ))
          )}
        </BottomSheetScrollView>
      </BottomSheet>
    </GestureHandlerRootView>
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
    marginTop: 16,
    width: "100%",
  },
  actionButton: {
    flex: 1,
  },
  adBanner: {
    marginTop: 24,
  },
  sheetHeader: {
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E5E7EB",
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: "600",
    textAlign: "center",
  },
  sheetContent: {
    padding: 16,
  },
  emptyDecks: {
    alignItems: "center",
    paddingVertical: 20,
  },
  emptyDecksText: {
    opacity: 0.7,
  },
  deckButton: {
    marginBottom: 8,
  },
});
