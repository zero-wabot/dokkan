// Dokkan price guard.
// Pure functions, no network: everything the reply is checked against comes
// from the shop's own catalogue. If a claim cannot be tied to the catalogue,
// the reply is withheld and the conversation goes to the owner.

function asciiDigits(s) {
  return String(s)
    .replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x660))
    .replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x6F0));
}

function normalize(s) {
  return asciiDigits(s)
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "")   // diacritics
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function wordsOf(name) {
  return normalize(name).split(" ").filter(Boolean);
}

// Words that follow a number when it is a capacity or a size, not a model
// number: "128 جيجا", "10000 مللي", "20 واط".
const UNIT_WORDS = new Set(["جيجا", "جيجابايت", "ميجا", "ميجابايت", "تيرا", "مللي", "ملي", "واط", "فولت",
  "امبير", "بوصه", "انش", "لتر", "كجم", "كيلو", "جرام", "مم", "سم", "ساعه", "ساعات", "شهر", "شهور", "ميجابكسل"]);

// The numbers that name the model ("13" in "ايفون 13 128 جيجا"), as opposed to
// a capacity the customer already knows ("128 جيجا").
function modelNumbersOf(name) {
  const toks = wordsOf(name);
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    if (/^\d+$/.test(toks[i])) {
      const next = toks[i + 1];
      if (!next || !UNIT_WORDS.has(next)) out.push(toks[i]);
    }
  }
  return out;
}

// A reply rarely repeats the catalogue string exactly ("الآيفون ١٣ بـ ١٨٥٠٠ جنيه"
// for "ايفون 13 128 جيجا"), so match on the distinctive tokens instead:
// - the full name, or
// - a word no other catalogue item uses ("جراب" for "جراب سيليكون شفاف"), or
// - the longest word of the name.
// A model number in the text must be the item's own, so "ايفون 16" never
// resolves to the iPhone 13. Capacity digits are usually left out of a short
// answer, so they are never required.
function mentions(haystack, itemName, allNames = []) {
  const hay = normalize(haystack);
  const name = normalize(itemName);
  if (!name || !hay) return false;
  if (hay.includes(name)) return true;
  const words = wordsOf(itemName).filter(t => !/^\d+$/.test(t));
  const others = allNames.filter(n => n !== itemName).map(n => wordsOf(n));
  const own = words.filter(w => w.length >= 3 && !others.some(o => o.includes(w)));
  const longest = words.slice().sort((a, b) => b.length - a.length)[0];
  const wordHit = own.some(w => hay.includes(w)) || (longest ? hay.includes(longest) : false);
  const tokens = new Set(hay.split(" "));
  const models = modelNumbersOf(itemName);
  if (models.length) {
    if (!models.every(n => tokens.has(n))) return false;
  }
  return wordHit;
}

const CURRENCY = "(?:جنيه|جنية|جنيهات|ج\\.م\\.?|egp|le)";
const FOREIGN = /(\$|usd|دولار|€|eur|يورو|ريال|sar|aed|درهم)/i;

function priceOf(v) {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(asciiDigits(v).replace(/[^\d.]/g, ""));
  return Number.isNaN(n) ? null : n;
}

// Every price claim in a clause, e.g. "بـ18500 جنيه" -> 18500
function claimsIn(clause) {
  const out = [];
  const re = new RegExp("(\\d[\\d.,]*)\\s*" + CURRENCY, "gi");
  let m;
  while ((m = re.exec(clause)) !== null) {
    const n = Number(m[1].replace(/,/g, ""));
    if (!Number.isNaN(n)) out.push(n);
  }
  return out;
}

// Quantity immediately before a product name, e.g. "اتنين جراب" -> 2
const QTY_WORDS = { "اتنين": 2, "٢": 2, "تلاته": 3, "ثلاثه": 3, "اربعه": 4, "خمسه": 5, "عشره": 10 };

function quantityFor(clause, itemName) {
  const n = normalize(clause);
  const name = normalize(itemName);
  const idx = n.indexOf(name);
  if (idx < 0) return 1;
  const before = n.slice(Math.max(0, idx - 24), idx);
  for (const [word, q] of Object.entries(QTY_WORDS)) {
    if (before.includes(normalize(word))) return q;
  }
  const m = before.match(/(\d+)\s*$/);
  if (m) {
    const q = Number(m[1]);
    if (q >= 1 && q <= 20) return q;
  }
  return 1;
}

