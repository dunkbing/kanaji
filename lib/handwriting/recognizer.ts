/**
 * Offline handwritten kanji/kana recognition (stroke based, fully on-device).
 *
 * TypeScript port of the matching algorithm from KanjiCanvas
 * (https://github.com/asdfjkl/kanjicanvas): moment normalization, feature
 * extraction at regular intervals, then a coarse (end-point) and a fine
 * (whole-stroke) classification over an M:N stroke correspondence, which
 * tolerates wrong stroke order and merged/split strokes. Reference patterns
 * are NOT taken from KanjiCanvas; they are generated from the app's own stroke
 * data by scripts/build-handwriting-patterns.ts.
 *
 * Changes from the original: typed flat-array strokes, input strokes are
 * resampled to even spacing before normalization (finger input is
 * time-sampled), whole-whole distance samples the longer stroke
 * proportionally instead of only its first points, and the coarse step reads
 * end points only.
 *
 * Original code: Copyright (c) 2019-2024 Dominik Klein, Copyright (c) 2020
 * Seth Clydesdale. Licensed under the MIT License:
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to
 * deal in the Software without restriction, including without limitation the
 * rights to use, copy, modify, merge, publish, distribute, sublicense, and/or
 * sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
 * FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS
 * IN THE SOFTWARE.
 */

/** A stroke as interleaved coordinates: [x0, y0, x1, y1, ...]. */
export type Stroke = number[];
/** A character as its strokes, in drawing order. */
export type Pattern = Stroke[];

export interface ReferencePattern {
  character: string;
  strokes: Pattern;
}

export interface Candidate {
  character: string;
  score: number;
}

/** Side of the normalized square the features live in. */
export const FEATURE_SIZE = 256;
/** Distance between extracted feature points (in FEATURE_SIZE units). */
const FEATURE_INTERVAL = 20;
/** Spacing used when resampling raw strokes before normalization. */
const RESAMPLE_STEP = 2;
/** How many coarse candidates go through the (slower) fine step. */
const COARSE_KEEP = 100;

// ---------------------------------------------------------------------------
// Preprocessing
// ---------------------------------------------------------------------------

/** Resample a polyline to points `step` apart along its length. */
export function resampleStroke(stroke: Stroke, step: number): Stroke {
  const n = stroke.length / 2;
  if (n === 0) return [];
  const out: Stroke = [stroke[0], stroke[1]];
  if (n === 1) return out;
  let carry = 0;
  for (let i = 1; i < n; i++) {
    let x0 = stroke[2 * i - 2];
    let y0 = stroke[2 * i - 1];
    const x1 = stroke[2 * i];
    const y1 = stroke[2 * i + 1];
    let seg = Math.hypot(x1 - x0, y1 - y0);
    while (carry + seg >= step) {
      const t = (step - carry) / seg;
      x0 += (x1 - x0) * t;
      y0 += (y1 - y0) * t;
      out.push(x0, y0);
      seg = Math.hypot(x1 - x0, y1 - y0);
      carry = 0;
    }
    carry += seg;
  }
  const lx = stroke[stroke.length - 2];
  const ly = stroke[stroke.length - 1];
  if (out[out.length - 2] !== lx || out[out.length - 1] !== ly)
    out.push(lx, ly);
  return out;
}

/** Aspect-ratio adaptive normalization (ARAN). */
function aran(width: number, height: number): number {
  const r1 = height > width ? width / height : height / width;
  return Math.sqrt(Math.sin((Math.PI / 2) * r1));
}

/**
 * Moment normalization: centers the pattern on its centroid and scales each
 * axis by its second moment, so position, size and stroke-weight
 * distribution of the drawing matter less.
 */
export function momentNormalize(pattern: Pattern): Pattern {
  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  let m00 = 0;
  let m10 = 0;
  let m01 = 0;
  for (const s of pattern) {
    for (let j = 0; j < s.length; j += 2) {
      const x = s[j];
      const y = s[j + 1];
      if (x < xMin) xMin = x;
      if (x > xMax) xMax = x;
      if (y < yMin) yMin = y;
      if (y > yMax) yMax = y;
      m10 += x;
      m01 += y;
      m00++;
    }
  }
  if (m00 === 0) return pattern.map(() => []);
  const oldW = xMax - xMin;
  const oldH = yMax - yMin;
  const r2 = aran(oldW, oldH) || 0;
  let aranW = FEATURE_SIZE;
  let aranH = FEATURE_SIZE;
  if (oldH > oldW) aranW = r2 * FEATURE_SIZE;
  else aranH = r2 * FEATURE_SIZE;
  const xOffset = (FEATURE_SIZE - aranW) / 2;
  const yOffset = (FEATURE_SIZE - aranH) / 2;

  const xc = m10 / m00;
  const yc = m01 / m00;
  let mu20 = 0;
  let mu02 = 0;
  for (const s of pattern) {
    for (let j = 0; j < s.length; j += 2) {
      mu20 += (s[j] - xc) ** 2;
      mu02 += (s[j + 1] - yc) ** 2;
    }
  }
  const alpha = aranW / (4 * Math.sqrt(mu20 / m00)) || 0;
  const beta = aranH / (4 * Math.sqrt(mu02 / m00)) || 0;

  return pattern.map((s) => {
    const out: Stroke = new Array(s.length);
    for (let j = 0; j < s.length; j += 2) {
      out[j] = alpha * (s[j] - xc) + aranW / 2 + xOffset;
      out[j + 1] = beta * (s[j + 1] - yc) + aranH / 2 + yOffset;
    }
    return out;
  });
}

