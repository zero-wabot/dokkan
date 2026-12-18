"""Builds the Dokkan training set: Egyptian-Arabic shop-support Q&A.

Rows are written for this project (no scraped or third-party chat logs), in the
voice a small Cairo shop uses on WhatsApp: short, colloquial, prices quoted
straight from the catalogue, and a handover whenever the answer is not in it.
"""
import csv, random, itertools

random.seed(7)

CATALOG = [
    ("ايفون 13 128 جيجا", 18500, "متاح 2"),
    ("ايفون 15 256 جيجا", 42000, "متاح 1"),
    ("شاحن تايب سي أصلي 20 واط", 450, "متاح 12"),
    ("جراب سيليكون شفاف", 120, "متاح 30"),
    ("سماعة بلوتوث Anker Soundcore", 1650, "متاح 4"),
    ("باور بانك 10000 مللي", 700, "خلص"),
    ("ساعة ذكية Xiaomi Redmi Watch", 2900, "متاح 3"),
    ("كابل تايب سي 1 متر", 90, "متاح 40"),
]

SHOP = dict(name="موبايلات النور", hours="كل يوم ١٠ص – ١١م", delivery="القاهرة والجيزة بـ٥٠ جنيه، من ٣ قطع التوصيل مجاني")

PRICE_Q = [
    "بكام {n}؟", "{n} كام؟", "لو سمحت {n} بكام", "سعر {n} ايه", "بكام يا باشا {n}",
    "{n} بكام النهاردة؟", "عايز اعرف {n} بكام", "سألت قبل كده على {n}، السعر لسه زي ما هو؟",
]
PRICE_A = [
    "{n} بـ{p} جنيه.",
    "{n} عندنا بـ{p} جنيه، وده سعر النهاردة.",
    "بـ{p} جنيه. {stock}.",
    "{n} بـ{p} جنيه{stock_part}. تحب أحجزهولك؟",
]

STOCK_Q = ["{n} موجود؟", "في {n}؟", "عندكو {n} ولا خلص؟", "{n} متوفر ولا لأ؟", "لسه عندكو {n}؟"]
STOCK_A_OK = ["ايوه موجود، {stock}.", "متوفر، {stock}.", "موجود الحمد لله، {stock}."]
STOCK_A_OUT = ["{n} خلص من عندنا دلوقتي، أقدر أبلغك أول ما يوصل.", "للأسف {n} مش موجود دلوقتي، صاحبي بيجيبه أول الأسبوع."]

HOURS_Q = ["المحل فاتح لحد امتى؟", "انتوا بتفتحوا امتى؟", "فاتحين الجمعة؟", "المحل شغال دلوقتي؟", "مواعيد العمل ايه"]
HOURS_A = ["شغالين {h}.", "من {h}، تنورنا في أي وقت.", "ايوه شغالين {h}."]

DELIV_Q = ["بتوصلوا فين؟", "في توصيل لمصر الجديدة؟", "التوصيل بكام؟", "توصلوا امتى؟", "في دليفري للجيزة؟"]
DELIV_A = ["بنوصل {d}.", "ايوه، {d}.", "التوصيل عندنا {d}."]

UNKNOWN_Q = ["عندكو ايفون 16 برو ماكس؟", "في سامسونج S25؟", "عندكو لابتوب dell؟", "في ايربودز برو؟", "عندكو بلايستيشن 5؟", "في تلفزيون 55 بوصة؟"]
UNKNOWN_A = [
    "الحاجة دي مش متسجلة عندي، هسأل صاحب المحل ويرد عليك.",
    "مش متأكد إنها موجودة، سيبتلك السؤال لصاحب المحل وهيكلمك.",
    "مش عندنا في القايمة دلوقتي، ممكن أسأله وأبلغك؟",
]

HAGGLE_Q = ["لو خدت اتنين تعملهم كام؟", "مش ممكن تنزل في السعر؟", "غالي شوية، خصم؟", "لو خدت الشاحن والجراب مع بعض؟", "اخر كلام كام؟"]
HAGGLE_A = [
    "الخصم مش بإيدي، هحولك لصاحب المحل يتفق معاك.",
    "بسيب موضوع الخصم لصاحب المحل، هيكلمك حالًا.",
    "أنا بقول الأسعار بس، والخصم بيتفق عليه معاه. أبلغه؟",
]

ORDER_Q = ["عايز احجز {n}", "هجيبه بكرة الصبح", "عايز اطلب {n}، أدفع ازاي؟", "ابعتلي {n} لحد البيت", "هاخده، ابعتهولي"]
ORDER_A = ["تمام، هبلغ صاحب المحل يجهزهولك ويأكد معاك.", "أشكرك، هحول الطلب لصاحب المحل يظبط التوصيل.", "تم، صاحب المحل هيكلمك يظبط التسليم."]

COMPLAINT_Q = ["الشاحن اللي جبته من عندكم باظ", "الطلب اتأخر ساعتين", "وصلني جراب لونه غلط", "السماعة فيها صوت واطي"]
COMPLAINT_A = ["معلش على ده، بحول الشكوى لصاحب المحل حالًا.", "أنا آسف، هبلغه بالموضوع وهيرد عليك.", "معلش، سيبت الشكوى لصاحب المحل يتصرف."]

