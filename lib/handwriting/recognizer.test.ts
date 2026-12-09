import { Database } from "bun:sqlite";
import { join } from "node:path";
import { expect, test } from "bun:test";

import { interpolatePath, parseSvgPath } from "../svgPath";
import { loadReferencePatterns } from "./index";
import {
  decodePattern,
  encodePattern,
  recognize,
  type Pattern,
} from "./recognizer";

const db = new Database(join(import.meta.dir, "../../assets/kanaji_data.db"), {
  readonly: true,
});

/** Draw a character from its stroke data on a 300px canvas, a bit wobbly. */
function drawFromReference(
  character: string,
  swap?: [number, number],
): Pattern {
  const paths = db
    .query<{ stroke_path: string }, [string]>(
      "SELECT stroke_path FROM character_stroke WHERE character = ? ORDER BY stroke_number",
    )
    .all(character)
    .map((r) => r.stroke_path);
  const strokes = paths.map((p, s) =>
    interpolatePath(parseSvgPath(p), 30).flatMap((pt, i) => [
      pt.x * 2.4 + 20 + Math.sin(i / 3 + s) * 2,
      pt.y * 2.6 + 10 + Math.cos(i / 4 + s) * 2,
    ]),
  );
  if (swap)
    [strokes[swap[0]], strokes[swap[1]]] = [strokes[swap[1]], strokes[swap[0]]];
  return strokes;
}

test("recognizes characters drawn with jitter and a slightly wrong stroke order", () => {
  const refs = loadReferencePatterns();
  const cases: [string, [number, number] | undefined][] = [
    ["日", undefined],
    ["木", [2, 3]],
    ["語", [0, 1]],
    ["あ", [0, 1]],
    ["ネ", undefined],
    ["書", [4, 5]],
  ];
  for (const [character, swap] of cases) {
    const top5 = recognize(drawFromReference(character, swap), refs, 5).map(
      (c) => c.character,
    );
    expect(top5).toContain(character);
  }
});

test("pattern encoding round-trips within the quantization step", () => {
  const ref = {
    character: "𠮟",
    strokes: [
      [0, 10, 128, 255.4],
      [-20, 280],
    ],
  };
  const back = decodePattern(encodePattern(ref));
  expect(back.character).toBe("𠮟");
  back.strokes.flat().forEach((v, i) => {
    expect(Math.abs(v - ref.strokes.flat()[i])).toBeLessThanOrEqual(2.5);
  });
});

test("recognizes a one-stroke kana drawn in three pieces", () => {
  const [stroke] = drawFromReference("ひ");
  const a = Math.floor(stroke.length / 12) * 2;
  const b = Math.floor((stroke.length * 0.8) / 2) * 2;
  const pieces = [
    stroke.slice(0, a + 2),
    stroke.slice(a, b + 2),
    stroke.slice(b),
  ];
  const top5 = recognize(pieces, loadReferencePatterns(), 5).map(
    (c) => c.character,
  );
  expect(top5).toContain("ひ");
});
