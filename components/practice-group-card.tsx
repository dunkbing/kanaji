import { StyleSheet, View, Pressable } from "react-native";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/components/themed-text";
import { Card } from "@/components/ui";
import { KanjiThumbnail } from "@/components/kanji";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useThemeColor } from "@/hooks/use-theme-color";

interface BaseItem {
  id: string | number;
  displayText: string;
  borderColor: string;
}

interface PracticeGroupCardProps {
  groupIndex: number;
  label: string;
  items: BaseItem[];
  onPractice: () => void;
  onItemPress: (item: BaseItem) => void;
  variant?: "character" | "vocab";
  style?: object;
  itemsPerRow?: number;
  itemSize?: number;
}

export function PracticeGroupCard({
  groupIndex,
  label,
  items,
  onPractice,
  onItemPress,
  variant = "character",
  style,
  itemsPerRow = 3,
  itemSize = 36,
}: PracticeGroupCardProps) {
  const { t } = useTranslation();
  const tintColor = useThemeColor({}, "tint");

  // Calculate empty slots to maintain grid alignment
  const emptySlots =
    variant === "character"
      ? Math.max(0, itemsPerRow - (items.length % itemsPerRow || itemsPerRow))
      : 0;

  return (
    <Card variant="outlined" style={[styles.card, style]}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <ThemedText type="defaultSemiBold" style={styles.title}>
            {t("practice.group")} {groupIndex + 1}
          </ThemedText>
          <ThemedText style={styles.label}>({label})</ThemedText>
        </View>
        <Pressable
          onPress={onPractice}
          style={({ pressed }) => [
            styles.iconButton,
            { backgroundColor: tintColor },
            pressed && { opacity: 0.7 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={t("home.todayPlanStart")}
        >
          <IconSymbol name="play.fill" size={16} color="#FFFFFF" />
        </Pressable>
      </View>

      <View style={styles.grid}>
        {items.map((item) => (
          <Pressable
            key={item.id}
            style={({ pressed }) => [
              variant === "character"
                ? [styles.characterItem, { width: itemSize, height: itemSize }]
                : styles.vocabItem,
              {
                borderColor: item.borderColor,
                borderWidth: 2,
              },
              pressed && { opacity: 0.7 },
            ]}
            onPress={() => onItemPress(item)}
          >
            {variant === "character" ? (
              <KanjiThumbnail character={item.displayText} size={itemSize - 4} />
            ) : (
              <ThemedText style={styles.vocabText} numberOfLines={1}>
                {item.displayText}
              </ThemedText>
            )}
          </Pressable>
        ))}
        {variant === "character" &&
          Array.from({ length: emptySlots }).map((_, i) => (
            <View
              key={`empty-${groupIndex}-${i}`}
              style={[
                styles.characterItem,
                styles.emptySlot,
                { width: itemSize, height: itemSize },
              ]}
            />
          ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    padding: 12,
    marginBottom: 12,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  headerText: {
    flex: 1,
    flexDirection: "row",
    alignItems: "baseline",
    flexWrap: "wrap",
  },
  title: {
    fontSize: 13,
  },
  label: {
    fontSize: 11,
    opacity: 0.6,
    marginLeft: 6,
  },
  iconButton: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
  },
  characterItem: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
  },
  vocabItem: {
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 4,
  },
  vocabText: {
    fontSize: 13,
    fontWeight: "500",
  },
  emptySlot: {
    opacity: 0,
  },
});
