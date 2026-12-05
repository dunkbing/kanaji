import { useTranslation } from "react-i18next";

// Klee One (textbook handwriting, has kanji and kana) for Japanese text. Nunito
// (rounded, covers Vietnamese) for everything else. Both embedded natively via the
// expo-font plugin (app.json); components/app-text.tsx picks Klee One per string.
export const KANJI_FONT = "Klee One";
export const UI_FONT = "Nunito";

export function useAppFont() {
  const { i18n } = useTranslation();
  // Japanese UI: nearly every label is Japanese, and native headers can't pick per string
  const body = i18n.language === "ja" ? KANJI_FONT : UI_FONT;
  return { body, heading: body };
}
