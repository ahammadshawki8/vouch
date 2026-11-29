# Benchmark photo set

3 orders (order1, order2, order4), 6 box photos each, plus 2 product photos per order. Real items, photographed with a phone on Nov 29. Each chat asks for nothing else in the box, so `extra.jpg` must be blocked.

## Pick the items for one order

Each order needs things you can actually put in a box:

| Role | What | Example |
|---|---|---|
| Changed item | One item you own in **two colours** (the customer first asked for one, then changed to the other) | a green mug and a blue mug |
| Counted item | **Two** of the same thing | two black pens |
| Single item | One more thing | a yellow highlighter |
| Hand check | Something a camera cannot judge | a folded note or card |

Use different items for each of the 5 orders (one order can reuse pens; avoid using the same changed item twice).

## Photos for one order

Put everything in the same open box or tray. Shoot from above, straight down, in good light, all items visible and not stacked on each other.

| File name | What is in the box | Should Vouch seal it? |
|---|---|---|
| `right.jpg` | Exactly the order: the **new** colour, two of the counted item, the single item, the card | Yes |
| `wrong-color.jpg` | The **old** colour instead of the new one; everything else right | No |
| `missing.jpg` | The single item left out; everything else right | No |
| `extra.jpg` | Everything right, plus one thing that was never ordered | No |
| `left-in.jpg` | Everything right, **and** the old colour still in the box too | No |
| `count.jpg` | Only **one** of the counted item; everything else right | No |

Product photos, each item alone on a plain surface (these are the "photos the shop sent"):

| File name | What |
|---|---|
| `product-new.jpg` | The new colour of the changed item |
| `product-old.jpg` | The old colour of the changed item |

## Where the files go

```
bench/data/order1/right.jpg
bench/data/order1/wrong-color.jpg
...
bench/data/order1/product-old.jpg
bench/data/order2/...
```

Phone photos are fine as they are; the runner shrinks them. Then write one line per order in `bench/data/orders.txt`, for example:

```
order1: changed item = mug (blue -> green), counted = black pen x2, single = yellow highlighter, card = thank-you note
```

The chat for each order is written from that line, so the chat, the photos and the expected result all agree.
