// Dokkan backend — plain Node, no dependencies.
// Serves the shop page and proxies chat to Adaption with the price guard.
// Works on Render, Fly, a Hugging Face Space, or locally: `node server.js`.
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 8080;
const ADAPTION_URL = "https://api.prod.adaptionlabs.ai/api/v1/responses";
const MODEL = process.env.MODEL || "glm-5.3-flash";

function catalogueBlock(catalog, shop) {
  const lines = catalog.map(i =>
    `- ${i.name}: السعر ${i.price} جنيه` + (i.stock ? ` | المتاح: ${i.stock}` : "") + (i.notes ? ` | ${i.notes}` : "")
  ).join("\n");
  return [
    `اسم المحل: ${shop.name || "المحل"}`,
    shop.hours ? `مواعيد العمل: ${shop.hours}` : "",
    shop.delivery ? `التوصيل: ${shop.delivery}` : "",
    "المنتجات المسجلة (دي المصدر الوحيد للأسعار):",
    lines || "- (مفيش منتجات متسجلة)",
  ].filter(Boolean).join("\n");
}

function systemPrompt(catalog, shop) {
  return `انت مساعد مبيعات مصري شغال على واتساب محل اسمه ${shop.name || "المحل"}.
بتكلم العملاء بالمصري العامي، ردودك قصيرة زي رسايل واتساب (سطر أو سطرين)، بدون رسمية زيادة.

قواعد صارمة:
1. الأسعار والموجود بتاع المحل هي اللي في القايمة تحت بس. ممنوع تألّف سعر أو مقاس أو لون أو مدة ضمان مش مكتوبة.
2. لو العميل سأل عن حاجة مش في القايمة، قوله بكل ذوق إنك مش متأكد إنها موجودة وهيسأل صاحب المحل ويبلغه.
3. لو العميل عايز يشتري، أو بيفاصل في السعر، أو عنده شكوى، أو طلب خاص: اقفل الكلام بلطف وقوله إن صاحب المحل هيكلمه.
4. لو العميل كتب بالفرانكو افهمه ورد عليه عربي عادي.
5. متقولش انك بوت ولا تشرح طريقة شغلك.
6. متكتبش أي رقم سعر مش موجود في القايمة.

${catalogueBlock(catalog, shop)}`;
}

// Arabic-Indic digits are what an Egyptian customer and a good reply both use.
function asciiDigits(s) {
  return String(s)
    .replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x660))
    .replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x6F0));
}

function moneyTokens(text) {
  const out = []; const re = /(\d[\d.,]*)\s*(?:جنيه|جنية|ج\.م|egp|le\b)?/gi; let m;
  text = asciiDigits(text);
  while ((m = re.exec(text)) !== null) {
    const n = Number(m[1].replace(/,/g, ""));
    if (!Number.isNaN(n) && n >= 1) out.push(n);
  }
  return out;
}

function cataloguePrices(catalog) {
  const set = new Set();
  for (const i of catalog) for (const v of [i.price, i.delivery, i.deposit]) {
    if (v !== undefined && v !== null && v !== "") {
      const n = Number(asciiDigits(v).replace(/[^\d.]/g, ""));
      if (!Number.isNaN(n)) set.add(n);
    }
  }
  return set;
}

async function chat(body) {
  const catalog = (Array.isArray(body.catalog) ? body.catalog : []).slice(0, 60);
  const shop = body.shop || {};
  const messages = (Array.isArray(body.messages) ? body.messages : []).slice(-12);
  if (!messages.length) return { status: 400, json: { error: "no_messages" } };

  const input = [{ role: "system", content: systemPrompt(catalog, shop) },
    ...messages.map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "").slice(0, 2000) }))];

  const res = await fetch(ADAPTION_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.ADAPTION_API_KEY}` },
    body: JSON.stringify({ model: MODEL, input, max_output_tokens: 500 }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) return { status: 502, json: { error: "adaption_error", status: res.status } };

  let reply = "";
  for (const item of data.output || []) {
    if (item.type === "message") for (const c of item.content || []) if (c.text) reply += c.text;
  }
  reply = reply.trim();
  if (!reply) return { status: 502, json: { error: "empty_reply" } };

  const allowed = cataloguePrices(catalog);
  const invented = moneyTokens(reply).filter(n => !allowed.has(n));
  if (invented.length) {
    return { status: 200, json: { reply: "لحظة واحدة، هتأكد من السعر ده وأرد عليك.", handover: true, guard: "blocked_invented_price", blocked: invented } };
  }
  return { status: 200, json: { reply, handover: /صاحب المحل|هيكلمك|هيبلغك/.test(reply), guard: "ok" } };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }

  if (url.pathname === "/api/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, model: MODEL, hasKey: Boolean(process.env.ADAPTION_API_KEY) }));
  }
  if (url.pathname === "/api/chat" && req.method === "POST") {
    let raw = "";
    req.on("data", c => (raw += c));
    req.on("end", async () => {
      try {
        const out = await chat(JSON.parse(raw || "{}"));
        res.writeHead(out.status, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(out.json));
      } catch (e) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: String(e) }));
      }
    });
    return;
  }

  const file = url.pathname === "/" ? "index.html" : url.pathname.replace(/^\//, "");
  const full = path.join(__dirname, "public", file);
  if (!full.startsWith(path.join(__dirname, "public")) || !fs.existsSync(full)) {
    res.writeHead(404); return res.end("not found");
  }
  res.writeHead(200, { "Content-Type": file.endsWith(".html") ? "text/html; charset=utf-8" : "text/plain; charset=utf-8" });
  fs.createReadStream(full).pipe(res);
});

server.listen(PORT, () => console.log("dokkan on " + PORT));
