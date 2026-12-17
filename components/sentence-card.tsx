import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";

import { ThemedText } from "@/components/themed-text";
import { SpeakButton } from "@/components/ui/speak-button";
import { useThemeColor } from "@/hooks/use-theme-color";
import type { VocabSentence } from "@/db";
import {
  getVocabSentences,
  searchSentences,
} from "@/db/repositories/vocabRepository";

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

// One example per practice key, so repeats in a session don't query again
const exampleCache = new Map<string, VocabSentence | null>();

const loadExample = async (key: string): Promise<VocabSentence | null> => {
  if (exampleCache.has(key)) return exampleCache.get(key) ?? null;
  const vocabId = key.startsWith("vocab_") ? Number(key.slice(6)) : NaN;
  // Kana appear in nearly every sentence, so only words and kanji get one
  const rows = Number.isFinite(vocabId)
    ? await getVocabSentences(vocabId, 1)
    : /^\p{Script=Han}$/u.test(key)
      ? await searchSentences(key, 1)
      : [];
  const sentence = rows[0] ?? null;
  exampleCache.set(key, sentence);
  return sentence;
};

/** One example sentence with audio for a practice key (kanji or vocab_<id>). */
export function ExampleHint({ practiceKey }: { practiceKey: string }) {
  const [loaded, setLoaded] = useState<{
    key: string;
    sentence: VocabSentence | null;
  } | null>(null);
  const mutedColor = useThemeColor({}, "muted");

  useEffect(() => {
    let cancelled = false;
    loadExample(practiceKey)
      .then(
        (sentence) => !cancelled && setLoaded({ key: practiceKey, sentence }),
      )
      .catch((error) => console.error("Failed to load example:", error));
    return () => {
      cancelled = true;
    };
  }, [practiceKey]);

  // Ignore the previous card's sentence until this one loads
  const sentence = loaded?.key === practiceKey ? loaded.sentence : null;
  if (!sentence) return null;
  return (
    <View style={styles.hint}>
      <View style={styles.japaneseRow}>
        <ThemedText
          style={[styles.japaneseText, styles.hintFlex]}
          numberOfLines={2}
        >
          {sentence.japanese}
        </ThemedText>
        <SpeakButton text={sentence.japanese} size={18} />
      </View>
      <ThemedText
        style={[styles.translation, { color: mutedColor }]}
        numberOfLines={2}
      >
        {sentence.translation}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  hint: {
    marginBottom: 10,
  },
  hintFlex: {
    flex: 1,
  },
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
