import type { ReactNode, Ref } from "react";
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

import i18n from "@/i18n";
import { KANJI_FONT, useAppFont } from "@/hooks/use-app-font";

// Kana, kanji and half-width katakana
const JAPANESE = /[぀-ヿ㐀-鿿豈-﫿ｦ-ﾟ]/;

// Hiragana, katakana and half-width katakana
const KANA = /[぀-ヿｦ-ﾟ]/;
// A lone kanji is what the learner studies; longer Han-only text is a Chinese label (a missing glyph would mix fonts)
const STUDY_KANJI = /^[㐀-鿿豈-﫿々〆ヶ]$/;

const textOf = (children: ReactNode): string =>
  typeof children === "string"
    ? children
    : Array.isArray(children)
      ? children.filter((c): c is string => typeof c === "string").join("")
      : "";

/**
 * The UI font, or Klee One when the text contains Japanese. With a Chinese UI,
 * Han-only sentences are Chinese labels: they get the system font (PingFang),
 * since Klee One lacks most Simplified characters. Kana or a lone kanji/word
 * keeps Klee One, so kanji show their Japanese shapes.
 */
export const fontFor = (family: string | undefined, children: ReactNode) => {
  const text = textOf(children);
  if (!family || !JAPANESE.test(text)) return family;
  if (
    i18n.language?.startsWith("zh") &&
    !KANA.test(text) &&
    !STUDY_KANJI.test(text.trim())
  )
    return undefined;
  return KANJI_FONT;
};

// Only weights that are embedded exist: Klee One 400/600, Nunito 400/600/700/800.
// Any other weight makes iOS fall back to the system font, so snap to one that does.
export function withAppFont(
  family: string | undefined,
  style: StyleProp<TextStyle>,
): StyleProp<TextStyle> {
  if (!family) return style;
  const w = StyleSheet.flatten(style)?.fontWeight;
  const n = w === "bold" ? 700 : Number(w) || 400;
  const fontWeight =
    family === KANJI_FONT
      ? n >= 600
        ? "600"
        : "400"
      : n >= 800
        ? "800"
        : n >= 700
          ? "700"
          : n >= 600
            ? "600"
            : "400";
  return [style, { fontFamily: family, fontWeight }];
}

// Drop-in Text/TextInput that use the app font. RN has no global default font.
export function Text({ style, ...rest }: TextProps) {
  const { body } = useAppFont();
  return (
    <RNText
      style={withAppFont(fontFor(body, rest.children), style)}
      {...rest}
    />
  );
}

export function TextInput({
  style,
  ...rest
}: TextInputProps & { ref?: Ref<TextInputInstance> }) {
  const { body } = useAppFont();
  return (
    <RNTextInput
      style={withAppFont(fontFor(body, rest.value), style)}
      {...rest}
    />
  );
}
