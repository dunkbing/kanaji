// Firebase Analytics (GA4), also the Google Ads conversion source (first_open,
// first_practice_complete). Collection stays on by default so first_open is
// never missed; dev runs and store captures turn it off at startup.
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  getAnalytics,
  logEvent,
  logScreenView,
  setAnalyticsCollectionEnabled,
} from "@react-native-firebase/analytics";

import { DEMO_MODE } from "@/lib/demo";

const ENABLED = !__DEV__ && !DEMO_MODE;
const FIRST_PRACTICE_KEY = "analytics_first_practice_logged";
const FIRST_CHARACTER_KEY = "analytics_first_character_logged";

export function initAnalytics(): void {
  void setAnalyticsCollectionEnabled(getAnalytics(), ENABLED).catch(() => {});
}

export function track(
  name: string,
  params?: Record<string, string | number>,
): void {
  if (!ENABLED) return;
  logEvent(getAnalytics(), name, params);
}

export function trackScreen(path: string): void {
  if (!ENABLED) return;
  void logScreenView(getAnalytics(), {
    screen_name: path,
    screen_class: path,
  }).catch(() => {});
}

/** Fresh installs only, so updating users never count as a first practice. */
export const markNewInstall = () =>
  AsyncStorage.setItem(FIRST_PRACTICE_KEY, "pending");

/** A practice session was finished; a fresh install's first one also logs `first_practice_complete` (Ads conversion). */
export async function trackPracticeComplete(
  kind: string,
  items: number,
): Promise<void> {
  // Not "items": Firebase iOS force-casts that key to an e-commerce array and aborts on a number.
  track("practice_complete", { kind, count: items });
  if ((await AsyncStorage.getItem(FIRST_PRACTICE_KEY)) !== "pending") return;
  await AsyncStorage.setItem(FIRST_PRACTICE_KEY, "done");
  track("first_practice_complete", { kind });
}

/** A fresh install wrote its first whole character (splits "never drew" from "quit mid-session"). */
export async function trackFirstCharacter(): Promise<void> {
  if ((await AsyncStorage.getItem(FIRST_PRACTICE_KEY)) !== "pending") return;
  if (await AsyncStorage.getItem(FIRST_CHARACTER_KEY)) return;
  await AsyncStorage.setItem(FIRST_CHARACTER_KEY, "done");
  track("first_character_done");
}
