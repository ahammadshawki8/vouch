import { checkLabel, evaluateGate } from "./gate";
import { SMOOTHING_AGREE } from "./smoothing";
import type { FrameVerdicts, Test, Verdict } from "./types";

/**
 * What happens when the seller presses "Seal the parcel". Pure decisions only; the model calls
 * live in src/runtime/seal.ts.
 *
 * 1. Final check: the device looks at up to FINAL_FRAMES fresh frames. For every camera test,
 *    2 of those frames must agree, otherwise the test is unsure.
 * 2. Cloud re-check: every CLOUD test, and every camera test still unsure after step 1, is asked
 *    again by cloud Gemini on the last fresh frame, when online.
 * 3. The gate decides on the result. Anything the cloud did not answer stays UNCERTAIN and blocks.
 */
export const FINAL_FRAMES = 3;

/** A test the camera can check: it has questions and is not a hand check. */
export function isCameraTest(t: Test): boolean {
  return t.type !== "ATTESTATION" && t.oracle !== "HUMAN" && t.probes.length > 0;
}

/**
 * The tests the cloud decides at seal: every CLOUD test, whatever it showed before (an earlier
 * cloud verdict belongs to an earlier frame), and every camera test that is still unsure.
 */
export function cloudTargets(tests: Test[], verdicts: Record<string, Verdict>): Test[] {
  return tests.filter(
    (t) => isCameraTest(t) && (t.oracle === "CLOUD" || (verdicts[t.id] ?? "UNCERTAIN") === "UNCERTAIN"),
  );
}

/** The verdict at least `agree` of the fresh frames give a test, or UNCERTAIN when none reach it. */
export function agreedVerdict(seen: Verdict[], agree = SMOOTHING_AGREE): Verdict {
  const counts = new Map<Verdict, number>();
  for (const v of seen) counts.set(v, (counts.get(v) ?? 0) + 1);
  for (const [v, n] of counts) if (n >= agree) return v;
  return "UNCERTAIN";
}

/**
 * Combine the fresh frames of the final check into one verdict per camera test the device checks.
 * A frame with no answer for a test (the look failed) counts as unsure for it.
 */
export function combineFrames(tests: Test[], frames: FrameVerdicts[], agree = SMOOTHING_AGREE): FrameVerdicts {
  const out: FrameVerdicts = {};
  for (const t of tests) {
    if (!isCameraTest(t) || t.oracle !== "DEVICE") continue;
    out[t.id] = agreedVerdict(
      frames.map((f) => f[t.id] ?? "UNCERTAIN"),
      agree,
    );
  }
  return out;
}

/**
 * The device contradicting itself is doubt, not evidence. A device test the live checklist showed
 * as passing, that the final check now sees failing, becomes unsure, so the cloud decides it at
 * seal. A test the device fails both live and at the final check stays failed and blocks.
 * Measured on the demo parcel: a printed cup on a coffee sachet made Gemini Nano report a white
 * mug in some looks and not others, while cloud Gemini answered right on every photo.
 */
export function reconcileFinal(final: FrameVerdicts, live: Record<string, Verdict>): FrameVerdicts {
  const out: FrameVerdicts = { ...final };
  for (const [id, v] of Object.entries(final)) {
    if (v === "FAIL" && live[id] === "PASS") out[id] = "UNCERTAIN";
  }
  return out;
}

/** Move one test to the cloud checker, at the seller's request. Returns the new test list. */
export function sendToCloud(tests: Test[], testId: string): Test[] {
  return tests.map((t) => (t.id === testId && isCameraTest(t) ? { ...t, oracle: "CLOUD" as const, movedBySeller: true } : t));
}

/**
 * True when more fresh frames cannot change the outcome: every device test already has `agree`
 * matching verdicts, so no other verdict can reach `agree` within FINAL_FRAMES frames.
 * Saves a look on most seals without changing what 3 frames would decide.
 */
export function finalCheckSettled(
  tests: Test[],
  frames: FrameVerdicts[],
  total = FINAL_FRAMES,
  agree = SMOOTHING_AGREE,
): boolean {
  const left = total - frames.length;
  if (left <= 0) return true;
  // With this many frames left, a verdict not seen yet could still reach `agree`.
  if (left >= agree) return false;
  for (const t of tests) {
    if (!isCameraTest(t) || t.oracle !== "DEVICE") continue;
    const counts = new Map<Verdict, number>();
    for (const f of frames) {
      const v = f[t.id] ?? "UNCERTAIN";
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    const best = Math.max(0, ...counts.values());
    if (best < agree) return false;
    for (const n of counts.values()) if (n < best && n + left >= agree) return false;
  }
  return true;
}

/**
 * The verdicts the gate sees at seal.
 * - Camera tests the device checks take the final check verdict.
 * - Cloud targets take the cloud verdict, or UNCERTAIN when the cloud did not answer (offline,
 *   error), never an older verdict.
 * - Hand checks keep what the seller confirmed.
 */
export function sealVerdicts(
  tests: Test[],
  live: Record<string, Verdict>,
  final: FrameVerdicts,
  targets: Test[],
  cloud: FrameVerdicts,
): Record<string, Verdict> {
  const out: Record<string, Verdict> = {};
  const targetIds = new Set(targets.map((t) => t.id));
  for (const t of tests) {
    if (targetIds.has(t.id)) out[t.id] = cloud[t.id] ?? "UNCERTAIN";
    else if (t.id in final) out[t.id] = final[t.id];
    else out[t.id] = live[t.id] ?? "UNCERTAIN";
  }
  return out;
}

export interface SealReadiness {
  /** The seal button can be pressed. */
  ready: boolean;
  /**
   * Online: the tests the cloud would decide if the seller sealed now.
   * Offline: the CLOUD tests, which cannot be decided until the browser is back online.
   */
  cloud: Test[];
  /** Offline while CLOUD tests exist, so they cannot be decided. */
  offlineBlocked: boolean;
  /** Why the button cannot be pressed yet, one line per blocking test. */
  reasons: string[];
}

/**
 * Can the seller press seal? Pressing runs the final check and the cloud re-check, so a camera
 * test that is still unsure does not block pressing when online: it goes to the cloud.
 * What blocks: a camera test the device sees failing, a hand check not confirmed yet, and any
 * CLOUD test while offline. Offline, a camera test that is still unsure blocks as usual: the device
 * keeps looking. A CLOUD test that failed at an earlier seal does not block pressing online,
 * because it is checked again on the new frame.
 */
export function sealReadiness(tests: Test[], verdicts: Record<string, Verdict>, online: boolean): SealReadiness {
  const cloud = online
    ? cloudTargets(tests, verdicts)
    : tests.filter((t) => isCameraTest(t) && t.oracle === "CLOUD");
  const cloudIds = new Set(cloud.map((t) => t.id));
  const gate = evaluateGate(
    tests.filter((t) => !cloudIds.has(t.id)),
    verdicts,
  );
  const offlineBlocked = !online && cloud.length > 0;
  const reasons = [...gate.reasons];
  if (offlineBlocked) {
    for (const t of cloud) reasons.push(`Needs the cloud, you are offline: ${checkLabel(t)}`);
  }
  return {
    ready: tests.length > 0 && gate.failed.length === 0 && gate.uncertain.length === 0 && !offlineBlocked,
    cloud,
    offlineBlocked,
    reasons,
  };
}
