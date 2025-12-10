import React, { useState, useEffect, useRef, useMemo } from "react";
import { View, StyleSheet, TouchableOpacity, Modal } from "react-native";
import Svg, { Path, G, Line, Circle } from "react-native-svg";
import { useThemeColor } from "@/hooks/use-theme-color";
import { ThemedText } from "@/components/themed-text";
import { Button } from "@/components/ui";

const KANJI_SIZE = 109;

interface AnimatedStrokeDisplayProps {
  character: string;
  strokes: string[];
  size?: number;
  visible: boolean;
  onClose: () => void;
}

interface Point {
  x: number;
  y: number;
}

// Cubic bezier interpolation
function cubicBezierPoint(
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point,
  t: number,
): Point {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const mt3 = mt2 * mt;
  const t2 = t * t;
  const t3 = t2 * t;

  return {
    x: mt3 * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t3 * p3.x,
    y: mt3 * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t3 * p3.y,
  };
}

// Quadratic bezier interpolation
function quadraticBezierPoint(
  p0: Point,
  p1: Point,
  p2: Point,
  t: number,
): Point {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;

  return {
    x: mt2 * p0.x + 2 * mt * t * p1.x + t2 * p2.x,
    y: mt2 * p0.y + 2 * mt * t * p1.y + t2 * p2.y,
  };
}

// Parse SVG path and sample many points for smooth animation
function samplePathPoints(pathD: string, samplesPerSegment = 20): Point[] {
  const points: Point[] = [];
  const commands =
    pathD.match(/[MLHVCSQTAZmlhvcsqtaz][^MLHVCSQTAZmlhvcsqtaz]*/g) || [];

  let currentX = 0;
  let currentY = 0;
  let startX = 0;
  let startY = 0;

  for (const cmd of commands) {
    const type = cmd[0];
    const isRelative = type === type.toLowerCase();
    const absType = type.toUpperCase();
    const args = cmd
      .slice(1)
      .trim()
      .split(/[\s,]+/)
      .map(Number)
      .filter((n) => !isNaN(n));

    switch (absType) {
      case "M": {
        for (let i = 0; i < args.length; i += 2) {
          if (isRelative) {
            currentX += args[i];
            currentY += args[i + 1];
          } else {
            currentX = args[i];
            currentY = args[i + 1];
          }
          if (i === 0) {
            startX = currentX;
            startY = currentY;
          }
          points.push({ x: currentX, y: currentY });
        }
        break;
      }
      case "L": {
        for (let i = 0; i < args.length; i += 2) {
          const targetX = isRelative ? currentX + args[i] : args[i];
          const targetY = isRelative ? currentY + args[i + 1] : args[i + 1];

          // Sample points along the line
          for (let t = 1; t <= samplesPerSegment; t++) {
            const ratio = t / samplesPerSegment;
            points.push({
              x: currentX + (targetX - currentX) * ratio,
              y: currentY + (targetY - currentY) * ratio,
            });
          }
          currentX = targetX;
          currentY = targetY;
        }
        break;
      }
      case "H": {
        for (const arg of args) {
          const targetX = isRelative ? currentX + arg : arg;
          for (let t = 1; t <= samplesPerSegment; t++) {
            const ratio = t / samplesPerSegment;
            points.push({
              x: currentX + (targetX - currentX) * ratio,
              y: currentY,
            });
          }
          currentX = targetX;
        }
        break;
      }
      case "V": {
        for (const arg of args) {
          const targetY = isRelative ? currentY + arg : arg;
          for (let t = 1; t <= samplesPerSegment; t++) {
            const ratio = t / samplesPerSegment;
            points.push({
              x: currentX,
              y: currentY + (targetY - currentY) * ratio,
            });
          }
          currentY = targetY;
        }
        break;
      }
      case "C": {
        // Cubic bezier
        for (let i = 0; i < args.length; i += 6) {
          const p0 = { x: currentX, y: currentY };
          const p1 = {
            x: isRelative ? currentX + args[i] : args[i],
            y: isRelative ? currentY + args[i + 1] : args[i + 1],
          };
          const p2 = {
            x: isRelative ? currentX + args[i + 2] : args[i + 2],
            y: isRelative ? currentY + args[i + 3] : args[i + 3],
          };
          const p3 = {
            x: isRelative ? currentX + args[i + 4] : args[i + 4],
            y: isRelative ? currentY + args[i + 5] : args[i + 5],
          };

          // Sample many points along the curve
          for (let t = 1; t <= samplesPerSegment; t++) {
            const ratio = t / samplesPerSegment;
            points.push(cubicBezierPoint(p0, p1, p2, p3, ratio));
          }

          currentX = p3.x;
          currentY = p3.y;
        }
        break;
      }
      case "S": {
        // Smooth cubic bezier (assumes previous control point reflection)
        for (let i = 0; i < args.length; i += 4) {
          const p0 = { x: currentX, y: currentY };
          // Reflect previous control point (simplified - just use current point)
          const p1 = { x: currentX, y: currentY };
          const p2 = {
            x: isRelative ? currentX + args[i] : args[i],
            y: isRelative ? currentY + args[i + 1] : args[i + 1],
          };
          const p3 = {
            x: isRelative ? currentX + args[i + 2] : args[i + 2],
            y: isRelative ? currentY + args[i + 3] : args[i + 3],
          };

          for (let t = 1; t <= samplesPerSegment; t++) {
            const ratio = t / samplesPerSegment;
            points.push(cubicBezierPoint(p0, p1, p2, p3, ratio));
          }

          currentX = p3.x;
          currentY = p3.y;
        }
        break;
      }
      case "Q": {
        // Quadratic bezier
        for (let i = 0; i < args.length; i += 4) {
          const p0 = { x: currentX, y: currentY };
          const p1 = {
            x: isRelative ? currentX + args[i] : args[i],
            y: isRelative ? currentY + args[i + 1] : args[i + 1],
          };
          const p2 = {
            x: isRelative ? currentX + args[i + 2] : args[i + 2],
            y: isRelative ? currentY + args[i + 3] : args[i + 3],
          };

          for (let t = 1; t <= samplesPerSegment; t++) {
            const ratio = t / samplesPerSegment;
            points.push(quadraticBezierPoint(p0, p1, p2, ratio));
          }

          currentX = p2.x;
          currentY = p2.y;
        }
        break;
      }
      case "T": {
        // Smooth quadratic bezier
        for (let i = 0; i < args.length; i += 2) {
          const p0 = { x: currentX, y: currentY };
          const p1 = { x: currentX, y: currentY }; // Simplified
          const p2 = {
            x: isRelative ? currentX + args[i] : args[i],
            y: isRelative ? currentY + args[i + 1] : args[i + 1],
          };

          for (let t = 1; t <= samplesPerSegment; t++) {
            const ratio = t / samplesPerSegment;
            points.push(quadraticBezierPoint(p0, p1, p2, ratio));
          }

          currentX = p2.x;
          currentY = p2.y;
        }
        break;
      }
      case "Z": {
        // Close path - line back to start
        if (currentX !== startX || currentY !== startY) {
          for (let t = 1; t <= samplesPerSegment; t++) {
            const ratio = t / samplesPerSegment;
            points.push({
              x: currentX + (startX - currentX) * ratio,
              y: currentY + (startY - currentY) * ratio,
            });
          }
        }
        currentX = startX;
        currentY = startY;
        break;
      }
    }
  }

  return points;
}

