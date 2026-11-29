# Handover

Current state of Vouch after Tier 10 (finalize), Nov 29, 2026. Deadline Nov 30, 2:00 PM PT (internal 12:00 PM PT).
`README.md` is the public overview. `BUILD_PLAN.md` has the tiered checklist. This file is for the team: how to run, demo, deploy, and where everything lives.

## State

Every tier is built. The seller journey works end to end with real models: a chat goes to Gemini in the cloud and becomes a typed checklist, the questions are tested on Gemini Nano, Nano checks the box live on the device, plain code decides, the seal runs a final look and a cloud re-check, and the customer gets a receipt link. Orders and receipts sync through Firestore. Live at **https://vouch-9315d.web.app**. 108 unit tests pass, the build passes.

## Run it

```
npm install
# .env.local from Shawki (not in git), in the repo root
npm run dev          # http://localhost:5173
npm test
npm run build
```

Gemini Nano: Chrome 139+ on a desktop or laptop, `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` set to Enabled, restart, then `#/setup` and "Download Gemini Nano".

## Demo script (for the video)

1. Landing: the hero animation, then How it works (chat, checklist, camera, receipt; all the same mug order the demo uses).
2. New order, **Use demo**. Point out the chat: halfway through, the customer changes "one white mug" to "the pink marble one". **Build the checklist** (cloud, about 3 to 15 s).
3. Review: "The customer changed one thing", the checklist (Pink marble mug, No white mug, Exactly 2 spoons, Coffee sachet, Thank-you card by hand, Nothing else). Optional: open Technical details and run **Test the questions** to show validation on the device.
4. **Start packing**, then **Use the demo photos**. Press **I checked this** on the card. It starts on **White mug**: the device usually shows the pink mug Missing within a few seconds and the tab icon turns red (Nano is not right every time; that is what the seal is for). Press **Seal the parcel** anyway: a final look on the device, then "Double-checking 3 items online", then "Not sealed. The final check found: Remove from the box: No white mug".
5. **Packed right**: the cloud rows reset to "At seal" and the device checks turn green. **Seal the parcel**: a final look, the online double-check (white mug, spoons, nothing else), then the seal moment.
6. Receipt: the seller bar (**Send on WhatsApp**, **Copy link**). Open the link on a phone: the customer sees the sealed photo and every check, never the chat.
7. Under the hood: the live call log shows which calls ran on the device and which in the cloud.

If Nano wrongly fails a check on the right photo, press **Not right? Double-check online** on that row: the cloud decides it at seal, and must still pass it. That is part of the story, not a failure: the device handles the routine looks, the cloud settles doubt.

## Firebase project

| Thing | Value |
|---|---|
| Project | `vouch-9315d` (Spark plan, no billing) |
| Web app | `vouch-web` |
| Firebase AI Logic | Gemini Developer API, App Check **enforced** |
| App Check | Fraud Defense (reCAPTCHA Enterprise), allowed domains `localhost`, `vouch-9315d.web.app`, `vouch-9315d.firebaseapp.com` |
| Cloud model | `gemini-3.5-flash-lite` (override with `VITE_COMPILER_MODEL`, `VITE_CHECK_MODEL`) |
| Authentication | Anonymous sign-in |
| Firestore | Database (default) in asia-south1, rules in `firestore.rules` |
| Hosting | https://vouch-9315d.web.app, config in `firebase.json` (cache and security headers) |

Deploy: `npm run deploy` (build, then Hosting). Rules: `npm run deploy:rules`. Both need the Firebase CLI logged in to an account with access to the project.
Test orders from verification live in Firestore under throwaway anonymous users; delete them in the console for a clean database.

## Pages

| Route | Screen |
|---|---|
| `#/` | Landing: hero animation, How it works scenes, people, hybrid panels, Built on |
| `#/setup` | Onboarding: Chrome, Gemini Nano download, camera, first order |
| `#/orders` | Orders with status; customer flags show here |
| `#/new` | New order: screenshots, product photos, voice notes or pasted text; "Use demo" |
| `#/order/:id` | Review: the order, the changes, the checklist; Technical details folded at the bottom |
| `#/pack/:id` | Pack station: camera, photo or demo photos, live checklist, seal |
| `#/receipt/:id` | Receipt: what the customer sees; the seller also gets the send bar |
| `#/engine` | Under the hood: architecture, sponsor tech, live call log, data notes |
| `#/bench` | Benchmark runner, dev builds only |

