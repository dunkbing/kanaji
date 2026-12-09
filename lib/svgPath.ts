/**
 * SVG Path Parser and Utilities
 * Ported from kanaji-kt SvgCommandParser.kt
 *
 * Parses SVG path commands (M, L, C, Q, Z, etc.) into points
 */

export interface Point {
  x: number;
  y: number;
}

export interface PathSegment {
  type: "M" | "L" | "C" | "Q" | "Z" | "H" | "V" | "S" | "T" | "A";
  points: Point[];
}

/**
 * Parse SVG path string into segments
 */
export function parseSvgPath(pathString: string): PathSegment[] {
  const segments: PathSegment[] = [];

  if (!pathString || pathString.trim().length === 0) {
    return segments;
  }

  const commands = pathString.match(
    /[MmLlHhVvCcSsQqTtAaZz][^MmLlHhVvCcSsQqTtAaZz]*/g,
  );

  if (!commands) return segments;

  let currentX = 0;
  let currentY = 0;
  let lastControlX = 0;
  let lastControlY = 0;

  for (const cmd of commands) {
    const type = cmd[0];
    const isRelative = type === type.toLowerCase();
    const absType = type.toUpperCase() as PathSegment["type"];
    const numbers =
      cmd
        .slice(1)
        // Match signed decimals/ints (also handles cases without comma separators like "0.8-0.05")
        .match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi)
        ?.map(Number)
        .filter((n) => !isNaN(n)) ?? [];

    switch (absType) {
      case "M": {
        // Move to - requires at least 2 numbers
        if (numbers.length < 2) break;
        const x = isRelative ? currentX + numbers[0] : numbers[0];
        const y = isRelative ? currentY + numbers[1] : numbers[1];
        segments.push({ type: "M", points: [{ x, y }] });
        currentX = x;
        currentY = y;
        // Handle implicit line-to commands after M
        for (let i = 2; i + 1 < numbers.length; i += 2) {
          const lx = isRelative ? currentX + numbers[i] : numbers[i];
          const ly = isRelative ? currentY + numbers[i + 1] : numbers[i + 1];
          segments.push({ type: "L", points: [{ x: lx, y: ly }] });
          currentX = lx;
          currentY = ly;
        }
        break;
      }

      case "L": {
        // Line to - requires pairs of numbers
        for (let i = 0; i + 1 < numbers.length; i += 2) {
          const x = isRelative ? currentX + numbers[i] : numbers[i];
          const y = isRelative ? currentY + numbers[i + 1] : numbers[i + 1];
          segments.push({ type: "L", points: [{ x, y }] });
          currentX = x;
          currentY = y;
        }
        break;
      }

      case "H": {
        // Horizontal line
        for (const n of numbers) {
          const x = isRelative ? currentX + n : n;
          segments.push({ type: "L", points: [{ x, y: currentY }] });
          currentX = x;
        }
        break;
      }

      case "V": {
        // Vertical line
        for (const n of numbers) {
          const y = isRelative ? currentY + n : n;
          segments.push({ type: "L", points: [{ x: currentX, y }] });
          currentY = y;
        }
        break;
      }

      case "C": {
        // Cubic Bezier - requires 6 numbers per curve
        for (let i = 0; i + 5 < numbers.length; i += 6) {
          const x1 = isRelative ? currentX + numbers[i] : numbers[i];
          const y1 = isRelative ? currentY + numbers[i + 1] : numbers[i + 1];
          const x2 = isRelative ? currentX + numbers[i + 2] : numbers[i + 2];
          const y2 = isRelative ? currentY + numbers[i + 3] : numbers[i + 3];
          const x = isRelative ? currentX + numbers[i + 4] : numbers[i + 4];
          const y = isRelative ? currentY + numbers[i + 5] : numbers[i + 5];
          segments.push({
            type: "C",
            points: [
              { x: x1, y: y1 },
              { x: x2, y: y2 },
              { x, y },
            ],
          });
          lastControlX = x2;
          lastControlY = y2;
          currentX = x;
          currentY = y;
        }
        break;
      }

      case "S": {
        // Smooth cubic Bezier - requires 4 numbers per curve
        for (let i = 0; i + 3 < numbers.length; i += 4) {
          // Reflect last control point
          const x1 = 2 * currentX - lastControlX;
          const y1 = 2 * currentY - lastControlY;
          const x2 = isRelative ? currentX + numbers[i] : numbers[i];
          const y2 = isRelative ? currentY + numbers[i + 1] : numbers[i + 1];
          const x = isRelative ? currentX + numbers[i + 2] : numbers[i + 2];
          const y = isRelative ? currentY + numbers[i + 3] : numbers[i + 3];
          segments.push({
            type: "C",
            points: [
              { x: x1, y: y1 },
              { x: x2, y: y2 },
              { x, y },
            ],
          });
          lastControlX = x2;
          lastControlY = y2;
          currentX = x;
          currentY = y;
        }
        break;
      }

      case "Q": {
        // Quadratic Bezier - requires 4 numbers per curve
        for (let i = 0; i + 3 < numbers.length; i += 4) {
          const x1 = isRelative ? currentX + numbers[i] : numbers[i];
          const y1 = isRelative ? currentY + numbers[i + 1] : numbers[i + 1];
          const x = isRelative ? currentX + numbers[i + 2] : numbers[i + 2];
          const y = isRelative ? currentY + numbers[i + 3] : numbers[i + 3];
          segments.push({
            type: "Q",
            points: [
              { x: x1, y: y1 },
              { x, y },
            ],
          });
          lastControlX = x1;
          lastControlY = y1;
          currentX = x;
          currentY = y;
        }
        break;
      }

      case "T": {
        // Smooth quadratic Bezier - requires 2 numbers per curve
        for (let i = 0; i + 1 < numbers.length; i += 2) {
          const x1 = 2 * currentX - lastControlX;
          const y1 = 2 * currentY - lastControlY;
          const x = isRelative ? currentX + numbers[i] : numbers[i];
          const y = isRelative ? currentY + numbers[i + 1] : numbers[i + 1];
          segments.push({
            type: "Q",
            points: [
              { x: x1, y: y1 },
              { x, y },
            ],
          });
          lastControlX = x1;
          lastControlY = y1;
          currentX = x;
          currentY = y;
        }
        break;
      }

      case "Z": {
        segments.push({ type: "Z", points: [] });
        break;
      }
    }
  }

  return segments;
}

