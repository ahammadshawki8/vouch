import type { FrameVerdicts, Order, Receipt, Source, Test, Verdict } from "../core/types";
import { checkLabel, evaluateGate } from "../core/gate";
import { evaluateFrame } from "../core/evaluate";
import {
  FINAL_FRAMES,
  cloudTargets,
  combineFrames,
  finalCheckSettled,
  isCameraTest,
  reconcileFinal,
  sealReadiness,
  sealVerdicts,
} from "../core/escalation";
import { overrideAll, stableVerdicts, type SmoothingState } from "../core/smoothing";
import { groupProbes, runProbes } from "../ai/probeRunner";
import { escalate } from "../ai/escalate";
import { newId, repo } from "../data/repo";
import { friendlyError } from "../lib/errors";

/** What the seal is doing right now, for the pack station to show. */
export type SealStage =
  | { phase: "final"; look: number; of: number }
  | { phase: "cloud"; testIds: string[] }
  | { phase: "saving" };

/**
 * none: no test needed the cloud. done: the cloud answered every test it was asked.
 * offline: tests needed the cloud and the browser is offline. failed: a cloud call failed.
 */
export type CloudStatus = "none" | "done" | "offline" | "failed";

export interface SealInput {
  order: Order;
  /** The live checklist state. The checks at seal are applied on top of it. */
  smoothing: SmoothingState;
  /** Grab a fresh base64 JPEG of the box. */
  capture: () => string;
  /** Where camera checks run in this session. */
  where: "device" | "cloud";
  online: boolean;
  onStage?: (stage: SealStage) => void;
}

interface SealCommon {
  /** The checklist state after the checks at seal, for the pack station to show. */
  smoothing: SmoothingState;
  cloud: CloudStatus;
  /** Ids of the tests the cloud decided (or should have decided) at seal. */
  cloudTests: string[];
  /** First error from a model call at seal, if any. */
  error?: string;
}

export type SealOutcome =
  | ({ ok: true; receipt: Receipt } & SealCommon)
  | ({ ok: false; reasons: string[] } & SealCommon);

export interface SealChecksInput {
  tests: Test[];
  /** The live checklist verdicts before sealing. Empty when there was no live loop (benchmark). */
  live: Record<string, Verdict>;
  /** The order's sources, for the product photos sent with cloud re-checks. */
  sources: Source[];
  capture: () => string;
  where: "device" | "cloud";
  online: boolean;
  onStage?: (stage: SealStage) => void;
  /** Called before the cloud re-check with the number of cloud calls it will make (benchmark pacing). */
  beforeCloud?: (calls: number) => Promise<void>;
}

export interface SealChecks {
  /** The verdicts the gate decides on. */
  verdicts: Record<string, Verdict>;
  /** The last fresh frame: the receipt photo. */
  photo: string;
  cloud: CloudStatus;
  cloudTests: string[];
  error?: string;
}

/**
 * The checks behind the Seal button, without saving anything. The benchmark runs exactly this as
 * the Vouch hybrid configuration.
 * 1. Final check: up to 3 fresh frames on the device; 2 must agree for each camera test.
 * 2. Cloud re-check: CLOUD tests and camera tests still unsure, with the last frame and product photos.
 */
export async function runSealChecks({
  tests,
  live,
  sources,
  capture,
  where,
  online,
  onStage,
  beforeCloud,
}: SealChecksInput): Promise<SealChecks> {
  const deviceTests = tests.filter((t) => isCameraTest(t) && t.oracle === "DEVICE");
  const probes = deviceTests.flatMap((t) => t.probes);
  const frames: FrameVerdicts[] = [];
  let photo = capture();
  let error: string | undefined;
  if (probes.length > 0) {
    for (let i = 0; i < FINAL_FRAMES && !finalCheckSettled(tests, frames); i++) {
      onStage?.({ phase: "final", look: i + 1, of: FINAL_FRAMES });
      if (i > 0) photo = capture();
      try {
        const { answers } = await runProbes(probes, photo, where, "final");
        frames.push(evaluateFrame(deviceTests, answers));
      } catch (e) {
        // A failed look counts as unsure for every test on it.
        frames.push({});
        error ??= friendlyError(e);
      }
    }
  }
  const final = reconcileFinal(combineFrames(tests, frames), live);

  const targets = cloudTargets(tests, { ...live, ...final });
  let cloudVerdicts: FrameVerdicts = {};
  let cloud: CloudStatus = "none";
  if (targets.length > 0) {
    if (!online) cloud = "offline";
    else {
      onStage?.({ phase: "cloud", testIds: targets.map((t) => t.id) });
      await beforeCloud?.(targets.reduce((n, t) => n + groupProbes(t.probes).length, 0));
      const result = await escalate(targets, photo, sources);
      cloudVerdicts = evaluateFrame(targets, result.answers);
      cloud = result.failed.length > 0 ? "failed" : "done";
      error ??= result.error;
    }
  }
  return {
    verdicts: sealVerdicts(tests, live, final, targets, cloudVerdicts),
    photo,
    cloud,
    cloudTests: targets.map((t) => t.id),
    error,
  };
}

/**
 * Seal the parcel. Models observe, the gate decides.
 *
 * 1. Final check: the device looks at up to 3 fresh frames; 2 must agree for each camera test.
 * 2. Cloud re-check: CLOUD tests and camera tests still unsure go to cloud Gemini with the last
 *    fresh frame and the test's product photos. Offline, they stay UNCERTAIN.
 * 3. The gate: approved only when every test is PASS or ATTESTED. Then the receipt is written.
 */
export async function sealParcel({ order, smoothing, capture, where, online, onStage }: SealInput): Promise<SealOutcome> {
  const suite = order.suite;
  if (!suite) return { ok: false, reasons: ["This order has no checklist."], smoothing, cloud: "none", cloudTests: [] };
  const tests = suite.tests;
  const live = stableVerdicts(smoothing);

  // Never spend model calls on a parcel that is already blocked.
  const ready = sealReadiness(tests, live, online);
  if (!ready.ready) {
    return {
      ok: false,
      reasons: ready.reasons,
      smoothing,
      cloud: ready.offlineBlocked ? "offline" : "none",
      cloudTests: ready.cloud.map((t) => t.id),
    };
  }

  // 1 and 2: final check on fresh frames, then the cloud re-check.
  const checked = await runSealChecks({ tests, live, sources: order.sources, capture, where, online, onStage });
  const { verdicts, photo, cloud, error } = checked;

  // 3. The gate.
  const next = overrideAll(smoothing, verdicts);
  const common: SealCommon = { smoothing: next, cloud, cloudTests: checked.cloudTests, error };
  const gate = evaluateGate(tests, verdicts);
  if (!gate.approved) return { ok: false, reasons: gate.reasons, ...common };

  onStage?.({ phase: "saving" });
  const byCloud = new Set(common.cloudTests);
  const receipt: Receipt = {
    id: newId("vch"),
    orderId: order.id,
    sealedAt: Date.now(),
    photo,
    items: tests.map((t) => ({
      label: checkLabel(t),
      verdict: verdicts[t.id],
      checkedBy: byCloud.has(t.id) ? "CLOUD" : t.oracle,
    })),
  };
  await repo().saveReceipt(receipt);
  await repo().saveOrder({ ...order, status: "vouched", receiptId: receipt.id });
  return { ok: true, receipt, ...common };
}
