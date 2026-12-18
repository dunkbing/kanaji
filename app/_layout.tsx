import { useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { Theme, ThemeProvider } from "expo-router/react-navigation";
import {
  router,
  Stack,
  useNavigationContainerRef,
  usePathname,
} from "expo-router";
import * as Sentry from "@sentry/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import "react-native-reanimated";
import { I18nextProvider } from "react-i18next";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { useColors, useEffectiveColorScheme } from "@/hooks/use-theme-color";
import { KANJI_FONT, useAppFont } from "@/hooks/use-app-font";
import type { ThemeColors } from "@/constants/theme";
import i18n, { initI18n } from "@/i18n";
import { initUserDatabase, initAppDataDatabase } from "@/db/database";
import { seedDefaultDecks } from "@/db/seed-default-decks";
import { migrateSQLiteToUserStore, userStore } from "@/db/user-store";
import { useAppStore, usePurchaseStore } from "@/store";
import { PaywallModal } from "@/components/paywall-modal";
import { syncDatabase as syncWidgetDatabase } from "@/modules/widget-data-sync";
import { syncTodayWidget } from "@/lib/widget-snapshot";
import { isDriveSyncAvailable, syncWithDrive } from "@/lib/drive-sync";
import { syncKanjiOfTheDay } from "@/lib/kanji-of-the-day";
import { prefetchPracticeDecks } from "@/lib/practice-decks";
import { initAds } from "@/lib/ads";
import { DEMO_MODE } from "@/lib/demo";
import { seedDemoData } from "@/lib/demo-seed";
import { initAnalytics, markNewInstall, trackScreen } from "@/lib/analytics";
import { initSentry, navigationIntegration } from "@/lib/sentry";
// Side effect: the foreground notification handler (inline requires would defer it)
import "@/lib/notifications";

initSentry();
initAnalytics();

SplashScreen.setOptions({
  fade: true,
});
SplashScreen.preventAutoHideAsync();

export const unstable_settings = {
  anchor: "(tabs)",
};

const navigationThemeFor = (colors: ThemeColors, dark: boolean): Theme => ({
  dark,
  colors: {
    primary: colors.primary,
    background: colors.background,
    card: colors.card,
    text: colors.text,
    border: colors.border,
    notification: colors.error,
  },
  fonts: {
    regular: { fontFamily: "System", fontWeight: "400" },
    medium: { fontFamily: "System", fontWeight: "500" },
    bold: { fontFamily: "System", fontWeight: "700" },
    heavy: { fontFamily: "System", fontWeight: "900" },
  },
});

function RootLayout() {
  const navigationRef = useNavigationContainerRef();
  useEffect(() => {
    navigationIntegration.registerNavigationContainer(navigationRef);
  }, [navigationRef]);
  const [isReady, setIsReady] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [deferAds, setDeferAds] = useState(false);
  const sawOnboarding = useRef(false);
  const pathname = usePathname();
  const setInitialized = useAppStore((state) => state.setInitialized);
  const initializePurchases = usePurchaseStore((state) => state.initialize);
  const colorScheme = useEffectiveColorScheme();
  const colors = useColors();
  const { body: appFont } = useAppFont();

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

        // iOS: copy pre-SwiftData user data over once, before anything reads it.
        // A failure is retried next launch; the SQLite data stays untouched.
        await migrateSQLiteToUserStore().catch((error) => {
          console.error("[user-store] SQLite migration failed:", error);
        });

        // Fresh install: nothing seeded and no decks (an iCloud restore has decks)
        const freshInstall =
          (await AsyncStorage.getItem("has_seeded_decks")) !== "true" &&
          (await userStore.listDecks("letter")).length === 0;
        if (freshInstall) {
          setNeedsOnboarding(true);
          setDeferAds(true);
          // Beginners: graded from their mistakes, no Again/Hard/Good/Easy
          useAppStore.getState().setAutoRate(true);
          void markNewInstall();
        }

        // Seed default decks with characters (after both DBs are ready)
        void seedDefaultDecks();

        // Sync database to App Group for widget (iOS only)
        if (Platform.OS === "ios") {
          void syncWidgetDatabase();
        }
        void syncTodayWidget();
        void syncKanjiOfTheDay();
        void prefetchPracticeDecks();

        // Ads: consent where required, then the SDK (lib/ads.ts). A fresh
        // install waits until after onboarding and the first practice.
        if (!freshInstall) {
          initAds().catch((error) => console.log("Ads init:", error));
        }

        // RevenueCat
        void initializePurchases();

        setInitialized(true);
      } catch (error) {
        console.error("Initialization error:", error);
      }
      setIsReady(true);
    }

    prepare();
  }, [setInitialized, initializePurchases]);

  useEffect(() => {
    if (isReady) {
      SplashScreen.hide();
    }
  }, [isReady]);

  useEffect(() => {
    if (isReady && needsOnboarding) router.push("/onboarding");
  }, [isReady, needsOnboarding]);

  useEffect(() => {
    if (isReady) trackScreen(pathname);
  }, [isReady, pathname]);

  // First launch: no consent form or banner over onboarding and the first
  // session; start ads once the user is back out of both.
  useEffect(() => {
    if (!deferAds) return;
    if (pathname.startsWith("/onboarding")) sawOnboarding.current = true;
    if (!sawOnboarding.current || /^\/(onboarding|practice)/.test(pathname)) {
      return;
    }
    setDeferAds(false);
    initAds().catch((error) => console.log("Ads init:", error));
  }, [deferAds, pathname]);

  // Refresh the widgets whenever the app is left: the "Today" widget for
  // reviews rated during practice, Android's kanji of the day for a language change.
  useEffect(() => {
    if (!isReady) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "background") return;
      void syncTodayWidget();
      void syncKanjiOfTheDay();
    });
    return () => sub.remove();
  }, [isReady]);

  // Google Drive sync (Android, when turned on): at launch, when coming back
  // after a while, and when leaving the app. Never shows a sign-in screen.
  useEffect(() => {
    if (!isReady || !isDriveSyncAvailable) return;
    const sync = (minGapMs: number) => {
      const { driveSyncEnabled, driveLastSync, setDriveSync } =
        useAppStore.getState();
      if (!driveSyncEnabled || Date.now() - (driveLastSync ?? 0) < minGapMs)
        return;
      syncWithDrive(false)
        .then((at) => setDriveSync(true, at))
        .catch((error) => console.log("[drive-sync]", error));
    };
    sync(0);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") sync(5 * 60 * 1000);
      if (state === "background") sync(0);
    });
    return () => sub.remove();
  }, [isReady]);

  // A tapped kanji-of-the-day notification opens that kanji, also from a cold start
  useEffect(() => {
    if (!isReady) return;
    const open = (response: Notifications.NotificationResponse | null) => {
      const kanji = response?.notification.request.content.data?.kanji;
      if (typeof kanji !== "string") return;
      Notifications.clearLastNotificationResponse();
      router.push(`/kanji/${encodeURIComponent(kanji)}`);
    };
    open(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [isReady]);

  if (!isReady) {
    return null;
  }

  const baseTheme = navigationThemeFor(colors, colorScheme === "dark");
  // Klee One (Japanese UI) only has 400 and 600
  const strong = appFont === KANJI_FONT ? "600" : "800";
  const navigationTheme: Theme = {
    ...baseTheme,
    fonts: {
      regular: { fontFamily: appFont, fontWeight: "400" },
      medium: { fontFamily: appFont, fontWeight: "600" },
      bold: {
        fontFamily: appFont,
        fontWeight: appFont === KANJI_FONT ? "600" : "700",
      },
      heavy: { fontFamily: appFont, fontWeight: strong },
    },
  };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <I18nextProvider i18n={i18n}>
        <ThemeProvider value={navigationTheme}>
          <Stack>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen
              name="demo"
              options={{ headerShown: false, animation: "none" }}
            />
            <Stack.Screen
              name="onboarding"
              options={{
                headerShown: false,
                presentation: "fullScreenModal",
                gestureEnabled: false,
              }}
            />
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
              name="practice/vocab/listening"
              options={{
                title: "Listening Practice",
                presentation: "fullScreenModal",
                headerShown: false,
              }}
            />
            <Stack.Screen
              name="practice/vocab/jlpt"
              options={{
                title: "JLPT Drill",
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

export default Sentry.wrap(RootLayout);
