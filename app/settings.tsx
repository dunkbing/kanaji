import { useState, useEffect } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  Switch,
  Pressable,
  Linking,
  Platform,
  Alert,
  Modal,
  Share,
} from "react-native";
import { Text } from "@/components/app-text";
import { useTranslation } from "react-i18next";
import Constants from "expo-constants";
import Ionicons from "@expo/vector-icons/Ionicons";
import DateTimePicker from "@react-native-community/datetimepicker";

import { ThemedText } from "@/components/themed-text";
import { AdBanner } from "@/components/ad-banner";
import {
  useThemeColor,
  useEffectiveColorScheme,
} from "@/hooks/use-theme-color";
import { Card } from "@/components/ui";
import { useAppStore, usePurchaseStore, type ThemeMode } from "@/store";
import type { StrokeStrictness } from "@/lib/strokeEvaluator";
import {
  changeLanguage,
  supportedLanguages,
  type SupportedLanguage,
} from "@/i18n";
import { exportToFile, importFromFile } from "@/lib/backup";
import {
  DRIVE_SYNC_ENABLED,
  getLastSyncAt,
  getSyncUser,
  signInToDrive,
  signOutOfDrive,
  syncWithDrive,
} from "@/lib/drive-sync";
import {
  requestNotificationPermissions,
  scheduleDailyReminder,
  cancelDailyReminder,
  formatTime,
} from "@/lib/notifications";
import { requestReview } from "@/lib/store-review";
import { showAdPrivacyOptions } from "@/lib/ads";
import { HairlineColor } from "@/constants/theme";

function SettingRow({
  label,
  value,
  onPress,
}: {
  label: string;
  value?: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.settingRow, pressed && { opacity: 0.7 }]}
      onPress={onPress}
      disabled={!onPress}
    >
      <ThemedText>{label}</ThemedText>
      {value && <ThemedText style={styles.settingValue}>{value}</ThemedText>}
    </Pressable>
  );
}

function SettingSwitch({
  label,
  value,
  onValueChange,
}: {
  label: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
}) {
  const tintColor = useThemeColor({}, "tint");
  return (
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
}

function SocialLinkRow({
  username,
  platform,
  icon,
  onPress,
}: {
  username: string;
  platform: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  onPress: () => void;
}) {
  const tintColor = useThemeColor({}, "tint");
  return (
    <Pressable
      style={({ pressed }) => [styles.linkRow, pressed && { opacity: 0.7 }]}
      onPress={onPress}
    >
      <View style={styles.linkContent}>
        <Ionicons
          name={icon}
          size={20}
          color={tintColor}
          style={styles.linkIcon}
        />
        <Text style={[styles.linkText, { color: tintColor }]}>{username}</Text>
        <ThemedText style={styles.socialPlatform}>· {platform}</ThemedText>
      </View>
      <Ionicons name="open-outline" size={16} color={tintColor} />
    </Pressable>
  );
}

function AppLinkRow({
  name,
  description,
  onPress,
}: {
  name: string;
  description: string;
  onPress: () => void;
}) {
  const tintColor = useThemeColor({}, "tint");
  return (
    <Pressable
      style={({ pressed }) => [styles.linkRow, pressed && { opacity: 0.7 }]}
      onPress={onPress}
    >
      <View style={styles.appLinkContent}>
        <Text style={[styles.linkText, { color: tintColor }]}>{name}</Text>
        <ThemedText style={styles.appDescription}>{description}</ThemedText>
      </View>
      <Ionicons name="open-outline" size={16} color={tintColor} />
    </Pressable>
  );
}

// Android only: Google Drive sync rows for the Data Backup card
function DriveSyncRows() {
  const { t } = useTranslation();
  const tintColor = useThemeColor({}, "tint");
  const [email, setEmail] = useState(() => getSyncUser()?.user.email ?? null);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    void getLastSyncAt().then(setLastSyncAt);
  }, []);

  const sync = async (signInFirst: boolean) => {
    setIsSyncing(true);
    try {
      if (signInFirst && !(await signInToDrive())) return;
      setEmail(getSyncUser()?.user.email ?? null);
      await syncWithDrive();
      setLastSyncAt(await getLastSyncAt());
    } catch (error) {
      console.error("[settings] Drive sync error:", error);
      Alert.alert(t("settings.driveSync"), t("settings.driveSyncError"), [
        { text: "OK" },
      ]);
    } finally {
      setIsSyncing(false);
    }
  };

  const signOut = async () => {
    await signOutOfDrive();
    setEmail(null);
    setLastSyncAt(null);
  };

  const status = isSyncing
    ? t("settings.driveSyncing")
    : lastSyncAt
      ? t("settings.driveLastSynced", {
          time: new Date(lastSyncAt).toLocaleString(),
        })
      : t("settings.driveSyncDesc");

  return (
    <>
      <Pressable
        style={({ pressed }) => [
          styles.settingRow,
          pressed && { opacity: 0.7 },
        ]}
        onPress={() => void sync(!email)}
        disabled={isSyncing}
      >
        <View style={styles.settingLabelContainer}>
          <ThemedText>
            {email ? t("settings.driveSyncNow") : t("settings.driveSync")}
          </ThemedText>
          <ThemedText style={styles.settingDesc}>
            {email ? `${email}\n${status}` : status}
          </ThemedText>
        </View>
        <Ionicons
          name={email ? "sync-outline" : "logo-google"}
          size={22}
          color={tintColor}
        />
      </Pressable>
      {email && !isSyncing && (
        <SettingRow label={t("settings.driveSignOut")} onPress={signOut} />
      )}
    </>
  );
}

