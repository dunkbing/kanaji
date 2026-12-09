// Seeds the separate demo database (kanaji_demo.db) with a believable learner:
// ~3 weeks of practice, a streak, mastered / due / new items across three decks.
// Only called when DEMO_MODE is on; the real user DB is never touched.

import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  BASIC_HIRAGANA,
  getAppDataDatabase,
  getUserDatabase,
} from "@/db/database";

const DAY = 86400000;
const HAS_SEEDED_DECKS_KEY = "has_seeded_decks";

// Deterministic PRNG so every capture run produces identical screens.
const rng = (() => {
  let seed = 20260929;
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
})();

type CardPlan = "mastered" | "due" | "learning" | "new";

// Earlier items (studied first) are mostly mastered; noise mixes statuses so
// any visible slice of a deck shows the full colour legend.
const planFor = (index: number, total: number): CardPlan => {
  const r = Math.min(index / total, 1) * 0.6 + rng() * 0.4;
  if (r < 0.55) return "mastered";
  if (r < 0.7) return "due";
  if (r < 0.78) return "learning";
  return "new";
};

export const seedDemoData = async (): Promise<void> => {
  const db = await getUserDatabase();
  const appDb = await getAppDataDatabase();
  const now = Date.now();

  // Stop the regular first-launch seeding from adding its default decks.
  await AsyncStorage.setItem(HAS_SEEDED_DECKS_KEY, "true");

  const n5 = (
    await appDb.getAllAsync<{ kanji: string }>(
      `SELECT kanji FROM kanji_classification WHERE class = 'n5' ORDER BY kanji`,
    )
  ).map((r) => r.kanji);
  const n4Vocab = (
    await appDb.getAllAsync<{ jmdict_seq: number }>(
      `SELECT DISTINCT jmdict_seq FROM vocab_deck_card WHERE deck = 'n4' LIMIT 60`,
    )
  ).map((r) => r.jmdict_seq);

  await db.withTransactionAsync(async () => {
    for (const table of [
      "letter_deck_entry",
      "letter_deck",
      "vocab_deck_entry",
      "vocab_deck",
      "fsrs_card",
      "review_history",
    ]) {
      await db.runAsync(`DELETE FROM ${table}`);
    }

    const letterDecks: [string, string[]][] = [
      ["JLPT N5 Kanji", n5],
      ["Hiragana", BASIC_HIRAGANA],
    ];
    const deckIds: number[] = [];
    for (const [position, [name, chars]] of letterDecks.entries()) {
      const { lastInsertRowId } = await db.runAsync(
        `INSERT INTO letter_deck (name, position) VALUES (?, ?)`,
        [name, position],
      );
      deckIds.push(lastInsertRowId);
      for (const [i, ch] of chars.entries()) {
        await db.runAsync(
          `INSERT INTO letter_deck_entry (deck_id, character, position) VALUES (?, ?, ?)`,
          [lastInsertRowId, ch, i],
        );
      }
    }

    const { lastInsertRowId: vocabDeckId } = await db.runAsync(
      `INSERT INTO vocab_deck (name, position) VALUES (?, ?)`,
      ["JLPT N4 Vocabulary", 0],
    );
    for (const [i, id] of n4Vocab.entries()) {
      await db.runAsync(
        `INSERT INTO vocab_deck_entry (deck_id, expression_id, position) VALUES (?, ?, ?)`,
        [vocabDeckId, id, i],
      );
    }

    // Cards + history. Hiragana is furthest along, N5 kanji mid-way, vocab early.
    const groups: { keys: string[]; deckId: number; progress: number }[] = [
      { keys: BASIC_HIRAGANA, deckId: deckIds[1], progress: 1.25 },
      { keys: n5, deckId: deckIds[0], progress: 0.85 },
      {
        keys: n4Vocab.map((id) => `vocab_${id}`),
        deckId: vocabDeckId,
        progress: 0.5,
      },
    ];

    for (const { keys, deckId, progress } of groups) {
      for (const [i, key] of keys.entries()) {
        const plan = planFor(i / progress, keys.length);
        if (plan === "new") continue;

        for (const practiceType of [0, 1]) {
          // Spread first reviews over the last 21 days (none today, so the streak
          // below comes from the history loop instead).
          // Random time of day so rows never share a timestamp (unique key).
          const firstReview =
            now -
            (21 - Math.floor(rng() * 18)) * DAY -
            Math.floor(rng() * 8 * 3600000);
          const reviews = plan === "mastered" ? 3 + Math.floor(rng() * 3) : 2;
          let t = firstReview;
          for (let r = 0; r < reviews; r++) {
            const grade = r === 0 && rng() < 0.3 ? 1 : rng() < 0.12 ? 2 : 3;
            await db.runAsync(
              `INSERT OR IGNORE INTO review_history (key, practice_type, timestamp, duration, grade, mistakes, deck_id)
               VALUES (?, ?, ?, ?, ?, ?, ?)`,
              [
                key,
                practiceType,
                t,
                4000 + Math.floor(rng() * 9000),
                grade,
                grade === 1 ? 2 : 0,
                deckId,
              ],
            );
            t = Math.min(t + (1 + r * 2) * DAY, now - DAY / 2);
          }

          const interval =
            plan === "mastered"
              ? 6 + Math.floor(rng() * 20)
              : plan === "due"
                ? 3
                : 0.01;
          // Mastered: due in the future. Due: overdue by 1–3 days.
          const lastReview =
            plan === "mastered"
              ? now - Math.floor(rng() * 3) * DAY
              : plan === "due"
                ? now - (interval + 1 + Math.floor(rng() * 3)) * DAY
                : now - DAY;
          await db.runAsync(
            `INSERT INTO fsrs_card (key, practice_type, status, stability, difficulty, lapses, repeats, last_review, interval)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              key,
              practiceType,
              plan === "learning" ? 1 : 2,
              plan === "learning" ? 0.5 : interval,
              4 + rng() * 3,
              plan === "due" && rng() < 0.3 ? 1 : 0,
              reviews,
              lastReview,
              interval,
            ],
          );
        }
      }
    }

    // A clean 19-day streak ending today, with a realistic daily count.
    for (let d = 0; d < 19; d++) {
      const day = now - d * DAY;
      const count = d === 0 ? 24 : 12 + Math.floor(rng() * 30);
      for (let j = 0; j < count; j++) {
        const key = BASIC_HIRAGANA[Math.floor(rng() * BASIC_HIRAGANA.length)];
        await db.runAsync(
          `INSERT OR IGNORE INTO review_history (key, practice_type, timestamp, duration, grade, mistakes, deck_id)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            key,
            1,
            day - j * 60000 - 17000,
            3000,
            rng() < 0.9 ? 3 : 1,
            0,
            deckIds[1],
          ],
        );
      }
    }
  });
};
