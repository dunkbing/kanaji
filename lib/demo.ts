import { Platform, Settings } from "react-native";

// Store-asset demo mode (screenshots / preview video). Dev builds only:
// production ignores the env flag because __DEV__ is false there.
export const DEMO_MODE = __DEV__ && process.env.EXPO_PUBLIC_DEMO === "1";

// Writing canvas draws each stroke itself at a human pace, with real evaluation.
export const DEMO_AUTO_DRAW = DEMO_MODE;

// Set by the kanaji://demo deep link (app/demo.tsx) for the shot being captured.
export const demoState = {
  // Auto-draw stops after this many strokes (a "mid-kanji" screenshot).
  autoDrawStrokes: Infinity,
  // Keep the next-stroke guide visible (stroke-order hint screenshot).
  alwaysHint: false,
};

/**
 * iOS capture scripts pass the demo link as a launch argument
 * (`simctl launch <udid> <bundle> -demoURL "kanaji://demo?shot=kanji"`),
 * because `simctl openurl` shows an "Open in Kanaji?" prompt. Launch
 * arguments land in NSUserDefaults, which RN exposes through `Settings`.
 * Returns the in-app path (e.g. "/demo?shot=kanji") or null.
 */
let launchPathConsumed = false;

export const getDemoLaunchPath = (): string | null => {
  // One-shot: the tab layout remounts after the demo route redirects home.
  if (!DEMO_MODE || Platform.OS !== "ios" || launchPathConsumed) return null;
  launchPathConsumed = true;
  const url = Settings.get("demoURL");
  if (typeof url !== "string" || !url.startsWith("kanaji://demo")) return null;
  return "/" + url.slice("kanaji://".length);
};
