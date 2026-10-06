// How many other items to show between a trace rep and its recall rep, so the
// recall isn't just copying what was on screen a second ago.
const RECALL_GAP = 2;

/**
 * Re-queue the item at `currentIndex` (just traced) so it comes back later in
 * the session to be written from memory. Consecutive new items are therefore
 * traced in a small batch, then recalled in the same order.
 */
export function queueRecallAfterTrace<T>(
  queue: T[],
  currentIndex: number,
  gap: number = RECALL_GAP,
): T[] {
  const insertAt = Math.min(currentIndex + 1 + gap, queue.length);
  return [
    ...queue.slice(0, insertAt),
    queue[currentIndex],
    ...queue.slice(insertAt),
  ];
}
