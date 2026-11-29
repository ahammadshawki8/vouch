import type { Test, TestSuite } from "./types";

/**
 * Chat benchmark scoring (pure). A compiled checklist is compared with a hand-written answer.
 *
 * Each check is reduced to a key the seller would recognise as the same check:
 *  - HAS|notebook|green   the item must be there (PRESENCE or ATTRIBUTE; colour if one is named)
 *  - NOT|notebook|blue    the item must not be there (ABSENCE)
 *  - COUNT|pen|2          exactly this many
 *  - HAND|card            the seller confirms by hand (ATTESTATION)
 *  - NO_EXTRAS            nothing else in the box
 * Items compare by their last word, singular ("A5 notebook" and "notebook" match).
 */

export interface ExpectedCheck {
  kind: "HAS" | "NOT" | "COUNT" | "HAND" | "NO_EXTRAS";
  item?: string;
  /** Colour or pattern, when the chat names one. */
  value?: string;
  count?: number;
}

export interface ChatCase {
  id: string;
  language: string;
  chat: string;
  /** Voice note file in bench/chats/voice, spoken by the customer after the chat. */
  voice?: string;
  /** What the voice note says, for people reading the dataset. */
  voiceText?: string;
  expected: ExpectedCheck[];
}

const COLOURS = [
  "red", "blue", "green", "black", "white", "yellow", "pink", "purple", "orange", "brown", "grey", "gray",
  "navy", "beige", "gold", "golden", "silver", "maroon", "cream", "teal", "floral", "striped", "plain", "polka", "checked",
];

export function headNoun(item: string): string {
  const words = item.toLowerCase().replace(/[^a-z\s-]/g, " ").split(/\s+/).filter(Boolean);
  let w = words.at(-1) ?? "";
  if (w.endsWith("ies")) w = `${w.slice(0, -3)}y`;
  else if (w.endsWith("es") && /(ch|sh|x|s)es$/.test(w)) w = w.slice(0, -2);
  else if (w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  return w;
}

function colourIn(...texts: (string | undefined)[]): string | undefined {
  for (const t of texts) {
    const words = (t ?? "").toLowerCase().split(/[^a-z]+/);
    const hit = COLOURS.find((c) => words.includes(c));
    if (hit) return hit === "gray" ? "grey" : hit === "golden" ? "gold" : hit;
  }
  return undefined;
}

export function expectedKey(e: ExpectedCheck): string {
  switch (e.kind) {
    case "NO_EXTRAS":
      return "NO_EXTRAS";
    case "HAND":
      return `HAND|${headNoun(e.item ?? "")}`;
    case "COUNT":
      return `COUNT|${headNoun(e.item ?? "")}|${e.count}`;
    default:
      return `${e.kind}|${headNoun(e.item ?? "")}|${e.value === "gray" ? "grey" : (e.value ?? "")}`;
  }
}

export function testKey(t: Test): string {
  const item = headNoun(t.item || t.label);
  switch (t.type) {
    case "NO_EXTRAS":
      return "NO_EXTRAS";
    case "ATTESTATION":
      return `HAND|${item}`;
    case "COUNT":
      // A count of one is the same promise as "it is there".
      return t.expectedCount === 1 ? `HAS|${item}|${colourIn(t.attribute?.value, t.label) ?? ""}` : `COUNT|${item}|${t.expectedCount}`;
    case "ABSENCE":
      return `NOT|${item}|${colourIn(t.attribute?.value, t.label, t.item) ?? ""}`;
    default:
      return `HAS|${item}|${colourIn(t.attribute?.value, t.label, t.item) ?? ""}`;
  }
}

export interface ChatScore {
  id: string;
  language: string;
  exact: boolean;
  /** Checks in the answer that the compiler also produced. */
  found: number;
  expected: number;
  /** Checks the compiler produced that the answer does not have. */
  extra: string[];
  missing: string[];
  /** Every NOT check in the answer was produced: every change and cancellation was caught. */
  changesCaught: boolean;
  /** Checks the seller would have to add or delete on the review screen. */
  sellerFixes: number;
}

/**
 * Score one compiled suite. A count check and a "has" check for the same item and colour overlap
 * (two black pens implies black pens are there), so a "has" the answer did not list is not counted
 * as extra when a count for that item was expected, and the other way round.
 */
export function scoreChat(c: ChatCase, suite: TestSuite): ChatScore {
  const want = new Set(c.expected.map(expectedKey));
  const got = new Set(suite.tests.map(testKey));
  const items = (keys: Set<string>, kind: string) =>
    new Set([...keys].filter((k) => k.startsWith(kind)).map((k) => k.split("|")[1]));
  const countedWant = items(want, "COUNT|");
  const countedGot = items(got, "COUNT|");
  const missing = [...want].filter((k) => !got.has(k));
  const extra = [...got].filter((k) => {
    if (want.has(k)) return false;
    const [kind, item] = k.split("|");
    if (kind === "HAS" && countedWant.has(item)) return false;
    return true;
  });
  const missingReal = missing.filter((k) => {
    const [kind, item] = k.split("|");
    return !(kind === "HAS" && countedGot.has(item));
  });
  const nots = c.expected.filter((e) => e.kind === "NOT").map(expectedKey);
  return {
    id: c.id,
    language: c.language,
    exact: missingReal.length === 0 && extra.length === 0,
    found: want.size - missingReal.length,
    expected: want.size,
    extra,
    missing: missingReal,
    changesCaught: nots.every((k) => got.has(k)),
    sellerFixes: missingReal.length + extra.length,
  };
}

export interface ChatSummary {
  chats: number;
  exactMatchRate: number;
  /** Share of expected checks found, over all chats. */
  recall: number;
  /** Share of produced checks that were right, over all chats. */
  precision: number;
  changesCaughtRate: number;
  sellerFixesPerChat: number;
  byLanguage: Record<string, { chats: number; exact: number }>;
}

export function summarizeChats(scores: ChatScore[]): ChatSummary {
  const n = scores.length || 1;
  const found = scores.reduce((s, x) => s + x.found, 0);
  const expected = scores.reduce((s, x) => s + x.expected, 0);
  const extra = scores.reduce((s, x) => s + x.extra.length, 0);
  const byLanguage: ChatSummary["byLanguage"] = {};
  for (const s of scores) {
    const b = (byLanguage[s.language] ??= { chats: 0, exact: 0 });
    b.chats += 1;
    if (s.exact) b.exact += 1;
  }
  return {
    chats: scores.length,
    exactMatchRate: scores.filter((s) => s.exact).length / n,
    recall: expected ? found / expected : 0,
    precision: found + extra ? found / (found + extra) : 0,
    changesCaughtRate: scores.filter((s) => s.changesCaught).length / n,
    sellerFixesPerChat: scores.reduce((s, x) => s + x.sellerFixes, 0) / n,
    byLanguage,
  };
}
