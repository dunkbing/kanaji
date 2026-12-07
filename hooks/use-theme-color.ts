/**
 * Theme color hooks that respect the user's theme (light/dark/system) and
 * color scheme (flavor) from the app store.
 */

import { FLAVOR_COLORS, type ThemeColors } from "@/constants/theme";
import { useColorScheme } from "react-native";
import { useAppStore } from "@/store";

export type ColorScheme = "light" | "dark";

/**
 * Get the effective color scheme based on user preference
 * Returns 'light' or 'dark' based on the theme setting in app store
 */
export function useEffectiveColorScheme(): ColorScheme {
  const systemColorScheme = useColorScheme();
  const themePreference = useAppStore((state) => state.theme);

  if (themePreference === "system") {
    return systemColorScheme === "dark" ? "dark" : "light";
  }

  return themePreference;
}

/** All colors for the current theme and color scheme. */
export function useColors(): ThemeColors {
  const theme = useEffectiveColorScheme();
  const flavor = useAppStore((state) => state.flavor);
  return (FLAVOR_COLORS[flavor] ?? FLAVOR_COLORS.matcha)[theme];
}

/**
 * Get a theme color based on the current effective theme
 */
export function useThemeColor(
  props: { light?: string; dark?: string },
  colorName: keyof ThemeColors,
) {
  const theme = useEffectiveColorScheme();
  const colors = useColors();
  return props[theme] ?? colors[colorName];
}
