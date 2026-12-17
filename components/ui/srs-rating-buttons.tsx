import React from "react";
import { View, Pressable, StyleSheet } from "react-native";
import { Text } from "@/components/app-text";
import { NoteHint } from "@/components/note-card";
import { ExampleHint } from "@/components/sentence-card";
import { useTranslation } from "react-i18next";
import * as Haptics from "expo-haptics";

import {
  useThemeColor,
  useEffectiveColorScheme,
} from "@/hooks/use-theme-color";
import { useAppStore } from "@/store";
import { Colors } from "@/constants/theme";
import { fsrs, formatInterval, createNewCard } from "@/lib/fsrs";
import type { FsrsCard, FsrsRating } from "@/types";

interface SrsRatingButtonsProps {
  character: string;
  practiceType: number;
  onRatingSelect: (rating: FsrsRating, card: FsrsCard) => void;
  card?: FsrsCard | null;
  /** Example sentence above the buttons; off where the question is a sentence */
  showExample?: boolean;
}

interface RatingOption {
  rating: FsrsRating;
  label: string;
  interval: string;
  color: string;
}

export function SrsRatingButtons({
  character,
  practiceType,
  onRatingSelect,
  card: providedCard,
  showExample = true,
}: SrsRatingButtonsProps) {
  const { t } = useTranslation();
  const colorScheme = useEffectiveColorScheme();
  const hapticsEnabled = useAppStore((state) => state.hapticsEnabled);
  const textColor = useThemeColor({}, "text");

  // Get or create card
  const card = providedCard ?? createNewCard(character, practiceType);

  // Calculate intervals for each rating
  const ratingOptions: RatingOption[] = (() => {
    const intervals = fsrs.getIntervalOptions(card);

    return [
      {
        rating: "again" as FsrsRating,
        label: t("practice.again"),
        interval: formatInterval(intervals.again),
        color: Colors[colorScheme].error,
      },
      {
        rating: "hard" as FsrsRating,
        label: t("practice.hard"),
        interval: formatInterval(intervals.hard),
        color: Colors[colorScheme].srsDue,
      },
      {
        rating: "good" as FsrsRating,
        label: t("practice.good"),
        interval: formatInterval(intervals.good),
        color: Colors[colorScheme].success,
      },
      {
        rating: "easy" as FsrsRating,
        label: t("practice.easy"),
        interval: formatInterval(intervals.easy),
        color: Colors[colorScheme].srsNew,
      },
    ];
  })();

  const handlePress = (option: RatingOption) => {
    if (hapticsEnabled) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    onRatingSelect(option.rating, card);
  };

  return (
    <View style={styles.container}>
      {showExample && <ExampleHint practiceKey={character} />}
      <NoteHint noteKey={character} />
      <View style={styles.buttonsRow}>
        {ratingOptions.map((option) => (
          <Pressable
            key={option.rating}
            style={({ pressed }) => [
              styles.button,
              { borderColor: option.color },
              pressed && { opacity: 0.7 },
            ]}
            onPress={() => handlePress(option)}
          >
            <Text style={[styles.intervalText, { color: option.color }]}>
              {option.interval}
            </Text>
            <Text style={[styles.labelText, { color: textColor }]}>
              {option.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
  },
  buttonsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 6,
  },
  button: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 2,
    borderRadius: 8,
    borderWidth: 2,
    backgroundColor: "transparent",
  },
  intervalText: {
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 2,
  },
  labelText: {
    fontSize: 10,
    fontWeight: "500",
    textTransform: "uppercase",
  },
});
