import { Platform } from "react-native";
import WidgetDataSyncModule from "./src/WidgetDataSyncModule";

/**
 * Sync the kanaji database to the App Group container for widget access.
 * This copies the database file so the widget can read word data.
 * @returns true if sync was successful
 */
export async function syncDatabase(): Promise<boolean> {
  if (Platform.OS !== "ios") {
    return false;
  }
  return WidgetDataSyncModule.syncDatabase();
}

/**
 * Trigger a refresh of all Kanaji widgets.
 * Call this after data changes that should be reflected in the widget.
 */
export function refreshWidget(): void {
  if (Platform.OS !== "ios") {
    return;
  }
  WidgetDataSyncModule.refreshWidget();
}

/**
 * Store the "Today" widget snapshot (JSON, see lib/widget-snapshot.ts) and
 * redraw that widget: App Group on iOS, SharedPreferences on Android.
 */
export function setTodaySnapshot(json: string): void {
  if (Platform.OS === "web") {
    return;
  }
  WidgetDataSyncModule.setTodaySnapshot(json);
}

/**
 * Check if the database has been synced to the App Group container.
 * @returns true if the database exists in the shared container
 */
export function isDatabaseSynced(): boolean {
  if (Platform.OS !== "ios") {
    return false;
  }
  return WidgetDataSyncModule.isDatabaseSynced();
}

/**
 * Get the App Group container path (for debugging).
 * @returns The path to the App Group container, or null if unavailable
 */
export function getAppGroupPath(): string | null {
  if (Platform.OS !== "ios") {
    return null;
  }
  return WidgetDataSyncModule.getAppGroupPath();
}

/**
 * Store the "Kanji of the day" data (JSON, see lib/widget-snapshot.ts) and
 * redraw that widget: App Group on iOS, SharedPreferences on Android.
 */
export function setKanjiOfTheDay(json: string): void {
  if (Platform.OS === "web") {
    return;
  }
  WidgetDataSyncModule.setKanjiOfTheDay(json);
}
