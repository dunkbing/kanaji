import { useState, useEffect, useRef } from "react";
import { StyleSheet, ScrollView, View, ActivityIndicator } from "react-native";
import { Text } from "@/components/app-text";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { ThemedText } from "@/components/themed-text";
import { AdBanner } from "@/components/ad-banner";
import { ReportTranslationLink } from "@/components/report-translation-link";
import { PosChips } from "@/components/pos-chips";
import { SentenceCard } from "@/components/sentence-card";
import { NoteCard, vocabNoteKey } from "@/components/note-card";
import { FuriganaText } from "@/components/furigana-text";
import { useThemeColor } from "@/hooks/use-theme-color";
import {
  Card,
  Button,
  SpeakButton,
  DeckPickerBottomSheet,
  type DeckPickerBottomSheetRef,
} from "@/components/ui";
import {
  getVocabById,
  getVocabSentences,
  type VocabWord,
  type VocabSentence,
} from "@/db";

export default function VocabDetailScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const deckPickerRef = useRef<DeckPickerBottomSheetRef>(null);

  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const borderColor = useThemeColor({}, "border");

  const [loading, setLoading] = useState(true);
  const [vocab, setVocab] = useState<VocabWord | null>(null);
  const [sentences, setSentences] = useState<VocabSentence[]>([]);

  useEffect(() => {
    const loadVocabData = async () => {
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
      }
      setLoading(false);
    };

    loadVocabData();
    // language: reload meanings and translations after a language switch
  }, [id, i18n.language]);

  // Open deck picker
  const handleAddToDeck = () => {
    if (!vocab) return;
    deckPickerRef.current?.openForVocab(vocab.id);
  };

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
    return sense.meaningsLocal.length > 0
      ? sense.meaningsLocal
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
        contentInsetAdjustmentBehavior="automatic"
        // Keeps the note box above the keyboard (iOS)
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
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
          <View style={styles.kanaRow}>
            {Boolean(vocab.expression) &&
              vocab.kanaExpression !== vocab.expression && (
                <ThemedText style={styles.kanaReading}>
                  {vocab.kanaExpression}
                </ThemedText>
              )}
            <SpeakButton text={vocab.kanaExpression || displayExpression} />
          </View>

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
            {vocab.senses
              .map((sense) => ({ sense, meanings: getMeaningsForSense(sense) }))
              .filter(({ meanings }) => meanings.length > 0)
              .map(({ sense, meanings }, index, shown) => {
                // Tags only where they change from the meaning above
                const pos = sense.partsOfSpeech.join("|");
                const showPos =
                  vocab.senses.length > 1 &&
                  pos !== "" &&
                  (index === 0 ||
                    shown[index - 1].sense.partsOfSpeech.join("|") !== pos);
                return (
                  <View key={sense.id} style={styles.senseBlock}>
                    {showPos && (
                      <PosChips
                        partsOfSpeech={sense.partsOfSpeech}
                        style={styles.sensePosChips}
                      />
                    )}
                    <View style={styles.meaningItem}>
                      <ThemedText style={styles.meaningNumber}>
                        {index + 1}.
                      </ThemedText>
                      <ThemedText style={styles.meaningText}>
                        {meanings.join("; ")}
                      </ThemedText>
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
              <View key={sentence.japanese}>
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

        <NoteCard noteKey={vocabNoteKey(vocab.id)} />

        {/* Banner Ad */}
        <ReportTranslationLink subject={displayExpression} />
        <AdBanner style={styles.adBanner} />
      </ScrollView>

      {/* Deck Picker Bottom Sheet */}
      <DeckPickerBottomSheet ref={deckPickerRef} />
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
  kanaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 8,
  },
  kanaReading: {
    fontSize: 20,
    opacity: 0.7,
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
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    marginBottom: 8,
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
});