/** Keep points roughly every `interval` units along each stroke. */
export function extractFeatures(
  pattern: Pattern,
  interval = FEATURE_INTERVAL,
): Pattern {
  return pattern.map((s) => {
    const n = s.length / 2;
    if (n === 0) return [];
    const out: Stroke = [s[0], s[1]];
    let dist = 0;
    for (let j = 1; j < n; j++) {
      dist += Math.hypot(s[2 * j] - s[2 * j - 2], s[2 * j + 1] - s[2 * j - 1]);
      if (dist >= interval && j > 1) {
        dist -= interval;
        out.push(s[2 * j], s[2 * j + 1]);
      }
    }
    if (out.length === 2 || dist > 0.75 * interval) {
      out.push(s[s.length - 2], s[s.length - 1]);
    }
    return out;
  });
}

/**
 * Full preprocessing for raw strokes in any coordinate space (drawn input or
 * dense reference samples): even resampling, moment normalization, features.
 */
export function toFeatures(raw: Pattern): Pattern {
  // Resample in a space comparable to FEATURE_SIZE so the step is meaningful
  // whatever the canvas size.
  let maxSide = 0;
  let xMin = Infinity;
  let yMin = Infinity;
  let xMax = -Infinity;
  let yMax = -Infinity;
  for (const s of raw) {
    for (let j = 0; j < s.length; j += 2) {
      xMin = Math.min(xMin, s[j]);
      xMax = Math.max(xMax, s[j]);
      yMin = Math.min(yMin, s[j + 1]);
      yMax = Math.max(yMax, s[j + 1]);
    }
  }
  maxSide = Math.max(xMax - xMin, yMax - yMin, 1);
  const scale = FEATURE_SIZE / maxSide;
  const scaled = raw
    .filter((s) => s.length >= 2)
    .map((s) =>
      resampleStroke(
        s.map((v) => v * scale),
        RESAMPLE_STEP,
      ),
    );
  return extractFeatures(momentNormalize(scaled));
}

// ---------------------------------------------------------------------------
// Distances
// ---------------------------------------------------------------------------

function endPointDistance(a: Stroke, b: Stroke): number {
  if (a.length === 0 || b.length === 0) return 0;
  const la = a.length;
  const lb = b.length;
  return (
    Math.abs(a[0] - b[0]) +
    Math.abs(a[1] - b[1]) +
    Math.abs(a[la - 2] - b[lb - 2]) +
    Math.abs(a[la - 1] - b[lb - 1])
  );
}

function initialDistance(a: Stroke, b: Stroke): number {
  const la = a.length / 2;
  const lb = b.length / 2;
  const lmin = Math.min(la, lb);
  const lmax = Math.max(la, lb);
  if (lmin === 0) return 0;
  let dist = 0;
  for (let i = 0; i < 2 * lmin; i++) dist += Math.abs(a[i] - b[i]);
  return dist * (lmax / lmin);
}

function wholeWholeDistance(a: Stroke, b: Stroke): number {
  let long = a;
  let short = b;
  if (a.length < b.length) {
    long = b;
    short = a;
  }
  const n = long.length / 2;
  const m = short.length / 2;
  if (m === 0) return 0;
  let dist = 0;
  for (let i = 0; i < m; i++) {
    const j = m === 1 ? 0 : Math.round((i * (n - 1)) / (m - 1));
    dist +=
      Math.abs(long[2 * j] - short[2 * i]) +
      Math.abs(long[2 * j + 1] - short[2 * i + 1]);
  }
  return dist / m;
}

// ---------------------------------------------------------------------------
// M:N stroke correspondence
// ---------------------------------------------------------------------------

/**
 * Distance between strokes from..to (inclusive, joined) of the larger pattern
 * and stroke `target` of the smaller one.
 */
type GroupMetric = (from: number, to: number, target: number) => number;