## Code map

| Path | What it does |
|---|---|
| `src/core/*` | Pure domain logic, unit tested: types, probe evaluation, 2-of-3 smoothing, approval gate, suite validation, question validation scoring, seal decisions (`escalation.ts`), Firestore records, benchmark scoring |
| `src/ai/compiler.ts`, `prompts.ts`, `schemas.ts` | Chat to a validated `TestSuite`, one repair retry. Prompt rules came from measurements; read them before changing wording |
| `src/ai/validateProbes.ts` | Question validation: 3 looks per product photo on Nano, one cloud rewrite, retest, reroute |
| `src/ai/probeRunner.ts` | Positive questions in one call, each must-not-be-there question in its own call |
| `src/ai/escalate.ts` | Cloud re-check at seal, one call per test, in parallel, on the frame alone |
| `src/ai/models.ts`, `device.ts`, `callLog.ts` | Model factory, Nano status and download, every model call with source and latency |
| `src/runtime/usePackLoop.ts` | Live loop: motion gate, questions, evaluation, smoothing |
| `src/runtime/seal.ts` | `runSealChecks` (what the benchmark measures as Vouch) and `sealParcel` (gate, receipt) |
| `src/data/repo.ts`, `firestoreRepo.ts` | Storage interface; Firestore loads after the first paint and calls wait for it. Sources stay in IndexedDB |
| `src/lib/demo.ts` | The demo order: chat and photos in `public/demo` (benchmark order2) |
| `src/components/LoopVideo.tsx` | The how-to animations in `public/media` (WebM and MP4, with a poster frame) |
| `src/screens/*`, `src/styles/*` | One file per page; `app.css` holds the tokens and core components |

## Decisions that came from measurement

Details and numbers in `bench/RESULTS.md` and `README.md`.
1. Counts and "nothing else in the box" checks always run in the cloud.
2. Product photos are not sent with cloud re-checks.
3. Must-not-be-there questions are asked one per call.
4. A must-not-be-there check for another variant of an item in the box ("No white mug" next to the pink marble mug) runs in the cloud (`routeVariantAbsence`): Nano was fooled by a cup printed on the coffee sachet.
5. A device pass that turns into a failure at the final look is doubt: the cloud decides it at seal (`reconcileFinal`). A consistent device failure blocks; the seller can hand that one check to the cloud ("Double-check online"), which must still pass it.
6. On the device a still scene is looked at every 1 s (free); in the cloud every 2.5 s (paid).
7. Compiled, specific questions catch far more wrong parcels than one open question (14 of 15 against 8 of 15).

Rules 4 to 6 were added in Tier 10, after benchmark run 2, and are not benchmarked yet. A new run on `#/bench` would measure them.

## Tier 10 changes (Nov 29, Shawki)

- Seal: the reason a seal stopped stays on screen; device self-contradiction goes to the cloud; seller "Double-check online" per failing row; cloud verdicts reset when the box changes.
- Routing: variant must-not-be-there checks run in the cloud; device looks every 1 s on a still scene.
- Receipt: seller send bar (WhatsApp, copy link, back to orders).
- Landing How it works now tells the demo's mug story with the real parcel photo.
- Demo and uploaded photos show whole at the pack station.
- First load cut from 311 KB to about 105 KB gzipped: tool screens and Firestore load on demand. Animations moved from 3 MB of GIFs to about 330 KB of video.
- Removed: console dev helpers and the drawn notebook box (superseded by the real demo and `#/bench`), unused photo, unused CSS.

## Rules

- No emoji, no em dashes, no decorative unicode anywhere: code, UI copy, docs, commits.
- No AI co-author or attribution lines in commits.
- The model observes, code decides. Never put pass or fail logic in a prompt.
- UNCERTAIN always blocks the seal.
- Keep the design system: tokens in `src/styles/app.css`, existing components. Signal orange is for brand moments, never for status.
- `npm test` and `npm run build` green before every push.

## Known limits

- The benchmark is small: 3 orders, 18 photos, one table, one light. It shows where each configuration fails, not precise rates.
- Voice notes are tested with synthetic English notes only.
- Gemini Nano answers vary between runs; the 2-of-3 rule and the cloud at seal absorb most of it, not all.
- Landing page photos load from the Unsplash CDN, so the landing page needs internet. The packing tools do not.
