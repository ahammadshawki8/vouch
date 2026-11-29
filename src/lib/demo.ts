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
Nadia: wait, actually make it the pink marble one. not the white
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
