import * as Notifications from "expo-notifications";

// Configure notification handler
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

const REMINDER_NOTIFICATION_ID = "daily-reminder";

export interface NotificationSettings {
  enabled: boolean;
  hour: number;
  minute: number;
}

export async function requestNotificationPermissions(): Promise<boolean> {
  const { status: existingStatus } = await Notifications.getPermissionsAsync();

  if (existingStatus === "granted") {
    return true;
  }

  const { status } = await Notifications.requestPermissionsAsync();
  return status === "granted";
}

export async function scheduleDailyReminder(
  hour: number,
  minute: number,
  title: string,
  body: string,
): Promise<boolean> {
  try {
    // Cancel existing reminder first
    await cancelDailyReminder();

    // Schedule new daily reminder
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: true,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
      },
      identifier: REMINDER_NOTIFICATION_ID,
    });

    return true;
  } catch (error) {
    console.error("[notifications] Failed to schedule reminder:", error);
    return false;
  }
}

export async function cancelDailyReminder(): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(
      REMINDER_NOTIFICATION_ID,
    );
  } catch {
    // Notification might not exist, ignore error
  }
}

// Kanji of the day: one dated notification per day written ahead
// (lib/kanji-of-the-day.ts), so it is the same kanji as the Android widget.
// shortcut: notifications stop if the app isn't opened for the 14 written days; a background task could top them up.
const KANJI_PREFIX = "kanji-of-the-day-";

export async function scheduleKanjiOfTheDay(
  days: { day: string; kanji: string; reading: string; meaning: string }[],
  label: string,
  now: Date,
  hour: number,
  minute: number,
): Promise<void> {
  await cancelKanjiOfTheDay();
  for (const d of days) {
    const [year, month, day] = d.day.split("-").map(Number);
    const date = new Date(year, month - 1, day, hour, minute);
    if (date <= now) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: KANJI_PREFIX + d.day,
      content: {
        title: `${label}: ${d.kanji}`,
        body: [d.reading, d.meaning].filter(Boolean).join(" · "),
        data: { kanji: d.kanji },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date },
    });
  }
}

export async function cancelKanjiOfTheDay(): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => n.identifier.startsWith(KANJI_PREFIX))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

export function formatTime(hour: number, minute: number): string {
  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;
  const displayMinute = minute.toString().padStart(2, "0");
  return `${displayHour}:${displayMinute} ${period}`;
}
