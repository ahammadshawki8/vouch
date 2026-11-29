# Vouch benchmark results

Two benchmarks: understanding customer chats (cloud compiler) and checking real parcels (on-device and cloud).
Raw data: `bench/chat-results.json` and `bench/results.json`. How to run them: open `#/bench` in a dev build.

## 1. Understanding chats

**Dataset:** 21 short customer chats in `bench/chats/chats.json`: English 8, Hinglish 4, Banglish 4, Taglish 3, Spanglish 2. They include colour changes, cancellations, quantity changes, "nothing else in the box" requests and hand checks. 3 chats end with a voice note (`.opus`, as WhatsApp sends them). Each chat has a hand-written answer: the checks a careful seller would expect.

**Scoring:** every compiled check is reduced to what it promises: the item must be there (with its colour), must not be there, exact count, hand check, or nothing extra. A chat is an exact match when the compiled checklist makes exactly the promises in the answer, nothing missing and nothing extra. "Changes caught" means every replaced or cancelled item got a "must not be there" check.

**Results** (gemini-3.5-flash-lite, Nov 29):

| Run | Exact match | Checks found | Checks right | Changes caught | Seller fixes per chat | Median compile |
|---|---|---|---|---|---|---|
| Before fixes | 76% (16/21) | 92% | 88% | 95% | 0.48 | 3.7 s |
| After fixes, run 1 (quantity rule, English rule) | 95% (20/21) | 100% | 98% | 100% | 0.05 | 2.9 s |
| After fixes, run 2 | 90% (19/21) | 100% | 96% | 100% | 0.10 | 2.4 s |
| Final (all fixes) | 100% (21/21) | 100% | 100% | 100% | 0.00 | 3.3 s |

Runs vary by about one chat (compiler temperature 0.2). After the fixes, every miss was a harmless extra check (a plain "Notebook" next to "Yellow notebook", a hand check for gift packaging); no change or cancellation was missed in any run.

**What the benchmark found and fixed:**

1. Quantity changes produced false checks. "Make it 3 candles" became "No 2 beeswax candles"; "just one yellow mug" became "No second yellow mug". Such a check can block a correctly packed parcel. Cause: the validator required a "must not be there" check for every change. Fix: a change of quantity only needs no such check (`isQuantityChange` in `src/core/validateSuite.ts`, including number words in Hinglish, Banglish, Taglish and Spanish).
2. Banglish colours stayed untranslated ("Sobuj saree", "Kalo mug"). The on-device model only understands English questions. Fix: the compiler writes checks, questions and the summary in English and keeps the evidence in the customer's words.
3. Changes written in the customer's language ("lal saree") did not match the English check ("No red saree"), costing a repair round trip. Fix: the validator also matches the check's quoted evidence.

**Limits:** the chats were written by the team, not collected from real shops, and the voice notes are synthetic (Windows text-to-speech), in English only. Real WhatsApp voice notes in other languages are untested.

## 2. Checking parcels

3 real orders photographed Nov 29 (`bench/data/order1`, `order2`, `order4`), 6 box photos each, 18 in all (see `bench/DATASET.md`). Each chat asks for nothing else in the box, so the extra-item photo is a fair fault. Judged by five configurations:

| Config | What |
|---|---|
| A | Nano, one open question ("is this exactly the order?"). The model decides |
| B | Nano, compiled questions, untested, all on the device |
| C | Nano, compiled questions after question validation, all on the device |
| D | Cloud only |
| E | Vouch hybrid: exactly what the Seal button runs |

Metrics: false approval rate (the headline: wrong parcels that would ship), false rejection rate, unsure rate, median time, cloud calls per parcel, cost per 1000 parcels. Each configuration judges 3 right and 15 wrong photos, so one photo moves a rate by 7 to 33 points: read the counts, not just the percentages.

### Run 1 (Nov 29, Gemini Nano on a laptop, gemini-3.5-flash-lite in the cloud)

Raw data: `bench/results-run1.json`.

