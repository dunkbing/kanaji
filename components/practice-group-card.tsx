import {
  StyleSheet,
  View,
  Pressable,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/components/themed-text";
import { Card } from "@/components/ui";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useThemeColor } from "@/hooks/use-theme-color";

interface GroupItem {
  id: string | number;
  displayText: string;
  /** SRS status color, shown as a mark on the tile */
  statusColor: string;
}

/** Pads a grid list so the last row keeps the column width (null = empty cell). */
export const fillGrid = <T,>(items: T[], columns: number): (T | null)[] => [
  ...items,
  ...Array.from(
    { length: (columns - (items.length % columns)) % columns },
    () => null,
  ),
];

/** Empty cell for fillGrid */
export const GridFiller = () => <View style={styles.filler} />;

/**
 * One practice group in the deck grid: number and range, a play button, and the
 * items as tiles (characters: 3 x 2; words: wrapping chips).
 */
export function PracticeGroupCard({
  groupIndex,
  label,
  items,
  onPractice,
  onItemPress,
  variant = "character",
  style,
}: {
  groupIndex: number;
  label: string;
  items: GroupItem[];
  onPractice: () => void;
  onItemPress: (item: GroupItem) => void;
  variant?: "character" | "vocab";
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const muted = useThemeColor({}, "muted");
  const sunken = useThemeColor({}, "cardBackground");
  const accentSoft = useThemeColor({}, "accentSoft");
  const accentText = useThemeColor({}, "accentText");
  const character = variant === "character";

  return (
    <Card style={[styles.card, style]}>
      <View style={styles.header}>
        <ThemedText style={styles.number}>{groupIndex + 1}</ThemedText>
        <ThemedText style={[styles.range, { color: muted }]}>
          {label}
        </ThemedText>
        <Pressable
          onPress={onPractice}
          accessibilityRole="button"
          accessibilityLabel={t("practice.startSession")}
          style={({ pressed }) => [
            styles.play,
            { backgroundColor: accentSoft },
            pressed && { opacity: 0.7 },
          ]}
        >
          <IconSymbol name="play.fill" size={13} color={accentText} />
        </Pressable>
      </View>

      {character ? (
        // Rows of three square tiles (flex, not % widths: those mis-measure with aspectRatio)
        <View style={styles.rows}>
          {Array.from({ length: Math.ceil(items.length / 3) }, (_, row) => {
            const rowItems = fillGrid(items.slice(row * 3, row * 3 + 3), 3);
            return (
              <View key={row} style={styles.row}>
                {rowItems.map((item, i) =>
                  item ? (
                    <Pressable
                      key={item.id}
                      onPress={() => onItemPress(item)}
                      style={({ pressed }) => [
                        styles.tile,
                        { backgroundColor: sunken },
                        pressed && { opacity: 0.7 },
                      ]}
                    >
                      <ThemedText style={styles.tileText}>
                        {item.displayText}
                      </ThemedText>
                      <View
                        style={[
                          styles.tileMark,
                          { backgroundColor: item.statusColor },
                        ]}
                      />
                    </Pressable>
                  ) : (
                    <View key={`empty-${i}`} style={styles.tile} />
                  ),
                )}
              </View>
            );
          })}
        </View>
      ) : (
        <View style={styles.chips}>
          {items.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => onItemPress(item)}
              style={({ pressed }) => [
                styles.chip,
                { backgroundColor: sunken },
                pressed && { opacity: 0.7 },
              ]}
            >
              <View
                style={[styles.chipMark, { backgroundColor: item.statusColor }]}
              />
              <ThemedText style={styles.chipText} numberOfLines={1}>
                {item.displayText}
              </ThemedText>
            </Pressable>
          ))}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  filler: { flex: 1, marginHorizontal: 5 },
  card: {
    flex: 1,
    padding: 12,
    marginBottom: 10,
    marginHorizontal: 5,
    gap: 10,
  },
  header: { flexDirection: "row", alignItems: "center", gap: 6 },
  number: { fontSize: 16, lineHeight: 20, fontWeight: "800" },
  range: { flex: 1, fontSize: 12, lineHeight: 16 },
  play: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  rows: { gap: 6 },
  row: { flexDirection: "row", gap: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 5 },
  tile: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingBottom: 4,
  },
  tileText: { fontSize: 22, lineHeight: 28, fontWeight: "600" },
  tileMark: {
    position: "absolute",
    bottom: 5,
    width: 12,
    height: 3,
    borderRadius: 2,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    maxWidth: "100%",
    borderRadius: 9,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  chipMark: { width: 3, height: 13, borderRadius: 2 },
  chipText: { fontSize: 14, lineHeight: 20, fontWeight: "600", flexShrink: 1 },
});