// Build SVG path from points up to a certain index
function buildPathFromPoints(points: Point[], numPoints: number): string {
  if (numPoints <= 0 || points.length === 0) return "";

  const visiblePoints = points.slice(0, Math.min(numPoints, points.length));
  if (visiblePoints.length === 0) return "";

  let path = `M ${visiblePoints[0].x.toFixed(2)} ${visiblePoints[0].y.toFixed(2)}`;
  for (let i = 1; i < visiblePoints.length; i++) {
    path += ` L ${visiblePoints[i].x.toFixed(2)} ${visiblePoints[i].y.toFixed(2)}`;
  }

  return path;
}

export function AnimatedStrokeDisplay({
  character,
  strokes,
  size = 250,
  visible,
  onClose,
}: AnimatedStrokeDisplayProps) {
  const tintColor = useThemeColor({}, "tint");
  const gridColor = useThemeColor(
    { light: "#E0E0E0", dark: "#333333" },
    "icon",
  );
  const cardBg = useThemeColor(
    { light: "#FFFFFF", dark: "#1E1E1E" },
    "background",
  );
  const textColor = useThemeColor({}, "text");

  const [currentStrokeIndex, setCurrentStrokeIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [pointIndex, setPointIndex] = useState(0);

  const animationRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);

  // Pre-compute sampled points for all strokes
  const strokePoints = useMemo(() => {
    return strokes.map((stroke) => samplePathPoints(stroke, 15));
  }, [strokes]);

  const currentPoints = strokePoints[currentStrokeIndex] || [];
  const totalPointsInStroke = currentPoints.length;

  // Reset when modal opens
  useEffect(() => {
    if (visible) {
      setCurrentStrokeIndex(0);
      setPointIndex(0);
      setIsPlaying(true);
    } else {
      setIsPlaying(false);
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }
    }
  }, [visible]);

  // Animation loop
  useEffect(() => {
    if (!isPlaying || !visible || strokes.length === 0) {
      return;
    }

    const pointsPerFrame = 1; // How many points to reveal per frame (adjust for speed)
    const pauseAfterStroke = 500; // ms

    let isPaused = false;
    let pauseStartTime = 0;

    const animate = (timestamp: number) => {
      if (!lastTimeRef.current) {
        lastTimeRef.current = timestamp;
      }

      const deltaTime = timestamp - lastTimeRef.current;

      if (isPaused) {
        if (timestamp - pauseStartTime >= pauseAfterStroke) {
          isPaused = false;
          // Move to next stroke
          if (currentStrokeIndex < strokes.length - 1) {
            setCurrentStrokeIndex((prev) => prev + 1);
            setPointIndex(0);
          } else {
            // Loop back to start after a longer pause
            setTimeout(() => {
              if (visible && isPlaying) {
                setCurrentStrokeIndex(0);
                setPointIndex(0);
              }
            }, 800);
            return;
          }
        }
        animationRef.current = requestAnimationFrame(animate);
        return;
      }

      // Advance points (roughly 60fps target)
      if (deltaTime >= 16) {
        lastTimeRef.current = timestamp;

        setPointIndex((prev) => {
          const next = prev + pointsPerFrame;
          if (next >= totalPointsInStroke) {
            // Stroke complete, start pause
            isPaused = true;
            pauseStartTime = timestamp;
            return totalPointsInStroke;
          }
          return next;
        });
      }

      animationRef.current = requestAnimationFrame(animate);
    };

    lastTimeRef.current = 0;
    animationRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }
    };
  }, [
    isPlaying,
    visible,
    currentStrokeIndex,
    strokes.length,
    totalPointsInStroke,
  ]);

  const handlePlayPause = () => {
    if (isPlaying) {
      setIsPlaying(false);
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }
    } else {
      setIsPlaying(true);
    }
  };

  const handleRestart = () => {
    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    }
    setCurrentStrokeIndex(0);
    setPointIndex(0);
    lastTimeRef.current = 0;
    setIsPlaying(true);
  };

  // Get current brush tip position
  const tipPosition =
    currentPoints[Math.min(pointIndex, currentPoints.length - 1)];

  // Build the animated path for current stroke
  const animatedPath = buildPathFromPoints(currentPoints, pointIndex);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={[styles.container, { backgroundColor: cardBg }]}>
          <View style={styles.header}>
            <ThemedText type="subtitle">Stroke Order: {character}</ThemedText>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <ThemedText style={{ fontSize: 24 }}>×</ThemedText>
            </TouchableOpacity>
          </View>

          <View style={[styles.canvasContainer, { backgroundColor: cardBg }]}>
            <Svg
              width={size}
              height={size}
              viewBox={`0 0 ${KANJI_SIZE} ${KANJI_SIZE}`}
            >
              {/* Grid lines */}
              <G stroke={gridColor} strokeWidth={0.5} strokeDasharray="2,2">
                <Line
                  x1={KANJI_SIZE / 2}
                  y1={0}
                  x2={KANJI_SIZE / 2}
                  y2={KANJI_SIZE}
                />
                <Line
                  x1={0}
                  y1={KANJI_SIZE / 2}
                  x2={KANJI_SIZE}
                  y2={KANJI_SIZE}
                />
              </G>

              {/* Ghost outline of all strokes */}
              {strokes.map((stroke, index) => (
                <Path
                  key={`ghost-${index}`}
                  d={stroke}
                  stroke={gridColor}
                  strokeWidth={2}
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={0.15}
                />
              ))}

              {/* Completed strokes (solid) */}
              {strokes.slice(0, currentStrokeIndex).map((stroke, index) => (
                <Path
                  key={`completed-${index}`}
                  d={stroke}
                  stroke={textColor}
                  strokeWidth={3}
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}

              {/* Current animated stroke */}
              {animatedPath && (
                <Path
                  d={animatedPath}
                  stroke={tintColor}
                  strokeWidth={4}
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Brush tip indicator */}
              {tipPosition &&
                pointIndex > 0 &&
                pointIndex < totalPointsInStroke && (
                  <Circle
                    cx={tipPosition.x}
                    cy={tipPosition.y}
                    r={5}
                    fill={tintColor}
                  />
                )}
            </Svg>

            {/* Border */}
            <View
              style={[styles.border, { borderColor: gridColor }]}
              pointerEvents="none"
            />
          </View>

          {/* Progress indicator */}
          <ThemedText style={styles.progressText}>
            Stroke {currentStrokeIndex + 1} / {strokes.length}
          </ThemedText>

          {/* Controls */}
          <View style={styles.controls}>
            <Button
              title={isPlaying ? "Pause" : "Play"}
              onPress={handlePlayPause}
              variant="outline"
              size="small"
              style={styles.controlButton}
            />
            <Button
              title="Restart"
              onPress={handleRestart}
              variant="outline"
              size="small"
              style={styles.controlButton}
            />
          </View>

          <Button
            title="Close"
            onPress={onClose}
            variant="primary"
            size="medium"
            style={styles.closeButtonBottom}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    alignItems: "center",
  },
  container: {
    borderRadius: 16,
    padding: 20,
    alignItems: "center",
    maxWidth: "90%",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    width: "100%",
    marginBottom: 16,
  },
  closeButton: {
    padding: 4,
  },
  canvasContainer: {
    position: "relative",
    borderRadius: 8,
    overflow: "hidden",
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
  progressText: {
    marginTop: 12,
    opacity: 0.7,
  },
  controls: {
    flexDirection: "row",
    gap: 12,
    marginTop: 16,
  },
  controlButton: {
    minWidth: 100,
  },
  closeButtonBottom: {
    marginTop: 16,
    minWidth: 120,
  },
});
