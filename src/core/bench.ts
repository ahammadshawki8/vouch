import { evaluateGate } from "./gate";
import type { Test, Verdict } from "./types";

/**
 * Benchmark scoring (pure). Each configuration looks at every box photo and decides whether the
 * parcel may be sealed. The ground truth is the file name: only `right` should seal.
 */

/** A = Nano open question, B = Nano untested questions, C = Nano tested questions, D = cloud only, E = Vouch hybrid. */
export type BenchConfig = "A" | "B" | "C" | "D" | "E";

export const CONFIG_NAMES: Record<BenchConfig, string> = {
  A: "Nano, one open question",
  B: "Nano, compiled questions, untested",
  C: "Nano, compiled questions, tested and rewritten",
  D: "Cloud only",
  E: "Vouch hybrid",
};

export const SCENES = ["right", "wrong-color", "missing", "extra", "left-in", "count"] as const;
export type Scene = (typeof SCENES)[number];

export const shouldSeal = (scene: Scene) => scene === "right";

/** How one configuration decided one photo. */
export interface SceneRun {
  config: BenchConfig;
  order: string;
  scene: Scene;
  /** The parcel would be sealed. */
  sealed: boolean;
  /** Blocked only because something stayed unsure (no test failed). */
  unsure: boolean;
  /** Model calls by where they ran. */
  deviceCalls: number;
  cloudCalls: number;
  /** Wall time to reach the decision, in ms. */
  ms: number;
  /** Per-test verdicts, for the details table. Empty for config A. */
  verdicts: Record<string, Verdict>;
  /** A model call that failed during this run (it counts as unsure, never as a pass). */
  error?: string;
}

/**
 * Sealed or not, by the real approval gate, and whether it was blocked only by uncertainty.
 * Hand checks count as confirmed: in every photo the seller has put the card in.
 */
export function decide(tests: Test[], verdicts: Record<string, Verdict>): { sealed: boolean; unsure: boolean } {
  const withHand = { ...verdicts };
  for (const t of tests) if (t.type === "ATTESTATION") withHand[t.id] = "ATTESTED";
  const gate = evaluateGate(tests, withHand);
  return { sealed: gate.approved, unsure: !gate.approved && gate.failed.length === 0 };
}

export interface ConfigScore {
  config: BenchConfig;
  name: string;
  scenes: number;
  /** Wrong parcels that would have shipped / all wrong parcels. The headline number. */
  falseApprovalRate: number;
  /** Right parcels that were blocked / all right parcels. */
  falseRejectionRate: number;
  /** Parcels blocked only by uncertainty / all parcels. */
  unsureRate: number;
  /** Median ms to a decision. */
  medianMs: number;
  cloudCallsPerParcel: number;
  deviceCallsPerParcel: number;
  /** Estimated USD per 1000 parcels for the cloud calls. */
  costPer1000: number;
  /** Wrong parcels approved, by fault, for the details table. */
  approvedFaults: Partial<Record<Scene, number>>;
}

/**
 * Price of one cloud check call in USD. Default: gemini-3.5-flash-lite paid tier, about 1,000 input
 * tokens (one 768 px frame plus the prompt) and 50 output tokens. Pass the current price when
 * publishing results.
 */
export const DEFAULT_CLOUD_CALL_USD = 0.0001;

const median = (xs: number[]) => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};
const rate = (n: number, d: number) => (d === 0 ? 0 : n / d);

export function scoreConfig(config: BenchConfig, runs: SceneRun[], cloudCallUsd = DEFAULT_CLOUD_CALL_USD): ConfigScore {
  const mine = runs.filter((r) => r.config === config);
  const wrong = mine.filter((r) => !shouldSeal(r.scene));
  const right = mine.filter((r) => shouldSeal(r.scene));
  const approvedFaults: Partial<Record<Scene, number>> = {};
  for (const r of wrong) if (r.sealed) approvedFaults[r.scene] = (approvedFaults[r.scene] ?? 0) + 1;
  const cloud = mine.reduce((n, r) => n + r.cloudCalls, 0);
  const device = mine.reduce((n, r) => n + r.deviceCalls, 0);
  return {
    config,
    name: CONFIG_NAMES[config],
    scenes: mine.length,
    falseApprovalRate: rate(wrong.filter((r) => r.sealed).length, wrong.length),
    falseRejectionRate: rate(right.filter((r) => !r.sealed).length, right.length),
    unsureRate: rate(mine.filter((r) => r.unsure).length, mine.length),
    medianMs: median(mine.map((r) => r.ms)),
    cloudCallsPerParcel: rate(cloud, mine.length),
    deviceCallsPerParcel: rate(device, mine.length),
    costPer1000: rate(cloud, mine.length) * 1000 * cloudCallUsd,
    approvedFaults,
  };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** The results table for the README, in Markdown. */
export function resultsTable(scores: ConfigScore[]): string {
  const head =
    "| Config | What | False approvals | False rejections | Unsure | Median time | Cloud calls per parcel | Cost per 1000 parcels |\n" +
    "|---|---|---|---|---|---|---|---|";
  const rows = scores.map(
    (s) =>
      `| ${s.config} | ${s.name} | ${pct(s.falseApprovalRate)} | ${pct(s.falseRejectionRate)} | ${pct(s.unsureRate)} | ${(s.medianMs / 1000).toFixed(1)} s | ${s.cloudCallsPerParcel.toFixed(1)} | $${s.costPer1000.toFixed(2)} |`,
  );
  return [head, ...rows].join("\n");
}
