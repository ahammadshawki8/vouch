import { describe, expect, it } from "vitest";
import {
  FINAL_FRAMES,
  agreedVerdict,
  cloudTargets,
  combineFrames,
  finalCheckSettled,
  reconcileFinal,
  sealReadiness,
  sendToCloud,
  sealVerdicts,
} from "./escalation";
import { evaluateFrame } from "./evaluate";
import { evaluateGate } from "./gate";
import { initialSmoothing, overrideAll, attest, stableVerdicts } from "./smoothing";
import { notebookSuite } from "./fixtures";
import type { Test, Verdict } from "./types";

/** The reference suite after question validation moved "Green notebook" (t1) to the cloud. */
function rerouted(): Test[] {
  return notebookSuite().tests.map((t) => (t.id === "t1" ? { ...t, oracle: "CLOUD" as const } : t));
}

const allPass: Record<string, Verdict> = { t1: "PASS", t2: "PASS", t3: "PASS", t4: "PASS", t5: "ATTESTED" };

describe("cloudTargets", () => {
  it("takes every CLOUD test, whatever it showed before", () => {
    const tests = rerouted();
    expect(cloudTargets(tests, { ...allPass, t1: "UNCERTAIN" }).map((t) => t.id)).toEqual(["t1"]);
    expect(cloudTargets(tests, { ...allPass, t1: "FAIL" }).map((t) => t.id)).toEqual(["t1"]);
    expect(cloudTargets(tests, allPass).map((t) => t.id)).toEqual(["t1"]);
  });

  it("adds camera tests that are still unsure, never ones that pass or fail", () => {
    const tests = rerouted();
    const v = { ...allPass, t3: "UNCERTAIN" as Verdict, t4: "FAIL" as Verdict };
    expect(cloudTargets(tests, v).map((t) => t.id)).toEqual(["t1", "t3"]);
  });

  it("treats a missing verdict as unsure", () => {
    expect(cloudTargets(notebookSuite().tests, {}).map((t) => t.id)).toEqual(["t1", "t2", "t3", "t4"]);
  });

  it("never sends a hand check to the cloud", () => {
    const ids = cloudTargets(rerouted(), { t5: "UNCERTAIN" }).map((t) => t.id);
    expect(ids).not.toContain("t5");
  });
});

describe("final check on fresh frames", () => {
  it("needs 2 of 3 frames to agree", () => {
    expect(agreedVerdict(["PASS", "PASS", "FAIL"])).toBe("PASS");
    expect(agreedVerdict(["FAIL", "PASS", "FAIL"])).toBe("FAIL");
    expect(agreedVerdict(["PASS", "FAIL", "UNCERTAIN"])).toBe("UNCERTAIN");
    expect(agreedVerdict(["PASS"])).toBe("UNCERTAIN");
    expect(agreedVerdict([])).toBe("UNCERTAIN");
  });

  it("combines frames for device tests only and counts a missing answer as unsure", () => {
    const tests = rerouted();
    const frames = [
      { t2: "PASS", t3: "PASS", t4: "PASS" },
      { t2: "PASS", t3: "FAIL" },
      { t2: "PASS", t3: "FAIL", t4: "FAIL" },
    ] as Record<string, Verdict>[];
    expect(combineFrames(tests, frames)).toEqual({ t2: "PASS", t3: "FAIL", t4: "UNCERTAIN" });
  });

  it("stops early only when a third frame cannot change the outcome", () => {
    const tests = rerouted();
    const same = { t2: "PASS", t3: "PASS", t4: "PASS" } as Record<string, Verdict>;
    expect(finalCheckSettled(tests, [])).toBe(false);
    expect(finalCheckSettled(tests, [same])).toBe(false);
    expect(finalCheckSettled(tests, [same, same])).toBe(true);
    expect(finalCheckSettled(tests, [same, { ...same, t4: "FAIL" }])).toBe(false);
    expect(finalCheckSettled(tests, [same, same, { ...same, t4: "FAIL" }])).toBe(true);
    expect(FINAL_FRAMES).toBe(3);
  });

  it("is settled at once when no test runs on the device", () => {
    const tests = notebookSuite().tests.map((t) => ({ ...t, oracle: t.oracle === "DEVICE" ? ("CLOUD" as const) : t.oracle }));
    expect(finalCheckSettled(tests, [{}, {}])).toBe(true);
  });
});

