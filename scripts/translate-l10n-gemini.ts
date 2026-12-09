// Translate kanji meanings, vocabulary sense glosses and example sentences
// into a language from db/l10n-languages.ts with Gemini, the way the Vietnamese data was made.
// Each request carries the Japanese with its English, so short glosses are
// translated in context ("spring" for バネ vs 春).
//
//   GEMINI_API_KEY=... bun scripts/translate-l10n-gemini.ts <cache-dir> <lang> [--limit N] [--write]
//
// Results are cached as JSONL in <cache-dir> (re-runs only send what's missing).
// --limit N: only the N most common items of each kind (a pilot).
// --write: store the cached results in assets/kanaji_data.db:
//   kanji_meaning_l10n and radical_l10n (replace the language's rows),
//   vocab_sense_gloss with the language's gloss code (like vie),
//   sentence_l10n for sentences without a human Tatoeba translation.
import { Database } from "bun:sqlite";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { L10N_LANGUAGES as LANGS } from "../db/l10n-languages";

const [cacheDir, lang] = process.argv.slice(2);
if (!cacheDir || !Object.hasOwn(LANGS, lang))
  throw new Error(
    `usage: bun scripts/translate-l10n-gemini.ts <cache-dir> <${Object.keys(LANGS).join("|")}> [--limit N] [--write]`,
  );
const L = LANGS[lang];
const limitArg = process.argv.indexOf("--limit");
const LIMIT = limitArg > 0 ? Number(process.argv[limitArg + 1]) : Infinity;
const WRITE = process.argv.includes("--write");
if (lang === "zh-Hant" && !WRITE)
  throw new Error(
    "zh-Hant comes from zh-Hans: run scripts/convert-l10n-hant.ts, then --write",
  );
const MODEL = process.env.GEMINI_MODEL ?? "gemini-3.8-flash";
const CONCURRENCY = 3; // the key also serves another app's live traffic
const DB = join(import.meta.dir, "../assets/kanaji_data.db");
mkdirSync(cacheDir, { recursive: true });

type Kanji = { k: string; en: string[] };
type Entry = {
  id: number;
  word: string;
  kana: string;
  senses: { id: number; en: string[] }[];
};
type Sentence = { id: number; ja: string; en: string };

const db = new Database(DB, { readonly: !WRITE });

// The JMdict key (sense_id, gloss_text) silently dropped a gloss spelled like one in another
// language (pt "animal" = es "animal", zh-Hant 人 = zh-Hans 人): key it by language too.
// WITHOUT ROWID stores the table as its key index instead of both (-13 MB); English is "eng",
// not NULL; ord keeps the dictionary order of glosses (was rowid; the key sorts by text).
const glossSql =
  db
    .query<{ sql: string }, []>(
      "SELECT sql FROM sqlite_master WHERE name = 'vocab_sense_gloss'",
    )
    .get()?.sql ?? "";
const migrate = WRITE && glossSql.includes("PRIMARY KEY(sense_id, gloss_text)");
const GLOSS_ORDER = migrate || glossSql.includes(" ord ") ? "g.ord" : "g.rowid";
if (migrate) {
  db.transaction(() => {
    db.run(`CREATE TABLE vocab_sense_gloss_new (
      sense_id INTEGER NOT NULL, gloss_text TEXT NOT NULL, language TEXT NOT NULL DEFAULT 'eng', type TEXT DEFAULT NULL, ord INTEGER NOT NULL,
      PRIMARY KEY(sense_id, language, gloss_text),
      FOREIGN KEY (sense_id) REFERENCES vocab_sense(id) ON DELETE CASCADE) WITHOUT ROWID`);
    db.run(
      "INSERT INTO vocab_sense_gloss_new SELECT sense_id, gloss_text, COALESCE(language, 'eng'), type, rowid FROM vocab_sense_gloss",
    );
    db.run("DROP TABLE vocab_sense_gloss");
    db.run("ALTER TABLE vocab_sense_gloss_new RENAME TO vocab_sense_gloss");
  })();
  console.log(
    "vocab_sense_gloss: keyed by language, WITHOUT ROWID, ord column",
  );
}

