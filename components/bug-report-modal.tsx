import { useState } from "react";
import {
  StyleSheet,
  View,
  Modal,
  Alert,
  Platform,
  KeyboardAvoidingView,
  Pressable,
  Linking,
  ScrollView,
} from "react-native";
import { TextInput } from "@/components/app-text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import Constants from "expo-constants";
import * as Device from "expo-device";
import Ionicons from "@expo/vector-icons/Ionicons";

import { ThemedText } from "@/components/themed-text";
import { useThemeColor } from "@/hooks/use-theme-color";
import { Button } from "@/components/ui";

const GITHUB_OWNER = "dunkbing";
const GITHUB_REPO = "kanaji";
const GITHUB_TOKEN = process.env.EXPO_PUBLIC_GITHUB_TOKEN ?? "";

interface BugReportModalProps {
  visible: boolean;
  onClose: () => void;
  // What a translation report is about (a kanji or word); unset = bug report
  translation?: string;
}

export function BugReportModal({
  visible,
  onClose,
  translation,
}: BugReportModalProps) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");
  const placeholderColor = useThemeColor({}, "placeholder");
  const cardBgColor = useThemeColor({}, "cardBackground");

  const translationTitle =
    translation !== undefined
      ? `Translation (${i18n.language}): ${translation}`
      : "";
  const [title, setTitle] = useState(translationTitle);
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const appVersion = Constants.expoConfig?.version ?? "unknown";
  const deviceType =
    Device.deviceType === Device.DeviceType.PHONE
      ? "Phone"
      : Device.deviceType === Device.DeviceType.TABLET
        ? "Tablet"
        : Device.deviceType === Device.DeviceType.DESKTOP
          ? "Desktop"
          : "Unknown";
  const deviceInfo = `\n\n---\nDevice Info:\n- Device: ${Device.modelName ?? "unknown"}\n- OS: ${Device.osName} ${Device.osVersion}\n- Real Device: ${Device.isDevice ? "Yes" : "No"}\n- Type: ${deviceType}\n- App Version: ${appVersion}`;

  const handleClose = () => {
    setTitle(translationTitle);
    setDescription("");
    onClose();
  };

  const handleSubmit = async () => {
    if (!title.trim()) {
      Alert.alert(t("common.error"), t("bugReport.titleRequired"));
      return;
    }

    if (!GITHUB_TOKEN) {
      // Fallback to opening GitHub issue page in browser
      const issueUrl = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(description)}`;
      await Linking.openURL(issueUrl);
      handleClose();
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch(
        `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/issues`,
        {
          method: "POST",
          headers: {
            Accept: "application/vnd.github+json",
            Authorization: `Bearer ${GITHUB_TOKEN}`,
            "X-GitHub-Api-Version": "2022-11-28",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            title,
            body: description + deviceInfo,
            labels: [
              translation !== undefined ? "translation" : "bug",
              "user-reported",
            ],
          }),
        },
      );

      if (response.ok) {
        Alert.alert(t("bugReport.success"), t("bugReport.successMessage"));
        handleClose();
      } else {
        const errorData = await response.json();
        console.error("GitHub API error:", errorData);
        Alert.alert(t("common.error"), t("bugReport.failedMessage"));
      }
    } catch (error) {
      console.error("Bug report submission error:", error);
      Alert.alert(t("common.error"), t("bugReport.failedMessage"));
    }
    setSubmitting(false);
  };

  return (
    <Modal
      supportedOrientations={["portrait", "landscape"]}
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={[
          styles.container,
          {
            backgroundColor,
            paddingTop: Platform.OS === "ios" ? 0 : insets.top,
          },
        ]}
      >
        <View style={styles.header}>
          <Pressable
            onPress={handleClose}
            style={({ pressed }) => [pressed && { opacity: 0.7 }]}
          >
            <ThemedText style={[styles.cancelButton, { color: tintColor }]}>
              {t("common.cancel")}
            </ThemedText>
          </Pressable>
          <ThemedText type="subtitle">
            {translation !== undefined
              ? t("bugReport.translationTitle")
              : t("bugReport.title")}
          </ThemedText>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView style={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.inputGroup}>
            <ThemedText style={styles.inputLabel}>
              {t("bugReport.issueTitle")}
            </ThemedText>
            <TextInput
              style={[
                styles.textInput,
                { backgroundColor: cardBgColor, color: tintColor },
              ]}
              value={title}
              onChangeText={setTitle}
              placeholder={t("bugReport.issueTitlePlaceholder")}
              placeholderTextColor={placeholderColor}
              autoFocus
            />
          </View>

          <View style={styles.inputGroup}>
            <ThemedText style={styles.inputLabel}>
              {t("bugReport.description")}
            </ThemedText>
            <TextInput
              style={[
                styles.textInput,
                styles.textArea,
                { backgroundColor: cardBgColor, color: tintColor },
              ]}
              value={description}
              onChangeText={setDescription}
              placeholder={t("bugReport.descriptionPlaceholder")}
              placeholderTextColor={placeholderColor}
              multiline
              numberOfLines={6}
              textAlignVertical="top"
            />
          </View>

          {/*<Pressable
            onPress={() =>
              Linking.openURL(
                `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/issues`,
              )
            }
            style={({ pressed }) => [styles.githubLink, pressed && { opacity: 0.7 }]}
          >
            <ThemedText style={[styles.githubLinkText, { color: tintColor }]}>
              View existing issues →
            </ThemedText>
          </Pressable>*/}

          {/* SNS Contact Section */}
          <View style={styles.snsSection}>
            <ThemedText style={styles.snsTitle}>
              {t("bugReport.chatWithMe")}
            </ThemedText>
            <View style={styles.snsButtons}>
              <Pressable
                style={({ pressed }) => [
                  styles.snsButton,
                  { backgroundColor: "#EA4335" },
                  pressed && { opacity: 0.7 },
                ]}
                onPress={() =>
                  Linking.openURL(
                    `mailto:bing@db99.dev?subject=${encodeURIComponent("[Kanaji] Bug Report")}&body=${encodeURIComponent(deviceInfo)}`,
                  )
                }
              >
                <Ionicons name="mail" size={20} color="#FFFFFF" />
                <ThemedText style={styles.snsButtonText}>Email</ThemedText>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.snsButton,
                  { backgroundColor: "#25D366" },
                  pressed && { opacity: 0.7 },
                ]}
                onPress={() => Linking.openURL("https://wa.me/84393631923")}
              >
                <Ionicons name="logo-whatsapp" size={20} color="#FFFFFF" />
                <ThemedText style={styles.snsButtonText}>WhatsApp</ThemedText>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.snsButton,
                  { backgroundColor: "#24292F" },
                  pressed && { opacity: 0.7 },
                ]}
                onPress={() =>
                  Linking.openURL(
                    `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`,
                  )
                }
              >
                <Ionicons name="logo-github" size={20} color="#FFFFFF" />
                <ThemedText style={styles.snsButtonText}>GitHub</ThemedText>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.snsButton,
                  { backgroundColor: "#E4405F" },
                  pressed && { opacity: 0.7 },
                ]}
                onPress={() =>
                  Linking.openURL("https://instagram.com/dunkbingg")
                }
              >
                <Ionicons name="logo-instagram" size={20} color="#FFFFFF" />
                <ThemedText style={styles.snsButtonText}>Instagram</ThemedText>
              </Pressable>
            </View>
          </View>

          <Button
            title={submitting ? t("common.loading") : t("bugReport.submit")}
            onPress={handleSubmit}
            variant="primary"
            size="large"
            disabled={submitting}
            style={styles.submitButton}
          />
        </ScrollView>
      </KeyboardAvoidingView>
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
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(128, 128, 128, 0.2)",
  },
  headerSpacer: {
    width: 60,
  },
  cancelButton: {
    fontSize: 16,
  },
  content: {
    flex: 1,
    padding: 16,
  },
  inputGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: "500",
    marginBottom: 8,
  },
  textInput: {
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
  },
  textArea: {
    minHeight: 120,
    paddingTop: 12,
  },
  note: {
    fontSize: 12,
    opacity: 0.6,
    marginTop: 8,
    lineHeight: 18,
  },
  githubLink: {
    marginTop: 16,
    alignItems: "center",
  },
  githubLinkText: {
    fontSize: 14,
    fontWeight: "500",
  },
  submitButton: {
    marginTop: 24,
  },
  snsSection: {
    marginTop: 24,
    alignItems: "center",
  },
  snsTitle: {
    fontSize: 14,
    fontWeight: "500",
    marginBottom: 12,
  },
  snsButtons: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  snsButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    gap: 8,
  },
  snsButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
});
