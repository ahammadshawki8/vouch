import { COUNT_CHOICES, type Oracle, type Probe, type Test, type TestSuite, type TestType } from "./types";

const TEST_TYPES: TestType[] = ["PRESENCE", "COUNT", "ATTRIBUTE", "ABSENCE", "NO_EXTRAS", "ATTESTATION"];
const ORACLES: Oracle[] = ["DEVICE", "CLOUD", "HUMAN"];

/**
 * Every COUNT test is checked in the cloud. Measured Nov 29 on Gemini Nano, demo box, 5 runs per wording:
 * two black pens were counted right at best 4 of 5 times, and that wording also said 2 on the one-pen box
 * 2 of 5 times; the wording in use was right 1 of 5 times. A wrong count is a FAIL that blocks the seal,
 * not an UNCERTAIN the cloud can recheck. The seller can still move a count back to the device on review.
 */
export const COUNTS_ON_DEVICE = false;

export interface SuiteCheck {
  ok: boolean;
  errors: string[];
  suite: TestSuite;
}

/**
 * Validate and normalize compiler output. Errors mean the output cannot be used
 * and the compiler should be asked again. Normalizations are applied silently.
 */
export function validateSuite(input: TestSuite): SuiteCheck {
  const errors: string[] = [];
  const seenTests = new Set<string>();
  const seenProbes = new Set<string>();

  if (!Array.isArray(input.tests) || input.tests.length === 0) {
    errors.push("The suite has no tests.");
  }

  const tests: Test[] = (input.tests ?? []).map((raw, i) => {
    const t: Test = { ...raw, probes: [...(raw.probes ?? [])] };
    const where = `Test ${i + 1} (${t.label || t.id || "unnamed"})`;

    if (!t.id) errors.push(`${where}: missing id.`);
    else if (seenTests.has(t.id)) errors.push(`${where}: duplicate id ${t.id}.`);
    seenTests.add(t.id);

    if (!TEST_TYPES.includes(t.type)) errors.push(`${where}: unknown type ${String(t.type)}.`);
    if (!ORACLES.includes(t.oracle)) t.oracle = "DEVICE";
    if (!t.label) errors.push(`${where}: missing label.`);

    if (t.type === "ATTESTATION") {
      // A camera cannot check these. The seller confirms them, and probes are meaningless.
      t.oracle = "HUMAN";
      t.probes = [];
      return t;
    }
    if (t.oracle === "HUMAN") t.oracle = "DEVICE";

    if (t.probes.length === 0) errors.push(`${where}: no probes.`);

    for (const p of t.probes) {
      checkProbe(p, where, t.type, errors);
      if (p.id && seenProbes.has(p.id)) errors.push(`${where}: duplicate probe id ${p.id}.`);
      if (p.id) seenProbes.add(p.id);
    }

    if (t.type === "COUNT") {
      if (typeof t.expectedCount !== "number" || t.expectedCount < 1) {
        errors.push(`${where}: COUNT test needs expectedCount of at least 1.`);
      } else if (!COUNTS_ON_DEVICE) {
        t.oracle = "CLOUD";
      }
    }
    if (t.type === "ATTRIBUTE" && (!t.attribute?.name || !t.attribute?.value)) {
      errors.push(`${where}: ATTRIBUTE test needs attribute name and value.`);
    }
    if (t.type === "NO_EXTRAS") {
      t.oracle = "CLOUD";
      const question = extrasQuestion(input.summary);
      if (question && t.probes[0]?.kind === "yesno") t.probes = [{ ...t.probes[0], question, pass: "no" }];
    }
    return t;
  });

  routeVariantAbsence(tests);

  // Every change the customer made must produce an ABSENCE test for the item they replaced.
  // A change of quantity only (2 candles to 3 candles) replaces nothing: the COUNT test covers it.
  for (const change of input.changes ?? []) {
    if (isQuantityChange(change)) continue;
    const wanted = keyWords(change.from);
    const covered = tests.some((t) => {
      if (t.type !== "ABSENCE") return false;
      // The evidence is quoted in the customer's language, like the change itself ("lal saree").
      const have = new Set(keyWords(`${t.label} ${t.item} ${t.attribute?.value ?? ""} ${t.evidence}`));
      return wanted.length > 0 && wanted.every((w) => have.has(w));
    });
    if (!covered) errors.push(`Change "${change.from}" to "${change.to}" has no ABSENCE test for "${change.from}".`);
  }

  return {
    ok: errors.length === 0,
    errors,
    suite: {
      ...input,
      tests,
      changes: input.changes ?? [],
      openQuestions: input.openQuestions ?? [],
    },
  };
}

