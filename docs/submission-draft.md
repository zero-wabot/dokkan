# Devpost submission draft — DO NOT SUBMIT until the user approves

Event: Syntax Hacks 2026 (deadline 17 Jan 2027, 5:00 PM ET)
Track ticked: **Best use of Adaption** (also eligible for Best Demo Video)

## Name
دُكّان — Dokkan

## Elevator line
An Egyptian-Arabic shop assistant that answers WhatsApp customer questions from the
shop's own price list, and refuses to say a price it cannot match to that list.

## What it does
A shop owner pastes their price list (name | price | stock). Customers then ask the
questions they actually ask on WhatsApp — "بكام؟", "موجود؟", "بتوصلوا فين؟", or the same
thing in Franco — and the assistant answers in Egyptian colloquial Arabic, using only the
catalogue. Haggling, orders, complaints, warranty questions and products that are not in
the list go to the owner with a visible handover, instead of being answered with a guess.

## Who it is for
Small shops in Cairo and Giza that run their sales through WhatsApp and answer the same
questions all day between customers.

## How it works
- `server.js` — Node backend. Builds the prompt, calls Adaption's Responses API, runs the
  price guard, rate limits public calls.
- `guard.js` — the price guard. Every price claim in a reply is matched against the
  catalogue before the customer sees it: one product in a clause must match that product's
  price × quantity, several products must match a sum, a price with no product behind it
  must match a catalogue price or the delivery fee, and a product the catalogue does not
  have is refused rather than priced. Foreign currency is rejected outright. 25 test cases
  in `test/guard.test.js`.
- `data/train.csv` — 129 Egyptian-Arabic shop-support pairs written for this project.
- Adaption — the dataset is adapted and trained with AutoScientist on the account, and the
  assistant is served through Adaption's model API.

## What was built during the hackathon
Everything in this repo was written between 14 Dec 2026 and the submission date. The
training data was written for this project; no third-party chat logs and no real shop's
price list are used.

## Links
- Live: https://dokkan-b3kh.onrender.com
- Code: https://github.com/zero-wabot/dokkan
- Video: (to be recorded)

## Honest limits to state in the description
- The guard checks money numbers, not the quality of the advice.
- A wrong claim phrased without a currency word is not caught.
- The free hosting tier sleeps when idle; the first load can take up to a minute.
