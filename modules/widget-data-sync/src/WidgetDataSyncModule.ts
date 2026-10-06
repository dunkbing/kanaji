import { requireNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

declare class WidgetDataSyncModuleType {
  syncDatabase(): Promise<boolean>;
  refreshWidget(): void;
  setTodaySnapshot(json: string): void;
  isDatabaseSynced(): boolean;
  getAppGroupPath(): string | null;
}

const WidgetDataSyncModule =
  Platform.OS === "ios"
    ? requireNativeModule<WidgetDataSyncModuleType>("WidgetDataSync")
    : ({
        syncDatabase: async () => false,
        refreshWidget: () => {},
        setTodaySnapshot: () => {},
        isDatabaseSynced: () => false,
        getAppGroupPath: () => null,
      } as WidgetDataSyncModuleType);

export default WidgetDataSyncModule;
