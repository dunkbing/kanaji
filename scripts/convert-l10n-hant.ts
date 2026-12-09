// Make the zh-Hant dictionary cache from the zh-Hans one, instead of a second
// Gemini run: OpenCC Simplified -> Traditional with Taiwan phrasing (软件 -> 軟體).
//
//   bun scripts/convert-l10n-hant.ts <cache-dir>
//   bun scripts/translate-l10n-gemini.ts <cache-dir> zh-Hant --write
//
// Reads <cache-dir>/zh-Hans-{kanji,radicals,senses,sentences}.jsonl and
// rewrites the matching zh-Hant-*.jsonl files.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as OpenCC from "opencc-js";

const dir = process.argv[2];
if (!dir)
  throw new Error("usage: bun scripts/convert-l10n-hant.ts <cache-dir>");
const toHant = OpenCC.Converter({ from: "cn", to: "twp" });

// Every string value in the record, keys and ids untouched
const convert = (v: unknown): unknown =>
  typeof v === "string"
    ? toHant(v)
    : Array.isArray(v)
      ? v.map(convert)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.entries(v).map(([k, x]) => [
              k,
              k === "key" ? x : convert(x),
            ]),
          )
        : v;

for (const kind of ["kanji", "radicals", "senses", "sentences"]) {
  const src = join(dir, `zh-Hans-${kind}.jsonl`);
  if (!existsSync(src))
    throw new Error(
      `missing ${src}: run translate-l10n-gemini.ts for zh-Hans first`,
    );
  const lines = readFileSync(src, "utf8").split("\n").filter(Boolean);
  writeFileSync(
    join(dir, `zh-Hant-${kind}.jsonl`),
    lines.map((l) => JSON.stringify(convert(JSON.parse(l))) + "\n").join(""),
  );
  console.log(`zh-Hant ${kind}: ${lines.length}`);
}

// Self-check: Taiwan phrasing, and a kanji key stays as it was
console.assert(toHant("软件；网络") === "軟體；網路", "OpenCC twp phrasing");
console.assert(
  JSON.stringify(convert({ key: "发", t: ["发出"] })) ===
    JSON.stringify({ key: "发", t: ["發出"] }),
  "keys untouched",
);
