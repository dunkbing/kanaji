import i18n, {
  changeLanguage as i18nChangeLanguage,
  use as loadModule,
} from "i18next";
import { initReactI18next } from "react-i18next";
import * as Localization from "expo-localization";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { en, es, ja, pt, vi } from "./locales";

const LANGUAGE_KEY = "@kanaji/language";

export const supportedLanguages = {
  en: { name: "English", nativeName: "English" },
  ja: { name: "Japanese", nativeName: "日本語" },
  vi: { name: "Vietnamese", nativeName: "Tiếng Việt" },
  es: { name: "Spanish", nativeName: "Español" },
  pt: { name: "Portuguese", nativeName: "Português" },
} as const;

export type SupportedLanguage = keyof typeof supportedLanguages;

const resources = {
  en: { translation: en },
  ja: { translation: ja },
  vi: { translation: vi },
  es: { translation: es },
  pt: { translation: pt },
};

const getDeviceLanguage = (): SupportedLanguage => {
  const deviceLocale = Localization.getLocales()[0]?.languageCode;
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
