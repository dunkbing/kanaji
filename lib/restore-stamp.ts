import type { UserStoreData } from "@/db/schema";

/**
 * Restoring a backup brings its decks, entries and notes back even if they were
 * deleted after it was made (and keeps them through the next Drive sync), so
 * they count as edited now. Notes still on this device keep their own time, so
 * a newer edit isn't replaced by the backup's older text.
 */
export const stampRestore = (
  data: UserStoreData,
  localNoteKeys: Set<string>,
  now: number,
): UserStoreData => ({
  ...data,
  decks: data.decks.map((d) => ({ ...d, updated_at: now })),
  entries: data.entries.map((e) => ({ ...e, updated_at: now })),
  notes: (data.notes ?? []).map((n) =>
    localNoteKeys.has(n.key) ? n : { ...n, updated_at: now },
  ),
  deleted: [],
});
