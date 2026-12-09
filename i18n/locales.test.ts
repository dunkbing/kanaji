import { expect, test } from "bun:test";

import en from "./locales/en";
import es from "./locales/es";
import ja from "./locales/ja";
import pt from "./locales/pt";
import vi from "./locales/vi";
import zhHans from "./locales/zh-Hans";
import zhHant from "./locales/zh-Hant";

type Tree = { [k: string]: string | Tree };
const flat = (t: Tree, prefix = ""): Record<string, string> =>
  Object.entries(t).reduce<Record<string, string>>((acc, [k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    return typeof v === "string"
      ? { ...acc, [key]: v }
      : { ...acc, ...flat(v, key) };
  }, {});
const placeholders = (s: string) => (s.match(/\{\{?\w+\}?\}/g) ?? []).sort();

const base = flat(en);
for (const [name, locale] of Object.entries({
  es,
  ja,
  pt,
  vi,
  zhHans,
  zhHant,
})) {
  test(`${name} has every English key with the same placeholders`, () => {
    const f = flat(locale);
    expect(Object.keys(f).sort()).toEqual(Object.keys(base).sort());
    for (const [k, v] of Object.entries(base))
      expect([k, placeholders(f[k])]).toEqual([k, placeholders(v)]);
  });
}
