import { StyleSheet, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { useThemeColor } from "@/hooks/use-theme-color";

interface PosChipsProps {
  partsOfSpeech: string[];
  style?: object;
}

export function PosChips({ partsOfSpeech, style }: PosChipsProps) {
  const tintColor = useThemeColor({}, "tint");
  const backgroundColor = useThemeColor(
    { light: "#E0F2FE", dark: "#1E3A5F" },
    "background",
  );

  if (partsOfSpeech.length === 0) return null;

  return (
    <View style={[styles.container, style]}>
      {partsOfSpeech.map((pos, index) => (
        <View
          key={`${pos}-${index}`}
          style={[styles.chip, { backgroundColor }]}
        >
          <ThemedText style={[styles.chipText, { color: tintColor }]}>
            {pos}
          </ThemedText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "column",
    alignItems: "center",
    gap: 6,
  },
  chip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  chipText: {
    fontSize: 12,
    fontWeight: "500",
  },
});
