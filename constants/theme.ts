/**
 * Japanese-inspired color palette from kanaji-kt
 * Light theme - inspired by traditional Japanese aesthetics
 * Dark theme - inspired by traditional Japanese night aesthetics
 */

import { Platform } from "react-native";

// Light theme colors
const lightColors = {
  primary: "#8B4513", // Saddle Brown - traditional wood color
  onPrimary: "#FFFFFF",
  primaryContainer: "#D2691E", // Chocolate - warmer wood tone
  onPrimaryContainer: "#FFFFFF",
  secondary: "#2F4F4F", // Dark Slate Gray - ink color
  onSecondary: "#FFFFFF",
  secondaryContainer: "#556B2F", // Dark Olive Green - bamboo color
  onSecondaryContainer: "#FFFFFF",
  tertiary: "#8B0000", // Dark Red - traditional red
  onTertiary: "#FFFFFF",
  tertiaryContainer: "#FFF8DC", // Cornsilk - rice paper color
  onTertiaryContainer: "#2F4F4F",
  error: "#DC143C", // Crimson
  errorContainer: "#FFF5F5",
  onError: "#FFFFFF",
  onErrorContainer: "#2F4F4F",
  background: "#FFF8DC", // Cornsilk - rice paper background
  onBackground: "#2F4F4F", // Dark Slate Gray - ink color
  surface: "#FFF8DC", // Cornsilk - rice paper surface
  onSurface: "#2F4F4F",
  surfaceVariant: "#F5F5DC", // Beige - parchment color
  onSurfaceVariant: "#556B2F",
  outline: "#8B7355", // Tan - traditional border color
  outlineVariant: "#DEB887", // Burlywood - lighter border
  link: "#0066CC", // Traditional blue
  success: "#228B22", // Forest Green
  pending: "#8B7355", // Tan - neutral
  due: "#DAA520", // Goldenrod - attention
  new: "#0066CC", // Traditional blue
};

// Dark theme colors
const darkColors = {
  primary: "#D2691E", // Chocolate - warmer wood tone
  onPrimary: "#1A1A1A",
  primaryContainer: "#8B4513", // Saddle Brown
  onPrimaryContainer: "#FFFFFF",
  secondary: "#556B2F", // Dark Olive Green
  onSecondary: "#FFFFFF",
  secondaryContainer: "#2F4F4F", // Dark Slate Gray
  onSecondaryContainer: "#FFFFFF",
  tertiary: "#DC143C", // Crimson
  onTertiary: "#FFFFFF",
  tertiaryContainer: "#8B0000", // Dark Red
  onTertiaryContainer: "#FFFFFF",
  error: "#FF6B6B", // Light red
  errorContainer: "#2D1B1B",
  onError: "#1A1A1A",
  onErrorContainer: "#FFFFFF",
  background: "#1A1A1A", // Very dark gray - night sky
  onBackground: "#F5F5DC", // Beige - moonlight
  surface: "#1A1A1A", // Very dark gray
  onSurface: "#F5F5DC", // Beige
  surfaceVariant: "#2D2D2D", // Dark gray - stone color
  onSurfaceVariant: "#DEB887", // Burlywood
  outline: "#8B7355", // Tan
  outlineVariant: "#5A4A3A", // Darker tan
  link: "#4A9EFF", // Light blue
  success: "#90EE90", // Light green
  pending: "#DEB887", // Burlywood
  due: "#FFD700", // Gold
  new: "#4A9EFF", // Light blue
};

export const Colors = {
  light: {
    text: lightColors.onSurface,
    background: lightColors.background,
    tint: lightColors.primary,
    icon: lightColors.onSurfaceVariant,
    tabIconDefault: lightColors.outline,
    tabIconSelected: lightColors.primary,
    surface: lightColors.surface,
    surfaceVariant: lightColors.surfaceVariant,
    border: lightColors.outline,
    primary: lightColors.primary,
    secondary: lightColors.secondary,
    error: lightColors.error,
    success: lightColors.success,
    link: lightColors.link,
    card: lightColors.surface,
    cardBorder: lightColors.outlineVariant,
    // SRS status colors
    srsNew: lightColors.new,
    srsLearning: '#FF9800', // Orange
    srsDue: lightColors.due,
    srsMastered: lightColors.success,
  },
  dark: {
    text: darkColors.onSurface,
    background: darkColors.background,
    tint: darkColors.primary,
    icon: darkColors.onSurfaceVariant,
    tabIconDefault: darkColors.outline,
    tabIconSelected: darkColors.primary,
    surface: darkColors.surface,
    surfaceVariant: darkColors.surfaceVariant,
    border: darkColors.outline,
    primary: darkColors.primary,
    secondary: darkColors.secondary,
    error: darkColors.error,
    success: darkColors.success,
    link: darkColors.link,
    card: darkColors.surfaceVariant,
    cardBorder: darkColors.outlineVariant,
    // SRS status colors
    srsNew: darkColors.new,
    srsLearning: '#FFB74D', // Light orange
    srsDue: darkColors.due,
    srsMastered: darkColors.success,
  },
};

export const Fonts = Platform.select({
  ios: {
    sans: "system-ui",
    serif: "ui-serif",
    rounded: "ui-rounded",
    mono: "ui-monospace",
  },
  default: {
    sans: "normal",
    serif: "serif",
    rounded: "normal",
    mono: "monospace",
  },
  web: {
    sans: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    serif: "Georgia, 'Times New Roman', serif",
    rounded:
      "'SF Pro Rounded', 'Hiragino Maru Gothic ProN', Meiryo, 'MS PGothic', sans-serif",
    mono: "SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
  },
});
