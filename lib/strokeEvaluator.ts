/**
 * Stroke Evaluator for Kanji Writing Practice
 * Ported from kanaji-kt DefaultKanjiStrokeEvaluator.kt
 *
 * Compares user-drawn strokes with reference strokes
 */

import {
  Point,
  parseSvgPath,
  interpolatePath,
  pathLength,
  boundingBox,
  resamplePoints,
} from "./svgPath";

const INTERPOLATION_POINTS = 22;
const ERROR_THRESHOLD = 100.0;
const MIN_SCALE_DIMENSION = 1;
const MAX_SCALE_RATIO = 10;

// Practice grading thresholds on `error`, at Normal strictness
const CORRECT_THRESHOLD = 80;
const ALMOST_CORRECT_THRESHOLD = 120;

export type StrokeStrictness = "lenient" | "normal" | "strict";

// Multiplier applied to the grading thresholds (Normal = unchanged)
const STRICTNESS_SCALE: Record<StrokeStrictness, number> = {
  lenient: 1.25,
  normal: 1,
  strict: 0.75,
};

export type StrokeGrade = "correct" | "almostCorrect" | "incorrect";

/**
 * Grade a stroke's evaluation error for practice at the given strictness
 */
export function gradeStroke(
  error: number,
  strictness: StrokeStrictness = "normal",
): StrokeGrade {
  const scale = STRICTNESS_SCALE[strictness];
  if (error < CORRECT_THRESHOLD * scale) return "correct";
  if (error < ALMOST_CORRECT_THRESHOLD * scale) return "almostCorrect";
  return "incorrect";
}

export interface StrokeEvaluationResult {
  isCorrect: boolean;
  error: number;
  lengthError: number;
  positionError: number;
  scaleError: number;
  pointError: number;
}

/**
 * Evaluate a user-drawn stroke against a reference stroke
 */
export function evaluateStroke(
  userPoints: Point[],
  referencePathString: string,
  canvasSize: number = 109, // Default kanji canvas size
): StrokeEvaluationResult {
  const refSegments = parseSvgPath(referencePathString);
  const refPoints = interpolatePath(refSegments, INTERPOLATION_POINTS);

  if (refPoints.length === 0) {
    console.warn(
      "[strokeEvaluator] Failed to parse reference stroke:",
      referencePathString?.substring(0, 100),
    );
    console.warn("[strokeEvaluator] Parsed segments:", refSegments.length);
  }

  const userInterpolated = interpolateUserPoints(
    userPoints,
    INTERPOLATION_POINTS,
  );

  if (refPoints.length < 2 || userInterpolated.length < 2) {
    return {
      isCorrect: false,
      error: ERROR_THRESHOLD + 1,
      lengthError: 0,
      positionError: 0,
      scaleError: 0,
      pointError: 0,
    };
  }

  const lengthError = getLengthError(userInterpolated, refPoints, canvasSize);
  const positionError = getCenterError(userInterpolated, refPoints);
  const { scaleError, pointError } = getShapeErrors(
    userInterpolated,
    refPoints,
  );

  const totalError = lengthError + positionError + scaleError + pointError;
  const safeTotalError = isFinite(totalError)
    ? totalError
    : ERROR_THRESHOLD + 1;

  return {
    isCorrect: safeTotalError < ERROR_THRESHOLD,
    error: safeTotalError,
    lengthError,
    positionError,
    scaleError,
    pointError,
  };
}

/**
 * Interpolate user points to match target count
 */
function interpolateUserPoints(points: Point[], targetCount: number): Point[] {
  return resamplePoints(points, targetCount);
}

/**
 * Check if stroke direction is correct (start and end points)
 * Default tolerance is ~27% of the canvas (30 out of 109) which is generous
 */
export function checkStrokeDirection(
  userPoints: Point[],
  referencePathString: string,
  tolerance: number = 30,
  canvasSize: number = 109,
): boolean {
  if (userPoints.length < 2) return false;

  const refSegments = parseSvgPath(referencePathString);
  const refPoints = interpolatePath(refSegments, INTERPOLATION_POINTS);

  if (refPoints.length < 2) {
    // If we can't parse the reference, assume direction is correct to avoid false negatives
    console.warn(
      "[strokeEvaluator] Could not parse reference for direction check",
    );
    return true;
  }

  const userInterpolated = interpolateUserPoints(
    userPoints,
    INTERPOLATION_POINTS,
  );
  if (userInterpolated.length < 2) return false;

  const { scaledUser, centeredRef, safeRefScale } = normalizeStrokes(
    userInterpolated,
    refPoints,
  );

  const startDist = distance(scaledUser[0], centeredRef[0]);
  const endDist = distance(
    scaledUser[scaledUser.length - 1],
    centeredRef[centeredRef.length - 1],
  );

  const normalizedTolerance =
    (tolerance / canvasSize) *
    Math.max(safeRefScale.width, safeRefScale.height);

  return startDist < normalizedTolerance && endDist < normalizedTolerance;
}

