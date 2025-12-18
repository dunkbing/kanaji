import { requireNativeModule } from "expo-modules-core";

declare class IcloudKvStoreModuleType {
  sync(): boolean;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  isAvailable(): boolean;
  getAllKeys(): string[];
}

export default requireNativeModule<IcloudKvStoreModuleType>("IcloudKvStore");
