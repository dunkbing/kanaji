import type { Point } from "@/lib/svgPath";

/** Flatten points to [x0, y0, x1, y1, ...] so they copy cheaply to the UI thread. */
export function flattenPoints(points: Point[]): number[] {
  const flat: number[] = new Array(points.length * 2);
  for (let i = 0; i < points.length; i++) {
    flat[i * 2] = points[i].x;
    flat[i * 2 + 1] = points[i].y;
  }
  return flat;
}

/** Polyline "M x y L x y ..." through the first `count` points of a flat array. */
export function polylinePath(flat: number[], count: number): string {
  "worklet";
  const n = Math.min(count, Math.floor(flat.length / 2));
  if (n <= 0) return "";
  let d = `M ${flat[0].toFixed(2)} ${flat[1].toFixed(2)}`;
  for (let i = 1; i < n; i++) {
    d += ` L ${flat[i * 2].toFixed(2)} ${flat[i * 2 + 1].toFixed(2)}`;
  }
  return d;
}

/** Polyline through points linearly interpolated between two flat arrays at `t`. */
export function morphPath(from: number[], to: number[], t: number): string {
  "worklet";
  const n = Math.floor(Math.min(from.length, to.length) / 2);
  if (n <= 0) return "";
  let d = "";
  for (let i = 0; i < n; i++) {
    const x = from[i * 2] + (to[i * 2] - from[i * 2]) * t;
    const y = from[i * 2 + 1] + (to[i * 2 + 1] - from[i * 2 + 1]) * t;
    d += `${i === 0 ? "M" : " L"} ${x.toFixed(2)} ${y.toFixed(2)}`;
  }
  return d;
}