/**
 * Find the best matching stroke from a list of candidates
 */
export function findBestMatchingStroke(
  userPoints: Point[],
  candidateStrokes: string[],
  canvasSize: number = 109,
): { index: number; result: StrokeEvaluationResult } | null {
  let bestIndex = -1;
  let bestResult: StrokeEvaluationResult | null = null;

  for (let i = 0; i < candidateStrokes.length; i++) {
    const result = evaluateStroke(userPoints, candidateStrokes[i], canvasSize);
    if (bestResult === null || result.error < bestResult.error) {
      bestIndex = i;
      bestResult = result;
    }
  }

  if (bestIndex >= 0 && bestResult) {
    return { index: bestIndex, result: bestResult };
  }

  return null;
}

function getLengthError(
  userPoints: Point[],
  refPoints: Point[],
  canvasSize: number,
): number {
  const userLength = pathLength(userPoints);
  const refLength = pathLength(refPoints);
  const lengthDiff = Math.abs(userLength - refLength);
  return (20 * lengthDiff) / canvasSize;
}

function getCenterError(userPoints: Point[], refPoints: Point[]): number {
  const userCenter = centerPoint(userPoints);
  const refCenter = centerPoint(refPoints);
  return 2 * distance(userCenter, refCenter);
}

function getShapeErrors(
  userPoints: Point[],
  refPoints: Point[],
): {
  scaleError: number;
  pointError: number;
} {
  const { scaledUser, centeredRef, safeUserScale, safeRefScale } =
    normalizeStrokes(userPoints, refPoints);

  const widthScaleDiff = ratio(safeUserScale.width, safeRefScale.width);
  const heightScaleDiff = ratio(safeUserScale.height, safeRefScale.height);
  const scaleError = 5 * (widthScaleDiff + heightScaleDiff);

  const pointsDistanceSum = pairwiseDistanceSum(scaledUser, centeredRef);
  const pointError = 0.2 * pointsDistanceSum;

  return { scaleError, pointError };
}

function normalizeStrokes(userPoints: Point[], refPoints: Point[]) {
  const userCenter = centerPoint(userPoints);
  const refCenter = centerPoint(refPoints);

  const centeredUser = translatePoints(userPoints, userCenter);
  const centeredRef = translatePoints(refPoints, refCenter);

  const userBounds = boundingBox(centeredUser);
  const refBounds = boundingBox(centeredRef);

  const safeUserScale = clampScale(userBounds);
  const safeRefScale = clampScale(refBounds);

  const scaleX = safeRefScale.width / safeUserScale.width;
  const scaleY = safeRefScale.height / safeUserScale.height;

  const scaledUser = centeredUser.map((p) => ({
    x: p.x * scaleX,
    y: p.y * scaleY,
  }));

  return { scaledUser, centeredRef, safeUserScale, safeRefScale };
}

function translatePoints(points: Point[], center: Point): Point[] {
  return points.map((p) => ({
    x: p.x - center.x,
    y: p.y - center.y,
  }));
}

function centerPoint(points: Point[]): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  const total = points.reduce(
    (acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }),
    { x: 0, y: 0 },
  );
  return {
    x: total.x / points.length,
    y: total.y / points.length,
  };
}

function clampScale(box: { width: number; height: number }) {
  return {
    width: Math.max(box.width, MIN_SCALE_DIMENSION),
    height: Math.max(box.height, MIN_SCALE_DIMENSION),
  };
}

function ratio(a: number, b: number): number {
  const maxSide = Math.max(a, b);
  const minSide = Math.max(Math.min(a, b), MIN_SCALE_DIMENSION);
  return Math.min(maxSide / minSide, MAX_SCALE_RATIO);
}

function pairwiseDistanceSum(a: Point[], b: Point[]): number {
  const count = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < count; i++) {
    sum += distance(a[i], b[i]);
  }
  return sum;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
