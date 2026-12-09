// Push aso/metadata.json + screenshots + feature graphics to Google Play.
//
//   bun aso/push-play.ts            # fills a new edit and validates it (nothing goes live)
//   bun aso/push-play.ts --commit   # ...then commits it (live after Google's review)
//   --with-pending                  # also push metadata.pendingLocales (languages not shipped yet)
//
// Play edits expire after inactivity, so each run creates a fresh edit.

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import metadata from "./metadata.json";

const PKG = "kanaji.db99.dev";
const ROOT = import.meta.dir;
const commit = process.argv.includes("--commit");
const withPending = process.argv.includes("--with-pending");
const pending: string[] = metadata.pendingLocales.locales;

// Play locale -> screenshot/feature-graphic folder language
const LANG: Record<string, string> = {
  "en-US": "en",
  vi: "vi",
  "ja-JP": "ja",
  "es-ES": "es",
  "es-419": "es",
  "pt-BR": "pt",
  "zh-CN": "zh-Hans",
  "zh-TW": "zh-Hant",
  "zh-HK": "zh-Hant",
};

const gplay = (args: string[]): string => {
  const r = Bun.spawnSync(["gplay", ...args, "--package", PKG], {
    stderr: "pipe",
  });
  if (r.exitCode !== 0) {
    throw new Error(
      `gplay ${args.slice(0, 2).join(" ")} failed: ${r.stderr.toString().slice(0, 400)}`,
    );
  }
  return r.stdout.toString();
};

const pngs = (dir: string) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".png"))
    .sort()
    .map((f) => join(dir, f));

const edit = (JSON.parse(gplay(["edits", "create"])) as { id: string }).id;
console.log(`edit ${edit}`);

for (const [locale, f] of Object.entries(metadata.play)) {
  if (pending.includes(locale) && !withPending) {
    console.log(`${locale}: skipped (pending)`);
    continue;
  }
  const lang = LANG[locale];
  gplay([
    "listings",
    "update",
    "--edit",
    edit,
    "--locale",
    locale,
    "--title",
    f.title,
    "--short-description",
    f.shortDescription,
    "--full-description",
    f.fullDescription,
  ]);

  // No graphics for this language yet: Play shows the default (en-US) ones
  if (!existsSync(join(ROOT, "feature-graphic", `${lang}.png`))) {
    console.log(`${locale}: listing text (no graphics, uses en-US)`);
    continue;
  }
  const images: [type: string, files: string[]][] = [
    [
      "phoneScreenshots",
      pngs(join(ROOT, "screenshots/final/android-phone", lang)),
    ],
    [
      "sevenInchScreenshots",
      pngs(join(ROOT, "screenshots/final/android-tablet", lang)),
    ],
    [
      "tenInchScreenshots",
      pngs(join(ROOT, "screenshots/final/android-tablet", lang)),
    ],
    ["featureGraphic", [join(ROOT, "feature-graphic", `${lang}.png`)]],
  ];
  for (const [type, files] of images) {
    gplay([
      "images",
      "delete-all",
      "--edit",
      edit,
      "--locale",
      locale,
      "--type",
      type,
      "--confirm",
    ]);
    for (const file of files) {
      gplay([
        "images",
        "upload",
        "--edit",
        edit,
        "--locale",
        locale,
        "--type",
        type,
        "--file",
        file,
      ]);
    }
  }
  console.log(
    `${locale}: listing text + ${images.map(([t, fs]) => `${fs.length} ${t}`).join(", ")}`,
  );
}

gplay(["edits", "validate", "--edit", edit]);
console.log("validated");

if (commit) {
  gplay(["edits", "commit", "--edit", edit]);
  console.log("committed: live after Google's review");
} else {
  console.log(
    `not committed; run with --commit (or: gplay edits commit --package ${PKG} --edit ${edit})`,
  );
}
