import { useEffect } from "react";
import {
  StyleSheet,
  View,
  Modal,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
} from "react-native";
import { useTranslation } from "react-i18next";
import { BlurView } from "expo-blur";

import { ThemedText } from "@/components/themed-text";
import { Button } from "@/components/ui";
import {
  useThemeColor,
  useEffectiveColorScheme,
} from "@/hooks/use-theme-color";
import { usePurchaseStore } from "@/store";
import { IconSymbol } from "@/components/ui/icon-symbol";

interface FeatureItemProps {
  icon: string;
  text: string;
}

function FeatureItem({ icon, text }: FeatureItemProps) {
  return (
    <View style={styles.featureItem}>
      <ThemedText style={styles.featureIcon}>{icon}</ThemedText>
      <ThemedText style={styles.featureText}>{text}</ThemedText>
    </View>
  );
}

export function PaywallModal() {
  const { t } = useTranslation();
  const colorScheme = useEffectiveColorScheme();
  const backgroundColor = useThemeColor({}, "background");
  const cardBgColor = useThemeColor(
    { light: "#F3F4F6", dark: "#1F2937" },
    "background",
  );
  const tintColor = useThemeColor({}, "tint");

  const {
    showPaywall,
    setShowPaywall,
    purchaseState,
    formattedPrice,
    error,
    purchase,
    loadOfferings,
    clearError,
  } = usePurchaseStore();

  useEffect(() => {
    if (showPaywall && !formattedPrice) {
      loadOfferings();
    }
  }, [showPaywall, formattedPrice, loadOfferings]);

  const handleClose = () => {
    clearError();
    setShowPaywall(false);
  };

  const handlePurchase = async () => {
    await purchase();
  };

  const isLoading =
    purchaseState === "loading" || purchaseState === "purchasing";

  const isPurchasing = purchaseState === "purchasing";

  return (
    <Modal
      visible={showPaywall}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
    >
      <BlurView intensity={40} tint={colorScheme} style={styles.blurContainer}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor }]}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.scrollContent}
            >
              {/* Header */}
              <View style={styles.header}>
                <ThemedText style={styles.starIcon}>⭐</ThemedText>
                <TouchableOpacity
                  style={[styles.closeButton, { backgroundColor: cardBgColor }]}
                  onPress={handleClose}
                >
                  <IconSymbol name="xmark" size={16} color={tintColor} />
                </TouchableOpacity>
              </View>

              {/* Title */}
              <View style={styles.titleContainer}>
                <ThemedText type="title" style={styles.title}>
                  {t("paywall.title")}
                </ThemedText>
                <ThemedText style={styles.subtitle}>
                  {t("paywall.subtitle")}
                </ThemedText>
              </View>

              {/* Features */}
              <View
                style={[styles.featuresCard, { backgroundColor: cardBgColor }]}
              >
                <FeatureItem icon="🚫" text={t("paywall.featureNoAds")} />
                <FeatureItem
                  icon="📚"
                  text={t("paywall.featureUnlimitedDecks")}
                />
                <FeatureItem icon="📊" text={t("paywall.featureAllFeatures")} />
                <FeatureItem icon="🍞" text={t("paywall.featureSupportDev")} />
              </View>

              {/* Error */}
              {error && (
                <View style={styles.errorContainer}>
                  <ThemedText style={styles.errorText}>{error}</ThemedText>
                </View>
              )}

              {/* Price and Purchase Button */}
              <View style={styles.purchaseContainer}>
                {isLoading ? (
                  <ActivityIndicator size="large" color={tintColor} />
                ) : (
                  <>
                    {formattedPrice && (
                      <ThemedText style={styles.priceText}>
                        {t("paywall.lifetimePrice", { price: formattedPrice })}
                      </ThemedText>
                    )}
                    <Button
                      title={
                        isPurchasing
                          ? t("paywall.purchasing")
                          : t("paywall.purchaseButton")
                      }
                      onPress={handlePurchase}
                      variant="primary"
                      size="large"
                      style={styles.purchaseButton}
                      disabled={!formattedPrice || isLoading}
                    />
                  </>
                )}
              </View>
            </ScrollView>
          </View>
        </View>
      </BlurView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  blurContainer: {
    flex: 1,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  modalContent: {
    width: "100%",
    maxWidth: 400,
    borderRadius: 20,
    overflow: "hidden",
    maxHeight: "90%",
    // Shadow for iOS
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 24,
    // Shadow for Android
    elevation: 16,
  },
  scrollContent: {
    padding: 24,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 20,
  },
  starIcon: {
    fontSize: 32,
    lineHeight: 40,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  titleContainer: {
    alignItems: "center",
    marginBottom: 24,
  },
  title: {
    fontSize: 28,
    fontWeight: "bold",
    textAlign: "center",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    opacity: 0.7,
    textAlign: "center",
  },
  featuresCard: {
    borderRadius: 16,
    padding: 20,
    gap: 16,
    marginBottom: 24,
  },
  featureItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  featureIcon: {
    fontSize: 20,
  },
  featureText: {
    fontSize: 15,
    flex: 1,
  },
  errorContainer: {
    backgroundColor: "#FEE2E2",
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
  },
  errorText: {
    color: "#DC2626",
    textAlign: "center",
  },
  purchaseContainer: {
    alignItems: "center",
    gap: 16,
  },
  priceText: {
    fontSize: 18,
    fontWeight: "600",
    textAlign: "center",
  },
  purchaseButton: {
    width: "100%",
  },
});
