/**
 * Stroke Evaluator for Kanji Writing Practice
 * Ported from kanaji-kt DefaultKanjiStrokeEvaluator.kt
 *
 * Compares user-drawn strokes with reference strokes
 */

import { Point, parseSvgPath, interpolatePath, pathLength, boundingBox } from './svgPath';

const INTERPOLATION_POINTS = 22;
const ERROR_THRESHOLD = 100.0;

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
  canvasSize: number = 109 // Default kanji canvas size
): StrokeEvaluationResult {
  // Parse and interpolate reference path
  const refSegments = parseSvgPath(referencePathString);
  const refPoints = interpolatePath(refSegments, INTERPOLATION_POINTS);

  // Debug logging for stroke parsing issues
  if (refPoints.length === 0) {
    console.warn('[strokeEvaluator] Failed to parse reference stroke:', referencePathString?.substring(0, 100));
    console.warn('[strokeEvaluator] Parsed segments:', refSegments.length);
  }

  // Interpolate user points
  const userInterpolated = interpolateUserPoints(userPoints, INTERPOLATION_POINTS);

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

  // Calculate errors
  const lengthError = calculateLengthError(userInterpolated, refPoints);
  const positionError = calculatePositionError(userInterpolated, refPoints, canvasSize);
  const scaleError = calculateScaleError(userInterpolated, refPoints);
  const pointError = calculatePointError(userInterpolated, refPoints, canvasSize);

  // Guard against NaN values
  const safeError = (val: number) => (isNaN(val) ? ERROR_THRESHOLD + 1 : val);

  const safeLengthError = safeError(lengthError);
  const safePositionError = safeError(positionError);
  const safeScaleError = safeError(scaleError);
  const safePointError = safeError(pointError);

  // Combined error with weights
  const totalError = safeLengthError * 0.2 + safePositionError * 0.3 + safeScaleError * 0.1 + safePointError * 0.4;

  return {
    isCorrect: totalError < ERROR_THRESHOLD,
    error: totalError,
    lengthError: safeLengthError,
    positionError: safePositionError,
    scaleError: safeScaleError,
    pointError: safePointError,
  };
}

/**
 * Interpolate user points to match target count
 */
function interpolateUserPoints(points: Point[], targetCount: number): Point[] {
  if (points.length === 0) return [];
  if (points.length === 1) return [points[0]];
  if (points.length >= targetCount) {
    // Downsample
    const result: Point[] = [];
    const step = (points.length - 1) / (targetCount - 1);
    for (let i = 0; i < targetCount; i++) {
      const index = Math.min(Math.round(i * step), points.length - 1);
      result.push(points[index]);
    }
    return result;
  }

  // Upsample using linear interpolation
  const result: Point[] = [];
  const totalLength = pathLength(points);
  const segmentLength = totalLength / (targetCount - 1);

  result.push(points[0]);
  let currentLength = 0;
  let pointIndex = 0;
  let nextTargetLength = segmentLength;

  while (result.length < targetCount && pointIndex < points.length - 1) {
    const dx = points[pointIndex + 1].x - points[pointIndex].x;
    const dy = points[pointIndex + 1].y - points[pointIndex].y;
    const segLen = Math.sqrt(dx * dx + dy * dy);

    while (currentLength + segLen >= nextTargetLength && result.length < targetCount) {
      const t = (nextTargetLength - currentLength) / segLen;
      result.push({
        x: points[pointIndex].x + dx * t,
        y: points[pointIndex].y + dy * t,
      });
      nextTargetLength += segmentLength;
    }

    currentLength += segLen;
    pointIndex++;
  }

  // Ensure we have exactly targetCount points
  while (result.length < targetCount) {
    result.push(points[points.length - 1]);
  }

  return result.slice(0, targetCount);
}

/**
 * Calculate length difference error
 */
