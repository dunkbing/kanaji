import mobileAds, {
  AdsConsent,
  AdsConsentPrivacyOptionsRequirementStatus,
  MaxAdContentRating,
} from "react-native-google-mobile-ads";

import { usePurchaseStore } from "@/store";

const syncConsent = async () => {
  const info = await AdsConsent.getConsentInfo();
  usePurchaseStore.setState({
    privacyOptionsRequired:
      info.privacyOptionsRequirementStatus ===
      AdsConsentPrivacyOptionsRequirementStatus.REQUIRED,
  });
  return info;
};

const startAds = async () => {
  await mobileAds().setRequestConfiguration({
    maxAdContentRating: MaxAdContentRating.G,
  });
  await mobileAds().initialize();
  usePurchaseStore.setState({ adsReady: true });
};

/**
 * Ask for consent where it's required, then start the ads SDK; no ad loads
 * before this finishes (`adsReady`). Google's UMP shows the messages published
 * in AdMob > Privacy & messaging: the GDPR / US-state forms and, on iOS, the
 * IDFA explainer followed by Apple's tracking prompt. Ads are general-audience
 * (personalized where consented; the app targets teens and adults, not kids)
 * but G-rated to suit the 4+ App Store rating.
 */
export async function initAds() {
  await AdsConsent.gatherConsent().catch((error) => {
    // No published message, offline...: fall back to what's already known.
    console.log("Ads consent:", error);
  });
  const { canRequestAds } = await syncConsent();
  if (canRequestAds) await startAds();
}

/** Settings > Privacy choices: change or withdraw ad consent. */
export async function showAdPrivacyOptions() {
  await AdsConsent.showPrivacyOptionsForm().catch((error) => {
    console.log("Ads privacy options:", error);
  });
  const { canRequestAds } = await syncConsent();
  if (!canRequestAds) usePurchaseStore.setState({ adsReady: false });
  else if (!usePurchaseStore.getState().adsReady) await startAds();
}
