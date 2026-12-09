import React from "react";
import {
  Pressable,
  StyleSheet,
  ActivityIndicator,
  ViewStyle,
  TextStyle,
  StyleProp,
} from "react-native";
import { Text } from "@/components/app-text";
import * as Haptics from "expo-haptics";
import { useThemeColor } from "@/hooks/use-theme-color";
import { useAppStore } from "@/store";

type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
type ButtonSize = "small" | "medium" | "large";

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  icon?: React.ReactNode;
  iconPosition?: "left" | "right";
}

export function Button({
  title,
  onPress,
  variant = "primary",
  size = "medium",
  disabled = false,
  loading = false,
  style,
  textStyle,
  icon,
  iconPosition = "left",
}: ButtonProps) {
  const hapticsEnabled = useAppStore((state) => state.hapticsEnabled);
  const tintColor = useThemeColor({}, "tint");
  const textColor = useThemeColor({}, "text");
  const quietColor = useThemeColor({}, "cardBackground");
  const errorColor = useThemeColor({}, "error");

  const handlePress = () => {
    if (hapticsEnabled) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    onPress();
  };

  const getBackgroundColor = () => {
    switch (variant) {
      case "primary":
        return tintColor;
      case "secondary":
        return quietColor;
      case "outline":
      case "ghost":
        return "transparent";
      case "danger":
        return errorColor;
      default:
        return tintColor;
    }
  };

  const getTextColor = () => {
    switch (variant) {
      case "primary":
      case "danger":
        return "#FFFFFF";
      case "secondary":
        return textColor;
      case "outline":
        return tintColor;
      case "ghost":
        return textColor;
      default:
        return "#FFFFFF";
    }
  };

  const getBorderColor = () => {
    if (variant === "outline") {
      return tintColor;
    }
    return "transparent";
  };

  const sizeStyles = {
    small: { paddingVertical: 8, paddingHorizontal: 12 },
    medium: { paddingVertical: 12, paddingHorizontal: 20 },
    large: { paddingVertical: 16, paddingHorizontal: 28 },
  };

  const fontSizes = {
    small: 14,
    medium: 16,
    large: 18,
  };

  return (
    <Pressable
      onPress={handlePress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        sizeStyles[size],
        {
          backgroundColor: getBackgroundColor(),
          borderColor: getBorderColor(),
          borderWidth: variant === "outline" ? 1.5 : 0,
        },
        // Filled buttons get a darker bottom edge, like the sticker cards
        (variant === "primary" || variant === "danger") && styles.filled,
        style,
        // Disabled keeps the variant's colors, just faded, so it doesn't look like a different button
        (disabled || loading) && { opacity: 0.45 },
        pressed && { opacity: 0.75, transform: [{ scale: 0.98 }] },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={getTextColor()} size="small" />
      ) : (
        <>
          {icon && iconPosition === "left" && icon}
          <Text
            style={[
              styles.text,
              { color: getTextColor(), fontSize: fontSizes[size] },
              icon && iconPosition === "left" ? { marginLeft: 8 } : undefined,
              icon && iconPosition === "right" ? { marginRight: 8 } : undefined,
              textStyle,
            ]}
          >
            {title}
          </Text>
          {icon && iconPosition === "right" && icon}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
  },
  filled: {
    boxShadow: "0px 3px 0px rgba(0, 0, 0, 0.22)",
  },
  text: {
    fontWeight: "800",
  },
});