WARRANTY_Q = ["الضمان كام سنة؟", "في ضمان على الايفون؟", "لو فيه عيب أرجعه فين؟"]
WARRANTY_A = ["الضمان بيتفق عليه مع صاحب المحل، هسأله وأرد عليك.", "مش عندي تفاصيل الضمان، بحولك له."]

FRANCO = [
    ("3andko charger type c?", "ايوه عندنا شاحن تايب سي أصلي 20 واط بـ450 جنيه."),
    ("el iphone 13 bekam?", "ايفون 13 128 جيجا بـ18500 جنيه."),
    ("fe power bank?", "باور بانك 10000 مللي خلص من عندنا دلوقتي، أبلغك أول ما يوصل؟"),
    ("3ayez ageb jarab, mawgood?", "الجراب موجود، سيليكون شفاف بـ120 جنيه."),
    ("el sam3a de 7elwa? bekam", "سماعة Anker Soundcore بـ1650 جنيه، صوتها حلو فعلًا."),
    ("btwasalo lel maadi?", "بنوصل القاهرة والجيزة بـ50 جنيه، ومن 3 قطع التوصيل مجاني."),
]

GREET = [("السلام عليكم", "وعليكم السلام، نورت {shop}."), ("هاي", "أهلًا بيك، {shop} معاك."), ("مساء الخير", "مساء النور، تحت أمرك.")]
THANKS = [("شكرا", "العفو، تحت أمرك في أي وقت."), ("تمام تسلم", "تسلم، نورتنا.")]

rows = []

def add(q, a):
    rows.append((q, a))

for n, p, stock in CATALOG:
    for q in random.sample(PRICE_Q, 4):
        a = random.choice(PRICE_A).format(n=n, p=p, stock=stock,
                                          stock_part=(" و" + stock) if random.random() < .3 else "")
        add(q.format(n=n), a)
    for q in random.sample(STOCK_Q, 3):
        if "خلص" in stock:
            add(q.format(n=n), random.choice(STOCK_A_OUT).format(n=n))
        else:
            add(q.format(n=n), random.choice(STOCK_A_OK).format(stock=stock))
    if "متاح" in stock:
        for q in ORDER_Q[:3]:
            add(q.format(n=n), random.choice(ORDER_A))

for q in HOURS_Q:
    add(q, random.choice(HOURS_A).format(h=SHOP["hours"]))
for q in DELIV_Q:
    add(q, random.choice(DELIV_A).format(d=SHOP["delivery"]))
for q in UNKNOWN_Q:
    add(q, random.choice(UNKNOWN_A))
for q in HAGGLE_Q:
    add(q, random.choice(HAGGLE_A))
for q in COMPLAINT_Q:
    add(q, random.choice(COMPLAINT_A))
for q in WARRANTY_Q:
    add(q, random.choice(WARRANTY_A))

for q, a in FRANCO:
    add(q, a)
for q, a in GREET:
    add(q, a.format(shop=SHOP["name"]))
for q, a in THANKS:
    add(q, a)

# arithmetic the shop answers without inventing anything
for (n1, p1, s1), (n2, p2, s2) in itertools.combinations(CATALOG, 2):
    if random.random() < .18 and "متاح" in s1 and "متاح" in s2:
        add(f"لو خدت {n1} و{n2} مع بعض، الإجمالي كام؟",
            f"{n1} بـ{p1} جنيه و{n2} بـ{p2} جنيه، الإجمالي {p1 + p2} جنيه. التوصيل مجاني فوق ٣ قطع.")
    if random.random() < .12 and "متاح" in s1:
        add(f"عايز اتنين {n1}، الحساب كام؟",
            f"الاتنين بـ{p1 * 2} جنيه ({p1} للواحد). تحب أحجزهم؟")

# extra phrasing variety so the model sees the same intent in many words
EXTRA_Q = [
    "لو سمحت، عايز أعرف أسعار الموبايلات عندكم",
    "عندكو حاجة رخيصة للطوارئ؟",
    "أرخص شاحن عندكم بكام؟",
    "في عروض على السماعات؟",
    "المحل فين بالظبط؟",
    "بتقبلوا فودافون كاش؟",
    "في تقسيط؟",
]
EXTRA_A = [
    "أرخص حاجة عندنا الكابل بـ90 جنيه، والجراب بـ120.",
    "مفيش عروض مسجلة عندي دلوقتي، بس صاحب المحل بيظبط العروض، أسأله؟",
    "العنوان والتقسيط بيتفقوا مع صاحب المحل، هبلغه يسألك.",
    "الشاحن الأصلي 20 واط بـ450 جنيه، وفيه كابل بـ90.",
]
for q, a in zip(EXTRA_Q, itertools.cycle(EXTRA_A)):
    add(q, a)

with open("data/train.csv", "w", newline="", encoding="utf-8") as f:
    w = csv.writer(f)
    w.writerow(["instruction", "response"])
    for q, a in rows:
        w.writerow([q, a])

print("rows:", len(rows))
