import {
  Modal,
  StyleSheet,
  View,
  ScrollView,
  Pressable,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/components/themed-text";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Button } from "@/components/ui";

interface ChangelogEntry {
  version: string;
  date: string;
  changes: string[];
}

const CHANGELOG: ChangelogEntry[] = [
  {
    version: "1.2.3",
    date: "2026-01-11",
    changes: ["Added 50 default minna kanji decks"],
  },
  {
    version: "1.2.0",
    date: "2026-01-09",
    changes: ["Improved srs algorithm"],
  },
  {
    version: "1.1.9",
    date: "2026-01-07",
    changes: [
      "Added vocabulary search with Kanji/Vocab toggle",
      "Improved search performance",
      "Added clear button for search input",
      "Search now respects app language for meanings",
    ],
  },
  {
    version: "1.1.8",
    date: "2026-01-06",
    changes: [
      "Added iOS widget for quick access",
      "Added pull-to-refresh on practice screen",
      "Added plus button to add words to deck from kanji detail",
      "Fixed Android crash with WidgetDataSync module",
    ],
  },
  {
    version: "1.1.7",
    date: "2026-01-05",
    changes: [
      "Added vocabulary practice modes (reading, writing, flashcard)",
      "Added vocab decks support",
      "Improved SRS algorithm accuracy",
    ],
  },
  {
    version: "1.1.6",
    date: "2026-01-01",
    changes: [
      "Added Today's Plan feature on home screen",
      "Added Quick Cram for mastered items review",
      "Added yearly activity chart (GitHub-style)",
      "Performance improvements",
    ],
  },
  {
    version: "1.1.5",
    date: "2025-12-28",
    changes: [
      "Added furigana display for words",
      "Added Vietnamese translations",
      "Bug fixes and stability improvements",
    ],
  },
];

interface ChangelogModalProps {
  visible: boolean;
  onClose: () => void;
}

export function ChangelogModal({ visible, onClose }: ChangelogModalProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");
  const cardBgColor = useThemeColor({}, "cardBackground");
  const borderColor = useThemeColor({}, "divider");

  return (
    <Modal
      supportedOrientations={["portrait", "landscape"]}
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.container,
          {
            backgroundColor,
            paddingTop: Platform.OS === "android" ? insets.top : 0,
          },
        ]}
      >
        <View style={[styles.header, { borderBottomColor: borderColor }]}>
          <ThemedText type="title" style={styles.title}>
            {t("settings.changelog")}
          </ThemedText>
          <Pressable
            onPress={onClose}
            style={({ pressed }) => [
              styles.closeButton,
              pressed && { opacity: 0.7 },
            ]}
          >
            <ThemedText style={[styles.closeText, { color: tintColor }]}>
              {t("common.close")}
            </ThemedText>
          </Pressable>
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.content}
        >
          {CHANGELOG.map((entry, index) => (
            <View
              key={entry.version}
              style={[
                styles.entryCard,
                { backgroundColor: cardBgColor },
                index === 0 && { borderColor: tintColor, borderWidth: 1 },
              ]}
            >
              <View style={styles.entryHeader}>
                <ThemedText type="subtitle" style={styles.version}>
                  v{entry.version}
                </ThemedText>
                <ThemedText style={styles.date}>{entry.date}</ThemedText>
              </View>
              <View style={styles.changesList}>
                {entry.changes.map((change, changeIndex) => (
                  <View
                    key={`${entry.version}-${changeIndex}`}
                    style={styles.changeItem}
                  >
                    <ThemedText style={[styles.bullet, { color: tintColor }]}>
                      •
                    </ThemedText>
                    <ThemedText style={styles.changeText}>{change}</ThemedText>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </ScrollView>

        <View style={[styles.footer, { borderTopColor: borderColor }]}>
          <Button
            title={t("common.close")}
            onPress={onClose}
            variant="primary"
            size="medium"
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: {
    fontSize: 24,
  },
  closeButton: {
    padding: 8,
  },
  closeText: {
    fontSize: 16,
    fontWeight: "500",
  },
  scrollView: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  entryCard: {
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  entryHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  version: {
    fontSize: 18,
  },
  date: {
    fontSize: 13,
    opacity: 0.6,
  },
  changesList: {
    gap: 8,
  },
  changeItem: {
    flexDirection: "row",
    gap: 8,
  },
  bullet: {
    fontSize: 14,
    fontWeight: "bold",
  },
  changeText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
  footer: {
    padding: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
