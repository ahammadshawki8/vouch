# Handover

## Part B to Part A

From Ashfaq to Shawki, Nov 29, 2026. Part B is done and live at **https://vouch-9315d.web.app**.
Checked on the live site in a fresh Chrome profile with Gemini Nano: sample order, pack station, seal, and the receipt link opened on a phone. 100 unit tests pass, the build passes, everything is pushed.

### What Part B delivered

| Tier | What | Commit |
|---|---|---|
| 5 | Question validation: every on-device question tested on the product photos, rewritten once, unreliable ones moved to the cloud | `9d47771` |
| 6 | Seal: final check on up to 3 fresh frames on the device, then CLOUD and still-unsure checks go to cloud Gemini, then the gate. Offline those checks stay unsure and the pack station says which need the internet | `11a1ec0` |
| 7 | Firestore with offline persistence, anonymous sign-in, public receipts by link, customer flag shown on Orders, security rules deployed. Voice notes (.opus, .m4a) verified end to end | `41c2207` |
| 8 | Benchmarks: 21 chats in five languages and 18 photos of 3 real orders, configurations A to E. Dev page `#/bench`. Four bugs found and fixed | `8429907` |
| 9 | Firebase Hosting with cache and security headers; the App Check debug token can never reach a production bundle | `5a1e873` |

### Behaviour that changed since Part A (each one measured, details in `bench/RESULTS.md`)

1. **Every COUNT check runs in the cloud.** On Gemini Nano the demo box pens were counted right 1 time in 5, so "Packed right" could never seal.
2. **Every "nothing else in the box" check runs in the cloud** and names the order in the question ("Apart from one yellow notebook, two black pens, ... is there anything else?"). The old open question missed extra items.
3. **Product photos are not sent with cloud re-checks.** With them, the cloud answered about the product photo instead of the parcel and let a wrong bottle through.
4. **Compiler:** a quantity-only change needs no "must not be there" check, checks and questions are written in English whatever the chat language, and a change written in the customer's words matches its check through the quoted evidence.
5. **Firestore reads** give the server 2.5 s and then use the local cache, so pages never hang on a slow connection.

### Numbers for the README, Devpost and video

- **Chats:** exact match 76% before the fixes, 90 to 100% after (three runs); every change and cancellation caught in every run after the fixes.
- **Photos, run 2:** one open question to Nano caught 8 of 15 wrong parcels; compiled questions caught 14 of 15 (Nano alone, cloud only and Vouch alike). Vouch sealed 2 of 3 right parcels, cloud only 3 of 3. Cloud calls at seal came out about equal (2.7 and 2.8 per parcel).
- **Honest framing:** compiling the chat into specific checks is what makes the difference. The hybrid matches cloud-only accuracy while every look during packing runs on the device, free and offline. It does not save cloud calls at seal on these orders. `bench/RESULTS.md` has the limits (18 photos, one table, one light).

### Website pass for sellers (Nov 29, after the Part B handover)

The site read like a technical tutorial, so it was reworked from a seller's point of view:

- **Landing:** the hero shows a four-step animation (`public/media/story.gif`): paste the chat, Vouch builds the checklist, pack in front of the camera, the customer gets photo proof. It replaces the stock-photo collage in the hero.
- **How-to animations** instead of text: where the camera goes (`public/media/camera.gif`, on setup and the pack station) and what to drop on New order (`public/media/upload.gif`). Made from the real demo photos; the source scenes are plain HTML rendered frame by frame.
- **Real demo:** "Use demo" fills in the demo order with a real chat and real photos (benchmark order2: pink marble mug, `public/demo`). The drawn demo box is gone from the site; it stays only for the dev console helpers. Demo photos are offered at the pack station only for demo orders (`Order.demo`). The seller's own order is always the first option; the demo is a second button.
- **Review page:** the order, the changes and a plain checklist ("In the box", "Must not be in the box", "Exactly 2") with Start packing. Everything technical sits in a collapsed "Technical details" section at the bottom.
- **Pack station:** only the checklist and "x of y done"; where checks run, the cloud switch, timings and look counts are behind "Details". Seal messages say "double-check online" instead of "cloud". The empty camera area fits short laptop screens (checked at 1903x870 and 1366x650).

Still open from the seller review: a simpler landing text and menu, and a "Send to customer" (copy link, WhatsApp) button after sealing.

### Suggested for Tier 10