/**
 * Decide whether a model reply may be shown to the customer.
 * Returns {ok:true} or {ok:false, reason, claim}.
 */
function checkReply(reply, catalog, shop = {}, context = "") {
  const text = String(reply || "");
  if (FOREIGN.test(text)) return { ok: false, reason: "foreign_currency" };

  const items = (catalog || []).map(i => ({ name: i.name, price: priceOf(i.price) }))
    .filter(i => i.price !== null);
  const delivery = priceOf(shop.deliveryFee);

  // "18,500" must not be split into two numbers by the clause splitter.
  const cleaned = asciiDigits(text).replace(/(\d),(?=\d{3}(?!\d))/g, "$1");
  const clauses = cleaned.split(/[\n.!?؟،,؛;]+/).map(c => c.trim()).filter(Boolean);

  // Totals built from products named anywhere in the reply, so a closing line
  // like "الإجمالي 170 جنيه" can still be checked.
  // A short answer often does not repeat the product name ("الاتنين بـ240 جنيه"),
  // so the customer's last message counts as context for what is being priced.
  const names = items.map(i => i.name);
  const replyMentioned = items.filter(i => mentions(text, i.name, names) || mentions(context || "", i.name, names));
  let replyTotals = new Set([0]);
  if (replyMentioned.length > 0 && replyMentioned.length <= 6) {
    for (const item of replyMentioned) {
      const next = new Set();
      for (const base of replyTotals) for (let q = 1; q <= 5; q++) next.add(base + item.price * q);
      replyTotals = next;
    }
  } else {
    replyTotals = new Set();
  }

  for (const clause of clauses) {
    const claims = claimsIn(clause);
    if (!claims.length) continue;

    let mentioned = items.filter(i => mentions(clause, i.name, names));
    if (mentioned.length === 0) {
      // The clause itself may split a product's name across commas ("ايفون ١٣ بـ ١٨٥٠٠ جنيه، ١٢٨ جيجا"),
      // so fall back to what the whole reply (plus the question) is about.
      if (replyMentioned.length === 1) mentioned = replyMentioned;
      else if (replyMentioned.length > 1) mentioned = replyMentioned;
    }

    if (mentioned.length === 0) {
      // The clause names something the catalogue knows but no product matched it
      // (e.g. "ايفون 15" when only "ايفون 13" is in the list): refuse to price it.
      const vocab = new Set();
      for (const i of items) for (const t of normalize(i.name).split(" ")) if (t.length >= 3 && !/^\d+$/.test(t)) vocab.add(t);
      const clauseWords = normalize(clause).split(" ");
      if (clauseWords.some(w => vocab.has(w))) {
        return { ok: false, reason: "unknown_product_with_price", claim: claims[0] };
      }
      // A price with no product named: only a catalogue price or the delivery fee.
      for (const c of claims) {
        const ok = items.some(i => i.price === c)
          || (delivery !== null && c === delivery)
          || replyTotals.has(c)
          || (delivery !== null && replyTotals.has(c - delivery));
        if (!ok) return { ok: false, reason: "price_without_product", claim: c };
      }
      continue;
    }

    if (mentioned.length === 1) {
      const item = mentioned[0];
      const qty = quantityFor(clause, item.name);
      const allowed = new Set();
      for (let q = 1; q <= 10; q++) allowed.add(item.price * q);
      if (delivery !== null) {
        allowed.add(delivery);
        allowed.add(item.price + delivery);
        allowed.add(item.price * qty + delivery);
      }
      for (const c of claims) {
        if (!allowed.has(c)) return { ok: false, reason: "price_mismatch:" + item.name, claim: c };
      }
      continue;
    }

    // Several products in one clause: allow any sum of their unit prices times 1..5.
    // Every mentioned product must contribute at least one unit, so a total
    // that silently drops one of them is not accepted.
    let totals = new Set([0]);
    for (const item of mentioned) {
      const next = new Set();
      for (const base of totals) for (let q = 1; q <= 5; q++) next.add(base + item.price * q);
      totals = next;
    }
    for (const c of claims) {
      const ok = totals.has(c) || (delivery !== null && totals.has(c - delivery));
      if (!ok) return { ok: false, reason: "total_mismatch", claim: c };
    }
  }
  return { ok: true };
}

module.exports = { checkReply, asciiDigits, normalize, claimsIn };
