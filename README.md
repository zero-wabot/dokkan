# دُكّان — Dokkan

An Egyptian-Arabic shop assistant for WhatsApp. The shop owner pastes a price list;
the assistant answers customers in Egyptian colloquial Arabic (and Franco-Arabic) using
only what is in that list, and hands the conversation to the owner when it cannot ground
an answer.

Built for **Syntax Hacks 2026** (14 Dec 2026 – 17 Jan 2027), solo entry, **Best use of Adaption** track.

## The problem

A small Cairo shop answers the same questions all day on WhatsApp: "بكام؟", "موجود؟",
"بتوصلوا فين؟". The owner answers between customers and at midnight, and a generic
chatbot makes it worse by inventing a price the shop then has to apologise for.

## What this does

- **Catalogue in, answers out.** The owner pastes `name | price | stock` lines. The
  assistant answers from that list and from nothing else.
- **A price guard that runs in the backend, not in the prompt.** Every price claim in a
  reply is checked against the catalogue before the customer sees it. A claim that does
  not match is replaced with "لحظة واحدة، هتأكد من السعر ده وأرد عليك" and the
  conversation is flagged for the owner.
- **Handover instead of guessing.** Haggling, orders, complaints, warranty questions and
  products that are not in the catalogue end with a visible handover badge.
- **Egyptian Arabic and Franco.** "3andko charger type c?" and "عندكو شاحن تايب سي؟" get
  the same answer.

## What the price guard actually checks

`guard.js` is pure functions with no network access. Given a reply and a catalogue it:

1. Rejects any reply that mentions a currency other than the Egyptian pound.
2. Reads every number that is attached to a currency word (جنيه / ج.م / EGP / LE), in
   Arabic-Indic or ASCII digits.
3. If a clause names exactly one product, the claimed number must equal that product's
   price times a quantity (1–10), or that amount plus the delivery fee. A product is
   recognised by its name or by its distinctive tokens, so "الآيفون ١٣ سعة ١٢٨ جيجا"
   binds to "ايفون 13 128 جيجا".
4. If a clause names several products, the claimed number must equal a sum of those
   products at 1–5 units each, optionally plus delivery.
5. If a clause names no product, the number must equal a catalogue price, the delivery
   fee, or a total built from products named in the reply or in the customer's last
   message. If the clause uses a word the catalogue knows ("ايفون") but no product
   matches it ("ايفون 15" when only "ايفون 13" is listed), the reply is refused rather
   than priced.

**What it does not do.** It is a catalogue matcher, not a proof of correctness. It cannot
catch a wrong claim phrased without a currency word, and it binds a price to a product by
the product's name as written in the catalogue, so a reply that refers to a product by a
different nickname can escape the binding. It also does not judge whether the advice is
good, only whether the money numbers are consistent with the list.

`node test/guard.test.js` runs 25 cases against a fixed synthetic catalogue: correct
prices in both digit systems, a price taken from the wrong product, a foreign currency,
quantity totals (right and wrong), sums of two products (right and wrong), price plus
delivery, paraphrased product names with the right and the wrong price, a wrong model
number carrying another model's price, an invented price with no product behind it, a price written with a thousands
separator, and an unanswerable request handled honestly. All 25 pass.

## How it is built

```
index.html, public/index.html   the shop panel and the customer chat (static)
server.js                       Node backend: prompt, Adaption call, price guard, rate limit
guard.js                        the price guard (pure, tested)
test/guard.test.js              the guard's test cases
data/train.csv                  Egyptian-Arabic shop-support training set
data/make_dataset.py            rebuilds that set
```

The backend holds the Adaption key in an environment variable and calls Adaption's
Responses API (`POST /api/v1/responses`). The model is trained with **Adaption
AutoScientist** on `data/train.csv`.

Public chat calls are rate limited per IP (30 per hour) and globally (600 per hour) so a
public URL cannot drain the Adaption credits.

## Run it locally

```bash
python3 data/make_dataset.py            # rebuild the training set
node test/guard.test.js                 # the guard's tests
ADAPTION_API_KEY=... node server.js     # http://localhost:8080
```

## Training data

`data/train.csv` holds one customer question per row with the reply the shop would send.
It was written for this project from a synthetic mobile-shop catalogue in Cairo; it
contains no real shop's price list and no third-party chat logs. Prices in the training set
belong to the sample shop, which is why the backend still re-checks every number against
the live catalogue at answer time.

## Licence

MIT.
