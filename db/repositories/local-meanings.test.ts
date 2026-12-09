import { Database } from "bun:sqlite";
import { beforeAll, expect, mock, test } from "bun:test";
import { join } from "node:path";

// Run the real repository queries against the bundled DB, with bun:sqlite
// standing in for expo-sqlite and a settable UI language.
const sqlite = new Database(
  join(import.meta.dir, "../../assets/kanaji_data.db"),
  { readonly: true },
);
type Params = (string | number | null)[];
const db = {
  getAllAsync: async <T>(sql: string, params: Params = []) =>
    sqlite.query(sql).all(...params) as T[],
  getFirstAsync: async <T>(sql: string, params: Params = []) =>
    (sqlite.query(sql).get(...params) as T) ?? null,
};
const i18n = { language: "en" };
mock.module("@/i18n", () => ({ default: i18n }));
mock.module("../database", () => ({
  getAppDataDatabase: async () => db,
  GENKI_KANJI: [],
  MARUGOTO_LEVELS: [],
  MINNA_KANJI: [],
}));

let repo: typeof import("./kanjiRepository");
let vocab: typeof import("./vocabRepository");
beforeAll(async () => {
  repo = await import("./kanjiRepository");
  vocab = await import("./vocabRepository");
});

test("kanji meanings follow the UI language, English has no local list", async () => {
  i18n.language = "en";
  expect((await repo.getKanji("夢"))?.meaningsLocal).toEqual([]);
  i18n.language = "vi";
  expect((await repo.getKanji("夢"))?.meaningsLocal).toContain("mơ");
  i18n.language = "es";
  expect((await repo.getKanji("夢"))?.meaningsLocal).toContain("sueño");
  i18n.language = "pt";
  expect((await repo.getKanji("夢"))?.meaningsLocal).toContain("sonho");
  i18n.language = "ja";
  expect((await repo.getKanji("夢"))?.meaningsLocal).toEqual([]);
});

test("search matches Spanish meanings only in the Spanish UI", async () => {
  const find = (language: string) =>
    repo.searchKanji({ query: "sueño", language });
  expect((await find("es")).map((r) => r.kanji)).toContain("夢");
  expect(await find("en")).toEqual([]);
  i18n.language = "es";
  const [first] = await repo.searchKanji({ query: "夢", language: "es" });
  expect(first.meaningsLocal[0]).toBe("sueño");
});

test("words containing a kanji are cached per language", async () => {
  i18n.language = "es";
  const es = await repo.getExpressionsContainingCharacter("夢", 5);
  i18n.language = "vi";
  const vi = await repo.getExpressionsContainingCharacter("夢", 5);
  expect(es.map((w) => w.id)).toEqual(vi.map((w) => w.id));
  expect(es.find((w) => w.expression === "夢中")?.meaningLocal).toContain(
    "absorto",
  );
  expect(vi[0].meaningLocal).not.toBe(es[0].meaningLocal);
});

test("vocab meanings and sentences fall back to English", async () => {
  const id = (await sqlite
    .query(
      "SELECT expression_id AS id FROM expression_reading WHERE expression = '学生'",
    )
    .get()) as { id: number };
  i18n.language = "es";
  expect((await vocab.getVocabById(id.id))?.meaningsLocal[0]).toContain(
    "estudiante",
  );
  expect(
    (await vocab.getVocabById(id.id))?.senses[0].meaningsLocal[0],
  ).toContain("estudiante");
  i18n.language = "pt";
  expect((await vocab.getVocabById(id.id))?.meaningsLocal[0]).toContain(
    "estudante",
  );
  i18n.language = "en";
  expect((await vocab.getVocabById(id.id))?.senses[0].meaningsLocal).toEqual(
    [],
  );
  i18n.language = "vi";
  expect(
    (await vocab.getVocabById(id.id))?.meaningsLocal.length,
  ).toBeGreaterThan(0);

  const translated = (await sqlite
    .query(
      "SELECT tatoeba_id AS id FROM sentence_l10n WHERE lang = 'es' LIMIT 1",
    )
    .get()) as { id: number };
  const ja = (await sqlite
    .query("SELECT sentence, translation FROM sentence WHERE tatoeba_id = ?")
    .get(translated.id)) as { sentence: string; translation: string };
  i18n.language = "es";
  const [es] = await vocab.searchSentences(ja.sentence, 1);
  expect(es.translation).not.toBe(ja.translation);
  i18n.language = "en";
  const [en] = await vocab.searchSentences(ja.sentence, 1);
  expect(en.translation).toBe(ja.translation);
});

test("radical meanings follow the UI language", async () => {
  i18n.language = "en";
  expect((await repo.getRadical("人"))?.meaningLocal).toBeUndefined();
  i18n.language = "es";
  expect((await repo.getRadical("人"))?.meaningLocal).toBe("persona");
  i18n.language = "vi";
  expect((await repo.getRadical("人"))?.meaningLocal).toBeTruthy();
});

test("word search matches English and the UI language only", async () => {
  i18n.language = "en";
  expect(await vocab.searchVocab("estudiante", 5)).toEqual([]);
  i18n.language = "es";
  expect((await vocab.searchVocab("estudiante", 5)).length).toBeGreaterThan(0);
  i18n.language = "pt";
  expect(await vocab.searchVocab("estudiante", 5)).toEqual([]);
  expect((await vocab.searchVocab("student", 5)).length).toBeGreaterThan(0);
});

test("JLPT drill sentences are translated into the UI language", async () => {
  const id = (await sqlite
    .query(
      "SELECT expression_id AS id FROM expression_reading WHERE expression = '学生'",
    )
    .get()) as { id: number };
  i18n.language = "en";
  const [en] = await vocab.getJlptDrillWords([id.id]);
  i18n.language = "pt";
  const [pt] = await vocab.getJlptDrillWords([id.id]);
  expect(pt.sentences.length).toBe(en.sentences.length);
  expect(pt.sentences.length).toBeGreaterThan(0);
  expect(pt.sentences.map((s) => s.translation)).not.toEqual(
    en.sentences.map((s) => s.translation),
  );
});

test("Vietnamese meanings and Hán Việt readings match only in the Vietnamese UI", async () => {
  const find = async (query: string, language: string) =>
    (await repo.searchKanji({ query, language })).map((r) => r.kanji);
  // "nước" is the Vietnamese meaning of 水, "thuỷ" its Hán Việt reading
  for (const query of ["nước", "thuỷ"]) {
    expect(await find(query, "vi")).toContain("水");
    for (const language of ["en", "ja", "es", "pt"])
      expect(await find(query, language)).not.toContain("水");
  }
  expect(await find("water", "en")).toContain("水");
  expect(await find("agua", "es")).toContain("水");
  i18n.language = "vi";
  expect(await repo.searchCharacters("nước")).toContain("水");
  i18n.language = "es";
  expect(await repo.searchCharacters("nước")).not.toContain("水");
});
