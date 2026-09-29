import React, { useState, useImperativeHandle, useRef } from "react";
import { View, StyleSheet } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Path, G, Line, Circle } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";
import { useThemeColor } from "@/hooks/use-theme-color";
import type { Point } from "@/lib/svgPath";
import { parseSvgPath, interpolatePath, resamplePoints } from "@/lib/svgPath";

// Kanji viewbox size - standard is 109
const KANJI_SIZE = 109;

// Export methods for parent components to control
export interface StrokeCanvasRef {
  clear: () => void;
  addCompletedStroke: (strokePath: string, color: string) => void;
  showErrorHint: (
    hintType: "direction" | "position" | "shape",
    referenceStroke: string,
  ) => void;
  clearCurrentStroke: () => void;
  animateAutoCorrect: (
    userPoints: Point[],
    referenceStroke: string,
    color: string,
  ) => void;
  /** Demo mode: draw a stroke as if by finger, through the normal gesture handlers. */
  simulateStroke: (referenceStroke: string, durationMs: number) => Promise<void>;
}

interface StrokeCanvasProps {
  size?: number;
  referenceStrokes?: string[];
  currentStrokeIndex?: number;
  showGuide?: boolean;
  showAllGuides?: boolean; // Show all remaining strokes as hints
  showGrid?: boolean;
  onStrokeStart?: () => void;
  onStrokeComplete?: (points: Point[], pathString: string) => void;
  onStrokeClear?: () => void;
  strokeColor?: string;
  guideColor?: string;
  disabled?: boolean;
  showComplete?: boolean;
  ref?: React.Ref<StrokeCanvasRef>;
}

