import React, {
  useState,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from "react";
import { View, StyleSheet, type PointerEvent } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Path, G, Circle } from "react-native-svg";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import type { SharedValue } from "react-native-reanimated";
import { KanjiGrid } from "./kanji-grid";
import { flattenPoints, morphPath } from "./worklet-path";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { useThemeColor } from "@/hooks/use-theme-color";
import { useAppStore } from "@/store";
import type { Point } from "@/lib/svgPath";
import { parseSvgPath, interpolatePath, resamplePoints } from "@/lib/svgPath";

// Kanji viewbox size - standard is 109
const KANJI_SIZE = 109;
const MORPH_DURATION = 250; // ms, user stroke -> reference stroke
const AUTO_CORRECT_DURATION = 900; // ms

const AnimatedPath = Animated.createAnimatedComponent(Path);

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
  simulateStroke: (
    referenceStroke: string,
    durationMs: number,
  ) => Promise<void>;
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

/** Path string for a point, in kanji viewbox units (same format on both threads). */
function toKanjiCoord(v: number, size: number): string {
  "worklet";
  return ((v / size) * KANJI_SIZE).toFixed(2);
}

/** Clear the live stroke only if it is still the stroke the JS side knows about
 * (a new stroke may already have started on the UI thread). */
function clearLivePathIfMatches(
  livePath: SharedValue<string>,
  expected: string,
) {
  "worklet";
  if (livePath.get() === expected) livePath.set("");
}

const easeOutCubic = (t: number) => {
  "worklet";
  return 1 - Math.pow(1 - t, 3);
};

const easeInOutCubic = (t: number) => {
  "worklet";
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};