/**
 * Map each of the n strokes of the larger pattern to one of the m strokes of
 * the smaller one (-1 = unassigned): greedy start, then 3 rounds of pairwise
 * swap improvement. `d[j * m + i]` is the distance of stroke j to stroke i.
 */
function getMap(n: number, m: number, d: Float64Array): number[] {
  const map: number[] = new Array(n).fill(-1);
  const free: boolean[] = new Array(n).fill(true);
  for (let i = 0; i < m; i++) {
    let minDist = Infinity;
    let minJ = -1;
    for (let j = 0; j < n; j++) {
      if (free[j] && d[j * m + i] < minDist) {
        minDist = d[j * m + i];
        minJ = j;
      }
    }
    if (minJ < 0) break;
    free[minJ] = false;
    map[minJ] = i;
  }
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < n; i++) {
      if (map[i] === -1) continue;
      let dii = d[i * m + map[i]];
      for (let j = 0; j < n; j++) {
        if (map[i] === -1) break;
        if (map[j] !== -1) {
          const djj = d[j * m + map[j]];
          const dij = d[j * m + map[i]];
          const dji = d[i * m + map[j]];
          if (dji + dij < dii + djj) {
            const mj = map[j];
            map[j] = map[i];
            map[i] = mj;
            dii = dij;
          }
        } else {
          const dij = d[j * m + map[i]];
          if (dij < dii) {
            map[j] = map[i];
            map[i] = -1;
            dii = dij;
          }
        }
      }
    }
  }
  return map;
}

/**
 * Turn the 1:1 map into an M:N map: unassigned strokes of the larger pattern
 * are glued to a neighbour (treated as one stroke split in two or more).
 */
function completeMap(map: number[], metric: GroupMetric): number[] {
  if (!map.includes(-1)) return map;
  const len = map.length;

  // Trailing unassigned -> last assigned.
  let lastAssigned = len - 1;
  while (lastAssigned >= 0 && map[lastAssigned] === -1) lastAssigned--;
  if (lastAssigned < 0) return map;
  for (let i = lastAssigned + 1; i < len; i++) map[i] = map[lastAssigned];

  // Leading unassigned -> first assigned.
  let firstAssigned = 0;
  while (map[firstAssigned] === -1) firstAssigned++;
  for (let i = 0; i < firstAssigned; i++) map[i] = map[firstAssigned];

  // Gaps: choose the split point that best fits both neighbours.
  for (let i = 0; i < len - 1; i++) {
    if (map[i + 1] !== -1) continue;
    const start = i;
    let stop = i + 1;
    while (stop < len && map[stop] === -1) stop++;
    let div = start;
    let best = Infinity;
    for (let j = start; j < stop; j++) {
      const d = metric(start, j, map[start]) + metric(j + 1, stop, map[stop]);
      if (d < best) {
        best = d;
        div = j;
      }
    }
    for (let j = start + 1; j <= div; j++) map[j] = map[start];
    for (let j = div + 1; j < stop; j++) map[j] = map[stop];
  }
  return map;
}

/** Sum `metric` over the groups of consecutive strokes sharing a target. */
function sumGroups(map: number[], metric: GroupMetric): number {
  let dist = 0;
  let idx = 0;
  while (idx < map.length) {
    let stop = idx + 1;
    while (stop < map.length && map[stop] === map[idx]) stop++;
    dist += metric(idx, stop - 1, map[idx]);
    idx = stop;
  }
  return dist;
}

function concatRange(strokes: Pattern, from: number, to: number): Stroke {
  if (from === to) return strokes[from];
  const out: Stroke = [];
  for (let i = from; i <= to; i++) {
    const s = strokes[i];
    for (let j = 0; j < s.length; j++) out.push(s[j]);
  }
  return out;
}

/** Returns [larger, smaller] by stroke count. */
function bySize(p1: Pattern, p2: Pattern): [Pattern, Pattern] {
  return p1.length < p2.length ? [p2, p1] : [p1, p2];
}

function pairMatrix(
  k1: Pattern,
  k2: Pattern,
  metric: (a: Stroke, b: Stroke) => number,
): Float64Array {
  const m = k2.length;
  const d = new Float64Array(k1.length * m);
  for (let j = 0; j < k1.length; j++) {
    for (let i = 0; i < m; i++) d[j * m + i] = metric(k1[j], k2[i]);
  }
  return d;
}

