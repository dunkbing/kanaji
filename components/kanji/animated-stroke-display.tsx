import React, { useState, useEffect, useRef, useMemo } from "react";
import { View, StyleSheet, Pressable, Modal } from "react-native";
import Svg, { Path, G, Line, Circle } from "react-native-svg";
import { useTranslation } from "react-i18next";
import { useThemeColor } from "@/hooks/use-theme-color";
import { ThemedText } from "@/components/themed-text";
import { Button } from "@/components/ui";
import { parseSvgPath, interpolatePath } from "@/lib/svgPath";
import type { Point } from "@/lib/svgPath";

const KANJI_SIZE = 109;

interface AnimatedStrokeDisplayProps {
  character: string;
  strokes: string[];
  size?: number;
  visible: boolean;
  onClose: () => void;
}

// Build SVG path from points
function buildPathFromPoints(points: Point[]): string {
  if (points.length === 0) return "";
  const [first, ...rest] = points;
  return (
    `M ${first.x.toFixed(2)} ${first.y.toFixed(2)}` +
    rest.map((p) => ` L ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join("")
  );
}

export function AnimatedStrokeDisplay({
  character,
  strokes,
  size = 250,
  visible,
  onClose,
}: AnimatedStrokeDisplayProps) {
  const { t } = useTranslation();
  const tintColor = useThemeColor({}, "tint");
  const gridColor = useThemeColor({}, "grid");
  const cardBg = useThemeColor({}, "card");
  const textColor = useThemeColor({}, "text");

  const [completedStrokes, setCompletedStrokes] = useState<string[]>([]);
  const [currentStrokeIndex, setCurrentStrokeIndex] = useState(0);
  const [currentProgress, setCurrentProgress] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [tipPosition, setTipPosition] = useState<Point | null>(null);

  const animationRef = useRef<number | null>(null);
  const pauseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restartTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Pre-parse all strokes into points (derived from props, no effect needed)
  const strokePointsList = useMemo(
    () =>
      strokes.map((stroke) => interpolatePath(parseSvgPath(stroke), 60)), // More points for smoother animation
    [strokes],
  );

  // Reset playback state during render when the modal opens/closes (the
  // "adjust state when input changes" pattern, so there's no extra commit).
  // Visuals are only cleared on open to avoid flashing during the close fade.
  // Starts false so a modal mounted already visible also auto-plays.
  const [prevVisible, setPrevVisible] = useState(false);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setCompletedStrokes([]);
      setCurrentStrokeIndex(0);
      setCurrentProgress(0);
      setTipPosition(null);
      setIsPlaying(true);
    } else {
      setIsPlaying(false);
    }
  }

  // Cancel any running animation frame when the modal is hidden.
  useEffect(() => {
    if (!visible && animationRef.current) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    }
  }, [visible]);

  // Main animation loop
  useEffect(() => {
    if (!isPlaying || !visible || strokes.length === 0) {
      return;
    }

    const strokePoints = strokePointsList[currentStrokeIndex];
    if (!strokePoints || strokePoints.length === 0) {
      // Move to next stroke if current has no points. Defer into a frame so the
      // advance happens as part of the animation timeline rather than as a
      // synchronous cascade within the effect.
      if (currentStrokeIndex < strokes.length - 1) {
        animationRef.current = requestAnimationFrame(() => {
          setCompletedStrokes((prev) => [...prev, strokes[currentStrokeIndex]]);
          setCurrentStrokeIndex((prev) => prev + 1);
          setCurrentProgress(0);
        });
      }
      return;
    }

    const totalPoints = strokePoints.length;
    const animationDuration = 600; // ms per stroke
    const pauseDuration = 400; // ms pause between strokes
    const startTime = Date.now();

    const animate = () => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(elapsed / animationDuration, 1);

      // Ease out for smooth deceleration
      const eased = 1 - Math.pow(1 - progress, 2);
      const pointIndex = Math.floor(eased * totalPoints);

      setCurrentProgress(pointIndex);

      // Update tip position
      if (pointIndex > 0 && pointIndex < totalPoints) {
        setTipPosition(strokePoints[Math.min(pointIndex, totalPoints - 1)]);
      } else {
        setTipPosition(null);
      }

      if (progress < 1) {
        animationRef.current = requestAnimationFrame(animate);
      } else {
        // Stroke complete - add to completed and pause before next
        setCompletedStrokes((prev) => [...prev, strokes[currentStrokeIndex]]);
        setTipPosition(null);

        pauseTimeoutRef.current = setTimeout(() => {
          if (currentStrokeIndex < strokes.length - 1) {
            setCurrentStrokeIndex((prev) => prev + 1);
            setCurrentProgress(0);
          } else {
            // All strokes complete - pause then restart
            restartTimeoutRef.current = setTimeout(() => {
              if (visible && isPlaying) {
                setCompletedStrokes([]);
                setCurrentStrokeIndex(0);
                setCurrentProgress(0);
              }
            }, 1000);
          }
        }, pauseDuration);
      }
    };

    animationRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }
      if (pauseTimeoutRef.current) {
        clearTimeout(pauseTimeoutRef.current);
        pauseTimeoutRef.current = null;
      }
      if (restartTimeoutRef.current) {
        clearTimeout(restartTimeoutRef.current);
        restartTimeoutRef.current = null;
      }
    };
  }, [isPlaying, visible, currentStrokeIndex, strokes, strokePointsList]);

  const handlePlayPause = () => {
    setIsPlaying(!isPlaying);
  };

  const handleRestart = () => {
    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    }
    setCompletedStrokes([]);
    setCurrentStrokeIndex(0);
    setCurrentProgress(0);
    setTipPosition(null);
    setIsPlaying(true);
  };

  // Get current animated path
  const currentStrokePoints = strokePointsList[currentStrokeIndex] || [];
  const visiblePoints = currentStrokePoints.slice(0, currentProgress);
  const currentAnimatedPath =
    visiblePoints.length > 0 ? buildPathFromPoints(visiblePoints) : "";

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
            <ThemedText type="subtitle">
              {t("practice.strokeOrder")}: {character}
            </ThemedText>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [
                styles.closeButton,
                pressed && { opacity: 0.7 },
              ]}
            >
              <ThemedText style={{ fontSize: 24 }}>×</ThemedText>
            </Pressable>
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
                  y2={KANJI_SIZE / 2}
                />
              </G>

              {/* Ghost outline of all strokes */}
              {strokes.map((stroke, index) => (
                <Path
                  key={`ghost-${stroke}-${index}`}
                  d={stroke}
                  stroke={gridColor}
                  strokeWidth={2}
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={0.15}
                />
              ))}

              {/* Completed strokes */}
              {completedStrokes.map((stroke, index) => (
                <Path
                  key={`completed-${stroke}-${index}`}
                  d={stroke}
                  stroke={textColor}
                  strokeWidth={3}
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}

              {/* Current animated stroke */}
              {currentAnimatedPath && (
                <Path
                  d={currentAnimatedPath}
                  stroke={tintColor}
                  strokeWidth={4}
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Brush tip indicator */}
              {tipPosition && (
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
            {t("common.stroke")}{" "}
            {Math.min(currentStrokeIndex + 1, strokes.length)} /{" "}
            {strokes.length}
          </ThemedText>

          {/* Controls */}
          <View style={styles.controls}>
            <Button
              title={isPlaying ? t("common.pause") : t("common.play")}
              onPress={handlePlayPause}
              variant="outline"
              size="small"
              style={styles.controlButton}
            />
            <Button
              title={t("common.restart")}
              onPress={handleRestart}
              variant="outline"
              size="small"
              style={styles.controlButton}
            />
          </View>

          <Button
            title={t("common.close")}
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
