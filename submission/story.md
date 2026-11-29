# Vouch: every promise deserves proof

> ## "This is not what I asked for."

Nadia sent those seven words on her mother's birthday, with a photo of a white mug.

She *had* ordered a white mug. Then, three minutes later, in the same chat, she changed her mind: *"wait, actually make it the pink marble one. not the white."* One line, sent at 9:09 at night, into a seller's inbox of forty conversations.

Rumi makes those mugs by hand and sells them through Facebook and WhatsApp. No shop, no catalogue, no barcode: every order is a chat. At one in the morning, on her bedroom floor with thirty open boxes, she packed from memory. The line that mattered most was the one she scrolled past.

Rumi lost the mug, the courier fee both ways, and a customer for good. Nadia lost something no refund gives back: the gift she had planned.

Nobody was careless. **A barcode can tell you what a product is. It cannot tell you what the customer asked for.** We built Vouch so that the line that matters most is never the one that gets missed.

---

**Vouch turns a customer's chat into a checklist the parcel has to pass, then watches the box while you pack, so a small seller never ships the wrong thing again.**

A seller pastes the conversation: screenshots, voice notes, half-sentences and typos, the customer changing her mind halfway through. Gemini in the cloud reads it once and writes the final order as small yes or no checks. Gemini Nano runs those checks on the seller's own laptop, on every settled camera frame, for free and without internet. Plain code, not a model, decides when the parcel may be sealed. Then the customer gets a link with the sealed photo and every check, before the parcel even arrives.

- **Live app:** https://vouch-9315d.web.app
- **Code (MIT):** https://github.com/ahammadshawki8/vouch
- **Built on:** Firebase AI Logic hybrid inference, Gemini in the cloud, Gemini Nano in Chrome, App Check, Cloud Firestore, Authentication and Hosting
- **Platform:** Web, desktop Chrome

