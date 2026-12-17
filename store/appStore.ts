import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { SupportedLanguage } from "@/i18n";
import type { StrokeStrictness } from "@/lib/strokeEvaluator";
import { DEFAULT_FLAVOR, type Flavor } from "@/constants/theme";

export type ThemeMode = "light" | "dark" | "system";

interface AppState {
  // Settings
  theme: ThemeMode;
  flavor: Flavor;
  language: SupportedLanguage;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  iCloudSyncEnabled: boolean;
  /** Android: sync through the user's Google Drive (lib/drive-sync.ts) */
  driveSyncEnabled: boolean;
  driveLastSync: number | null;
  // Vocab reading practice: type the reading instead of picking it
  typedReadingAnswers: boolean;
  // Character writing: trace new characters once before recalling them
  traceNewFirst: boolean;
  // Writing practice: how strictly strokes are graded
  strokeStrictness: StrokeStrictness;
  // iPad: only Apple Pencil draws, so a resting hand or finger doesn't
  pencilOnly: boolean;
  // Writing practice: hide the meaning until written, so the prompt is the reading only
  kanaOnlyPrompts: boolean;
  // Character writing: grade each character from its mistakes instead of Again/Hard/Good/Easy (on for new installs)
  autoRate: boolean;
  // Beginner path step (lib/learning-path.ts); null = not on the path
  pathStep: number | null;
  // One-time tips already shown in writing practice
  seenTips: string[];

  // Notification settings
  notificationsEnabled: boolean;
  reminderHour: number;
  reminderMinute: number;
  // A kanji every morning (lib/kanji-of-the-day.ts)
  kanjiNotificationsEnabled: boolean;
  kanjiHour: number;
  kanjiMinute: number;

  // Daily limits
  newCardsPerDay: number;
  reviewsPerDay: number;
  /** Cards to review each day, shown as the ring on Home */
  dailyGoal: number;

  // App state
  isInitialized: boolean;
  isLoading: boolean;

  // Actions
  setTheme: (theme: ThemeMode) => void;
  setFlavor: (flavor: Flavor) => void;
  setLanguage: (language: SupportedLanguage) => void;
  setSoundEnabled: (enabled: boolean) => void;
  setHapticsEnabled: (enabled: boolean) => void;
  setICloudSyncEnabled: (enabled: boolean) => void;
  setDriveSync: (enabled: boolean, lastSync: number | null) => void;
  setTypedReadingAnswers: (enabled: boolean) => void;
  setTraceNewFirst: (enabled: boolean) => void;
  setPencilOnly: (enabled: boolean) => void;
  setKanaOnlyPrompts: (enabled: boolean) => void;
  setAutoRate: (enabled: boolean) => void;
  setPathStep: (step: number | null) => void;
  markTipSeen: (tip: string) => void;
  setStrokeStrictness: (strictness: StrokeStrictness) => void;
  setNotificationsEnabled: (enabled: boolean) => void;
  setReminderTime: (hour: number, minute: number) => void;
  setKanjiNotificationsEnabled: (enabled: boolean) => void;
  setKanjiTime: (hour: number, minute: number) => void;
  setNewCardsPerDay: (count: number) => void;
  setReviewsPerDay: (count: number) => void;
  setDailyGoal: (count: number) => void;
  setInitialized: (initialized: boolean) => void;
  setLoading: (loading: boolean) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      // Default settings
      theme: "system",
      flavor: DEFAULT_FLAVOR,
      language: "en",
      soundEnabled: true,
      hapticsEnabled: true,
      iCloudSyncEnabled: false,
      driveSyncEnabled: false,
      driveLastSync: null,
      typedReadingAnswers: false,
      traceNewFirst: true,
      strokeStrictness: "normal",
      pencilOnly: false,
      kanaOnlyPrompts: false,
      autoRate: false,
      pathStep: null,
      seenTips: [],
      notificationsEnabled: false,
      reminderHour: 20, // Default: 8:00 PM
      reminderMinute: 0,
      kanjiNotificationsEnabled: false,
      kanjiHour: 9,
      kanjiMinute: 0,
      newCardsPerDay: 20,
      reviewsPerDay: 100,
      dailyGoal: 20,
      isInitialized: false,
      isLoading: false,

      // Actions
      setTheme: (theme) => set({ theme }),
      setFlavor: (flavor) => set({ flavor }),
      setLanguage: (language) => set({ language }),
      setSoundEnabled: (soundEnabled) => set({ soundEnabled }),
      setHapticsEnabled: (hapticsEnabled) => set({ hapticsEnabled }),
      setICloudSyncEnabled: (iCloudSyncEnabled) => set({ iCloudSyncEnabled }),
      setDriveSync: (driveSyncEnabled, driveLastSync) =>
        set({ driveSyncEnabled, driveLastSync }),
      setTypedReadingAnswers: (typedReadingAnswers) =>
        set({ typedReadingAnswers }),
      setTraceNewFirst: (traceNewFirst) => set({ traceNewFirst }),
      setPencilOnly: (pencilOnly) => set({ pencilOnly }),
      setKanaOnlyPrompts: (kanaOnlyPrompts) => set({ kanaOnlyPrompts }),
      setAutoRate: (autoRate) => set({ autoRate }),
      setPathStep: (pathStep) => set({ pathStep }),
      markTipSeen: (tip) =>
        set((state) =>
          state.seenTips.includes(tip)
            ? state
            : { seenTips: [...state.seenTips, tip] },
        ),
      setStrokeStrictness: (strokeStrictness) => set({ strokeStrictness }),
      setNotificationsEnabled: (notificationsEnabled) =>
        set({ notificationsEnabled }),
      setReminderTime: (reminderHour, reminderMinute) =>
        set({ reminderHour, reminderMinute }),
      setKanjiNotificationsEnabled: (kanjiNotificationsEnabled) =>
        set({ kanjiNotificationsEnabled }),
      setKanjiTime: (kanjiHour, kanjiMinute) => set({ kanjiHour, kanjiMinute }),
      setNewCardsPerDay: (newCardsPerDay) => set({ newCardsPerDay }),
      setReviewsPerDay: (reviewsPerDay) => set({ reviewsPerDay }),
      setDailyGoal: (dailyGoal) => set({ dailyGoal }),
      setInitialized: (isInitialized) => set({ isInitialized }),
      setLoading: (isLoading) => set({ isLoading }),
    }),
    {
      name: "kanaji-app-store",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        theme: state.theme,
        flavor: state.flavor,
        language: state.language,
        soundEnabled: state.soundEnabled,
        hapticsEnabled: state.hapticsEnabled,
        iCloudSyncEnabled: state.iCloudSyncEnabled,
        driveSyncEnabled: state.driveSyncEnabled,
        driveLastSync: state.driveLastSync,
        typedReadingAnswers: state.typedReadingAnswers,
        traceNewFirst: state.traceNewFirst,
        strokeStrictness: state.strokeStrictness,
        pencilOnly: state.pencilOnly,
        kanaOnlyPrompts: state.kanaOnlyPrompts,
        autoRate: state.autoRate,
        pathStep: state.pathStep,
        seenTips: state.seenTips,
        notificationsEnabled: state.notificationsEnabled,
        reminderHour: state.reminderHour,
        reminderMinute: state.reminderMinute,
        kanjiNotificationsEnabled: state.kanjiNotificationsEnabled,
        kanjiHour: state.kanjiHour,
        kanjiMinute: state.kanjiMinute,
        newCardsPerDay: state.newCardsPerDay,
        reviewsPerDay: state.reviewsPerDay,
        dailyGoal: state.dailyGoal,
      }),
    },
  ),
);
