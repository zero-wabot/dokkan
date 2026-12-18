# دُكّان — Dokkan

An Egyptian-Arabic shop assistant for WhatsApp. The shop owner pastes their price list;
the assistant answers customers in Egyptian colloquial Arabic (and Franco-Arabic), quotes
only prices that are in that list, and hands the conversation to the owner for anything it
cannot ground: haggling, orders, complaints, and items that are not in the catalogue.

Built for **Syntax Hacks 2026** (14 Dec 2026 – 17 Jan 2027), solo entry, in the
**Best use of Adaption** track.

## The problem

A small Cairo shop answers the same questions all day on WhatsApp: "بكام؟", "موجود؟",
"بتوصلوا فين؟". The owner answers between customers, at midnight, and gets it wrong when
they are tired. Generic chatbots make it worse: they invent a price, and the shop has to
apologise for it in front of the customer.

## What this does

- **Catalogue in, answers out.** The owner pastes a price list (name | price | stock).
  Every price the assistant writes is checked against that list before it is sent.
- **A price guard that fails closed.** If the model writes a number that is not in the
  catalogue, the reply is replaced with "لحظة واحدة، هتأكد من السعر" and the conversation
  is flagged for the owner. The guard runs in the Worker, not in the prompt.
- **Handover instead of guessing.** Haggling, orders, complaints, warranty questions and
  unknown products all end with a visible handover badge for the owner.
- **Egyptian Arabic and Franco.** "3andko charger type c?" and "عندكو شاحن تايب سي؟" get
  the same answer.

## How it is built

```
index.html   the shop panel and the customer chat (static, GitHub Pages)
worker.js    Cloudflare Worker: prompt, Adaption call, price guard, CORS
data/        the Egyptian-Arabic shop-support training set
```

The Worker holds the Adaption key and calls Adaption's Responses API
(`POST /api/v1/responses`). The model is trained with **Adaption AutoScientist** on
`data/train.csv` (Egyptian-Arabic shop-support Q&A written for this project), and the
site is served through an Adaption stack so the model keeps improving from real
conversations.

## Run it locally

```bash
python3 data/make_dataset.py          # rebuilds data/train.csv
# serve the static page
python3 -m http.server 8080
```

The page reads the Worker URL from `localStorage`; open `index.html#dev` once to point it at
your own deployment.

## Deploy the Worker

```bash
export ADAPTION_API_KEY=...           # never commit this
# set the secret in Cloudflare, then upload worker.js as a Worker with the
# /api/chat and /api/health routes
```

## Training data

`data/train.csv` has one row per customer question with the reply the shop would send.
It is written for this project from a real shop catalogue shape (mobile shop in Cairo);
no third-party chat logs or scraped data are included. Prices in the training set belong to
the sample shop, which is why the Worker still re-checks every number against the live
catalogue at answer time.

## Licence

MIT.