describe("sealVerdicts", () => {
  const tests = rerouted();

  it("uses the cloud verdict for cloud targets and the final check for device tests", () => {
    const live = { t1: "UNCERTAIN", t2: "PASS", t3: "PASS", t4: "PASS", t5: "ATTESTED" } as Record<string, Verdict>;
    const final = { t2: "PASS", t3: "UNCERTAIN", t4: "PASS" } as Record<string, Verdict>;
    const targets = cloudTargets(tests, { ...live, ...final });
    const cloud = { t1: "PASS", t3: "PASS" } as Record<string, Verdict>;
    const v = sealVerdicts(tests, live, final, targets, cloud);
    expect(v).toEqual({ t1: "PASS", t2: "PASS", t3: "PASS", t4: "PASS", t5: "ATTESTED" });
    expect(evaluateGate(tests, v).approved).toBe(true);
  });

  it("keeps a cloud target UNCERTAIN when the cloud did not answer, so offline blocks", () => {
    const live = { ...allPass, t1: "PASS" } as Record<string, Verdict>; // an older cloud verdict
    const targets = cloudTargets(tests, live);
    const v = sealVerdicts(tests, live, { t2: "PASS", t3: "PASS", t4: "PASS" }, targets, {});
    expect(v.t1).toBe("UNCERTAIN");
    const gate = evaluateGate(tests, v);
    expect(gate.approved).toBe(false);
    expect(gate.reasons).toEqual(["Not confirmed yet: Green notebook"]);
  });

  it("blocks the wrong parcel when the cloud sees the wrong notebook", () => {
    const blueBox = { p1: "no" }; // the cloud is asked "a notebook with a green cover?" and says no
    const targets = cloudTargets(tests, allPass);
    const cloud = evaluateFrame(targets, blueBox);
    const v = sealVerdicts(tests, allPass, { t2: "PASS", t3: "PASS", t4: "PASS" }, targets, cloud);
    expect(v.t1).toBe("FAIL");
    expect(evaluateGate(tests, v).reasons).toEqual(["Wrong variant: Green notebook"]);
  });

  it("lets a fresh-frame failure block even when the live checklist passed", () => {
    const targets = cloudTargets(tests, allPass);
    const v = sealVerdicts(tests, allPass, { t2: "PASS", t3: "FAIL", t4: "PASS" }, targets, { t1: "PASS" });
    expect(evaluateGate(tests, v).approved).toBe(false);
  });
});

describe("overrideAll", () => {
  it("applies seal verdicts and keeps seller confirmations", () => {
    let s = initialSmoothing(["t1", "t2", "t5"]);
    s = attest(s, "t5");
    s = overrideAll(s, { t1: "PASS", t2: "FAIL", t5: "UNCERTAIN" });
    expect(stableVerdicts(s)).toEqual({ t1: "PASS", t2: "FAIL", t5: "ATTESTED" });
  });
});

