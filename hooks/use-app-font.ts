import { useTranslation } from "react-i18next";

// Fonts from nihongojouzu.jp, embedded natively via the expo-font plugin (app.json).
// ponytail: Klee One / RocknRoll One have no Vietnamese glyphs (ệ, đ…), so vi keeps the system font.
export function useAppFont() {
  const { i18n } = useTranslation();
  const vi = i18n.language === "vi";
  return {
    body: vi ? undefined : "Klee One",
    heading: vi ? undefined : "RocknRoll One",
  };
}
