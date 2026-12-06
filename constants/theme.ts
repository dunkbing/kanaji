/**
 * Heo Agent's "Matcha" flavor (heo-agent apps/app/src/lib/theme.tsx), which matches
 * the green 字 app icon: green-cream neutrals with olive ink, one green accent in
 * light and dark, pastel SRS colors. Mockup: mockups/ui-proposal.html.
 */

import { Platform } from "react-native";

export const Colors = {
  light: {
    text: "#2E3328",
    background: "#F7F8F1",
    // Accent. White text on it is 4.7:1
    tint: "#47812E",
    icon: "#6A7262",
    tabIconDefault: "#A3AA98",
    tabIconSelected: "#47812E",
    surface: "#FFFFFF",
    surfaceVariant: "#F1F4EA",
    border: "#DCE3CF",
    primary: "#47812E",
    secondary: "#3B9BE0",
    error: "#EF4444",
    success: "#6FAE4C",
    link: "#2580C4",
    card: "#FFFFFF",
    cardBorder: "#E6EADB",
    // Accent background for chips, selected rows and icon tiles
    accentSoft: "#E6F4DA",
    // Accent text/icons on accentSoft (and on the background)
    accentText: "#47812E",
    // 3px bottom edge under cards ("sticker" cards)
    sticker: "#DCE5CF",
    // SRS status colors
    srsNew: "#3B9BE0",
    srsLearning: "#F59E1B",
    srsDue: "#DE467A",
    srsMastered: "#6FAE4C",
    // Sunken fills (inputs, tiles inside cards)
    cardBackground: "#F1F4EA",
    inputBackground: "#F1F4EA",
    sheetBackground: "#FFFFFF",
    sheetHandle: "#DCE3CF",
    divider: "#E6EADB",
    grid: "#E6EADB",
    muted: "#6A7262",
    placeholder: "#A3AA98",
    chip: "#E6EADB",
  },
  dark: {
    text: "#EDF2E7",
    background: "#111510",
    // Same green family as light; white text on it is 4.1:1 (bold button labels)
    tint: "#4E8C33",
    icon: "#B5C0AA",
    tabIconDefault: "#7F8A76",
    tabIconSelected: "#6FAE4C",
    surface: "#1A2018",
    surfaceVariant: "#20281D",
    border: "#2A3426",
    primary: "#4E8C33",
    secondary: "#5DB2F0",
    error: "#F87171",
    success: "#A9D58A",
    link: "#5DB2F0",
    card: "#1A2018",
    cardBorder: "#2A3426",
    accentSoft: "#24331D",
    accentText: "#8FC46E",
    sticker: "#0A0C09",
    srsNew: "#5DB2F0",
    srsLearning: "#FFB547",
    srsDue: "#FB7BA6",
    srsMastered: "#A9D58A",
    cardBackground: "#20281D",
    inputBackground: "#20281D",
    sheetBackground: "#1A2018",
    sheetHandle: "#3A4634",
    divider: "#2A3426",
    grid: "#2A3426",
    muted: "#B5C0AA",
    placeholder: "#7F8A76",
    chip: "#2A3426",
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
export const HairlineColor = "rgba(110, 125, 95, 0.22)";
