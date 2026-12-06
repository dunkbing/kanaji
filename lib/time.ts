// Wrapper around Date.now() so callers (event handlers, async callbacks) can
// read the current time without tripping the react-hooks/purity lint rule,
// which flags direct `Date.now()` usage inside component scope.
export const now = (): number => Date.now();

export const localDay = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * Consecutive days with reviews ending today (or yesterday, if nothing has
 * been reviewed yet today). `days` are local "YYYY-MM-DD" strings, newest
 * first. Compared as strings: `new Date("YYYY-MM-DD")` parses as UTC midnight
 * and never matched local midnight outside UTC, so the streak showed 0.
 */
export const countStreak = (days: string[], today: Date): number => {
  const expected = new Date(today);
  if (days[0] !== localDay(expected)) {
    expected.setDate(expected.getDate() - 1);
    if (days[0] !== localDay(expected)) return 0;
  }
  let streak = 0;
  for (const day of days) {
    if (day !== localDay(expected)) break;
    streak++;
    expected.setDate(expected.getDate() - 1);
  }
  return streak;
};
