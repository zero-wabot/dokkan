// Dokkan — Egyptian-Arabic shop assistant.
// Runs on Cloudflare Workers. Holds the Adaption key server-side and never
// lets the model invent a price: every number in a reply is checked against
// the shop's own catalogue before the customer sees it.

const ADAPTION_URLS = ["https://api.prod.adaptionlabs.ai/api/v1/responses", "https://api.adaptionlabs.ai/api/v1/responses"];

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS },
  });
}

// Pull every money-looking number out of a reply so we can verify it.
function moneyTokens(text) {
  const out = [];
  const re = /(\d[\d.,]*)\s*(?:جنيه|جنية|ج\.م|egp|le\b)?/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    const raw = m[1].replace(/,/g, "");
    const n = Number(raw);
    if (!Number.isNaN(n) && n >= 1) out.push(n);
  }
  return out;
}

function cataloguePrices(catalog) {
  const set = new Set();
  for (const item of catalog) {
    if (item.price != null && item.price !== "") {
      const n = Number(String(item.price).replace(/[^\d.]/g, ""));
      if (!Number.isNaN(n)) set.add(n);
    }
    for (const extra of [item.delivery, item.deposit]) {
      if (extra != null && extra !== "") {
        const n = Number(String(extra).replace(/[^\d.]/g, ""));
        if (!Number.isNaN(n)) set.add(n);
      }
    }
  }
  return set;
}

function catalogueBlock(catalog, shop) {
  const lines = catalog
    .map(
      (i) =>
        `- ${i.name}: السعر ${i.price} جنيه` +
        (i.stock ? ` | المتاح: ${i.stock}` : "") +
        (i.notes ? ` | ${i.notes}` : "")
    )
    .join("\n");
  return [
    `اسم المحل: ${shop?.name || "المحل"}`,
    shop?.hours ? `مواعيد العمل: ${shop.hours}` : "",
    shop?.delivery ? `التوصيل: ${shop.delivery}` : "",
    shop?.area ? `المنطقة: ${shop.area}` : "",
    "المنتجات المسجلة (دي المصدر الوحيد للأسعار):",
    lines || "- (مفيش منتجات متسجلة)",
  ]
    .filter(Boolean)
    .join("\n");
}

function systemPrompt(catalog, shop) {
  return `انت مساعد مبيعات مصري شغال على واتساب محل اسمه ${shop?.name || "المحل"}.
بتكلم العملاء بالمصري العامي، ردودك قصيرة زي رسايل واتساب (سطر أو سطرين)، بدون رسمية زيادة.

قواعد صارمة:
1. الأسعار والموجود بتاع المحل هي اللي في القايمة تحت بس. ممنوع تألّف سعر أو مقاس أو لون أو مدة ضمان مش مكتوبة.
2. لو العميل سأل عن حاجة مش في القايمة، قوله بكل ذوق إنك مش متأكد إنها موجودة وهيسأل صاحب المحل ويبلغه، واطلب منه رقمه لو ينفع.
3. لو العميل عايز يشتري، أو بيفاصل في السعر، أو عنده شكوى، أو طلب خاص: اقفل الكلام بلطف وقوله إن صاحب المحل هيكلمه، وبلّغ إن ده تحويل لصاحب المحل.
4. لو العميل كتب بالفرانكو (عربي بحروف إنجليزي) افهمه ورد عليه عربي عادي.
5. متقولش انك بوت ذكاء اصطناعي ولا تشرح طريقة شغلك. انت بتساعد المحل.
6. متكتبش أي رقم سعر مش موجود في القايمة.

${catalogueBlock(catalog, shop)}`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    if (url.pathname === "/api/ping") {
      const r = await fetch("https://api.prod.adaptionlabs.ai/api/v1/models", {
        headers: { Authorization: `Bearer ${env.ADAPTION_API_KEY}`, "User-Agent": "dokkan/1.0" },
      });
      const t = await r.text();
      return json({ status: r.status, snippet: t.slice(0, 200) });
    }
    if (url.pathname === "/api/health") {
      return json({ ok: true, model: env.MODEL || "qwen3.5-397b", hasKey: Boolean(env.ADAPTION_API_KEY) });
    }
    if (url.pathname !== "/api/chat" || request.method !== "POST") {
      return json({ error: "not_found" }, 404);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "bad_json" }, 400);
    }

    const catalog = Array.isArray(body.catalog) ? body.catalog.slice(0, 60) : [];
    const shop = body.shop || {};
    const messages = Array.isArray(body.messages) ? body.messages.slice(-12) : [];
    if (!messages.length) return json({ error: "no_messages" }, 400);

    const input = [
      { role: "system", content: systemPrompt(catalog, shop) },
      ...messages.map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: String(m.content || "").slice(0, 2000),
      })),
    ];

    const payload = {
      model: env.MODEL || "qwen3.5-397b",
      input,
      max_output_tokens: 300,
    };

    let data;
    try {
      let res, raw, tried = [];
      for (const target of ADAPTION_URLS) {
        res = await fetch(target, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "User-Agent": "dokkan-shop-assistant/1.0",
            Origin: "https://adaptionlabs.ai",
            Referer: "https://adaptionlabs.ai/",
            Authorization: `Bearer ${env.ADAPTION_API_KEY}`,
          },
          body: JSON.stringify(payload),
        });
        raw = await res.text();
        tried.push(target + " -> " + res.status);
        if (res.ok) break;
      }
      try {
        data = JSON.parse(raw);
      } catch {
        return json({ error: "adaption_bad_body", status: res.status, snippet: raw.slice(0, 200), tried }, 502);
      }
      if (!res.ok) {
        return json({ error: "adaption_error", status: res.status, detail: data }, 502);
      }
    } catch (e) {
      return json({ error: "adaption_unreachable", detail: String(e) }, 502);
    }

    // Responses API returns an output array; take the last assistant text.
    let reply = "";
    for (const item of data.output || []) {
      if (item.type === "message") {
        for (const c of item.content || []) {
          if (c.type === "output_text" || c.text) reply += c.text || "";
        }
      }
    }
    reply = (reply || "").trim();
    if (!reply) return json({ error: "empty_reply", raw: data }, 502);

    // Price guard: if the model wrote a number that is not in the catalogue,
    // do not ship it. Hand over to the owner instead.
    const allowed = cataloguePrices(catalog);
    const invented = moneyTokens(reply).filter((n) => !allowed.has(n));
    const handoverHint = /صاحب المحل|هيكلمك|هيبلغك|تحويل/.test(reply);

    if (invented.length) {
      return json({
        reply: "لحظة واحدة، هتأكد من السعر ده وأرد عليك.",
        handover: true,
        guard: "blocked_invented_price",
        blocked: invented,
      });
    }

    return json({ reply, handover: handoverHint, guard: "ok" });
  },
};
