import { useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";

import { BugReportModal } from "@/components/bug-report-modal";
import { ThemedText } from "@/components/themed-text";
import { hasL10nTables } from "@/db/repositories/local-meanings";
import { useThemeColor } from "@/hooks/use-theme-color";

// "Report a translation problem" under a kanji or word, only in the languages
// whose meanings are machine-translated (db/l10n-languages.ts)
export function ReportTranslationLink({ subject }: { subject: string }) {
  const { t, i18n } = useTranslation();
  const mutedColor = useThemeColor({}, "muted");
  const [open, setOpen] = useState(false);
  if (!hasL10nTables(i18n.language)) return null;

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}
        accessibilityRole="button"
      >
        <ThemedText style={[styles.text, { color: mutedColor }]}>
          {t("bugReport.reportTranslation")}
        </ThemedText>
      </Pressable>
      <BugReportModal
        visible={open}
        onClose={() => setOpen(false)}
        translation={subject}
      />
    </>
  );
}

const styles = StyleSheet.create({
  link: {
    alignSelf: "center",
    paddingVertical: 12,
  },
  text: {
    fontSize: 14,
    textDecorationLine: "underline",
  },
});
