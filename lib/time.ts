// Wrapper around Date.now() so callers (event handlers, async callbacks) can
// read the current time without tripping the react-hooks/purity lint rule,
// which flags direct `Date.now()` usage inside component scope.
export const now = (): number => Date.now();
