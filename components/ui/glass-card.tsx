import React from "react";
import {
  View,
  StyleSheet,
  ViewStyle,
  Pressable,
  StyleProp,
} from "react-native";
import {
  GlassView,
  GlassStyle,
  isLiquidGlassAvailable,
} from "expo-glass-effect";
import { useThemeColor } from "@/hooks/use-theme-color";

interface GlassCardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  /**
   * Liquid glass style. Only applies on devices that support it (iOS 26+).
   * @default 'regular'
   */
  glassEffectStyle?: GlassStyle;
  /**
   * Optional tint color for the glass effect.
   */
  tintColor?: string;
  /**
   * Whether the glass effect reacts to touch.
   * @default false
   */
  isInteractive?: boolean;
}

/**
 * A card that renders Apple's liquid glass effect on supported devices
 * (iOS 26+) and gracefully falls back to a themed solid card elsewhere.
 */
export function GlassCard({
  children,
  style,
  onPress,
  glassEffectStyle = "regular",
  tintColor,
  isInteractive = false,
}: GlassCardProps) {
  const backgroundColor = useThemeColor({}, "card");

  // Fallback to a regular themed card when liquid glass isn't available.
  if (!isLiquidGlassAvailable()) {
    const fallbackStyle: StyleProp<ViewStyle> = [
      styles.card,
      { backgroundColor },
      style,
    ];

    if (onPress) {
      return (
        <Pressable
          onPress={onPress}
          style={({ pressed }) => [fallbackStyle, pressed && { opacity: 0.7 }]}
        >
          {children}
        </Pressable>
      );
    }
    return <View style={fallbackStyle}>{children}</View>;
  }

  const glass = (
    <GlassView
      style={[styles.card, style]}
      glassEffectStyle={glassEffectStyle}
      tintColor={tintColor}
      isInteractive={isInteractive}
    >
      {children}
    </GlassView>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => pressed && { opacity: 0.8 }}
      >
        {glass}
      </Pressable>
    );
  }

  return glass;
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 12,
    padding: 16,
    overflow: "hidden",
  },
});