| Config | Right parcels sealed | Wrong parcels caught | Unsure | Median time | Cloud calls per parcel |
|---|---|---|---|---|---|
| A, Nano open question | 1 of 3 | 10 of 15 | 0% | 5.2 s | 0 |
| B, Nano untested questions | 2 of 3 | 13 of 15 | 6% | 18.7 s | 0 |
| C, Nano tested questions, no routing | 0 of 3 | 14 of 15 | 11% | 19.1 s | 0 |
| D, Cloud only | 2 of 3 | 13 of 15 | 0% | 9.2 s | 3.0 |
| E, Vouch hybrid | 3 of 3 | 12 of 15 | 0% | 19.2 s | 1.7 |

What run 1 showed:

- Vouch was the only configuration that sealed every right parcel, at a little over half the cloud calls of cloud only.
- C shows why routing matters: forcing the questions that question validation flagged back onto the device blocked every right parcel.
- The 3 wrong parcels Vouch let through had two causes, both found and fixed:
  1. **Extra items (fork, orange).** "Are there any extra items?" cannot work: the model does not know what was ordered. Cloud only missed the same two. Asked in the cloud with the order named ("Apart from one pink marble design mug, two spoons, ... is there anything else?"), all 12 looks were right, against a false yes on a right parcel and a missed orange with the old wording. Now every nothing-else check runs in the cloud with that wording (`extrasQuestion` in `src/core/validateSuite.ts`).
  2. **Black bottle instead of the clear one.** The cloud re-check sent the clear bottle's product photo with the frame. "Is there a black water bottle?" was answered no in 13 of 13 calls with that photo and yes in 6 of 6 without it: the model answered about the product photo. Product photos are no longer sent with cloud re-checks (`MAX_REFERENCES` in `src/ai/escalate.ts`).

These fixes were found on the same 18 photos they are then measured on, so run 2 is not an independent test.

### Run 2 (Nov 29, after the two fixes, orders compiled again)

Raw data: `bench/results-run2.json`.

| Config | Right parcels sealed | Wrong parcels caught | Unsure | Median time | Cloud calls per parcel |
|---|---|---|---|---|---|
| A, Nano open question | 1 of 3 | 8 of 15 | 6% | 5.4 s | 0 |
| B, Nano untested questions | 1 of 3 | 14 of 15 | 11% | 23.0 s | 0 |
| C, Nano tested questions, no routing | 1 of 3 | 14 of 15 | 11% | 19.6 s | 0 |
| D, Cloud only | 3 of 3 | 14 of 15 | 6% | 10.7 s | 2.8 |
| E, Vouch hybrid | 2 of 3 | 14 of 15 | 0% | 14.2 s | 2.7 |

- Both fixes held: every extra item was caught in all 3 orders by D and E, and the black bottle was caught.
- Compiled, specific questions beat one open question by a wide margin: A let 7 of 15 wrong parcels through, B to E let 1 through.
- Vouch and cloud only caught the same number of wrong parcels. Vouch blocked one right parcel (order1): Gemini Nano wrongly failed three checks on the device, and a device failure is final at seal. Vouch let one wrong parcel through (order4, lunch box missing): Nano said yes to a lunch box question that had no product photo, so question validation could not test it. Cloud only let order1 through with the ruler missing.
- Cloud calls came out about equal (2.7 against 2.8 per parcel). In these orders counts and "nothing else" checks always go to the cloud, and question validation moved a further check per order there, so few checks were left on the device at seal. What the hybrid adds is the live checklist while packing: every look before the seal runs on the device, free and offline.

**Two seal policies, estimated from run 2** (cloud only's answers on the same photos stand in for the cloud's second opinion):

| Policy | Right parcels sealed | Wrong parcels caught | Extra cloud checks per parcel |
|---|---|---|---|
| As built: a device failure blocks | 2 of 3 | 14 of 15 | 0 |
| A device failure goes to the cloud | 3 of 3 | 13 of 15 | 0.8 |
| That, plus untested device checks go to the cloud | 3 of 3 | 14 of 15 | 1.6 |

The second policy trades a blocked right parcel for a shipped wrong one, the error Vouch exists to prevent. The third matches cloud only, at cloud only's cost. With 18 photos neither justifies a change, so the shipped rule stays: a device failure blocks, and doubt blocks.

**Limits:** 3 orders and 18 photos, all taken on one table in one light; one run per configuration; Nano answers vary between runs (B to E moved by one or two photos between run 1 and run 2). The numbers show where each configuration fails, not precise rates.
