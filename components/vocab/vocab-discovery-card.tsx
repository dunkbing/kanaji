import React from "react";
import { StyleSheet, View, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { FuriganaText } from "@/components/furigana-text";
import { PosChips } from "@/components/pos-chips";
import { useThemeColor } from "@/hooks/use-theme-color";
import type { VocabWord, VocabSentence } from "@/db";
import i18n from "@/i18n";

interface VocabDiscoveryCardProps {
  vocab: VocabWord;
  sentence?: VocabSentence;
  actionBar: React.ReactNode;
}

export function VocabDiscoveryCard({
  vocab,
  sentence,
  actionBar,
}: VocabDiscoveryCardProps) {
  const insets = useSafeAreaInsets();
  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const mutedColor = useThemeColor(
    { light: "#6B7280", dark: "#9CA3AF" },
    "text",
  );
  const dividerColor = useThemeColor(
    { light: "#E5E7EB", dark: "#374151" },
    "background",
  );
  const readingBgColor = useThemeColor(
    { light: "#F3F4F6", dark: "#1F2937" },
    "background",
  );

  const expression = vocab.expression || vocab.kanaExpression;
  const reading = vocab.kanaExpression;

  const meanings =
    i18n.language === "vi" && vocab.meaningsVi.length > 0
      ? vocab.meaningsVi
      : vocab.meanings;

  const posDisplay = vocab.partsOfSpeech.slice(0, 2);

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor,
          paddingTop: insets.top + 20,
        },
      ]}
    >
      <View style={styles.content}>
        {/* Word */}
        <View style={styles.wordSection}>
          {vocab.furigana.length > 0 ? (
            <FuriganaText
              furigana={vocab.furigana}
              textSize={52}
              annotationSize={16}
            />
          ) : (
            <Text style={[styles.expressionText, { color: textColor }]}>
              {expression}
            </Text>
          )}
        </View>

        {/* Reading badge */}
        {reading && reading !== expression && (
          <View
            style={[styles.readingBadge, { backgroundColor: readingBgColor }]}
          >
            <Text style={[styles.readingText, { color: textColor }]}>
              {reading}
            </Text>
          </View>
        )}

        {/* Part of Speech - horizontally centered */}
        {posDisplay.length > 0 && (
          <View style={styles.posSection}>
            <PosChips partsOfSpeech={posDisplay} />
          </View>
        )}

        {/* Meanings */}
        <View style={styles.meaningsSection}>
          {meanings.slice(0, 4).map((meaning, index) => (
            <ThemedText key={index} style={styles.meaningText}>
              {meanings.length > 1 ? `${index + 1}. ` : ""}
              {meaning}
            </ThemedText>
          ))}
        </View>

        {/* Example Sentence */}
        {sentence && (
          <>
            <View style={[styles.divider, { backgroundColor: dividerColor }]} />
            <View style={styles.sentenceSection}>
              {sentence.furigana.length > 0 ? (
                <View style={styles.sentenceFurigana}>
                  {sentence.furigana.map((segment, index) => (
                    <View key={index} style={styles.furiganaSegment}>
                      <Text
                        style={[
                          styles.annotation,
                          { color: segment.annotation ? mutedColor : "transparent" },
                        ]}
                      >
                        {segment.annotation || " "}
                      </Text>
                      <Text style={[styles.sentenceText, { color: textColor }]}>
                        {segment.text}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : (
                <ThemedText style={styles.sentenceText}>
                  {sentence.japanese}
                </ThemedText>
              )}
              <ThemedText
                style={[styles.translationText, { color: mutedColor }]}
              >
                {sentence.translation}
              </ThemedText>
            </View>
          </>
        )}
      </View>

      {/* Action Bar */}
      <View style={styles.actionBarContainer}>{actionBar}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  wordSection: {
    marginBottom: 12,
    alignItems: "center",
  },
  expressionText: {
    fontSize: 52,
    fontWeight: "300",
    textAlign: "center",
  },
  readingBadge: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    marginBottom: 16,
  },
  readingText: {
    fontSize: 16,
  },
  posSection: {
    alignItems: "center",
    marginBottom: 16,
  },
  meaningsSection: {
    width: "100%",
    alignItems: "center",
  },
  meaningText: {
    fontSize: 18,
    lineHeight: 28,
    textAlign: "center",
  },
  divider: {
    width: "60%",
    height: StyleSheet.hairlineWidth,
    marginVertical: 16,
  },
  sentenceSection: {
    width: "100%",
    alignItems: "center",
    paddingHorizontal: 8,
  },
  sentenceFurigana: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    alignItems: "flex-end",
  },
  furiganaSegment: {
    alignItems: "center",
  },
  annotation: {
    fontSize: 10,
    lineHeight: 14,
    minHeight: 14,
    textAlign: "center",
  },
  sentenceText: {
    fontSize: 16,
    lineHeight: 24,
    textAlign: "center",
  },
  translationText: {
    fontSize: 14,
    fontStyle: "italic",
    textAlign: "center",
    marginTop: 6,
  },
  actionBarContainer: {
    paddingHorizontal: 24,
    paddingBottom: 8,
  },
});
