import React, { useState, useEffect, useMemo } from "react";
import {
  View,
  StyleSheet,
  Pressable,
  Modal,
  useWindowDimensions,
} from "react-native";
import Svg, { Path, Circle } from "react-native-svg";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useTranslation } from "react-i18next";
import { useThemeColor } from "@/hooks/use-theme-color";
import { ThemedText } from "@/components/themed-text";
import { Button } from "@/components/ui";
import { KanjiGrid } from "./kanji-grid";
import { flattenPoints, polylinePath } from "./worklet-path";
import { parseSvgPath, interpolatePath } from "@/lib/svgPath";

const KANJI_SIZE = 109;
const STROKE_DURATION = 600; // ms per stroke
const STROKE_PAUSE = 400; // ms pause between strokes
const LOOP_PAUSE = 1000; // ms pause before the animation loops

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface AnimatedStrokeDisplayProps {
  character: string;
  strokes: string[];
  size?: number;
  visible: boolean;
  onClose: () => void;
}

export function AnimatedStrokeDisplay({
  character,
  strokes,
  size: maxSize = 250,
  visible,
  onClose,
}: AnimatedStrokeDisplayProps) {
  const { t } = useTranslation();
  // Leave room for the title, counter and buttons on landscape phones
  const { height: windowHeight } = useWindowDimensions();
  const size = Math.max(140, Math.min(maxSize, windowHeight - 230));
  const tintColor = useThemeColor({}, "tint");
  const gridColor = useThemeColor({}, "grid");
  const cardBg = useThemeColor({}, "card");
  const textColor = useThemeColor({}, "text");

  // Number of strokes drawn in the "completed" colour.
  const [completedCount, setCompletedCount] = useState(0);
  const [currentStrokeIndex, setCurrentStrokeIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  // Bumped to replay from the start even when the stroke index doesn't change
  // (restart button, looping, single-stroke characters).
  const [runId, setRunId] = useState(0);

  // The drawing itself runs on the UI thread: `progress` goes 0 -> 1 linearly
  // over a stroke, and the animated path/brush tip are derived from it there,
  // so the modal doesn't re-render every frame.
  const animIndex = useSharedValue(0);
  const progress = useSharedValue(0);

  // Pre-parse all strokes into points (derived from props, no effect needed)
  const strokePointsList = useMemo(
    () =>
      strokes.map((stroke) => interpolatePath(parseSvgPath(stroke), 60)), // More points for smoother animation
    [strokes],
  );
  const strokeFlatPoints = useMemo(
    () => strokePointsList.map(flattenPoints),
    [strokePointsList],
  );

  // Reset playback state during render when the modal opens/closes (the
  // "adjust state when input changes" pattern, so there's no extra commit).
  // Visuals are only cleared on open to avoid flashing during the close fade.
  // Starts false so a modal mounted already visible also auto-plays.
  const [prevVisible, setPrevVisible] = useState(false);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setCompletedCount(0);
      setCurrentStrokeIndex(0);
      setIsPlaying(true);
    } else {
      setIsPlaying(false);
    }
  }

  // Main animation loop: animate the current stroke on the UI thread, then
  // (back on JS) mark it completed, pause, and advance / loop.
  useEffect(() => {
    if (!isPlaying || !visible || strokes.length === 0) {
      cancelAnimation(progress);
      return;
    }

    const index = currentStrokeIndex;
    const strokePoints = strokePointsList[index];
    if (!strokePoints || strokePoints.length === 0) {
      // Move to next stroke if current has no points. Defer into a frame so the
      // advance happens as part of the animation timeline rather than as a
      // synchronous cascade within the effect.
      if (index < strokes.length - 1) {
        const frame = requestAnimationFrame(() => {
          setCompletedCount(index + 1);
          setCurrentStrokeIndex(index + 1);
        });
        return () => cancelAnimationFrame(frame);
      }
      return;
    }

    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];

    const onStrokeDrawn = () => {
      if (cancelled) return;
      // Stroke complete - add to completed and pause before next
      setCompletedCount(index + 1);
      timers.push(
        setTimeout(() => {
          if (index < strokes.length - 1) {
            progress.set(0);
            setCurrentStrokeIndex(index + 1);
          } else {
            // All strokes complete - pause then restart
            timers.push(
              setTimeout(() => {
                progress.set(0);
                setCompletedCount(0);
                setCurrentStrokeIndex(0);
                setRunId((prev) => prev + 1);
              }, LOOP_PAUSE),
            );
          }
        }, STROKE_PAUSE),
      );
    };

    animIndex.set(index);
    progress.set(0);
    progress.set(
      withTiming(
        1,
        { duration: STROKE_DURATION, easing: Easing.linear },
        (finished) => {
          if (finished) scheduleOnRN(onStrokeDrawn);
        },
      ),
    );

    return () => {
      cancelled = true;
      cancelAnimation(progress);
      timers.forEach(clearTimeout);
    };
  }, [
    isPlaying,
    visible,
    currentStrokeIndex,
    runId,
    strokes,
    strokePointsList,
    animIndex,
    progress,
  ]);

  // Current animated stroke: the first N points, N eased-out over the stroke.
  const animatedStrokeProps = useAnimatedProps(() => {
    const flat = strokeFlatPoints[animIndex.get()];
    if (!flat) return { d: "" };
    const totalPoints = flat.length / 2;
    const eased = 1 - Math.pow(1 - progress.get(), 2);
    return { d: polylinePath(flat, Math.floor(eased * totalPoints)) };
  });

  // Brush tip follows the end of the animated stroke while it is drawing.
  const tipProps = useAnimatedProps(() => {
    const flat = strokeFlatPoints[animIndex.get()] ?? [];
    const totalPoints = flat.length / 2;
    const eased = 1 - Math.pow(1 - progress.get(), 2);
    const pointIndex = Math.floor(eased * totalPoints);
    const drawing = pointIndex > 0 && pointIndex < totalPoints;
    return {
      cx: drawing ? flat[pointIndex * 2] : 0,
      cy: drawing ? flat[pointIndex * 2 + 1] : 0,
      opacity: drawing ? 1 : 0,
    };
  });

  const handlePlayPause = () => {
    setIsPlaying(!isPlaying);
  };

  const handleRestart = () => {
    progress.set(0);
    setCompletedCount(0);
    setCurrentStrokeIndex(0);
    setRunId((prev) => prev + 1);
    setIsPlaying(true);
  };

  const completedStrokes = strokes.slice(0, completedCount);

  return (
    <Modal
      supportedOrientations={["portrait", "landscape"]}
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
              <KanjiGrid color={gridColor} />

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
              <AnimatedPath
                animatedProps={animatedStrokeProps}
                stroke={tintColor}
                strokeWidth={4}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Brush tip indicator */}
              <AnimatedCircle
                animatedProps={tipProps}
                r={5}
                fill={tintColor}
              />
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