function calculateLengthError(userPoints: Point[], refPoints: Point[]): number {
  const userLength = pathLength(userPoints);
  const refLength = pathLength(refPoints);

  if (refLength === 0) return 0;

  const ratio = userLength / refLength;
  // Error increases as ratio deviates from 1.0
  return Math.abs(1 - ratio) * 100;
}

/**
 * Calculate center position error
 */
function calculatePositionError(
  userPoints: Point[],
  refPoints: Point[],
  canvasSize: number
): number {
  const userBounds = boundingBox(userPoints);
  const refBounds = boundingBox(refPoints);

  const centerDx = userBounds.centerX - refBounds.centerX;
  const centerDy = userBounds.centerY - refBounds.centerY;
  const centerDistance = Math.sqrt(centerDx * centerDx + centerDy * centerDy);

  // Normalize by canvas size
  return (centerDistance / canvasSize) * 200;
}

/**
 * Calculate scale/size error
 */
function calculateScaleError(userPoints: Point[], refPoints: Point[]): number {
  const userBounds = boundingBox(userPoints);
  const refBounds = boundingBox(refPoints);

  const userSize = Math.max(userBounds.width, userBounds.height);
  const refSize = Math.max(refBounds.width, refBounds.height);

  if (refSize === 0) return 0;

  const ratio = userSize / refSize;
  return Math.abs(1 - ratio) * 50;
}

/**
 * Calculate point-by-point distance error
 */
function calculatePointError(
  userPoints: Point[],
  refPoints: Point[],
  canvasSize: number
): number {
  const count = Math.min(userPoints.length, refPoints.length);
  if (count === 0) return 100;

  let totalError = 0;
  for (let i = 0; i < count; i++) {
    const dx = userPoints[i].x - refPoints[i].x;
    const dy = userPoints[i].y - refPoints[i].y;
    totalError += Math.sqrt(dx * dx + dy * dy);
  }

  const avgError = totalError / count;
  // Normalize by canvas size
  return (avgError / canvasSize) * 300;
}

/**
 * Check if stroke direction is correct (start and end points)
 * Default tolerance is ~27% of the canvas (30 out of 109) which is generous
 */
export function checkStrokeDirection(
  userPoints: Point[],
  referencePathString: string,
  tolerance: number = 30
): boolean {
  if (userPoints.length < 2) return false;

  const refSegments = parseSvgPath(referencePathString);
  const refPoints = interpolatePath(refSegments, INTERPOLATION_POINTS);

  if (refPoints.length < 2) {
    // If we can't parse the reference, assume direction is correct to avoid false negatives
    console.warn('[strokeEvaluator] Could not parse reference for direction check');
    return true;
  }

  // Check if user start point is near reference start point
  const userStart = userPoints[0];
  const refStart = refPoints[0];

  // Guard against NaN in point coordinates
  if (isNaN(userStart.x) || isNaN(userStart.y) || isNaN(refStart.x) || isNaN(refStart.y)) {
    console.warn('[strokeEvaluator] NaN detected in start points');
    return true; // Assume correct if we can't determine
  }

  const startDist = Math.sqrt(
    Math.pow(userStart.x - refStart.x, 2) + Math.pow(userStart.y - refStart.y, 2)
  );

  // Check if user end point is near reference end point
  const userEnd = userPoints[userPoints.length - 1];
  const refEnd = refPoints[refPoints.length - 1];

  // Guard against NaN in point coordinates
  if (isNaN(userEnd.x) || isNaN(userEnd.y) || isNaN(refEnd.x) || isNaN(refEnd.y)) {
    console.warn('[strokeEvaluator] NaN detected in end points');
    return true; // Assume correct if we can't determine
  }

  const endDist = Math.sqrt(
    Math.pow(userEnd.x - refEnd.x, 2) + Math.pow(userEnd.y - refEnd.y, 2)
  );

  // Both start and end should be within tolerance
  return startDist < tolerance && endDist < tolerance;
}

/**
 * Find the best matching stroke from a list of candidates
 */
export function findBestMatchingStroke(
  userPoints: Point[],
  candidateStrokes: string[],
  canvasSize: number = 109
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
