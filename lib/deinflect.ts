// Turns a conjugated verb/adjective (食べました, 行った, 高くない) into dictionary-form
// candidates. Each rule swaps a suffix; rules chain (食べさせられた → 食べさせられる →
// 食べさせる → 食べる). Callers check candidates against JMdict parts of speech.

export type WordClass = "v1" | "v5" | "vk" | "vs" | "adj";

export type InflectionReason =
  | "polite"
  | "politePast"
  | "politeNegative"
  | "politeNegativePast"
  | "politeVolitional"
  | "te"
  | "past"
  | "negative"
  | "passive"
  | "causative"
  | "potential"
  | "volitional"
  | "imperative"
  | "conditional"
  | "tara"
  | "want"
  | "progressive"
  | "zu"
  | "adverb";

export interface Deinflection {
  term: string;
  wordClass: WordClass;
  reasons: InflectionReason[]; // innermost first: 食べたくなかった = want, negative, past
}

type Rule = {
  from: string;
  to: string;
  in: WordClass | null; // class the conjugated form behaves as (for chaining); null = end form
  out: WordClass;
  reason: InflectionReason;
};

const rules: Rule[] = [];
const add = (
  from: string,
  to: string,
  out: WordClass,
  reason: InflectionReason,
  inClass: WordClass | null = null,
) => rules.push({ from, to, in: inClass, out, reason });

// Suffixes added to a verb's masu stem, negative (a) stem, etc.
const onStem: [string, InflectionReason, WordClass | null][] = [
  ["ます", "polite", null],
  ["ました", "politePast", null],
  ["ません", "politeNegative", null],
  ["ませんでした", "politeNegativePast", null],
  ["ましょう", "politeVolitional", null],
  ["たい", "want", "adj"],
];

// Ichidan: 食べる
for (const [s, r, c] of onStem) add(s, "る", "v1", r, c);
for (const [s, r, c] of [
  ["て", "te", null],
  ["た", "past", null],
  ["たら", "tara", null],
  ["ない", "negative", "adj"],
  ["ず", "zu", null],
  ["られる", "passive", "v1"],
  ["させる", "causative", "v1"],
  ["よう", "volitional", null],
  ["ろ", "imperative", null],
  ["れば", "conditional", null],
  ["ている", "progressive", "v1"],
  ["てる", "progressive", "v1"],
] as const)
  add(s, "る", "v1", r, c);

// Godan: dictionary ending → [i-stem, a-stem, e-stem, o-stem, te, ta]
const godan: Record<string, [string, string, string, string, string, string]> =
  {
    う: ["い", "わ", "え", "お", "って", "った"],
    く: ["き", "か", "け", "こ", "いて", "いた"],
    ぐ: ["ぎ", "が", "げ", "ご", "いで", "いだ"],
    す: ["し", "さ", "せ", "そ", "して", "した"],
    つ: ["ち", "た", "て", "と", "って", "った"],
    ぬ: ["に", "な", "ね", "の", "んで", "んだ"],
    ぶ: ["び", "ば", "べ", "ぼ", "んで", "んだ"],
    む: ["み", "ま", "め", "も", "んで", "んだ"],
    る: ["り", "ら", "れ", "ろ", "って", "った"],
  };
for (const [u, [i, a, e, o, te, ta]] of Object.entries(godan)) {
  for (const [s, r, c] of onStem) add(i + s, u, "v5", r, c);
  add(te, u, "v5", "te");
  add(ta, u, "v5", "past");
  add(ta + "ら", u, "v5", "tara");
  add(te + "いる", u, "v5", "progressive", "v1");
  add(te + "る", u, "v5", "progressive", "v1");
  add(a + "ない", u, "v5", "negative", "adj");
  add(a + "ず", u, "v5", "zu");
  add(a + "れる", u, "v5", "passive", "v1");
  add(a + "せる", u, "v5", "causative", "v1");
  add(e + "る", u, "v5", "potential", "v1");
  add(o + "う", u, "v5", "volitional");
  add(e, u, "v5", "imperative");
  add(e + "ば", u, "v5", "conditional");
}
// 行く is the one く verb with って/った
for (const k of ["行", "い"]) {
  add(k + "って", k + "く", "v5", "te");
  add(k + "った", k + "く", "v5", "past");
  add(k + "ったら", k + "く", "v5", "tara");
  add(k + "っている", k + "く", "v5", "progressive", "v1");
  add(k + "ってる", k + "く", "v5", "progressive", "v1");
}

