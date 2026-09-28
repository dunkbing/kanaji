import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import { Theme, ThemeProvider } from "expo-router/react-navigation";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import "react-native-reanimated";
import { I18nextProvider } from "react-i18next";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import mobileAds, { MaxAdContentRating } from "react-native-google-mobile-ads";
import { vexo } from "vexo-analytics";

import { useEffectiveColorScheme } from "@/hooks/use-theme-color";
import { Colors } from "@/constants/theme";
import i18n, { initI18n } from "@/i18n";
import {
  initUserDatabase,
  initAppDataDatabase,
  seedDefaultDecks,
} from "@/db/database";
import { useAppStore, usePurchaseStore } from "@/store";
import { PaywallModal } from "@/components/paywall-modal";
import { performFullSync } from "@/lib/icloud-sync";
import { syncDatabase as syncWidgetDatabase } from "@/modules/widget-data-sync";
import { DEMO_MODE } from "@/lib/demo";
import { seedDemoData } from "@/lib/demo-seed";

if (!__DEV__) {
  vexo(process.env.EXPO_PUBLIC_VEXO_TOKEN ?? "");
}

SplashScreen.setOptions({
  fade: true,
});
SplashScreen.preventAutoHideAsync();

export const unstable_settings = {
  anchor: "(tabs)",
};

const LightNavigationTheme: Theme = {
  dark: false,
  colors: {
    primary: Colors.light.primary,
    background: Colors.light.background,
    card: Colors.light.card,
    text: Colors.light.text,
    border: Colors.light.border,
    notification: Colors.light.error,
  },
  fonts: {
    regular: { fontFamily: "System", fontWeight: "400" },
    medium: { fontFamily: "System", fontWeight: "500" },
    bold: { fontFamily: "System", fontWeight: "700" },
    heavy: { fontFamily: "System", fontWeight: "900" },
  },
};

const DarkNavigationTheme: Theme = {
  dark: true,
  colors: {
    primary: Colors.dark.primary,
    background: Colors.dark.background,
    card: Colors.dark.card,
    text: Colors.dark.text,
    border: Colors.dark.border,
    notification: Colors.dark.error,
  },
  fonts: {
    regular: { fontFamily: "System", fontWeight: "400" },
    medium: { fontFamily: "System", fontWeight: "500" },
    bold: { fontFamily: "System", fontWeight: "700" },
    heavy: { fontFamily: "System", fontWeight: "900" },
  },
};

export default function RootLayout() {
  const [isReady, setIsReady] = useState(false);
  const setInitialized = useAppStore((state) => state.setInitialized);
  const iCloudSyncEnabled = useAppStore((state) => state.iCloudSyncEnabled);
  const initializePurchases = usePurchaseStore((state) => state.initialize);
  const colorScheme = useEffectiveColorScheme();

  useEffect(() => {
    async function prepare() {
      try {
        await initI18n();

        // databases
        await Promise.all([initUserDatabase(), initAppDataDatabase()]);

        if (DEMO_MODE) {
          // Store captures: seeded learner data, premium (no ads/paywall), no
          // network services. Dev builds only (see lib/demo.ts).
          await seedDemoData();
          usePurchaseStore.setState({ isPremium: true, isInitialized: true });
          setInitialized(true);
          setIsReady(true);
          return;
        }

        // Seed default decks with characters (after both DBs are ready)
        void seedDefaultDecks();

        // Sync database to App Group for widget (iOS only)
        if (Platform.OS === "ios") {
          void syncWidgetDatabase();
        }

        // iCloud sync on launch (if enabled)
        if (Platform.OS === "ios" && iCloudSyncEnabled) {
          void performFullSync().catch((error) => {
            console.log("[icloud-sync] Initial sync failed:", error);
          });
        }

        // Ads SDK - Configure for Families policy compliance
        void mobileAds()
          .setRequestConfiguration({
            // COPPA compliance - treats all users as children
            tagForChildDirectedTreatment: true,
            // EU consent compliance - treats users as under consent age
            tagForUnderAgeOfConsent: true,
            // Only show G-rated (family-friendly) ads
            maxAdContentRating: MaxAdContentRating.G,
          })
          .then(() => mobileAds().initialize())
          .then((adapterStatuses) => {
            console.log("ads initialized", { adapterStatuses });
          });

        // RevenueCat
        void initializePurchases();

        setInitialized(true);
      } catch (error) {
        console.error("Initialization error:", error);
      }
      setIsReady(true);
    }

    prepare();
  }, [setInitialized, initializePurchases, iCloudSyncEnabled]);

  useEffect(() => {
    if (isReady) {
      SplashScreen.hide();
    }
  }, [isReady]);

  // Sync when app comes to foreground
  useEffect(() => {
    if (Platform.OS !== "ios" || !iCloudSyncEnabled || DEMO_MODE) {
      return;
    }

    const subscription = AppState.addEventListener("change", (nextAppState) => {
      if (nextAppState === "active") {
        void performFullSync().catch((error) => {
          console.log("[icloud-sync] Background sync failed:", error);
        });
      }
    });

    return () => {
      subscription.remove();
    };
  }, [iCloudSyncEnabled]);

  if (!isReady) {
    return null;
  }

  const navigationTheme =
    colorScheme === "dark" ? DarkNavigationTheme : LightNavigationTheme;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <I18nextProvider i18n={i18n}>
          <ThemeProvider value={navigationTheme}>
            <Stack>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="demo" options={{ headerShown: false, animation: "none" }} />
              <Stack.Screen
                name="kanji/[character]"
                options={{
                  title: "Kanji Details",
                  presentation: "card",
                }}
              />
              <Stack.Screen
                name="practice/character/writing"
                options={{
                  title: "Writing Practice",
                  presentation: "fullScreenModal",
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="practice/character/reading"
                options={{
                  title: "Reading Practice",
                  presentation: "fullScreenModal",
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="practice/vocab/reading"
                options={{
                  title: "Vocab Reading Practice",
                  presentation: "fullScreenModal",
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="practice/vocab/writing"
                options={{
                  title: "Vocab Writing Practice",
                  presentation: "fullScreenModal",
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="deck/character/[id]"
                options={{
                  title: "Deck Details",
                  presentation: "card",
                }}
              />
              <Stack.Screen
                name="deck/character/edit/[id]"
                options={{
                  title: "Edit Deck",
                  presentation: "modal",
                }}
              />
              <Stack.Screen
                name="deck/vocab/[id]"
                options={{
                  title: "Vocab Deck Details",
                  presentation: "card",
                }}
              />
              <Stack.Screen
                name="deck/vocab/edit/[id]"
                options={{
                  title: "Edit Vocab Deck",
                  presentation: "modal",
                }}
              />
              <Stack.Screen
                name="vocab/[id]"
                options={{
                  title: "Vocabulary",
                  presentation: "card",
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
                name="settings"
                options={{
                  title: "Settings",
                  presentation: "modal",
                }}
              />
              <Stack.Screen
                name="modal"
                options={{ presentation: "modal", title: "Modal" }}
              />
            </Stack>
            <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
            <PaywallModal />
          </ThemeProvider>
        </I18nextProvider>
    </GestureHandlerRootView>
  );
}
