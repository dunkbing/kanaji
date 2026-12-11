const path = require("path");
const { getSentryExpoConfig } = require("@sentry/react-native/metro");

const config = getSentryExpoConfig(__dirname);

// Add db to asset extensions for SQLite database files
config.resolver.assetExts.push("db");

// Store-listing tooling (Rust build output, screen recordings) lives in aso/;
// watching it makes Metro reload the app mid-capture.
config.resolver.blockList = [
  ...[config.resolver.blockList].flat().filter(Boolean),
  new RegExp(
    `^${path.resolve(__dirname, "aso").replace(/[/\\]/g, "[/\\\\]")}[/\\\\].*`,
  ),
];

module.exports = config;
