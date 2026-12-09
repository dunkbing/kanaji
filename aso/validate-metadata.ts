// Validate aso/metadata.json against App Store / Google Play limits.
// Run: bun aso/validate-metadata.ts   (exits 1 on any error)

import metadata from "./metadata.json";

type Fields = Record<string, string>;

const IOS_LIMITS: Record<string, number> = {
  name: 30,
  subtitle: 30,
  keywords: 100,
  promotionalText: 170,
  description: 4000,
  whatsNew: 4000,
};
const PLAY_LIMITS: Record<string, number> = {
  title: 30,
  shortDescription: 80,
  fullDescription: 4000,
  releaseNotes: 500,
};
// Third-party / competitor names must never appear in metadata.
// ponytail: hand-kept list; extend when keyword research names new competitors.
const BANNED = [
  "wanikani",
  "duolingo",
  "anki",
  "renshuu",
  "lingodeer",
  "busuu",
  "memrise",
];
const APP_NAME = "kanaji";

const errors: string[] = [];
const warnings: string[] = [];

// Stores count Unicode code points after NFC normalization.
const len = (s: string) => [...s.normalize("NFC")].length;

const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[\s,:：・&\-–/()（）、。]+/u)
    .filter(Boolean);

const checkCommon = (
  where: string,
  fields: Fields,
  limits: Record<string, number>,
) => {
  for (const [field, limit] of Object.entries(limits)) {
    const value = fields[field];
    if (value === undefined) {
      errors.push(`${where}.${field}: missing`);
      continue;
    }
    const n = len(value);
    if (n > limit) errors.push(`${where}.${field}: ${n}/${limit} chars`);
    if (n === 0) errors.push(`${where}.${field}: empty`);
    const lower = value.toLowerCase();
    for (const name of BANNED) {
      if (lower.includes(name))
        errors.push(`${where}.${field}: mentions "${name}"`);
    }
  }
};

for (const [locale, fields] of Object.entries(metadata.ios) as [
  string,
  Fields,
][]) {
  const where = `ios.${locale}`;
  checkCommon(where, fields, IOS_LIMITS);

  const keywords = fields.keywords ?? "";
  if (/\s/.test(keywords))
    errors.push(`${where}.keywords: contains whitespace (wasted chars)`);
  const kw = keywords
    .toLowerCase()
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  if (kw.includes(APP_NAME))
    errors.push(`${where}.keywords: repeats the app name`);
  if (kw.includes("app"))
    warnings.push(`${where}.keywords: "app" is indexed for free`);

  const seen = new Set<string>();
  for (const k of kw) {
    if (seen.has(k)) errors.push(`${where}.keywords: duplicate "${k}"`);
    seen.add(k);
  }
  // Apple indexes name + subtitle + keywords together; repeats waste space.
  const titleWords = new Set([
    ...words(fields.name ?? ""),
    ...words(fields.subtitle ?? ""),
  ]);
  for (const k of kw) {
    if (titleWords.has(k))
      errors.push(`${where}.keywords: "${k}" already in name/subtitle`);
  }
  const nameWords = words(fields.name ?? "");
  for (const w of words(fields.subtitle ?? "")) {
    if (nameWords.includes(w))
      warnings.push(`${where}.subtitle: "${w}" repeats a name word`);
  }
}

for (const [locale, fields] of Object.entries(metadata.play) as [
  string,
  Fields,
][]) {
  checkCommon(`play.${locale}`, fields, PLAY_LIMITS);
}

const report = (
  label: string,
  fields: Record<string, Fields>,
  limits: Record<string, number>,
) => {
  for (const [locale, f] of Object.entries(fields)) {
    const counts = Object.keys(limits)
      .map((k) => `${k} ${len(f[k] ?? "")}/${limits[k]}`)
      .join("  ");
    console.log(`${label}.${locale.padEnd(6)} ${counts}`);
  }
};
report("ios", metadata.ios, IOS_LIMITS);
report("play", metadata.play, PLAY_LIMITS);

for (const w of warnings) console.log(`warn: ${w}`);
for (const e of errors) console.log(`ERROR: ${e}`);
console.log(errors.length ? `\n${errors.length} error(s)` : "\nOK");
process.exit(errors.length ? 1 : 0);
