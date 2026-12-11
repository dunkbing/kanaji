// Fallback for using MaterialIcons on Android and web.

import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { SymbolWeight } from "expo-symbols";
import { ComponentProps } from "react";
import { type ColorValue, type StyleProp, type TextStyle } from "react-native";

type MaterialIconName = ComponentProps<typeof MaterialIcons>["name"];

/**
 * Add your SF Symbols to Material Icons mappings here.
 * - see Material Icons in the [Icons Directory](https://icons.expo.fyi).
 * - see SF Symbols in the [SF Symbols](https://developer.apple.com/sf-symbols/) app.
 */
const MAPPING = {
  "house.fill": "home",
  "paperplane.fill": "send",
  "chevron.left.forwardslash.chevron.right": "code",
  "chevron.right": "chevron-right",
  "chevron.left": "arrow-back",
  "sidebar.left": "view-sidebar",
  "sidebar.right": "view-sidebar",
  "pencil.and.outline": "edit",
  magnifyingglass: "search",
  "character.ja": "translate",
  "gearshape.fill": "settings",
  eye: "visibility",
  xmark: "close",
  "ladybug.fill": "bug-report",
  "play.fill": "play-arrow",
  sparkles: "auto-awesome",
  "star.fill": "star",
  "book.fill": "menu-book",
  "rectangle.fill.on.rectangle.fill": "style",
  "square.and.arrow.up": "share",
  bookmark: "bookmark",
  "doc.text.fill": "description",
  "plus.circle": "add-circle-outline",
  "speaker.wave.2": "volume-up",
  headphones: "headphones",
  "stop.circle": "stop-circle",
  "ellipsis.circle": "more-horiz",
} satisfies Record<string, MaterialIconName>;

export type IconSymbolName = keyof typeof MAPPING;

/**
 * An icon component that uses native SF Symbols on iOS, and Material Icons on Android and web.
 * This ensures a consistent look across platforms, and optimal resource usage.
 * Icon `name`s are based on SF Symbols and require manual mapping to Material Icons.
 */
export function IconSymbol({
  name,
  size = 24,
  color,
  style,
}: {
  name: IconSymbolName;
  size?: number;
  color: ColorValue;
  style?: StyleProp<TextStyle>;
  weight?: SymbolWeight;
}) {
  return (
    <MaterialIcons
      size={size}
      name={MAPPING[name]}
      style={[{ color }, style]}
    />
  );
}
