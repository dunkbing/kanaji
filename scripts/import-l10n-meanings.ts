// Set up the l10n tables (languages in db/l10n-languages.ts) in assets/kanaji_data.db and import human
// translations of the app's example sentences from Tatoeba. Run this first,
// then scripts/translate-l10n-gemini.ts for kanji meanings, word glosses and
// the sentences Tatoeba doesn't have.
//   kanji_meaning_l10n(kanji, lang, meaning, priority)
//   sentence_l10n(tatoeba_id, lang, translation)
// (Word glosses go into vocab_sense_gloss with language spa/por, like vie.)
//
//   bun scripts/import-l10n-meanings.ts <download-dir>
// The download dir is reused if the files are already there.
import { Database } from "bun:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { L10N_LANGUAGES } from "../db/l10n-languages";

const dir = process.argv[2];
if (!dir)
  throw new Error("usage: bun scripts/import-l10n-meanings.ts <download-dir>");
mkdirSync(dir, { recursive: true });
const DB = join(import.meta.dir, "../assets/kanaji_data.db");
const LANGS = Object.entries(L10N_LANGUAGES).flatMap(([lang, l]) =>
  l.tatoeba ? [{ lang, tatoeba: l.tatoeba }] : [],
);

const sh = (cmd: string[]) => {
  const p = Bun.spawnSync(cmd, { stderr: "pipe", maxBuffer: 1 << 30 });
  if (p.exitCode !== 0)
    throw new Error(`${cmd.join(" ")}: ${p.stderr.toString()}`);
  return p.stdout.toString();
};

const db = new Database(DB);
db.run("PRAGMA journal_mode = DELETE");
db.run(`CREATE TABLE IF NOT EXISTS kanji_meaning_l10n(
  kanji TEXT NOT NULL, lang TEXT NOT NULL, meaning TEXT NOT NULL, priority INTEGER NOT NULL,
  PRIMARY KEY (kanji, lang, priority))`);
db.run(`CREATE TABLE IF NOT EXISTS sentence_l10n(
  tatoeba_id INTEGER NOT NULL, lang TEXT NOT NULL, translation TEXT NOT NULL,
  PRIMARY KEY (tatoeba_id, lang))`);

// Links from the app's Japanese sentences (links.tar.bz2 is large, so keep
// only the links that start at them)
const appSentences = db
  .query<{ id: number }, []>("SELECT tatoeba_id AS id FROM sentence")
  .all()
  .map((r) => r.id);
const linksPath = join(dir, "links.tsv");
if (!existsSync(linksPath)) {
  const ids = join(dir, "ids.txt");
  await Bun.write(ids, appSentences.join("\n") + "\n");
  sh([
    "sh",
    "-c",
    `curl -sSfL https://downloads.tatoeba.org/exports/links.tar.bz2 | bzcat | tar -xO | awk 'NR==FNR{ids[$1]=1; next} ($1 in ids){print $1"\\t"$2}' '${ids}' - > '${linksPath}'`,
  ]);
}
const linksTo = new Map<number, number[]>(); // target sentence id -> app sentence ids
for (const line of (await Bun.file(linksPath).text()).split("\n")) {
  const [a, b] = line.split("\t").map(Number);
  if (a && b) linksTo.set(b, [...(linksTo.get(b) ?? []), a]);
}

const ins = db.prepare("INSERT OR IGNORE INTO sentence_l10n VALUES (?, ?, ?)");
for (const L of LANGS) {
  const file = join(dir, `${L.tatoeba}_sentences.tsv.bz2`);
  if (!existsSync(file))
    sh([
      "curl",
      "-sSfL",
      "-o",
      file,
      `https://downloads.tatoeba.org/exports/per_language/${L.tatoeba}/${L.tatoeba}_sentences.tsv.bz2`,
    ]);
  let n = 0;
  db.transaction(() => {
    db.run("DELETE FROM sentence_l10n WHERE lang = ?", [L.lang]);
    for (const row of sh(["bzcat", file]).split("\n")) {
      const [id, , text] = row.split("\t");
      for (const jp of linksTo.get(Number(id)) ?? [])
        if (text && ins.run(jp, L.lang, text.trim()).changes) n++;
    }
  })();
  console.log(`${L.lang}: ${n} sentences from Tatoeba`);
}
db.run("VACUUM");
db.close();