/**
 * Interpolate points along a path
 */
export function interpolatePath(
  segments: PathSegment[],
  numPoints: number,
): Point[] {
  if (segments.length === 0) return [];

  let currentX = 0;
  let currentY = 0;

  // Get total path length for uniform distribution
  const allPoints: Point[] = [];

  for (const segment of segments) {
    switch (segment.type) {
      case "M":
        currentX = segment.points[0].x;
        currentY = segment.points[0].y;
        allPoints.push({ x: currentX, y: currentY });
        break;

      case "L":
        allPoints.push(
          ...interpolateLine(
            { x: currentX, y: currentY },
            segment.points[0],
            10,
          ),
        );
        currentX = segment.points[0].x;
        currentY = segment.points[0].y;
        break;

      case "C":
        allPoints.push(
          ...interpolateCubicBezier(
            { x: currentX, y: currentY },
            segment.points[0],
            segment.points[1],
            segment.points[2],
            20,
          ),
        );
        currentX = segment.points[2].x;
        currentY = segment.points[2].y;
        break;

      case "Q":
        allPoints.push(
          ...interpolateQuadraticBezier(
            { x: currentX, y: currentY },
            segment.points[0],
            segment.points[1],
            15,
          ),
        );
        currentX = segment.points[1].x;
        currentY = segment.points[1].y;
        break;
    }
  }

  return resamplePoints(allPoints, numPoints);
}

function interpolateLine(p0: Point, p1: Point, steps: number): Point[] {
  const points: Point[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    points.push({
      x: p0.x + (p1.x - p0.x) * t,
      y: p0.y + (p1.y - p0.y) * t,
    });
  }
  return points;
}

function interpolateCubicBezier(
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point,
  steps: number,
): Point[] {
  const points: Point[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const t2 = t * t;
    const t3 = t2 * t;
    const mt = 1 - t;
    const mt2 = mt * mt;
    const mt3 = mt2 * mt;

    points.push({
      x: mt3 * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t3 * p3.x,
      y: mt3 * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t3 * p3.y,
    });
  }
  return points;
}

function interpolateQuadraticBezier(
  p0: Point,
  p1: Point,
  p2: Point,
  steps: number,
): Point[] {
  const points: Point[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;

    points.push({
      x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
      y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
    });
  }
  return points;
}

/**
 * Calculate path length
 */
export function pathLength(points: Point[]): number {
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dy = points[i].y - points[i - 1].y;
    length += Math.sqrt(dx * dx + dy * dy);
  }
  return length;
}

/**
 * Calculate bounding box of points
 */
export function boundingBox(points: Point[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
} {
  if (points.length === 0) {
    return {
      minX: 0,
      minY: 0,
      maxX: 0,
      maxY: 0,
      width: 0,
      height: 0,
      centerX: 0,
      centerY: 0,
    };
  }

  let minX = points[0].x;
  let minY = points[0].y;
  let maxX = points[0].x;
  let maxY = points[0].y;

  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
  };
}

/**
 * Resample a list of points to a target count using equal arc-length spacing.
 */
export function resamplePoints(points: Point[], targetCount: number): Point[] {
  if (points.length === 0) return [];
  if (targetCount <= 1) return [points[0]];

  if (points.length === 1) {
    return Array.from({ length: targetCount }, () => ({ ...points[0] }));
  }

  const cumulative: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dy = points[i].y - points[i - 1].y;
    cumulative.push(cumulative[i - 1] + Math.sqrt(dx * dx + dy * dy));
  }

  const totalLength = cumulative[cumulative.length - 1];
  if (totalLength === 0) {
    return Array.from({ length: targetCount }, () => ({ ...points[0] }));
  }

  const result: Point[] = [];
  const segmentLength = totalLength / (targetCount - 1);

  let segmentIndex = 0;
  for (let i = 0; i < targetCount; i++) {
    const targetDistance = Math.min(segmentLength * i, totalLength);

    while (
      segmentIndex < cumulative.length - 2 &&
      cumulative[segmentIndex + 1] < targetDistance
    ) {
      segmentIndex++;
    }

    const start = points[segmentIndex];
    const end = points[segmentIndex + 1];
    const startDistance = cumulative[segmentIndex];
    const distanceBetween = cumulative[segmentIndex + 1] - startDistance;
    const t =
      distanceBetween === 0
        ? 0
        : (targetDistance - startDistance) / distanceBetween;

    result.push({
      x: start.x + (end.x - start.x) * t,
      y: start.y + (end.y - start.y) * t,
    });
  }

  return result;
}
