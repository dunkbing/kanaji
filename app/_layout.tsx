import { useEffect, useState } from "react";
import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider,
} from "@react-navigation/native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import "react-native-reanimated";
import { I18nextProvider } from "react-i18next";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";

import { useColorScheme } from "@/hooks/use-color-scheme";
import i18n, { initI18n } from "@/i18n";
import {
  initUserDatabase,
  initAppDataDatabase,
  seedDefaultDecks,
} from "@/db/database";
import { useAppStore } from "@/store";

// Prevent splash screen from auto-hiding
SplashScreen.preventAutoHideAsync();

export const unstable_settings = {
  anchor: "(tabs)",
};

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const [isReady, setIsReady] = useState(false);
  const theme = useAppStore((state) => state.theme);
  const setInitialized = useAppStore((state) => state.setInitialized);

  // Determine actual theme based on setting
  const actualTheme =
    theme === "system" ? colorScheme : theme === "dark" ? "dark" : "light";

  useEffect(() => {
    async function prepare() {
      try {
        // Initialize i18n
        await initI18n();

        // Initialize databases
        await Promise.all([initUserDatabase(), initAppDataDatabase()]);

        // Seed default decks with characters (after both DBs are ready)
        await seedDefaultDecks();

        setInitialized(true);
      } catch (error) {
        console.error("Initialization error:", error);
      } finally {
        setIsReady(true);
        await SplashScreen.hideAsync();
      }
    }

    prepare();
  }, [setInitialized]);

  if (!isReady) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <BottomSheetModalProvider>
        <I18nextProvider i18n={i18n}>
          <ThemeProvider
            value={actualTheme === "dark" ? DarkTheme : DefaultTheme}
          >
            <Stack>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen
                name="kanji/[character]"
                options={{
                  title: "Kanji Details",
                  presentation: "card",
                }}
              />
              <Stack.Screen
                name="practice/writing"
                options={{
                  title: "Writing Practice",
                  presentation: "fullScreenModal",
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="practice/reading"
                options={{
                  title: "Reading Practice",
                  presentation: "fullScreenModal",
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="deck/[id]"
                options={{
                  title: "Deck Details",
                  presentation: "card",
                }}
              />
              <Stack.Screen
                name="deck/edit/[id]"
                options={{
                  title: "Edit Deck",
                  presentation: "modal",
                }}
              />
              <Stack.Screen
                name="deck/create"
                options={{
                  title: "Create Deck",
                  presentation: "modal",
                }}
              />
              <Stack.Screen
                name="modal"
                options={{ presentation: "modal", title: "Modal" }}
              />
            </Stack>
            <StatusBar style="auto" />
          </ThemeProvider>
        </I18nextProvider>
      </BottomSheetModalProvider>
    </GestureHandlerRootView>
  );
}