// --- what to translate, most common first ---------------------------------
const kanji: Kanji[] = (() => {
  const rows = db
    .query<{ k: string; m: string }, []>(
      `SELECT km.kanji k, km.meaning m FROM kanji_meaning km JOIN kanji_data kd ON kd.kanji = km.kanji
       ORDER BY kd.frequency IS NULL, kd.frequency, km.kanji, km.priority`,
    )
    .all();
  const by = new Map<string, string[]>();
  for (const r of rows) by.set(r.k, [...(by.get(r.k) ?? []), r.m]);
  return [...by].map(([k, en]) => ({ k, en }));
})();

const entries: Entry[] = (() => {
  const rank = new Map<number, number>();
  for (const r of db
    .query<{ id: number; rank: number }, []>(
      "SELECT expression_id id, MIN(rank) rank FROM expression_reading GROUP BY expression_id",
    )
    .all())
    rank.set(r.id, r.rank);
  const word = new Map<number, string>();
  for (const r of db
    .query<{ id: number; w: string }, []>(
      "SELECT entry_id id, reading w FROM vocab_kanji_element ORDER BY priority IS NULL, priority, element_id",
    )
    .all())
    if (!word.has(r.id)) word.set(r.id, r.w);
  const kana = new Map<number, string>();
  for (const r of db
    .query<{ id: number; w: string }, []>(
      "SELECT entry_id id, reading w FROM vocab_kana_element ORDER BY priority IS NULL, priority, element_id",
    )
    .all())
    if (!kana.has(r.id)) kana.set(r.id, r.w);
  const senses = new Map<number, { id: number; en: string[] }[]>();
  for (const r of db
    .query<{ e: number; s: number; g: string }, []>(
      `SELECT vs.entry_id e, vs.id s, g.gloss_text g FROM vocab_sense vs
       JOIN vocab_sense_gloss g ON g.sense_id = vs.id
       WHERE g.language IS NULL OR g.language = 'eng' ORDER BY vs.entry_id, vs.id, ${GLOSS_ORDER}`,
    )
    .all()) {
    const list = senses.get(r.e) ?? [];
    const last = list[list.length - 1];
    if (last?.id === r.s) last.en.push(r.g);
    else list.push({ id: r.s, en: [r.g] });
    senses.set(r.e, list);
  }
  return [...senses]
    .map(([id, s]) => ({
      id,
      word: word.get(id) ?? kana.get(id) ?? "",
      kana: kana.get(id) ?? "",
      senses: s,
    }))
    .sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9));
})();

const radicals: Kanji[] = db
  .query<{ k: string; m: string }, []>(
    "SELECT radical k, meaning m FROM radical WHERE meaning IS NOT NULL ORDER BY strokesCount, radical",
  )
  .all()
  .map((r) => ({ k: r.k, en: [r.m] }));

const sentences: Sentence[] = db
  .query<{ id: number; ja: string; en: string }, [string]>(
    `SELECT s.tatoeba_id id, s.sentence ja, s.translation en FROM sentence s
     WHERE NOT EXISTS (SELECT 1 FROM sentence_l10n sl WHERE sl.tatoeba_id = s.tatoeba_id AND sl.lang = ?)
     ORDER BY s.score DESC`,
  )
  .all(lang);

// --- cache ------------------------------------------------------------------
const cachePath = (kind: string) => join(cacheDir, `${lang}-${kind}.jsonl`);
const loadCache = <T extends { key: string | number }>(kind: string) => {
  const map = new Map<string | number, T>();
  if (existsSync(cachePath(kind)))
    for (const line of readFileSync(cachePath(kind), "utf8").split("\n"))
      if (line) {
        const r = JSON.parse(line) as T;
        map.set(r.key, r);
      }
  return map;
};