const FILLER = new Set([
  "a", "an", "the", "no", "not", "one", "two", "three", "four", "five", "any", "some", "of", "in", "x",
  // Number words customers write in Hinglish, Banglish, Taglish and Spanglish.
  "ek", "do", "teen", "char", "ekta", "ekti", "duita", "duto", "tinta", "tinte", "charta",
  "isang", "dalawang", "tatlong", "apat", "uno", "una", "dos", "tres", "cuatro",
]);

/**
 * The "nothing else in the box" question, naming the order. A model cannot tell what is extra
 * without knowing what was ordered. Measured Nov 29 in the cloud on the photo benchmark (right and
 * extra-item photos of 3 orders): "Are there any extra items?" said yes on a right parcel and no
 * on an extra orange; this wording answered all 12 looks right. These tests run in the cloud: the
 * question is long, and small on-device models answer open questions poorly.
 */
export function extrasQuestion(summary: string | undefined): string | null {
  const list = (summary ?? "").trim().replace(/\.$/, "");
  if (!list) return null;
  return `Apart from ${list.charAt(0).toLowerCase()}${list.slice(1)}, is there anything else?`;
}

/**
 * A must-not-be-there check for another variant of an item that is in the box ("No white mug" next to
 * "Pink marble mug") runs in the cloud. Telling two variants of one item apart in a cluttered parcel is
 * the near-identical case small on-device models get wrong. Measured Nov 29 on the demo parcel: Gemini
 * Nano answered "Is there a white mug with a blue flower?" yes on the right parcel in 5 of 6 looks (a
 * cup printed on the coffee sachet) and flipped between looks live; cloud Gemini was right on all 6
 * demo photos, twice each. Question validation cannot catch it: on the product photos alone the
 * question passes. The seller can still move the check back to the device on review.
 */
export function routeVariantAbsence(tests: Test[]): void {
  const inBox = tests.filter((t) => t.type === "PRESENCE" || t.type === "ATTRIBUTE" || t.type === "COUNT");
  for (const t of tests) {
    if (t.type !== "ABSENCE" || t.oracle !== "DEVICE") continue;
    const item = new Set(keyWords(t.item ?? ""));
    if (inBox.some((b) => keyWords(b.item ?? "").some((w) => item.has(w)))) t.oracle = "CLOUD";
  }
}

/**
 * True when a change only alters how many: "2 beeswax candles" to "3 beeswax candles", "two yellow
 * mugs" to "one yellow mug". Measured Nov 29 in the chat benchmark: without this, the change rule
 * pushed the compiler to invent checks like "No 2 beeswax candles", which can block a right parcel.
 */
export function isQuantityChange(change: { from: string; to: string }): boolean {
  const from = new Set(keyWords(change.from));
  const to = new Set(keyWords(change.to));
  return from.size > 0 && from.size === to.size && [...from].every((w) => to.has(w));
}

/** Content words of an item phrase: "one blue notebook" and "No blue notebook" both give [blue, notebook]. */
export function keyWords(phrase: string): string[] {
  return phrase
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !FILLER.has(w) && !/^\d+$/.test(w))
    .map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));
}

export function checkProbe(p: Probe, where: string, type: TestType, errors: string[]) {
  if (!p.id) errors.push(`${where}: probe without id.`);
  if (!p.question || p.question.length < 8) errors.push(`${where}: probe ${p.id} has no usable question.`);
  if (p.kind === "yesno") {
    if (p.pass !== "yes" && p.pass !== "no") errors.push(`${where}: probe ${p.id} pass must be yes or no.`);
    if ((type === "ABSENCE" || type === "NO_EXTRAS") && p.pass !== "no") {
      errors.push(`${where}: probe ${p.id} must pass on "no" for ${type}.`);
    }
  } else if (p.kind === "count") {
    if (!(COUNT_CHOICES as readonly string[]).includes(p.pass) || p.pass === "unsure") {
      errors.push(`${where}: probe ${p.id} count pass must be one of 0, 1, 2, 3, 4+.`);
    }
  } else {
    errors.push(`${where}: probe ${p.id} has unknown kind.`);
  }
}

/** Probes that run on the device for a suite. */
export function deviceProbes(suite: TestSuite): Probe[] {
  return suite.tests.filter((t) => t.oracle === "DEVICE").flatMap((t) => t.probes);
}
