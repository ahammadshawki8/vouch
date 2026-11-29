import { describe, expect, it } from "vitest";
import { evaluateFrame, probeOutcome, testVerdict } from "./evaluate";
import { attest, initialSmoothing, override, stableVerdicts, stepSmoothing } from "./smoothing";
import { evaluateGate } from "./gate";
import { deviceProbes, validateSuite } from "./validateSuite";
import { notebookSuite } from "./fixtures";
import type { Test } from "./types";

const suite = notebookSuite();
const byId = (id: string) => suite.tests.find((t) => t.id === id) as Test;

const correctBox = { p1: "yes", p2: "no", p3: "2", p4: "yes" };
const wrongBox = { p1: "no", p2: "yes", p3: "1", p4: "yes" };

describe("probeOutcome", () => {
  it("passes yes/no probes on the expected answer", () => {
    expect(probeOutcome(byId("t1").probes[0], "yes")).toBe("pass");
    expect(probeOutcome(byId("t1").probes[0], "no")).toBe("fail");
  });
  it("treats unsure, missing and junk answers as unknown", () => {
    const p = byId("t1").probes[0];
    expect(probeOutcome(p, "unsure")).toBe("unknown");
    expect(probeOutcome(p, undefined)).toBe("unknown");
    expect(probeOutcome(p, "maybe")).toBe("unknown");
  });
  it("normalizes case and whitespace", () => {
    expect(probeOutcome(byId("t1").probes[0], "  YES ")).toBe("pass");
  });
  it("checks count probes by exact choice", () => {
    const p = byId("t3").probes[0];
    expect(probeOutcome(p, "2")).toBe("pass");
    expect(probeOutcome(p, "1")).toBe("fail");
    expect(probeOutcome(p, "4+")).toBe("fail");
  });
});

describe("testVerdict", () => {
  it("fails when any probe fails, even if another is unsure", () => {
    const t: Test = {
      ...byId("t1"),
      probes: [
        { id: "a", kind: "yesno", question: "Is there a green notebook?", pass: "yes" },
        { id: "b", kind: "yesno", question: "Is the notebook spiral bound?", pass: "yes" },
      ],
    };
    expect(testVerdict(t, { a: "unsure", b: "no" })).toBe("FAIL");
    expect(testVerdict(t, { a: "yes", b: "unsure" })).toBe("UNCERTAIN");
    expect(testVerdict(t, { a: "yes", b: "yes" })).toBe("PASS");
  });
  it("never decides an attestation", () => {
    expect(testVerdict(byId("t5"), {})).toBe("UNCERTAIN");
  });
});

describe("evaluateFrame", () => {
  it("catches the wrong notebook and the missing pen", () => {
    const v = evaluateFrame(suite.tests, wrongBox);
    expect(v).toEqual({ t1: "FAIL", t2: "FAIL", t3: "FAIL", t4: "PASS" });
  });
  it("passes a correct box and skips attestations", () => {
    const v = evaluateFrame(suite.tests, correctBox);
    expect(v).toEqual({ t1: "PASS", t2: "PASS", t3: "PASS", t4: "PASS" });
  });
  it("skips tests that got no answers on this frame", () => {
    expect(evaluateFrame(suite.tests, { p1: "yes" })).toEqual({ t1: "PASS" });
  });
});

describe("smoothing", () => {
  const ids = suite.tests.map((t) => t.id);

  it("starts uncertain and needs 2 of 3 frames to change", () => {
    let s = initialSmoothing(ids);
    s = stepSmoothing(s, { t1: "PASS" });
    expect(s.tracks.t1.stable).toBe("UNCERTAIN");
    s = stepSmoothing(s, { t1: "PASS" });
    expect(s.tracks.t1.stable).toBe("PASS");
  });

  it("ignores a single bad frame", () => {
    let s = initialSmoothing(ids);
    s = stepSmoothing(s, { t1: "PASS" });
    s = stepSmoothing(s, { t1: "PASS" });
    s = stepSmoothing(s, { t1: "FAIL" });
    expect(s.tracks.t1.stable).toBe("PASS");
    s = stepSmoothing(s, { t1: "PASS" });
    expect(s.tracks.t1.stable).toBe("PASS");
  });

  it("flips when the box really changes", () => {
    let s = initialSmoothing(ids);
    for (let i = 0; i < 3; i++) s = stepSmoothing(s, { t2: "PASS" });
    s = stepSmoothing(s, { t2: "FAIL" });
    s = stepSmoothing(s, { t2: "FAIL" });
    expect(s.tracks.t2.stable).toBe("FAIL");
    expect(s.tracks.t2.changedAt).toBe(5);
  });

  it("keeps attestations final", () => {
    let s = attest(initialSmoothing(ids), "t5");
    s = stepSmoothing(s, { t5: "FAIL" });
    s = stepSmoothing(s, { t5: "FAIL" });
    expect(s.tracks.t5.stable).toBe("ATTESTED");
  });

  it("lets a cloud re-check override", () => {
    const s = override(initialSmoothing(ids), "t3", "PASS");
    expect(stableVerdicts(s).t3).toBe("PASS");
  });
});

