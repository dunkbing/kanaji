import { Platform, StyleSheet, View } from "react-native";
import {
  BannerAd,
  BannerAdSize,
  TestIds,
} from "react-native-google-mobile-ads";
import { usePurchaseStore } from "@/store";

const BANNER_AD_UNIT_ID = __DEV__
  ? TestIds.ADAPTIVE_BANNER
  : Platform.select({
      ios: "ca-app-pub-5895413516232256/8368989693",
      android: "ca-app-pub-5895413516232256/9111523433",
    });

interface AdBannerProps {
  style?: object;
}

export function AdBanner({ style }: AdBannerProps) {
  const isPremium = usePurchaseStore((state) => state.isPremium);

  // Only show ads for non-premium users.
  if (isPremium || !BANNER_AD_UNIT_ID) {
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
