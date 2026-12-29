// Dokkan backend — plain Node, no dependencies.
// Serves the shop page and proxies chat to Adaption. The API key lives in the
// environment, never in the page and never in the repo.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { checkReply } = require("./guard.js");

const PORT = process.env.PORT || 8080;
const ADAPTION_URL = "https://api.prod.adaptionlabs.ai/api/v1/responses";
const MODEL = process.env.MODEL || "glm-5.3-flash";
const MAX_OUTPUT_TOKENS = 500;

// Public endpoint: keep strangers from draining the Adaption credits.
const WINDOW_MS = 60 * 60 * 1000;
const PER_IP_LIMIT = 30;
const GLOBAL_LIMIT = 600;
const hits = new Map();
let globalHits = { count: 0, resetAt: Date.now() + WINDOW_MS };

function rateLimited(ip) {
  const now = Date.now();
  if (now > globalHits.resetAt) globalHits = { count: 0, resetAt: now + WINDOW_MS };
  if (globalHits.count >= GLOBAL_LIMIT) return true;
  const rec = hits.get(ip);
  if (!rec || now > rec.resetAt) {
    hits.set(ip, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    if (rec.count >= PER_IP_LIMIT) return true;
    rec.count++;
  }
  globalHits.count++;
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (now > v.resetAt) hits.delete(k);
  }
  return false;
}

// Serves the shop page and proxies chat to Adaption. The API key lives in the
// environment, never in the page and never in the repo.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { checkReply } = require("./guard.js");

// Security headers, applied to every response.
const ALLOWED_ORIGINS = new Set([
  "https://dokkan-b3kh.onrender.com",
  "https://zero-wabot.github.io",
  ...(process.env.APP_ORIGINS ? process.env.APP_ORIGINS.split(",").map(s => s.trim()).filter(Boolean) : []),
]);

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data:",
  "connect-src 'self' https://fonts.gstatic.com",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join("; ");

function applySecurityHeaders(res, origin) {
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "geolocation=(), camera=(), microphone=()");
  res.setHeader("Content-Security-Policy", CSP);
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }
}

const PORT = process.env.PORT || 8080;
const ADAPTION_URL = "https://api.prod.adaptionlabs.ai/api/v1/responses";
const MODEL = process.env.MODEL || "glm-5.3-flash";
const MAX_OUTPUT_TOKENS = 500;

// Public endpoint: keep strangers from draining the Adaption credits.
const WINDOW_MS = 60 * 60 * 1000;
const PER_IP_LIMIT = 30;
const GLOBAL_LIMIT = 600;
const hits = new Map();
let globalHits = { count: 0, resetAt: Date.now() + WINDOW_MS };

function rateLimited(ip) {
  const now = Date.now();
  if (now > globalHits.resetAt) globalHits = { count: 0, resetAt: now + WINDOW_MS };
  if (globalHits.count >= GLOBAL_LIMIT) return true;
  const rec = hits.get(ip);
  if (!rec || now > rec.resetAt) {
    hits.set(ip, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    if (rec.count >= PER_IP_LIMIT) return true;
    rec.count++;
  }
  globalHits.count++;
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (now > v.resetAt) hits.delete(k);
  }
  return false;
}

function deliveryFeeOf(shop) {
  const raw = String(shop.deliveryFee ?? shop.delivery ?? "");
  const m = raw.replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x660)).match(/\d+/);
  return m ? Number(m[0]) : null;
}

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
    body: JSON.stringify({ model: MODEL, input, max_output_tokens: MAX_OUTPUT_TOKENS }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) return { status: 502, json: { error: "adaption_error", status: res.status } };

  let reply = "";
  for (const item of data.output || []) {
    if (item.type === "message") for (const c of item.content || []) if (c.text) reply += c.text;
  }
  reply = reply.trim();
  if (!reply) return { status: 502, json: { error: "empty_reply" } };

  const lastUser = [...messages].reverse().find(m => m.role !== "assistant");
  const verdict = checkReply(reply, catalog, { deliveryFee: deliveryFeeOf(shop) }, lastUser ? lastUser.content : "");
  if (!verdict.ok) {
    return { status: 200, json: {
      reply: "لحظة واحدة، هتأكد من السعر ده وأرد عليك.",
      handover: true,
      guard: "blocked",
      reason: verdict.reason,
      blocked: verdict.claim ?? null,
      draft: reply,
    } };
  }
  return { status: 200, json: { reply, handover: /صاحب المحل|هيكلمك|هيبلغك/.test(reply), guard: "ok" } };
}

function send(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  applySecurityHeaders(res, req.headers.origin);
  if (req.method === "OPTIONS") {
    if (req.headers.origin && !ALLOWED_ORIGINS.has(req.headers.origin)) { res.writeHead(403); return res.end(); }
    res.writeHead(204); return res.end();
  }

  if (url.pathname === "/api/health") {
    return send(res, 200, { ok: true, model: MODEL, hasKey: Boolean(process.env.ADAPTION_API_KEY) });
  }
  if (url.pathname === "/api/chat" && req.method === "POST") {
    const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket.remoteAddress || "unknown";
    if (rateLimited(ip)) {
      return send(res, 429, { error: "rate_limited", message: "عدد الرسائل كتير دلوقتي، جرّب بعد شوية." });
    }
    let raw = "";
    req.on("data", c => { raw += c; if (raw.length > 100_000) req.destroy(); });
    req.on("end", async () => {
      try {
        const out = await chat(JSON.parse(raw || "{}"));
        send(res, out.status, out.json);
      } catch (e) {
        send(res, 500, { error: "server_error" });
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

if (require.main === module) server.listen(PORT, () => console.log("dokkan on " + PORT));
module.exports = { server };
