import React, { useMemo } from "react";
import { View, TouchableOpacity, Text, StyleSheet } from "react-native";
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
}: SrsRatingButtonsProps) {
  const { t } = useTranslation();
  const colorScheme = useEffectiveColorScheme();
  const hapticsEnabled = useAppStore((state) => state.hapticsEnabled);
  const textColor = useThemeColor({}, "text");

  // Get or create card
  const card = useMemo(() => {
    if (providedCard) return providedCard;
    return createNewCard(character, practiceType);
  }, [providedCard, character, practiceType]);

  // Calculate intervals for each rating
  const ratingOptions: RatingOption[] = useMemo(() => {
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
  }, [card, colorScheme, t]);

  const handlePress = (option: RatingOption) => {
    if (hapticsEnabled) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    onRatingSelect(option.rating, card);
  };

  return (
    <View style={styles.container}>
      <View style={styles.buttonsRow}>
        {ratingOptions.map((option) => (
          <TouchableOpacity
            key={option.rating}
            style={[styles.button, { borderColor: option.color }]}
            onPress={() => handlePress(option)}
            activeOpacity={0.7}
          >
            <Text style={[styles.intervalText, { color: option.color }]}>
              {option.interval}
            </Text>
            <Text style={[styles.labelText, { color: textColor }]}>
              {option.label}
            </Text>
          </TouchableOpacity>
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
