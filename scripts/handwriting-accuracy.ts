/**
 * Rough accuracy/timing check for the draw-to-search recognizer: "draws" random
 * characters from their own stroke data with noise (shifted/scaled box, wobbly
 * lines, sometimes two strokes merged, one split, or two swapped) and reports
 * top-1/5/10 accuracy and time per query.
 *
 * Usage: bun scripts/handwriting-accuracy.ts [samples=200] [seed=1] [noise=1]
 */
import { Database } from "bun:sqlite";
import { join } from "node:path";

import { interpolatePath, parseSvgPath } from "../lib/svgPath";
import { loadReferencePatterns, type Pattern } from "../lib/handwriting";
import { recognize } from "../lib/handwriting/recognizer";

const samples = Number(process.argv[2] ?? 200);
let seed = Number(process.argv[3] ?? 1);
const noise = Number(process.argv[4] ?? 1);
const rand = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};

const db = new Database(join(import.meta.dir, "../assets/kanaji_data.db"), {
  readonly: true,
});
const rows = db
  .query<{ character: string; paths: string }, []>(
    `SELECT character, group_concat(stroke_path, '|') AS paths
     FROM (SELECT * FROM character_stroke ORDER BY character, stroke_number)
     GROUP BY character`,
  )
  .all();

/** Simulate a finger drawing on a 300px canvas. */
function draw(paths: string[]): { strokes: Pattern; note: string } {
  const scale = (300 / 109) * (0.75 + rand() * 0.3);
  const dx = rand() * 40 - 20;
  const dy = rand() * 40 - 20;
  const shear = (rand() * 0.1 - 0.05) * noise;
  let strokes: Pattern = paths.map((p) => {
    const ph = rand() * 6;
    const amp = (1 + rand() * 2) * noise;
    // Each stroke a little off its place, as when proportions are not exact.
    const ox = (rand() - 0.5) * 8 * noise;
    const oy = (rand() - 0.5) * 8 * noise;
    return interpolatePath(parseSvgPath(p), 30).flatMap((pt, i) => [
      (pt.x + shear * pt.y) * scale +
        dx +
        ox +
        Math.sin(i / 4 + ph) * amp +
        (rand() - 0.5) * 2 * noise,
      pt.y * scale +
        dy +
        oy +
        Math.cos(i / 5 + ph) * amp +
        (rand() - 0.5) * 2 * noise,
    ]);
  });
  let note = "";
  const r = rand();
  if (strokes.length > 2 && r < 0.15) {
    const i = Math.floor(rand() * (strokes.length - 1));
    strokes = [
      ...strokes.slice(0, i),
      [...strokes[i], ...strokes[i + 1]],
      ...strokes.slice(i + 2),
    ];
    note = "merged";
  } else if (r < 0.3) {
    const i = Math.floor(rand() * strokes.length);
    const s = strokes[i];
    const half = Math.floor(s.length / 4) * 2;
    if (half >= 4) {
      strokes = [
        ...strokes.slice(0, i),
        s.slice(0, half + 2),
        s.slice(half),
        ...strokes.slice(i + 1),
      ];
      note = "split";
    }
  } else if (strokes.length > 2 && r < 0.45) {
    const i = Math.floor(rand() * (strokes.length - 1));
    strokes = [...strokes];
    [strokes[i], strokes[i + 1]] = [strokes[i + 1], strokes[i]];
    note = "swapped";
  }
  return { strokes, note };
}

let t = performance.now();
const refs = loadReferencePatterns();
console.log(
  `load+decode: ${(performance.now() - t).toFixed(0)} ms (${refs.length} patterns)`,
);

const hits = { 1: 0, 5: 0, 10: 0 };
const times: number[] = [];
const misses: string[] = [];
for (let k = 0; k < samples; k++) {
  const row = rows[Math.floor(rand() * rows.length)];
  const { strokes, note } = draw(row.paths.split("|"));
  t = performance.now();
  const result = recognize(strokes, refs, 10).map((c) => c.character);
  times.push(performance.now() - t);
  const rank = result.indexOf(row.character);
  if (rank === 0) hits[1]++;
  if (rank >= 0 && rank < 5) hits[5]++;
  if (rank >= 0) hits[10]++;
  else
    misses.push(
      `${row.character}${note ? `(${note})` : ""}->${result.slice(0, 3).join("")}`,
    );
}
times.sort((a, b) => a - b);
const pct = (n: number) => `${((n / samples) * 100).toFixed(1)}%`;
console.log(
  `top-1 ${pct(hits[1])}  top-5 ${pct(hits[5])}  top-10 ${pct(hits[10])}  (n=${samples})`,
);
console.log(
  `query ms: median ${times[Math.floor(times.length / 2)].toFixed(1)}  p95 ${times[Math.floor(times.length * 0.95)].toFixed(1)}  max ${times[times.length - 1].toFixed(1)}`,
);
console.log(`misses: ${misses.slice(0, 20).join(" ")}`);
