import React from "react";
import { StyleSheet, View, Pressable, Share } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";

import { IconSymbol } from "@/components/ui/icon-symbol";
import { useThemeColor } from "@/hooks/use-theme-color";
import { useResponsive } from "@/hooks/use-responsive";
import type { VocabWord } from "@/db";
import i18n from "@/i18n";

interface VocabActionBarProps {
  vocab: VocabWord;
  onAddToDeck: () => void;
}

export function VocabActionBar({ vocab, onAddToDeck }: VocabActionBarProps) {
  const router = useRouter();
  const iconColor = useThemeColor({}, "text");
  // Stacked down the right edge of the card on landscape phones
  const vertical = useResponsive().isLandscapePhone;

  const handleSharePress = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    const expression = vocab.expression || vocab.kanaExpression;
    const reading = vocab.kanaExpression;
    const meanings =
      i18n.language === "vi" && vocab.meaningsVi.length > 0
        ? vocab.meaningsVi
        : vocab.meanings;

    const shareText = [
      expression,
      reading !== expression ? `(${reading})` : "",
      meanings.slice(0, 3).join(", "),
    ]
      .filter(Boolean)
      .join(" - ");

    try {
      await Share.share({
        message: shareText,
      });
    } catch (error) {
      console.log({ error });
    }
  };

  const handleAddToDeckPress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onAddToDeck();
  };

  const handlePracticePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push(`/practice/vocab/reading?vocabIds=${vocab.id}`);
  };

  return (
    <View style={[styles.container, vertical && styles.containerVertical]}>
      {/* Practice */}
      <Pressable
        style={({ pressed }) => [styles.button, pressed && { opacity: 0.7 }]}
        onPress={handlePracticePress}
      >
        <IconSymbol name="pencil.and.outline" size={28} color={iconColor} />
      </Pressable>

      {/* Share */}
      <Pressable
        style={({ pressed }) => [styles.button, pressed && { opacity: 0.7 }]}
        onPress={handleSharePress}
      >
        <IconSymbol name="square.and.arrow.up" size={28} color={iconColor} />
      </Pressable>

      {/* Add to Deck */}
      <Pressable
        style={({ pressed }) => [styles.button, pressed && { opacity: 0.7 }]}
        onPress={handleAddToDeckPress}
      >
        <IconSymbol name="bookmark" size={28} color={iconColor} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    paddingVertical: 12,
  },
  containerVertical: {
    flexDirection: "column",
    gap: 8,
  },
  button: {
    padding: 12,
  },
});