// --- Gemini -----------------------------------------------------------------
const KEY = process.env.GEMINI_API_KEY;
const gemini = async (prompt: string, schema: unknown): Promise<unknown> => {
  if (!KEY) throw new Error("GEMINI_API_KEY is not set");
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": KEY },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json",
            responseSchema: schema,
          },
        }),
      },
    );
    if (r.ok) {
      const j = (await r.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text =
        j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ??
        "";
      try {
        return JSON.parse(text);
      } catch {
        if (attempt >= 4) throw new Error(`bad JSON from ${MODEL}`);
      }
    } else if (r.status === 429 || r.status >= 500) {
      if (attempt >= 8)
        throw new Error(`${MODEL} ${r.status} after ${attempt} tries`);
      await Bun.sleep(Math.min(60_000, 2000 * 2 ** attempt));
    } else {
      throw new Error(
        `${MODEL} ${r.status}: ${(await r.text()).slice(0, 300)}`,
      );
    }
  }
};

const RULES = `Translate into ${L.name}. Rules:
- These are dictionary entries for learners of Japanese. Use the Japanese to pick the right sense of each English gloss.
- Keep each item short and dictionary-like, the same number of items in the same order. Don't add explanations or new meanings.
- Keep text in parentheses as notes, translated. Keep Japanese, romaji, numbers and abbreviations like "e.g." meaning as is.
- Reply with JSON only, matching the schema.`;

