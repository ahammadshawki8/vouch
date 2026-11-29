import { useEffect, useMemo, useRef, useState } from "react";
import type { Order, Test, Verdict } from "../core/types";
import { checkLabel, evaluateGate } from "../core/gate";
import { FINAL_FRAMES, isCameraTest, sealReadiness, sendToCloud } from "../core/escalation";
import { override, overrideAll } from "../core/smoothing";
import { repo } from "../data/repo";
import { median } from "../ai/callLog";
import { useDeviceStatus, warmDevice } from "../ai/device";
import { firebaseConfigured } from "../firebase/app";
import { captureJpeg, listCameras, startCamera, stopCamera, type FrameSource } from "../runtime/camera";
import { usePackLoop } from "../runtime/usePackLoop";
import { sealParcel, type CloudStatus, type SealStage } from "../runtime/seal";
import { OracleTag } from "../components/bits";
import { DotArrow, TapeTick } from "../components/Brand";
import { CheckIcon, CrossIcon, HandIcon } from "../components/Icons";
import { SealMoment } from "../components/SealMoment";
import { go } from "../router";
import { resetTab, setTabState } from "../lib/favicon";
import { DEMO_SCENES, demoPhoto, type DemoScene } from "../lib/demo";
import { LoopVideo } from "../components/LoopVideo";
import { friendlyError } from "../lib/errors";

function stateWord(t: Test, v: Verdict, online: boolean): string {
  if (v === "ATTESTED") return "Confirmed";
  if (v === "PASS") return t.type === "ABSENCE" ? "Not in box" : t.type === "NO_EXTRAS" ? "Nothing extra" : "Packed";
  if (v === "FAIL") {
    switch (t.type) {
      case "ABSENCE":
        return "Take it out";
      case "COUNT":
        return "Wrong count";
      case "ATTRIBUTE":
        return "Wrong one";
      case "NO_EXTRAS":
        return "Extra item";
      default:
        return "Missing";
    }
  }
  if (t.type === "ATTESTATION") return "Your call";
  if (t.oracle === "CLOUD") return online ? "At seal" : "Needs internet";
  return "Looking";
}