// Separate hook so StrokeCanvas itself stays compilable by the React Compiler
// (it rejects ref-reading handlers handed straight to the gesture builder);
// without that every finger move re-rendered the whole canvas and rebuilt the gesture.
// The live stroke is drawn on the UI thread (`livePath`); points still go to
// JS in order so evaluation sees exactly the same data as before.
function useDrawGesture(
  disabled: boolean,
  size: number,
  livePath: SharedValue<string>,
  onStart: (x: number, y: number) => void,
  onUpdate: (x: number, y: number) => void,
  onEnd: () => void,
) {
  return Gesture.Pan()
    .enabled(!disabled)
    .minDistance(0)
    .onStart((event) => {
      "worklet";
      livePath.set(
        `M ${toKanjiCoord(event.x, size)} ${toKanjiCoord(event.y, size)}`,
      );
      scheduleOnRN(onStart, event.x, event.y);
    })
    .onUpdate((event) => {
      "worklet";
      livePath.set(
        `${livePath.get()} L ${toKanjiCoord(event.x, size)} ${toKanjiCoord(event.y, size)}`,
      );
      scheduleOnRN(onUpdate, event.x, event.y);
    })
    .onEnd(() => {
      "worklet";
      scheduleOnRN(onEnd);
    });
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

  const [completedStrokes, setCompletedStrokes] = useState<
    { path: string; color: string; id: number }[]
  >([]);
  // Morphs only re-render on start/end; the per-frame path lives in shared values.
  const [animatingStroke, setAnimatingStroke] = useState<{
    color: string;
    id: number;
  } | null>(null);
  const [autoCorrectStroke, setAutoCorrectStroke] = useState<{
    color: string;
    id: number;
  } | null>(null);
  const [errorHint, setErrorHint] = useState<{
    type: "direction" | "position" | "shape";
    stroke: string;
    startPoint?: Point;
  } | null>(null);

  // Live (in-progress) stroke, drawn on the UI thread.
  const livePath = useSharedValue("");
  // Post-stroke morph (user stroke -> reference), 0..1 linear progress.
  const morphFrom = useSharedValue<number[]>([]);
  const morphTo = useSharedValue<number[]>([]);
  const morphProgress = useSharedValue(0);
  // Auto-correct morph.
  const fixFrom = useSharedValue<number[]>([]);
  const fixTo = useSharedValue<number[]>([]);
  const fixProgress = useSharedValue(0);

  // Use refs to store current stroke data (accessible from JS callbacks)
  const currentPointsRef = useRef<Point[]>([]);
  const currentPathRef = useRef<string>("");
  const nextIdRef = useRef(1);
  // Track pending animation target so we can complete it immediately if interrupted
  const pendingAnimationRef = useRef<{
    path: string;
    color: string;
    id: number;
  } | null>(null);
  const autoCorrectRef = useRef<{
    path: string;
    color: string;
    id: number;
  } | null>(null);
  // Live stroke to remove once the stroke that replaces it has been committed
  // (so there's no blank frame between the live stroke and the morph).
  const liveClearRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (liveClearRef.current !== null) {
      scheduleOnUI(clearLivePathIfMatches, livePath, liveClearRef.current);
      liveClearRef.current = null;
    }
  });

  const newStrokeId = () => {
    const id = nextIdRef.current;
    nextIdRef.current += 1;
    return id;
  };

  const appendCompleted = (path: string, color: string) => {
    const id = newStrokeId();
    setCompletedStrokes((prev) => [...prev, { path, color, id }]);
  };

  const clearCanvas = () => {
    scheduleOnUI(clearLivePathIfMatches, livePath, currentPathRef.current);
    liveClearRef.current = null;
    setCompletedStrokes([]);
    setErrorHint(null);
    setAutoCorrectStroke(null);
    setAnimatingStroke(null);
    cancelAnimation(fixProgress);
    cancelAnimation(morphProgress);
    autoCorrectRef.current = null;
    pendingAnimationRef.current = null;
    currentPointsRef.current = [];
    currentPathRef.current = "";
    onStrokeClear?.();
  };

  // Helper to immediately complete any pending animation
  const finishPendingAnimation = () => {
    const pending = pendingAnimationRef.current;
    if (pending) {
      cancelAnimation(morphProgress);
      pendingAnimationRef.current = null;
      setAnimatingStroke(null);
      appendCompleted(pending.path, pending.color);
    }
  };

  // Morph finished on the UI thread - add the reference path as completed.
  const onMorphDone = (id: number) => {
    const pending = pendingAnimationRef.current;
    if (!pending || pending.id !== id) return;
    pendingAnimationRef.current = null;
    setAnimatingStroke(null);
    appendCompleted(pending.path, pending.color);
  };

  const addCompletedStroke = (strokePath: string, color: string) => {
    // If there's a pending animation, complete it immediately
    finishPendingAnimation();

    // Get user's drawn points before clearing
    const userPoints = [...currentPointsRef.current];

    // Clear current drawing state (the live path goes once this commits)
    liveClearRef.current = currentPathRef.current;
    setErrorHint(null);
    currentPointsRef.current = [];
    currentPathRef.current = "";

    // If no user points (e.g., "Show Answer" button), just add the stroke directly
    if (userPoints.length < 2) {
      appendCompleted(strokePath, color);
      return;
    }

    // Morph user's stroke into the reference stroke
    const targetSegments = parseSvgPath(strokePath);
    const targetPoints = interpolatePath(targetSegments, 40);
    const sourcePoints = resamplePoints(userPoints, targetPoints.length);

    if (targetPoints.length === 0 || sourcePoints.length === 0) {
      appendCompleted(strokePath, color);
      return;
    }

    // Track this animation so it can be completed if interrupted
    const strokeId = newStrokeId();
    pendingAnimationRef.current = { path: strokePath, color, id: strokeId };

    morphFrom.set(flattenPoints(sourcePoints));
    morphTo.set(flattenPoints(targetPoints));
    morphProgress.set(0);
    morphProgress.set(
      withTiming(
        1,
        { duration: MORPH_DURATION, easing: Easing.linear },
        (finished) => {
          if (finished) scheduleOnRN(onMorphDone, strokeId);
        },
      ),
    );
    setAnimatingStroke({ color, id: strokeId });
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
    scheduleOnUI(clearLivePathIfMatches, livePath, currentPathRef.current);
    currentPointsRef.current = [];
    currentPathRef.current = "";
  };

  // Auto-correct morph finished on the UI thread.
  const onAutoCorrectDone = (id: number) => {
    const current = autoCorrectRef.current;
    if (!current || current.id !== id) return;
    autoCorrectRef.current = null;
    setAutoCorrectStroke(null);
    addCompletedStroke(current.path, current.color);
  };

  const animateAutoCorrect = (
    userPoints: Point[],
    referenceStroke: string,
    color: string,
  ) => {
    if (autoCorrectRef.current) {
      cancelAnimation(fixProgress);
      autoCorrectRef.current = null;
    }

    const targetSegments = parseSvgPath(referenceStroke);
    const targetPoints = interpolatePath(targetSegments, 40);
    const sourcePoints = resamplePoints(userPoints, targetPoints.length);

    if (targetPoints.length === 0 || sourcePoints.length === 0) {
      addCompletedStroke(referenceStroke, color);
      return;
    }

    const strokeId = newStrokeId();
    autoCorrectRef.current = { path: referenceStroke, color, id: strokeId };

    fixFrom.set(flattenPoints(sourcePoints));
    fixTo.set(flattenPoints(targetPoints));
    fixProgress.set(0);
    fixProgress.set(
      withTiming(
        1,
        { duration: AUTO_CORRECT_DURATION, easing: Easing.linear },
        (finished) => {
          if (finished) scheduleOnRN(onAutoCorrectDone, strokeId);
        },
      ),
    );
    setAutoCorrectStroke({ color, id: strokeId });
  };

  // Morph paths, computed per frame on the UI thread.
  const morphD = useDerivedValue(() =>
    morphPath(
      morphFrom.get(),
      morphTo.get(),
      easeOutCubic(morphProgress.get()),
    ),
  );
  // Soft glow, fading out so the last frame matches the completed stroke
  const morphGlowProps = useAnimatedProps(() => ({
    d: morphD.get(),
    opacity: 0.25 * (1 - morphProgress.get()),
  }));
  const morphMainProps = useAnimatedProps(() => ({ d: morphD.get() }));

  const fixD = useDerivedValue(() =>
    morphPath(fixFrom.get(), fixTo.get(), easeInOutCubic(fixProgress.get())),
  );
  const fixGlowProps = useAnimatedProps(() => ({
    d: fixD.get(),
    opacity: 0.4 * (1 - fixProgress.get()),
  }));
  // Ends at the completed stroke's width/opacity (3, 1)
  const fixMainProps = useAnimatedProps(() => ({
    d: fixD.get(),
    strokeWidth: 4 - fixProgress.get(),
    opacity: 0.85 + 0.15 * fixProgress.get(),
  }));

  const livePathProps = useAnimatedProps(() => ({ d: livePath.get() }));

  // JS thread callbacks - these update refs (the live path is drawn on the UI thread)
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
  };

  const handleUpdate = (x: number, y: number) => {
    const scaledX = (x / size) * KANJI_SIZE;
    const scaledY = (y / size) * KANJI_SIZE;
    currentPathRef.current += ` L ${scaledX.toFixed(2)} ${scaledY.toFixed(2)}`;
    currentPointsRef.current.push({ x: scaledX, y: scaledY });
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
      livePath.set(currentPathRef.current);
      let i = 1;
      const timer = setInterval(() => {
        if (i < points.length) {
          handleUpdate(points[i].x, points[i].y);
          livePath.set(currentPathRef.current);
          i += 1;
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

  // Pencil only (iPad): RN pointer events tell each pointer's type apart,
  // unlike the gesture handler, so a resting palm can't start or bend a stroke.
  const pencilOnly = useAppStore((state) => state.pencilOnly);
  const penIdRef = useRef<number | null>(null);
  const onPenDown = (event: PointerEvent) => {
    const e = event.nativeEvent;
    // One Pencil: a new pen-down replaces a stroke whose pen-up got lost
    if (disabled || e.pointerType !== "pen") return;
    penIdRef.current = e.pointerId;
    handleStart(e.offsetX, e.offsetY);
    livePath.set(currentPathRef.current);
  };
  const onPenMove = (event: PointerEvent) => {
    const e = event.nativeEvent;
    if (e.pointerId !== penIdRef.current) return;
    handleUpdate(e.offsetX, e.offsetY);
    livePath.set(currentPathRef.current);
  };
  const onPenUp = (event: PointerEvent) => {
    if (event.nativeEvent.pointerId !== penIdRef.current) return;
    penIdRef.current = null;
    handleEnd();
  };
  const penHandlers = pencilOnly
    ? {
        onPointerDown: onPenDown,
        onPointerMove: onPenMove,
        onPointerUp: onPenUp,
        onPointerCancel: onPenUp,
        // Leaving the canvas ends the stroke (the pen-up may land elsewhere)
        onPointerLeave: onPenUp,
      }
    : {};

  const panGesture = useDrawGesture(
    disabled || pencilOnly,
    size,
    livePath,
    handleStart,
    handleUpdate,
    handleEnd,
  );

  return (
    <GestureDetector gesture={panGesture}>
      <View
        style={[
          styles.container,
          { width: size, height: size, backgroundColor },
        ]}
        {...penHandlers}
      >
        <Svg
          width={size}
          height={size}
          viewBox={`0 0 ${KANJI_SIZE} ${KANJI_SIZE}`}
          style={styles.svg}
          // Pen events must target the container so offsetX/Y are canvas coordinates
          pointerEvents={pencilOnly ? "none" : undefined}
        >
          {/* Grid lines */}
          {showGrid && <KanjiGrid color={gridColor} />}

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
              <AnimatedPath
                key={`animating-glow-${animatingStroke.id}`}
                animatedProps={morphGlowProps}
                stroke={animatingStroke.color}
                strokeWidth={6}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Main stroke */}
              <AnimatedPath
                key={`animating-${animatingStroke.id}`}
                animatedProps={morphMainProps}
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
              <AnimatedPath
                key={`auto-correct-glow-${autoCorrectStroke.id}`}
                animatedProps={fixGlowProps}
                stroke={autoCorrectStroke.color}
                strokeWidth={6}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <AnimatedPath
                key={`auto-correct-${autoCorrectStroke.id}`}
                animatedProps={fixMainProps}
                stroke={autoCorrectStroke.color}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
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
          <AnimatedPath
            animatedProps={livePathProps}
            stroke={actualStrokeColor}
            strokeWidth={3}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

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
