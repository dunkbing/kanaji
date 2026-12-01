// Import kanji meanings, vocabulary meanings and sentence translations for
// extra UI languages (es, pt) into assets/kanaji_data.db, from open sources:
//   KANJIDIC2 (kanji meanings), JMdict (vocab glosses), Tatoeba (sentences).
// Adds three tables and leaves existing tables untouched:
//   kanji_meaning_l10n(kanji, lang, meaning, priority)
//   expression_meaning_l10n(expression_id, lang, meaning, priority)  -- expression_id = JMdict ent_seq
//   sentence_l10n(tatoeba_id, lang, translation)
// Rows exist only where the source has data; the app falls back to English.
//
//   bun scripts/import-l10n-meanings.ts <download-dir>
// The download dir is reused if the files are already there.
import { Database } from "bun:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir) throw new Error("usage: bun scripts/import-l10n-meanings.ts <download-dir>");
mkdirSync(dir, { recursive: true });
const DB = join(import.meta.dir, "../assets/kanaji_data.db");

const LANGS = [
  { lang: "es", kanjidic: "es", jmdict: "spa", tatoeba: "spa" },
  { lang: "pt", kanjidic: "pt", jmdict: "por", tatoeba: "por" },
];

const sh = (cmd: string[]) => {
  const p = Bun.spawnSync(cmd, { stderr: "pipe", maxBuffer: 1 << 30 });
  if (p.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${p.stderr.toString()}`);
  return p.stdout.toString();
};
const fetchOnce = (url: string, file: string) => {
  const path = join(dir, file);
  if (!existsSync(path)) sh(["curl", "-sSfL", "-o", path, url]);
  return path;
};
const unescape = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

const db = new Database(DB);
db.run("PRAGMA journal_mode = DELETE");
db.run(`CREATE TABLE IF NOT EXISTS kanji_meaning_l10n(
  kanji TEXT NOT NULL, lang TEXT NOT NULL, meaning TEXT NOT NULL, priority INTEGER NOT NULL,
  PRIMARY KEY (kanji, lang, priority))`);
db.run(`CREATE TABLE IF NOT EXISTS expression_meaning_l10n(
  expression_id INTEGER NOT NULL, lang TEXT NOT NULL, meaning TEXT NOT NULL, priority INTEGER NOT NULL,
  PRIMARY KEY (expression_id, lang, priority))`);
db.run(`CREATE TABLE IF NOT EXISTS sentence_l10n(
  tatoeba_id INTEGER NOT NULL, lang TEXT NOT NULL, translation TEXT NOT NULL,
  PRIMARY KEY (tatoeba_id, lang))`);

// --- KANJIDIC2 ---------------------------------------------------------------
const kd = sh(["gunzip", "-c", fetchOnce("http://www.edrdg.org/kanjidic/kanjidic2.xml.gz", "kanjidic2.xml.gz")]);
const appKanji = new Set(db.query<{ kanji: string }, []>("SELECT DISTINCT kanji FROM kanji_meaning").all().map((r) => r.kanji));

// --- JMdict (glosses are per entry: non-English senses don't line up with English ones)
const jm = sh(["gunzip", "-c", fetchOnce("http://ftp.edrdg.org/pub/Nihongo/JMdict.gz", "JMdict.gz")]);
const appVocab = new Set(
  db.query<{ id: number }, []>("SELECT DISTINCT expression_id AS id FROM expression_meaning").all().map((r) => r.id),
);

// --- Tatoeba: links from the app's Japanese sentences to the target language
const appSentences = new Set(db.query<{ id: number }, []>("SELECT tatoeba_id AS id FROM sentence").all().map((r) => r.id));
const linksPath = join(dir, "links.tsv");
if (!existsSync(linksPath)) {
  // links.tar.bz2 is large; keep only the links that start at the app's sentences
  const ids = join(dir, "ids.txt");
  await Bun.write(ids, [...appSentences].join("\n") + "\n");
  sh(["sh", "-c", `curl -sSfL https://downloads.tatoeba.org/exports/links.tar.bz2 | bzcat | tar -xO | awk 'NR==FNR{ids[$1]=1; next} ($1 in ids){print $1"\\t"$2}' '${ids}' - > '${linksPath}'`]);
}
const linksTo = new Map<number, number[]>(); // target sentence id -> app sentence ids
for (const line of (await Bun.file(linksPath).text()).split("\n")) {
  const [a, b] = line.split("\t").map(Number);
  if (!a || !b) continue;
  linksTo.set(b, [...(linksTo.get(b) ?? []), a]);
}

const insKanji = db.prepare("INSERT INTO kanji_meaning_l10n VALUES (?, ?, ?, ?)");
const insVocab = db.prepare("INSERT INTO expression_meaning_l10n VALUES (?, ?, ?, ?)");
const insSentence = db.prepare("INSERT OR IGNORE INTO sentence_l10n VALUES (?, ?, ?)");

for (const L of LANGS) {
  const counts = { kanji: 0, vocab: 0, sentences: 0 };
  db.transaction(() => {
    db.run("DELETE FROM kanji_meaning_l10n WHERE lang = ?", [L.lang]);
    db.run("DELETE FROM expression_meaning_l10n WHERE lang = ?", [L.lang]);
    db.run("DELETE FROM sentence_l10n WHERE lang = ?", [L.lang]);

    const meaningRe = new RegExp(`<meaning m_lang="${L.kanjidic}">(.+?)</meaning>`, "g");
    for (const c of kd.split("<character>").slice(1)) {
      const lit = c.match(/<literal>(.+?)<\/literal>/)?.[1];
      if (!lit || !appKanji.has(lit)) continue;
      const ms = [...new Set([...c.matchAll(meaningRe)].map((m) => unescape(m[1]).trim()).filter(Boolean))];
      ms.forEach((m, i) => insKanji.run(lit, L.lang, m, i));
      if (ms.length) counts.kanji++;
    }

    const glossRe = new RegExp(`<gloss xml:lang="${L.jmdict}"[^>]*>(.+?)</gloss>`, "g");
    for (const e of jm.split("<entry>").slice(1)) {
      const id = Number(e.match(/<ent_seq>(\d+)<\/ent_seq>/)?.[1]);
      if (!appVocab.has(id)) continue;
      const gs = [...new Set([...e.matchAll(glossRe)].map((m) => unescape(m[1]).trim()).filter(Boolean))].slice(0, 8);
      gs.forEach((g, i) => insVocab.run(id, L.lang, g, i));
      if (gs.length) counts.vocab++;
    }
  })();

  const file = fetchOnce(
    `https://downloads.tatoeba.org/exports/per_language/${L.tatoeba}/${L.tatoeba}_sentences.tsv.bz2`,
    `${L.tatoeba}_sentences.tsv.bz2`,
  );
  const rows = sh(["bzcat", file]).split("\n");
  db.transaction(() => {
    for (const row of rows) {
      const [id, , text] = row.split("\t");
      const targets = linksTo.get(Number(id));
      if (!targets || !text) continue;
      for (const jp of targets) {
        if (insSentence.run(jp, L.lang, text.trim()).changes) counts.sentences++;
      }
    }
  })();
  console.log(`${L.lang}: kanji ${counts.kanji}, vocab entries ${counts.vocab}, sentences ${counts.sentences}`);
}
db.run("VACUUM");
db.close();
