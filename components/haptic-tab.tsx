import { PlatformPressable } from "expo-router/react-navigation";
import * as Haptics from "expo-haptics";
import { type Props } from "expo-router/build/react-navigation/elements/PlatformPressable";

export function HapticTab(props: Props) {
  return (
    <PlatformPressable
      {...props}
      onPressIn={(ev) => {
        if (process.env.EXPO_OS === "ios") {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
        props.onPressIn?.(ev);
      }}
    />
  );
}
