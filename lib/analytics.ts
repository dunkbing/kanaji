// Vexo analytics: release builds only, so dev runs and store captures send nothing.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { customEvent, vexo } from "vexo-analytics";

import { DEMO_MODE } from "@/lib/demo";

const ENABLED = !__DEV__ && !DEMO_MODE;
const FIRST_PRACTICE_KEY = "analytics_first_practice_logged";

export function initAnalytics(): void {
  if (ENABLED) vexo(process.env.EXPO_PUBLIC_VEXO_TOKEN ?? "");
}

export function track(name: string, params: Record<string, string | number> = {}): void {
  if (ENABLED) customEvent(name, params);
}

/** Fresh installs only, so updating users never count as a first practice. */
export const markNewInstall = () => AsyncStorage.setItem(FIRST_PRACTICE_KEY, "pending");

/** A practice session was finished; a fresh install's first one also logs `first_practice_complete`. */
export async function trackPracticeComplete(kind: string, items: number): Promise<void> {
  track("practice_complete", { kind, items });
  if ((await AsyncStorage.getItem(FIRST_PRACTICE_KEY)) !== "pending") return;
  await AsyncStorage.setItem(FIRST_PRACTICE_KEY, "done");
  track("first_practice_complete", { kind });
}
