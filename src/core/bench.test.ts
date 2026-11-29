import { describe, expect, it } from "vitest";
import { decide, resultsTable, scoreConfig, type SceneRun } from "./bench";
import { notebookSuite } from "./fixtures";

const run = (p: Partial<SceneRun>): SceneRun => ({
  config: "E",
  order: "o1",
  scene: "right",
  sealed: true,
  unsure: false,
  deviceCalls: 3,
  cloudCalls: 0,
  ms: 1000,
  verdicts: {},
  ...p,
});

describe("decide", () => {
  const tests = notebookSuite().tests;
  it("seals when every camera test passes; the card counts as confirmed", () => {
    expect(decide(tests, { t1: "PASS", t2: "PASS", t3: "PASS", t4: "PASS" })).toEqual({ sealed: true, unsure: false });
  });
  it("tells a failure from mere uncertainty", () => {
    expect(decide(tests, { t1: "FAIL", t2: "PASS", t3: "PASS", t4: "PASS" })).toEqual({ sealed: false, unsure: false });
    expect(decide(tests, { t1: "UNCERTAIN", t2: "PASS", t3: "PASS", t4: "PASS" })).toEqual({ sealed: false, unsure: true });
  });
});

describe("scoreConfig", () => {
  const runs: SceneRun[] = [
    run({ scene: "right", sealed: true, ms: 1000 }),
    run({ scene: "right", sealed: false, unsure: true, ms: 3000 }),
    run({ scene: "wrong-color", sealed: true, cloudCalls: 2, ms: 2000 }),
    run({ scene: "missing", sealed: false, ms: 2000 }),
    run({ scene: "extra", sealed: false, ms: 2000 }),
    run({ scene: "left-in", sealed: false, ms: 2000 }),
    run({ config: "D", scene: "right", sealed: true, cloudCalls: 4 }),
  ];
  const s = scoreConfig("E", runs, 0.001);

  it("computes the headline rates on this configuration only", () => {
    expect(s.scenes).toBe(6);
    expect(s.falseApprovalRate).toBe(1 / 4);
    expect(s.falseRejectionRate).toBe(1 / 2);
    expect(s.unsureRate).toBe(1 / 6);
    expect(s.approvedFaults).toEqual({ "wrong-color": 1 });
  });

  it("computes time, calls and cost", () => {
    expect(s.medianMs).toBe(2000);
    expect(s.cloudCallsPerParcel).toBeCloseTo(2 / 6);
    expect(s.deviceCallsPerParcel).toBe(3);
    expect(s.costPer1000).toBeCloseTo((2 / 6) * 1000 * 0.001);
  });

  it("renders a Markdown table without fancy characters", () => {
    const table = resultsTable([s]);
    expect(table).toContain("| E | Vouch hybrid | 25% | 50% | 17% | 2.0 s | 0.3 | $0.33 |");
    expect(/^[\x20-\x7E\n]*$/.test(table)).toBe(true);
  });
});
