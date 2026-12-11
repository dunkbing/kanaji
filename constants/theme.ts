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

export type ThemeColors = typeof Colors.light;

/** Color schemes, same as heo-agent's flavors (apps/app/src/lib/theme.tsx). */
export const FLAVORS = [
  "matcha",
  "lagoon",
  "pink",
  "sky",
  "mango",
  "taro",
  "maple",
  "ink",
] as const;
export type Flavor = (typeof FLAVORS)[number];
export const DEFAULT_FLAVOR: Flavor = "matcha";

type Scale = Record<50 | 100 | 200 | 300 | 400 | 500 | 600 | 700, string>;

export const FLAVOR_SCALES: Record<Flavor, Scale> = {
  matcha: {
    50: "#F3FAEC",
    100: "#E6F4DA",
    200: "#CBE7B3",
    300: "#A9D58A",
    400: "#6FAE4C",
    500: "#47812E",
    600: "#3B6D25",
    700: "#2F581D",
  },
  lagoon: {
    50: "#EEF8F6",
    100: "#D7F0EC",
    200: "#B0E0D9",
    300: "#82CCC3",
    400: "#52B3A9",
    500: "#25847C",
    600: "#1F716A",
    700: "#1A5A55",
  },
  pink: {
    50: "#FFF1F6",
    100: "#FFE1EC",
    200: "#FFC4D8",
    300: "#FF9EBE",
    400: "#FB7BA6",
    500: "#F2618F",
    600: "#DE467A",
    700: "#B83462",
  },
  sky: {
    50: "#EEF7FF",
    100: "#DDF0FF",
    200: "#BDE1FF",
    300: "#8CCBFA",
    400: "#5DB2F0",
    500: "#3B9BE0",
    600: "#2580C4",
    700: "#1A6199",
  },
  mango: {
    50: "#FFF8EB",
    100: "#FFF0D6",
    200: "#FFDFA8",
    300: "#FFC970",
    400: "#FFB547",
    500: "#F59E1B",
    600: "#D9820A",
    700: "#A86206",
  },
  taro: {
    50: "#F7F3FF",
    100: "#EEE7FF",
    200: "#DACCFF",
    300: "#C2ABFA",
    400: "#A98BF0",
    500: "#8E6BE3",
    600: "#7351C9",
    700: "#573BA0",
  },
  maple: {
    50: "#FFF3EF",
    100: "#FFE3DA",
    200: "#FFC4B3",
    300: "#FF9D84",
    400: "#F27556",
    500: "#E0563C",
    600: "#C4412A",
    700: "#9C3220",
  },
  // Sumi ink: 600 is lighter than a true charcoal so tinted text stays readable in dark mode
  ink: {
    50: "#F4F5F7",
    100: "#E6E8EC",
    200: "#CBCFD6",
    300: "#A7ADB8",
    400: "#8790A0",
    500: "#6F7A89",
    600: "#5B6575",
    700: "#3F4652",
  },
};

export const FLAVOR_EMOJI: Record<Flavor, string> = {
  matcha: "🍵",
  lagoon: "🌊",
  pink: "🌸",
  sky: "🫧",
  mango: "🥭",
  taro: "🍠",
  maple: "🍁",
  ink: "🖌️",
};

const COOL = new Set<Flavor>(["lagoon", "sky", "ink"]);

/**
 * Light and dark colors for a scheme. Matcha is the hand-tuned `Colors` above;
 * the others take heo's neutrals (warm or cool family) and their accent scale.
 * SRS, success and error colors stay the same in every scheme.
 */
function buildColors(flavor: Flavor): {
  light: ThemeColors;
  dark: ThemeColors;
} {
  if (flavor === "matcha") return Colors;
  const b = FLAVOR_SCALES[flavor];
  const cool = COOL.has(flavor);
  const light = cool
    ? {
        bg: "#F6F7FB",
        border: "#ECEEF5",
        shadow: "#D2E5E1",
        ink: "#2B2D4A",
        soft: "#6E7090",
        faint: "#A9AAC0",
      }
    : {
        bg: "#FFF9F4",
        border: flavor === "pink" ? "#F7E4EC" : "#EFE6E0",
        shadow: flavor === "pink" ? "#F6DCE6" : "#EADFD7",
        ink: "#3B2A33",
        soft: "#7A6670",
        faint: "#B3A3AB",
      };
  const dark = cool
    ? {
        bg: "#0F1618",
        card: "#172124",
        cardAlt: "#1D2A2D",
        border: "#24353A",
        shadow: "#0A0F10",
        ink: "#E8F2F1",
        soft: "#A9BFC0",
        faint: "#728A8C",
        handle: "#34494E",
      }
    : {
        bg: "#161114",
        card: "#221A1E",
        cardAlt: "#2A2025",
        border: "#33262C",
        shadow: "#0E0A0C",
        ink: "#F7ECF1",
        soft: "#C9B5BE",
        faint: "#8A7780",
        handle: "#4A3840",
      };
  // White button labels sit on `tint`, so use the darker 600 step.
  // Ink's 600 is too dim on a dark background; 500 still carries white labels.
  const darkTint = flavor === "ink" ? b[500] : b[600];
  return {
    light: {
      ...Colors.light,
      text: light.ink,
      background: light.bg,
      tint: b[600],
      icon: light.soft,
      tabIconDefault: light.faint,
      tabIconSelected: b[600],
      surfaceVariant: b[50],
      border: light.border,
      primary: b[600],
      cardBorder: light.border,
      accentSoft: b[100],
      accentText: b[700],
      sticker: light.shadow,
      cardBackground: b[50],
      inputBackground: b[50],
      sheetHandle: light.border,
      divider: light.border,
      grid: light.border,
      muted: light.soft,
      placeholder: light.faint,
      chip: light.border,
    },
    dark: {
      ...Colors.dark,
      text: dark.ink,
      background: dark.bg,
      tint: darkTint,
      icon: dark.soft,
      tabIconDefault: dark.faint,
      tabIconSelected: b[400],
      surface: dark.card,
      surfaceVariant: dark.cardAlt,
      border: dark.border,
      primary: darkTint,
      card: dark.card,
      cardBorder: dark.border,
      accentSoft: `${b[500]}33`,
      accentText: b[300],
      sticker: dark.shadow,
      cardBackground: dark.cardAlt,
      inputBackground: dark.cardAlt,
      sheetBackground: dark.card,
      sheetHandle: dark.handle,
      divider: dark.border,
      grid: dark.border,
      muted: dark.soft,
      placeholder: dark.faint,
      chip: dark.border,
    },
  };
}

export const FLAVOR_COLORS = Object.fromEntries(
  FLAVORS.map((f) => [f, buildColors(f)]),
) as Record<Flavor, { light: ThemeColors; dark: ThemeColors }>;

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
