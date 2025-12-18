import { useState } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  Switch,
  TouchableOpacity,
  Text,
  Linking,
  Platform,
  Alert,
} from "react-native";
import { useTranslation } from "react-i18next";
import Constants from "expo-constants";

import { ThemedText } from "@/components/themed-text";
import { AdBanner } from "@/components/ad-banner";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Card } from "@/components/ui";
import { useAppStore, type ThemeMode } from "@/store";
import {
  changeLanguage,
  supportedLanguages,
  type SupportedLanguage,
} from "@/i18n";
import { performFullSync, isICloudSyncAvailable } from "@/lib/icloud-sync";

export default function SettingsScreen() {
  const [isSyncing, setIsSyncing] = useState(false);
  const { t } = useTranslation();
  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");

  const {
    theme,
    language,
    soundEnabled,
    hapticsEnabled,
    iCloudSyncEnabled,
    newCardsPerDay,
    reviewsPerDay,
    setTheme,
    setLanguage,
    setSoundEnabled,
    setHapticsEnabled,
    setICloudSyncEnabled,
  } = useAppStore();

  const handleLanguageChange = async (lang: SupportedLanguage) => {
    setLanguage(lang);
    await changeLanguage(lang);
  };

  const handleThemeChange = (newTheme: ThemeMode) => {
    setTheme(newTheme);
  };

  const handleICloudSyncChange = async (enabled: boolean) => {
    if (enabled) {
      // Check if iCloud is available
      const available = await isICloudSyncAvailable();
      if (!available) {
        Alert.alert(
          t("settings.iCloudSync"),
          "iCloud is not available. Please make sure you are signed in to iCloud in Settings.",
          [{ text: "OK" }],
        );
        return;
      }

      setICloudSyncEnabled(true);
      setIsSyncing(true);

      try {
        const success = await performFullSync();
        if (success) {
          Alert.alert(
            t("settings.iCloudSync"),
            "Your data has been synced with iCloud.",
            [{ text: "OK" }],
          );
        }
      } catch (error) {
        console.error("[settings] iCloud sync error:", error);
        Alert.alert(
          t("settings.iCloudSync"),
          "Failed to sync with iCloud. Please try again later.",
          [{ text: "OK" }],
        );
      } finally {
        setIsSyncing(false);
      }
    } else {
      setICloudSyncEnabled(false);
    }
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
    <View style={[styles.container, { backgroundColor }]}>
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
            {Platform.OS === "ios" && (
              <View style={styles.settingRow}>
                <View>
                  <ThemedText>{t("settings.iCloudSync")}</ThemedText>
                  <ThemedText style={styles.settingDesc}>
                    {isSyncing ? "Syncing..." : t("settings.iCloudSyncDesc")}
                  </ThemedText>
                </View>
                <Switch
                  value={iCloudSyncEnabled}
                  onValueChange={handleICloudSyncChange}
                  trackColor={{ false: "#767577", true: tintColor }}
                  thumbColor="#FFFFFF"
                  disabled={isSyncing}
                />
              </View>
            )}
          </Card>
        </View>

        {/* About */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("settings.about")}
          </ThemedText>
          <Card variant="outlined">
            <SettingRow
              label={t("settings.version")}
              value={`${Constants.expoConfig?.version ?? "1.0.0"} (${
                Platform.OS === "ios"
                  ? (Constants.expoConfig?.ios?.buildNumber ?? "1")
                  : (Constants.expoConfig?.android?.versionCode ?? "1")
              })`}
            />
            <SettingRow label={t("settings.feedback")} onPress={() => {}} />
            <SettingRow
              label={t("settings.rateApp")}
              onPress={() => {
                if (Platform.OS === "ios") {
                  Linking.openURL(
                    "https://apps.apple.com/app/id6746691565?action=write-review",
                  );
                }
              }}
            />
          </Card>
        </View>

        {/* Social Links */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("settings.followMe")}
          </ThemedText>
          <Card variant="outlined">
            <SettingRow
              label="GitHub"
              value="@dunkbing"
              onPress={() => Linking.openURL("https://github.com/dunkbing")}
            />
            <SettingRow
              label="Instagram"
              value="@dunkbing"
              onPress={() => Linking.openURL("https://instagram.com/dunkbing")}
            />
          </Card>
        </View>

        {/* Other Apps */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("settings.otherApps")}
          </ThemedText>
          <Card variant="outlined">
            <SettingRow
              label="Tikim"
              value={t("settings.tikimDesc")}
              onPress={() =>
                Linking.openURL(
                  "https://apps.apple.com/app/id6727017255?pt=127348166&ct=kanaji&mt=8",
                )
              }
            />
            <SettingRow
              label="KeyStaff"
              value={t("settings.keystaffDesc")}
              onPress={() =>
                Linking.openURL(
                  "https://apps.apple.com/app/keystaff/id6753950371?ct=kanaji&mt=8",
                )
              }
            />
          </Card>
        </View>

        {/* Banner Ad */}
        <AdBanner style={styles.adBanner} />
      </ScrollView>
    </View>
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
  settingDesc: {
    fontSize: 12,
    opacity: 0.6,
    marginTop: 2,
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
  adBanner: {
    marginTop: 16,
  },
});
