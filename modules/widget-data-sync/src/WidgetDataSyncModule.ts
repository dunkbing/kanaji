import { requireNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

declare class WidgetDataSyncModuleType {
  syncDatabase(): Promise<boolean>;
  refreshWidget(): void;
  setTodaySnapshot(json: string): void;
  isDatabaseSynced(): boolean;
  getAppGroupPath(): string | null;
  // Android only
  setKanjiOfTheDay(json: string): void;
}

const WidgetDataSyncModule =
  Platform.OS === "ios" || Platform.OS === "android"
    ? requireNativeModule<WidgetDataSyncModuleType>("WidgetDataSync")
    : ({
        syncDatabase: async () => false,
        refreshWidget: () => {},
        setTodaySnapshot: () => {},
        isDatabaseSynced: () => false,
        getAppGroupPath: () => null,
        setKanjiOfTheDay: () => {},
      } as WidgetDataSyncModuleType);

export default WidgetDataSyncModule;
