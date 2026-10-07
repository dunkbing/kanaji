import { expect, mock, test } from "bun:test";

import { resetUserDatabase } from "@/db/test-database";
import type { FsrsCardRow } from "@/db/schema";

// Two devices syncing through a fake Drive app folder: each sync merges the
// remote file in and uploads the result, so both end up with everything.
mock.module("react-native", () => ({ Platform: { OS: "android" } }));
mock.module("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => undefined },
}));
mock.module("@/lib/demo", () => ({ DEMO_MODE: false }));
mock.module("@/modules/user-store", () => ({ default: null }));
mock.module("@/store/appStore", () => ({ useAppStore: {} }));
mock.module("@react-native-google-signin/google-signin", () => ({
  GoogleSignin: {
    configure: () => undefined,
    getTokens: async () => ({ accessToken: "token", idToken: "" }),
  },
  isSuccessResponse: () => true,
}));

let driveFile: string | null = null;
globalThis.fetch = (async (
  input: string | URL | Request,
  init?: RequestInit,
) => {
  const url = String(input);
  const json = (body: unknown) => new Response(JSON.stringify(body));
  if (url.includes("spaces=appDataFolder")) {
    return json({ files: driveFile ? [{ id: "f1" }] : [] });
  }
  if (url.includes("alt=media")) return new Response(driveFile);
  // Create (multipart: the JSON is the second part) or update (raw body)
  const body = String(init?.body);
  driveFile = url.includes("multipart")
    ? body.split("\r\n\r\n")[2].split("\r\n--")[0]
    : body;
  return json({ id: "f1" });
}) as typeof fetch;

const { userStore } = await import("@/db/user-store");
const { syncWithDrive } = await import("./drive-sync");

const card = (
  key: string,
  last_review: number,
  stability: number,
): FsrsCardRow => ({
  key,
  practice_type: 0,
  status: 2,
  stability,
  difficulty: 5,
  lapses: 0,
  repeats: 1,
  last_review,
  interval: 1,
});

test("two devices converge through Drive, newest review wins", async () => {
  // Device A: 学 reviewed late, a "Mine" deck; first sync creates the file
  resetUserDatabase();
  await userStore.importAll({
    decks: [{ id: 1, name: "Mine", position: 0, kind: "letter" }],
    entries: [{ deck_id: 1, item: "学", position: 0, kind: "letter" }],
    cards: [card("学", 2000, 9)],
    reviews: [],
  });
  await syncWithDrive();

  // Device B: older 学 and its own 日
  resetUserDatabase();
  await userStore.importAll({
    decks: [],
    entries: [],
    cards: [card("学", 1000, 1), card("日", 1500, 3)],
    reviews: [],
  });
  await syncWithDrive();

  const local = await userStore.exportAll();
  const stabilityOf = (cards: FsrsCardRow[]) =>
    Object.fromEntries(cards.map((c) => [c.key, c.stability]));
  expect(stabilityOf(local.cards)).toEqual({ 学: 9, 日: 3 });
  expect(local.decks.map((d) => d.name)).toEqual(["Mine"]);

  // And Drive now holds the merged data for device A's next sync
  const remote = JSON.parse(driveFile ?? "null");
  expect(remote.version).toBe(1);
  expect(stabilityOf(remote.data.cards)).toEqual({ 学: 9, 日: 3 });
});
