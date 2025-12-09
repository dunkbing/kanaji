import React, { useState, useCallback, useImperativeHandle, forwardRef, useRef } from 'react';
import { View, StyleSheet } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Path, G, Line, Circle } from 'react-native-svg';
import { runOnJS } from 'react-native-reanimated';
import { useThemeColor } from '@/hooks/use-theme-color';
import type { Point } from '@/lib/svgPath';

// Kanji viewbox size - standard is 109
const KANJI_SIZE = 109;

// Export methods for parent components to control
export interface StrokeCanvasRef {
  clear: () => void;
  addCompletedStroke: (strokePath: string, color: string) => void;
  showErrorHint: (hintType: 'direction' | 'position' | 'shape', referenceStroke: string) => void;
  clearCurrentStroke: () => void;
}

interface StrokeCanvasProps {
  size?: number;
  referenceStrokes?: string[];
  currentStrokeIndex?: number;
  showGuide?: boolean;
  showGrid?: boolean;
  onStrokeComplete?: (points: Point[], pathString: string) => void;
  onStrokeClear?: () => void;
  strokeColor?: string;
  guideColor?: string;
  disabled?: boolean;
}

export const StrokeCanvas = forwardRef<StrokeCanvasRef, StrokeCanvasProps>(({
  size = 300,
  referenceStrokes = [],
  currentStrokeIndex = 0,
  showGuide = false,
  showGrid = true,
  onStrokeComplete,
  onStrokeClear,
  strokeColor,
  guideColor,
  disabled = false,
}, ref) => {
  const backgroundColor = useThemeColor({}, 'background');
  const defaultStrokeColor = useThemeColor({}, 'text');
  const gridColor = useThemeColor({ light: '#E0E0E0', dark: '#333333' }, 'icon');
  const errorColor = '#F44336';
  const hintColor = '#FF9800';

  const actualStrokeColor = strokeColor || defaultStrokeColor;
  const actualGuideColor = guideColor || gridColor;

  const [currentPath, setCurrentPath] = useState<string>('');
  const [completedStrokes, setCompletedStrokes] = useState<
    { path: string; color: string; id: number }[]
  >([]);
  const [errorHint, setErrorHint] = useState<{
    type: 'direction' | 'position' | 'shape';
    stroke: string;
    startPoint?: Point;
  } | null>(null);

  // Use refs to store current stroke data (accessible from JS callbacks)
  const currentPointsRef = useRef<Point[]>([]);
  const currentPathRef = useRef<string>('');

  const clearCanvas = useCallback(() => {
    setCurrentPath('');
    setCompletedStrokes([]);
    setErrorHint(null);
    currentPointsRef.current = [];
    currentPathRef.current = '';
    onStrokeClear?.();
  }, [onStrokeClear]);

  const addCompletedStroke = useCallback((strokePath: string, color: string) => {
    const strokeId = Date.now();
    setCompletedStrokes((prev) => [...prev, { path: strokePath, color, id: strokeId }]);
    setCurrentPath('');
    setErrorHint(null);
    currentPointsRef.current = [];
    currentPathRef.current = '';
  }, []);

  const showErrorHint = useCallback((hintType: 'direction' | 'position' | 'shape', referenceStroke: string) => {
    // Parse the reference stroke to get start point
    const match = referenceStroke.match(/M\s*([\d.]+)\s*,?\s*([\d.]+)/i);
    const startPoint = match ? { x: parseFloat(match[1]), y: parseFloat(match[2]) } : undefined;

    setErrorHint({
      type: hintType,
      stroke: referenceStroke,
      startPoint,
    });

    // Clear error hint after 2 seconds
    setTimeout(() => {
      setErrorHint(null);
    }, 2000);
  }, []);

  const clearCurrentStroke = useCallback(() => {
    setCurrentPath('');
    currentPointsRef.current = [];
    currentPathRef.current = '';
  }, []);

  // Expose methods to parent via ref
  useImperativeHandle(ref, () => ({
    clear: clearCanvas,
    addCompletedStroke,
    showErrorHint,
    clearCurrentStroke,
  }), [clearCanvas, addCompletedStroke, showErrorHint, clearCurrentStroke]);

  // JS thread callbacks - these update refs and state
  const handleStart = useCallback((x: number, y: number) => {
    setErrorHint(null); // Clear any existing hint
    const scaledX = (x / size) * KANJI_SIZE;
    const scaledY = (y / size) * KANJI_SIZE;
    const path = `M ${scaledX.toFixed(2)} ${scaledY.toFixed(2)}`;
    currentPathRef.current = path;
    currentPointsRef.current = [{ x: scaledX, y: scaledY }];
    setCurrentPath(path);
  }, [size]);

  const handleUpdate = useCallback((x: number, y: number) => {
    const scaledX = (x / size) * KANJI_SIZE;
    const scaledY = (y / size) * KANJI_SIZE;
    currentPathRef.current += ` L ${scaledX.toFixed(2)} ${scaledY.toFixed(2)}`;
    currentPointsRef.current.push({ x: scaledX, y: scaledY });
    setCurrentPath(currentPathRef.current);
  }, [size]);

  const handleEnd = useCallback(() => {
    const points = currentPointsRef.current;
    const pathString = currentPathRef.current;
    if (points.length > 1 && onStrokeComplete) {
      onStrokeComplete([...points], pathString);
    }
  }, [onStrokeComplete]);

  const panGesture = Gesture.Pan()
    .enabled(!disabled)
    .minDistance(0)
    .onStart((event) => {
      runOnJS(handleStart)(event.x, event.y);
    })
    .onUpdate((event) => {
      runOnJS(handleUpdate)(event.x, event.y);
    })
    .onEnd(() => {
      runOnJS(handleEnd)();
    });

  return (
    <GestureDetector gesture={panGesture}>
      <View style={[styles.container, { width: size, height: size, backgroundColor }]}>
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
              <Line x1={KANJI_SIZE / 2} y1={0} x2={KANJI_SIZE / 2} y2={KANJI_SIZE} />
              {/* Horizontal center line */}
              <Line x1={0} y1={KANJI_SIZE / 2} x2={KANJI_SIZE} y2={KANJI_SIZE} />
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
              {errorHint.type === 'direction' && errorHint.startPoint && (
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

          {/* Guide stroke (hint mode or always showing current target) */}
          {showGuide && referenceStrokes[currentStrokeIndex] && (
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
        </Svg>

        {/* Border */}
        <View style={[styles.border, { borderColor: gridColor }]} pointerEvents="none" />
      </View>
    </GestureDetector>
  );
});

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    borderRadius: 8,
    overflow: 'hidden',
  },
  svg: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  border: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 2,
    borderRadius: 8,
  },
});
