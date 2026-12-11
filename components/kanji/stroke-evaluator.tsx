import React, {
  useState,
  useRef,
  useImperativeHandle,
  forwardRef,
  useEffect,
} from "react";
import { StyleSheet, View, Pressable } from "react-native";
import { Text } from "@/components/app-text";
import * as Haptics from "expo-haptics";
import { useTranslation } from "react-i18next";

import { StrokeCanvas, type StrokeCanvasRef } from "./stroke-canvas";
import { DEMO_AUTO_DRAW, DEMO_MODE, demoState } from "@/lib/demo";
import { AnimatedStrokeDisplay } from "./animated-stroke-display";
import { ThemedText } from "@/components/themed-text";
import { Button } from "@/components/ui";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useThemeColor } from "@/hooks/use-theme-color";
import { useAppStore } from "@/store";
import { evaluateStroke, checkStrokeDirection, gradeStroke } from "@/lib";
import type { Point } from "@/lib/svgPath";

const SHOW_HINT_AFTER_MISTAKES = 2;

export interface StrokeEvaluatorRef {
  clear: () => void;
  showAllStrokes: () => void;
}

interface StrokeEvaluatorProps {
  strokes: string[];
  character: string;
  size?: number;
  /** `revealed`: "I don't know" was used to show the answer */
  onComplete?: (
    mistakes: number,
    totalStrokes: number,
    revealed: boolean,
  ) => void;
  onStrokeComplete?: (strokeIndex: number, correct: boolean) => void;
  showHintButton?: boolean;
  showAnswerButton?: boolean;
  disabled?: boolean;
  hintMode?: "onMistakes" | "always" | "never"; // When to show hints: after 2 mistakes (default), always visible, or never
  trace?: boolean; // Show the whole character faintly so the user traces it
  horizontal?: boolean; // Controls beside the canvas (landscape phones)
  sideContent?: React.ReactNode; // Extra controls under the side column when horizontal
}

export const StrokeEvaluator = forwardRef<
  StrokeEvaluatorRef,
  StrokeEvaluatorProps
