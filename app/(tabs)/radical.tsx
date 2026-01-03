import { useState, useEffect, useCallback } from "react";
import {
  StyleSheet,
  FlatList,
  View,
  TouchableOpacity,
  Text,
} from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/components/themed-text";
import { AdNative } from "@/components/ad-native";
import { useThemeColor } from "@/hooks/use-theme-color";
import { useResponsive } from "@/hooks/use-responsive";
import { getAllRadicals, type Radical } from "@/db";

interface StrokeGroup {
  strokeCount: number;
  radicals: Radical[];
}

export default function RadicalsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { radicalGridItemSize, contentPadding } = useResponsive();
  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const cardBgColor = useThemeColor(
    { light: "#F3F4F6", dark: "#1F2937" },
    "background",
  );

  const [strokeGroups, setStrokeGroups] = useState<StrokeGroup[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadRadicals = async () => {
      try {
        const radicalsMap = await getAllRadicals();
        const groups = Array.from(radicalsMap.entries())
          .sort(([a], [b]) => a - b)
          .map(([strokeCount, radicals]) => ({ strokeCount, radicals }));
        setStrokeGroups(groups);
      } catch (error) {
        console.error("Failed to load radicals:", error);
      } finally {
        setLoading(false);
      }
    };
    loadRadicals();
  }, []);

  const handleRadicalPress = useCallback(
    (radical: string) => {
      router.push(`/radical/${encodeURIComponent(radical)}`);
    },
    [router],
  );

  const renderItem = useCallback(
    ({ item, index }: { item: StrokeGroup; index: number }) => (
      <View>
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <ThemedText type="defaultSemiBold" style={styles.sectionTitle}>
              {item.strokeCount} {t("kanji.strokes")}
            </ThemedText>
            <ThemedText style={styles.sectionCount}>
              ({item.radicals.length})
            </ThemedText>
          </View>
          <View style={styles.radicalsGrid}>
            {item.radicals.map((radical) => (
              <TouchableOpacity
                key={radical.radical}
                style={[
                  styles.radicalCard,
                  {
                    backgroundColor: cardBgColor,
                    width: radicalGridItemSize,
                    height: radicalGridItemSize,
                  },
                ]}
                onPress={() => handleRadicalPress(radical.radical)}
              >
                <Text
                  style={[
                    styles.radicalText,
                    { color: textColor, fontSize: radicalGridItemSize / 2 },
                  ]}
                >
                  {radical.radical}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
        {(index + 1) % 4 === 0 && index < strokeGroups.length - 1 && (
          <AdNative variant="card" style={styles.adContainer} />
        )}
      </View>
    ),
    [
      t,
      cardBgColor,
      textColor,
      handleRadicalPress,
      strokeGroups.length,
      radicalGridItemSize,
    ],
  );

  if (loading) {
    return (
      <View style={[styles.container, styles.centered, { backgroundColor }]}>
        <ThemedText>{t("common.loading")}</ThemedText>
      </View>
    );
  }

  return (
    <FlatList
      data={strokeGroups}
      keyExtractor={(item) => item.strokeCount.toString()}
      renderItem={renderItem}
      style={[styles.container, { backgroundColor }]}
      contentContainerStyle={[styles.content, { padding: contentPadding }]}
      ListFooterComponent={<View style={{ height: 30 }} />}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centered: {
    justifyContent: "center",
    alignItems: "center",
  },
  content: {
    paddingBottom: 40,
  },
  section: {
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    marginBottom: 12,
    gap: 8,
  },
  sectionTitle: {
    fontSize: 16,
  },
  sectionCount: {
    fontSize: 14,
    opacity: 0.6,
  },
  radicalsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  radicalCard: {
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
  },
  radicalText: {},
  adContainer: {
    marginBottom: 16,
    marginHorizontal: 0,
  },
});
