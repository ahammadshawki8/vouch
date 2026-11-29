import type { Source, Test, TestSuite } from "../core/types";
import { SCENES, decide, type BenchConfig, type Scene, type SceneRun } from "../core/bench";
import { combineFrames, isCameraTest } from "../core/escalation";
import { evaluateFrame } from "../core/evaluate";
import { compileOrder } from "../ai/compiler";
import { validateProbes } from "../ai/validateProbes";
import { groupProbes, runProbes } from "../ai/probeRunner";
import { getCalls } from "../ai/callLog";
import { runSealChecks } from "../runtime/seal";
import { captureJpeg } from "../runtime/camera";

/**
 * The benchmark runner. Development only, runs in Chrome with Gemini Nano.
 *
 * Every box photo is judged by five configurations:
 *  A  Nano, one open question ("is this exactly the order?"). The model decides: the baseline.
 *  B  Nano, the compiled questions as compiled, all on the device, 3 looks, 2 must agree.
 *  C  Nano, the questions after question validation (rewritten), all on the device, 3 looks.
 *  D  Cloud only: the compiled questions in the cloud, 1 look (temperature 0).
 *  E  Vouch hybrid: exactly what the Seal button runs (runSealChecks) on the validated, routed suite.
 * Hand checks count as confirmed in every photo.
 */

export const BENCH_ROOT = "/bench/data";
/** Stay under the free tier's 15 cloud requests per minute. */
const CLOUD_PER_MINUTE = 12;
const LOOKS = 3;

export interface BenchOrder {
  id: string;
  /** The line from orders.txt describing the items. */
  line: string;
  chat: string;
  sources: Source[];
  /** Base64 JPEG per scene, for the scenes that have a photo. */
  scenes: Partial<Record<Scene, string>>;
}

export interface PreparedOrder {
  id: string;
  /** As compiled. Used by B and D. */
  compiled: TestSuite;
  /** After question validation, with its routing. Used by C and E. */
  validated: TestSuite;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function loadImage(url: string, maxWidth: number): Promise<string | null> {
  const res = await fetch(url);
  if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("image/")) return null;
  const blob = await res.blob();
  const img = new Image();
  img.src = URL.createObjectURL(blob);
  try {
    await img.decode();
    return captureJpeg(img, maxWidth, 0.85);
  } finally {
    URL.revokeObjectURL(img.src);
  }
}

/** Read bench/data/orders.txt and every order folder it names. */
export async function loadOrders(): Promise<BenchOrder[]> {
  const res = await fetch(`${BENCH_ROOT}/orders.txt`);
  if (!res.ok) return [];
  const text = await res.text();
  if (text.trimStart().startsWith("<")) return []; // the dev server's index.html: no file
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => /^[\w-]+:/.test(l));
  const orders: BenchOrder[] = [];
  for (const line of lines) {
    const id = line.slice(0, line.indexOf(":")).trim();
    const chatRes = await fetch(`${BENCH_ROOT}/${id}/chat.txt`);
    const chatText = chatRes.ok ? await chatRes.text() : "";
    const chat = chatText.trimStart().startsWith("<") ? "" : chatText;
    const sources: Source[] = [];
    if (chat) sources.push({ id: "S1", kind: "text", name: "Pasted chat", mimeType: "text/plain", data: chat });
    for (const [i, which] of (["old", "new"] as const).entries()) {
      const data = await loadImage(`${BENCH_ROOT}/${id}/product-${which}.jpg`, 1024);
      if (data) sources.push({ id: `S${i + 2}`, kind: "product", name: `product-${which}.jpg`, mimeType: "image/jpeg", data });
    }
    const scenes: Partial<Record<Scene, string>> = {};
    for (const s of SCENES) {
      const data = await loadImage(`${BENCH_ROOT}/${id}/${s}.jpg`, 768);
      if (data) scenes[s] = data;
    }
    orders.push({ id, line, chat, sources, scenes });
  }
  return orders;
}

/** Wait until `calls` more cloud calls fit in the last minute. */
export async function cloudBudget(calls: number) {
  for (;;) {
    const since = Date.now() - 60_000;
    const used = getCalls().filter((c) => c.source === "in_cloud" && c.at >= since).length;
    if (used + calls <= CLOUD_PER_MINUTE) return;
    await sleep(2000);
  }
}

/** Compile the chat and run question validation once per order. */
export async function prepareOrder(order: BenchOrder, log: (s: string) => void): Promise<PreparedOrder> {
  await cloudBudget(2);
  log(`${order.id}: compiling the chat`);
  const { suite } = await compileOrder(order.sources);
  log(`${order.id}: testing the questions on the product photos`);
  await cloudBudget(2);
  const validated = await validateProbes(order.sources, suite, (p) =>
    log(`${order.id}: ${p.phase} ${p.done}/${p.total}`),
  );
  return { id: order.id, compiled: suite, validated };
}

