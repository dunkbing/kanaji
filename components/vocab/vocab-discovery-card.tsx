import React from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";

import { ThemedText } from "@/components/themed-text";
import { FuriganaText } from "@/components/furigana-text";
import { PosChips } from "@/components/pos-chips";
import { SpeakButton } from "@/components/ui/speak-button";
import { useThemeColor } from "@/hooks/use-theme-color";
import { useResponsive } from "@/hooks/use-responsive";
import type { VocabWord, VocabSentence } from "@/db";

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
  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const mutedColor = useThemeColor({}, "muted");
  const dividerColor = useThemeColor({}, "divider");
  const readingBgColor = useThemeColor({}, "cardBackground");
  const { isLandscapePhone } = useResponsive();

  const expression = vocab.expression || vocab.kanaExpression;
  const reading = vocab.kanaExpression;

  const meanings =
    vocab.meaningsLocal.length > 0 ? vocab.meaningsLocal : vocab.meanings;

  const posDisplay = vocab.partsOfSpeech.slice(0, 2);

  const wordBlock = (
    <>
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

      {/* Reading badge + speaker */}
      <View style={styles.readingRow}>
        {Boolean(reading) && reading !== expression && (
          <View
            style={[styles.readingBadge, { backgroundColor: readingBgColor }]}
          >
            <Text style={[styles.readingText, { color: textColor }]}>
              {reading}
            </Text>
          </View>
        )}
        <SpeakButton text={reading || expression} size={24} />
      </View>

      {/* Part of Speech - horizontally centered */}
      {posDisplay.length > 0 && (
        <View style={styles.posSection}>
          <PosChips partsOfSpeech={posDisplay} />
        </View>
      )}
    </>
  );

  const detailsBlock = (
    <>
      {/* Meanings */}
      <View style={styles.meaningsSection}>
        {meanings.slice(0, 4).map((meaning, index) => (
          <ThemedText key={`${meaning}-${index}`} style={styles.meaningText}>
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
                  <View
                    key={`${segment.text}-${index}`}
                    style={styles.furiganaSegment}
                  >
                    <Text
                      style={[
                        styles.annotation,
                        {
                          color: segment.annotation
                            ? mutedColor
                            : "transparent",
                        },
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
            <ThemedText style={[styles.translationText, { color: mutedColor }]}>
              {sentence.translation}
            </ThemedText>
          </View>
        </>
      )}
    </>
  );

  return (
    <View
      style={[
        styles.container,
        isLandscapePhone && styles.containerLandscape,
        {
          backgroundColor,
          paddingTop: isLandscapePhone ? 8 : 20,
        },
      ]}
    >
      {isLandscapePhone ? (
        // Landscape phone: word on the left, meanings and sentence on the right
        <View style={styles.landscapeContent}>
          <View style={styles.landscapeColumn}>{wordBlock}</View>
          <View style={styles.landscapeColumn}>{detailsBlock}</View>
        </View>
      ) : (
        <View style={styles.content}>
          {wordBlock}
          {detailsBlock}
        </View>
      )}

      {/* Action Bar */}
      <View
        style={
          isLandscapePhone ? styles.actionBarSide : styles.actionBarContainer
        }
      >
        {actionBar}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  containerLandscape: {
    flexDirection: "row",
    // Clear of the floating tab bar
    paddingBottom: 64,
  },
  landscapeContent: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 24,
    paddingHorizontal: 24,
  },
  landscapeColumn: {
    flex: 1,
    alignItems: "center",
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
  readingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 16,
  },
  readingBadge: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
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
    paddingBottom: 70,
  },
  actionBarSide: {
    justifyContent: "center",
    paddingRight: 8,
  },
});
