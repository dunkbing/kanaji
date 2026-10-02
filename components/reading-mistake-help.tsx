import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/components/themed-text";
import { Button } from "@/components/ui";
import { useThemeColor } from "@/hooks/use-theme-color";
import {
  canExplainKanji,
  explainReadingMistake,
  type ReadingMistake,
} from "@/lib/kanji-explainer";

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "text"; text: string }
  | { kind: "error" };

// "Why?" after picking a wrong reading, answered by Apple Intelligence.
// Give it a new `key` per question so it resets. Hidden without Apple Intelligence.
export function ReadingMistakeHelp({ mistake }: { mistake: ReadingMistake }) {
  const { t, i18n } = useTranslation();
  const mutedColor = useThemeColor({}, "muted");
  const [state, setState] = useState<State>({ kind: "idle" });

  if (!canExplainKanji(i18n.language)) return null;

  const explain = async () => {
    setState({ kind: "loading" });
    try {
      setState({
        kind: "text",
        text: await explainReadingMistake(mistake, i18n.language),
      });
    } catch (error) {
      console.error("[reading-mistake] Explanation failed:", error);
      setState({ kind: "error" });
    }
  };

  return (
    <View style={styles.container}>
      {state.kind === "loading" && <ActivityIndicator />}
      {state.kind === "text" && (
        <ThemedText style={styles.text}>{state.text}</ThemedText>
      )}
      {state.kind === "error" && (
        <ThemedText style={[styles.text, { color: mutedColor }]}>
          {t("practice.whyWrongError")}
        </ThemedText>
      )}
      {(state.kind === "idle" || state.kind === "error") && (
        <Button
          title={t("practice.whyWrong")}
          onPress={explain}
          variant="ghost"
          size="small"
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    marginTop: 12,
    paddingHorizontal: 8,
  },
  text: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
});