// する (also 勉強する: the caller looks up 勉強 as a suru noun)
for (const [s, r, c] of [
  ...onStem.map(([x, r, c]) => ["し" + x, r, c] as const),
  ["して", "te", null],
  ["した", "past", null],
  ["したら", "tara", null],
  ["している", "progressive", "v1"],
  ["してる", "progressive", "v1"],
  ["しない", "negative", "adj"],
  ["せず", "zu", null],
  ["される", "passive", "v1"],
  ["させる", "causative", "v1"],
  ["できる", "potential", "v1"],
  ["しよう", "volitional", null],
  ["しろ", "imperative", null],
  ["すれば", "conditional", null],
] as const)
  add(s, "する", "vs", r, c);

// 来る / くる
for (const [k, ki, ko] of [
  ["来", "来", "来"],
  ["く", "き", "こ"],
]) {
  for (const [s, r, c] of onStem) add(ki + s, k + "る", "vk", r, c);
  for (const [s, r, c] of [
    [ki + "て", "te", null],
    [ki + "た", "past", null],
    [ki + "たら", "tara", null],
    [ki + "ている", "progressive", "v1"],
    [ki + "てる", "progressive", "v1"],
    [ko + "ない", "negative", "adj"],
    [ko + "ず", "zu", null],
    [ko + "られる", "passive", "v1"],
    [ko + "させる", "causative", "v1"],
    [ko + "れる", "potential", "v1"],
    [ko + "よう", "volitional", null],
    [ko + "い", "imperative", null],
    [k + "れば", "conditional", null],
  ] as const)
    add(s, k + "る", "vk", r, c);
}

// i-adjectives: 高い
for (const [s, r, c] of [
  ["く", "adverb", null],
  ["くて", "te", null],
  ["かった", "past", null],
  ["かったら", "tara", null],
  ["くない", "negative", "adj"],
  ["ければ", "conditional", null],
] as const)
  add(s, "い", "adj", r, c);

export function deinflect(text: string): Deinflection[] {
  const results: Deinflection[] = [];
  const seen = new Set<string>();
  const queue: {
    term: string;
    cls: WordClass | null;
    reasons: InflectionReason[];
  }[] = [{ term: text, cls: null, reasons: [] }];
  while (queue.length > 0 && results.length < 100) {
    const cur = queue.shift();
    if (!cur) break;
    for (const rule of rules) {
      if (cur.cls !== null && rule.in !== cur.cls) continue;
      if (!cur.term.endsWith(rule.from)) continue;
      const term =
        cur.term.slice(0, cur.term.length - rule.from.length) + rule.to;
      const key = `${term}|${rule.out}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const d = {
        term,
        wordClass: rule.out,
        reasons: [rule.reason, ...cur.reasons],
      };
      results.push(d);
      queue.push({ term, cls: rule.out, reasons: d.reasons });
    }
  }
  return results;
}

// JMdict part-of-speech codes each class accepts
export function posMatches(wordClass: WordClass, pos: string): boolean {
  switch (wordClass) {
    case "v1":
      return pos.startsWith("v1");
    case "v5":
      return pos.startsWith("v5");
    case "vk":
      return pos === "vk";
    case "vs":
      return pos === "vs-i" || pos === "vs-s";
    case "adj":
      return pos === "adj-i" || pos === "adj-ix";
  }
}
