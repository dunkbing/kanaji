import { describe, expect, test } from "bun:test";

// searchKanji runs against the real bundled kanji DB (see ../test-database)
import "../test-database";

const {
  searchKanji,
  getKanjiWordReadings,
  getRandomReadings,
  getLookAlikeKanji,
} = await import("./kanjiRepository");

const search = async (
  query: string,
  language: "en" | "vi" | "ja" = "en",
): Promise<string[]> =>
  (await searchKanji({ query, language })).map((r) => r.kanji);

describe("searchKanji", () => {
  test("finds a kanji typed directly, first", async () => {
    expect((await search("学"))[0]).toBe("学");
  });

  test("searches English meanings", async () => {
    expect((await search("study"))[0]).toBe("学");
  });

  test("lists each kanji of a multi-kanji query in text order", async () => {
    expect(await search("日本語 日")).toEqual(["日", "本", "語"]);
  });

  test("returns nothing without a query or filters", async () => {
    expect(await searchKanji({ query: "  " })).toEqual([]);
  });

  describe("Vietnamese (issue #11)", () => {
    test("finds kanji by Hán Việt reading in the Vietnamese app only", async () => {
      expect((await search("quốc", "vi"))[0]).toBe("国");
      expect((await search("học", "vi"))[0]).toBe("学");
      expect(await search("quốc")).not.toContain("国");
    });

    test("ranks the exact Hán Việt match first when many meanings match", async () => {
      // "quốc" matches over 50 Vietnamese meanings; 国 must survive the limit
      const results = await search("quốc", "vi");
      expect(results.length).toBe(50);
      expect(results[0]).toBe("国");
    });

    test("ignores case of accented letters", async () => {
      expect((await search("HỌC", "vi"))[0]).toBe("学");
      expect((await search("Nhật", "vi"))[0]).toBe("日");
    });

    test("matches decomposed accents (NFD) from some keyboards", async () => {
      const decomposed = "học".normalize("NFD");
      expect(decomposed).not.toBe("học");
      expect((await search(decomposed, "vi"))[0]).toBe("学");
    });

    test("searches Vietnamese meanings", async () => {
      expect(await search("nghỉ", "vi")).toContain("休");
    });
  });

  describe("readings", () => {
    test("finds on'yomi typed in hiragana or katakana", async () => {
      expect((await search("がく"))[0]).toBe("学");
      expect(await search("ガク")).toEqual(await search("がく"));
    });

    test("finds kun'yomi typed without the okurigana dot", async () => {
      // stored as まな.ぶ and やす.む
      expect(await search("まなぶ")).toContain("学");
      expect(await search("やすむ")).toContain("休");
    });
  });

  describe("filters", () => {
    test("JLPT level filter only returns that level", async () => {
      const results = await searchKanji({ query: "がく", jlptLevel: 5 });
      expect(results.length).toBeGreaterThan(0);
      expect(results.every((r) => r.jlptLevel === 5)).toBe(true);
      expect(results.map((r) => r.kanji)).toContain("学");
    });

    test("stroke count filter only returns that count", async () => {
      const results = await searchKanji({ query: "study", strokeCount: 8 });
      expect(results.length).toBeGreaterThan(0);
      expect(results.every((r) => r.strokeCount === 8)).toBe(true);
    });
  });
});

describe("quiz readings", () => {
  test("a kanji's readings as they appear in words, in hiragana", async () => {
    const readings = await getKanjiWordReadings(["学", "休"]);
    // on'yomi ガク → がく, kun'yomi まな.ぶ → まな
    expect(readings.get("学")).toEqual(
      expect.arrayContaining(["がく", "まな"]),
    );
    expect(readings.get("休")).toEqual(
      expect.arrayContaining(["きゅう", "やす"]),
    );
  });

  test("random readings have the requested length and are hiragana", async () => {
    const readings = await getRandomReadings(2, 10);
    expect(readings).toHaveLength(10);
    for (const reading of readings) {
      expect([...reading]).toHaveLength(2);
      expect(reading).toMatch(/^[\u3041-\u3096ー]+$/);
    }
  });
});

describe("look-alike kanji", () => {
  test("finds classic confusable pairs", async () => {
    expect(await getLookAlikeKanji("未")).toContain("末");
    expect(await getLookAlikeKanji("読")).toContain("続");
    expect(await getLookAlikeKanji("休")).toContain("体");
    expect(await getLookAlikeKanji("待")).toEqual(
      expect.arrayContaining(["持", "特", "侍"]),
    );
  });

  test("leaves out the kanji's own components", async () => {
    expect(await getLookAlikeKanji("休")).not.toContain("木");
    expect(await getLookAlikeKanji("間")).not.toContain("門");
  });

  test("respects the limit; simple kanji use the hand-made list", async () => {
    expect((await getLookAlikeKanji("待", 2)).length).toBeLessThanOrEqual(2);
    expect(await getLookAlikeKanji("土")).toEqual(["士"]);
  });
});
