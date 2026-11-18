import type { Ref } from "react";
import {
  StyleSheet,
  Text as RNText,
  TextInput as RNTextInput,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type TextInputInstance,
} from "react-native";

import { useAppFont } from "@/hooks/use-app-font";

// Klee One ships 400/600 and RocknRoll One only 400; any other weight makes iOS
// fall back to the system font, so clamp the weight to a face that exists.
export function withAppFont(
  family: string | undefined,
  style: StyleProp<TextStyle>,
): StyleProp<TextStyle> {
  if (!family) return style;
  const weight = StyleSheet.flatten(style)?.fontWeight;
  const bold = weight === "bold" || Number(weight) >= 600;
  return [
    style,
    { fontFamily: family, fontWeight: bold && family === "Klee One" ? "600" : "400" },
  ];
}

// Drop-in Text/TextInput that use the app font. RN has no global default font.
export function Text({ style, ...rest }: TextProps) {
  const { body } = useAppFont();
  return <RNText style={withAppFont(body, style)} {...rest} />;
}

export function TextInput({
  style,
  ...rest
}: TextInputProps & { ref?: Ref<TextInputInstance> }) {
  const { body } = useAppFont();
  return <RNTextInput style={withAppFont(body, style)} {...rest} />;
}
