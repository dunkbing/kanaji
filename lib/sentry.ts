import * as Sentry from "@sentry/react-native";

// Expo Router screens become Sentry transactions once the container is registered.
export const navigationIntegration = Sentry.reactNavigationIntegration();

export function initSentry() {
  Sentry.init({
    // The DSN is a public client key (it ships inside the app either way).
    dsn: "https://ac9f64888caf1498ccad2c9421b0f3f9@o1146325.ingest.us.sentry.io/4512583219609600",
    environment: __DEV__ ? "development" : "production",
    sendDefaultPii: false,
    integrations: [navigationIntegration],
    tracesSampleRate: __DEV__ ? 1.0 : 0.1,
    enableLogs: true,
  });
}
