import { requireNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

declare class IcloudKvStoreModuleType {
  sync(): boolean;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  isAvailable(): boolean;
  getAllKeys(): string[];
}

const IcloudKvStoreModule =
  Platform.OS === "ios"
    ? requireNativeModule<IcloudKvStoreModuleType>("IcloudKvStore")
    : ({
        sync: () => false,
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
        isAvailable: () => false,
        getAllKeys: () => [],
      } as IcloudKvStoreModuleType);

export default IcloudKvStoreModule;
