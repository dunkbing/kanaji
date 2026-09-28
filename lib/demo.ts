// Store-asset demo mode (screenshots / preview video). Dev builds only:
// production ignores the env flag because __DEV__ is false there.
export const DEMO_MODE = __DEV__ && process.env.EXPO_PUBLIC_DEMO === "1";

// Writing canvas draws each stroke itself at a human pace, with real evaluation.
export const DEMO_AUTO_DRAW = DEMO_MODE;
