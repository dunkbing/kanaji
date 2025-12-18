import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SupportedLanguage } from '@/i18n';

export type ThemeMode = 'light' | 'dark' | 'system';

interface AppState {
  // Settings
  theme: ThemeMode;
  language: SupportedLanguage;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  iCloudSyncEnabled: boolean;

  // Daily limits
  newCardsPerDay: number;
  reviewsPerDay: number;

  // App state
  isInitialized: boolean;
  isLoading: boolean;

  // Actions
  setTheme: (theme: ThemeMode) => void;
  setLanguage: (language: SupportedLanguage) => void;
  setSoundEnabled: (enabled: boolean) => void;
  setHapticsEnabled: (enabled: boolean) => void;
  setICloudSyncEnabled: (enabled: boolean) => void;
  setNewCardsPerDay: (count: number) => void;
  setReviewsPerDay: (count: number) => void;
  setInitialized: (initialized: boolean) => void;
  setLoading: (loading: boolean) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      // Default settings
      theme: 'system',
      language: 'en',
      soundEnabled: true,
      hapticsEnabled: true,
      iCloudSyncEnabled: false,
      newCardsPerDay: 20,
      reviewsPerDay: 100,
      isInitialized: false,
      isLoading: false,

      // Actions
      setTheme: (theme) => set({ theme }),
      setLanguage: (language) => set({ language }),
      setSoundEnabled: (soundEnabled) => set({ soundEnabled }),
      setHapticsEnabled: (hapticsEnabled) => set({ hapticsEnabled }),
      setICloudSyncEnabled: (iCloudSyncEnabled) => set({ iCloudSyncEnabled }),
      setNewCardsPerDay: (newCardsPerDay) => set({ newCardsPerDay }),
      setReviewsPerDay: (reviewsPerDay) => set({ reviewsPerDay }),
      setInitialized: (isInitialized) => set({ isInitialized }),
      setLoading: (isLoading) => set({ isLoading }),
    }),
    {
      name: 'kanaji-app-store',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        theme: state.theme,
        language: state.language,
        soundEnabled: state.soundEnabled,
        hapticsEnabled: state.hapticsEnabled,
        iCloudSyncEnabled: state.iCloudSyncEnabled,
        newCardsPerDay: state.newCardsPerDay,
        reviewsPerDay: state.reviewsPerDay,
      }),
    }
  )
);
