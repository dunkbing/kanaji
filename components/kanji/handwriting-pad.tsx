import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { G, Line, Path } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";

import { Text } from "@/components/app-text";
import { getCharacterStrokes } from "@/db";
import { DEMO_MODE, demoState } from "@/lib/demo";
import { interpolatePath, parseSvgPath } from "@/lib/svgPath";
import { useThemeColor } from "@/hooks/use-theme-color";
import {
  loadReferencePatterns,
  recognizeHandwriting,
  type Candidate,
} from "@/lib/handwriting";

const MAX_CANDIDATES = 10;

interface HandwritingPadProps {
  size: number;
  /** Called with the tapped candidate; the pad clears itself afterwards. */
  onSelect: (character: string) => void;
  /** True while a finger is down, so a parent ScrollView can stop scrolling. */
  onDrawingChange?: (drawing: boolean) => void;
  /** Buttons and candidates beside the pad instead of below (landscape phones). */
  horizontal?: boolean;
}

/** Interleaved [x0, y0, x1, y1, ...] in pad pixels. */
type DrawnStroke = number[];

function toPath(stroke: DrawnStroke): string {
  if (stroke.length < 2) return "";
  let d = `M${stroke[0].toFixed(1)} ${stroke[1].toFixed(1)}`;
  for (let i = 2; i < stroke.length; i += 2) {
    d += `L${stroke[i].toFixed(1)} ${stroke[i + 1].toFixed(1)}`;
  }
  // A tap (single point) still shows as a dot.
  if (stroke.length === 2)
    d += `L${stroke[0].toFixed(1)} ${stroke[1].toFixed(1)}`;
  return d;
}

// Separate hook so HandwritingPad stays compilable by the React Compiler (it
// rejects ref-reading handlers handed straight to the gesture builder).
function useDrawGesture(
  onStart: (x: number, y: number) => void,
  onUpdate: (x: number, y: number) => void,
  onEnd: () => void,
) {
  return Gesture.Pan()
    .minDistance(0)
    .onStart((event) => {
      "worklet";
      scheduleOnRN(onStart, event.x, event.y);
    })
    .onUpdate((event) => {
      "worklet";
      scheduleOnRN(onUpdate, event.x, event.y);
    })
    .onFinalize(() => {
      "worklet";
      scheduleOnRN(onEnd);
    });
}

/**
 * Draw-to-search pad: draw a kanji or kana with a finger and pick it from the
 * candidates. Recognition runs fully on-device (lib/handwriting); no grading,
 * any stroke order.
 */
