import { requireOptionalNativeModule } from "expo-modules-core";

// Google Drive access for Android sync (hidden app folder only)
interface GoogleDriveAuthNative {
  authorize(interactive: boolean): Promise<string | null>;
}

// null on iOS and in builds made before this module existed
const native =
  requireOptionalNativeModule<GoogleDriveAuthNative>("GoogleDriveAuth");

export const isDriveAuthAvailable = native !== null;

/**
 * Access token for the app's Drive folder. With `interactive`, shows Google's
 * account and consent screen if needed; resolves null if the user backs out.
 */
export const authorizeDrive = (interactive: boolean): Promise<string | null> =>
  native
    ? native.authorize(interactive)
    : Promise.reject(new Error("Google Drive sync not available"));