describe("approval gate", () => {
  it("blocks while anything is uncertain", () => {
    const g = evaluateGate(suite.tests, { t1: "PASS", t2: "PASS", t3: "PASS", t4: "PASS" });
    expect(g.approved).toBe(false);
    expect(g.uncertain).toEqual(["t5"]);
    expect(g.reasons[0]).toContain("Confirm by hand");
  });

  it("approves when everything passed or was attested", () => {
    const g = evaluateGate(suite.tests, { t1: "PASS", t2: "PASS", t3: "PASS", t4: "PASS", t5: "ATTESTED" });
    expect(g.approved).toBe(true);
  });

  it("explains failures in the seller's terms", () => {
    const g = evaluateGate(suite.tests, { t1: "FAIL", t2: "FAIL", t3: "FAIL", t4: "PASS", t5: "ATTESTED" });
    expect(g.approved).toBe(false);
    expect(g.reasons).toEqual([
      "Wrong variant: Green notebook",
      "Remove from the box: Blue notebook",
      "Wrong quantity: Black pen x 2",
    ]);
  });

  it("never approves an empty suite", () => {
    expect(evaluateGate([], {}).approved).toBe(false);
  });
});

describe("validateSuite", () => {
  it("accepts the reference suite", () => {
    const r = validateSuite(suite);
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it("requires an ABSENCE test for every customer change", () => {
    const broken = { ...suite, tests: suite.tests.filter((t) => t.type !== "ABSENCE") };
    const r = validateSuite(broken);
    expect(r.ok).toBe(false);
    expect(r.errors.join(" ")).toContain("no ABSENCE test");
  });

  it("forces attestations to the seller and strips their probes", () => {
    const odd = {
      ...suite,
      tests: suite.tests.map((t) =>
        t.id === "t5" ? { ...t, oracle: "DEVICE" as const, probes: [{ id: "x", kind: "yesno" as const, question: "Is there a note?", pass: "yes" }] } : t,
      ),
    };
    const r = validateSuite(odd);
    const t5 = r.suite.tests.find((t) => t.id === "t5")!;
    expect(t5.oracle).toBe("HUMAN");
    expect(t5.probes).toEqual([]);
  });

  it("routes large counts to the cloud", () => {
    const big = {
      ...suite,
      tests: suite.tests.map((t) =>
        t.id === "t3" ? { ...t, expectedCount: 6, probes: [{ ...t.probes[0], pass: "4+" }] } : t,
      ),
    };
    const r = validateSuite(big);
    expect(r.suite.tests.find((t) => t.id === "t3")!.oracle).toBe("CLOUD");
  });

  it("routes small counts to the cloud too, and leaves other device tests alone", () => {
    const r = validateSuite(suite);
    const oracle = (id: string) => r.suite.tests.find((t) => t.id === id)!.oracle;
    expect(oracle("t3")).toBe("CLOUD"); // two black pens
    expect([oracle("t1"), oracle("t4")]).toEqual(["DEVICE", "DEVICE"]);
  });

  it("sends a must-not-be-there check for another variant of an item in the box to the cloud", () => {
    const r = validateSuite(suite);
    // "No blue notebook" while the green notebook is in the box.
    expect(r.suite.tests.find((t) => t.id === "t2")!.oracle).toBe("CLOUD");
  });

  it("keeps a must-not-be-there check for an unrelated item on the device", () => {
    const alone = {
      ...suite,
      changes: [],
      tests: suite.tests.map((t) => (t.id === "t2" ? { ...t, item: "scarf", label: "No red scarf" } : t)),
    };
    expect(validateSuite(alone).suite.tests.find((t) => t.id === "t2")!.oracle).toBe("DEVICE");
  });

  it("rejects an ABSENCE probe that passes on yes", () => {
    const bad = {
      ...suite,
      tests: suite.tests.map((t) => (t.id === "t2" ? { ...t, probes: [{ ...t.probes[0], pass: "yes" }] } : t)),
    };
    expect(validateSuite(bad).ok).toBe(false);
  });

  it("rejects duplicate ids and empty suites", () => {
    const dup = { ...suite, tests: [...suite.tests, suite.tests[0]] };
    expect(validateSuite(dup).ok).toBe(false);
    expect(validateSuite({ ...suite, tests: [], changes: [] }).ok).toBe(false);
  });

  it("lists only device probes for the runtime", () => {
    expect(deviceProbes(suite).map((p) => p.id)).toEqual(["p1", "p2", "p3", "p4"]);
  });
});

describe("checkLabel", () => {
  it("reads ABSENCE tests as a negative", async () => {
    const { checkLabel } = await import("./gate");
    expect(checkLabel({ type: "ABSENCE", label: "Blue notebook" })).toBe("No blue notebook");
    expect(checkLabel({ type: "ABSENCE", label: "No red cap" })).toBe("No red cap");
    expect(checkLabel({ type: "PRESENCE", label: "Blue notebook" })).toBe("Blue notebook");
  });
});

describe("change coverage matching", () => {
  it("matches quantity and negation variants of the same item", async () => {
    const { keyWords } = await import("./validateSuite");
    expect(keyWords("one blue notebook")).toEqual(["blue", "notebook"]);
    expect(keyWords("No blue notebooks")).toEqual(["blue", "notebook"]);
    const s = notebookSuite();
    const r = validateSuite({
      ...s,
      changes: [{ from: "one blue notebook", to: "one green notebook", evidence: "" }],
      tests: s.tests.map((t) => (t.id === "t2" ? { ...t, label: "No blue notebook" } : t)),
    });
    expect(r.errors).toEqual([]);
  });
});

describe("nothing-else checks", () => {
  it("run in the cloud and ask with the order named", async () => {
    const { extrasQuestion } = await import("./validateSuite");
    expect(extrasQuestion("One yellow notebook, two black pens and a thank-you card.")).toBe(
      "Apart from one yellow notebook, two black pens and a thank-you card, is there anything else?",
    );
    expect(extrasQuestion("")).toBeNull();

    const s = notebookSuite();
    s.tests.push({
      id: "t6",
      type: "NO_EXTRAS",
      label: "No extra items",
      item: "extras",
      evidence: "nothing else please",
      oracle: "DEVICE",
      probes: [{ id: "p6", kind: "yesno", question: "Are there any extra items?", pass: "no" }],
    });
    const t6 = validateSuite(s).suite.tests.find((t) => t.id === "t6")!;
    expect(t6.oracle).toBe("CLOUD");
    expect(t6.probes).toEqual([
      { id: "p6", kind: "yesno", pass: "no", question: `Apart from ${s.summary.charAt(0).toLowerCase()}${s.summary.slice(1, -1)}, is there anything else?` },
    ]);
  });
});

describe("quantity changes", () => {
  it("need no ABSENCE test, while a real replacement still does", async () => {
    const { isQuantityChange } = await import("./validateSuite");
    expect(isQuantityChange({ from: "2 beeswax candles", to: "3 beeswax candles" })).toBe(true);
    expect(isQuantityChange({ from: "two yellow mugs", to: "one yellow mug" })).toBe(true);
    expect(isQuantityChange({ from: "blue notebook", to: "green notebook" })).toBe(false);
    expect(isQuantityChange({ from: "red candle", to: "" })).toBe(false);
    expect(isQuantityChange({ from: "tinta bookmark", to: "duita bookmark" })).toBe(true);
    expect(isQuantityChange({ from: "dos velas", to: "tres velas" })).toBe(true);

    const s = notebookSuite();
    const quantityOnly = validateSuite({
      ...s,
      changes: [...s.changes, { from: "two black pens", to: "three black pens", evidence: "make it 3" }],
    });
    expect(quantityOnly.errors).toEqual([]);
    const replaced = validateSuite({
      ...s,
      tests: s.tests.filter((t) => t.type !== "ABSENCE"),
    });
    expect(replaced.ok).toBe(false);
  });

  it("accept a change in the customer's language when the ABSENCE evidence quotes it", () => {
    const s = notebookSuite();
    const r = validateSuite({
      ...s,
      changes: [{ from: "lal saree", to: "sobuj saree", evidence: "saree ta lal na, sobuj dien" }],
      tests: s.tests.map((t) => (t.id === "t2" ? { ...t, label: "No red saree", item: "saree", evidence: "saree ta lal na" } : t)),
    });
    expect(r.errors).toEqual([]);
  });
});

describe("probe grouping", () => {
  it("batches positive questions and isolates each must-not-be-there question", async () => {
    const { groupProbes } = await import("../ai/probeRunner");
    const groups = groupProbes(deviceProbes(suite)).map((g) => g.map((p) => p.id));
    expect(groups).toEqual([["p1", "p3", "p4"], ["p2"]]);
  });
});
