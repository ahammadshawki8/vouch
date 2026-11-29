# Vouch

**Every promise deserves proof.**

Vouch turns a customer's chat into checks a parcel has to pass, then watches the box while you pack. Every item is confirmed on your own device before the parcel ships, and the customer gets proof before it arrives.

Live: **https://vouch-9315d.web.app**

Built for #BuildHybridAI 2026 on Firebase AI Logic, with Gemini in the cloud and Gemini Nano on the device.

## The problem

Small sellers on Facebook, Instagram, WhatsApp and Messenger take orders in chat. Orders arrive as screenshots, voice notes and half-sentences in two languages, and customers change their minds halfway through. There is no catalogue and no barcode, so the seller packs from memory, often late at night. A barcode can tell you what a product is. It cannot tell you what the customer asked for.

## How it works

| Step | Where it runs | What happens |
|---|---|---|
| 1. Read the chat once | Cloud, Gemini | The conversation (screenshots, text, voice notes, product photos) becomes a typed checklist: what must be in the box, how many, which variant, what must not be in the box, and what the seller confirms by hand |
| 2. Test the questions | Device, Gemini Nano | Each yes or no question is asked about the product photos, on the right item and on the wrong variants. A question that answers wrong is rewritten once in the cloud; still unreliable, its check moves to the cloud |
| 3. Check the box live | Device, Gemini Nano | The questions are asked about every settled camera frame, on the device, with no cost per look and no internet needed |
| 4. Decide | Plain code | A check changes state only when 2 of 3 frames agree. Anything unsure blocks the seal. No model ever decides pass or fail |
| 5. Seal | Device, then cloud | A final look on fresh frames, then cloud Gemini decides the checks marked for the cloud and anything still unsure. Offline, those checks wait for the internet |
| 6. Send proof | Shared link | The customer gets a receipt with the sealed photo and every check, and can say "Something is not right" before it arrives |

The cloud model compiles once per order; the device model runs on every frame. Firebase AI Logic hybrid inference routes each call: `ONLY_IN_CLOUD` to compile and re-check, `ONLY_ON_DEVICE` to check.

## Built on

| Technology | Role |
|---|---|
| Firebase AI Logic | One SDK for both models, hybrid inference modes |
| Gemini (`gemini-3.5-flash-lite`) | Compiles the chat into checks, rewrites weak questions, re-checks at seal |
| Gemini Nano in Chrome | Tests the questions and checks camera frames on the device |
| Firebase App Check (Fraud Defense) | Only the real app can call the Gemini endpoint; enforced on AI Logic |
| Cloud Firestore | Orders and receipts, with offline persistence; security rules in `firestore.rules` |
| Firebase Authentication | Anonymous sign-in, so each seller owns their orders without an account |
| Firebase Hosting | The app and the customer receipt links |

## Try it

Open the live site in Chrome 139 or newer on a laptop or desktop. For on-device checks, enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, restart Chrome, then follow **Setup** in the app to download Gemini Nano. Without it, Vouch runs every check in the cloud.

No products at hand? Choose **Use demo** on New order. It fills in a real chat (a customer who switches from a white mug to a pink marble one, in two languages) and real photos of a real parcel. Build the checklist, start packing, choose **Use the demo photos**, try the mistakes (White mug, Both mugs, No coffee, One spoon, Extra fork), then **Packed right**, confirm the card by hand and seal. The receipt page lets you send the proof on WhatsApp or copy the link.

## Run it locally

Requirements: Node 20+, a Firebase project with AI Logic, App Check, Firestore and anonymous Auth (see `.env.example`).

```
npm install
cp .env.example .env.local   # fill in the Firebase web app config
npm run dev                  # http://localhost:5173
```

| Script | Does |
|---|---|
| `npm run dev` | Dev server. The benchmark page is at `#/bench` in dev builds only |
| `npm test` | Unit tests: domain logic, seal decisions, validation scoring, benchmark scoring, storage records |
| `npm run build` | Type check and production build |
| `npm run deploy` | Build and deploy to Firebase Hosting |
| `npm run deploy:rules` | Deploy the Firestore security rules |

