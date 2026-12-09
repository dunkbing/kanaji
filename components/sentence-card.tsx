import { StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";

import { ThemedText } from "@/components/themed-text";
import { SpeakButton } from "@/components/ui/speak-button";
import { useThemeColor } from "@/hooks/use-theme-color";
import type { VocabSentence } from "@/db";

interface SentenceCardProps {
  sentence: VocabSentence;
  style?: object;
}

export function SentenceCard({ sentence, style }: SentenceCardProps) {
  const textColor = useThemeColor({}, "text");
  const tintColor = useThemeColor({}, "tint");
  const mutedColor = useThemeColor({}, "muted");

  return (
    <View style={[styles.container, style]}>
      {/* Japanese sentence with furigana */}
      <View style={styles.japaneseRow}>
        <View style={styles.japaneseContainer}>
          {sentence.furigana.length > 0 ? (
            <View style={styles.furiganaRow}>
              {sentence.furigana.map((segment, index) => (
                <View
                  key={`${segment.text}-${index}`}
                  style={styles.furiganaSegment}
                >
                  {segment.annotation && (
                    <Text style={[styles.annotation, { color: tintColor }]}>
                      {segment.annotation}
                    </Text>
                  )}
                  <Text style={[styles.japaneseText, { color: textColor }]}>
                    {segment.text}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <ThemedText style={styles.japaneseText}>
              {sentence.japanese}
            </ThemedText>
          )}
        </View>
        <SpeakButton text={sentence.japanese} size={20} />
      </View>

      {/* English translation */}
      <ThemedText style={[styles.translation, { color: mutedColor }]}>
        {sentence.translation}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: 8,
  },
  japaneseRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    marginBottom: 4,
  },
  japaneseContainer: {
    flex: 1,
  },
  furiganaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-end",
  },
  furiganaSegment: {
    alignItems: "center",
  },
  annotation: {
    fontSize: 10,
    marginBottom: 1,
  },
  japaneseText: {
    fontSize: 16,
    lineHeight: 24,
  },
  translation: {
    fontSize: 14,
    fontStyle: "italic",
  },
});
