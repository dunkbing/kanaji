import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/components/themed-text";
import { Card } from "@/components/ui/card";
import { useThemeColor } from "@/hooks/use-theme-color";

const BAR_HEIGHT = 80;

/** Bars of reviews falling due on each of the next days (tomorrow first). */
export function UpcomingReviews({ counts }: { counts: number[] }) {
  const { i18n } = useTranslation();
  const tint = useThemeColor({}, "tint");
  const track = useThemeColor({}, "cardBackground");
  const muted = useThemeColor({}, "muted");
  const max = Math.max(...counts, 1);
  const now = new Date();

  return (
    <Card variant="outlined" style={styles.card}>
      <View style={styles.bars}>
        {counts.map((count, i) => {
          const day = new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate() + i + 1,
          );
          const label = day.toLocaleDateString(i18n.language, {
            weekday: "short",
          });
          return (
            <View
              key={i}
              style={styles.column}
              accessible
              accessibilityLabel={`${label}: ${count}`}
            >
              <ThemedText style={styles.count}>{count}</ThemedText>
              <View style={[styles.track, { backgroundColor: track }]}>
                <View
                  style={[
                    styles.bar,
                    {
                      backgroundColor: tint,
                      height:
                        count > 0 ? Math.max(4, (count / max) * BAR_HEIGHT) : 0,
                    },
                  ]}
                />
              </View>
              <ThemedText
                style={[styles.day, { color: muted }]}
                numberOfLines={1}
              >
                {label}
              </ThemedText>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16 },
  bars: { flexDirection: "row", gap: 6 },
  column: { flex: 1, alignItems: "center", gap: 4 },
  count: { fontSize: 13, fontWeight: "700" },
  track: {
    width: "70%",
    height: BAR_HEIGHT,
    borderRadius: 6,
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  bar: { width: "100%", borderRadius: 6 },
  day: { fontSize: 11, fontWeight: "600" },
});
