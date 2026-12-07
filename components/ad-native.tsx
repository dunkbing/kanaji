import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  StyleProp,
  StyleSheet,
  View,
  Image,
  ActivityIndicator,
  ViewStyle,
  Platform,
} from "react-native";
import { Text } from "@/components/app-text";
import {
  NativeAd,
  NativeAdView,
  NativeAsset,
  NativeAssetType,
  NativeMediaView,
  TestIds,
  NativeAdEventType,
} from "react-native-google-mobile-ads";
import { usePurchaseStore } from "@/store";
import { useThemeColor } from "@/hooks/use-theme-color";

const NATIVE_AD_UNIT_ID = __DEV__
  ? TestIds.NATIVE
  : Platform.select({
      ios: "ca-app-pub-5895413516232256/2757053448",
      android: "ca-app-pub-5895413516232256/3193994105",
    });

interface AdNativeProps {
  variant?: "default" | "card";
  style?: StyleProp<ViewStyle>;
}

export function AdNative({ variant = "default", style }: AdNativeProps) {
  const { t } = useTranslation();
  const isPremium = usePurchaseStore((state) => state.isPremium);
  const [nativeAd, setNativeAd] = useState<NativeAd | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const textColor = useThemeColor({}, "text");
  const cardBgColor = useThemeColor({}, "cardBackground");
  const tintColor = useThemeColor({}, "tint");

  // Reset to the loading state when premium status flips (render-time adjust
  // so we don't trigger an extra commit from a setState-in-effect).
  const [prevIsPremium, setPrevIsPremium] = useState(isPremium);
  if (isPremium !== prevIsPremium) {
    setPrevIsPremium(isPremium);
    setLoading(true);
    setError(false);
  }

  useEffect(() => {
    if (isPremium || !NATIVE_AD_UNIT_ID) return;

    NativeAd.createForAdRequest(NATIVE_AD_UNIT_ID)
      .then((ad) => {
        setNativeAd(ad);
        setLoading(false);
      })
      .catch((err) => {
        console.log("Native ad failed to load:", err);
        setError(true);
        setLoading(false);
      });
  }, [isPremium]);

  useEffect(() => {
    if (!nativeAd) return;

    const clickListener = nativeAd.addAdEventListener(
      NativeAdEventType.CLICKED,
      () => {
        console.log("Native ad clicked");
      },
    );

    return () => {
      clickListener.remove();
      nativeAd.destroy();
    };
  }, [nativeAd]);

  // Don't show ads for premium users
  if (isPremium) {
    return null;
  }

  // Don't show anything if error loading
  if (error) {
    return null;
  }

  // Show loading placeholder
  if (loading) {
    return (
      <View
        style={[
          styles.container,
          variant === "card" && styles.cardContainer,
          variant === "card" && { backgroundColor: cardBgColor },
          style,
        ]}
      >
        <ActivityIndicator size="small" color={tintColor} />
      </View>
    );
  }

  if (!nativeAd) {
    return null;
  }

  return (
    <NativeAdView
      nativeAd={nativeAd}
      style={[
        styles.container,
        variant === "card" && styles.cardContainer,
        variant === "card" && { backgroundColor: cardBgColor },
        style,
      ]}
      collapsable={false}
    >
      <View style={styles.content} collapsable={false}>
        {/* Media - Large prominent display */}
        <NativeMediaView style={styles.media} resizeMode="cover" />

        {/* Header row: Icon + Headline + Advertiser */}
        <View style={styles.headerRow} collapsable={false}>
          {nativeAd.icon ? (
            <NativeAsset assetType={NativeAssetType.ICON}>
              <Image
                source={{ uri: nativeAd.icon.url }}
                style={styles.icon}
                resizeMode="cover"
              />
            </NativeAsset>
          ) : null}
          <View style={styles.headerText} collapsable={false}>
            <NativeAsset assetType={NativeAssetType.HEADLINE}>
              <Text
                style={[styles.headline, { color: textColor }]}
                numberOfLines={2}
              >
                {nativeAd.headline}
              </Text>
            </NativeAsset>
            <View style={styles.adRow} collapsable={false}>
              {/* AdMob policy: every native ad needs a visible "Ad" badge */}
              <View
                style={[styles.adBadge, { borderColor: tintColor }]}
                collapsable={false}
              >
                <Text style={[styles.adBadgeText, { color: tintColor }]}>
                  {t("common.ad")}
                </Text>
              </View>
              {nativeAd.advertiser ? (
                <NativeAsset assetType={NativeAssetType.ADVERTISER}>
                  <Text style={styles.sponsored} numberOfLines={1}>
                    {nativeAd.advertiser}
                  </Text>
                </NativeAsset>
              ) : null}
            </View>
          </View>
        </View>

        {/* Body text */}
        {nativeAd.body ? (
          <NativeAsset assetType={NativeAssetType.BODY}>
            <Text style={[styles.body, { color: textColor }]} numberOfLines={2}>
              {nativeAd.body}
            </Text>
          </NativeAsset>
        ) : null}

        {/* CTA Button */}
        {nativeAd.callToAction ? (
          <NativeAsset assetType={NativeAssetType.CALL_TO_ACTION}>
            <View
              style={[styles.ctaButton, { backgroundColor: tintColor }]}
              collapsable={false}
            >
              <Text style={styles.ctaText}>{nativeAd.callToAction}</Text>
            </View>
          </NativeAsset>
        ) : null}
      </View>
    </NativeAdView>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    minHeight: 100,
    justifyContent: "center",
  },
  cardContainer: {
    borderRadius: 12,
    marginVertical: 8,
    overflow: "hidden",
  },
  content: {
    gap: 8,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 8,
  },
  headerText: {
    flex: 1,
  },
  adRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 2,
  },
  adBadge: {
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 4,
  },
  adBadgeText: {
    fontSize: 10,
    fontWeight: "700",
  },
  headline: {
    fontSize: 15,
    fontWeight: "600",
  },
  sponsored: {
    fontSize: 11,
    color: "#6B7280",
    marginTop: 2,
  },
  body: {
    fontSize: 13,
    opacity: 0.8,
    lineHeight: 18,
  },
  media: {
    width: "100%",
    height: 200,
    borderRadius: 8,
    overflow: "hidden",
  },
  ctaButton: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: "center",
  },
  ctaText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
});
