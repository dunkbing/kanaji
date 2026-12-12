import { useEffect, useState } from "react";
import {
  BackHandler,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { formatDuration } from "@/components/practice-summary";
import { ThemedText } from "@/components/themed-text";
import { Button, ThemedBottomSheet } from "@/components/ui";
import { useThemeColor } from "@/hooks/use-theme-color";
import { now } from "@/lib/time";

/**
 * Leaving a practice session asks first once something was answered. Returns
 * the handler for the close button; Android Back opens the sheet too.
 */
export function useLeaveLesson(hasProgress: boolean) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!hasProgress) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setOpen(true);
      return true;
    });
    return () => sub.remove();
  }, [hasProgress]);

  return {
    open,
    requestLeave: () => (hasProgress ? setOpen(true) : router.back()),
    keep: () => setOpen(false),
    leave: () => {
      setOpen(false);
      router.back();
    },
  };
}

interface LeaveLessonSheetProps {
  open: boolean;
  onKeep: () => void;
  onLeave: () => void;
  done: number;
  total: number;
  startTime: number;
  /** Writing practice only; reading has no per-stroke mistakes to count. */
  accuracy?: number;
  items: { key: string | number; label: string; done: boolean }[];
}

export function LeaveLessonSheet({
  open,
  onKeep,
  onLeave,
  done,
  total,
  startTime,
  accuracy,
  items,
}: LeaveLessonSheetProps) {
  const { t } = useTranslation();
  const mutedColor = useThemeColor({}, "muted");
  const successColor = useThemeColor({}, "success");
  const chipColor = useThemeColor({}, "chip");

  const stats = [
    { value: `${done}/${total}`, label: t("practice.leave.learned") },
    // Read when the sheet renders, which is when it opens
    { value: formatDuration(now() - startTime), label: t("summary.timeSpent") },
    ...(accuracy === undefined
      ? []
      : [{ value: `${accuracy}%`, label: t("practice.accuracy") }]),
  ];

  return (
    <ThemedBottomSheet isPresented={open} onDismiss={onKeep}>
      <View style={styles.container}>
        <ThemedText type="subtitle">{t("practice.leave.title")}</ThemedText>
        <View style={styles.stats}>
          {stats.map((s) => (
            <View key={s.label} style={styles.stat}>
              <ThemedText style={styles.statValue}>{s.value}</ThemedText>
              <ThemedText style={[styles.statLabel, { color: mutedColor }]}>
                {s.label}
              </ThemedText>
            </View>
          ))}
        </View>
        <ScrollView
          style={styles.items}
          contentContainerStyle={styles.itemsRow}
        >
          {items.map((item) => (
            <View
              key={item.key}
              style={[styles.chip, { backgroundColor: chipColor }]}
              accessibilityLabel={`${item.label} ${item.done ? "✓" : ""}`}
            >
              <ThemedText
                style={[styles.chipText, !item.done && { color: mutedColor }]}
              >
                {item.label}
              </ThemedText>
              {item.done && (
                <ThemedText style={[styles.chipCheck, { color: successColor }]}>
                  ✓
                </ThemedText>
              )}
            </View>
          ))}
        </ScrollView>
        <ThemedText style={[styles.note, { color: mutedColor }]}>
          {t("practice.leave.saved")}
        </ThemedText>
        <Button
          title={t("practice.leave.keep")}
          onPress={onKeep}
          variant="primary"
          size="large"
        />
        <Button
          title={t("practice.leave.leave")}
          onPress={onLeave}
          variant="ghost"
          size="medium"
        />
      </View>
    </ThemedBottomSheet>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    // The iOS sheet already insets its content; the Android one is edge to edge
    paddingHorizontal: Platform.OS === "android" ? 20 : 4,
    paddingTop: 8,
    gap: 12,
  },
  stats: { flexDirection: "row", justifyContent: "space-around" },
  stat: { alignItems: "center" },
  statValue: { fontSize: 24, lineHeight: 32, fontWeight: "700" },
  statLabel: { fontSize: 12 },
  items: { flex: 1 },
  itemsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  chipText: { fontSize: 20, lineHeight: 28 },
  chipCheck: { fontSize: 14, fontWeight: "700" },
  note: { fontSize: 13, textAlign: "center" },
});
