import {
  StyleSheet,
  ScrollView,
  View,
  Switch,
  TouchableOpacity,
  Text,
} from "react-native";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Card } from "@/components/ui";
import { useAppStore, type ThemeMode } from "@/store";
import {
  changeLanguage,
  supportedLanguages,
  type SupportedLanguage,
} from "@/i18n";

export default function SettingsScreen() {
  const { t } = useTranslation();
  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");

  const {
    theme,
    language,
    soundEnabled,
    hapticsEnabled,
    newCardsPerDay,
    reviewsPerDay,
    setTheme,
    setLanguage,
    setSoundEnabled,
    setHapticsEnabled,
  } = useAppStore();

  const handleLanguageChange = async (lang: SupportedLanguage) => {
    setLanguage(lang);
    await changeLanguage(lang);
  };

  const handleThemeChange = (newTheme: ThemeMode) => {
    setTheme(newTheme);
  };

  const SettingRow = ({
    label,
    value,
    onPress,
  }: {
    label: string;
    value?: string;
    onPress?: () => void;
  }) => (
    <TouchableOpacity
      style={styles.settingRow}
      onPress={onPress}
      disabled={!onPress}
    >
      <ThemedText>{label}</ThemedText>
      {value && <ThemedText style={styles.settingValue}>{value}</ThemedText>}
    </TouchableOpacity>
  );

  const SettingSwitch = ({
    label,
    value,
    onValueChange,
  }: {
    label: string;
    value: boolean;
    onValueChange: (value: boolean) => void;
  }) => (
    <View style={styles.settingRow}>
      <ThemedText>{label}</ThemedText>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: "#767577", true: tintColor }}
        thumbColor="#FFFFFF"
      />
    </View>
  );

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor }]}
      edges={["top"]}
    >
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
      >
        {/* Language Settings */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("settings.language")}
          </ThemedText>
          <Card variant="outlined">
            {(Object.keys(supportedLanguages) as SupportedLanguage[]).map(
              (lang) => (
                <TouchableOpacity
                  key={lang}
                  style={[
                    styles.settingRow,
                    language === lang && { backgroundColor: `${tintColor}20` },
                  ]}
                  onPress={() => handleLanguageChange(lang)}
                >
                  <ThemedText>{supportedLanguages[lang].nativeName}</ThemedText>
                  {language === lang && (
                    <Text style={[styles.checkmark, { color: tintColor }]}>
                      ✓
                    </Text>
                  )}
                </TouchableOpacity>
              ),
            )}
          </Card>
        </View>

        {/* Theme Settings */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("settings.theme")}
          </ThemedText>
          <Card variant="outlined">
            {(["system", "light", "dark"] as ThemeMode[]).map((themeOption) => (
              <TouchableOpacity
                key={themeOption}
                style={[
                  styles.settingRow,
                  theme === themeOption && {
                    backgroundColor: `${tintColor}20`,
                  },
                ]}
                onPress={() => handleThemeChange(themeOption)}
              >
                <ThemedText>{t(`settings.${themeOption}`)}</ThemedText>
                {theme === themeOption && (
                  <Text style={[styles.checkmark, { color: tintColor }]}>
                    ✓
                  </Text>
                )}
              </TouchableOpacity>
            ))}
          </Card>
        </View>

        {/* Daily Goals */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("settings.dailyGoal")}
          </ThemedText>
          <Card variant="outlined">
            <SettingRow
              label={t("settings.newCardsPerDay")}
              value={`${newCardsPerDay}`}
            />
            <SettingRow
              label={t("settings.reviewsPerDay")}
              value={`${reviewsPerDay}`}
            />
          </Card>
        </View>

        {/* Preferences */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            Preferences
          </ThemedText>
          <Card variant="outlined">
            <SettingSwitch
              label={t("settings.sound")}
              value={soundEnabled}
              onValueChange={setSoundEnabled}
            />
            <SettingSwitch
              label={t("settings.haptics")}
              value={hapticsEnabled}
              onValueChange={setHapticsEnabled}
            />
          </Card>
        </View>

        {/* Data Management */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("settings.backup")}
          </ThemedText>
          <Card variant="outlined">
            <SettingRow label={t("settings.exportData")} onPress={() => {}} />
            <SettingRow label={t("settings.importData")} onPress={() => {}} />
            <TouchableOpacity style={[styles.settingRow, styles.dangerRow]}>
              <Text style={styles.dangerText}>
                {t("settings.resetProgress")}
              </Text>
            </TouchableOpacity>
          </Card>
        </View>

        {/* About */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("settings.about")}
          </ThemedText>
          <Card variant="outlined">
            <SettingRow label={t("settings.version")} value="1.0.0" />
            <SettingRow label={t("settings.feedback")} onPress={() => {}} />
            <SettingRow label={t("settings.rateApp")} onPress={() => {}} />
          </Card>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 100,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    marginBottom: 12,
  },
  settingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E5E7EB",
  },
  settingValue: {
    opacity: 0.7,
  },
  checkmark: {
    fontSize: 18,
    fontWeight: "bold",
  },
  dangerRow: {
    borderBottomWidth: 0,
  },
  dangerText: {
    color: "#EF4444",
  },
});