/** Every camera test on the device, as B and C ask them. */
const allOnDevice = (tests: Test[]): Test[] =>
  tests.map((t) => (isCameraTest(t) ? { ...t, oracle: "DEVICE" as const } : t));

function callsSince(id: number) {
  const calls = getCalls().filter((c) => c.id > id);
  return {
    deviceCalls: calls.filter((c) => c.source === "on_device").length,
    cloudCalls: calls.filter((c) => c.source === "in_cloud").length,
  };
}
const lastCallId = () => getCalls().at(-1)?.id ?? 0;

/** Retry once after a minute when the cloud says the quota is used up. */
async function withQuotaRetry<T>(run: () => Promise<T>, failed: (r: T) => boolean): Promise<T> {
  const first = await run();
  if (!failed(first)) return first;
  await sleep(65_000);
  return run();
}
const quotaError = (e: unknown) => /429|quota/i.test(String(e instanceof Error ? e.message : e));

async function looksOnDevice(tests: Test[], frame: string) {
  const deviceTests = tests.filter((t) => isCameraTest(t));
  const probes = deviceTests.flatMap((t) => t.probes);
  const frames = [];
  for (let i = 0; i < LOOKS; i++) {
    try {
      const { answers } = await runProbes(probes, frame, "device", "probe");
      frames.push(evaluateFrame(deviceTests, answers));
    } catch {
      frames.push({});
    }
  }
  return combineFrames(allOnDevice(tests), frames);
}

/** Judge one photo with one configuration. */
export async function runScene(
  config: BenchConfig,
  order: BenchOrder,
  prepared: PreparedOrder,
  scene: Scene,
): Promise<SceneRun> {
  const frame = order.scenes[scene];
  if (!frame) throw new Error(`${order.id} has no ${scene}.jpg`);
  const start = performance.now();
  const before = lastCallId();
  const base = { config, order: order.id, scene };
  const finish = (sealed: boolean, unsure: boolean, verdicts: SceneRun["verdicts"], error?: string): SceneRun => ({
    ...base,
    sealed,
    unsure,
    verdicts,
    ms: Math.round(performance.now() - start),
    ...callsSince(before),
    ...(error ? { error } : {}),
  });

  if (config === "A") {
    const probe = {
      id: "open",
      kind: "yesno" as const,
      question: `Does the parcel contain exactly this order and nothing else: ${prepared.compiled.summary}`,
      pass: "yes",
    };
    const answers: string[] = [];
    for (let i = 0; i < LOOKS; i++) {
      try {
        answers.push((await runProbes([probe], frame, "device", "probe")).answers.open);
      } catch {
        answers.push("unsure");
      }
    }
    const yes = answers.filter((a) => a === "yes").length;
    const no = answers.filter((a) => a === "no").length;
    return finish(yes >= 2, yes < 2 && no < 2, {});
  }

  if (config === "B" || config === "C") {
    const tests = allOnDevice((config === "B" ? prepared.compiled : prepared.validated).tests);
    const verdicts = await looksOnDevice(tests, frame);
    const d = decide(tests, verdicts);
    return finish(d.sealed, d.unsure, verdicts);
  }

  if (config === "D") {
    const tests = prepared.compiled.tests;
    const camera = tests.filter(isCameraTest);
    const probes = camera.flatMap((t) => t.probes);
    let error: string | undefined;
    const answers = await withQuotaRetry(
      async () => {
        await cloudBudget(groupProbes(probes).length);
        try {
          error = undefined;
          return (await runProbes(probes, frame, "cloud", "escalate")).answers;
        } catch (e) {
          error = e instanceof Error ? e.message : String(e);
          return null;
        }
      },
      (r) => r === null && quotaError(error),
    );
    const verdicts = answers ? evaluateFrame(camera, answers) : {};
    const d = decide(tests, verdicts);
    return finish(d.sealed, d.unsure, verdicts, error);
  }

  // E: the Seal button's checks, on the validated and routed suite.
  const tests = prepared.validated.tests;
  const checks = await withQuotaRetry(
    () =>
      runSealChecks({
        tests,
        live: {},
        sources: order.sources,
        capture: () => frame,
        where: "device",
        online: true,
        beforeCloud: cloudBudget,
      }),
    (r) => r.cloud === "failed" && quotaError(r.error),
  );
  const d = decide(tests, checks.verdicts);
  return finish(d.sealed, d.unsure, checks.verdicts, checks.cloud === "failed" ? checks.error : undefined);
}