const run = async <I, O extends { key: string | number }>(
  kind: string,
  items: I[],
  key: (i: I) => string | number,
  batchSize: number,
  translate: (batch: I[]) => Promise<O[]>,
) => {
  const cache = loadCache<O>(kind);
  const todo = items.slice(0, LIMIT).filter((i) => !cache.has(key(i)));
  const batches: I[][] = [];
  for (let i = 0; i < todo.length; i += batchSize)
    batches.push(todo.slice(i, i + batchSize));
  let done = 0,
    failed = 0;
  const worker = async () => {
    for (let b = batches.shift(); b; b = batches.shift()) {
      try {
        const out = await translate(b);
        appendFileSync(
          cachePath(kind),
          out.map((o) => JSON.stringify(o) + "\n").join(""),
        );
        out.forEach((o) => cache.set(o.key, o));
        done += out.length;
        failed += b.length - out.length;
      } catch (e) {
        failed += b.length;
        console.error(`${kind}: ${(e as Error).message}`);
      }
      process.stdout.write(
        `\r${lang} ${kind}: ${done}/${todo.length} new, ${failed} failed   `,
      );
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  console.log(`\n${lang} ${kind}: ${cache.size} cached`);
  return cache;
};

type KanjiOut = { key: string; t: string[] };
type EntryOut = { key: number; senses: { id: number; t: string[] }[] };
type SentenceOut = { key: number; t: string };
const arr = (items: unknown) => ({ type: "ARRAY", items });
const str = { type: "STRING" };
const obj = (properties: Record<string, unknown>) => ({
  type: "OBJECT",
  properties,
  required: Object.keys(properties),
});

// Kanji and radicals: [{k, en: [meanings]}] -> same number of meanings back
const translateMeanings =
  (what: string) =>
  async (batch: Kanji[]): Promise<KanjiOut[]> => {
    const res = (await gemini(
      `${RULES}\nEach item is ${what}; translate the meanings.\n${JSON.stringify(batch)}`,
      arr(obj({ k: str, t: arr(str) })),
    )) as { k: string; t: string[] }[];
    const by = new Map(res.map((r) => [r.k, r.t]));
    // keep only answers with the same number of meanings as the English
    return batch.flatMap((k) => {
      const t = by.get(k.k);
      return t && t.length === k.en.length ? [{ key: k.k, t }] : [];
    });
  };

if (!WRITE) {
  await run<Kanji, KanjiOut>(
    "kanji",
    kanji,
    (k) => k.k,
    80,
    translateMeanings("a kanji with its English meanings"),
  );
  await run<Kanji, KanjiOut>(
    "radicals",
    radicals,
    (k) => k.k,
    80,
    translateMeanings(
      "a kanji radical (component) with its English name, comma-separated alternatives kept as one string",
    ),
  );

  await run<Entry, EntryOut>(
    "senses",
    entries,
    (e) => e.id,
    40,
    async (batch) => {
      const input = batch.map((e) => ({
        id: e.id,
        word: e.word,
        kana: e.kana,
        senses: e.senses.map((s) => s.en),
      }));
      const res = (await gemini(
        `${RULES}\nEach item is a Japanese word with its senses; each sense is a list of English glosses. Translate every gloss, keeping the senses and gloss counts.\n${JSON.stringify(input)}`,
        arr(obj({ id: { type: "INTEGER" }, senses: arr(arr(str)) })),
      )) as { id: number; senses: string[][] }[];
      const by = new Map(res.map((r) => [r.id, r.senses]));
      return batch.flatMap((e) => {
        const t = by.get(e.id);
        const ok =
          t &&
          t.length === e.senses.length &&
          t.every((s, i) => s.length === e.senses[i].en.length);
        return ok
          ? [
              {
                key: e.id,
                senses: e.senses.map((s, i) => ({ id: s.id, t: t[i] })),
              },
            ]
          : [];
      });
    },
  );

  await run<Sentence, SentenceOut>(
    "sentences",
    sentences,
    (s) => s.id,
    40,
    async (batch) => {
      const res = (await gemini(
        `Translate these Japanese example sentences into ${L.name}, naturally, following the Japanese (the English is a reference translation). Reply with JSON only.\n${JSON.stringify(batch)}`,
        arr(obj({ id: { type: "INTEGER" }, t: str })),
      )) as { id: number; t: string }[];
      const ids = new Set(batch.map((s) => s.id));
      return res
        .filter((r) => ids.has(r.id) && r.t.trim())
        .map((r) => ({ key: r.id, t: r.t.trim() }));
    },
  );
} else {
  const k = loadCache<KanjiOut>("kanji");
  const e = loadCache<EntryOut>("senses");
  const s = loadCache<SentenceOut>("sentences");
  const r = loadCache<KanjiOut>("radicals");
  db.run(
    "CREATE TABLE IF NOT EXISTS radical_l10n(radical TEXT NOT NULL, lang TEXT NOT NULL, meaning TEXT NOT NULL, PRIMARY KEY (radical, lang))",
  );
  db.transaction(() => {
    db.run("DELETE FROM radical_l10n WHERE lang = ?", [lang]);
    const insR = db.prepare(
      "INSERT OR IGNORE INTO radical_l10n VALUES (?, ?, ?)",
    );
    for (const x of r.values())
      if (x.t[0]?.trim()) insR.run(x.key, lang, x.t[0].trim());
    db.run("DELETE FROM kanji_meaning_l10n WHERE lang = ?", [lang]);
    const insK = db.prepare(
      "INSERT OR IGNORE INTO kanji_meaning_l10n VALUES (?, ?, ?, ?)",
    );
    for (const r of k.values())
      [...new Set(r.t.map((x) => x.trim()).filter(Boolean))].forEach((m, i) =>
        insK.run(r.key, lang, m, i),
      );
    db.run("DELETE FROM vocab_sense_gloss WHERE language = ?", [L.gloss]);
    const insG = db.prepare(
      "INSERT OR IGNORE INTO vocab_sense_gloss (sense_id, gloss_text, language, ord) VALUES (?, ?, ?, ?)",
    );
    for (const r of e.values())
      for (const sense of r.senses)
        sense.t.forEach(
          (g, i) => g.trim() && insG.run(sense.id, g.trim(), L.gloss, i),
        );
    // human Tatoeba translations stay; Gemini fills the rest
    const insS = db.prepare(
      "INSERT OR IGNORE INTO sentence_l10n VALUES (?, ?, ?)",
    );
    for (const r of s.values()) insS.run(r.key, lang, r.t);
  })();
  db.run("VACUUM");
  console.log(
    `${lang}: wrote ${k.size} kanji, ${r.size} radicals, ${e.size} words, ${s.size} sentences`,
  );
}
db.close();
