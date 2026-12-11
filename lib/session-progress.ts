/**
 * Items finished out of the items in a practice session. An item is finished once
 * it is no longer waiting: not the current one, not later in the list and not in
 * the repeat queue. Repeats and trace → recall turns never raise the total, and a
 * finished item never comes back, so `done` only goes up.
 */
export function sessionProgress<T>(
  items: readonly T[],
  currentIndex: number,
  key: (item: T) => string | number,
  queued: readonly T[] = [],
): { done: number; total: number } {
  const total = new Set(items.map(key)).size;
  const waiting = new Set([...items.slice(currentIndex), ...queued].map(key))
    .size;
  return { done: total - waiting, total };
}
