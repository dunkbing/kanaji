import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";

import { TextInput } from "@/components/app-text";
import { ThemedText } from "@/components/themed-text";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { userStore, useUserDataVersion } from "@/db/user-store";
import { useThemeColor } from "@/hooks/use-theme-color";

// Keys match fsrs_card: the character for kanji/kana, "vocab_<id>" for words
export const vocabNoteKey = (id: number) => `vocab_${id}`;

// The saved note for `key`; reloads when another device's changes sync in
const useNote = (key: string) => {
  const [note, setNote] = useState<string | null>(null);
  const version = useUserDataVersion();
  useEffect(() => {
    let active = true;
    userStore
      .getNote(key)
      .then((text) => active && setNote(text))
      .catch((error) => console.warn("[note] load failed:", error));
    return () => {
      active = false;
    };
  }, [key, version]);
  return [note, setNote] as const;
};

// "My note" card on kanji and word pages: tap to write, clear the text to delete
export function NoteCard({ noteKey }: { noteKey: string }) {
  const { t } = useTranslation();
  const [note, setNote] = useNote(noteKey);
  const [draft, setDraft] = useState<string | null>(null);
  const mutedColor = useThemeColor({}, "muted");
  const textColor = useThemeColor({}, "text");
  const borderColor = useThemeColor({}, "divider");

  const save = async () => {
    if (draft === null) return;
    const text = draft.trim();
    setDraft(null);
    if (text === (note ?? "")) return;
    setNote(text || null);
    await userStore
      .setNote(noteKey, text)
      .catch((error) => console.warn("[note] save failed:", error));
  };

  return (
    <Card variant="outlined" style={styles.card}>
      {/* Done sits above the box so the keyboard never covers it */}
      <View style={styles.header}>
        <ThemedText type="subtitle">{t("notes.title")}</ThemedText>
        {draft !== null && (
          <Button
            title={t("common.done")}
            onPress={() => void save()}
            variant="secondary"
            size="small"
          />
        )}
      </View>
      {draft !== null ? (
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onBlur={() => void save()}
          placeholder={t("notes.placeholder")}
          placeholderTextColor={mutedColor}
          multiline
          autoFocus
          maxLength={2000}
          style={[styles.input, { color: textColor, borderColor }]}
          accessibilityLabel={t("notes.title")}
        />
      ) : (
        <Pressable
          onPress={() => setDraft(note ?? "")}
          accessibilityRole="button"
          accessibilityLabel={note ? t("notes.edit") : t("notes.add")}
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
        >
          <ThemedText
            style={[styles.text, !note && { color: mutedColor }]}
            selectable={!!note}
          >
            {note ?? t("notes.add")}
          </ThemedText>
          <Ionicons
            name={note ? "create-outline" : "add-circle-outline"}
            size={20}
            color={mutedColor}
          />
        </Pressable>
      )}
    </Card>
  );
}

// The note under an answer in practice; nothing when there is no note
export function NoteHint({ noteKey }: { noteKey: string }) {
  const [note] = useNote(noteKey);
  const mutedColor = useThemeColor({}, "muted");
  if (!note) return null;
  return (
    <View style={styles.hint}>
      <Ionicons name="document-text-outline" size={16} color={mutedColor} />
      <ThemedText
        style={[styles.hintText, { color: mutedColor }]}
        numberOfLines={2}
      >
        {note}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 16,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 36,
    marginBottom: 12,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  text: {
    flex: 1,
    fontSize: 16,
    lineHeight: 24,
  },
  input: {
    minHeight: 80,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    fontSize: 16,
    lineHeight: 22,
    textAlignVertical: "top",
  },
  hint: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    paddingHorizontal: 4,
    marginBottom: 8,
  },
  hintText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
});
