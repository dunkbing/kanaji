// Push aso/metadata.json text to App Store Connect (editable version only).
//
//   bun aso/push-appstore.ts <version-string> [locale...]          e.g. bun aso/push-appstore.ts 1.3.0
//   bun aso/push-appstore.ts --mac <version-string> [locale...]    macOS listing
//
// Writes version localizations (description, keywords, promo text, what's new,
// URLs) and app-info localizations (name, subtitle, privacy URL) on the
// PREPARE_FOR_SUBMISSION records. Never submits for review.
// --mac reuses the iOS text with metadata.mac.drawLine in place of the
// finger/Apple Pencil line; app info (name, subtitle) is shared with iOS, so
// it is only written when an editable app-info record exists.

import metadata from "./metadata.json";

const APP_ID = "6746691565";

const args = process.argv.slice(2);
const mac = args[0] === "--mac";
const [versionString, ...onlyLocales] = mac ? args.slice(1) : args;
if (!versionString) {
  console.error(
    "usage: bun aso/push-appstore.ts [--mac] <version-string> [locale...]",
  );
  process.exit(1);
}

type Json = {
  data: { id: string; attributes: Record<string, string | null> }[];
};

const asc = (args: string[]): string => {
  const r = Bun.spawnSync(["asc", ...args, "--output", "json"], {
    stderr: "pipe",
  });
  if (r.exitCode !== 0) {
    throw new Error(
      `asc ${args.slice(0, 3).join(" ")} failed: ${r.stderr.toString()}`,
    );
  }
  return r.stdout.toString();
};

const platform = mac ? "MAC_OS" : "IOS";
const versions = JSON.parse(
  asc(["versions", "list", "--app", APP_ID, "--platform", platform]),
) as Json;
const version = versions.data.find(
  (v) => v.attributes.versionString === versionString,
);
if (!version) throw new Error(`No ${platform} version ${versionString}`);
const state =
  version.attributes.appStoreState ?? version.attributes.appVersionState;
const EDITABLE = [
  "PREPARE_FOR_SUBMISSION",
  "REJECTED",
  "METADATA_REJECTED",
  "DEVELOPER_REJECTED",
];
if (!EDITABLE.includes(state ?? ""))
  throw new Error(`Version ${versionString} is ${state}, not editable`);
// A first version (nothing live yet on this platform) can't have "what's new"
const firstVersion = versions.data.every(
  (v) =>
    v.id === version.id ||
    (v.attributes.appStoreState ?? v.attributes.appVersionState) !==
      "READY_FOR_SALE",
);

const infos = JSON.parse(
  asc(["apps", "info", "list", "--app", APP_ID]),
) as Json;
const appInfo = infos.data.find((i) =>
  EDITABLE.includes(
    (i.attributes.appStoreState ?? i.attributes.state) as string,
  ),
);
if (!appInfo && !mac) throw new Error("No editable app info record");

const { links } = metadata;
const drawLines = metadata.mac.drawLine as Record<string, string>;
const pending: string[] = metadata.pendingLocales.locales;
for (const [locale, f] of Object.entries(metadata.ios)) {
  if (onlyLocales.length && !onlyLocales.includes(locale)) continue;
  // Drafts for languages the live app doesn't have yet: only when named explicitly
  if (pending.includes(locale) && !onlyLocales.includes(locale)) {
    console.log(`${locale}: skipped (pending)`);
    continue;
  }
  let description = f.description;
  if (mac) {
    const lines = description.split("\n");
    const i = lines.findIndex((l) => l.includes("Apple Pencil"));
    if (i < 0 || !drawLines[locale])
      throw new Error(`${locale}: no Apple Pencil line or mac.drawLine`);
    lines[i] = drawLines[locale];
    description = lines.join("\n");
  }
  asc([
    "localizations",
    "create",
    "--version",
    version.id,
    "--locale",
    locale,
    "--if-exists",
    "update",
    "--description",
    description,
    "--keywords",
    f.keywords,
    "--promotional-text",
    f.promotionalText,
    ...(firstVersion ? [] : ["--whats-new", f.whatsNew]),
    "--support-url",
    links.support,
    "--marketing-url",
    links.marketing,
  ]);
  if (appInfo) {
    asc([
      "app-setup",
      "info",
      "set",
      "--app",
      APP_ID,
      "--app-info",
      appInfo.id,
      "--locale",
      locale,
      "--name",
      f.name,
      "--subtitle",
      f.subtitle,
      "--privacy-policy-url",
      links.privacy,
    ]);
  }
  console.log(
    `${locale}: version${appInfo ? " + app-info" : ""} localizations updated`,
  );
}