## Measured

Full method and limits in `bench/RESULTS.md`. Gemini Nano on a laptop, `gemini-3.5-flash-lite` in the cloud, November 2026.

- **Chats:** 21 chats in English, Hinglish, Banglish, Taglish and Spanglish, 3 with voice notes. Exact match on the whole checklist went from 76% to 90 to 100% after the fixes the benchmark found; every change and cancellation was caught in every run after the fixes. Compile takes about 3 s.
- **Parcels:** 3 real orders, 18 photos, 15 of them packed wrong. One open question to Gemini Nano ("is this exactly the order?") caught 8 of 15. Compiled questions caught 14 of 15, on the device, in the cloud and in the hybrid alike.
- **Speed:** about 1 s per on-device call once Gemini Nano is warm; a still scene is looked at again every second on the device, so the checklist settles in a few seconds. The cloud re-check at seal takes about 3 s.
- **What the hybrid buys:** accuracy matches cloud only, while every look during packing runs on the device, free and offline. On these orders it did not save cloud calls at seal, because counts and "nothing else" checks always go to the cloud.

Rules that came from measurement, each in the code where it applies:
- Counts and "nothing else in the box" checks run in the cloud: Nano counted the demo spoons right 1 time in 5.
- Product photos are not sent with cloud re-checks: with them, the cloud answered about the product photo instead of the parcel.
- A "must not be in the box" check for another variant of an item that is in the box ("No white mug" next to the pink marble mug) runs in the cloud (`routeVariantAbsence` in `src/core/validateSuite.ts`). On the demo parcel a cup printed on the coffee sachet made Nano report a white mug in 5 of 6 looks, and flip between looks live; cloud Gemini was right on all 6 demo photos. Question validation cannot catch this: on the product photos alone the question passes.
- When the device passes a check live and fails it at the final look, the cloud decides it (`reconcileFinal` in `src/core/escalation.ts`). A check the device fails consistently still blocks, and the seller can send it to the cloud by hand ("Double-check online"); the cloud must still pass it.
- These three rules were added after benchmark run 2 and have not been benchmarked yet.

## Privacy

Sent to the cloud: the chat and product photos, once, to build the checks; one frame at seal for checks the cloud decides, only when online; checklists, status and receipts, synced to Firestore. Stays on the device: the live camera feed, every on-device check, and the chat, screenshots, photos and voice notes. Receipts open by an unguessable link, cannot be listed, and never include the chat, names or phone numbers.

## Project layout

```
src/
  core/        domain logic: types, evaluation, smoothing, gate, validation, seal decisions (unit tested)
  ai/          Firebase AI Logic: compiler, question validation, probe runner, cloud re-check, models, call log
  runtime/     camera, motion gate, live pack loop, seal
  data/        storage: Firestore with offline persistence, IndexedDB for the chat and photos
  screens/     landing, setup, orders, new order, review, pack station, receipt, under the hood
  components/  brand, How it works scenes, seal moment, icons
  bench/       benchmark page (dev only)
bench/         benchmark data and results
public/        icons, demo parcel photos, how-to animations
```

## Docs

- `vouch_initial_plan.md`: the idea, the pitch and the benchmark design
- `BUILD_PLAN.md`: the tiered build checklist, with what each tier delivered
- `HANDOVER.md`: current state, demo script, deploy and where everything lives
- `bench/RESULTS.md`, `bench/DATASET.md`: benchmark method, results and photo set
- `submission/story.md`: the Devpost story; posters, GIFs and their sources in `submission/media/`

## Credits

Photography from Unsplash (Unsplash License): Filipp Romanovski, Rifki Kurniawan, RoseBox, Vitaly Gariev. Demo and benchmark parcels photographed by the team.

## License

MIT. See `LICENSE`.
