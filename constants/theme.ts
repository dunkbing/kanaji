/**
 * Japanese-inspired color palette from kanaji-kt
 * Light theme - inspired by traditional Japanese aesthetics
 * Dark theme - inspired by traditional Japanese night aesthetics
 */

import { Platform } from "react-native";

// Light theme colors - Studio Ghibli inspired
// Inspired by the soft, dreamy palette of Ghibli films like Totoro, Spirited Away, Howl's Moving Castle
const lightColors = {
  primary: "#4A7C59", // Totoro forest green - lush woodland
  onPrimary: "#FFFFFF",
  primaryContainer: "#E8F5E9",
  onPrimaryContainer: "#2E5A3A",
  secondary: "#6B8CAE", // Ghibli sky blue - soft afternoon sky
  onSecondary: "#FFFFFF",
  secondaryContainer: "#E3EDF7",
  onSecondaryContainer: "#3D5A73",
  tertiary: "#C17F59", // Calcifer warm orange - cozy hearth
  onTertiary: "#FFFFFF",
  tertiaryContainer: "#FDEEE6",
  onTertiaryContainer: "#8B5A3C",
  error: "#C25B56", // Soft red
  errorContainer: "#FDEAEA",
  onError: "#FFFFFF",
  onErrorContainer: "#8B3D39",
  background: "#F9F6F0", // Warm cream - like aged paper in Ghibli films
  onBackground: "#3D3D3D", // Soft dark gray - gentle on eyes
  surface: "#FFFFFF", // Clean white cards
  onSurface: "#3D3D3D",
  surfaceVariant: "#F3EFE7", // Warm light gray
  onSurfaceVariant: "#6B6B6B",
  outline: "#D4CFC4", // Warm border
  outlineVariant: "#E8E4DB", // Subtle warm border
  link: "#5B8DB8", // Soft blue
  success: "#6B9B7A", // Soft forest green
  pending: "#D4A574", // Warm amber
  due: "#C9A227", // Golden - like Ghibli sunlight
  new: "#5B8DB8", // Sky blue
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
  surface: "#242120", // Warm charcoal, one step above background
  onSurface: "#F5F5DC", // Beige
  surfaceVariant: "#2D2D2D", // Dark gray - stone color
  onSurfaceVariant: "#DEB887", // Burlywood
  outline: "#8B7355", // Tan
  outlineVariant: "#5A4A3A", // Darker tan
  link: "#4A9EFF", // Light blue
  success: "#7FB88A", // Soft green (less neon)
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
    tabIconDefault: "#A8A29E", // Warm gray for inactive tabs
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
    cardBorder: lightColors.outline,
    // SRS status colors
    srsNew: lightColors.new,
    srsLearning: "#D4A574", // Warm amber - Calcifer glow
    srsDue: lightColors.due,
    srsMastered: lightColors.success,
    // UI element colors
    // Warm neutrals to match the cream background (not cool Tailwind grays)
    cardBackground: lightColors.surfaceVariant,
    inputBackground: lightColors.surfaceVariant,
    sheetBackground: lightColors.surface,
    sheetHandle: lightColors.outline,
    divider: lightColors.outlineVariant,
    grid: lightColors.outlineVariant,
    muted: "#78716C",
    placeholder: "#A8A29E",
    chip: lightColors.outlineVariant,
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
    srsLearning: "#FFB74D", // Light orange
    srsDue: darkColors.due,
    srsMastered: darkColors.success,
    // UI element colors
    // Warm dark neutrals, lifted above the background so cards read as layers
    cardBackground: "#262321",
    inputBackground: "#2A2724",
    sheetBackground: "#242120",
    sheetHandle: "#57504A",
    divider: "#3A3531",
    grid: "#33302C",
    muted: "#A8A29E",
    placeholder: "#78716C",
    chip: "#3A3531",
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

// Hairline border that reads on both light and dark backgrounds.
// Use in static StyleSheets where the `divider` theme token isn't reachable.
export const HairlineColor = "rgba(128, 120, 110, 0.22)";
