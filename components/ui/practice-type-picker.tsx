import { useState } from "react";
import {
  StyleSheet,
  View,
  Modal,
  Pressable,
} from "react-native";
import { Text } from "@/components/app-text";
import { useTranslation } from "react-i18next";
import { IconSymbol, type IconSymbolName } from "@/components/ui/icon-symbol";
import { useThemeColor } from "@/hooks/use-theme-color";

// 0 = writing, 1 = reading, 2 = flashcard, 3 = JLPT drill, 4 = listening (2-4 vocab only)
export type PracticeType = 0 | 1 | 2 | 3 | 4;

interface PracticeTypeOption {
  value: PracticeType;
  labelKey: string;
  icon: IconSymbolName;
}

const ALL_OPTIONS: PracticeTypeOption[] = [
  { value: 0, labelKey: "practice.writing", icon: "pencil.and.outline" },
  { value: 1, labelKey: "practice.reading", icon: "book.fill" },
  {
    value: 2,
    labelKey: "practice.vocabFlashcard",
    icon: "rectangle.fill.on.rectangle.fill",
  },
  { value: 3, labelKey: "practice.jlptDrill", icon: "doc.text.fill" },
  { value: 4, labelKey: "practice.listening", icon: "headphones" },
];

interface PracticeTypePickerProps {
  value: PracticeType;
  onChange: (value: PracticeType) => void;
  /** Which practice types to show. Defaults to [0, 1] (writing, reading) */
  types?: PracticeType[];
}

export function PracticeTypePicker({
  value,
  onChange,
  types = [0, 1],
}: PracticeTypePickerProps) {
  const { t } = useTranslation();
  const [showPicker, setShowPicker] = useState(false);

  const tintColor = useThemeColor({}, "tint");
  const textColor = useThemeColor({}, "text");
  const backgroundColor = useThemeColor({}, "background");

  const options = ALL_OPTIONS.filter((opt) => types.includes(opt.value));
  const selectedOption = options.find((o) => o.value === value) || options[0];

  return (
    <>
      <Pressable
        style={({ pressed }) => [
          styles.pickerButton,
          { borderColor: tintColor },
          pressed && { opacity: 0.7 },
        ]}
        onPress={() => setShowPicker(true)}
      >
        <IconSymbol name={selectedOption.icon} size={18} color={textColor} />
        <Text style={[styles.pickerText, { color: textColor }]}>
          {t(selectedOption.labelKey)}
        </Text>
        <Text style={[styles.pickerArrow, { color: textColor }]}>▼</Text>
      </Pressable>

      <Modal
        supportedOrientations={["portrait", "landscape"]}
        visible={showPicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowPicker(false)}
      >
        <Pressable
          style={styles.pickerOverlay}
          onPress={() => setShowPicker(false)}
        >
          <View style={[styles.pickerModal, { backgroundColor }]}>
            <Text style={[styles.pickerTitle, { color: textColor }]}>
              {t("practice.selectType")}
            </Text>
            {options.map((option) => (
              <Pressable
                key={option.value}
                style={({ pressed }) => [
                  styles.pickerOption,
                  value === option.value && {
                    backgroundColor: tintColor + "20",
                  },
                  pressed && { opacity: 0.7 },
                ]}
                onPress={() => {
                  onChange(option.value);
                  setShowPicker(false);
                }}
              >
                <IconSymbol
                  name={option.icon}
                  size={22}
                  color={value === option.value ? tintColor : textColor}
                />
                <Text
                  style={[
                    styles.pickerOptionText,
                    { color: textColor },
                    value === option.value && {
                      color: tintColor,
                      fontWeight: "600",
                    },
                  ]}
                >
                  {t(option.labelKey)}
                </Text>
                {value === option.value && (
                  <Text style={[styles.pickerCheck, { color: tintColor }]}>
                    ✓
                  </Text>
                )}
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  pickerButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1.5,
    gap: 8,
  },
  pickerText: {
    fontSize: 14,
    fontWeight: "500",
  },
  pickerArrow: {
    fontSize: 10,
    opacity: 0.6,
  },
  pickerOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    alignItems: "center",
  },
  pickerModal: {
    width: 280,
    borderRadius: 12,
    padding: 16,
    boxShadow: "0px 4px 8px rgba(0, 0, 0, 0.3)",
  },
  pickerTitle: {
    fontSize: 16,
    fontWeight: "600",
    marginBottom: 12,
    textAlign: "center",
  },
  pickerOption: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 8,
    gap: 12,
  },
  pickerOptionText: {
    flex: 1,
    fontSize: 16,
  },
  pickerCheck: {
    fontSize: 18,
    fontWeight: "600",
  },
});
