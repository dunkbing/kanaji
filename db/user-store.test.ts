import { beforeEach, describe, expect, mock, test } from "bun:test";

import { resetUserDatabase } from "./test-database";
import type { FsrsCardRow, ReviewHistoryRow, UserStoreData } from "./schema";

// The SQLite user store (Android, and the source for the iOS migration),
// against a fresh in-memory database per test. React Native can't load under
// Bun, so the modules the store imports are swapped for small stand-ins.
mock.module("react-native", () => ({ Platform: { OS: "android" } }));
mock.module("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => undefined },
}));
mock.module("@/lib/demo", () => ({ DEMO_MODE: false }));
mock.module("@/modules/user-store", () => ({ default: null }));
mock.module("@/store/appStore", () => ({ useAppStore: {} }));

const { userStore } = await import("./user-store");
const { getLeechCharacters, getReviewStreak, getTodayProgress } =
  await import("./repositories/srsRepository");

beforeEach(resetUserDatabase);

const card = (overrides: Partial<FsrsCardRow>): FsrsCardRow => ({
  key: "学",
  practice_type: 0,
  status: 2,
  stability: 5,
  difficulty: 5,
  lapses: 0,
  repeats: 3,
  last_review: Date.now(),
  interval: 3,
  ...overrides,
});

const review = (overrides: Partial<ReviewHistoryRow>): ReviewHistoryRow => ({
  key: "学",
  practice_type: 0,
  timestamp: Date.now(),
  duration: 1000,
  grade: 3,
  mistakes: 0,
  deck_id: null,
  ...overrides,
});

// Local midnight `daysAgo` days back, plus `hours`
const localTime = (daysAgo: number, hours = 12): number => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return d.getTime() + hours * 3600000;
};

describe("decks", () => {
  test("new decks go to the end, and keep letter and vocab apart", async () => {
    await userStore.createDeck("letter", "N5");
    await userStore.createDeck("letter", "N4");
    await userStore.createDeck("vocab", "Words");

    expect((await userStore.listDecks("letter")).map((d) => d.name)).toEqual([
      "N5",
      "N4",
    ]);
    expect((await userStore.listDecks("vocab")).map((d) => d.name)).toEqual([
      "Words",
    ]);
  });

  test("renames and deletes, and deleting removes its entries", async () => {
    const id = await userStore.createDeck("letter", "Old");
    await userStore.addEntries("letter", id, ["学", "休"]);

    await userStore.renameDeck("letter", id, "New");
    expect((await userStore.getDeck("letter", id))?.name).toBe("New");

    await userStore.deleteDeck("letter", id);
    expect(await userStore.getDeck("letter", id)).toBeNull();
    expect(await userStore.listEntries("letter", id)).toEqual([]);
  });

  test("entries append in order and skip items already in the deck", async () => {
    const id = await userStore.createDeck("letter", "Deck");
    await userStore.addEntries("letter", id, ["学", "休"]);
    await userStore.addEntries("letter", id, ["休", "日"]);

    expect(
      (await userStore.listEntries("letter", id)).map((e) => e.item),
    ).toEqual(["学", "休", "日"]);

    await userStore.removeEntry("letter", id, "休");
    expect(
      (await userStore.listEntries("letter", id)).map((e) => e.item),
    ).toEqual(["学", "日"]);
  });

  test("vocab entries round-trip expression ids as text", async () => {
    const id = await userStore.createDeck("vocab", "Words");
    await userStore.addEntries("vocab", id, ["1234", "56"]);
    await userStore.removeEntry("vocab", id, "56");

    expect(await userStore.listEntries("vocab", id)).toEqual([
      { item: "1234", position: 0 },
    ]);
  });
});

describe("cards", () => {
  test("upsert inserts then updates, per practice type", async () => {
    await userStore.upsertCard(card({ status: 1 }));
    await userStore.upsertCard(card({ status: 2, repeats: 4 }));
    await userStore.upsertCard(card({ practice_type: 1, status: 0 }));

    const writing = await userStore.getCards(0, ["学"]);
    expect(writing).toHaveLength(1);
    expect(writing[0]).toMatchObject({ status: 2, repeats: 4 });
    expect((await userStore.getCards(1, null))[0].status).toBe(0);
  });

  test("getCards filters by key, and an empty key list returns nothing", async () => {
    await userStore.upsertCard(card({ key: "学" }));
    await userStore.upsertCard(card({ key: "休" }));

    expect((await userStore.getCards(0, ["休"])).map((c) => c.key)).toEqual([
      "休",
    ]);
    expect(await userStore.getCards(0, [])).toEqual([]);
    expect(await userStore.getCards(0, null)).toHaveLength(2);
  });

  test("counts cards by status", async () => {
    await userStore.upsertCard(card({ key: "学", status: 2 }));
    await userStore.upsertCard(card({ key: "休", status: 2 }));
    await userStore.upsertCard(card({ key: "日", status: 1 }));

    expect(await userStore.countCardsByStatus()).toEqual({ "1": 1, "2": 2 });
  });
});

