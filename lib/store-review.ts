import * as StoreReview from "expo-store-review";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Linking, Platform } from "react-native";

const REVIEW_REQUESTED_KEY = "hasRequestedReview";
const PRACTICE_COUNT_KEY = "practiceSessionCount";
const MIN_PRACTICE_SESSIONS_BEFORE_REVIEW = 7;

const APP_STORE_URL =
  "https://apps.apple.com/app/id6746691565?action=write-review";
const PLAY_STORE_URL =
  "https://play.google.com/store/apps/details?id=kanaji.db99.dev";

/**
 * Open the store's review page, for the "Rate the app" button. Not the in-app
 * review sheet: Play and the App Store may silently skip it (quota, already
 * reviewed, not installed from the store), so a tap would do nothing.
 */
export async function requestReview(): Promise<void> {
  if (Platform.OS === "ios") {
    await Linking.openURL(APP_STORE_URL);
    return;
  }
  // The Play Store app if there is one, else the web page
  await Linking.openURL("market://details?id=kanaji.db99.dev").catch(() =>
    Linking.openURL(PLAY_STORE_URL),
  );
}

/**
 * Call this after completing a practice session.
 * Increments practice count and shows review prompt after reaching threshold.
 * Will only show the prompt once.
 */
export async function maybeRequestReview(): Promise<boolean> {
  try {
    // Don't ask if already requested
    const hasRequested = await AsyncStorage.getItem(REVIEW_REQUESTED_KEY);
    if (hasRequested === "true") {
      return false;
    }

    // Increment practice session count
    const countStr = await AsyncStorage.getItem(PRACTICE_COUNT_KEY);
    const count = parseInt(countStr || "0", 10) + 1;
    await AsyncStorage.setItem(PRACTICE_COUNT_KEY, String(count));

    // Only ask after minimum practice sessions
    if (count < MIN_PRACTICE_SESSIONS_BEFORE_REVIEW) {
      return false;
    }

    // Check if the review API is available
    if (!(await StoreReview.hasAction())) {
      return false;
    }

    // Request review
    await StoreReview.requestReview();
    await AsyncStorage.setItem(REVIEW_REQUESTED_KEY, "true");
    return true;
  } catch (error) {
    console.error("[store-review] Error requesting review:", error);
    return false;
  }
}
