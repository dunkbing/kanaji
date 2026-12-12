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

/** Each item of the session once, in first-seen order, marked done the same way as sessionProgress. */
export function sessionItems<T>(
  items: readonly T[],
  currentIndex: number,
  key: (item: T) => string | number,
  label: (item: T) => string,
  queued: readonly T[] = [],
): { key: string | number; label: string; done: boolean }[] {
  const waiting = new Set([...items.slice(currentIndex), ...queued].map(key));
  const seen = new Map<
    string | number,
    { key: string | number; label: string; done: boolean }
  >();
  for (const item of items) {
    const k = key(item);
    if (!seen.has(k))
      seen.set(k, { key: k, label: label(item), done: !waiting.has(k) });
  }
  return [...seen.values()];
}