- **Seller re-check button.** When Gemini Nano wrongly fails a check on a right parcel, the seller is stuck (benchmark run 2, order1). A button that asks the cloud to re-check that one row would fix it without weakening the gate. Sending every device failure to the cloud automatically let a wrong parcel through in our estimate, so keep it seller-triggered.
- The production bundle is about 1 MB (310 KB gzip) since Firestore and Auth; code-split if load time matters on phones.
- Test orders from verification live in Firestore under throwaway anonymous users; delete them from the console if you want a clean database.
- Deploy: `npm run build`, then `firebase deploy --only hosting`. Rules: `firebase deploy --only firestore:rules`.

## Part A to Part B

From Shawki to Ashfaq, Nov 28, 2026. Deadline Nov 30, 2:00 PM PT (internal 12:00 PM PT).
Read this, then `BUILD_PLAN.md` for the checklist. `vouch_initial_plan.md` has the pitch and the benchmark design.

## State in one paragraph

As of the Part A handover (Nov 28), with Part B notes added since. The whole seller journey works end to end with real models: a chat goes to Gemini in the cloud and comes back as a typed checklist, Gemini Nano checks the box on the device, plain code decides, the parcel is sealed and the customer gets a receipt. The site has its brand, a landing page, an onboarding journey, an Under the hood page, a demo box and full mobile layouts. 100 unit tests pass, the build passes. Part B (Tiers 5 to 9) is done: see Part B to Part A above.

## Run it

```
npm install
# get .env.local from Shawki (it is not in git), put it in the repo root
npm run dev          # http://localhost:5173
npm test             # 100 unit tests
npm run build        # type check + production build
```

Gemini Nano on your machine:
1. Chrome 139+ on a desktop or laptop.
2. `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` set to Enabled, restart Chrome.
3. Open `#/setup` in the app and click "Download Gemini Nano". It is a few GB; let it finish.

Fastest way to see everything working: `#/new`, then "Use demo" (a real chat and real product photos of a real parcel, `public/demo`), "Build the checklist", "Start packing", "Use the demo photos". Try the mistakes ("White mug", "Both mugs", "No coffee", "One spoon", "Extra fork"), then "Packed right", press "I checked this" on the card, then "Seal the parcel". The demo photos are offered only for demo orders; every other order uses the camera or a photo.

Dev console helpers (dev builds only): `await vouchSeed()` adds a reference order without a cloud call; `await vouchSmoke("correct" | "wrong", "device" | "cloud")` runs the reference questions on the demo box and returns answers, verdicts, latency and where it ran. `await vouchValidate()` runs question validation on the reference suite against the sample notebook photos and returns the report and each test's result. `await vouchEscalate("right" | "wrong", { all?: boolean, orderId?: string })` runs the cloud re-check from the seal on the demo box for the CLOUD tests of the latest order (or every camera test with `all: true`), with the product photos, and returns each question's answer and the verdict.

## Firebase project

| Thing | Value |
|---|---|
| Project | `vouch-9315d` (Spark plan, no billing) |
| Web app | `vouch-web` |
| Firebase AI Logic | Gemini Developer API, App Check **enforced** |
| App Check | Fraud Defense (reCAPTCHA Enterprise) key, allowed domains: `localhost`, `vouch-9315d.web.app`, `vouch-9315d.firebaseapp.com` |
| Cloud model | `gemini-3.5-flash-lite` for compile and cloud checks (override with `VITE_COMPILER_MODEL`, `VITE_CHECK_MODEL`) |
| Authentication | Anonymous sign-in enabled (Nov 29) |
| Firestore | Database (default) in asia-south1, created Nov 29. Rules: `firebase deploy --only firestore:rules` |
| Hosting | Live at https://vouch-9315d.web.app. Deploy: `npm run build`, then `firebase deploy --only hosting` (config in `firebase.json`, with cache and security headers) |

If App Check rejects calls on a new machine: run on `localhost` (already allowed) or register a debug token in App Check and put it in `VITE_APPCHECK_DEBUG_TOKEN`. The Firebase console only saves a debug token after you press Done.

## Pages

| Route | Screen | Notes |
|---|---|---|
| `#/` | Landing | Hero with the four-step animation (`public/media/story.gif`: chat, checklist, camera, receipt), How it works scenes, people, hybrid panels |
| `#/setup` | Setup | Onboarding: Chrome, Nano download, camera, first order |
| `#/orders` | Orders | List with status |
| `#/new` | New order | Drop screenshots, photos, voice notes or paste chat; "Use demo" fills in the demo order. Animation of what to drop (`public/media/upload.gif`) |
| `#/order/:id` | Review | What goes in the box, the changes, the checklist in plain words, Start packing. "Technical details" (collapsed, at the bottom): where each check runs, Test the questions, the questions and the device or cloud switch |
| `#/pack/:id` | Pack station | Camera or photo (demo orders: the demo photos), live checklist, seal. Animation of where the camera goes (`public/media/camera.gif`, also on setup) |
| `#/receipt/:id` | Receipt | What the customer sees. Items and verdicts only |
| `#/engine` | Under the hood | Architecture, sponsor tech, live call log, data notes |