/** Coarse score: end points only (a joined group starts at its first stroke's start and ends at its last stroke's end). */
function coarseDistance(p1: Pattern, p2: Pattern): number {
  const [k1, k2] = bySize(p1, p2);
  const group: GroupMetric = (from, to, target) => {
    const a = k1[from];
    const z = k1[to];
    const b = k2[target];
    if (!a || !z || !b || a.length === 0 || b.length === 0) return 0;
    return (
      Math.abs(a[0] - b[0]) +
      Math.abs(a[1] - b[1]) +
      Math.abs(z[z.length - 2] - b[b.length - 2]) +
      Math.abs(z[z.length - 1] - b[b.length - 1])
    );
  };
  const map = completeMap(
    getMap(k1.length, k2.length, pairMatrix(k1, k2, endPointDistance)),
    group,
  );
  return sumGroups(map, group);
}

/** Fine score: whole-stroke distance, penalizing joined groups by length ratio. */
function fineDistance(p1: Pattern, p2: Pattern): number {
  const [k1, k2] = bySize(p1, p2);
  const join: GroupMetric = (from, to, target) =>
    wholeWholeDistance(concatRange(k1, from, to), k2[target] ?? []);
  const map = completeMap(
    getMap(k1.length, k2.length, pairMatrix(k1, k2, initialDistance)),
    join,
  );
  return sumGroups(map, (from, to, target) => {
    const joined = concatRange(k1, from, to);
    const t = k2[target] ?? [];
    let d = wholeWholeDistance(t, joined);
    if (to > from) {
      const lo = Math.min(t.length, joined.length);
      if (lo > 0) d *= Math.max(t.length, joined.length) / lo;
    }
    return d;
  });
}

// ---------------------------------------------------------------------------
// Classification
// ---------------------------------------------------------------------------

/** Users merge/split strokes: allow references with n-2 .. n+2 strokes (a finger lifting at two corners turns one stroke into three). */
function strokeCountFits(input: number, ref: number): boolean {
  return input < ref + 3 && input > ref - 3;
}

/**
 * Recognize a drawn character.
 *
 * @param drawn raw strokes in any coordinate space (e.g. canvas pixels)
 * @param references reference patterns (already in feature space)
 * @param limit number of candidates to return
 */
export function recognize(
  drawn: Pattern,
  references: readonly ReferencePattern[],
  limit = 10,
): Candidate[] {
  const input = toFeatures(drawn).filter((s) => s.length >= 2);
  const n = input.length;
  if (n === 0) return [];

  // Coarse: end-point distance over the stroke correspondence.
  const coarse: { index: number; score: number }[] = [];
  for (let i = 0; i < references.length; i++) {
    const ref = references[i].strokes;
    if (!strokeCountFits(n, ref.length)) continue;
    const lo = Math.min(n, ref.length);
    const hi = Math.max(n, ref.length);
    coarse.push({ index: i, score: coarseDistance(ref, input) * (lo / hi) });
  }
  coarse.sort((a, b) => a.score - b.score);

  // Fine: whole-stroke distance on the best coarse candidates.
  const fine: Candidate[] = [];
  for (let c = 0; c < Math.min(coarse.length, COARSE_KEEP); c++) {
    const ref = references[coarse[c].index];
    const dist = fineDistance(ref.strokes, input);
    fine.push({
      character: ref.character,
      score: dist / Math.min(n, ref.strokes.length),
    });
  }
  fine.sort((a, b) => a.score - b.score);
  return fine.slice(0, limit);
}

// ---------------------------------------------------------------------------
// Compact serialization of reference patterns
// ---------------------------------------------------------------------------

/**
 * Coordinates are shifted by OFFSET, quantized to QUANT units and written as one character of a
 * 64-symbol alphabet each; strokes are separated by spaces and the entry
 * starts with the character itself: "字<x><y><x><y> <x><y>...".
 */
const ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const QUANT = 5;
/** Features may overshoot the square a little; shift so -32..283 fits. */
const OFFSET = 32;
const DECODE: Record<string, number> = Object.fromEntries(
  [...ALPHABET].map((ch, i) => [ch, i]),
);

export function encodePattern(ref: ReferencePattern): string {
  const strokes = ref.strokes.map((s) =>
    s
      .map(
        (v) =>
          ALPHABET[Math.max(0, Math.min(63, Math.round((v + OFFSET) / QUANT)))],
      )
      .join(""),
  );
  return `${ref.character}${strokes.join(" ")}`;
}

export function decodePattern(entry: string): ReferencePattern {
  // The character may be outside the BMP (surrogate pair).
  const cp = entry.codePointAt(0) ?? 0;
  const charLen = cp > 0xffff ? 2 : 1;
  const strokes = entry
    .slice(charLen)
    .split(" ")
    .map((s) => {
      const out: Stroke = new Array(s.length);
      for (let i = 0; i < s.length; i++) out[i] = DECODE[s[i]] * QUANT - OFFSET;
      return out;
    });
  return { character: entry.slice(0, charLen), strokes };
}
