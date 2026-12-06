import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/components/themed-text";
import { Button, Card } from "@/components/ui";
import { getLookAlikeKanji } from "@/db";
import { useThemeColor } from "@/hooks/use-theme-color";

// Kanji that are easy to mix up with this one (未/末), with a button to
// practice writing them side by side. Hidden when there are none.
export function LookAlikeCard({ character }: { character: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const borderColor = useThemeColor({}, "divider");
  const [lookAlikes, setLookAlikes] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    getLookAlikeKanji(character)
      .then((kanji) => active && setLookAlikes(kanji))
      .catch((error) => console.error("[look-alike] Failed to load:", error));
    return () => {
      active = false;
    };
  }, [character]);

  if (lookAlikes.length === 0) return null;

  const practiceTogether = () =>
    router.push(
      `/practice/character/writing?characters=${encodeURIComponent(
        [character, ...lookAlikes].join(","),
      )}`,
    );

  return (
    <Card variant="outlined" style={styles.card}>
      <ThemedText type="subtitle" style={styles.title}>
        {t("kanji.lookAlikes")}
      </ThemedText>
      <View style={styles.row}>
        {lookAlikes.map((kanji) => (
          <Pressable
            key={kanji}
            onPress={() => router.push(`/kanji/${encodeURIComponent(kanji)}`)}
            style={({ pressed }) => [
              styles.chip,
              { borderColor },
              pressed && { opacity: 0.7 },
            ]}
          >
            <ThemedText style={styles.chipText}>{kanji}</ThemedText>
          </Pressable>
        ))}
      </View>
      <Button
        title={t("kanji.lookAlikesPractice")}
        onPress={practiceTogether}
        variant="secondary"
        size="small"
        style={styles.button}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 16,
  },
  title: {
    marginBottom: 12,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  chipText: {
    fontSize: 28,
    lineHeight: 38,
  },
  button: {
    marginTop: 12,
    alignSelf: "flex-start",
  },
});
