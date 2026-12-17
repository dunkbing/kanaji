import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { File, Paths } from "expo-file-system";

import type { UserStoreData } from "@/db/schema";
import { notifyUserDataChanged, userStore } from "@/db/user-store";
import {
  authorizeDrive,
  isDriveAuthAvailable,
} from "@/modules/google-drive-auth";

// Android sync through the hidden app folder of the user's Google Drive:
// download the shared file, merge it in (userStore.importAll keeps the newest
// edit or deletion of each item), upload the merged export. iOS uses iCloud.

/** Shown in Settings only where the Drive sign-in module is in the build. */
export const isDriveSyncAvailable =
  Platform.OS === "android" && isDriveAuthAvailable;

const FILE_NAME = "kanaji-sync.json";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const BACKUP_DONE_KEY = "drive_sync_backup_done";

interface SyncFile {
  version: 1;
  updatedAt: number;
  data: UserStoreData;
}

export class DriveSignInNeeded extends Error {
  constructor() {
    super("Google Drive access was not granted");
  }
}

const driveFetch = async (
  token: string,
  url: string,
  init: RequestInit = {},
): Promise<Response> => {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...init.headers },
  });
  if (!res.ok) {
    throw new Error(`Drive ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  return res;
};

const isSyncFile = (value: unknown): value is SyncFile =>
  typeof value === "object" &&
  value !== null &&
  "data" in value &&
  typeof value.data === "object" &&
  value.data !== null &&
  "decks" in value.data &&
  Array.isArray(value.data.decks);

// Two devices syncing for the first time at once can each create the file, so
// every copy is merged and the extras removed.
const listFiles = async (token: string): Promise<string[]> => {
  const q = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`);
  const res = await driveFetch(
    token,
    `${API}/files?spaces=appDataFolder&q=${q}&fields=files(id)&orderBy=createdTime`,
  );
  const body = (await res.json()) as { files?: { id: string }[] };
  return (body.files ?? []).map((f) => f.id);
};

const download = async (token: string, id: string): Promise<SyncFile> => {
  const res = await driveFetch(token, `${API}/files/${id}?alt=media`);
  const body: unknown = await res.json();
  if (!isSyncFile(body)) throw new Error("Unexpected sync file contents");
  return body;
};

const upload = async (
  token: string,
  id: string | undefined,
  file: SyncFile,
): Promise<void> => {
  const json = JSON.stringify(file);
  if (id) {
    await driveFetch(token, `${UPLOAD}/files/${id}?uploadType=media`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: json,
    });
    return;
  }
  const boundary = `kanaji${Date.now()}`;
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify({ name: FILE_NAME, parents: ["appDataFolder"] }) +
    `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${json}\r\n--${boundary}--`;
  await driveFetch(token, `${UPLOAD}/files?uploadType=multipart`, {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
  });
};

// Before the first merge, keep a local copy of this device's data so a bad
// merge can be undone with Settings > Import Data.
const backupBeforeFirstSync = async (): Promise<void> => {
  if ((await AsyncStorage.getItem(BACKUP_DONE_KEY)) === "true") return;
  const file = new File(Paths.document, "kanaji-before-drive-sync.json");
  file.write(JSON.stringify(await userStore.exportAll()));
  await AsyncStorage.setItem(BACKUP_DONE_KEY, "true");
};

let running: Promise<number> | null = null;

/**
 * One sync round. `interactive` may show Google's account/consent screen
 * (turning sync on); background syncs never do. Resolves to the sync time.
 * Throws DriveSignInNeeded if access isn't granted.
 */
export const syncWithDrive = (interactive: boolean): Promise<number> => {
  running ??= (async () => {
    try {
      const token = await authorizeDrive(interactive);
      if (!token) throw new DriveSignInNeeded();
      await backupBeforeFirstSync();
      // shortcut: the whole store goes up and down as one JSON file each time
      // (fine at today's sizes); switch to per-month chunks if files pass a few MB
      const ids = await listFiles(token);
      for (const id of ids) {
        await userStore.importAll((await download(token, id)).data);
      }
      const now = Date.now();
      await upload(token, ids[0], {
        version: 1,
        updatedAt: now,
        data: await userStore.exportAll(),
      });
      for (const id of ids.slice(1)) {
        await driveFetch(token, `${API}/files/${id}`, { method: "DELETE" });
      }
      if (ids.length > 0) notifyUserDataChanged();
      return now;
    } finally {
      running = null;
    }
  })();
  return running;
};
