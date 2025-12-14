import Purchases, {
  PurchasesPackage,
  CustomerInfo,
  LOG_LEVEL,
} from "react-native-purchases";
import { Platform } from "react-native";

const REVENUECAT_API_KEY = Platform.select({
  ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY,
  android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY,
}) as string;

const LIFETIME_PRODUCT_ID = "kanaji.db99.dev.kanajiIOS.Lifetime";

// Free period end date - users get free access until this date
const FREE_PERIOD_END_DATE = new Date(2025, 11, 31); // Dec 31, 2025

export interface PurchaseResult {
  success: boolean;
  error?: string;
  customerInfo?: CustomerInfo;
}

export interface OfferingInfo {
  lifetimePackage: PurchasesPackage | null;
  formattedPrice: string | null;
}

let isConfigured = false;

export async function initializePurchases(): Promise<void> {
  if (isConfigured) return;

  try {
    if (__DEV__) {
      Purchases.setLogLevel(LOG_LEVEL.DEBUG);
    }

    await Purchases.configure({ apiKey: REVENUECAT_API_KEY });
    isConfigured = true;
  } catch (error) {
    console.error("Failed to initialize RevenueCat:", error);
    throw error;
  }
}

export async function getOfferings(): Promise<OfferingInfo> {
  try {
    const offerings = await Purchases.getOfferings();
    const currentOffering = offerings.current;

    if (!currentOffering) {
      return { lifetimePackage: null, formattedPrice: null };
    }

    // Find the lifetime package
    const lifetimePackage =
      currentOffering.availablePackages.find(
        (pkg) => pkg.product.identifier === LIFETIME_PRODUCT_ID,
      ) ||
      currentOffering.availablePackages.find(
        (pkg) => pkg.identifier === "lifetime_premium",
      ) ||
      currentOffering.lifetime ||
      currentOffering.availablePackages[0];

    if (!lifetimePackage) {
      return { lifetimePackage: null, formattedPrice: null };
    }

    return {
      lifetimePackage,
      formattedPrice: lifetimePackage.product.priceString,
    };
  } catch (error) {
    console.error("Failed to get offerings:", error);
    return { lifetimePackage: null, formattedPrice: null };
  }
}

export async function purchasePackage(
  pkg: PurchasesPackage,
): Promise<PurchaseResult> {
  try {
    const { customerInfo } = await Purchases.purchasePackage(pkg);
    return { success: true, customerInfo };
  } catch (error: unknown) {
    const errorObj = error as { userCancelled?: boolean; message?: string };
    if (errorObj.userCancelled) {
      return { success: false, error: "cancelled" };
    }
    console.error("Purchase error:", error);
    return { success: false, error: errorObj.message || "Purchase failed" };
  }
}

export async function checkPremiumStatus(): Promise<boolean> {
  try {
    // Check if we're in the free period
    const now = new Date();
    if (now < FREE_PERIOD_END_DATE) {
      return true;
    }

    const customerInfo = await Purchases.getCustomerInfo();

    // Check for active entitlements
    const hasActiveEntitlements =
      Object.keys(customerInfo.entitlements.active).length > 0;

    // Check for lifetime product specifically
    const hasLifetimeProduct =
      customerInfo.activeSubscriptions.includes(LIFETIME_PRODUCT_ID) ||
      customerInfo.nonSubscriptionTransactions.some(
        (t) => t.productIdentifier === LIFETIME_PRODUCT_ID,
      );

    return hasActiveEntitlements || hasLifetimeProduct;
  } catch (error) {
    console.error("Failed to check premium status:", error);
    return false;
  }
}
