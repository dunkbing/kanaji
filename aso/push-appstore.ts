// Push aso/metadata.json text to App Store Connect (editable version only).
//
//   bun aso/push-appstore.ts <version-string> [locale...]     e.g. bun aso/push-appstore.ts 1.3.0
//
// Writes version localizations (description, keywords, promo text, what's new,
// URLs) and app-info localizations (name, subtitle, privacy URL) on the
// PREPARE_FOR_SUBMISSION records. Never submits for review.

import metadata from "./metadata.json";

const APP_ID = "6746691565";

const [versionString, ...onlyLocales] = process.argv.slice(2);
if (!versionString) {
  console.error("usage: bun aso/push-appstore.ts <version-string> [locale...]");
  process.exit(1);
}

type Json = { data: { id: string; attributes: Record<string, string | null> }[] };

const asc = (args: string[]): string => {
  const r = Bun.spawnSync(["asc", ...args, "--output", "json"], { stderr: "pipe" });
  if (r.exitCode !== 0) {
    throw new Error(`asc ${args.slice(0, 3).join(" ")} failed: ${r.stderr.toString()}`);
  }
  return r.stdout.toString();
};

const versions = JSON.parse(asc(["versions", "list", "--app", APP_ID, "--platform", "IOS"])) as Json;
const version = versions.data.find((v) => v.attributes.versionString === versionString);
if (!version) throw new Error(`No iOS version ${versionString}`);
const state = version.attributes.appStoreState ?? version.attributes.appVersionState;
if (state !== "PREPARE_FOR_SUBMISSION") throw new Error(`Version ${versionString} is ${state}, not editable`);

const infos = JSON.parse(asc(["apps", "info", "list", "--app", APP_ID])) as Json;
const appInfo = infos.data.find(
  (i) => (i.attributes.appStoreState ?? i.attributes.state) === "PREPARE_FOR_SUBMISSION",
);
if (!appInfo) throw new Error("No editable app info record");

const { links } = metadata;
for (const [locale, f] of Object.entries(metadata.ios)) {
  if (onlyLocales.length && !onlyLocales.includes(locale)) continue;
  asc([
    "localizations", "create", "--version", version.id, "--locale", locale, "--if-exists", "update",
    "--description", f.description,
    "--keywords", f.keywords,
    "--promotional-text", f.promotionalText,
    "--whats-new", f.whatsNew,
    "--support-url", links.support,
    "--marketing-url", links.marketing,
  ]);
  asc([
    "app-setup", "info", "set", "--app", APP_ID, "--app-info", appInfo.id, "--locale", locale,
    "--name", f.name,
    "--subtitle", f.subtitle,
    "--privacy-policy-url", links.privacy,
  ]);
  console.log(`${locale}: version + app-info localizations updated`);
}