export function HandwritingPad({
  size,
  onSelect,
  onDrawingChange,
  horizontal = false,
}: HandwritingPadProps) {
  const { t } = useTranslation();
  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const gridColor = useThemeColor({}, "grid");
  const placeholderColor = useThemeColor({}, "placeholder");
  const chipColor = useThemeColor({}, "inputBackground");
  const tintColor = useThemeColor({}, "tint");

  // Decode the ~6.5k reference patterns while idle, not on the first stroke.
  useEffect(() => {
    const id = requestIdleCallback(() => loadReferencePatterns());
    return () => cancelIdleCallback(id);
  }, []);

  const [strokes, setStrokes] = useState<DrawnStroke[]>([]);
  const [currentPath, setCurrentPath] = useState("");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [recognizing, setRecognizing] = useState(false);
  const currentRef = useRef<DrawnStroke>([]);
  // Gesture callbacks may come from an older render; read strokes from here.
  const strokesRef = useRef<DrawnStroke[]>([]);
  // Drops results that arrive after the drawing changed again.
  const requestRef = useRef(0);

  const updateStrokes = (next: DrawnStroke[]) => {
    strokesRef.current = next;
    setStrokes(next);
    const request = ++requestRef.current;
    if (next.length === 0) {
      setCandidates([]);
      setRecognizing(false);
      return;
    }
    setRecognizing(true);
    recognizeHandwriting(next, MAX_CANDIDATES).then((result) => {
      if (request !== requestRef.current) return;
      setCandidates(result);
      setRecognizing(false);
    });
  };

  const handleStart = (x: number, y: number) => {
    onDrawingChange?.(true);
    currentRef.current = [x, y];
    setCurrentPath(toPath(currentRef.current));
  };

  const handleUpdate = (x: number, y: number) => {
    currentRef.current.push(x, y);
    // Append instead of rebuilding the whole path on every move.
    setCurrentPath((d) => `${d}L${x.toFixed(1)} ${y.toFixed(1)}`);
  };

  const handleEnd = () => {
    onDrawingChange?.(false);
    const stroke = currentRef.current;
    currentRef.current = [];
    setCurrentPath("");
    if (stroke.length >= 2) updateStrokes([...strokesRef.current, stroke]);
  };

  const clear = () => {
    currentRef.current = [];
    setCurrentPath("");
    updateStrokes([]);
  };

  const undo = () => updateStrokes(strokesRef.current.slice(0, -1));

  const select = (character: string) => {
    onSelect(character);
    clear();
  };

  // Demo mode (store video): draw demoState.searchDraw by hand, then tap it.
  const [demoPick, setDemoPick] = useState<string | null>(null);
  const startDemoDraw = useEffectEvent((target: string) => {
    let cancelled = false;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const run = async () => {
      const paths = await getCharacterStrokes(target);
      await wait(900);
      for (const path of paths) {
        // Inset like a real drawing, not edge to edge.
        const pts = interpolatePath(parseSvgPath(path), 24).map((p) => ({
          x: size * 0.08 + (p.x / 109) * size * 0.84,
          y: size * 0.08 + (p.y / 109) * size * 0.84,
        }));
        if (cancelled || pts.length < 2) return;
        handleStart(pts[0].x, pts[0].y);
        for (const p of pts.slice(1)) {
          await wait(16);
          if (cancelled) return;
          handleUpdate(p.x, p.y);
        }
        handleEnd();
        await wait(220);
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  });
  const demoSelect = useEffectEvent((target: string) => {
    demoState.searchDraw = null;
    select(target);
  });
  useEffect(() => {
    const target = DEMO_MODE ? demoState.searchDraw : null;
    return target ? startDemoDraw(target) : undefined;
  }, []);
  useEffect(() => {
    const target = DEMO_MODE ? demoState.searchDraw : null;
    if (!target || !candidates.some((c) => c.character === target)) return;
    const highlight = setTimeout(() => setDemoPick(target), 700);
    const tap = setTimeout(() => demoSelect(target), 1100);
    return () => {
      clearTimeout(highlight);
      clearTimeout(tap);
    };
  }, [candidates]);

  const panGesture = useDrawGesture(handleStart, handleUpdate, handleEnd);

  const half = size / 2;

  return (
    <View style={[styles.container, horizontal && styles.containerRow]}>
      <GestureDetector gesture={panGesture}>
        <View
          style={[
            styles.pad,
            {
              width: size,
              height: size,
              backgroundColor,
              borderColor: gridColor,
            },
          ]}
          accessibilityLabel={t("search.handwritingPad")}
        >
          <Svg width={size} height={size}>
            <G stroke={gridColor} strokeWidth={1} strokeDasharray="4,4">
              <Line x1={half} y1={0} x2={half} y2={size} />
              <Line x1={0} y1={half} x2={size} y2={half} />
            </G>
            {strokes.map((s, i) => (
              <Path
                key={i}
                d={toPath(s)}
                stroke={textColor}
                strokeWidth={size / 36}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
            {currentPath ? (
              <Path
                d={currentPath}
                stroke={textColor}
                strokeWidth={size / 36}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}
          </Svg>
          {strokes.length === 0 && !currentPath && (
            <View style={styles.hint} pointerEvents="none">
              <Text style={[styles.hintText, { color: placeholderColor }]}>
                {t("search.handwritingHint")}
              </Text>
            </View>
          )}
        </View>
      </GestureDetector>

      <View style={horizontal ? styles.side : styles.container}>
        <View style={styles.actions}>
          <Pressable
            style={({ pressed }) => [
              styles.action,
              { backgroundColor: chipColor },
              (pressed || strokes.length === 0) && { opacity: 0.5 },
            ]}
            onPress={undo}
            disabled={strokes.length === 0}
            accessibilityRole="button"
          >
            <Ionicons name="arrow-undo" size={16} color={textColor} />
            <Text style={[styles.actionText, { color: textColor }]}>
              {t("search.handwritingUndo")}
            </Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [
              styles.action,
              { backgroundColor: chipColor },
              (pressed || strokes.length === 0) && { opacity: 0.5 },
            ]}
            onPress={clear}
            disabled={strokes.length === 0}
            accessibilityRole="button"
          >
            <Ionicons name="trash-outline" size={16} color={textColor} />
            <Text style={[styles.actionText, { color: textColor }]}>
              {t("search.handwritingClear")}
            </Text>
          </Pressable>
          {recognizing && <ActivityIndicator size="small" color={tintColor} />}
        </View>

        {candidates.length > 0 && (
          <View
            style={[styles.candidates, horizontal && styles.candidatesStart]}
          >
            {candidates.map((c) => (
              <Pressable
                key={c.character}
                style={({ pressed }) => [
                  styles.candidate,
                  { backgroundColor: chipColor },
                  (pressed || demoPick === c.character) && { opacity: 0.7 },
                ]}
                onPress={() => select(c.character)}
                accessibilityRole="button"
                accessibilityLabel={c.character}
              >
                <Text style={[styles.candidateText, { color: textColor }]}>
                  {c.character}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    gap: 12,
  },
  containerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 16,
  },
  side: {
    flex: 1,
    alignItems: "flex-start",
    gap: 12,
  },
  pad: {
    borderWidth: 2,
    borderRadius: 12,
    overflow: "hidden",
  },
  hint: {
    ...StyleSheet.absoluteFill,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  hintText: {
    fontSize: 14,
    textAlign: "center",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  actionText: {
    fontSize: 14,
    fontWeight: "500",
  },
  candidates: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 8,
  },
  candidatesStart: {
    justifyContent: "flex-start",
  },
  candidate: {
    width: 52,
    height: 52,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  candidateText: {
    fontSize: 28,
  },
});
