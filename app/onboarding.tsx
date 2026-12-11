// First launch only (app/_layout.tsx): one question picks the starting deck,
// then the first writing session starts right away.
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/components/themed-text";
import { useThemeColor } from "@/hooks/use-theme-color";
import { BASIC_HIRAGANA } from "@/db/database";
import { ensureDeck, seedDefaultDecks } from "@/db/seed-default-decks";
import { track } from "@/lib/analytics";
import { pathStartFor } from "@/lib/learning-path";
import { useAppStore } from "@/store";

// Short first session: with trace → recall, 3 new characters are 6 reps
const FIRST_SESSION = 3;
const LEVELS = ["N4", "N3", "N2", "N1"] as const;

export default function OnboardingScreen() {
  const { t } = useTranslation();
  const [showLevels, setShowLevels] = useState(false);
  const [busy, setBusy] = useState(false);
  const background = useThemeColor({}, "background");
  const primary = useThemeColor({}, "primary");
  const muted = useThemeColor({}, "muted");
  const accentSoft = useThemeColor({}, "accentSoft");

  const start = async (level: string, deckName: string) => {
    setBusy(true);
    track("onboarding_level", { level });
    useAppStore.getState().setPathStep(pathStartFor(level));
    try {
      await seedDefaultDecks();
      const deck = await ensureDeck(deckName);
      const chars = deckName === "Hiragana" ? BASIC_HIRAGANA : deck.characters;
      router.replace(
        `/practice/character/writing?deckId=${deck.id}&characters=${encodeURIComponent(
          chars.slice(0, FIRST_SESSION).join(","),
        )}`,
      );
    } catch (error) {
      console.error("[onboarding]", error);
      router.back();
    }
  };

  const skip = () => {
    track("onboarding_level", { level: "skip" });
    router.back();
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ThemedText style={styles.hello}>ようこそ</ThemedText>
        <ThemedText type="title" style={styles.title}>
          {t("onboarding.title")}
        </ThemedText>
        <ThemedText style={[styles.subtitle, { color: muted }]}>
          {t("onboarding.subtitle")}
        </ThemedText>

        <Option
          disabled={busy}
          title={t("onboarding.new")}
          sub={t("onboarding.newSub")}
          onPress={() => start("new", "Hiragana")}
        />
        <Option
          disabled={busy}
          title={t("onboarding.kana")}
          sub={t("onboarding.kanaSub")}
          onPress={() => start("kana", "JLPT N5")}
        />
        <Option
          disabled={busy}
          title={t("onboarding.jlpt")}
          sub={t("onboarding.jlptSub")}
          onPress={() => setShowLevels(true)}
        />
        {showLevels && (
          <View style={styles.levels}>
            {LEVELS.map((level) => (
              <Pressable
                key={level}
                accessibilityRole="button"
                disabled={busy}
                onPress={() => start(level.toLowerCase(), `JLPT ${level}`)}
                style={({ pressed }) => [
                  styles.level,
                  { borderColor: primary },
                  pressed && { backgroundColor: accentSoft },
                ]}
              >
                <ThemedText style={[styles.levelText, { color: primary }]}>
                  {level}
                </ThemedText>
              </Pressable>
            ))}
          </View>
        )}

        {busy ? (
          <ActivityIndicator style={styles.footer} color={primary} />
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={skip}
            style={styles.footer}
            hitSlop={12}
          >
            <ThemedText style={{ color: muted }}>
              {t("onboarding.skip")}
            </ThemedText>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: 24,
    paddingTop: 48,
    gap: 12,
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
  },
  hello: { fontSize: 18, lineHeight: 26, textAlign: "center" },
  title: { textAlign: "center" },
  subtitle: { textAlign: "center", marginBottom: 16 },
  option: { borderWidth: 1.5, borderRadius: 18, padding: 18 },
  optionTitle: { fontSize: 18, fontWeight: "700" },
  optionSub: { fontSize: 14, marginTop: 2 },
  levels: { flexDirection: "row", gap: 10 },
  level: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
  },
  levelText: { fontSize: 17, fontWeight: "800" },
  footer: { alignSelf: "center", marginTop: 20 },
});

function Option({
  title,
  sub,
  disabled,
  onPress,
}: {
  title: string;
  sub: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const surface = useThemeColor({}, "surface");
  const border = useThemeColor({}, "border");
  const muted = useThemeColor({}, "muted");
  const accentSoft = useThemeColor({}, "accentSoft");
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        { backgroundColor: surface, borderColor: border },
        pressed && { backgroundColor: accentSoft },
      ]}
    >
      <ThemedText style={styles.optionTitle}>{title}</ThemedText>
      <ThemedText style={[styles.optionSub, { color: muted }]}>
        {sub}
      </ThemedText>
    </Pressable>
  );
}
