import { Platform } from "react-native";
import IcloudKvStoreModule from "./src/IcloudKvStoreModule";

/**
 * Synchronize the local key-value store with iCloud.
 * @returns true if sync was initiated successfully
 */
export function sync(): boolean {
  if (Platform.OS !== "ios") {
    return false;
  }
  return IcloudKvStoreModule.sync();
}

/**
 * Get a string value from the iCloud key-value store.
 * @param key The key to retrieve
 * @returns The stored value, or null if not found
 */
export function getItem(key: string): string | null {
  if (Platform.OS !== "ios") {
    return null;
  }
  return IcloudKvStoreModule.getItem(key);
}

/**
 * Set a string value in the iCloud key-value store.
 * @param key The key to store under
 * @param value The value to store
 */
export function setItem(key: string, value: string): void {
  if (Platform.OS !== "ios") {
    return;
  }
  IcloudKvStoreModule.setItem(key, value);
}

/**
 * Remove a value from the iCloud key-value store.
 * @param key The key to remove
 */
export function removeItem(key: string): void {
  if (Platform.OS !== "ios") {
    return;
  }
  IcloudKvStoreModule.removeItem(key);
}

/**
 * Check if iCloud is available (user is signed in).
 * @returns true if iCloud is available
 */
export function isAvailable(): boolean {
  if (Platform.OS !== "ios") {
    return false;
  }
  return IcloudKvStoreModule.isAvailable();
}

/**
 * Get all keys stored in the iCloud key-value store.
 * @returns Array of all keys
 */
export function getAllKeys(): string[] {
  if (Platform.OS !== "ios") {
    return [];
  }
  return IcloudKvStoreModule.getAllKeys();
}
