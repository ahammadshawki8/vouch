// Record an animation scene to video: node record.mjs <scene> <width> <height> <seconds> <outDir>
// Uses Playwright from any local install (set PLAYWRIGHT_FROM to a folder with node_modules/playwright).
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { writeFile } from "node:fs/promises";

const [scene, w, h, seconds, out] = process.argv.slice(2);
const require = createRequire(join(process.env.PLAYWRIGHT_FROM ?? ".", "package.json"));
const { chromium } = require("playwright");
const here = dirname(fileURLToPath(import.meta.url));

const browser = await chromium.launch({ channel: "chrome" });
const context = await browser.newContext({
  viewport: { width: +w, height: +h },
  recordVideo: { dir: out, size: { width: +w, height: +h } },
});
const page = await context.newPage();
const t0 = Date.now();
await page.goto(pathToFileURL(join(here, `${scene}.html`)).href);
await page.evaluate(async () => {
  await document.fonts.ready;
  await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => (i.onload = r)))));
});
await page.waitForTimeout(300);
const startAt = (Date.now() - t0) / 1000;
await page.evaluate(() => window.start());
await page.waitForTimeout(+seconds * 1000 + 300);
const video = page.video();
await page.close();
await video.saveAs(join(out, `${scene}-raw.webm`));
await writeFile(join(out, `${scene}.json`), JSON.stringify({ startAt }));
await context.close();
await browser.close();
console.log(scene, "starts at", startAt.toFixed(2));
