import { Pressable, type StyleProp, type ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";

import { IconSymbol } from "@/components/ui/icon-symbol";
import { useSpeech } from "@/hooks/use-speech";
import { useThemeColor } from "@/hooks/use-theme-color";

interface SpeakButtonProps {
  text: string;
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
}

// Small speaker button: tap to hear `text` in Japanese, tap again to stop
export function SpeakButton({
  text,
  size = 22,
  color,
  style,
}: SpeakButtonProps) {
  const { t } = useTranslation();
  const tintColor = useThemeColor({}, "tint");
  const { speaking, toggle } = useSpeech();

  return (
    <Pressable
      onPress={() => toggle(text)}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={speaking ? t("common.stop") : t("common.listen")}
      style={({ pressed }) => [
        { padding: 4 },
        pressed && { opacity: 0.7 },
        style,
      ]}
    >
      <IconSymbol
        name={speaking ? "stop.circle" : "speaker.wave.2"}
        size={size}
        color={color ?? tintColor}
      />
    </Pressable>
  );
}
