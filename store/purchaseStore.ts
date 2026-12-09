import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { PurchasesPackage } from "react-native-purchases";
import {
  initializePurchases,
  getOfferings,
  purchasePackage,
  checkPremiumStatus,
} from "@/lib/purchases";

export type PurchaseState = "idle" | "loading" | "purchasing";
export type DeckKind = "character" | "vocab";

/** Custom decks per kind before Pro or a rewarded-ad slot is needed. */
export const MAXIMUM_FREE_DECK = 5;

interface PurchaseStore {
  // State
  isPremium: boolean;
  purchaseState: PurchaseState;
  formattedPrice: string | null;
  lifetimePackage: PurchasesPackage | null;
  error: string | null;
  isInitialized: boolean;

  // Actions
  initialize: () => Promise<void>;
  loadOfferings: () => Promise<void>;
  purchase: () => Promise<boolean>;
  checkStatus: () => Promise<void>;
  clearError: () => void;
  /** `deckKind`: opened from that kind's deck limit (offers a rewarded ad). */
  setShowPaywall: (show: boolean, deckKind?: DeckKind) => void;
  addBonusDeckSlot: (kind: DeckKind) => void;

  // Paywall visibility
  showPaywall: boolean;
  paywallDeckKind: DeckKind | null;
  /** Extra free deck slots earned by watching rewarded ads, per kind. */
  bonusDeckSlots: Record<DeckKind, number>;
  /** Ads SDK started after the consent step (lib/ads.ts); no ad loads before. */
  adsReady: boolean;
  /** The user's region needs a "Privacy choices" entry (GDPR etc.). */
  privacyOptionsRequired: boolean;
}

export const usePurchaseStore = create<PurchaseStore>()(
  persist(
    (set, get) => ({
      // Initial state
      isPremium: false,
      purchaseState: "idle",
      formattedPrice: null,
      lifetimePackage: null,
      error: null,
      isInitialized: false,
      showPaywall: false,
      paywallDeckKind: null,
      bonusDeckSlots: { character: 0, vocab: 0 },
      adsReady: false,
      privacyOptionsRequired: false,

      initialize: async () => {
        if (get().isInitialized) return;

        try {
          set({ purchaseState: "loading" });
          await initializePurchases();
          const isPremium = await checkPremiumStatus();
          set({ isPremium, isInitialized: true, purchaseState: "idle" });
        } catch (error) {
          console.error("Failed to initialize purchases:", error);
          set({ purchaseState: "idle", isInitialized: true });
        }
      },

      loadOfferings: async () => {
        try {
          set({ purchaseState: "loading", error: null });
          const { lifetimePackage, formattedPrice } = await getOfferings();
          set({
            lifetimePackage,
            formattedPrice,
            purchaseState: "idle",
          });
        } catch (error) {
          console.error("Failed to load offerings:", error);
          set({
            error: "Failed to load pricing",
            purchaseState: "idle",
          });
        }
      },

      purchase: async () => {
        const { lifetimePackage } = get();
        if (!lifetimePackage) {
          set({ error: "No package available" });
          return false;
        }

        try {
          set({ purchaseState: "purchasing", error: null });
          const result = await purchasePackage(lifetimePackage);

          if (result.success) {
            set({
              isPremium: true,
              purchaseState: "idle",
              showPaywall: false,
            });
            return true;
          } else if (result.error === "cancelled") {
            set({ purchaseState: "idle" });
            return false;
          } else {
            set({
              error: result.error || "Purchase failed",
              purchaseState: "idle",
            });
            return false;
          }
        } catch (error) {
          console.error("Purchase error:", error);
          set({
            error: "Purchase failed",
            purchaseState: "idle",
          });
          return false;
        }
      },

      checkStatus: async () => {
        try {
          const isPremium = await checkPremiumStatus();
          set({ isPremium });
        } catch (error) {
          console.error("Failed to check status:", error);
        }
      },

      clearError: () => set({ error: null }),

      setShowPaywall: (show, deckKind) =>
        set({
          showPaywall: show,
          paywallDeckKind: show ? (deckKind ?? null) : null,
        }),

      addBonusDeckSlot: (kind) =>
        set((state) => ({
          bonusDeckSlots: {
            ...state.bonusDeckSlots,
            [kind]: state.bonusDeckSlots[kind] + 1,
          },
        })),
    }),
    {
      name: "kanaji-purchase-store",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        isPremium: state.isPremium,
        bonusDeckSlots: state.bonusDeckSlots,
      }),
    },
  ),
);