> **Try it in 60 seconds, no login needed**
> 1. Open the live app and go to **New order**, then **Use demo**. It fills in a real chat and the shop's two product photos.
> 2. Press **Build the checklist**. Watch Gemini catch the customer changing her mind halfway through.
> 3. **Start packing**, then **Use the demo photos**: real photos of a real parcel. Tap **I checked this** on the card.
> 4. The parcel opens packed wrong. Press **Seal the parcel** and watch Vouch refuse. Switch to **Packed right** and seal it.
> 5. On the receipt, **Copy link** and open it on your phone. That is what the customer sees.
>
> For on-device checks, enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` and follow **Setup** in the app. Without it, every check runs in the cloud.

![Vouch in four steps: paste the chat, Vouch builds the checklist, pack in front of the camera, the customer gets proof](https://ahammadshawki8.github.io/panaroma/files/20536569-2445-4707-9f28-c1b7ac7f7a27.gif)

*Vouch in four steps: the chat, the checklist, the packing table, the proof.*

## Inspiration

- **Selling in chat is now a trillion-dollar habit.** Shopping on social platforms was forecast to reach **$1.2 trillion by 2025**, growing three times as fast as traditional ecommerce ([Accenture, 2022](https://newsroom.accenture.com/news/2022/shopping-on-social-media-platforms-expected-to-reach-1-2-trillion-globally-by-2025-new-accenture-study-finds)). **59%** of social buyers said they are more likely to support small and medium businesses this way.
- **The sellers are small, and they are everywhere.** WhatsApp Business alone passed **200 million monthly users**, up from 50 million in 2020 ([TechCrunch, 2023](https://techcrunch.com/2023/06/27/whatsapp-business-crosses-200m-maus-introduces-personlized-messages-feature/)).
- **Trust is the bottleneck.** **Half** of social media users worry that a social purchase will not be protected or refunded properly ([Accenture, 2022](https://newsroom.accenture.com/news/2022/shopping-on-social-media-platforms-expected-to-reach-1-2-trillion-globally-by-2025-new-accenture-study-finds)).
- **Packing mistakes are common, and customers remember them.** **41%** of shoppers returned an item because the retailer got it wrong: wrong size, wrong colour or the wrong item altogether. **97%** say the way a seller handles returns decides whether they buy again ([Voxware consumer survey, 2020](https://www.mmh.com/article/voxware_returns_survey_mistakes_lead_to_costly_returns)).
- **Warehouses solved this with scanners. Chat sellers have nothing.** Their "order" is a conversation in screenshots, voice notes and half-sentences, and the most important line is often the one where the customer changes her mind.

![Orders live in chat. Mistakes live in the box: $1.2T in social commerce, 1 in 2 shoppers fear purchases will not be protected, 41% returned an item because the seller got it wrong, 97% say returns decide if they buy again](https://ahammadshawki8.github.io/panaroma/files/e4f87f6a-75bb-4a40-ad42-46b952987b13.png)

So we asked a different question. **What if the chat itself could become the checklist, and the camera could check every item before the box is closed?**

## What it does

Vouch is a packing table in a browser tab. It follows the seller from the chat to the customer's doorstep, in four moments.

**1. Read the chat once.** The seller drops in chat screenshots, product photos and voice notes, or pastes the messages. Gemini in the cloud follows the whole conversation, resolves every change, and writes the final order as typed checks:
- what must be in the box (*Pink marble mug*, *Coffee sachet*);
- how many (*Exactly 2 spoons*);
- what must **not** be in the box (*No white mug*, the item she changed away from);
- *Nothing else in the box*, when the customer asks;
- what the seller confirms by hand (*Thank-you card*).

![Building the checklist from the demo chat: one click, then the review page shows the change spotted and six checks](https://ahammadshawki8.github.io/panaroma/files/d2f8404e-7485-4fae-9e7c-e2ceed3e8134.gif)

*One click turns a messy chat into six checks, including the one the seller would have missed.*

**2. Review it in plain words.** The seller sees what goes in the box, the change the customer made, and every check, with the customer's own words beside each one as evidence. Anything can be removed or added by hand. Technical details stay folded away.

![The review page: what goes in the box, the customer's change, and the checklist with the evidence from the chat](https://ahammadshawki8.github.io/panaroma/files/8e398644-f37c-46f4-9962-13431b7be9b7.png)

**3. Pack in front of the camera.** Any webcam pointed into the open box works. When the scene settles, each check turns green or red. Put the wrong mug in and its row turns red at once, the browser tab turns red, and the Seal button locks. The seller fixes the box, and the checklist follows.

![Packing the demo parcel with the white mug: the pink marble mug check fails and the seal stays locked](https://ahammadshawki8.github.io/panaroma/files/6b3a0ba3-4c05-47f1-9648-eb0f60c11489.gif)

*The wrong mug is caught before the box is closed.*

![Side by side: the wrong parcel with a failed check and a locked seal, and the right parcel with every check green](https://ahammadshawki8.github.io/panaroma/files/7c59219b-abbb-4b76-9556-75fc45e83dc2.png)

*Wrong on the left, right on the right. Only one of them can be sealed.*

**4. Seal and send proof.** Pressing **Seal the parcel** takes a final look on fresh frames, double-checks the fine details online, and only then seals. The customer gets a receipt link: the sealed photo and every check. If anything is not as she asked, she can say so before the parcel arrives, and the seller sees it on their orders.

![Sealing the right parcel: the final look, the online double-check, the seal moment and the receipt](https://ahammadshawki8.github.io/panaroma/files/eec1fa60-c432-42cc-ac68-b40c3132c499.gif)

![The receipt: the seller's view with Send on WhatsApp and Copy link, and the customer's view on a phone](https://ahammadshawki8.github.io/panaroma/files/5d2aaa80-157b-491d-8145-dea68f34970e.png)

*Left: the seller's view, with one tap to send it on WhatsApp. Right: what the customer opens on her phone. Never the chat, names or phone numbers.*

## A real run: from chat to proof

This is the demo order exactly as the live app handles it, timed from our recordings.

1. **The chat:** five messages and two product photos. Halfway through, the customer swaps the white mug for the pink marble one and adds "nothing else in the box please".
2. **Build the checklist: about 8 seconds.** Gemini returns *One pink marble mug, two spoons, a coffee sachet and a thank-you card*, flags "The customer changed one thing: white mug to pink marble mug", and writes six checks.
3. **Pack it wrong: caught in about 5 seconds.** With the white mug in the box, the pink marble mug check fails and the seal locks.
4. **Pack it right, then seal: under 9 seconds from press to receipt.** That includes the final look, the online double-check of the spoons, the white mug and "nothing else", and the seal moment.
5. **The proof:** a receipt link that opens on any phone, with the sealed photo and six green checks.

## How we built it

![Vouch system architecture: the seller's laptop runs the web app, the Firebase AI Logic SDK, Gemini Nano, the camera, the motion gate and the decision core; Firebase and Google Cloud provide App Check, Gemini, Firestore, Authentication and Hosting; the customer opens the receipt link](https://ahammadshawki8.github.io/panaroma/files/a2db5a0a-db81-470d-a522-c00365124dfc.png)

Most hybrid apps use the cloud as a fallback: run on the device when you can, call the cloud when you cannot. Vouch gives each model a **role**. The big model is the compiler; the small model is the runtime. The big model writes questions the small model can answer reliably.

### Firebase AI Logic: one SDK, two roles

Every model call goes through the Firebase AI Logic Web SDK, with real calls and no mocks.
- **Cloud, `ONLY_IN_CLOUD`:** Gemini (`gemini-3.5-flash-lite`) reads the screenshots, photos, voice notes and text once per order. It returns a structured suite of typed checks under a JSON schema. Our validator checks the result, and the model gets one repair round with the exact errors.
- **Device, `ONLY_ON_DEVICE`:** Gemini Nano in Chrome answers the yes or no questions on camera frames. Answers are constrained to a JSON schema (`responseConstraint`), so they are always "yes", "no" or "unsure".
- **Cloud again, at the seal:** the same SDK sends the checks that need fine detail to Gemini, with one fresh frame.
- `response.inferenceSource` and the latency of every call are recorded. The **Under the hood** page shows a live log of which calls ran on the device and which in the cloud.

### The questions are tested before they are trusted

A question that reads well can still fool a small model. So Vouch tests them, the way you test code. On the review page, Gemini Nano asks each question three times about the photo of the right item and about photos of the wrong variants. A question that answers wrong goes back to Gemini once, with the failures, to be rewritten. If it is still unreliable, its check moves to the cloud. Some checks always run in the cloud because we measured that small models get them wrong: exact counts, "nothing else in the box", and telling apart two variants of the same item.

![Every check runs where it is most reliable: everyday looks on device with Gemini Nano, fine detail in the cloud with Gemini, and what a camera cannot judge by hand](https://ahammadshawki8.github.io/panaroma/files/75cd1008-d1f7-47e2-b5ec-f18c08a82bc0.png)

### The model observes. Code decides.

No prompt ever decides whether a parcel passes. The models only answer questions; pure, unit-tested TypeScript turns answers into verdicts.
- **Motion gate:** tiny grayscale thumbnails decide when the scene has settled, so hands moving in the box never trigger a check.
- **2 of 3:** a check changes state only when two of the last three looks agree, so one bad frame cannot flip it.
- **Unsure blocks:** the parcel seals only when every check passes or is confirmed by hand.
- **The seal:** up to three fresh looks on the device, then the cloud double-check. A check the device passed live but fails at the final look is treated as doubt and goes to the cloud, which must still pass it. The seller can also send a single check online with **Double-check online**.

### Built to keep working when the internet does not

Once an order is compiled, the live checklist runs on the device with no connection. Checks that need the cloud wait for the connection, and the seal waits with them: Vouch never guesses. Orders and receipts are written through Cloud Firestore's offline persistence and sync when the connection returns.

### Firebase underneath

- **App Check with reCAPTCHA Enterprise**, enforced on Firebase AI Logic, so only the real app can call Gemini.
- **Authentication** with anonymous sign-in: every seller owns their orders without making an account.
- **Cloud Firestore**, with security rules: sellers own their orders. Receipts open by an unguessable link, cannot be listed, and hold only items, verdicts and the sealed photo. A customer can add one "Something is not right" note.
- **Firebase Hosting** serves the app and the receipt links, with long caching for assets and security headers.

### Privacy by design

The chat, screenshots, product photos and voice notes stay in the seller's browser. They go to the cloud once, to build the checks. The live camera feed never leaves the device. Receipts never contain the chat, names or phone numbers.

### Designed like a product

Vouch has its own identity: a tape-tick mark, Funnel Display and Funnel Sans, a paper-and-ink palette, a live favicon that turns green or red with the parcel, and a seal moment worth waiting for. It has an onboarding journey that downloads Gemini Nano and tests the camera, and every page works on a phone screen. The first page needs about 105 KB of compressed script; the tool screens and Firestore load only when they are needed.

## Challenges we ran into

- **A small model fooled by a printed picture.** On our demo parcel, the coffee sachet has a white cup printed on it. Gemini Nano saw a "white mug" in 5 of 6 looks, while cloud Gemini answered right on all six demo photos. Question tests on clean product photos could not catch this, because the scene creates the confusion. Our fix: a must-not-be-there check for another variant of an item that is in the box now always runs in the cloud.
- **One big question misses wrong parcels.** Asking a small model "is this exactly the order?" caught only 8 of 15 wrong parcels in our benchmark. Breaking the order into specific, tested yes or no questions caught 14 of 15.
- **Counting is hard for small models.** In our tests, Nano counted two pens right only 1 time in 5, so every count is decided in the cloud.
- **The cloud answered about the wrong photo.** When we sent product photos alongside the parcel frame, the cloud judged the product photo instead of the box. Re-checks now send the frame alone.
- **Changes written in the customer's own words.** A change written in another language had to match its English check, and "make it 3 candles" must not invent a "No 2 candles" check. Our chat benchmark found both; the fixes took the exact-match rate from 76% to 100% in the final run.
- **Rate limits on a free tier.** When a browser has no Gemini Nano, every look goes to the cloud. The live loop now looks again only when the scene changes, and errors are explained in plain words.

## Accomplishments that we're proud of

- **A complete product, live:** chat to checklist to packing table to sealed receipt, with real models end to end, at https://vouch-9315d.web.app.
- **Measured, not claimed:** a parcel benchmark on 18 real photos of 3 real orders, with five configurations compared, and a chat benchmark of 21 conversations in English, Hinglish, Banglish, Taglish and Spanglish, with voice notes.
- **Specific questions caught 14 of 15** wrongly packed parcels, against 8 of 15 for one open question to Gemini Nano. Every change and cancellation was caught by the final compiler.
- **111 unit tests** on the decision logic: evaluation, smoothing, the gate, question validation, the seal, the storage records and the benchmark scoring.
- **Real-world proof:** every demo and benchmark photo is of a real parcel we packed ourselves, wrong in every way a seller gets it wrong.

![Specific questions beat one big question: one open question to Gemini Nano caught 8 of 15 wrong parcels, Vouch caught 14 of 15; 21 chats in five languages](https://ahammadshawki8.github.io/panaroma/files/caa3696e-0295-4107-b29d-492bcb86167e.png)

## What we learned

- **The best use of a small model is a narrow question.** Gemini Nano is fast and free on the device, and it is reliable when the question is small and concrete. The work is in writing those questions, and that is exactly what the big model is good at.
- **Test prompts like code.** A question that looks fine can fail on a real parcel. Measuring every rule, and keeping only what the numbers support, made Vouch better than any amount of prompt polishing.
- **Doubt is information.** When the device disagrees with itself, that is the moment to ask the cloud. Treating "unsure" as a first-class answer is what makes the hybrid trustworthy.
- **Proof builds trust both ways.** A receipt protects the customer, and it protects the seller from a false "you sent the wrong thing".

## What's next for Vouch

- **Import chats directly** from WhatsApp Business and Messenger, so the seller never takes a screenshot.
- **A phone packing table:** the same checks on Android with on-device Gemini Nano, for sellers who pack with a phone on a stand.
- **Batch packing:** a queue of the night's orders, so the camera moves straight to the next box.
- **Courier handoff proof:** the sealed photo attached to the shipping label, so a dispute ends with a link.
- **A trust badge for shops:** a public record of sealed parcels that customers can check before they order.

## Why Vouch deserves to win

- **Implementation:** a deployed, end-to-end product on Firebase AI Logic, with both inference modes doing real work, seven Firebase and Google technologies, 111 unit tests and two benchmarks.
- **Design:** a seller who has never heard of a model can use it. Plain words, one button per step, an onboarding journey, a live favicon, and a seal moment, on desktop and phone.
- **Impact:** it closes the trust gap in a trillion-dollar way of shopping, for one-person shops that warehouses' tools never reached. It works offline and costs nothing per look.
- **Originality:** hybrid inference as a compiler and a runtime, not a fallback. The big model writes and rewrites the small model's questions, tests them, and routes each check to where it is most reliable.
- **Best Web/Chrome App:** Vouch is a Chrome app through and through, with nothing to install.
  - **Gemini Nano runs inside Chrome** through Chrome's built-in AI, so the packing table works offline, at no cost per look.
  - **The whole packing table is the open web:** the webcam through `getUserMedia`, the motion gate on a canvas, the chat and photos kept in IndexedDB, and screen changes animated with the View Transitions API.
  - **Even the browser tab shows the parcel:** its icon turns green or red with the checks, so the seller can glance at it from across the table.
  - **The customer needs nothing but a link:** the receipt opens in any browser, on any phone.

## What makes Vouch different

Most entries in a hybrid AI hackathon send the same prompt to the device first and to the cloud when the device fails. Vouch does three things they do not:
1. **It splits the work by role.** The cloud thinks once; the device checks thousands of times.
2. **It never lets a model decide.** Models answer questions; tested code decides, and doubt always blocks.
3. **It proves its claims.** Every routing rule in the product came from a measurement on real parcels, and the benchmark is in the repository.

## Research and sources

- Accenture. *Shopping on social media platforms expected to reach $1.2 trillion globally by 2025*. January 2022. Survey of 10,053 social media users in five countries. [Link](https://newsroom.accenture.com/news/2022/shopping-on-social-media-platforms-expected-to-reach-1-2-trillion-globally-by-2025-new-accenture-study-finds)
- Voxware. *Returns survey: retailer mistakes lead to costly returns*. Fifth biennial consumer survey, October 2020, as reported by Modern Materials Handling, December 2020. [Link](https://www.mmh.com/article/voxware_returns_survey_mistakes_lead_to_costly_returns)
- TechCrunch. *WhatsApp Business crosses 200M monthly active users*. June 2023. [Link](https://techcrunch.com/2023/06/27/whatsapp-business-crosses-200m-maus-introduces-personlized-messages-feature/)
- Firebase. *Hybrid inference with Firebase AI Logic* and the Chrome built-in AI Prompt API, which Vouch is built on.
- Our own benchmark: method, datasets and raw results in [`bench/RESULTS.md`](https://github.com/ahammadshawki8/vouch/blob/main/bench/RESULTS.md).
- Photography on the landing page from Unsplash (Unsplash License): Filipp Romanovski, Rifki Kurniawan, RoseBox, Vitaly Gariev. Demo and benchmark parcels photographed by the team.

## Built with

Firebase AI Logic, Gemini, Gemini 3.5 Flash Lite, Gemini Nano, Chrome Built-in AI, Prompt API, Firebase, Firebase App Check, reCAPTCHA Enterprise, Cloud Firestore, Firebase Authentication, Firebase Hosting, Google Cloud, React, TypeScript, Vite, Vitest, IndexedDB, getUserMedia, Canvas API, View Transitions API, HTML5, CSS3, Node.js, GitHub

## Team

- **Ahammad Shawki:** product, design and frontend, the on-device runtime, the compiler and the final build.
- **Nourin Richi:** identified the problem, helped design the architecture, photographed the products and parcels, tested the whole product end to end, wrote the documentation and edited the video.
- **Mohammad Ashfaqul Hasan (Ashfaq):** question validation, the seal and cloud re-check, Firestore sync, the benchmarks, the seller-first redesign of the review and packing screens, and deployment.

**Vouch. Every promise deserves proof.**