describe("sealReadiness", () => {
  const tests = rerouted();

  it("lets the seller seal when only cloud tests are open and online", () => {
    const r = sealReadiness(tests, { ...allPass, t1: "UNCERTAIN" }, true);
    expect(r.ready).toBe(true);
    expect(r.cloud.map((t) => t.id)).toEqual(["t1"]);
    expect(r.reasons).toEqual([]);
  });

  it("blocks offline when a test needs the cloud, and says so", () => {
    const r = sealReadiness(tests, { ...allPass, t1: "UNCERTAIN" }, false);
    expect(r.ready).toBe(false);
    expect(r.offlineBlocked).toBe(true);
    expect(r.reasons).toEqual(["Needs the cloud, you are offline: Green notebook"]);
  });

  it("seals offline when every test runs on the device and passes", () => {
    const r = sealReadiness(notebookSuite().tests, allPass, false);
    expect(r.ready).toBe(true);
    expect(r.cloud).toEqual([]);
  });

  it("an unsure camera test goes to the cloud online; offline the device keeps looking", () => {
    const v = { ...allPass, t1: "UNCERTAIN" as Verdict, t3: "UNCERTAIN" as Verdict };
    const on = sealReadiness(tests, v, true);
    expect(on.ready).toBe(true);
    expect(on.cloud.map((t) => t.id)).toEqual(["t1", "t3"]);
    const off = sealReadiness(tests, v, false);
    expect(off.ready).toBe(false);
    expect(off.cloud.map((t) => t.id)).toEqual(["t1"]);
    expect(off.reasons).toEqual([
      "Not confirmed yet: Black pen x 2",
      "Needs the cloud, you are offline: Green notebook",
    ]);
  });

  it("offline, a CLOUD test with an older cloud verdict still needs the cloud", () => {
    const r = sealReadiness(tests, allPass, false);
    expect(r.ready).toBe(false);
    expect(r.reasons).toEqual(["Needs the cloud, you are offline: Green notebook"]);
  });

  it("a failing camera test and an unconfirmed hand check block pressing", () => {
    const r = sealReadiness(tests, { ...allPass, t3: "FAIL", t5: "UNCERTAIN" }, true);
    expect(r.ready).toBe(false);
    expect(r.reasons).toEqual(["Wrong quantity: Black pen x 2", "Confirm by hand: Gift note included"]);
  });

  it("a CLOUD test that failed at an earlier seal is checked again, so it does not block pressing", () => {
    expect(sealReadiness(tests, { ...allPass, t1: "FAIL" }, true).ready).toBe(true);
  });

  it("an empty checklist never seals", () => {
    expect(sealReadiness([], {}, true).ready).toBe(false);
  });
});

describe("the device contradicting itself", () => {
  it("turns a live pass that fails at the final check into unsure, so the cloud decides", () => {
    const final = reconcileFinal({ t2: "FAIL", t3: "PASS" }, { t2: "PASS", t3: "PASS" });
    expect(final).toEqual({ t2: "UNCERTAIN", t3: "PASS" });
    const targets = cloudTargets(notebookSuite().tests, { ...allPass, ...final }).map((t) => t.id);
    expect(targets).toContain("t2");
  });

  it("keeps a failure the device saw live and at the final check", () => {
    expect(reconcileFinal({ t2: "FAIL" }, { t2: "FAIL" })).toEqual({ t2: "FAIL" });
    expect(reconcileFinal({ t2: "FAIL" }, {})).toEqual({ t2: "FAIL" });
  });

  it("never turns a failure into a pass: the cloud must still pass it for the gate", () => {
    const tests = notebookSuite().tests;
    const final = reconcileFinal({ t2: "FAIL" }, { t2: "PASS" });
    const targets = cloudTargets(tests, { ...allPass, ...final });
    const verdicts = sealVerdicts(tests, allPass, final, targets, {});
    expect(verdicts.t2).toBe("UNCERTAIN");
    expect(evaluateGate(tests, verdicts).approved).toBe(false);
  });
});

describe("seller sends a check online", () => {
  it("moves a camera test to the cloud and marks it", () => {
    const tests = sendToCloud(notebookSuite().tests, "t2");
    const t2 = tests.find((t) => t.id === "t2")!;
    expect(t2.oracle).toBe("CLOUD");
    expect(t2.movedBySeller).toBe(true);
  });

  it("leaves hand checks alone", () => {
    const before = notebookSuite().tests;
    const after = sendToCloud(before, "t5");
    expect(after.find((t) => t.id === "t5")).toEqual(before.find((t) => t.id === "t5"));
  });

  it("no longer blocks pressing seal online once moved; offline it waits for the internet", () => {
    const tests = sendToCloud(notebookSuite().tests, "t2");
    const live = { ...allPass, t2: "FAIL" as Verdict };
    expect(sealReadiness(tests, live, true).ready).toBe(true);
    expect(sealReadiness(tests, live, false).offlineBlocked).toBe(true);
  });
});