export function StrokeCanvas({
  size = 300,
  referenceStrokes = [],
  currentStrokeIndex = 0,
  showGuide = false,
  showAllGuides = false,
  showGrid = true,
  onStrokeStart,
  onStrokeComplete,
  onStrokeClear,
  strokeColor,
  guideColor,
  disabled = false,
  showComplete = false,
  ref,
}: StrokeCanvasProps) {
  const backgroundColor = useThemeColor({}, "background");
  const defaultStrokeColor = useThemeColor({}, "text");
  const gridColor = useThemeColor({}, "grid");
  const hintColor = "#FF9800";

  const actualStrokeColor = strokeColor || defaultStrokeColor;
  const actualGuideColor = guideColor || gridColor;

  const [currentPath, setCurrentPath] = useState<string>("");
  const [completedStrokes, setCompletedStrokes] = useState<
    { path: string; color: string; id: number }[]
  >([]);
  const [animatingStroke, setAnimatingStroke] = useState<{
    path: string;
    color: string;
    id: number;
    progress: number;
  } | null>(null);
  const [autoCorrectStroke, setAutoCorrectStroke] = useState<{
    path: string;
    color: string;
    id: number;
    progress: number;
  } | null>(null);
  const [errorHint, setErrorHint] = useState<{
    type: "direction" | "position" | "shape";
    stroke: string;
    startPoint?: Point;
  } | null>(null);

  // Use refs to store current stroke data (accessible from JS callbacks)
  const currentPointsRef = useRef<Point[]>([]);
  const currentPathRef = useRef<string>("");
  const animationFrameRef = useRef<number | null>(null);
  const drawAnimationFrameRef = useRef<number | null>(null);
  // Track pending animation target so we can complete it immediately if interrupted
  const pendingAnimationRef = useRef<{ path: string; color: string } | null>(
    null,
  );

  const clearCanvas = () => {
    setCurrentPath("");
    setCompletedStrokes([]);
    setErrorHint(null);
    setAutoCorrectStroke(null);
    setAnimatingStroke(null);
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (drawAnimationFrameRef.current) {
      cancelAnimationFrame(drawAnimationFrameRef.current);
      drawAnimationFrameRef.current = null;
    }
    currentPointsRef.current = [];
    currentPathRef.current = "";
    onStrokeClear?.();
  };

  // Helper to immediately complete any pending animation
  const finishPendingAnimation = () => {
    if (drawAnimationFrameRef.current && pendingAnimationRef.current) {
      cancelAnimationFrame(drawAnimationFrameRef.current);
      drawAnimationFrameRef.current = null;
      const { path, color } = pendingAnimationRef.current;
      pendingAnimationRef.current = null;
      setAnimatingStroke(null);
      setCompletedStrokes((prev) => [...prev, { path, color, id: Date.now() }]);
    }
  };

  const addCompletedStroke = (strokePath: string, color: string) => {
      // If there's a pending animation, complete it immediately
      finishPendingAnimation();

      // Get user's drawn points before clearing
      const userPoints = [...currentPointsRef.current];

      // Clear current drawing state
      setCurrentPath("");
      setErrorHint(null);
      currentPointsRef.current = [];
      currentPathRef.current = "";

      // If no user points (e.g., "Show Answer" button), just add the stroke directly
      if (userPoints.length < 2) {
        const strokeId = Date.now();
        setCompletedStrokes((prev) => [
          ...prev,
          { path: strokePath, color, id: strokeId },
        ]);
        return;
      }

      // Morph user's stroke into the reference stroke
      const targetSegments = parseSvgPath(strokePath);
      const targetPoints = interpolatePath(targetSegments, 40);
      const sourcePoints = resamplePoints(userPoints, targetPoints.length);

      if (targetPoints.length === 0 || sourcePoints.length === 0) {
        const strokeId = Date.now();
        setCompletedStrokes((prev) => [
          ...prev,
          { path: strokePath, color, id: strokeId },
        ]);
        return;
      }

      // Track this animation so it can be completed if interrupted
      pendingAnimationRef.current = { path: strokePath, color };

      const startTime = Date.now();
      const duration = 250; // Animation duration in ms
      const strokeId = Date.now();

      const toPath = (pts: Point[]) => {
        if (pts.length === 0) return "";
        const [first, ...rest] = pts;
        return (
          `M ${first.x.toFixed(2)} ${first.y.toFixed(2)}` +
          rest.map((p) => ` L ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join("")
        );
      };

      // Ease out cubic for smooth deceleration
      const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

      const animate = () => {
        const elapsed = Date.now() - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const eased = easeOutCubic(progress);

        // Interpolate each point from source to target
        const currentPoints = sourcePoints.map((p, idx) => ({
          x: p.x + (targetPoints[idx].x - p.x) * eased,
          y: p.y + (targetPoints[idx].y - p.y) * eased,
        }));

        setAnimatingStroke({
          path: toPath(currentPoints),
          color,
          id: strokeId,
          progress,
        });

        if (progress < 1) {
          drawAnimationFrameRef.current = requestAnimationFrame(animate);
        } else {
          // Animation complete - add to completed strokes with the reference path
          drawAnimationFrameRef.current = null;
          pendingAnimationRef.current = null;
          setAnimatingStroke(null);
          setCompletedStrokes((prev) => [
            ...prev,
            { path: strokePath, color, id: strokeId },
          ]);
        }
      };

      // Start morphing animation
      animate();
  };

  const showErrorHint = (
    hintType: "direction" | "position" | "shape",
    referenceStroke: string,
  ) => {
      // Parse the reference stroke to get start point
      const match = referenceStroke.match(/M\s*([\d.]+)\s*,?\s*([\d.]+)/i);
      const startPoint = match
        ? { x: parseFloat(match[1]), y: parseFloat(match[2]) }
        : undefined;

      setErrorHint({
        type: hintType,
        stroke: referenceStroke,
        startPoint,
      });

      // Clear error hint after 2 seconds
      setTimeout(() => {
        setErrorHint(null);
      }, 2000);
  };

  const clearCurrentStroke = () => {
    setCurrentPath("");
    currentPointsRef.current = [];
    currentPathRef.current = "";
  };

  const animateAutoCorrect = (
    userPoints: Point[],
    referenceStroke: string,
    color: string,
  ) => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }

      const targetSegments = parseSvgPath(referenceStroke);
      const targetPoints = interpolatePath(targetSegments, 40);
      const sourcePoints = resamplePoints(userPoints, targetPoints.length);

      if (targetPoints.length === 0 || sourcePoints.length === 0) {
        addCompletedStroke(referenceStroke, color);
        return;
      }

      const startTime = Date.now();
      const duration = 900;
      const strokeId = Date.now();

      const toPath = (pts: Point[]) => {
        if (pts.length === 0) return "";
        const [first, ...rest] = pts;
        return (
          `M ${first.x.toFixed(2)} ${first.y.toFixed(2)}` +
          rest.map((p) => ` L ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join("")
        );
      };

      const easeInOutCubic = (t: number) =>
        t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

      const step = () => {
        const progress = Math.min((Date.now() - startTime) / duration, 1);
        const eased = easeInOutCubic(progress);

        const current = sourcePoints.map((p, idx) => ({
          x: p.x + (targetPoints[idx].x - p.x) * eased,
          y: p.y + (targetPoints[idx].y - p.y) * eased,
        }));

        setAutoCorrectStroke({
          path: toPath(current),
          color,
          id: strokeId,
          progress,
        });

        if (progress < 1) {
          animationFrameRef.current = requestAnimationFrame(step);
        } else {
          animationFrameRef.current = null;
          setAutoCorrectStroke(null);
          addCompletedStroke(referenceStroke, color);
        }
      };

      step();
  };

  // Expose methods to parent via ref

  // JS thread callbacks - these update refs and state
  const handleStart = (x: number, y: number) => {
      // If there's an animation in progress, complete it immediately
      finishPendingAnimation();

      setErrorHint(null); // Clear any existing hint
      onStrokeStart?.();
      const scaledX = (x / size) * KANJI_SIZE;
      const scaledY = (y / size) * KANJI_SIZE;
      const path = `M ${scaledX.toFixed(2)} ${scaledY.toFixed(2)}`;
      currentPathRef.current = path;
      currentPointsRef.current = [{ x: scaledX, y: scaledY }];
      setCurrentPath(path);
  };

  const handleUpdate = (x: number, y: number) => {
    const scaledX = (x / size) * KANJI_SIZE;
    const scaledY = (y / size) * KANJI_SIZE;
    currentPathRef.current += ` L ${scaledX.toFixed(2)} ${scaledY.toFixed(2)}`;
    currentPointsRef.current.push({ x: scaledX, y: scaledY });
    setCurrentPath(currentPathRef.current);
  };

  const handleEnd = () => {
    const points = currentPointsRef.current;
    const pathString = currentPathRef.current;
    if (points.length > 1 && onStrokeComplete) {
      onStrokeComplete([...points], pathString);
    }
  };

  const simulateStroke = (referenceStroke: string, durationMs: number) =>
    new Promise<void>((resolve) => {
      // A smooth, slight sway so it reads as handwriting without per-point
      // jitter (which zigzags the line); well inside evaluation tolerance.
      const phase = Math.random() * Math.PI * 2;
      const points = interpolatePath(parseSvgPath(referenceStroke), 40).map(
        (p, i) => ({
          x: ((p.x + Math.sin(i / 7 + phase) * 0.6) / KANJI_SIZE) * size,
          y: ((p.y + Math.cos(i / 9 + phase) * 0.6) / KANJI_SIZE) * size,
        }),
      );
      if (points.length < 2) return resolve();
      const stepMs = durationMs / points.length;
      handleStart(points[0].x, points[0].y);
      let i = 1;
      const timer = setInterval(() => {
        if (i < points.length) {
          handleUpdate(points[i].x, points[i].y);
          i++;
          return;
        }
        clearInterval(timer);
        handleEnd();
        resolve();
      }, stepMs);
    });

  useImperativeHandle(ref, () => ({
    clear: clearCanvas,
    addCompletedStroke,
    showErrorHint,
    clearCurrentStroke,
    animateAutoCorrect,
    simulateStroke,
  }));

  // The gesture's JS-thread callbacks (handleStart/handleUpdate/handleEnd) read
  // mutable refs to accumulate the in-progress stroke. They run on gesture
  // events via scheduleOnRN, never during render, but react-hooks/refs can't
  // see past the worklet boundary and reports a false positive on the gesture
  // builder. Refs are the correct tool here (cross-callback mutable state that
  // must not trigger re-renders), so the rule is scoped off for this block.
  /* eslint-disable react-hooks/refs */
  const panGesture = Gesture.Pan()
    .enabled(!disabled)
    .minDistance(0)
    .onStart((event) => {
      "worklet";
      scheduleOnRN(handleStart, event.x, event.y);
    })
    .onUpdate((event) => {
      "worklet";
      scheduleOnRN(handleUpdate, event.x, event.y);
    })
    .onEnd(() => {
      "worklet";
      scheduleOnRN(handleEnd);
    });
  /* eslint-enable react-hooks/refs */

  return (
    <GestureDetector gesture={panGesture}>
      <View
        style={[
          styles.container,
          { width: size, height: size, backgroundColor },
        ]}
      >
        <Svg
          width={size}
          height={size}
          viewBox={`0 0 ${KANJI_SIZE} ${KANJI_SIZE}`}
          style={styles.svg}
        >
          {/* Grid lines */}
          {showGrid && (
            <G stroke={gridColor} strokeWidth={0.5} strokeDasharray="2,2">
              {/* Vertical center line */}
              <Line
                x1={KANJI_SIZE / 2}
                y1={0}
                x2={KANJI_SIZE / 2}
                y2={KANJI_SIZE}
              />
              {/* Horizontal center line */}
              <Line
                x1={0}
                y1={KANJI_SIZE / 2}
                x2={KANJI_SIZE}
                y2={KANJI_SIZE / 2}
              />
              {/* Diagonal lines */}
              <Line x1={0} y1={0} x2={KANJI_SIZE} y2={KANJI_SIZE} />
              <Line x1={KANJI_SIZE} y1={0} x2={0} y2={KANJI_SIZE} />
            </G>
          )}

          {/* Completed strokes (using reference paths for clean look) */}
          {completedStrokes.map((stroke) => (
            <Path
              key={`completed-${stroke.id}`}
              d={stroke.path}
              stroke={stroke.color}
              strokeWidth={3}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}

          {/* Animating stroke with morph effect */}
          {animatingStroke && (
            <>
              {/* Soft glow, fading out so the last frame matches the
                  completed stroke (no pop when the animation ends) */}
              <Path
                key={`animating-glow-${animatingStroke.id}`}
                d={animatingStroke.path}
                stroke={animatingStroke.color}
                strokeWidth={6}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={0.25 * (1 - animatingStroke.progress)}
              />
              {/* Main stroke */}
              <Path
                key={`animating-${animatingStroke.id}`}
                d={animatingStroke.path}
                stroke={animatingStroke.color}
                strokeWidth={3}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}

          {/* Auto-correct morph animation */}
          {autoCorrectStroke && (
            <>
              {/* Soft glow for clarity */}
              <Path
                key={`auto-correct-glow-${autoCorrectStroke.id}`}
                d={autoCorrectStroke.path}
                stroke={autoCorrectStroke.color}
                strokeWidth={6}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={0.4 * (1 - autoCorrectStroke.progress)}
              />
              <Path
                key={`auto-correct-${autoCorrectStroke.id}`}
                d={autoCorrectStroke.path}
                stroke={autoCorrectStroke.color}
                // Ends at the completed stroke's width/opacity (3, 1)
                strokeWidth={4 - autoCorrectStroke.progress}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={0.85 + 0.15 * autoCorrectStroke.progress}
              />
            </>
          )}

          {/* Error hint - show the reference stroke with highlighting */}
          {errorHint && (
            <>
              {/* Reference stroke outline */}
              <Path
                d={errorHint.stroke}
                stroke={hintColor}
                strokeWidth={5}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={0.5}
              />
              {/* Start point indicator for direction hint */}
              {errorHint.type === "direction" && errorHint.startPoint && (
                <Circle
                  cx={errorHint.startPoint.x}
                  cy={errorHint.startPoint.y}
                  r={6}
                  fill={hintColor}
                  stroke="#FFF"
                  strokeWidth={2}
                />
              )}
            </>
          )}

          {/* Guide stroke (hint mode - shows current target) */}
          {showGuide &&
            !showAllGuides &&
            referenceStrokes[currentStrokeIndex] && (
              <Path
                d={referenceStrokes[currentStrokeIndex]}
                stroke={actualGuideColor}
                strokeWidth={3}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={0.4}
                strokeDasharray="4,4"
              />
            )}

          {/* Show all remaining strokes as guides (I don't know mode) */}
          {showAllGuides &&
            referenceStrokes
              .slice(currentStrokeIndex)
              .map((stroke, idx) => (
                <Path
                  key={`guide-all-${currentStrokeIndex + idx}`}
                  d={stroke}
                  stroke={actualGuideColor}
                  strokeWidth={3}
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={idx === 0 ? 0.5 : 0.3}
                  strokeDasharray="4,4"
                />
              ))}

          {/* Current drawing stroke */}
          {currentPath && (
            <Path
              d={currentPath}
              stroke={actualStrokeColor}
              strokeWidth={3}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Completion indicator - hand-drawn flower */}
          {showComplete && (
            <G transform="translate(85, 5) scale(0.2)">
              {/* Flower petals */}
              <Path
                d="M50 30 Q60 10 50 0 Q40 10 50 30"
                fill="#FF6B9D"
                stroke="#E85A8C"
                strokeWidth={2}
              />
              <Path
                d="M50 30 Q70 25 80 35 Q65 45 50 30"
                fill="#FF8FAB"
                stroke="#E85A8C"
                strokeWidth={2}
              />
              <Path
                d="M50 30 Q65 50 55 65 Q45 50 50 30"
                fill="#FF6B9D"
                stroke="#E85A8C"
                strokeWidth={2}
              />
              <Path
                d="M50 30 Q30 45 20 35 Q35 25 50 30"
                fill="#FF8FAB"
                stroke="#E85A8C"
                strokeWidth={2}
              />
              <Path
                d="M50 30 Q35 10 45 0 Q55 15 50 30"
                fill="#FFB6C8"
                stroke="#E85A8C"
                strokeWidth={2}
              />
              {/* Flower center */}
              <Circle
                cx={50}
                cy={30}
                r={10}
                fill="#FFD700"
                stroke="#FFA500"
                strokeWidth={2}
              />
              {/* Small dots in center */}
              <Circle cx={47} cy={28} r={2} fill="#FF8C00" />
              <Circle cx={53} cy={28} r={2} fill="#FF8C00" />
              <Circle cx={50} cy={33} r={2} fill="#FF8C00" />
            </G>
          )}
        </Svg>

        {/* Border */}
        <View
          style={[styles.border, { borderColor: gridColor }]}
          pointerEvents="none"
        />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "relative",
    borderRadius: 8,
    overflow: "hidden",
  },
  svg: {
    position: "absolute",
    top: 0,
    left: 0,
  },
  border: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 2,
    borderRadius: 8,
  },
});