export default function SettingsScreen() {
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const { t } = useTranslation();
  const privacyOptionsRequired = usePurchaseStore(
    (state) => state.privacyOptionsRequired,
  );
  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");
  const colorScheme = useEffectiveColorScheme();
  const cardBgColor = useThemeColor({}, "sheetBackground");

  const {
    theme,
    language,
    soundEnabled,
    hapticsEnabled,
    notificationsEnabled,
    reminderHour,
    reminderMinute,
    newCardsPerDay,
    reviewsPerDay,
    traceNewFirst,
    strokeStrictness,
    setTheme,
    setLanguage,
    setSoundEnabled,
    setHapticsEnabled,
    setNotificationsEnabled,
    setReminderTime,
    setNewCardsPerDay,
    setReviewsPerDay,
    setTraceNewFirst,
    setStrokeStrictness,
  } = useAppStore();

  // Schedule/cancel notification when settings change
  useEffect(() => {
    if (notificationsEnabled) {
      scheduleDailyReminder(
        reminderHour,
        reminderMinute,
        t("settings.notificationTitle"),
        t("settings.notificationBody"),
      );
    }
  }, [notificationsEnabled, reminderHour, reminderMinute, t]);

  const handleLanguageChange = async (lang: SupportedLanguage) => {
    setLanguage(lang);
    await changeLanguage(lang);
  };

  const handleThemeChange = (newTheme: ThemeMode) => {
    setTheme(newTheme);
  };

  const handleExportData = async () => {
    setIsExporting(true);
    try {
      await exportToFile();
    } catch (error) {
      console.error("[settings] Export error:", error);
      Alert.alert(t("settings.exportData"), t("settings.exportError"), [
        { text: "OK" },
      ]);
    }
    setIsExporting(false);
  };

  const handleImportData = async () => {
    Alert.alert(t("settings.importData"), t("settings.importWarning"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.continue"),
        onPress: async () => {
          setIsImporting(true);
          try {
            const success = await importFromFile();
            if (success) {
              Alert.alert(
                t("settings.importData"),
                t("settings.importSuccess"),
                [{ text: "OK" }],
              );
            }
          } catch (error) {
            console.error("[settings] Import error:", error);
            Alert.alert(t("settings.importData"), t("settings.importError"), [
              { text: "OK" },
            ]);
          }
          setIsImporting(false);
        },
      },
    ]);
  };

  const handleNotificationsChange = async (enabled: boolean) => {
    if (enabled) {
      const granted = await requestNotificationPermissions();
      if (!granted) {
        Alert.alert(
          t("settings.notifications"),
          t("settings.notificationPermissionDenied"),
          [{ text: "OK" }],
        );
        return;
      }

      setNotificationsEnabled(true);
      await scheduleDailyReminder(
        reminderHour,
        reminderMinute,
        t("settings.notificationTitle"),
        t("settings.notificationBody"),
      );
    } else {
      setNotificationsEnabled(false);
      await cancelDailyReminder();
    }
  };

  const handleTimeChange = async (
    _event: unknown,
    selectedDate: Date | undefined,
  ) => {
    if (Platform.OS === "android") {
      setShowTimePicker(false);
    }

    if (selectedDate) {
      const hour = selectedDate.getHours();
      const minute = selectedDate.getMinutes();
      setReminderTime(hour, minute);

      if (notificationsEnabled) {
        await scheduleDailyReminder(
          hour,
          minute,
          t("settings.notificationTitle"),
          t("settings.notificationBody"),
        );
      }
    }
  };

  return (
    <View style={[styles.container, { backgroundColor }]}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
      >
        {/* Language Settings */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("settings.language")}
          </ThemedText>
          <Card variant="outlined">
            {(Object.keys(supportedLanguages) as SupportedLanguage[]).map(
              (lang) => (
                <Pressable
                  key={lang}
                  style={({ pressed }) => [
                    styles.settingRow,
                    language === lang && { backgroundColor: `${tintColor}20` },
                    pressed && { opacity: 0.7 },
                  ]}
                  onPress={() => handleLanguageChange(lang)}
                >
                  <ThemedText>{supportedLanguages[lang].nativeName}</ThemedText>
                  {language === lang && (
                    <Text style={[styles.checkmark, { color: tintColor }]}>
                      ✓
                    </Text>
                  )}
                </Pressable>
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
              <Pressable
                key={themeOption}
                style={({ pressed }) => [
                  styles.settingRow,
                  theme === themeOption && {
                    backgroundColor: `${tintColor}20`,
                  },
                  pressed && { opacity: 0.7 },
                ]}
                onPress={() => handleThemeChange(themeOption)}
              >
                <ThemedText>{t(`settings.${themeOption}`)}</ThemedText>
                {theme === themeOption && (
                  <Text style={[styles.checkmark, { color: tintColor }]}>
                    ✓
                  </Text>
                )}
              </Pressable>
            ))}
          </Card>
        </View>

        {/* Daily Goals */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("settings.dailyGoal")}
          </ThemedText>
          <Card variant="outlined">
            <View style={styles.settingLabel}>
              <ThemedText>{t("settings.newCardsPerDay")}</ThemedText>
            </View>
            <View style={styles.optionsRow}>
              {[5, 10, 20, 30, 50].map((value) => (
                <Pressable
                  key={value}
                  style={({ pressed }) => [
                    styles.optionButton,
                    { borderColor: tintColor },
                    newCardsPerDay === value && {
                      backgroundColor: tintColor,
                    },
                    pressed && { opacity: 0.7 },
                  ]}
                  onPress={() => setNewCardsPerDay(value)}
                >
                  <Text
                    style={[
                      styles.optionText,
                      {
                        color: newCardsPerDay === value ? "#FFFFFF" : tintColor,
                      },
                    ]}
                  >
                    {value}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.settingLabel}>
              <ThemedText>{t("settings.reviewsPerDay")}</ThemedText>
            </View>
            <View style={styles.optionsRow}>
              {[50, 100, 150, 200, 300].map((value) => (
                <Pressable
                  key={value}
                  style={({ pressed }) => [
                    styles.optionButton,
                    { borderColor: tintColor },
                    reviewsPerDay === value && {
                      backgroundColor: tintColor,
                    },
                    pressed && { opacity: 0.7 },
                  ]}
                  onPress={() => setReviewsPerDay(value)}
                >
                  <Text
                    style={[
                      styles.optionText,
                      {
                        color: reviewsPerDay === value ? "#FFFFFF" : tintColor,
                      },
                    ]}
                  >
                    {value}
                  </Text>
                </Pressable>
              ))}
            </View>
          </Card>
        </View>

        {/* Writing Practice */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("settings.writingPractice")}
          </ThemedText>
          <Card variant="outlined">
            <View style={styles.settingRow}>
              <View style={styles.settingLabelContainer}>
                <ThemedText>{t("settings.traceNewFirst")}</ThemedText>
                <ThemedText style={styles.settingDesc}>
                  {t("settings.traceNewFirstDesc")}
                </ThemedText>
              </View>
              <Switch
                value={traceNewFirst}
                onValueChange={setTraceNewFirst}
                trackColor={{ false: "#767577", true: tintColor }}
                thumbColor="#FFFFFF"
              />
            </View>
            <View style={[styles.settingLabel, { paddingTop: 14 }]}>
              <ThemedText>{t("settings.strokeStrictness")}</ThemedText>
              <ThemedText style={styles.settingDesc}>
                {t("settings.strokeStrictnessDesc")}
              </ThemedText>
            </View>
            <View style={styles.optionsRow}>
              {(["lenient", "normal", "strict"] as StrokeStrictness[]).map(
                (value) => (
                  <Pressable
                    key={value}
                    style={({ pressed }) => [
                      styles.optionButton,
                      { borderColor: tintColor },
                      strokeStrictness === value && {
                        backgroundColor: tintColor,
                      },
                      pressed && { opacity: 0.7 },
                    ]}
                    onPress={() => setStrokeStrictness(value)}
                  >
                    <Text
                      style={[
                        styles.optionText,
                        {
                          color:
                            strokeStrictness === value ? "#FFFFFF" : tintColor,
                        },
                      ]}
                    >
                      {t(`settings.strictness_${value}`)}
                    </Text>
                  </Pressable>
                ),
              )}
            </View>
          </Card>
        </View>

        {/* Notifications */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("settings.notifications")}
          </ThemedText>
          <Card variant="outlined">
            <View style={styles.settingRow}>
              <View style={styles.settingLabelContainer}>
                <ThemedText>{t("settings.notifications")}</ThemedText>
                <ThemedText style={styles.settingDesc}>
                  {t("settings.notificationsDesc")}
                </ThemedText>
              </View>
              <Switch
                value={notificationsEnabled}
                onValueChange={handleNotificationsChange}
                trackColor={{ false: "#767577", true: tintColor }}
                thumbColor="#FFFFFF"
              />
            </View>
            {notificationsEnabled && (
              <Pressable
                style={({ pressed }) => [
                  styles.settingRow,
                  pressed && { opacity: 0.7 },
                ]}
                onPress={() => setShowTimePicker(true)}
              >
                <ThemedText>{t("settings.reminderTime")}</ThemedText>
                <ThemedText style={[styles.settingValue, { color: tintColor }]}>
                  {formatTime(reminderHour, reminderMinute)}
                </ThemedText>
              </Pressable>
            )}
          </Card>
        </View>

        {/* Time Picker Modal for iOS */}
        {Platform.OS === "ios" && (
          <Modal
            supportedOrientations={["portrait", "landscape"]}
            visible={showTimePicker}
            transparent
            animationType="slide"
            onRequestClose={() => setShowTimePicker(false)}
          >
            <View style={styles.pickerModalOverlay}>
              <View
                style={[
                  styles.pickerModalContent,
                  { backgroundColor: cardBgColor },
                ]}
              >
                <View
                  style={[
                    styles.pickerModalHeader,
                    {
                      borderBottomColor: HairlineColor,
                    },
                  ]}
                >
                  <Pressable
                    style={({ pressed }) => [pressed && { opacity: 0.7 }]}
                    onPress={() => setShowTimePicker(false)}
                  >
                    <Text
                      style={[styles.pickerModalButton, { color: tintColor }]}
                    >
                      {t("common.done")}
                    </Text>
                  </Pressable>
                </View>
                <DateTimePicker
                  value={new Date(2024, 0, 1, reminderHour, reminderMinute)}
                  mode="time"
                  display="spinner"
                  onChange={handleTimeChange}
                  themeVariant={colorScheme}
                  accentColor={tintColor}
                />
              </View>
            </View>
          </Modal>
        )}

        {/* Time Picker for Android */}
        {Platform.OS === "android" && showTimePicker && (
          <DateTimePicker
            value={new Date(2024, 0, 1, reminderHour, reminderMinute)}
            mode="time"
            display="default"
            onChange={handleTimeChange}
            themeVariant={colorScheme}
            accentColor={tintColor}
          />
        )}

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
                <View style={styles.settingLabelContainer}>
                  <View style={styles.labelWithBadge}>
                    <ThemedText style={{ opacity: 0.5 }}>
                      {t("settings.iCloudSync")}
                    </ThemedText>
                    <View style={styles.experimentalBadge}>
                      <Text style={styles.experimentalText}>
                        {t("settings.comingSoon")}
                      </Text>
                    </View>
                  </View>
                  <ThemedText style={[styles.settingDesc, { opacity: 0.5 }]}>
                    {t("settings.iCloudSyncDesc")}
                  </ThemedText>
                </View>
                <Switch
                  value={false}
                  onValueChange={() => {}}
                  trackColor={{ false: "#767577", true: tintColor }}
                  thumbColor="#FFFFFF"
                  disabled={true}
                />
              </View>
            )}
          </Card>
        </View>

        {/* Data Backup */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("settings.dataBackup")}
          </ThemedText>
          <Card variant="outlined">
            <Pressable
              style={({ pressed }) => [
                styles.settingRow,
                pressed && { opacity: 0.7 },
              ]}
              onPress={handleExportData}
              disabled={isExporting}
            >
              <View style={styles.settingLabelContainer}>
                <ThemedText>{t("settings.exportData")}</ThemedText>
                <ThemedText style={styles.settingDesc}>
                  {isExporting
                    ? t("settings.exporting")
                    : t("settings.exportDesc")}
                </ThemedText>
              </View>
              <Ionicons name="download-outline" size={22} color={tintColor} />
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.settingRow,
                pressed && { opacity: 0.7 },
              ]}
              onPress={handleImportData}
              disabled={isImporting}
            >
              <View style={styles.settingLabelContainer}>
                <ThemedText>{t("settings.importData")}</ThemedText>
                <ThemedText style={styles.settingDesc}>
                  {isImporting
                    ? t("settings.importing")
                    : t("settings.importDesc")}
                </ThemedText>
              </View>
              <Ionicons name="push-outline" size={22} color={tintColor} />
            </Pressable>
            {DRIVE_SYNC_ENABLED && Platform.OS === "android" && (
              <DriveSyncRows />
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
            <SettingRow
              label={t("settings.shareApp")}
              onPress={() => {
                const appUrl =
                  Platform.OS === "ios"
                    ? "https://apps.apple.com/app/id6746691565"
                    : "https://play.google.com/store/apps/details?id=kanaji.db99.dev";
                Share.share({
                  message: appUrl,
                });
              }}
            />
            <SettingRow label={t("settings.rateApp")} onPress={requestReview} />
            {privacyOptionsRequired && (
              <SettingRow
                label={t("settings.privacyChoices")}
                onPress={() => void showAdPrivacyOptions()}
              />
            )}
            {/* Stroke order data (also used for draw-to-search) is KanjiVG,
                CC BY-SA 3.0, by Ulrich Apel */}
            <SettingRow
              label={t("settings.strokeDataCredit")}
              onPress={() => Linking.openURL("https://kanjivg.tagaini.net")}
            />
          </Card>
        </View>

        {/* Social Links */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("settings.followMe")}
          </ThemedText>
          <Card variant="outlined">
            <SocialLinkRow
              username="@dunkbing"
              platform="GitHub"
              icon="logo-github"
              onPress={() => Linking.openURL("https://github.com/dunkbing")}
            />
            <SocialLinkRow
              username="@dunkbing"
              platform="Instagram"
              icon="logo-instagram"
              onPress={() => Linking.openURL("https://instagram.com/dunkbingg")}
            />
          </Card>
        </View>

        {/* Other Apps */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t("settings.otherApps")}
          </ThemedText>
          <Card variant="outlined">
            <AppLinkRow
              name="Tikim"
              description={t("settings.tikimDesc")}
              onPress={() =>
                Linking.openURL(
                  "https://apps.apple.com/app/apple-store/id6727017255?pt=127348166&ct=kanaji&mt=8",
                )
              }
            />
            <AppLinkRow
              name="KeyStaff"
              description={t("settings.keystaffDesc")}
              onPress={() =>
                Linking.openURL(
                  "https://apps.apple.com/app/apple-store/id6753950371?ct=kanaji&mt=8",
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
    borderBottomColor: HairlineColor,
  },
  settingLabel: {
    paddingBottom: 10,
    paddingHorizontal: 16,
  },
  settingValue: {
    opacity: 0.7,
  },
  settingDesc: {
    fontSize: 12,
    opacity: 0.6,
    marginTop: 4,
  },
  checkmark: {
    fontSize: 18,
    fontWeight: "bold",
  },
  optionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  optionButton: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  optionText: {
    fontSize: 14,
    fontWeight: "600",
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
  linkRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: HairlineColor,
  },
  linkContent: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },
  linkIcon: {
    marginRight: 12,
  },
  linkText: {
    fontSize: 16,
    fontWeight: "500",
  },
  socialPlatform: {
    fontSize: 14,
    opacity: 0.6,
    marginLeft: 6,
  },
  appLinkContent: {
    flex: 1,
  },
  appDescription: {
    fontSize: 12,
    opacity: 0.6,
    marginTop: 2,
  },
  settingLabelContainer: {
    flex: 1,
  },
  pickerModalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "flex-end",
  },
  pickerModalContent: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingBottom: 34,
  },
  pickerModalHeader: {
    flexDirection: "row",
    justifyContent: "flex-end",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: HairlineColor,
  },
  pickerModalButton: {
    fontSize: 17,
    fontWeight: "600",
  },
  labelWithBadge: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    rowGap: 4,
  },
  experimentalBadge: {
    backgroundColor: "#F59E0B",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  experimentalText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "600",
  },
});
