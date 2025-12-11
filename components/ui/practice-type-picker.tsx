import { useState } from "react";
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  Modal,
  Pressable,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useThemeColor } from "@/hooks/use-theme-color";

export type PracticeType = "writing" | "reading";

interface PracticeTypePickerProps {
  value: PracticeType;
  onChange: (value: PracticeType) => void;
}

export function PracticeTypePicker({
  value,
  onChange,
}: PracticeTypePickerProps) {
  const { t } = useTranslation();
  const [showPicker, setShowPicker] = useState(false);

  const tintColor = useThemeColor({}, "tint");
  const textColor = useThemeColor({}, "text");
  const backgroundColor = useThemeColor({}, "background");

  const options = [
    { value: "writing" as const, label: t("practice.writing"), icon: "✏️" },
    { value: "reading" as const, label: t("practice.reading"), icon: "📖" },
  ];

  const selectedOption = options.find((o) => o.value === value) || options[0];

  return (
    <>
      <TouchableOpacity
        style={[styles.pickerButton, { borderColor: tintColor }]}
        onPress={() => setShowPicker(true)}
      >
        <Text style={styles.pickerIcon}>{selectedOption.icon}</Text>
        <Text style={[styles.pickerText, { color: textColor }]}>
          {selectedOption.label}
        </Text>
        <Text style={[styles.pickerArrow, { color: textColor }]}>▼</Text>
      </TouchableOpacity>

      <Modal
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
              <TouchableOpacity
                key={option.value}
                style={[
                  styles.pickerOption,
                  value === option.value && {
                    backgroundColor: tintColor + "20",
                  },
                ]}
                onPress={() => {
                  onChange(option.value);
                  setShowPicker(false);
                }}
              >
                <Text style={styles.pickerOptionIcon}>{option.icon}</Text>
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
                  {option.label}
                </Text>
                {value === option.value && (
                  <Text style={[styles.pickerCheck, { color: tintColor }]}>
                    ✓
                  </Text>
                )}
              </TouchableOpacity>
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
  pickerIcon: {
    fontSize: 16,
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
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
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
  pickerOptionIcon: {
    fontSize: 20,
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