## Code map

| Path | What it does |
|---|---|
| `src/core/*` | Pure domain logic with tests: types, probe evaluation, 2-of-3 smoothing, approval gate, `checkLabel`, suite validation |
| `src/ai/compiler.ts` | Chat sources to a validated `TestSuite`; one repair retry with the exact validation errors |
| `src/ai/prompts.ts` | Compiler instructions and the on-device question prompt. Read the rules before changing wording; they came from measurements |
| `src/core/validation.ts` | Question validation scoring (pure, tested): photo cases, scoring, 90% reliability threshold, failure text for the rewrite |
| `src/ai/validateProbes.ts` | Question validation run: 3 looks per photo on Nano, one cloud rewrite of failing questions, retest, reroute to CLOUD |
| `src/components/QuestionTest.tsx` | The "Test the questions" panel on the review screen |
| `src/ai/probeRunner.ts` | `runProbes(probes, jpeg, where, purpose)`. Positive questions in one call, each must-not-be-there question in its own call (`groupProbes`) |
| `src/ai/models.ts` | `compilerModel`, `runtimeModel` (ONLY_ON_DEVICE, or cloud for a session), `checkModel`, `warmupModel` |
| `src/ai/device.ts` | Nano availability, download, `warmDevice()` |
| `src/ai/callLog.ts` | Every model call with source, latency and purpose. Feeds Under the hood and should feed the benchmark |
| `src/runtime/usePackLoop.ts` | Live loop: motion gate, `runProbes`, `evaluateFrame`, smoothing, flash on new failures |
| `src/core/escalation.ts` | Seal decisions (pure, tested): which tests go to the cloud, 2 of 3 fresh frames, seal verdicts, when the Seal button can be pressed online and offline |
| `src/ai/escalate.ts` | Cloud re-check at seal: one call per test with its reference product photos, in parallel |
| `src/runtime/seal.ts` | `sealParcel`: final check on fresh frames, cloud re-check, `overrideAll`, gate, receipt, order marked vouched |
| `src/runtime/motion.ts`, `camera.ts` | Motion gate (tested), camera and still-image capture |
| `src/data/repo.ts` | `Repo` interface, IndexedDB `localRepo`, `setRepo()` |
| `src/data/firestoreRepo.ts` | Firestore `Repo`, set in `main.tsx`: anonymous sign-in, offline cache, writes not awaited on the server, sources kept in IndexedDB, one-time upload of older local orders |
| `src/bench/*`, `src/core/bench.ts`, `src/core/chatBench.ts` | Benchmark: dev-only page `#/bench` runs the photo benchmark (configs A to E) and the chat benchmark; scoring is pure and tested. Data in `bench/` |
| `src/data/fastRead.ts` | Reads give the server 2.5 s, then use the cache. Without it a read waited 1 to 15+ s while the backend was unreachable |
| `src/core/cloudRecords.ts` | What goes to Firestore (pure, tested): orders without sources, receipts with allowed fields only, customer flags |
| `firestore.rules` | Orders owner-only; receipts readable by id, never listable, written by the seller; a customer may add one flag |
| `src/lib/demo.ts` | The demo order (chat, product photos and parcel photos from `bench/data/order2`), first-run flags; the drawn reference order only for the dev console helpers |
| `src/lib/photos.ts` | Unsplash photos (free license) with credits |
| `src/lib/favicon.ts` | Tab icon turns green or red with the parcel |
| `src/screens/*` | One file per page |
| `src/components/*` | Brand (logo, tape, sticker, dot arrow), PhotoCard, HowItWorks scenes, SealMoment, icons, status bits |
| `src/styles/*` | `app.css` tokens and core components, `motion.css`, `photos.css`, `how.css`, `pages.css` (setup, engine, mobile) |

## Measured so far (Nov 28, Shawki's laptop)

- Cloud compile of the sample chat: about 3 s, valid suite first try, code-mixed change resolved into an ABSENCE check.
- On-device look: about 2.2 s (one batch for positive questions plus one call per must-not-be-there question). First call of a session is slower while Nano loads; the pack station warms it on open.
- Demo box, 4 runs each: packed right, every check PASS 4/4. Packed wrong, parcel blocked 4/4 (blue notebook, pen count and missing card caught every time).

