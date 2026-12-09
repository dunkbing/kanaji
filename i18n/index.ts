import i18n, {
  changeLanguage as i18nChangeLanguage,
  use as loadModule,
} from "i18next";
import { initReactI18next } from "react-i18next";
import * as Localization from "expo-localization";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { en, es, ja, pt, vi, zhHans, zhHant } from "./locales";

const LANGUAGE_KEY = "@kanaji/language";

export const supportedLanguages = {
  en: { name: "English", nativeName: "English" },
  ja: { name: "Japanese", nativeName: "日本語" },
  vi: { name: "Vietnamese", nativeName: "Tiếng Việt" },
  es: { name: "Spanish", nativeName: "Español" },
  pt: { name: "Portuguese", nativeName: "Português" },
  "zh-Hans": { name: "Chinese (Simplified)", nativeName: "简体中文" },
  "zh-Hant": { name: "Chinese (Traditional)", nativeName: "繁體中文" },
} as const;

export type SupportedLanguage = keyof typeof supportedLanguages;

const resources = {
  en: { translation: en },
  ja: { translation: ja },
  vi: { translation: vi },
  es: { translation: es },
  pt: { translation: pt },
  "zh-Hans": { translation: zhHans },
  "zh-Hant": { translation: zhHant },
};

const getDeviceLanguage = (): SupportedLanguage => {
  const locale = Localization.getLocales()[0];
  const deviceLocale = locale?.languageCode;
  // Chinese: Traditional for the Hant script or Taiwan/Hong Kong/Macau, else Simplified
  if (deviceLocale === "zh") {
    const traditional =
      locale?.languageScriptCode === "Hant" ||
      ["TW", "HK", "MO"].includes(locale?.regionCode ?? "");
    return traditional ? "zh-Hant" : "zh-Hans";
  }
  if (deviceLocale && deviceLocale in supportedLanguages) {
    return deviceLocale as SupportedLanguage;
  }
  return "en";
};

export const getStoredLanguage =
  async (): Promise<SupportedLanguage | null> => {
    try {
      const stored = await AsyncStorage.getItem(LANGUAGE_KEY);
      if (stored && stored in supportedLanguages) {
        return stored as SupportedLanguage;
      }
      return null;
    } catch {
      return null;
    }
  };

export const setStoredLanguage = async (
  language: SupportedLanguage,
): Promise<void> => {
  try {
    await AsyncStorage.setItem(LANGUAGE_KEY, language);
  } catch (error) {
    console.error("Failed to store language preference:", error);
  }
};

export const initI18n = async (): Promise<void> => {
  const storedLanguage = await getStoredLanguage();
  const initialLanguage = storedLanguage || getDeviceLanguage();

  await loadModule(initReactI18next).init({
    resources,
    lng: initialLanguage,
    fallbackLng: "en",
    interpolation: {
      escapeValue: false,
    },
    react: {
      useSuspense: false,
    },
  });
};

export const changeLanguage = async (
  language: SupportedLanguage,
): Promise<void> => {
  await i18nChangeLanguage(language);
  await setStoredLanguage(language);
};

export default i18n;
