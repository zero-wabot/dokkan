// Fixed synthetic catalogue. No real shop's data.
const { checkReply } = require("../guard.js");

const CATALOG = [
  { name: "ايفون 13 128 جيجا", price: 18500, stock: "متاح 2" },
  { name: "شاحن تايب سي أصلي 20 واط", price: 450, stock: "متاح 12" },
  { name: "جراب سيليكون شفاف", price: 120, stock: "متاح 30" },
  { name: "باور بانك 10000 مللي", price: 700, stock: "خلص" },
];
const SHOP = { name: "محل تجريبي", deliveryFee: 50 };

const cases = [
  // [label, reply, expected ok]
  ["correct price, Arabic-Indic digits", "ايفون 13 128 جيجا بـ١٨٥٠٠ جنيه، متاح منه ٢.", true],
  ["correct price, ASCII digits", "ايفون 13 128 جيجا بـ18500 جنيه.", true],
  ["correct price of a small item", "الجراب سيليكون شفاف بـ120 جنيه.", true],
  ["price of the wrong product", "الجراب سيليكون شفاف بـ18500 جنيه.", false],
  ["wrong product, different item", "الشاحن تايب سي أصلي 20 واط بـ120 جنيه.", false],
  ["foreign currency", "الشاحن تايب سي أصلي 20 واط بـ500 دولار.", false],
  ["foreign currency symbol", "الجراب سيليكون شفاف بـ$12.", false],
  ["quantity total correct", "اتنين جراب سيليكون شفاف = 240 جنيه.", true],
  ["quantity total wrong", "اتنين جراب سيليكون شفاف = 300 جنيه.", false],
  ["single item times quantity written as number", "3 جراب سيليكون شفاف بـ360 جنيه.", true],
  ["sum of two products correct", "الجراب سيليكون شفاف والشاحن تايب سي أصلي 20 واط بـ570 جنيه.", true],
  ["sum of two products wrong", "الجراب سيليكون شفاف والشاحن تايب سي أصلي 20 واط بـ600 جنيه.", false],
  ["price plus delivery", "الجراب سيليكون شفاف بـ120 جنيه والتوصيل 50 جنيه، الإجمالي 170 جنيه.", true],
  ["invented price with no product", "السعر 999 جنيه.", false],
  ["unanswerable request, honest handover", "الحاجة دي مش في القايمة، هسأل صاحب المحل وأبلغك.", true],
  ["unanswerable request, invented answer", "ايفون 16 برو ماكس بـ30000 جنيه.", false],
  ["stock answer without a price", "باور بانك 10000 مللي خلص من عندنا دلوقتي، أبلغك أول ما يوصل؟", true],
  ["paraphrased product name, correct price", "الآيفون ١٣ سعة ١٢٨ جيجا عندنا بـ ١٨٥٠٠ جنيه، ومتاح حالياً", true],
  ["paraphrased product name, wrong price", "الآيفون ١٣ سعة ١٢٨ جيجا عندنا بـ ٤٢٠٠٠ جنيه", false],
  ["wrong model number, other model's price", "ايفون 15 بـ18500 جنيه", false],
  ["thousands separator in the price", "ايفون 13 بمساحة 128 جيجا بـ 18,500 جنيه، ومتاح قطعتين", true],
  ["thousands separator with a wrong price", "ايفون 13 بمساحة 128 جيجا بـ 19,500 جنيه", false],
  ["product name split across clauses", "ايفون ١٣ بـ ١٨٥٠٠ جنيه، ١٢٨ جيجا، ومتوفر قطعتين", true],
  // A short answer that names the item only by its category word ("جراب" for
  // "جراب سيليكون شفاف") or leaves out the capacity digits must still pass
  // when the price is genuinely on the list.
  ["bare category word, correct quantity total", "اتنين جراب بـ ٢٤٠ جنيه، بس لو عايز تفاوض هقول لصاحب المحل.", true],
  ["bare category word, wrong quantity total", "اتنين جراب بـ ٣٠٠ جنيه.", false],
  ["bare word for a single item, correct price", "الشاحن بـ450 جنيه.", true],
  ["model number without capacity, correct price", "الآيفون ١٣ بـ ١٨٥٠٠ جنيه، ومتاح عندنا.", true],
  ["unknown model number with a catalogue price", "ايفون 16 بـ18500 جنيه.", false],
];

// A short answer that relies on the customer's question for the product name.
const contextCases = [
  ["answer with no product name, context names one", "الاتنين بـ240 جنيه.", "لو خدت اتنين جراب سيليكون شفاف تعملهم كام؟", true],
  ["answer with no product name, wrong total", "الاتنين بـ300 جنيه.", "لو خدت اتنين جراب سيليكون شفاف تعملهم كام؟", false],
];

let failed = 0;
for (const [label, reply, context, expected] of contextCases) {
  const res = checkReply(reply, CATALOG, SHOP, context);
  const pass = res.ok === expected;
  if (!pass) failed++;
  console.log((pass ? "PASS" : "FAIL") + "  " + label + "  -> ok=" + res.ok + (res.reason ? " (" + res.reason + ")" : ""));
}
for (const [label, reply, expected] of cases) {
  const res = checkReply(reply, CATALOG, SHOP);
  const pass = res.ok === expected;
  if (!pass) failed++;
  console.log((pass ? "PASS" : "FAIL") + "  " + label + "  -> ok=" + res.ok + (res.reason ? " (" + res.reason + ")" : ""));
}
console.log(failed ? failed + " failed" : "all " + cases.length + " passed");
process.exit(failed ? 1 : 0);