describe("review history", () => {
  test("counts reviews since a time, optionally only good grades", async () => {
    await userStore.addReview(review({ timestamp: localTime(10), grade: 3 }));
    await userStore.addReview(review({ timestamp: localTime(1), grade: 1 }));
    await userStore.addReview(review({ timestamp: localTime(0), grade: 4 }));

    expect(await userStore.countReviews(0, 0)).toBe(3);
    expect(await userStore.countReviews(localTime(2), 0)).toBe(2);
    expect(await userStore.countReviews(localTime(2), 3)).toBe(1);
  });

  test("groups reviews by local day", async () => {
    await userStore.addReview(review({ timestamp: localTime(1, 1) }));
    await userStore.addReview(review({ timestamp: localTime(1, 23) }));
    await userStore.addReview(review({ timestamp: localTime(0, 9) }));

    const counts = await userStore.reviewDayCounts(0, Number.MAX_SAFE_INTEGER);
    expect(Object.values(counts).sort()).toEqual([1, 2]);
  });

  test("today's progress splits first reviews from repeat reviews", async () => {
    await userStore.addReview(review({ key: "学", timestamp: localTime(3) }));
    await userStore.addReview(review({ key: "学", timestamp: localTime(0) }));
    await userStore.addReview(review({ key: "休", timestamp: localTime(0) }));
    await userStore.addReview(
      review({ key: "日", practice_type: 1, timestamp: localTime(0) }),
    );

    expect(await getTodayProgress()).toEqual({
      newCardsToday: 2,
      reviewsToday: 1,
    });
    expect(await getTodayProgress(0)).toEqual({
      newCardsToday: 1,
      reviewsToday: 1,
    });
  });

  test("the streak counts consecutive days up to today", async () => {
    for (const daysAgo of [0, 1, 2, 4]) {
      await userStore.addReview(review({ timestamp: localTime(daysAgo) }));
    }
    expect(await getReviewStreak()).toBe(3);
  });
});

describe("export and import", () => {
  const backup = async (): Promise<UserStoreData> => {
    const deckId = await userStore.createDeck("letter", "N5");
    await userStore.addEntries("letter", deckId, ["学", "休"]);
    const vocabId = await userStore.createDeck("vocab", "Words");
    await userStore.addEntries("vocab", vocabId, ["1234"]);
    await userStore.upsertCard(
      card({ key: "学", last_review: 2000, repeats: 7 }),
    );
    await userStore.addReview(review({ timestamp: 1000 }));
    return userStore.exportAll();
  };

  test("an export imports into an empty store unchanged", async () => {
    const data = await backup();
    resetUserDatabase();

    await userStore.importAll(data);
    const [deck] = await userStore.listDecks("letter");
    expect(deck.name).toBe("N5");
    expect(
      (await userStore.listEntries("letter", deck.id)).map((e) => e.item),
    ).toEqual(["学", "休"]);
    const [vocab] = await userStore.listDecks("vocab");
    expect(await userStore.listEntries("vocab", vocab.id)).toEqual([
      { item: "1234", position: 0 },
    ]);
    expect((await userStore.getCards(0, ["学"]))[0].repeats).toBe(7);
    expect(await userStore.countReviews(0, 0)).toBe(1);
  });

  test("importing merges: decks by name, newer card wins, no duplicate reviews", async () => {
    const data = await backup();
    // Local progress is newer than the backup's for 学
    await userStore.upsertCard(
      card({ key: "学", last_review: 9000, repeats: 9 }),
    );

    await userStore.importAll(data);
    await userStore.importAll(data);

    expect(await userStore.listDecks("letter")).toHaveLength(1);
    expect((await userStore.getCards(0, ["学"]))[0].repeats).toBe(9);
    expect(await userStore.countReviews(0, 0)).toBe(1);
  });

  test("an older local card is replaced by the backup's newer one", async () => {
    await userStore.upsertCard(
      card({ key: "休", last_review: 100, repeats: 1 }),
    );
    await userStore.importAll({
      decks: [],
      entries: [],
      cards: [card({ key: "休", last_review: 500, repeats: 5 })],
      reviews: [],
    });
    expect((await userStore.getCards(0, ["休"]))[0].repeats).toBe(5);
  });
});

describe("leeches", () => {
  test("characters forgotten 4+ times, worst first, ignoring vocab", async () => {
    await userStore.upsertCard(card({ key: "学", lapses: 4 }));
    await userStore.upsertCard(
      card({ key: "学", practice_type: 1, lapses: 6 }),
    );
    await userStore.upsertCard(card({ key: "休", lapses: 5 }));
    await userStore.upsertCard(card({ key: "日", lapses: 3 }));
    await userStore.upsertCard(card({ key: "vocab_12", lapses: 9 }));

    expect(await getLeechCharacters()).toEqual([
      { character: "学", lapses: 6 },
      { character: "休", lapses: 5 },
    ]);
  });
});

describe("notes", () => {
  test("save, edit, search and delete", async () => {
    expect(await userStore.getNote("日")).toBeNull();
    await userStore.setNote("日", "Looks like a window with the sun");
    await userStore.setNote("vocab_1", "50% off at the 100_yen shop");
    expect(await userStore.getNote("日")).toBe(
      "Looks like a window with the sun",
    );

    const keys = async (q: string) =>
      (await userStore.searchNotes(q, 10)).map((n) => n.key).sort();
    expect(await keys("WINDOW")).toEqual(["日"]);
    // % and _ match literally, not as LIKE wildcards
    expect(await keys("50%")).toEqual(["vocab_1"]);
    expect(await keys("0_y")).toEqual(["vocab_1"]);
    expect(await keys("5%0")).toEqual([]);

    await userStore.setNote("日", "  ");
    expect(await userStore.getNote("日")).toBeNull();
  });

  test("import keeps the newer note and accepts data without notes", async () => {
    await userStore.setNote("日", "mine");
    const base: UserStoreData = {
      decks: [],
      entries: [],
      cards: [],
      reviews: [],
    };
    await userStore.importAll(base);
    await userStore.importAll({
      ...base,
      notes: [
        { key: "日", text: "older", updated_at: 1 },
        { key: "月", text: "moon", updated_at: 1 },
      ],
    });
    expect(await userStore.getNote("日")).toBe("mine");
    expect(await userStore.getNote("月")).toBe("moon");
    expect((await userStore.exportAll()).notes?.length).toBe(2);
  });
});
