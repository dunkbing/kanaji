import { useState } from "react";
import { ActivityIndicator, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/components/themed-text";
import { Button, Card } from "@/components/ui";
import { useThemeColor } from "@/hooks/use-theme-color";
import { canExplainKanji, explainKanji } from "@/lib/kanji-explainer";
import type { Kanji } from "@/types";

interface MemoryStoryCardProps {
  kanji: Kanji;
  // Direct components, e.g. 亻 and 木 for 休
  components: string[];
}

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "story"; text: string }
  | { kind: "error" };

// Memory story from Apple Intelligence. Hidden on devices without it.
export function MemoryStoryCard({ kanji, components }: MemoryStoryCardProps) {
  const { t, i18n } = useTranslation();
  const mutedColor = useThemeColor({}, "muted");
  const [state, setState] = useState<State>({ kind: "idle" });

  if (!canExplainKanji(i18n.language)) return null;

  const generate = async () => {
    setState({ kind: "loading" });
    try {
      const text = await explainKanji(kanji, components, i18n.language);
      setState({ kind: "story", text });
    } catch (error) {
      console.error("[memory-story] Generation failed:", error);
      setState({ kind: "error" });
    }
  };

  return (
    <Card variant="outlined" style={styles.card}>
      <ThemedText type="subtitle" style={styles.title}>
        {t("kanji.memoryStory")}
      </ThemedText>

      {state.kind === "loading" && <ActivityIndicator />}

      {state.kind === "story" && (
        <>
          <ThemedText style={styles.story}>{state.text}</ThemedText>
          <ThemedText style={[styles.note, { color: mutedColor }]}>
            {t("kanji.memoryStoryNote")}
          </ThemedText>
        </>
      )}

      {state.kind === "error" && (
        <ThemedText style={[styles.note, { color: mutedColor }]}>
          {t("kanji.memoryStoryError")}
        </ThemedText>
      )}

      {(state.kind === "idle" || state.kind === "error") && (
        <Button
          title={t("kanji.memoryStoryCreate")}
          onPress={generate}
          variant="secondary"
          size="small"
          style={styles.button}
        />
      )}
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
  story: {
    fontSize: 16,
    lineHeight: 24,
  },
  note: {
    fontSize: 12,
    marginTop: 8,
  },
  button: {
    marginTop: 8,
    alignSelf: "flex-start",
  },
});
