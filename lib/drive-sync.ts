import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import {
  GoogleSignin,
  isSuccessResponse,
  type User,
} from "@react-native-google-signin/google-signin";
import { userStore } from "@/db/user-store";
import type { UserStoreData } from "@/db/schema";

// Android-only Google Drive sync: one JSON file in the app's hidden Drive
// folder. Each sync merges the remote file into the local store
// (userStore.importAll: newest card review wins, reviews deduped), then uploads
// the merged result, so devices converge however they interleave.
// ponytail: no tombstones, a deck or card deleted on one device comes back from
// the remote copy. Add deletion records to the file if users hit that.

// Off until the Google Cloud OAuth client and consent screen are set up.
// Turning it on shows the Settings rows and the automatic syncs.
export const DRIVE_SYNC_ENABLED = false;

const FILE_NAME = "kanaji-sync.json";
const FORMAT_VERSION = 1;
const LAST_SYNC_KEY = "drive_sync_last_at";
const DRIVE = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";

interface SyncFile {
  version: number;
  data: UserStoreData;
}

// iOS has CloudKit sync and no Google client ID; configure would throw there.
if (DRIVE_SYNC_ENABLED && Platform.OS === "android") {
  GoogleSignin.configure({
    scopes: ["https://www.googleapis.com/auth/drive.appdata"],
  });
}

export const getSyncUser = (): User | null => GoogleSignin.getCurrentUser();

export const getLastSyncAt = async (): Promise<number | null> => {
  const value = await AsyncStorage.getItem(LAST_SYNC_KEY);
  return value ? Number(value) : null;
};

/** Returns false if the user cancelled the Google sign-in. */
export const signInToDrive = async (): Promise<boolean> => {
  await GoogleSignin.hasPlayServices();
  const response = await GoogleSignin.signIn();
  return isSuccessResponse(response);
};

export const signOutOfDrive = async (): Promise<void> => {
  await GoogleSignin.signOut();
  await AsyncStorage.removeItem(LAST_SYNC_KEY);
};

// Access tokens expire after an hour; on a 401, drop the cached one and retry.
const driveFetch = async (url: string, init: RequestInit = {}) => {
  for (let attempt = 0; ; attempt++) {
    const { accessToken } = await GoogleSignin.getTokens();
    const res = await fetch(url, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${accessToken}` },
    });
    if (res.status === 401 && attempt === 0) {
      await GoogleSignin.clearCachedAccessToken(accessToken);
      continue;
    }
    if (!res.ok) {
      throw new Error(`[drive-sync] ${init.method ?? "GET"} ${res.status}`);
    }
    return res;
  }
};

const findFileId = async (): Promise<string | null> => {
  const q = encodeURIComponent(`name = '${FILE_NAME}'`);
  const res = await driveFetch(
    `${DRIVE}?spaces=appDataFolder&q=${q}&fields=files(id)`,
  );
  const { files } = (await res.json()) as { files: { id: string }[] };
  return files[0]?.id ?? null;
};

const upload = async (fileId: string | null, body: string) => {
  if (fileId) {
    await driveFetch(`${UPLOAD}/${fileId}?uploadType=media`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body,
    });
    return;
  }
  const boundary = "kanaji-sync";
  const metadata = JSON.stringify({
    name: FILE_NAME,
    parents: ["appDataFolder"],
  });
  await driveFetch(`${UPLOAD}?uploadType=multipart`, {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body:
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
      `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n` +
      `--${boundary}--`,
  });
};

let running: Promise<void> | null = null;

/** Merge the Drive copy into local data, then upload the result. */
export const syncWithDrive = (): Promise<void> => {
  // App start, backgrounding and the Settings button can overlap; share one run.
  running ??= (async () => {
    try {
      const fileId = await findFileId();
      if (fileId) {
        const remote = (await (
          await driveFetch(`${DRIVE}/${fileId}?alt=media`)
        ).json()) as SyncFile;
        // A newer app wrote it; don't merge a format we don't understand.
        if (remote.version > FORMAT_VERSION) {
          throw new Error(`[drive-sync] Unsupported version ${remote.version}`);
        }
        await userStore.importAll(remote.data);
      }
      const file: SyncFile = {
        version: FORMAT_VERSION,
        data: await userStore.exportAll(),
      };
      await upload(fileId, JSON.stringify(file));
      await AsyncStorage.setItem(LAST_SYNC_KEY, String(Date.now()));
    } finally {
      running = null;
    }
  })();
  return running;
};

/** Background sync for app start / leaving the app; no-op when signed out. */
export const syncWithDriveIfSignedIn = async (): Promise<void> => {
  if (
    !DRIVE_SYNC_ENABLED ||
    Platform.OS !== "android" ||
    !GoogleSignin.hasPreviousSignIn()
  )
    return;
  try {
    if (!getSyncUser()) {
      const res = await GoogleSignin.signInSilently();
      if (res.type !== "success") return;
    }
    await syncWithDrive();
  } catch (error) {
    console.warn("[drive-sync] Background sync failed:", error);
  }
};
