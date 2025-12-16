import { useState, useEffect } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  TouchableOpacity,
  Text,
} from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/components/themed-text";
import { AdNative } from "@/components/ad-native";
import { useThemeColor } from "@/hooks/use-theme-color";
import { getAllRadicals, type Radical } from "@/db";

export default function RadicalsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const cardBgColor = useThemeColor(
    { light: "#F3F4F6", dark: "#1F2937" },
    "background",
  );

  const [radicalsMap, setRadicalsMap] = useState<Map<number, Radical[]>>(
    new Map(),
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadRadicals = async () => {
      try {
        const radicals = await getAllRadicals();
        setRadicalsMap(radicals);
      } catch (error) {
        console.error("Failed to load radicals:", error);
      } finally {
        setLoading(false);
      }
    };
    loadRadicals();
  }, []);

  const handleRadicalPress = (radical: string) => {
    router.push(`/radical/${encodeURIComponent(radical)}`);
  };

  const strokeGroups = Array.from(radicalsMap.entries()).sort(
    ([a], [b]) => a - b,
  );

  if (loading) {
    return (
      <View style={[styles.container, styles.centered, { backgroundColor }]}>
        <ThemedText>{t("common.loading")}</ThemedText>
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.container, { backgroundColor }]}
      contentContainerStyle={styles.content}
    >
      {strokeGroups.map(([strokeCount, radicals], index) => (
        <View key={strokeCount}>
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <ThemedText type="defaultSemiBold" style={styles.sectionTitle}>
                {strokeCount} {t("kanji.strokes")}
              </ThemedText>
              <ThemedText style={styles.sectionCount}>
                ({radicals.length})
              </ThemedText>
            </View>
            <View style={styles.radicalsGrid}>
              {radicals.map((radical) => (
                <TouchableOpacity
                  key={radical.radical}
                  style={[styles.radicalCard, { backgroundColor: cardBgColor }]}
                  onPress={() => handleRadicalPress(radical.radical)}
                >
                  <Text style={[styles.radicalText, { color: textColor }]}>
                    {radical.radical}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
          {/* Show native ad after every 4 sections */}
          {(index + 1) % 4 === 0 && index < strokeGroups.length - 1 && (
            <AdNative variant="card" style={styles.adContainer} />
          )}
        </View>
      ))}
      <View style={{ height: 30 }} />
    </ScrollView>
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
    padding: 16,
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
    width: 48,
    height: 48,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
  },
  radicalText: {
    fontSize: 24,
  },
  adContainer: {
    marginBottom: 16,
    marginHorizontal: 0,
  },
});