function sealStageText(stage: SealStage, count: number): string {
  if (stage.phase === "final") return `Final look, ${stage.look} of up to ${stage.of}`;
  if (stage.phase === "cloud") return `Double-checking ${count === 1 ? "1 item" : `${count} items`} online`;
  return "Sealing";
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

export function PackStation({ id }: { id: string }) {
  const [order, setOrder] = useState<Order | null | undefined>(undefined);
  const [source, setSource] = useState<FrameSource | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [cameraId, setCameraId] = useState<string>("");
  const [camError, setCamError] = useState<string | null>(null);
  const [useCloud, setUseCloud] = useState(false);
  const [stage, setStage] = useState<SealStage | null>(null);
  /** Set when the seal itself could not finish (not when the gate blocked). */
  const [sealError, setSealError] = useState<string | null>(null);
  /** How the cloud part of the last seal attempt went, and which tests it decided. */
  const [lastCloud, setLastCloud] = useState<{ status: CloudStatus; tests: string[]; error?: string } | null>(null);
  const [sealed, setSealed] = useState<{ receiptId: string; at: number } | null>(null);
  const [demo, setDemo] = useState<DemoScene | null>(null);
  /** Technical details (where checks run, timings, the cloud switch) stay hidden unless asked for. */
  const [details, setDetails] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const device = useDeviceStatus();
  const online = useOnline();

  useEffect(() => {
    void repo()
      .getOrder(id)
      .then(async (o) => {
        if (o && o.status === "confirmed") {
          o = { ...o, status: "packing" };
          await repo().saveOrder(o);
        }
        setOrder(o ?? null);
      });
    return () => stopCamera(streamRef.current);
  }, [id]);

  /** Why the last seal attempt stopped, kept until the box changes or the seller seals again. */
  const [stopped, setStopped] = useState<string[] | null>(null);

  /** A different box: what the last seal attempt said no longer applies. */
  const clearSealResult = () => {
    setSealError(null);
    setLastCloud(null);
    setStopped(null);
    // Cloud verdicts belong to the frame they were given; the next seal decides them again.
    const cloudIds = order?.suite?.tests.filter((t) => t.oracle === "CLOUD").map((t) => t.id) ?? [];
    if (cloudIds.length) loop.adopt(overrideAll(loop.smoothing, Object.fromEntries(cloudIds.map((id) => [id, "UNCERTAIN" as const]))));
  };

  /** The seller thinks the device is wrong about one check: the cloud decides it at seal instead. */
  const checkOnline = async (testId: string) => {
    if (!order?.suite) return;
    const next: Order = { ...order, suite: { ...order.suite, tests: sendToCloud(order.suite.tests, testId) } };
    setOrder(next);
    setStopped(null);
    loop.adopt(override(loop.smoothing, testId, "UNCERTAIN"));
    await repo().saveOrder(next);
  };

  const where: "device" | "cloud" = useCloud || device.status !== "available" ? "cloud" : "device";

  useEffect(() => {
    if (where === "device" && firebaseConfigured) void warmDevice();
  }, [where]);

  /** Demo orders only: real photos of the demo parcel, checked like any camera frame. */
  const showDemo = (variant: DemoScene) => {
    clearSealResult();
    stopCamera(streamRef.current);
    streamRef.current = null;
    if (photoUrl?.startsWith("blob:")) URL.revokeObjectURL(photoUrl);
    setDemo(variant);
    setSource(null);
    setPhotoUrl(demoPhoto(variant));
  };
  const canRun = firebaseConfigured && (where === "device" || online);
  const loop = usePackLoop(order?.suite, source, canRun && !sealed && !stage, where);

  const gate = useMemo(
    () => (order?.suite ? evaluateGate(order.suite.tests, loop.verdicts) : null),
    [order, loop.verdicts],
  );
  /** Can the seller press seal? Cloud tests and unsure camera tests are decided when they do. */
  const readiness = useMemo(
    () => (order?.suite ? sealReadiness(order.suite.tests, loop.verdicts, online) : null),
    [order, loop.verdicts, online],
  );

  useEffect(() => {
    if (!order?.suite || !gate) return;
    const total = order.suite.tests.length;
    const label = `${gate.passed.length} of ${total} packed, ${order.title}`;
    setTabState(gate.approved ? "pass" : gate.failed.length ? "fail" : "brand", label);
  }, [gate, order]);
  useEffect(() => resetTab, []);

  const start = async (deviceId?: string) => {
    setCamError(null);
    clearSealResult();
    if (photoUrl?.startsWith("blob:")) URL.revokeObjectURL(photoUrl);
    setPhotoUrl(null);
    setDemo(null);
    try {
      stopCamera(streamRef.current);
      const video = videoRef.current!;
      streamRef.current = await startCamera(video, deviceId);
      setSource(video);
      setCameras(await listCameras());
    } catch (e) {
      setCamError(e instanceof Error ? e.message : String(e));
    }
  };

  const usePhoto = (file: File | undefined) => {
    if (!file) return;
    clearSealResult();
    stopCamera(streamRef.current);
    streamRef.current = null;
    if (photoUrl?.startsWith("blob:")) URL.revokeObjectURL(photoUrl);
    setDemo(null);
    setSource(null);
    setPhotoUrl(URL.createObjectURL(file));
  };

  const seal = async () => {
    if (!order || !loop.lastFrame || stage) return;
    const fallback = loop.lastFrame;
    const capture = () => {
      try {
        return source ? captureJpeg(source) : fallback;
      } catch {
        return fallback;
      }
    };
    setSealError(null);
    setLastCloud(null);
    setStopped(null);
    setStage({ phase: "final", look: 1, of: FINAL_FRAMES });
    let result: Awaited<ReturnType<typeof sealParcel>>;
    try {
      result = await sealParcel({ order, smoothing: loop.smoothing, capture, where, online, onStage: setStage });
    } catch (e) {
      setStage(null);
      setSealError(`The seal did not finish. ${friendlyError(e)}`);
      return;
    }
    setStage(null);
    loop.adopt(result.smoothing);
    setLastCloud({ status: result.cloud, tests: result.cloudTests, error: result.error });
    if (!result.ok) {
      // The live checklist keeps moving after this, so the reasons are kept on screen as they were.
      setStopped(result.reasons);
      return;
    }
    stopCamera(streamRef.current);
    setSealed({ receiptId: result.receipt.id, at: result.receipt.sealedAt });
    window.setTimeout(() => go({ name: "receipt", id: result.receipt.id }), 2400);
  };

  if (order === undefined) return <div className="page loading-note" aria-busy="true">Opening the order</div>;
  if (order === null || !order.suite) {
    return (
      <div className="page">
        <div className="note error">This order has no confirmed checklist. Review it first.</div>
      </div>
    );
  }

  const suite = order.suite;
  const cloudOracle = readiness?.cloud.filter((t) => t.oracle === "CLOUD") ?? [];
  // Cloud verdicts from the last seal do not update live, so their reasons are added here.
  const cloudFound = lastCloud
    ? evaluateGate(
        suite.tests.filter((t) => t.oracle === "CLOUD" && lastCloud.tests.includes(t.id)),
        loop.verdicts,
      ).reasons
    : [];
  // Offline reasons come last in readiness.reasons; the offline note already says them.
  const liveReasons = readiness
    ? readiness.offlineBlocked
      ? readiness.reasons.slice(0, readiness.reasons.length - readiness.cloud.length)
      : readiness.reasons
    : [];
  /** What blocks the parcel now. */
  const blockers = [...new Set([...(sealError ? [sealError] : []), ...liveReasons, ...cloudFound])];
  const med = median(loop.latencies);
  const done = gate?.passed.length ?? 0;
  const total = suite.tests.length;
  const motionText = loop.checking
    ? "Checking"
    : loop.motion === "moving"
      ? "Hands in the box"
      : loop.motion === "settling"
        ? "Settling"
        : "Watching";
  const ranOn =
    loop.lastCall?.source === "on_device" ? "device" : loop.lastCall?.source === "in_cloud" ? "cloud" : null;
  const live = Boolean(source || photoUrl);
  /** A check the device fails that the seller could hand to the cloud instead. */
  const deviceFailing = suite.tests.some(
    (t) => isCameraTest(t) && t.oracle === "DEVICE" && loop.verdicts[t.id] === "FAIL",
  );

  return (
    <div className="station">
      <section className="stage" aria-label="Camera">
        <video ref={videoRef} hidden={!source || source !== videoRef.current} />
        {photoUrl && (
          <img
            ref={imgRef}
            className="still"
            src={photoUrl}
            alt="Photo of the box being checked"
            onLoad={() => setSource(imgRef.current)}
          />
        )}

        {!live && (
          <div className="stage-empty">
            <LoopVideo
              name="camera"
              width={480}
              height={300}
              label="A camera held above the open box, looking straight down. As each item goes in, its check turns green."
              className="how-gif"
            />
            <h2>Point the camera into the open box.</h2>
            <p>Hold it above the box, looking straight down, so every item is in view. Each check turns green the moment Vouch sees the right thing.</p>
            <div className="actions">
              <button className="btn primary big" onClick={() => start()}>
                Start the camera
                <DotArrow />
              </button>
              <button className="btn pill big" onClick={() => fileRef.current?.click()}>
                Use a photo
              </button>
            </div>
            {order.demo && (
              <button className="demo-link" onClick={() => showDemo("wrong-color")}>
                This is the demo order. <b>Use the demo photos</b> of the real parcel instead of a camera.
              </button>
            )}
            {camError && <p style={{ color: "#f5b7c1" }}>The camera did not start: {camError}</p>}
          </div>
        )}
        {!live && (
          <span className="corner-tick" aria-hidden="true">
            <TapeTick size={420} />
          </span>
        )}

        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg"
          hidden
          onChange={(e) => {
            usePhoto(e.target.files?.[0]);
            e.target.value = "";
          }}
        />

        {live && (
          <>
            <div className="hud">
              <span className="hud-chip live">
                <span className="lamp" />
                {motionText}
              </span>
              {details && ranOn && (
                <span className={`hud-chip ${ranOn}`}>
                  <span className="lamp" />
                  {ranOn === "device" ? "Checked on device" : "Checked in the cloud"}
                  {med > 0 && <span className="num"> {(med / 1000).toFixed(1)} s</span>}
                </span>
              )}
              {details && <span className="hud-chip num">{loop.checks} looks</span>}
            </div>
            <div className="hud-bottom">
              {demo ? (
                <div className="demo-switch" role="group" aria-label="Demo parcel photos">
                  <span>Demo photos</span>
                  {DEMO_SCENES.map((d) => (
                    <button key={d.id} aria-pressed={demo === d.id} onClick={() => showDemo(d.id)}>
                      {d.label}
                    </button>
                  ))}
                </div>
              ) : cameras.length > 1 ? (
                <span className="hud-chip">
                  <select
                    aria-label="Camera"
                    value={cameraId}
                    onChange={(e) => {
                      setCameraId(e.target.value);
                      void start(e.target.value);
                    }}
                  >
                    <option value="">Default camera</option>
                    {cameras.map((c) => (
                      <option key={c.deviceId} value={c.deviceId}>
                        {c.label || "Camera"}
                      </option>
                    ))}
                  </select>
                </span>
              ) : (
                <span />
              )}
              <button className="btn pill small" onClick={() => fileRef.current?.click()}>
                Use a photo
              </button>
            </div>
          </>
        )}
      </section>

      <section className="sheet" aria-label="Checklist">
        <div className="sheet-head">
          <h2>{order.title}</h2>
          <div className="progress-bar" aria-label={`${done} of ${total} checks done`}>
            <span style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
          </div>
          <div className="row">
            <span className="mini-pill num">
              {done} of {total} done
            </span>
            {(!online || details) && (
              <span className={`mini-pill ${online ? "ok" : "warn"}`}>
                <span className="lamp" />
                {online ? "Online" : "Offline"}
              </span>
            )}
            {details && (
              <span className={`mini-pill ${where === "device" ? "ok" : "warn"}`}>
                <span className="lamp" />
                {where === "device" ? "Checks run on this device" : "Checks run in the cloud"}
              </span>
            )}
            {details && device.status === "available" && (
              <span className="mini-pill">
                <label>
                  <input type="checkbox" checked={useCloud} onChange={(e) => setUseCloud(e.target.checked)} />
                  Use cloud
                </label>
              </span>
            )}
            <button className="details-toggle" onClick={() => setDetails((d) => !d)} aria-pressed={details}>
              {details ? "Hide details" : "Details"}
            </button>
          </div>
          {!canRun && (
            <p className="small muted">Offline and the on-device model is not ready, so checks are paused.</p>
          )}
          {loop.error && (
            <p className="small" style={{ color: "var(--fail)" }}>
              The last check failed: {loop.error}
            </p>
          )}
        </div>

        <ul className="live-list">
          {suite.tests.map((t, i) => {
            const v = loop.verdicts[t.id] ?? "UNCERTAIN";
            const human = t.type === "ATTESTATION" && v !== "ATTESTED";
            const inCloud = stage?.phase === "cloud" && stage.testIds.includes(t.id);
            const lookingAgain = stage?.phase === "final" && t.oracle === "DEVICE" && t.probes.length > 0;
            // CLOUD tests are not checked live: they wait for the seal, without a spinner.
            const waitsForSeal = t.oracle === "CLOUD" && v === "UNCERTAIN" && !inCloud && !human;
            const idle = !inCloud && !human && v === "UNCERTAIN" && (loop.checks === 0 || waitsForSeal);
            const cls = human ? "human" : inCloud ? "uncertain" : idle ? "idle" : v.toLowerCase();
            const cloudSaid = !stage && lastCloud?.tests.includes(t.id) ? lastCloud : null;
            const state = inCloud
              ? "Double-checking"
              : lookingAgain
                ? "Looking again"
                : waitsForSeal || !idle
                  ? stateWord(t, v, online)
                  : live
                    ? "Looking"
                    : "Waiting";
            return (
              <li
                key={t.id}
                className={`live ${cls}${loop.flash.has(t.id) ? " flash" : ""}`}
                style={{ "--i": i } as React.CSSProperties}
              >
                <span className="mark" aria-hidden="true">
                  {(v === "PASS" || v === "ATTESTED") && <CheckIcon />}
                  {v === "FAIL" && <CrossIcon />}
                  {human && <HandIcon />}
                </span>
                <div>
                  <div className="label">{checkLabel(t)}</div>
                  <div className="sub">
                    {details && <OracleTag oracle={t.oracle} />}
                    {details && cloudSaid && v !== "UNCERTAIN" && <span>Checked in the cloud at seal</span>}
                    {cloudSaid && v === "UNCERTAIN" && (
                      <span>{cloudSaid.status === "offline" ? "Offline at seal, not checked" : "The cloud did not answer"}</span>
                    )}
                    {v === "FAIL" && t.oracle === "DEVICE" && isCameraTest(t) && online && !stage && !sealed && (
                      <button className="text-btn small-btn" onClick={() => void checkOnline(t.id)}>
                        Not right? Double-check online
                      </button>
                    )}
                    {t.movedBySeller && v === "UNCERTAIN" && !inCloud && <span>Double-checked online when you seal</span>}
                    {human && (
                      <button className="btn primary small" onClick={() => loop.confirm(t.id)}>
                        I checked this
                        <DotArrow />
                      </button>
                    )}
                  </div>
                </div>
                <span className="state" aria-live="polite">
                  {state}
                </span>
              </li>
            );
          })}
        </ul>

        <div className="seal">
          {stage && (
            <p className="seal-status" role="status">
              <span className={`seal-spin${stage.phase === "cloud" ? " cloud" : ""}`} aria-hidden="true" />
              {sealStageText(stage, stage.phase === "cloud" ? stage.testIds.length : 0)}
            </p>
          )}
          {!stage && readiness?.offlineBlocked && (
            <div className="seal-note offline" role="status">
              <b>You are offline.</b>{" "}
              {plural(readiness.cloud.length, "One check is", `${readiness.cloud.length} checks are`)} checked online
              when you seal: {readiness.cloud.map((t) => checkLabel(t)).join(", ")}. Connect to the internet to
              seal. Checks on this device keep running.
            </div>
          )}
          {!stage && !readiness?.offlineBlocked && lastCloud?.status === "failed" && (
            <div className="seal-note" role="status">
              <b>The online double-check did not answer.</b> Those checks stay unconfirmed. Seal again to retry.
              {lastCloud.error && <span className="seal-error"> {lastCloud.error}</span>}
            </div>
          )}
          {!stage && readiness?.ready && cloudOracle.length > 0 && (
            <p className="seal-hint">
              Sealing takes a final look, then double-checks{" "}
              {cloudOracle.map((t) => checkLabel(t)).join(", ")}
              {readiness.cloud.length > cloudOracle.length ? " and anything still unsure" : ""} online.
            </p>
          )}
          {!stage && stopped && stopped.length > 0 && (
            <div className="seal-note stopped" role="status">
              <b>Not sealed.</b> The final check found: {stopped.join("; ")}. Fix the box and seal again.
              {deviceFailing && ' If a check is wrong, press "Double-check online" on it.'}
            </div>
          )}
          {!stage && !stopped && blockers.length > 0 && (
            <ul className="blockers" aria-label="What still blocks the parcel">
              {blockers.slice(0, 3).map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
          <button
            className="btn primary big wide"
            disabled={!readiness?.ready || Boolean(stage) || Boolean(sealed) || !loop.lastFrame}
            onClick={seal}
          >
            {sealed
              ? "Sealed"
              : stage
              ? "Sealing"
              : readiness?.ready
                ? lastCloud
                  ? "Seal again"
                  : "Seal the parcel"
                : readiness?.offlineBlocked && readiness.reasons.length === readiness.cloud.length
                  ? "Connect to seal"
                  : `Seal when all ${total} checks pass`}
            <DotArrow />
          </button>
        </div>
      </section>

      {sealed && <SealMoment at={sealed.at} reference={order.title} checks={total} />}
    </div>
  );
}
