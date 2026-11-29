import type { Source } from "../core/types";
import { toBase64 } from "./files";

/**
 * The demo order, so anyone can try Vouch end to end without products or a webcam. It is a real
 * parcel photographed for the benchmark (bench/data/order2): the chat goes through the cloud
 * compiler and the photos are checked like any camera frame. Served from public/demo.
 */
export const DEMO_TITLE = "Nadia, coffee gift";

export const DEMO_CHAT = `Nadia: hi! is the marble mug still available?
Shop: yes! white with a blue flower, or pink marble (sent 2 photos)
Nadia: one white mug, two spoons and a coffee sachet please
Nadia: wait, mug ta pink marble ta dien, white na
Nadia: its a gift, add a thank-you card. nothing else in the box please`;

const DEMO_PRODUCTS = ["white-mug.jpg", "pink-marble-mug.jpg"];

/** Photos of the demo parcel: packed right, and each mistake Vouch should catch. */
export const DEMO_SCENES = [
  { id: "right", label: "Packed right" },
  { id: "wrong-color", label: "White mug" },
  { id: "left-in", label: "Both mugs" },
  { id: "missing", label: "No coffee" },
  { id: "count", label: "One spoon" },
  { id: "extra", label: "Extra fork" },
] as const;
export type DemoScene = (typeof DEMO_SCENES)[number]["id"];
export const demoPhoto = (scene: DemoScene) => `/demo/${scene}.jpg`;

/** The product photos the shop sent, as order sources. */
export async function demoSources(): Promise<Source[]> {
  return Promise.all(
    DEMO_PRODUCTS.map(async (name, i) => {
      const blob = await (await fetch(`/demo/${name}`)).blob();
      return { id: `S${i + 1}`, kind: "product" as const, name, mimeType: "image/jpeg", data: await toBase64(blob) };
    }),
  );
}

/* The drawn reference order below is used by the developer console helpers in src/dev.ts only. */

export const SAMPLE_TITLE = "Maya, stationery gift";

export const SAMPLE_CHAT = `Maya: hi! is the A5 notebook still available?
Shop: yes! blue, green or black (sent 3 photos)
Maya: one blue notebook, two black pens and a yellow highlighter pls
Maya: wait, notebook ta green kore dao, blue na
Maya: its a gift, can you add a small thank-you card?`;

export type NotebookColor = "blue" | "green" | "black";
const NOTEBOOK_FILL: Record<NotebookColor, string> = { blue: "#2457b8", green: "#2e8b3d", black: "#1d1d1f" };

/**
 * The product photos the shop sent in the sample chat: the same A5 notebook in three colors, drawn
 * like the notebook in the demo box. Question validation tests the notebook questions on them.
 */
export function drawNotebookPhoto(color: NotebookColor): string {
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = 480;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ece6dd";
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "rgba(0, 0, 0, 0.12)";
  g.fillRect(208, 78, 240, 330);
  g.fillStyle = NOTEBOOK_FILL[color];
  g.fillRect(200, 70, 240, 330);
  g.fillStyle = "#e8e8e8";
  for (let y = 88; y < 390; y += 22) g.fillRect(190, y, 22, 8);
  g.fillStyle = "#ffffff";
  g.fillRect(250, 120, 150, 40);
  return c.toDataURL("image/jpeg", 0.9);
}

export const SAMPLE_PHOTOS: NotebookColor[] = ["blue", "green", "black"];

export type DemoVariant = "right" | "wrong";

/** A top-down open parcel. "right" matches the sample order; "wrong" has the old blue notebook and one pen. */
export function drawDemoBox(variant: DemoVariant): string {
  const c = document.createElement("canvas");
  c.width = 768;
  c.height = 576;
  const g = c.getContext("2d")!;
  g.fillStyle = "#c79a63";
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#b4864f";
  g.fillRect(30, 30, c.width - 60, c.height - 60);
  g.fillStyle = variant === "right" ? "#2e8b3d" : "#2457b8";
  g.fillRect(90, 90, 260, 340);
  g.fillStyle = "#e8e8e8";
  for (let y = 110; y < 420; y += 22) g.fillRect(80, y, 22, 8);
  g.fillStyle = "#ffffff";
  g.fillRect(150, 150, 150, 40);
  const pens = variant === "right" ? 2 : 1;
  for (let i = 0; i < pens; i++) {
    g.save();
    g.translate(430 + i * 70, 120);
    g.rotate(0.15);
    g.fillStyle = "#111111";
    g.fillRect(0, 0, 22, 300);
    g.fillStyle = "#c0c0c0";
    g.fillRect(0, 300, 22, 26);
    g.restore();
  }
  if (variant === "right") {
    // the thank-you card the customer asked for
    g.save();
    g.translate(420, 440);
    g.rotate(-0.08);
    g.fillStyle = "#fbf6ee";
    g.fillRect(0, 0, 150, 96);
    g.fillStyle = "#c8102e";
    g.font = "bold 22px Georgia, serif";
    g.fillText("thank you", 22, 56);
    g.restore();
  }
  g.save();
  g.translate(600, 330);
  g.rotate(-0.4);
  g.fillStyle = "#f5e11b";
  g.fillRect(0, 0, 44, 190);
  g.fillStyle = "#3a3a3a";
  g.fillRect(0, 190, 44, 40);
  g.restore();
  return c.toDataURL("image/jpeg", 0.9);
}

/** First-run state, so the landing page can send new sellers to setup and returning ones to their orders. */
const SETUP_KEY = "vouch.setup.done";
export function setupDone(): boolean {
  try {
    return localStorage.getItem(SETUP_KEY) === "1";
  } catch {
    return false;
  }
}
export function markSetupDone() {
  try {
    localStorage.setItem(SETUP_KEY, "1");
  } catch {
    /* private mode: setup simply shows again next time */
  }
}

/** Hand-off from a "Use demo" button elsewhere to the New order form, which fills in the demo. */
const PREFILL_KEY = "vouch.prefill";
export function queueDemo() {
  sessionStorage.setItem(PREFILL_KEY, "demo");
}
export function takeDemo(): boolean {
  const v = sessionStorage.getItem(PREFILL_KEY) === "demo";
  sessionStorage.removeItem(PREFILL_KEY);
  return v;
}