>(function StrokeEvaluator(
  {
    strokes,
    character,
    size = 300,
    onComplete,
    onStrokeComplete,
    showHintButton = true,
    showAnswerButton = true,
    disabled = false,
    hintMode = "onMistakes",
    trace = false,
    horizontal = false,
    sideContent,
  },
  ref,
) {
  const { t } = useTranslation();
  const tintColor = useThemeColor({}, "tint");
  const textColor = useThemeColor({}, "text");
  const sunkenColor = useThemeColor({}, "cardBackground");
  const errorColor = useThemeColor({}, "srsDue");
  // Correct strokes use the scheme accent (500 light / 400 dark: reads on both backgrounds)
  const correctColor = useThemeColor({}, "tabIconSelected");
  const hapticsEnabled = useAppStore((state) => state.hapticsEnabled);
  const strokeStrictness = useAppStore((state) => state.strokeStrictness);

  const canvasRef = useRef<StrokeCanvasRef>(null);

  const [currentStrokeIndex, setCurrentStrokeIndex] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [showAllGuides, setShowAllGuides] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const [consecutiveMistakes, setConsecutiveMistakes] = useState(0);
  const [completedStrokes, setCompletedStrokes] = useState<boolean[]>([]);
  const [showStrokeAnimation, setShowStrokeAnimation] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const totalStrokes = strokes.length;
  const isComplete = currentStrokeIndex >= totalStrokes;

  // Show hint based on hintMode
  useEffect(() => {
    if (
      (hintMode === "always" || (DEMO_MODE && demoState.alwaysHint)) &&
      !isComplete
    ) {
      setShowHint(true);
    } else if (hintMode === "never") {
      setShowHint(false);
    }
  }, [hintMode, currentStrokeIndex, isComplete]);

  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismissFeedback = () => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = null;
    setFeedbackMessage(null);
  };

  const showFeedback = (message: string) => {
    // Reset the timer so an older message's timeout can't cut this one short
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    setFeedbackMessage(message);
    feedbackTimerRef.current = setTimeout(dismissFeedback, 1500);
  };

  useEffect(() => dismissFeedback, []);

  // Demo mode: draw the current stroke automatically (store video footage)
  useEffect(() => {
    if (!DEMO_AUTO_DRAW || isComplete || disabled) return;
    if (currentStrokeIndex >= demoState.autoDrawStrokes) return;
    const stroke = strokes[currentStrokeIndex];
    const timer = setTimeout(() => {
      canvasRef.current?.simulateStroke(stroke, 550);
    }, 450);
    return () => clearTimeout(timer);
  }, [currentStrokeIndex, isComplete, disabled, strokes]);

  const handleStrokeComplete = (points: Point[], _userPathString: string) => {
    if (isComplete || strokes.length === 0) return;

    const referenceStroke = strokes[currentStrokeIndex];
    const result = evaluateStroke(points, referenceStroke, 109);
    const grade = gradeStroke(result.error, strokeStrictness);
    const directionCorrect = checkStrokeDirection(points, referenceStroke, 30);

    if (grade === "correct") {
      // Correct stroke
      if (hapticsEnabled) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      canvasRef.current?.addCompletedStroke(referenceStroke, correctColor);
      setCompletedStrokes((prev) => [...prev, true]);
      setConsecutiveMistakes(0);

      const newIndex = currentStrokeIndex + 1;
      setCurrentStrokeIndex(newIndex);
      onStrokeComplete?.(currentStrokeIndex, true);

      // Check if character is complete
      if (newIndex >= totalStrokes) {
        onComplete?.(mistakes, totalStrokes, showAllGuides);
      }
    } else if (grade === "almostCorrect") {
      // Almost correct - show hint
      if (hapticsEnabled) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      canvasRef.current?.clearCurrentStroke();
      canvasRef.current?.showErrorHint("shape", referenceStroke);
      const newConsecutiveMistakes = consecutiveMistakes + 1;
      setMistakes((prev) => prev + 1);
      setConsecutiveMistakes(newConsecutiveMistakes);
      setCompletedStrokes((prev) => [...prev, false]);
      onStrokeComplete?.(currentStrokeIndex, false);
    } else {
      // Incorrect stroke
      if (hapticsEnabled) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      }

      const newConsecutiveMistakes = consecutiveMistakes + 1;
      setMistakes((prev) => prev + 1);
      setConsecutiveMistakes(newConsecutiveMistakes);
      setCompletedStrokes((prev) => [...prev, false]);
      onStrokeComplete?.(currentStrokeIndex, false);

      // Determine what kind of hint to show
      if (!directionCorrect) {
        canvasRef.current?.showErrorHint("direction", referenceStroke);
        showFeedback(t("practice.wrongDirection"));
      } else if (result.positionError > 50) {
        canvasRef.current?.showErrorHint("position", referenceStroke);
        showFeedback(t("practice.wrongPosition"));
      } else {
        canvasRef.current?.showErrorHint("shape", referenceStroke);
        showFeedback(t("practice.tryAgain"));
      }

      canvasRef.current?.clearCurrentStroke();

      // Auto-show guide after too many mistakes
      if (newConsecutiveMistakes >= SHOW_HINT_AFTER_MISTAKES) {
        setShowHint(true);
      }
    }
  };

  const handleShowHint = () => {
    // Count manual hint usage as a mistake (like Kanji-Dojo)
    setMistakes((prev) => prev + 1);
    setConsecutiveMistakes((prev) => prev + 1);
    setShowHint(true);
    // Don't auto-hide when hintMode is "always"
    if (hintMode !== "always") {
      setTimeout(() => setShowHint(false), 3000);
    }
  };

  const handleDontKnow = () => {
    // Count as a mistake and show ALL remaining strokes as hints
    setMistakes((prev) => prev + 1);
    setConsecutiveMistakes((prev) => prev + 1);
    setShowAllGuides(true);
    // All guides stay visible permanently (user can still draw)
  };

  // Expose methods to parent
  useImperativeHandle(ref, () => ({
    clear: () => {
      setCurrentStrokeIndex(0);
      setMistakes(0);
      setConsecutiveMistakes(0);
      setCompletedStrokes([]);
      setShowHint(false);
      setShowAllGuides(false);
      canvasRef.current?.clear();
    },
    showAllStrokes: handleDontKnow,
  }));

  return (
    <View style={[styles.container, horizontal && styles.containerRow]}>
      {/* Canvas */}
      <View style={styles.canvasWrapper}>
        <StrokeCanvas
          ref={canvasRef}
          size={size}
          referenceStrokes={strokes}
          currentStrokeIndex={currentStrokeIndex}
          showGuide={showHint}
          showAllGuides={showAllGuides || trace}
          showGrid={true}
          onStrokeStart={dismissFeedback}
          onStrokeComplete={handleStrokeComplete}
          disabled={disabled || isComplete}
          showComplete={isComplete}
        />
        {/* Feedback overlay */}
        {feedbackMessage && (
          <View style={styles.feedbackOverlay} pointerEvents="none">
            <Text style={styles.feedbackText}>{feedbackMessage}</Text>
          </View>
        )}
      </View>

      <View style={horizontal ? styles.sideControls : styles.controls}>
        {/* Stroke Progress Row */}
        <View
          style={[
            styles.strokeProgressRow,
            horizontal ? styles.strokeProgressColumn : { maxWidth: size },
          ]}
        >
          <Pressable
            onPress={() => setShowStrokeAnimation(true)}
            style={({ pressed }) => [
              styles.strokeOrderButton,
              pressed && { opacity: 0.7 },
            ]}
          >
            <Ionicons name="play-circle" size={18} color={tintColor} />
            <ThemedText style={[styles.strokeText, { color: tintColor }]}>
              {t("practice.strokeOrder")} · {currentStrokeIndex}/{totalStrokes}
            </ThemedText>
          </Pressable>

          {/* Stroke Dots */}
          <View
            style={[styles.strokeDots, horizontal && styles.strokeDotsColumn]}
          >
            {strokes.map((stroke, index) => (
              <View
                key={`${stroke}-${index}`}
                style={[
                  horizontal ? styles.strokeDot : styles.strokeSegment,
                  {
                    backgroundColor:
                      completedStrokes[index] === false
                        ? errorColor
                        : index < currentStrokeIndex
                          ? textColor
                          : index === currentStrokeIndex
                            ? tintColor
                            : sunkenColor,
                  },
                  index < currentStrokeIndex &&
                    completedStrokes[index] !== false &&
                    styles.strokeDone,
                ]}
              />
            ))}
          </View>
        </View>

        {/* Action Buttons */}
        {!isComplete && !trace && (showHintButton || showAnswerButton) && (
          <View style={[styles.actions, horizontal && styles.actionsColumn]}>
            {showHintButton && hintMode !== "never" && (
              <Button
                title={t("practice.hint")}
                onPress={handleShowHint}
                variant="secondary"
                size="medium"
                style={styles.actionButton}
                icon={
                  <Ionicons name="bulb-outline" size={18} color={textColor} />
                }
              />
            )}
            {showAnswerButton && (
              <Button
                title={t("practice.iDontKnow")}
                onPress={handleDontKnow}
                variant="secondary"
                size="medium"
                style={styles.actionButton}
                icon={
                  <Ionicons name="eye-outline" size={18} color={textColor} />
                }
              />
            )}
          </View>
        )}
        {horizontal && sideContent}
      </View>

      {/* Stroke Order Animation Modal */}
      <AnimatedStrokeDisplay
        character={character}
        strokes={strokes}
        visible={showStrokeAnimation}
        onClose={() => setShowStrokeAnimation(false)}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
  },
  containerRow: {
    flexDirection: "row",
    gap: 16,
  },
  controls: {
    alignItems: "center",
    alignSelf: "stretch",
  },
  sideControls: {
    width: 200,
    alignItems: "center",
  },
  canvasWrapper: {
    position: "relative",
  },
  feedbackOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.3)",
    borderRadius: 8,
  },
  feedbackText: {
    fontSize: 32,
    fontWeight: "bold",
    color: "#FFFFFF",
    textShadowColor: "rgba(0,0,0,0.5)",
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 2,
  },
  strokeProgressRow: {
    gap: 8,
    width: "100%",
    marginTop: 16,
    marginBottom: 16,
  },
  strokeProgressColumn: {
    flexDirection: "column",
    gap: 8,
    marginTop: 0,
  },
  strokeOrderButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  strokeText: {
    fontSize: 14,
    fontWeight: "700",
  },
  strokeDots: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  strokeDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  strokeSegment: {
    flex: 1,
    height: 5,
    borderRadius: 3,
  },
  strokeDone: {
    opacity: 0.75,
  },
  actions: {
    flexDirection: "row",
    gap: 12,
  },
  actionsColumn: {
    flexDirection: "column",
  },
  strokeDotsColumn: {
    flex: 0,
    flexWrap: "wrap",
    marginLeft: 0,
    justifyContent: "center",
  },
  actionButton: {
    minWidth: 120,
  },
});
