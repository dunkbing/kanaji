import { Platform } from "react-native";

import i18n from "@/i18n";
import { scheduleKanjiOfTheDay } from "@/lib/notifications";
import { buildKanjiOfTheDay } from "@/lib/widget-snapshot";
import { setKanjiOfTheDay } from "@/modules/widget-data-sync";
import { useAppStore } from "@/store/appStore";

/**
 * Write the coming days' kanji to the home-screen widget and, when turned on, the
 * morning notifications. Called on launch and when the app is left, which
 * also picks up a language change.
 */
export const syncKanjiOfTheDay = async (): Promise<void> => {
  const {
    kanjiNotificationsEnabled: notify,
    kanjiHour,
    kanjiMinute,
  } = useAppStore.getState();
  if (Platform.OS === "web") return;
  try {
    const now = new Date();
    const data = await buildKanjiOfTheDay(now, i18n.t("widget.kanjiOfTheDay"));
    setKanjiOfTheDay(JSON.stringify(data));
    if (notify)
      await scheduleKanjiOfTheDay(
        data.days,
        data.label,
        now,
        kanjiHour,
        kanjiMinute,
      );
  } catch (error) {
    console.error("[kanji-of-the-day] Failed to sync:", error);
  }
};
