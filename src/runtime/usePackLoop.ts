import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TestSuite, Verdict } from "../core/types";
import { evaluateFrame } from "../core/evaluate";
import { attest, initialSmoothing, stableVerdicts, stepSmoothing, type SmoothingState } from "../core/smoothing";
import { deviceProbes } from "../core/validateSuite";
import { runProbes } from "../ai/probeRunner";
import type { CallRecord } from "../ai/callLog";
import { captureJpeg, captureThumb, type FrameSource } from "./camera";
import { DEFAULT_MOTION, DEVICE_MOTION, frameDiff, initialMotion, stepMotion, toGray, type MotionState } from "./motion";
import { friendlyError } from "../lib/errors";

const SAMPLE_MS = 200;
const FLASH_MS = 800;

export interface PackLoop {
  verdicts: Record<string, Verdict>;
  smoothing: SmoothingState;
  motion: MotionState["phase"];
  checking: boolean;
  checks: number;
  lastCall: CallRecord | null;
  latencies: number[];
  lastFrame: string | null;
  flash: Set<string>;
  error: string | null;
  confirm: (testId: string) => void;
  /** Replace the checklist state, used to show the result of the checks at seal. */
  adopt: (next: SmoothingState) => void;
  reset: () => void;
}

/**
 * The live verification loop at the packing table.
 * Samples tiny thumbnails for motion, and when the scene settles sends one frame to the
 * runtime model with every device question at once. Answers are scored by pure code and
 * smoothed over frames before the checklist changes.
 */
export function usePackLoop(
  suite: TestSuite | undefined,
  source: FrameSource | null,
  enabled: boolean,
  where: "device" | "cloud",
): PackLoop {
  // Keyed by the test ids, not the suite object: moving a check to the cloud keeps the other rows.
  const idsKey = suite?.tests.map((t) => t.id).join("|") ?? "";
  const ids = useMemo(() => (idsKey ? idsKey.split("|") : []), [idsKey]);
  const probes = useMemo(() => (suite ? deviceProbes(suite) : []), [suite]);
  const deviceIds = useMemo(
    () => suite?.tests.filter((t) => t.oracle === "DEVICE" && t.probes.length > 0).map((t) => t.id) ?? [],
    [suite],
  );

  const [smoothing, setSmoothing] = useState(() => initialSmoothing(ids));
  const [motion, setMotion] = useState<MotionState["phase"]>("settling");
  const [checking, setChecking] = useState(false);
  const [checks, setChecks] = useState(0);
  const [lastCall, setLastCall] = useState<CallRecord | null>(null);
  const [latencies, setLatencies] = useState<number[]>([]);
  const [lastFrame, setLastFrame] = useState<string | null>(null);
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const smoothingRef = useRef(smoothing);
  smoothingRef.current = smoothing;
  const motionRef = useRef<MotionState>(initialMotion);
  const prevGray = useRef<Uint8ClampedArray | null>(null);
  const inFlight = useRef(false);
  const thumbCanvas = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setSmoothing(initialSmoothing(ids));
  }, [ids]);

  const runCheck = useCallback(async () => {
    if (!source || !suite || probes.length === 0 || inFlight.current) return;
    inFlight.current = true;
    setChecking(true);
    try {
      const jpeg = captureJpeg(source);
      const { answers, record } = await runProbes(probes, jpeg, where);
      const frame = evaluateFrame(suite.tests, answers);
      const before = stableVerdicts(smoothingRef.current);
      const next = stepSmoothing(smoothingRef.current, frame);
      const after = stableVerdicts(next);
      const newlyFailed = Object.keys(after).filter((id) => after[id] === "FAIL" && before[id] !== "FAIL");
      if (newlyFailed.length) {
        setFlash(new Set(newlyFailed));
        window.setTimeout(() => setFlash(new Set()), FLASH_MS);
      }
      smoothingRef.current = next;
      setSmoothing(next);
      setLastFrame(jpeg);
      setLastCall(record);
      setLatencies((l) => [...l, record.ms].slice(-40));
      setChecks((n) => n + 1);
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      inFlight.current = false;
      setChecking(false);
    }
  }, [source, suite, probes, where]);

  useEffect(() => {
    if (!enabled || !source) return;
    if (!thumbCanvas.current) thumbCanvas.current = document.createElement("canvas");
    const timer = window.setInterval(() => {
      const rgba = captureThumb(source, thumbCanvas.current!);
      if (rgba.length === 0) return;
      const gray = toGray(rgba);
      const diff = prevGray.current ? frameDiff(prevGray.current, gray) : 255;
      prevGray.current = gray;
      const prev = motionRef.current;
      const { state, fire } = stepMotion(prev, diff, performance.now(), where === "device" ? DEVICE_MOTION : DEFAULT_MOTION);
      // In the cloud every look is a paid, rate-limited call: once every check has settled, look
      // again only when the scene changes. On the device looks are free, so the heartbeat stays.
      const idle = fire && !prev.dirty && where === "cloud" && settled(smoothingRef.current, deviceIds);
      if (idle) {
        motionRef.current = { ...state, lastCheckAt: prev.lastCheckAt };
      } else if (fire && inFlight.current) {
        // A look is still running on the old picture: keep the change pending so it gets its own look.
        motionRef.current = { ...state, dirty: prev.dirty, lastCheckAt: prev.lastCheckAt };
      } else {
        motionRef.current = state;
        if (fire) void runCheck();
      }
      setMotion(state.phase);
    }, SAMPLE_MS);
    return () => window.clearInterval(timer);
  }, [enabled, source, runCheck, where, deviceIds]);

  const confirm = useCallback((testId: string) => {
    const next = attest(smoothingRef.current, testId);
    smoothingRef.current = next;
    setSmoothing(next);
  }, []);

  const adopt = useCallback((next: SmoothingState) => {
    smoothingRef.current = next;
    setSmoothing(next);
  }, []);

  const reset = useCallback(() => {
    const fresh = initialSmoothing(ids);
    smoothingRef.current = fresh;
    setSmoothing(fresh);
    motionRef.current = initialMotion;
    setChecks(0);
    setLatencies([]);
  }, [ids]);

  return {
    verdicts: stableVerdicts(smoothing),
    smoothing,
    motion,
    checking,
    checks,
    lastCall,
    latencies,
    lastFrame,
    flash,
    error,
    confirm,
    adopt,
    reset,
  };
}

/** Every device check has agreed with itself on its last two looks, so another look adds nothing. */
function settled(state: SmoothingState, ids: string[]): boolean {
  return ids.every((id) => {
    const h = state.tracks[id]?.history ?? [];
    return h.length >= 2 && h[h.length - 1] === h[h.length - 2] && h[h.length - 1] !== "UNCERTAIN";
  });
}