## Accuracy findings you need for Tier 5

1. Questions phrased "visible in the box" were unstable. The compiler now describes items by visible features and never says "in the box".
2. Asking "green cover?" and "blue cover?" in one prompt made the second answer unreliable. That is why `groupProbes` isolates every must-not-be-there question.
3. Open "anything else in the box?" questions (NO_EXTRAS) were wrong 2 of 3 times. The compiler now adds them only when the customer explicitly asks.
4. **Open weakness:** "Is there a notebook with a green cover?" answers yes on the blue notebook in 3 of 4 runs. The parcel is still blocked by "No blue notebook", but this is exactly what Tier 5 must catch: run each DEVICE probe against the mutant (the blue variant, which the compiler already lists in `mutantSourceIds` when photos are given; the demo box "wrong" image works as a mutant for the sample order) and route unreliable probes to CLOUD.
5. **Counting moved to the cloud (Nov 29, Ashfaq's laptop).** On the demo box "Packed right", Nano counted the two black pens as 0 in most runs, so the parcel could never seal. Five runs per wording: batched as before 1 of 5 right, asked alone 1 of 5, "pens" 0 of 5, "pens or markers" 4 of 5 but it also said 2 on the one-pen box 2 of 5 times. The cloud counted both boxes right. A wrong count is a FAIL, which the seal never sends to the cloud, so `validateSuite` now routes every COUNT test to CLOUD (`COUNTS_ON_DEVICE` in `src/core/validateSuite.ts`). The seller can move one back to the device on the review screen.
6. **Chat benchmark fixes (Nov 29).** Quantity-only changes no longer need an ABSENCE test (`isQuantityChange`); the validator forced the compiler to invent checks like "No 2 beeswax candles". The compiler writes checks and questions in English (Banglish colours stayed untranslated). Changes in the customer's language match an ABSENCE test through its quoted evidence. Exact match went from 76% to 90 to 100%. See `bench/RESULTS.md`.

## Part B, in priority order

1. **Tier 5 validation. Done Nov 28.** Review screen "Test the questions". On Nano the sample order moved one notebook check to the cloud after a failed rewrite.
2. **Tier 6 seal and cloud re-check. Done Nov 28.** Pressing Seal: up to 3 fresh frames on the device (2 must agree), then CLOUD tests and anything still UNCERTAIN go to cloud Gemini with the frame and the test's product photos, then the gate. Offline those tests stay UNCERTAIN; the pack station shows which checks need the internet and the Seal button stays off.
3. **Tier 7 Firestore. Done Nov 29.** Firestore `Repo` with offline persistence, anonymous sign-in, public receipts, customer flags, rules deployed. End-to-end check 25 of 25 in two browser contexts. Voice notes verified end to end.
4. **Tier 8 benchmark. Done Nov 29.** Chat benchmark (21 chats) and photo benchmark (3 real orders, 18 photos, configurations A to E), dev page `#/bench`, results in `bench/RESULTS.md`. Original note: Real photos of real items. Configurations A to E from `vouch_initial_plan.md`. `callLog` already records source and latency.
5. **Tier 9 deploy. Live Nov 29.** Original note: `firebase deploy --only hosting` with `dist/`. Test on a fresh Chrome profile with the flag on.

## Rules

- No emoji, no em dashes, no decorative unicode anywhere: code, UI copy, docs, commits.
- No AI co-author or attribution lines in commits.
- The model observes, code decides. Never put pass or fail logic in a prompt.
- UNCERTAIN always blocks the seal.
- Keep the design system: use the tokens in `src/styles/app.css` and the existing components (`btn primary` with `DotArrow`, `Sticker`, `oracle` tags, `status-tag`). Signal orange is for brand moments, never for status.
- `npm test` and `npm run build` green before every push.

## Known gaps
- A wrong answer from Gemini Nano on a right parcel blocks the seal, and the seller has no way to ask for a second opinion (benchmark run 2, order1). A seller-triggered cloud re-check of one failed row would fix it without weakening the gate. Measured trade-offs in `bench/RESULTS.md`.
- Product photos are no longer sent with cloud re-checks (`MAX_REFERENCES = 0`): with them the cloud answered about the product photo instead of the parcel.

- A CLOUD test's verdict on the checklist comes from the last seal attempt and does not update live; it is always checked again on the next seal.
- Sellers are anonymous: orders belong to one browser. Clearing site data loses access to them.
- Voice notes are wired but not tested end to end.
- Photos on the landing page load from the Unsplash CDN, so the landing page needs internet. The packing tools do not.
