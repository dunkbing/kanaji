import React from "react";
import {
  View,
  StyleSheet,
  ViewStyle,
  Pressable,
  StyleProp,
} from "react-native";
import { useThemeColor } from "@/hooks/use-theme-color";

interface CardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  // Kept for existing callers; every card is the same "sticker" card now
  variant?: "default" | "elevated" | "outlined";
}

// Heo-style "sticker" card: white, soft border, 3px solid bottom edge.
export function Card({ children, style, onPress }: CardProps) {
  const backgroundColor = useThemeColor({}, "card");
  const borderColor = useThemeColor({}, "cardBorder");
  const sticker = useThemeColor({}, "sticker");

  const cardStyle: StyleProp<ViewStyle> = [
    styles.card,
    { backgroundColor, borderColor, boxShadow: `0px 3px 0px ${sticker}` },
    style,
  ];

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [
          cardStyle,
          pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] },
        ]}
      >
        {children}
      </Pressable>
    );
  }

  return <View style={cardStyle}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
  },
});
