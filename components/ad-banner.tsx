import { useEffect, useState } from "react";
import {
  Keyboard,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import {
  BannerAd,
  BannerAdSize,
  TestIds,
} from "react-native-google-mobile-ads";
import { usePurchaseStore } from "@/store";

// Share of screen visits that get a banner; rolled once per mount so it never pops in or out.
const BANNER_CHANCE = 0.5;

const BANNER_AD_UNIT_ID = __DEV__
  ? TestIds.ADAPTIVE_BANNER
  : Platform.select({
      ios: "ca-app-pub-5895413516232256/8368989693",
      android: "ca-app-pub-5895413516232256/9111523433",
    });

interface AdBannerProps {
  style?: StyleProp<ViewStyle>;
}

export function AdBanner({ style }: AdBannerProps) {
  const isPremium = usePurchaseStore((state) => state.isPremium);
  const adsReady = usePurchaseStore((state) => state.adsReady);
  const { width, height } = useWindowDimensions();
  const [keyboardShown, setKeyboardShown] = useState(false);
  const [lucky] = useState(() => Math.random() < BANNER_CHANCE);

  // Hide while typing so the banner doesn't sit between an input and the keyboard.
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () =>
      setKeyboardShown(true),
    );
    const hide = Keyboard.addListener("keyboardDidHide", () =>
      setKeyboardShown(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // Only show ads for non-premium users. Skip landscape: tablets (Android 16+
  // large screens, Xiaomi full-screen mode) ignore our portrait lock, and the
  // banner then eats the little vertical space and lands between content.
  if (
    !lucky ||
    isPremium ||
    !adsReady ||
    !BANNER_AD_UNIT_ID ||
    width > height ||
    keyboardShown
  ) {
    return null;
  }

  return (
    <View style={[styles.container, style]}>
      <BannerAd
        unitId={BANNER_AD_UNIT_ID}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        onAdFailedToLoad={(error) => {
          console.log("Ad failed to load:", error);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    width: "100%",
    borderWidth: __DEV__ ? 2 : 0,
    borderColor: __DEV__ ? "red" : "transparent",
  },
});
