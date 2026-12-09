/**
 * Builds assets/handwriting-patterns.json, the reference set for draw-to-search,
 * from the app's own stroke data (character_stroke in assets/kanaji_data.db,
 * KanjiVG paths in a 109x109 box).
 *
 * Usage: bun scripts/build-handwriting-patterns.ts
 */
import { Database } from "bun:sqlite";
import { join } from "node:path";

import { interpolatePath, parseSvgPath } from "../lib/svgPath";
import {
  encodePattern,
  toFeatures,
  type Pattern,
} from "../lib/handwriting/recognizer";

const root = join(import.meta.dir, "..");
const db = new Database(join(root, "assets/kanaji_data.db"), {
  readonly: true,
});
const rows = db
  .query<{ character: string; stroke_path: string }, []>(
    "SELECT character, stroke_path FROM character_stroke ORDER BY character, stroke_number",
  )
  .all();

const byChar = new Map<string, string[]>();
for (const r of rows) {
  const list = byChar.get(r.character) ?? [];
  list.push(r.stroke_path);
  byChar.set(r.character, list);
}

const entries: string[] = [];
for (const [character, paths] of byChar) {
  const raw: Pattern = paths.map((p) =>
    interpolatePath(parseSvgPath(p), 64).flatMap((pt) => [pt.x, pt.y]),
  );
  entries.push(encodePattern({ character, strokes: toFeatures(raw) }));
}

const out = join(root, "assets/handwriting-patterns.json");
await Bun.write(out, JSON.stringify(entries));
console.log(
  `${entries.length} characters -> ${out} (${(Bun.file(out).size / 1024).toFixed(0)} KB)`,
);
