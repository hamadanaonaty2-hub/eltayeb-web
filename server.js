/* AL TAYEB — server.js (بدون أي مكتبات خارجية — يحتاج Node 18 أو أحدث فقط)
   التشغيل:  node server.js     ثم افتح  http://localhost:1998
   كل الأسرار في ملف .env (لا تضعها أبداً داخل index.html) */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

/* ---------- تحميل .env ---------- */
(function loadEnv() {
  try {
    const f = path.join(__dirname, ".env");
    if (!fs.existsSync(f)) return;
    for (const line of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (!m || line.trim().startsWith("#")) continue;
      let v = m[2];
      if (/^(".*"|'.*')$/.test(v)) v = v.slice(1, -1);
      if (process.env[m[1]] === undefined) process.env[m[1]] = v;
    }
  } catch (e) { console.error("تعذر قراءة .env:", e.message); }
})();
const E = (k, d = "") => (process.env[k] !== undefined && process.env[k] !== "" ? process.env[k] : d);

const PORT = parseInt(E("PORT", "1998"), 10);
const BASE_URL = E("BASE_URL", "http://localhost:" + PORT).replace(/\/$/, "");
const GEMINI_API_KEY = E("GEMINI_API_KEY");
const GEMINI_MODEL = E("GEMINI_MODEL", "");
const GEMINI_IMAGE_MODEL = E("GEMINI_IMAGE_MODEL", "");
const ADMIN_USER = E("ADMIN_USER", "admin");
const ADMIN_PASSWORD = E("ADMIN_PASSWORD");
let JWT_SECRET = E("JWT_SECRET");
const DATA_DIR = path.resolve(__dirname, E("DATA_DIR", "data"));
const PUBLIC_DIR = path.resolve(__dirname, E("PUBLIC_DIR", "public"));
const DEV_USERS = E("DEV_USERS").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
const ALLOW_DEV_OTP = E("ALLOW_DEV_OTP", "true") === "true";
const CREDITS = {
  free: parseInt(E("CREDITS_FREE", "500"), 10),
  pro: parseInt(E("CREDITS_PRO", "1120"), 10),
  master: parseInt(E("CREDITS_MASTER", "3000"), 10),
};
const COST = { chat: 1, file: 3, image: 10 };

if (!JWT_SECRET) {
  JWT_SECRET = crypto.randomBytes(32).toString("hex");
  console.warn("⚠ JWT_SECRET غير موجود في .env — تم إنشاء مفتاح مؤقت (الجلسات ستنتهي عند إعادة التشغيل).");
}

/* ---------- قاعدة البيانات (ملف JSON) ---------- */
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_FILE = path.join(DATA_DIR, "db.json");
const EMPTY = { users: {}, otps: {}, offers: [], notifications: [], ratings: [], feedback: [], subscribers: [], activities: [], proCodes: {}, plans: {}, usage: {} };
let db = { ...EMPTY };
try { if (fs.existsSync(DB_FILE)) db = { ...EMPTY, ...JSON.parse(fs.readFileSync(DB_FILE, "utf8")) }; } catch (e) { console.error("db.json تالف:", e.message); }
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tmp = DB_FILE + ".tmp";
    fs.writeFile(tmp, JSON.stringify(db), err => { if (!err) fs.rename(tmp, DB_FILE, () => {}); });
  }, 150);
}
const flushExit = () => { try { fs.writeFileSync(DB_FILE, JSON.stringify(db)); } catch (_) {} process.exit(0); };
process.on("SIGINT", flushExit); process.on("SIGTERM", flushExit); process.on("SIGHUP", flushExit);

/* ---------- أدوات ---------- */
const uid = (p = "") => p + crypto.randomBytes(8).toString("hex");
const now = () => Date.now();
const b64u = b => Buffer.from(b).toString("base64url");
function sign(payload, ttlMs) {
  const body = b64u(JSON.stringify({ ...payload, exp: now() + ttlMs }));
  const sig = crypto.createHmac("sha256", JWT_SECRET).update(body).digest("base64url");
  return body + "." + sig;
}
function verify(token) {
  if (!token || typeof token !== "string" || token.length > 2000) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const good = crypto.createHmac("sha256", JWT_SECRET).update(body).digest("base64url");
  const a = Buffer.from(sig), b = Buffer.from(good);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const p = JSON.parse(Buffer.from(body, "base64url").toString()); return p.exp > now() ? p : null; } catch { return null; }
}
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const clean = (s, n = 500) => String(s == null ? "" : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, n);
const isEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
const normId = s => { s = clean(s, 120).toLowerCase(); if (isEmail(s)) return s; const d = s.replace(/[^\d+]/g, ""); return /^\+?\d{8,15}$/.test(d) ? d : ""; };
const monthKey = () => new Date().toISOString().slice(0, 7);
const ipOf = req => (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").toString().split(",")[0].trim();
const cairoNow = () => new Intl.DateTimeFormat("ar-EG", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Cairo" }).format(new Date());

/* حد الطلبات البسيط ضد الإساءة */
const hits = new Map();
function limited(key, max, winMs) {
  const t = now(), a = (hits.get(key) || []).filter(x => t - x < winMs);
  a.push(t); hits.set(key, a);
  return a.length > max;
}
setInterval(() => { const t = now(); for (const [k, a] of hits) if (!a.some(x => t - x < 3600000)) hits.delete(k); }, 600000).unref();

/* ---------- الهوية والصلاحيات (من جهة السيرفر فقط) ---------- */
function auth(req) {
  const h = req.headers.authorization || "";
  const p = verify(h.startsWith("Bearer ") ? h.slice(7) : "");
  return p || null;
}
const needUser = (req) => { const p = auth(req); if (!p || p.role !== "member" || !db.users[p.sub]) throw httpErr(401, "سجّل دخولك أولاً"); return db.users[p.sub]; };
const needAdmin = (req) => { const p = auth(req); if (!p || p.role !== "admin") throw httpErr(401, "هذه الصفحة للإدارة فقط — سجّل دخول الأدمن"); return p; };
function httpErr(status, message) { const e = new Error(message); e.status = status; return e; }
const issueUser = u => sign({ sub: u.id, role: "member" }, 30 * 864e5);

function upsertUser(id, name, provider) {
  let u = db.users[id];
  if (!u) { u = db.users[id] = { id, name: clean(name || id.split("@")[0], 60), provider, created: now(), lastSeen: now() }; }
  u.lastSeen = now();
  if (name && !u.name) u.name = clean(name, 60);
  save();
  return u;
}
const publicUser = u => ({ id: u.id, name: u.name, exp: now() + 30 * 864e5 });

/* ---------- الاشتراكات والكريديت ---------- */
function planFor(req, body) {
  const a = auth(req);
  if (a && a.role === "admin") return { type: "developer", key: "admin" };
  const key = a && a.sub ? a.sub : "ip:" + ipOf(req);
  if (a && a.sub && DEV_USERS.includes(String(a.sub).toLowerCase())) return { type: "developer", key };
  let type = "free";
  const tk = verify(body && body.pro);
  if (tk && tk.role === "plan" && ["pro", "master"].includes(tk.t)) type = tk.t;
  else if (a && a.sub && db.plans[a.sub] && db.plans[a.sub].until > now()) type = db.plans[a.sub].type;
  return { type, key };
}
function creditsLeft(plan) {
  if (plan.type === "developer") return Infinity;
  const u = db.usage[plan.key];
  const used = u && u.m === monthKey() ? u.n : 0;
  return CREDITS[plan.type] - used;
}
function spend(plan, cost) {
  if (plan.type === "developer") return;
  const u = db.usage[plan.key];
  if (!u || u.m !== monthKey()) db.usage[plan.key] = { m: monthKey(), n: cost }; else u.n += cost;
  save();
}

/* ---------- Gemini ---------- */
const GBASE = "https://generativelanguage.googleapis.com/v1beta";
let textModel = GEMINI_MODEL, imageModel = GEMINI_IMAGE_MODEL;
async function gfetch(url, opts = {}) {
  if (!GEMINI_API_KEY) throw httpErr(503, "مفتاح الذكاء الاصطناعي غير مضبوط في ملف .env (GEMINI_API_KEY).");
  const r = await fetch(url, { ...opts, headers: { "content-type": "application/json", "x-goog-api-key": GEMINI_API_KEY, ...(opts.headers || {}) } });
  const txt = await r.text(); let j = {}; try { j = JSON.parse(txt); } catch (_) {}
  if (!r.ok) { const e = new Error((j.error && j.error.message) || txt.slice(0, 200)); e.status = r.status; e.gem = true; throw e; }
  return j;
}
const verNum = n => { const m = n.match(/gemini-(\d+(?:\.\d+)?)/); return m ? parseFloat(m[1]) : 0; };
async function discover(kind) {
  /* يختار تلقائياً أحدث موديل متاح لمفتاحك — فلا يظهر خطأ "no longer available" */
  const j = await gfetch(GBASE + "/models?pageSize=200");
  const list = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes("generateContent")).map(m => m.name.replace("models/", ""));
  let c;
  if (kind === "image") c = list.filter(n => /image/.test(n) && !/preview-0/.test(n));
  else c = list.filter(n => /flash/.test(n) && !/image|tts|live|audio|thinking|embedding|robotics|computer/.test(n));
  c.sort((a, b) => (verNum(b) - verNum(a)) || (/lite/.test(a) - /lite/.test(b)) || (/preview|exp/.test(a) - /preview|exp/.test(b)));
  if (!c.length) throw httpErr(503, "لا يوجد موديل متاح لمفتاحك. تأكد من صلاحية المفتاح في Google AI Studio.");
  return c[0];
}
async function gcall(kind, body) {
  const get = () => (kind === "image" ? imageModel : textModel);
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!get()) { const m = await discover(kind); if (kind === "image") imageModel = m; else textModel = m; console.log("الموديل المستخدم (" + kind + "):", m); }
    try { return await gfetch(`${GBASE}/models/${get()}:generateContent`, { method: "POST", body: JSON.stringify(body) }); }
    catch (e) {
      const retryable = e.gem && (e.status === 404 || /no longer available|not found|not supported|deprecated/i.test(e.message));
      if (retryable && attempt === 0) { if (kind === "image") imageModel = ""; else textModel = ""; continue; }
      throw e;
    }
  }
}
function friendlyGemini(e) {
  console.error("Gemini:", e.status || "", String(e.message).slice(0, 300));
  if (e.status === 400 && /API key/i.test(e.message)) return "مفتاح Gemini غير صحيح — راجع GEMINI_API_KEY في .env.";
  if (e.status === 401 || e.status === 403) return "مفتاح Gemini غير مسموح له — تأكد أنه مفعّل في Google AI Studio.";
  if (e.status === 429) return "الذكاء الاصطناعي مشغول الآن، جرّب بعد دقيقة.";
  if (e.status === 503 && e.gem === undefined) return e.message;
  return "تعذر الرد الآن، حاول مرة أخرى بعد قليل.";
}
const LANGS = { ar: "العربية", en: "English", fr: "Français", es: "Español" };
function systemPrompt(b, plan) {
  const lang = LANGS[b.lang] || "العربية";
  const prods = Array.isArray(b.products) ? b.products.slice(0, 80).map(p => `${clean(p.n, 60)}${p.b ? " (" + clean(p.b, 30) + ")" : ""}${p.p ? " — " + clean(p.p, 20) : ""}`).join("\n") : "";
  return [
    "أنت «الطيب»: مساعد ذكاء اصطناعي مستقل داخل موقع مؤسسة الطيب للأجهزة الكهربائية والتكييفات (أسوان – كوم أمبو، شارع بورسعيد أمام شركة الكهرباء، واتساب 01012000889). مواعيد العمل من 9 صباحاً حتى 12 منتصف الليل. التوصيل لكل محافظة أسوان.",
    "ساعد المستخدمين في الموقع: المنتجات، العروض، الطلبات، التسجيل الآمن، والمعلومات العامة. كن محترماً وأخلاقياً ودقيقاً، ولا تخترع أسعاراً أو ضمانات غير مذكورة؛ إن لم تعرف فاطلب منه التواصل واتساب.",
    "التاريخ والوقت الآن في مصر: " + cairoNow() + ". استخدمه إن سُئلت عن الوقت أو اليوم.",
    "رد بلغة: " + lang + " (إلا إذا كتب المستخدم بلغة أخرى فاتبع لغته). اجعل الرد مختصراً ومنظماً.",
    plan.type === "master" || plan.type === "developer" ? "المستخدم على خطة MASTER HAIKU: قدّم تحليلاً أعمق وخطوات عملية." : "",
    b.system ? "تعليمات إضافية من الموقع: " + clean(b.system, 1500) : "",
    prods ? "منتجات الموقع الحالية:\n" + prods : "",
  ].filter(Boolean).join("\n");
}
function parts(text, atts) {
  const out = [];
  let hasFile = false;
  for (const a of (Array.isArray(atts) ? atts.slice(0, 6) : [])) {
    const d = String(a && a.data || "");
    const m = d.match(/^data:([^;,]+)[^,]*;base64,(.+)$/s);
    if (m && /^(image|audio|video)\/|application\/pdf/.test(m[1])) { out.push({ inlineData: { mimeType: m[1], data: m[2] } }); hasFile = true; }
    else if (d) { out.push({ text: `[ملف: ${clean(a.name, 80)}]\n${d.slice(0, 60000)}` }); hasFile = true; }
  }
  out.push({ text: text || "حلّل المرفقات." });
  return { parts: out, hasFile };
}
async function handleChat(req, body) {
  if (db.cfg && db.cfg.aiOff) throw httpErr(503, "المساعد متوقف مؤقتاً من الإدارة.");
  const plan = planFor(req, body);
  const message = clean(body.message, 8000);
  const hasAtt = Array.isArray(body.attachments) && body.attachments.length > 0;
  if (!message && !hasAtt) throw httpErr(400, "اكتب رسالتك أولاً.");
  const cost = hasAtt ? COST.file : COST.chat;
  if (creditsLeft(plan) < cost) throw httpErr(402, "انتهى رصيدك الشهري من الكريديت. رقّي خطتك إلى PRO أو MASTER HAIKU.");
  const hist = (Array.isArray(body.messages) ? body.messages : []).slice(-14, -1)
    .map(m => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: clean(m.content, 3000) }] }))
    .filter(m => m.parts[0].text);
  const cur = parts(message, body.attachments);
  while (hist.length && hist[0].role !== "user") hist.shift();
  const j = await gcall("text", {
    systemInstruction: { parts: [{ text: systemPrompt(body, plan) + (db.cfg && db.cfg.aiNote ? "\n\nتعليمات الإدارة:\n" + db.cfg.aiNote : "") }] },
    contents: [...hist, { role: "user", parts: cur.parts }],
    generationConfig: { temperature: 0.7, maxOutputTokens: plan.type === "master" || plan.type === "developer" ? 4096 : 2048 },
  });
  const reply = ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || []).map(p => p.text || "").join("").trim();
  if (!reply) throw httpErr(502, "لم يصل رد من الذكاء الاصطناعي، أعد المحاولة.");
  spend(plan, cost);
  return { reply, left: creditsLeft(plan) === Infinity ? null : creditsLeft(plan), plan: plan.type };
}
async function handleImage(req, body) {
  const plan = planFor(req, body);
  const prompt = clean(body.prompt, 1500);
  if (!prompt) throw httpErr(400, "اكتب وصف الصورة.");
  if (creditsLeft(plan) < COST.image) throw httpErr(402, "رصيد الكريديت لا يكفي لإنشاء صورة.");
  const j = await gcall("image", { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { responseModalities: ["TEXT", "IMAGE"] } });
  const ps = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
  const img = ps.find(p => p.inlineData || p.inline_data);
  if (!img) throw httpErr(502, "لم يتم إنشاء صورة لهذا الوصف، جرّب وصفاً آخر.");
  const d = img.inlineData || img.inline_data;
  spend(plan, COST.image);
  return { text: ps.map(p => p.text || "").join("").trim() || "تم إنشاء الصورة.", image: `data:${d.mimeType || d.mime_type || "image/png"};base64,${d.data}` };
}

/* ---------- تسجيل الدخول: رمز تحقق ---------- */
async function sendOtp(id, code) {
  const text = `رمز دخولك إلى موقع الطيب: ${code} (صالح 10 دقائق)`;
  if (isEmail(id) && E("RESEND_API_KEY")) {
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + E("RESEND_API_KEY") },
      body: JSON.stringify({ from: E("MAIL_FROM", "AL TAYEB <onboarding@resend.dev>"), to: [id], subject: "رمز التحقق — الطيب", text }) });
    return r.ok;
  }
  return false; // الهاتف/بدون مزود: وضع التجربة فقط
}
async function authRequest(req, body) {
  const id = normId(body.id);
  if (!id) throw httpErr(400, "اكتب بريداً إلكترونياً أو رقم هاتف صحيح.");
  if (limited("otp:" + ipOf(req), 8, 3600000) || limited("otp:" + id, 4, 600000)) throw httpErr(429, "محاولات كثيرة، انتظر قليلاً.");
  const code = String(crypto.randomInt(100000, 999999));
  db.otps[id] = { h: crypto.createHash("sha256").update(code + JWT_SECRET).digest("hex"), exp: now() + 600000, tries: 0 };
  save();
  const sent = await sendOtp(id, code).catch(() => false);
  if (!sent && !ALLOW_DEV_OTP) throw httpErr(503, "خدمة إرسال الرمز غير مضبوطة (RESEND_API_KEY).");
  return sent ? { ok: true } : { ok: true, dev: code };
}
function authVerify(body) {
  const id = normId(body.id), code = clean(body.code, 10);
  const o = db.otps[id];
  if (!o || o.exp < now()) throw httpErr(400, "انتهت صلاحية الرمز، اطلب رمزاً جديداً.");
  if (++o.tries > 5) { delete db.otps[id]; save(); throw httpErr(429, "محاولات خاطئة كثيرة، اطلب رمزاً جديداً."); }
  const h = crypto.createHash("sha256").update(code + JWT_SECRET).digest("hex");
  if (!safeEq(h, o.h)) { save(); throw httpErr(400, "الرمز غير صحيح."); }
  delete db.otps[id];
  const u = upsertUser(id, "", "otp");
  return { token: issueUser(u), user: publicUser(u) };
}

/* ---------- تسجيل الدخول بجوجل / فيسبوك ---------- */
const states = new Map();
function oauthStart(provider, res) {
  const cfg = provider === "google" ? { id: E("GOOGLE_CLIENT_ID"), url: "https://accounts.google.com/o/oauth2/v2/auth", scope: "openid email profile" }
                                    : { id: E("FACEBOOK_APP_ID"), url: "https://www.facebook.com/v19.0/dialog/oauth", scope: "email,public_profile" };
  if (!cfg.id) return redirect(res, "/#login-error=" + encodeURIComponent("تسجيل الدخول بـ" + (provider === "google" ? "جوجل" : "فيسبوك") + " غير مفعّل بعد في .env"));
  const state = uid(); states.set(state, now() + 600000);
  const q = new URLSearchParams({ client_id: cfg.id, redirect_uri: `${BASE_URL}/api/auth/${provider}/callback`, response_type: "code", scope: cfg.scope, state });
  redirect(res, cfg.url + "?" + q);
}
async function oauthCallback(provider, u, res) {
  try {
    const st = u.searchParams.get("state"), code = u.searchParams.get("code");
    if (!st || !states.has(st) || states.get(st) < now() || !code) throw new Error("طلب غير صالح");
    states.delete(st);
    const redirectUri = `${BASE_URL}/api/auth/${provider}/callback`;
    let email = "", name = "", pid = "";
    if (provider === "google") {
      const t = await (await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ code, client_id: E("GOOGLE_CLIENT_ID"), client_secret: E("GOOGLE_CLIENT_SECRET"), redirect_uri: redirectUri, grant_type: "authorization_code" }) })).json();
      if (!t.access_token) throw new Error("رفض جوجل الطلب");
      const p = await (await fetch("https://www.googleapis.com/oauth2/v3/userinfo", { headers: { authorization: "Bearer " + t.access_token } })).json();
      if (!p.email || p.email_verified === false) throw new Error("بريد جوجل غير مؤكد");
      email = p.email.toLowerCase(); name = p.name; pid = email;
    } else {
      const t = await (await fetch("https://graph.facebook.com/v19.0/oauth/access_token?" + new URLSearchParams({ client_id: E("FACEBOOK_APP_ID"), client_secret: E("FACEBOOK_APP_SECRET"), redirect_uri: redirectUri, code }))).json();
      if (!t.access_token) throw new Error("رفض فيسبوك الطلب");
      const p = await (await fetch("https://graph.facebook.com/me?" + new URLSearchParams({ fields: "id,name,email", access_token: t.access_token }))).json();
      if (!p.id) throw new Error("تعذر قراءة حساب فيسبوك");
      name = p.name; pid = p.email ? p.email.toLowerCase() : "fb:" + p.id;
    }
    const user = upsertUser(pid, name, provider);
    redirect(res, "/#login-token=" + issueUser(user));
  } catch (e) { console.error("OAuth:", e.message); redirect(res, "/#login-error=" + encodeURIComponent("فشل تسجيل الدخول: " + e.message)); }
}
function redirect(res, to) { res.writeHead(302, { location: to }); res.end(); }

/* ---------- العروض والإشعارات ---------- */
const offerActive = o => o.active && (!o.endAt || new Date(o.endAt + "T23:59:59").getTime() >= now());
function offerVisibleTo(o, userId) { return o.audience !== "user" || o.targetUserId === userId; }
function notify(userId, offer, title, message) {
  if (offer && db.notifications.some(n => n.userId === userId && n.offerId === offer.id)) return 0; // لا تكرار لنفس العرض
  db.notifications.push({ id: uid("n_"), userId, offerId: offer ? offer.id : "", title, message, createdAt: now(), read: false });
  return 1;
}
function ratingOf(userId) {
  const r = db.ratings.filter(x => x.userId === userId);
  return { average: r.length ? r.reduce((s, x) => s + x.score, 0) / r.length : 0, count: r.length };
}
function bootstrap(user) {
  const offers = db.offers.filter(o => offerActive(o) && offerVisibleTo(o, user.id)).sort((a, b) => b.createdAt - a.createdAt);
  const notifications = db.notifications.filter(n => n.userId === user.id).sort((a, b) => b.createdAt - a.createdAt).slice(0, 50);
  return { profile: { id: user.id, name: user.name }, offers, notifications, unreadCount: notifications.filter(n => !n.read).length, rating: ratingOf(user.id) };
}
function saveOffer(b) {
  if (b.action === "delete") {
    db.offers = db.offers.filter(o => o.id !== b.id);
    db.notifications = db.notifications.filter(n => n.offerId !== b.id);
    save(); return { ok: true };
  }
  const title = clean(b.title, 120), description = clean(b.description, 3000);
  if (!title || !description) throw httpErr(400, "اكتب عنوان العرض وتفاصيله.");
  const audience = b.audience === "user" ? "user" : "members";
  const targetUserId = audience === "user" ? clean(b.targetUserId, 120) : "";
  if (audience === "user" && !db.users[targetUserId]) throw httpErr(400, "العضو المستهدف غير موجود.");
  const image = typeof b.image === "string" && /^data:image\/(png|jpe?g|webp);base64,/.test(b.image) && b.image.length < 3_500_000 ? b.image : "";
  const endAt = /^\d{4}-\d{2}-\d{2}$/.test(b.endAt || "") ? b.endAt : "";
  let o = b.id && db.offers.find(x => x.id === b.id), isNew = !o;
  if (!o) { o = { id: uid("o_"), createdAt: now(), views: 0 }; db.offers.push(o); }
  Object.assign(o, { title, description, price: clean(b.price, 80), endAt, audience, targetUserId, active: b.active !== false, image: image || (isNew ? "" : o.image || ""), updatedAt: now() });
  if (o.active) {
    const targets = audience === "user" ? [targetUserId] : Object.keys(db.users);
    const label = audience === "user" ? "عرض خاص لك" : "عرض جديد";
    for (const id of targets) notify(id, o, label + ": " + title, description.slice(0, 140));
  }
  save();
  return { ok: true, offer: o };
}

/* ---------- المسارات ---------- */
const routes = {
  "GET /api/health": async () => ({ ok: true, ai: !!GEMINI_API_KEY, model: textModel || "auto", time: new Date().toISOString() }),
  "POST /api/chat": (req, b) => handleChat(req, b),
  "POST /api/image/generate": (req, b) => handleImage(req, b),
  "POST /api/auth/request": (req, b) => authRequest(req, b),
  "POST /api/auth/verify": async (req, b) => authVerify(b),
  "GET /api/auth/me": async req => { const u = needUser(req); return { user: publicUser(u), token: issueUser(u) }; },
  "GET /api/members/bootstrap": async req => { const u = needUser(req); u.lastSeen = now(); return bootstrap(u); },
  "POST /api/members/notifications/read": async (req, b) => {
    const u = needUser(req);
    for (const n of db.notifications) if (n.userId === u.id && (b.id === "all" || n.id === b.id)) n.read = true;
    save(); return { ok: true };
  },
  "POST /api/members/offers/view": async (req, b) => { needUser(req); const o = db.offers.find(x => x.id === b.id); if (o) { o.views = (o.views || 0) + 1; save(); } return { ok: true }; },
  "POST /api/members/ratings": async (req, b) => {
    const u = needUser(req), score = Math.round(Number(b.score));
    if (!(score >= 1 && score <= 5)) throw httpErr(400, "التقييم من 1 إلى 5.");
    const orderId = clean(b.orderId, 60);
    db.ratings = db.ratings.filter(x => !(x.userId === u.id && x.orderId === orderId));
    db.ratings.push({ id: uid("r_"), userId: u.id, orderId, score, item: clean(b.item, 80), text: clean(b.text, 500), createdAt: now() });
    save(); return { ok: true, rating: ratingOf(u.id) };
  },
  "POST /api/feedback": async (req, b) => {
    if (limited("fb:" + ipOf(req), 10, 3600000)) throw httpErr(429, "محاولات كثيرة.");
    db.feedback.push({ id: uid("f_"), type: clean(b.type, 20), score: Math.max(0, Math.min(10, Number(b.score) || 0)), text: clean(b.text, 1000), name: clean(b.name, 60), createdAt: now() });
    save(); return { ok: true };
  },
  "POST /api/subscribe": async (req, b) => {
    const e = clean(b.email, 120).toLowerCase();
    if (!isEmail(e)) throw httpErr(400, "بريد غير صحيح.");
    if (!db.subscribers.includes(e)) { db.subscribers.push(e); save(); }
    return { ok: true };
  },
  "POST /api/pro/activate": async (req, b) => {
    if (limited("act:" + ipOf(req), 10, 3600000)) throw httpErr(429, "محاولات كثيرة، انتظر قليلاً.");
    const code = clean(b.code, 40).toUpperCase(), c = db.proCodes[code];
    if (!c || c.usedBy) throw httpErr(400, "كود غير صحيح أو مستخدم من قبل.");
    const days = c.type === "yearly" ? 365 : 30, until = now() + days * 864e5;
    const a = auth(req);
    c.usedBy = a && a.sub ? a.sub : "ip:" + ipOf(req); c.usedAt = now();
    const type = c.type === "master" ? "master" : "pro";
    if (a && a.sub) db.plans[a.sub] = { type, until };
    save();
    return { type, until, token: sign({ role: "plan", t: type }, days * 864e5) };
  },
  "POST /api/pro/gen": async (req, b) => {
    needAdmin(req);
    const type = ["monthly", "yearly", "master"].includes(b.type) ? b.type : "monthly";
    const code = "TY-" + crypto.randomBytes(4).toString("hex").toUpperCase() + "-" + crypto.randomBytes(2).toString("hex").toUpperCase();
    db.proCodes[code] = { type, created: now(), usedBy: "" }; save();
    return { code, type };
  },
  "POST /api/admin/login": async (req, b) => {
    if (limited("adm:" + ipOf(req), 6, 600000)) throw httpErr(429, "محاولات كثيرة، انتظر 10 دقائق.");
    if (!ADMIN_PASSWORD) throw httpErr(503, "لم يتم ضبط ADMIN_PASSWORD في .env");
    if (!safeEq(clean(b.username, 60), ADMIN_USER) || !safeEq(String(b.password || ""), ADMIN_PASSWORD)) throw httpErr(401, "بيانات الدخول غير صحيحة.");
    return { token: sign({ role: "admin", sub: "admin" }, 12 * 3600000) };
  },
  "GET /api/admin/dashboard": async req => {
    needAdmin(req);
    return {
      stats: { members: Object.keys(db.users).length, offers: db.offers.length, notifications: db.notifications.length, views: db.offers.reduce((s, o) => s + (o.views || 0), 0), ratings: db.ratings.length, subscribers: db.subscribers.length },
      members: Object.values(db.users).sort((a, b) => b.lastSeen - a.lastSeen).slice(0, 500).map(u => ({ id: u.id, name: u.name, lastSeen: u.lastSeen, created: u.created })),
      offers: [...db.offers].sort((a, b) => b.createdAt - a.createdAt),
      activities: db.activities.slice(-100).reverse(),
      feedback: db.feedback.slice(-50).reverse(),
    };
  },
  "POST /api/admin/offers": async (req, b) => { needAdmin(req); return saveOffer(b); },
  "POST /api/admin/announcement": async (req, b) => {
    needAdmin(req);
    const title = clean(b.title, 120), message = clean(b.message, 1000);
    if (!title || !message) throw httpErr(400, "اكتب العنوان والمحتوى.");
    const targets = b.audience === "user" ? [clean(b.targetUserId, 120)].filter(id => db.users[id]) : Object.keys(db.users);
    let sent = 0; for (const id of targets) sent += notify(id, null, title, message);
    save(); return { sent };
  },
  "POST /api/admin/activity": async (req, b) => {
    needAdmin(req);
    db.activities.push({ id: uid("a_"), title: clean(b.title, 120), message: clean(b.message, 400), at: now() });
    if (db.activities.length > 1000) db.activities = db.activities.slice(-1000);
    save(); return { ok: true };
  },
};

/* ---------- Elteab Media: شبكة المنشورات (حسابات، منشورات، صور وفيديو، إعجاب وتعليق، إشراف بالذكاء الاصطناعي) ---------- */
const UP_DIR = path.join(DATA_DIR, "uploads");
fs.mkdirSync(UP_DIR, { recursive: true });
if (!db.media) db.media = { accounts: {}, posts: [] };
const MA = db.media.accounts;
if (!MA.eltaeb) MA.eltaeb = { id: "eltaeb", uid: "", handle: "eltaeb", name: "الطيب | ELTAEB", bio: "الحساب الرسمي لمؤسسة الطيب للأجهزة الكهربائية والتكييفات — أسوان، كوم أمبو.", avatar: "/favicon.png", created: now(), strikes: 0, system: true };
if (!MA.robot) MA.robot = { id: "robot", uid: "", handle: "robot", name: "روبوت الطيب", bio: "مشرف الذكاء الاصطناعي على Elteab Media. أراجع المنشورات وأحمي المجتمع.", avatar: "/robot-avatar.png", created: now(), strikes: 0, system: true };
if (!db.media.posts.length) {
  db.media.posts.push(
    { id: uid("p_"), aid: "eltaeb", text: "أهلاً بكم في Elteab Media! هنا تنشروا صور وفيديوهات ومنشورات، وتتابعوا جديد الطيب وعروضه أول بأول.", img: "", vid: "", link: "", created: now() - 2000, likes: [], comments: [], reports: [], hidden: false },
    { id: uid("p_"), aid: "robot", text: "أنا روبوت الطيب، مشرف المجتمع. أراجع كل منشور بالذكاء الاصطناعي. لا للسب ولا للإساءة ولا للنصب. المخالفة تجيبني لحد عندك بالدرع والإشارة الصفراء.", img: "", vid: "", link: "", created: now() - 1000, likes: [], comments: [], reports: [], hidden: false }
  );
  save();
}
const RESERVED = ["eltaeb", "robot", "admin", "support", "elteab", "altayeb", "moderator", "official", "root", "system"];
const isOwner = u => !!u && DEV_USERS.includes(String(u.id).toLowerCase());
const maOf = userId => Object.values(MA).find(a => !a.system && a.uid === userId) || null;
function badgeOf(a) {
  if (a.id === "eltaeb") return "owner";                       // أخضر: المالك
  if (a.id === "robot" || a.official) return "official";       // أصفر: حساب رسمي
  const p = db.plans[a.uid];
  if ((p && p.until > now() && ["pro", "master"].includes(p.type)) || DEV_USERS.includes(String(a.uid).toLowerCase())) return "pro"; // أزرق: PRO / MASTER
  return "";
}
const pubAcc = a => ({ handle: a.handle, name: a.name, bio: a.bio || "", avatar: a.avatar || "", badge: badgeOf(a), created: a.created });
function viol(status, message, payload) { const e = httpErr(status, message); e.payload = payload; return e; }

/* --- ملفات --- */
function sniff(b) {
  if (b[0] === 0xFF && b[1] === 0xD8) return { ext: "jpg", kind: "image", mime: "image/jpeg" };
  if (b.slice(0, 4).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47]))) return { ext: "png", kind: "image", mime: "image/png" };
  if (b.slice(0, 4).toString() === "RIFF" && b.slice(8, 12).toString() === "WEBP") return { ext: "webp", kind: "image", mime: "image/webp" };
  if (b.slice(0, 3).toString() === "GIF") return { ext: "gif", kind: "image", mime: "image/gif" };
  if (b.slice(4, 8).toString() === "ftyp") return { ext: "mp4", kind: "video", mime: "video/mp4" };
  if (b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3) return { ext: "webm", kind: "video", mime: "video/webm" };
  return null;
}
function parseFile(d, kinds, maxBytes) {
  const m = /^data:[a-z0-9\/+.-]+;base64,([A-Za-z0-9+\/=\s]+)$/i.exec(String(d || ""));
  if (!m) throw httpErr(400, "الملف غير صالح.");
  const buf = Buffer.from(m[1].replace(/\s/g, ""), "base64"), t = sniff(buf);
  if (!t || !kinds.includes(t.kind)) throw httpErr(400, "نوع الملف غير مسموح (صور JPG/PNG/WEBP/GIF أو فيديو MP4/WEBM فقط).");
  if (buf.length > maxBytes) throw httpErr(413, "حجم الملف كبير (الحد " + Math.round(maxBytes / 1048576) + " ميجا).");
  return { buf, ...t };
}
function storeFile(f) { const name = crypto.randomBytes(12).toString("hex") + "." + f.ext; fs.writeFileSync(path.join(UP_DIR, name), f.buf); return "/uploads/" + name; }
function dropFile(url) { if (url && url.startsWith("/uploads/")) fs.unlink(path.join(UP_DIR, path.basename(url)), () => {}); }
function safeLink(l) { l = clean(l, 300); if (!l) return ""; try { const x = new URL(l); return /^https?:$/.test(x.protocol) ? x.href : ""; } catch { return ""; } }

/* --- الإشراف: فلتر محلي سريع + مراجعة الذكاء الاصطناعي --- */
const nrm = s => String(s).toLowerCase().replace(/[\u064B-\u065F\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/(.)\1{2,}/g, "$1$1");
const BAD_TOK = new Set(["fuck", "fucking", "shit", "bitch", "cunt", "nigger", "faggot", "whore", "slut", "porn", "porno", "xxx", "سكس", "شرموط", "شرموطه", "متناك", "منيوك", "عرص", "معرص", "خول", "كسمك", "كسمه", "قحبه", "ديوث", "ابن_الكلب"]);
const BAD_PHRASE = /(كس ام|ابن ال?كلب|ابن ال?شرموط|يلعن (ابو|دين|ام)|ولاد ال?كلب|نيك ام)/;
function localMod(text, acc) {
  const n = nrm(text), toks = n.split(/[^a-z0-9\u0600-\u06FF_]+/).filter(Boolean);
  if (toks.some(t => BAD_TOK.has(t)) || BAD_PHRASE.test(n)) return { ok: false, category: "insult", reason: "ألفاظ مسيئة أو خادشة" };
  if ((text.match(/https?:\/\//gi) || []).length > 2) return { ok: false, category: "spam", reason: "روابط كثيرة (سبام)" };
  if (acc && text.length > 15) { const recent = db.media.posts.filter(p => p.aid === acc.id).slice(-5); if (recent.some(p => p.text === text)) return { ok: false, category: "spam", reason: "منشور مكرر" }; }
  return { ok: true };
}
async function aiModerate(text, fileBuf, mime) {
  if (!GEMINI_API_KEY || (!text && !fileBuf)) return { ok: true };
  const parts = [];
  if (fileBuf && fileBuf.length < 3000000) parts.push({ inlineData: { mimeType: mime, data: fileBuf.toString("base64") } });
  parts.push({ text: 'أنت مشرف مجتمع تسوق أجهزة كهربائية في مصر. راجع المنشور (النص وأي صورة). ارفض فقط: السب والشتائم، الإباحية والتحرش، الكراهية والعنصرية، العنف والتهديد، الاحتيال والنصب، المواد الممنوعة، كشف بيانات شخصية، السبام الإعلاني الفج. اسمح بالنقد المحترم والشكاوى من المنتجات والمزاح البريء. أعد JSON فقط بلا أي نص آخر: {"ok":true,"category":"","reason":""} أو {"ok":false,"category":"insult|sexual|hate|violence|scam|illegal|privacy|spam|other","reason":"سبب قصير بالعربية"}.\nالنص:\n"""' + text.slice(0, 2000) + '"""' });
  try {
    const j = await gcall("text", { contents: [{ role: "user", parts }], generationConfig: { temperature: 0, maxOutputTokens: 220 } });
    const t = ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || []).map(p => p.text || "").join("");
    const o = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
    return o && o.ok === false ? { ok: false, category: clean(o.category, 20) || "other", reason: clean(o.reason, 120) || "مخالف لقواعد المجتمع" } : { ok: true };
  } catch (e) { console.error("إشراف AI تعذر:", String(e.message).slice(0, 120)); return { ok: true, skipped: true }; }
}
function strike(acc, m) {
  const t = now(); acc.vt = (acc.vt || []).filter(x => t - x < 864e5); acc.vt.push(t);
  let level = acc.vt.length, until = 0, resetAt = acc.vt[0] + 864e5;
  if (level >= 3) { until = acc.suspendedUntil = t + 864e5; level = 3; acc.vt = []; resetAt = until; }
  acc.strikes = level; save();
  return viol(422, m.reason, { violation: true, category: m.category, reason: m.reason, strikes: level, suspendedUntil: until, resetAt });
}
function notSuspended(acc) { if (acc.suspendedUntil && acc.suspendedUntil > now()) throw viol(403, "تم إيقاف النشر مؤقتاً بسبب مخالفات متكررة.", { suspended: true, suspendedUntil: acc.suspendedUntil }); }
async function checkContent(acc, text, fileBuf, mime) {
  notSuspended(acc);
  let m = localMod(text, acc); if (!m.ok) throw strike(acc, m);
  m = await aiModerate(text, fileBuf, mime); if (!m.ok) throw strike(acc, m);
}

/* --- عرض البيانات --- */
const meAcc = req => { const a = auth(req); return a && a.role === "member" ? maOf(a.sub) : null; };
function postView(p, me) {
  const a = MA[p.aid] || MA.eltaeb;
  return { id: p.id, author: pubAcc(a), text: p.text, img: p.img, vid: p.vid, link: p.link, created: p.created,
    likes: p.likes.length, liked: !!(me && p.likes.includes(me.id)), commentsCount: p.comments.length,
    comments: p.comments.slice(-20).map(c => ({ id: c.id, author: pubAcc(MA[c.aid] || MA.eltaeb), text: c.text, created: c.created })) };
}
const needMA = req => { const u = needUser(req), a = maOf(u.id); if (!a) throw httpErr(400, "أنشئ حساب Elteab Media أولاً."); return { u, a }; };
const findPost = id => db.media.posts.find(p => p.id === id);

const mediaRoutes = {
  "GET /api/media/me": async req => {
    const a = auth(req); if (!a || a.role !== "member" || !db.users[a.sub]) return { loggedIn: false, account: null, owner: false };
    const u = db.users[a.sub], acc = maOf(u.id);
    return { loggedIn: true, name: u.name, owner: isOwner(u), onboarded: !!(acc || u.onb), unread: unreadOf(acc), account: acc ? { ...pubAcc(acc), strikes: acc.strikes || 0, suspendedUntil: acc.suspendedUntil || 0 } : null };
  },
  "POST /api/media/account": async (req, b) => {
    const u = needUser(req); let acc = maOf(u.id);
    const name = clean(b.name, 40), bio = clean(b.bio, 200);
    if (name.length < 2) throw httpErr(400, "اكتب اسماً من حرفين على الأقل.");
    const m = localMod(name + " " + bio, null); if (!m.ok) throw httpErr(400, "الاسم أو النبذة تحتوي على ألفاظ غير مقبولة.");
    let avatar = acc ? acc.avatar : "";
    if (b.avatar) { const f = parseFile(b.avatar, ["image"], 800000); dropFile(avatar); avatar = storeFile(f); }
    if (!acc) {
      const handle = clean(b.handle, 20).toLowerCase();
      if (!/^[a-z0-9_]{3,20}$/.test(handle)) throw httpErr(400, "اسم المستخدم 3–20 حرفاً: إنجليزي وأرقام و _ فقط.");
      if (RESERVED.includes(handle) || Object.values(MA).some(x => x.handle === handle)) throw httpErr(400, "اسم المستخدم محجوز، اختر غيره.");
      acc = MA[uid("m_")] = { id: "", uid: u.id, handle, name, bio, avatar, created: now(), strikes: 0 };
      acc.id = Object.keys(MA).find(k => MA[k] === acc); u.onb = "done";
    } else { acc.name = name; acc.bio = bio; acc.avatar = avatar; }
    save(); return { ok: true, account: pubAcc(acc) };
  },
  "GET /api/media/feed": async (req, b, u) => {
    const me = meAcc(req), handle = clean(u.searchParams.get("handle"), 20).toLowerCase(), before = Number(u.searchParams.get("before")) || Infinity;
    const list = db.media.posts.filter(p => !p.hidden && p.created < before && (!handle || (MA[p.aid] && MA[p.aid].handle === handle))).sort((x, y) => y.created - x.created).slice(0, 15);
    return { posts: list.map(p => postView(p, me)), more: list.length === 15 };
  },
  "GET /api/media/profile": async (req, b, u) => {
    const a = Object.values(MA).find(x => x.handle === clean(u.searchParams.get("handle"), 20).toLowerCase());
    if (!a) throw httpErr(404, "الحساب غير موجود.");
    return { account: pubAcc(a), posts: db.media.posts.filter(p => p.aid === a.id && !p.hidden).length };
  },
  "POST /api/media/posts": async (req, b) => {
    const { u, a } = needMA(req); notSuspended(a);
    if (limited("mp:" + a.id, 10, 3600000)) throw httpErr(429, "نشرت كثيراً، انتظر قليلاً.");
    let author = a; if (b.as === "eltaeb" || b.as === "robot") { if (!isOwner(u)) throw httpErr(403, "النشر بحساب الطيب للمالك فقط."); author = MA[b.as]; }
    const text = clean(b.text, 2000), link = safeLink(b.link);
    const img = b.image ? parseFile(b.image, ["image"], 4 * 1048576) : null, vid = b.video ? parseFile(b.video, ["video"], 10 * 1048576) : null;
    if (img && vid) throw httpErr(400, "اختر صورة أو فيديو، مش الاتنين.");
    if (!text && !img && !vid && !link) throw httpErr(400, "اكتب شيئاً أو أضف صورة أو فيديو.");
    if (!isOwner(u)) await checkContent(a, text, img && img.buf, img && img.mime);
    const p = { id: uid("p_"), aid: author.id, text, img: img ? storeFile(img) : "", vid: vid ? storeFile(vid) : "", link, created: now(), likes: [], comments: [], reports: [], hidden: false };
    db.media.posts.push(p); save(); return { ok: true, post: postView(p, a) };
  },
  "POST /api/media/like": async (req, b) => {
    const { a } = needMA(req), p = findPost(clean(b.id, 40)); if (!p || p.hidden) throw httpErr(404, "المنشور غير موجود.");
    const i = p.likes.indexOf(a.id); if (i > -1) p.likes.splice(i, 1); else p.likes.push(a.id);
    save(); return { liked: i === -1, likes: p.likes.length };
  },
  "POST /api/media/comment": async (req, b) => {
    const { u, a } = needMA(req), p = findPost(clean(b.id, 40)); if (!p || p.hidden) throw httpErr(404, "المنشور غير موجود.");
    if (limited("mc:" + a.id, 30, 3600000)) throw httpErr(429, "تعليقات كثيرة، انتظر قليلاً.");
    const text = clean(b.text, 500); if (!text) throw httpErr(400, "اكتب تعليقاً.");
    if (!isOwner(u)) await checkContent(a, text);
    if (p.comments.length >= 300) throw httpErr(400, "التعليقات مغلقة على هذا المنشور.");
    const c = { id: uid("c_"), aid: a.id, text, created: now() }; p.comments.push(c); save();
    return { ok: true, comment: { id: c.id, author: pubAcc(a), text, created: c.created } };
  },
  "POST /api/media/report": async (req, b) => {
    const u = needUser(req), p = findPost(clean(b.id, 40)); if (!p) throw httpErr(404, "المنشور غير موجود.");
    if (p.aid === "eltaeb" || p.aid === "robot") throw httpErr(400, "لا يمكن الإبلاغ عن حساب رسمي.");
    if (!p.reports.includes(u.id)) p.reports.push(u.id);
    if (p.reports.length >= 3 || isOwner(u)) {
      p.hidden = true; p.hiddenReason = "reports";
      const au = MA[p.aid], bad = db.media.posts.filter(x => x.aid === p.aid && x.hidden && x.hiddenReason === "reports").length;
      if (au && bad >= 2 && !(au.suspendedUntil > now())) { au.suspendedUntil = now() + 3 * 864e5; au.vt = []; }
    }
    save(); return { ok: true, hidden: p.hidden };
  },
  "POST /api/media/delete": async (req, b) => {
    const u = needUser(req), a = maOf(u.id), p = findPost(clean(b.id, 40)); if (!p) throw httpErr(404, "المنشور غير موجود.");
    if (!(isOwner(u) || (a && p.aid === a.id))) throw httpErr(403, "لا تملك صلاحية الحذف.");
    dropFile(p.img); dropFile(p.vid); db.media.posts = db.media.posts.filter(x => x !== p); save(); return { ok: true };
  },
  "POST /api/media/ai/write": async (req, b) => {
    const { a } = needMA(req); notSuspended(a);
    const topic = clean(b.topic, 300); if (!topic) throw httpErr(400, "اكتب فكرة المنشور.");
    const plan = planFor(req, b); if (creditsLeft(plan) < COST.chat) throw httpErr(402, "انتهى رصيد الكريديت.");
    const j = await gcall("text", { contents: [{ role: "user", parts: [{ text: "اكتب منشوراً قصيراً (3 جمل على الأكثر) بأسلوب فيسبوك ودود وبلهجة مصرية بسيطة عن: " + topic + ". بدون إيموجي وبدون هاشتاجات كثيرة (3 كحد أقصى). أعد نص المنشور فقط." }] }], generationConfig: { temperature: 0.9, maxOutputTokens: 400 } });
    const text = ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || []).map(p => p.text || "").join("").trim();
    if (!text) throw httpErr(502, "لم يصل نص، حاول مرة أخرى.");
    spend(plan, COST.chat); return { text };
  },
  "GET /api/media/review": async req => {
    const u = needUser(req); if (!isOwner(u)) throw httpErr(403, "للمالك فقط.");
    return { posts: db.media.posts.filter(p => p.hidden).map(p => ({ ...postView(p, null), reports: p.reports.length, reason: p.hiddenReason || "" })) };
  },
  "POST /api/media/review": async (req, b) => {
    const u = needUser(req); if (!isOwner(u)) throw httpErr(403, "للمالك فقط.");
    const p = findPost(clean(b.id, 40)); if (!p) throw httpErr(404, "المنشور غير موجود.");
    if (b.action === "delete") { dropFile(p.img); dropFile(p.vid); db.media.posts = db.media.posts.filter(x => x !== p); }
    else { p.hidden = false; p.reports = []; }
    save(); return { ok: true };
  },
  "POST /api/media/official": async (req, b) => {
    const u = needUser(req); if (!isOwner(u)) throw httpErr(403, "للمالك فقط.");
    const a = Object.values(MA).find(x => x.handle === clean(b.handle, 20).toLowerCase() && !x.system); if (!a) throw httpErr(404, "الحساب غير موجود.");
    a.official = b.on !== false; save(); return { ok: true, badge: badgeOf(a) };
  },
};
/* ---------- الأدمن المخفي: منتجات / أسعار / ذكاء / حسابات رسمية ---------- */
db.cfg = db.cfg || { aiOff: false, aiNote: "" };
const cleanProd = p => ({
  id: Number(p.id) || Date.now() + Math.floor(Math.random() * 1000),
  n: clean(p.n, 120), c: Math.max(0, parseInt(p.c, 10) || 0), b: clean(p.b, 60) || "-",
  p: Math.max(0, Number(p.p) || 0), o: Math.max(0, Number(p.o) || 0), d: clean(p.d, 12),
  i: typeof p.i === "string" && (p.i.startsWith("data:image/") || /^https?:\/\//.test(p.i)) ? p.i.slice(0, 900000) : "",
  k: Number(p.k) || 0, s: p.s === null || p.s === "" || p.s === undefined ? null : Math.max(0, Number(p.s) || 0),
});
const adminRoutes = {
  "GET /api/products": async () => ({ products: db.products || null, brands: db.brands || null, v: db.productsV || 0 }),
  "POST /api/admin/products": async (req, b) => {
    needAdmin(req);
    if (!Array.isArray(b.products) || b.products.length > 500) throw httpErr(400, "قائمة المنتجات غير صحيحة.");
    db.products = b.products.map(cleanProd).filter(p => p.n && p.p > 0);
    if (Array.isArray(b.brands)) db.brands = b.brands.map(x => clean(x, 60)).filter(Boolean).slice(0, 100);
    db.productsV = Date.now(); save();
    return { ok: true, count: db.products.length };
  },
  "GET /api/admin/accounts": async req => {
    needAdmin(req);
    return { accounts: Object.values(MA).filter(a => !a.system).slice(0, 1000).map(a => ({ handle: a.handle, name: a.name, official: !!a.official })) };
  },
  "POST /api/admin/official": async (req, b) => {
    needAdmin(req);
    const a = Object.values(MA).find(x => x.handle === clean(b.handle, 20).toLowerCase() && !x.system);
    if (!a) throw httpErr(404, "الحساب غير موجود.");
    a.official = b.on !== false; save(); return { ok: true, official: a.official };
  },
  "GET /api/admin/ai": async req => { needAdmin(req); return db.cfg; },
  "POST /api/admin/ai": async (req, b) => {
    needAdmin(req);
    db.cfg = { aiOff: !!b.aiOff, aiNote: clean(b.aiNote, 2000) }; save(); return db.cfg;
  },
};
Object.assign(routes, adminRoutes);
/* ---------- الريلز والحالات (24 ساعة) والمتابعة ---------- */
db.media.stories = db.media.stories || [];
const DAY = 86400000;
const meOpt = req => { try { return maOf(needUser(req).id); } catch (e) { return null; } };
const socialRoutes = {
  "GET /api/media/social": async req => {
    const { a } = needMA(req); a.following = a.following || [];
    return { followers: Object.values(MA).filter(x => (x.following || []).includes(a.id)).length, following: a.following.length };
  },
  "POST /api/media/follow": async (req, b) => {
    const { a } = needMA(req); a.following = a.following || [];
    const t = Object.values(MA).find(x => x.handle === clean(b.handle, 20).toLowerCase());
    if (!t || t.id === a.id) throw httpErr(400, "لا يمكن متابعة هذا الحساب.");
    const i = a.following.indexOf(t.id);
    if (b.on !== false && i < 0) a.following.push(t.id); else if (b.on === false && i >= 0) a.following.splice(i, 1);
    save(); return { ok: true, following: a.following.includes(t.id), followers: Object.values(MA).filter(x => (x.following || []).includes(t.id)).length };
  },
  "GET /api/media/reels": async req => {
    const me = meOpt(req);
    const list = db.media.posts.filter(p => p.vid && !p.hidden).sort((x, y) => y.created - x.created).slice(0, 40);
    return { reels: list.map(p => { const v = postView(p, me), au = MA[p.aid]; v.followed = !!(me && au && (me.following || []).includes(au.id)); return v; }) };
  },
  "POST /api/media/story": async (req, b) => {
    const { u, a } = needMA(req); notSuspended(a);
    if (limited("st:" + a.id, 20, 3600000)) throw httpErr(429, "حالات كثيرة، انتظر قليلاً.");
    const text = clean(b.text, 300), bg = /^#[0-9a-f]{6}$/i.test(b.bg || "") ? b.bg : "#e5262b";
    const img = b.image ? parseFile(b.image, ["image"], 4 * 1048576) : null, vid = b.video ? parseFile(b.video, ["video"], 10 * 1048576) : null;
    if (!text && !img && !vid) throw httpErr(400, "اكتب نصاً أو أضف صورة أو فيديو.");
    if (!isOwner(u)) await checkContent(a, text, img && img.buf, img && img.mime);
    const s = { id: uid("s_"), aid: a.id, text, bg, img: img ? storeFile(img) : "", vid: vid ? storeFile(vid) : "", created: now() };
    db.media.stories.push(s); save(); return { ok: true, id: s.id };
  },
  "GET /api/media/stories": async req => {
    const me = meOpt(req), t = now();
    db.media.stories = db.media.stories.filter(s => t - s.created < DAY);
    const ids = new Set(["eltaeb"]); if (me) { ids.add(me.id); (me.following || []).forEach(x => ids.add(x)); }
    const by = {};
    db.media.stories.filter(s => ids.has(s.aid)).sort((x, y) => x.created - y.created).forEach(s => { (by[s.aid] = by[s.aid] || []).push({ id: s.id, text: s.text, bg: s.bg, img: s.img, vid: s.vid, created: s.created }); });
    return { groups: Object.keys(by).filter(k => MA[k]).map(k => ({ author: pubAcc(MA[k]), mine: !!(me && me.id === k), items: by[k] })) };
  },
};
Object.assign(routes, socialRoutes);
/* ---------- القنوات والجروبات: مشرفون وأذونات ورابط دعوة ---------- */
function isModR(r, a) { return !!(r && a && (r.owner === a.id || (r.mods || []).includes(a.id))); }
function canPostR(r, a) { if (!r.kind || r.system) return true; if (isModR(r, a)) return true; return r.kind === "group" && r.sendMode !== "mods"; }
const roomRoutes = {
  "POST /api/msg/room/add": async (req, b) => {
    const { a } = needMA(req), r = db.msgs.rooms[clean(b.id, 40)]; if (!r || !isModR(r, a)) throw httpErr(403, "للمشرفين فقط.");
    const t = byHandle(clean(b.handle, 20).toLowerCase()); if (!t || t.system) throw httpErr(404, "الحساب غير موجود.");
    if (!r.members.includes(t.id)) r.members.push(t.id); save(); return { ok: true, members: r.members.length };
  },
  "POST /api/msg/room/mod": async (req, b) => {
    const { a } = needMA(req), r = db.msgs.rooms[clean(b.id, 40)]; if (!r || r.owner !== a.id) throw httpErr(403, "لمالك الغرفة فقط.");
    const t = byHandle(clean(b.handle, 20).toLowerCase()); if (!t || !r.members.includes(t.id)) throw httpErr(404, "الحساب ليس عضواً.");
    r.mods = r.mods || []; const i = r.mods.indexOf(t.id);
    if (b.on === false) { if (i > -1) r.mods.splice(i, 1); } else if (i < 0) r.mods.push(t.id);
    save(); return { ok: true, mods: r.mods.length };
  },
  "POST /api/msg/room/settings": async (req, b) => {
    const { a } = needMA(req), r = db.msgs.rooms[clean(b.id, 40)]; if (!r || r.owner !== a.id) throw httpErr(403, "لمالك الغرفة فقط.");
    if (b.sendMode === "all" || b.sendMode === "mods") r.sendMode = b.sendMode; save(); return { ok: true, sendMode: r.sendMode };
  },
};
Object.assign(routes, roomRoutes);
/* ---------- مفاتيح التشفير (E2E) وإشارات المكالمات (WebRTC) ---------- */
const mailbox = new Map();
const e2eCallRoutes = {
  "POST /api/e2e/key": async (req, b) => {
    const { a } = needMA(req); let k; try { k = JSON.parse(String(b.pub || "")); } catch (e) { throw httpErr(400, "مفتاح غير صالح."); }
    if (!k || k.kty !== "EC" || k.crv !== "P-256" || !k.x || !k.y || k.d) throw httpErr(400, "مفتاح غير صالح.");
    a.pub = JSON.stringify({ kty: "EC", crv: "P-256", x: String(k.x).slice(0, 60), y: String(k.y).slice(0, 60), ext: true }); save(); return { ok: true };
  },
  "GET /api/e2e/key": async (req, b, u) => { needMA(req); const o = byHandle(clean(u.searchParams.get("handle") || "", 20).toLowerCase()); return { pub: o && o.pub ? o.pub : "" }; },
  "POST /api/call/signal": async (req, b) => {
    const { a } = needMA(req), o = byHandle(clean(b.to, 20).toLowerCase());
    if (!o || o.system || o.id === a.id) throw httpErr(404, "الحساب غير موجود.");
    if (!["offer", "answer", "ice", "end", "decline"].includes(b.type)) throw httpErr(400, "إشارة غير صالحة.");
    if (limited("call:" + a.id, 300, 60000)) throw httpErr(429, "محاولات كثيرة.");
    if (blocked(a.id, o.id) || (db.msgs.blocks[a.id] || []).includes(o.id)) throw httpErr(403, "غير مسموح.");
    const box = mailbox.get(o.id) || []; box.push({ type: b.type, data: JSON.stringify(b.data || {}).slice(0, 20000), video: !!b.video, from: { handle: a.handle, name: a.name, avatar: a.avatar || "" }, t: now() });
    mailbox.set(o.id, box.filter(x => now() - x.t < 60000).slice(-60)); return { ok: true };
  },
  "GET /api/call/poll": async req => { const { a } = needMA(req); const box = (mailbox.get(a.id) || []).filter(x => now() - x.t < 60000); mailbox.delete(a.id); return { signals: box }; },
};
Object.assign(routes, e2eCallRoutes);
Object.assign(routes, mediaRoutes);
function serveUpload(u, req, res) {
  const name = path.basename(u.pathname);
  if (!/^[a-f0-9]{24}\.(jpg|png|webp|gif|mp4|webm)$/.test(name)) { res.writeHead(404, SEC); return res.end(); }
  const f = path.join(UP_DIR, name), type = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", mp4: "video/mp4", webm: "video/webm" }[name.split(".")[1]];
  fs.stat(f, (err, st) => {
    if (err) { res.writeHead(404, SEC); return res.end(); }
    const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
    if (r) { const s = r[1] ? parseInt(r[1], 10) : 0, e = r[2] ? Math.min(parseInt(r[2], 10), st.size - 1) : st.size - 1;
      if (s > e || s >= st.size) { res.writeHead(416, { "content-range": "bytes */" + st.size }); return res.end(); }
      res.writeHead(206, { "content-type": type, "content-range": `bytes ${s}-${e}/${st.size}`, "accept-ranges": "bytes", "content-length": e - s + 1, ...SEC }); return fs.createReadStream(f, { start: s, end: e }).pipe(res); }
    res.writeHead(200, { "content-type": type, "content-length": st.size, "accept-ranges": "bytes", "cache-control": "public, max-age=604800", "content-disposition": "inline", ...SEC });
    fs.createReadStream(f).pipe(res);
  });
}

/* ---------- Elteab News: أخبار الطيب + أخبار جوجل (تفاعل وتعليقات) ---------- */
if (!db.news) db.news = { own: [], items: {} };
const NEWS_QUERY = E("NEWS_QUERY", "أجهزة كهربائية تكييفات مصر");
const REACTS = ["like", "love", "haha", "wow", "sad"];
let gCache = { t: 0, list: [] };
function xmlDec(s) { return String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/<[^>]+>/g, "").trim(); }
function parseRss(xml) {
  const out = [], re = /<item>([\s\S]*?)<\/item>/g; let m;
  while ((m = re.exec(xml)) && out.length < 20) {
    const b = m[1], g = t => { const x = new RegExp("<" + t + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + t + ">").exec(b); return x ? xmlDec(x[1]) : ""; };
    let title = g("title"); const link = g("link"), src = g("source"), pub = Date.parse(g("pubDate")) || now();
    if (src && title.endsWith(" - " + src)) title = title.slice(0, -(src.length + 3));
    if (!title || !/^https?:\/\//.test(link)) continue;
    out.push({ id: "g_" + crypto.createHash("sha1").update(link).digest("hex").slice(0, 16), title: clean(title, 220), link, source: clean(src, 60) || "Google News", created: pub });
  }
  return out;
}
const NEWS_Q = { all: NEWS_QUERY, local: E("NEWS_LOCAL", "أسوان OR كوم أمبو OR صعيد مصر"), world: "أخبار العالم", palestine: "فلسطين غزة" };
const NEWS_WHEN = { day: " when:1d", week: " when:7d", month: " when:30d" };
const gMap = new Map();
async function googleNews(cat = "all", range = "week") {
  cat = NEWS_Q[cat] ? cat : "all"; range = NEWS_WHEN[range] ? range : "week";
  const key = cat + "|" + range, c = gMap.get(key) || { t: 0, list: [] };
  if ((c.list.length && now() - c.t < 20 * 60000) || now() - c.t < 2 * 60000) return c.list;
  try {
    const r = await fetch("https://news.google.com/rss/search?q=" + encodeURIComponent(NEWS_Q[cat] + NEWS_WHEN[range]) + "&hl=ar&gl=EG&ceid=EG:ar", { signal: AbortSignal.timeout(8000), headers: { "user-agent": "Mozilla/5.0" } });
    if (r.ok) { c.list = parseRss(await r.text()); c.t = now(); } else c.t = now();
  } catch (e) { c.t = now(); console.error("Google News:", String(e.message).slice(0, 100)); }
  gMap.set(key, c);
  c.list.forEach(x => { if (!gCache.list.some(g => g.id === x.id)) gCache.list.push(x); }); if (gCache.list.length > 600) gCache.list.splice(0, gCache.list.length - 600);
  return c.list;
}
function newsView(n, me) {
  const s = db.news.items[n.id] || { reacts: {}, comments: [] }, counts = {};
  for (const k of Object.values(s.reacts)) counts[k] = (counts[k] || 0) + 1;
  return { ...n, counts, mine: me ? s.reacts[me.id] || "" : "", commentsCount: s.comments.length, comments: s.comments.slice(-15).map(c => ({ id: c.id, author: pubAcc(MA[c.aid] || MA.eltaeb), text: c.text, created: c.created })) };
}
const newsKnown = id => db.news.own.some(o => o.id === id) || gCache.list.some(g => g.id === id);
const newsState = id => db.news.items[id] || (db.news.items[id] = { reacts: {}, comments: [] });
const ownerOnly = req => { const u = needUser(req); if (!isOwner(u)) throw httpErr(403, "للمالك فقط."); return u; };

/* ---------- Elteab Busell: سوق المنتجات (رسوم نشر 150 جنيه، والبائع مسؤول عن التوصيل) ---------- */
if (!db.busell) db.busell = { list: [] };
const BUSELL_FEE = parseInt(E("BUSELL_FEE", "150"), 10);
const PAY_INFO = E("PAY_INFO", "للدفع تواصل مع الطيب على واتساب 01012000889 ثم اكتب رقم العملية هنا.");
const CATS = ["تكييفات", "ثلاجات", "غسالات", "شاشات", "أجهزة صغيرة", "موبايلات", "أخرى"];
const busView = l => ({ id: l.id, title: l.title, price: l.price, desc: l.desc, cat: l.cat, city: l.city, imgs: l.imgs, seller: pubAcc(MA[l.aid] || MA.eltaeb), created: l.created, status: l.status, expires: l.expires || 0, payRef: l.payRef || "" });
const findBus = id => db.busell.list.find(l => l.id === clean(id, 40));

/* ---------- Elteab Message: رسائل بالحسابات (ID) + غرف دردشة ---------- */
if (!db.msgs) db.msgs = { dm: {}, rooms: {}, blocks: {} };
if (!Object.keys(db.msgs.rooms).length) {
  [["r_general", "الغرفة العامة", "دردشة مفتوحة لكل أعضاء Elteab."], ["r_offers", "غرفة العروض", "شاركوا أحسن العروض والأسعار."], ["r_help", "غرفة المساعدة", "اسأل عن أي جهاز أو مشكلة وهيساعدك الأعضاء."]]
    .forEach(r => { db.msgs.rooms[r[0]] = { id: r[0], name: r[1], desc: r[2], owner: "eltaeb", members: [], items: [], created: now(), system: true }; });
  save();
}
const dmKey = (x, y) => [x, y].sort().join("|");
const byHandle = h => Object.values(MA).find(x => x.handle === clean(h, 20).toLowerCase());
const blocked = (from, to) => (db.msgs.blocks[to] || []).includes(from);
function unreadOf(acc) {
  if (!acc) return 0; let n = 0;
  for (const k in db.msgs.dm) if (k.split("|").includes(acc.id)) n += db.msgs.dm[k].filter(m => m.from !== acc.id && !m.read).length;
  return n;
}
function msgMod(a, text) { notSuspended(a); const m = localMod(text, null); if (!m.ok) throw strike(a, m); }
const msgView = (m, me) => ({ id: m.id, mine: m.from === me, text: m.text, img: m.img || "", t: m.t, from: m.from === me ? undefined : pubAcc(MA[m.from] || MA.eltaeb) });

const mediaRoutes2 = {
  "POST /api/media/onboard": async req => { const u = needUser(req); if (!u.onb) u.onb = "skipped"; save(); return { ok: true }; },
  /* --- الأخبار --- */
  "GET /api/news/feed": async (req, b, u) => {
    const me = meAcc(req), cat = u.searchParams.get("cat") || "all", range = u.searchParams.get("range") || "week", g = await googleNews(cat, range), span = { day: 864e5, week: 6048e5, month: 2592e6 }[range] || 6048e5;
    const own = db.news.own.filter(o => (cat === "all" || o.cat === cat) && now() - o.created < span).map(o => ({ id: o.id, kind: "own", cat: o.cat || "", title: o.title, body: o.body, img: o.img, link: o.link, source: "الطيب", created: o.created }));
    const list = own.concat(g.map(x => ({ ...x, kind: "google" }))).sort((a, b) => b.created - a.created).slice(0, 40);
    return { news: list.map(n => newsView(n, me)), query: NEWS_QUERY };
  },
  "POST /api/news/post": async (req, b) => {
    ownerOnly(req); const title = clean(b.title, 160), body = clean(b.body, 3000);
    if (!title) throw httpErr(400, "اكتب عنوان الخبر.");
    const img = b.image ? storeFile(parseFile(b.image, ["image"], 4 * 1048576)) : "";
    const n = { id: uid("n_"), title, body, img, link: safeLink(b.link), cat: ["local", "world", "palestine"].includes(b.cat) ? b.cat : "", created: now() }; db.news.own.push(n); save(); return { ok: true, id: n.id };
  },
  "POST /api/news/delete": async (req, b) => { ownerOnly(req); const n = db.news.own.find(x => x.id === clean(b.id, 40)); if (!n) throw httpErr(404, "غير موجود."); dropFile(n.img); db.news.own = db.news.own.filter(x => x !== n); delete db.news.items[n.id]; save(); return { ok: true }; },
  "POST /api/news/react": async (req, b) => {
    const { a } = needMA(req), id = clean(b.id, 40), t = clean(b.type, 10);
    if (!REACTS.includes(t) || !newsKnown(id)) throw httpErr(400, "طلب غير صالح.");
    const s = newsState(id); if (s.reacts[a.id] === t) delete s.reacts[a.id]; else s.reacts[a.id] = t; save();
    return { ok: true, ...newsView({ id }, a) };
  },
  "POST /api/news/comment": async (req, b) => {
    const { u, a } = needMA(req), id = clean(b.id, 40); if (!newsKnown(id)) throw httpErr(404, "الخبر غير موجود.");
    if (limited("nc:" + a.id, 30, 3600000)) throw httpErr(429, "تعليقات كثيرة، انتظر قليلاً.");
    const text = clean(b.text, 500); if (!text) throw httpErr(400, "اكتب تعليقاً.");
    if (!isOwner(u)) await checkContent(a, text);
    const s = newsState(id); if (s.comments.length >= 300) throw httpErr(400, "التعليقات مغلقة.");
    const c = { id: uid("c_"), aid: a.id, text, created: now() }; s.comments.push(c); save();
    return { ok: true, comment: { id: c.id, author: pubAcc(a), text, created: c.created } };
  },
  /* --- السوق --- */
  "GET /api/busell/list": async (req, b, u) => {
    const q = nrm(u.searchParams.get("q") || ""), cat = clean(u.searchParams.get("cat"), 30), before = Number(u.searchParams.get("before")) || Infinity;
    const l = db.busell.list.filter(x => x.status === "active" && x.expires > now() && x.created < before && (!cat || x.cat === cat) && (!q || nrm(x.title + " " + x.desc).includes(q))).sort((x, y) => y.created - x.created).slice(0, 20);
    return { items: l.map(busView), more: l.length === 20, fee: BUSELL_FEE, payInfo: PAY_INFO, cats: CATS };
  },
  "GET /api/busell/mine": async req => { const { a } = needMA(req); return { items: db.busell.list.filter(x => x.aid === a.id).sort((x, y) => y.created - x.created).map(busView), fee: BUSELL_FEE, payInfo: PAY_INFO }; },
  "POST /api/busell/create": async (req, b) => {
    const { u, a } = needMA(req); notSuspended(a);
    if (limited("bl:" + a.id, 5, 86400000)) throw httpErr(429, "وصلت للحد اليومي للإعلانات.");
    const title = clean(b.title, 90), desc = clean(b.desc, 2000), price = Math.round(Number(b.price)), cat = CATS.includes(b.cat) ? b.cat : "أخرى", city = clean(b.city, 40);
    if (title.length < 4) throw httpErr(400, "اكتب اسم المنتج (4 أحرف على الأقل).");
    if (!(price >= 1 && price <= 100000000)) throw httpErr(400, "اكتب سعراً صحيحاً بالجنيه.");
    if (desc.length < 10) throw httpErr(400, "اكتب وصفاً للمنتج (10 أحرف على الأقل).");
    const files = (Array.isArray(b.images) ? b.images : []).slice(0, 3).map(d => parseFile(d, ["image"], 2 * 1048576));
    if (!files.length) throw httpErr(400, "أضف صورة واحدة على الأقل للمنتج.");
    if (!isOwner(u)) await checkContent(a, title + "\n" + desc, files[0].buf, files[0].mime);
    const l = { id: uid("b_"), aid: a.id, title, price, desc, cat, city, imgs: files.map(storeFile), created: now(), status: isOwner(u) ? "active" : "pending", payRef: clean(b.payRef, 60), expires: isOwner(u) ? now() + 30 * 864e5 : 0 };
    db.busell.list.push(l); save(); return { ok: true, item: busView(l), fee: BUSELL_FEE, payInfo: PAY_INFO };
  },
  "POST /api/busell/payref": async (req, b) => { const { a } = needMA(req), l = findBus(b.id); if (!l || l.aid !== a.id) throw httpErr(404, "الإعلان غير موجود."); l.payRef = clean(b.ref, 60); save(); return { ok: true }; },
  "POST /api/busell/sold": async (req, b) => { const { a } = needMA(req), l = findBus(b.id); if (!l || l.aid !== a.id) throw httpErr(404, "الإعلان غير موجود."); l.status = "sold"; save(); return { ok: true }; },
  "POST /api/busell/delete": async (req, b) => {
    const u = needUser(req), a = maOf(u.id), l = findBus(b.id); if (!l || !(isOwner(u) || (a && l.aid === a.id))) throw httpErr(404, "الإعلان غير موجود.");
    l.imgs.forEach(dropFile); db.busell.list = db.busell.list.filter(x => x !== l); save(); return { ok: true };
  },
  "GET /api/busell/pending": async req => { ownerOnly(req); return { items: db.busell.list.filter(x => x.status === "pending").map(busView), fee: BUSELL_FEE }; },
  "POST /api/busell/approve": async (req, b) => {
    ownerOnly(req); const l = findBus(b.id); if (!l) throw httpErr(404, "الإعلان غير موجود.");
    if (b.action === "reject") l.status = "rejected"; else { l.status = "active"; l.paidAt = now(); l.expires = now() + 30 * 864e5; }
    save(); return { ok: true };
  },
  /* --- الرسائل --- */
  "GET /api/msg/inbox": async req => {
    const { a } = needMA(req), out = [];
    for (const k in db.msgs.dm) { const ids = k.split("|"); if (!ids.includes(a.id)) continue; const other = MA[ids.find(i => i !== a.id)]; const it = db.msgs.dm[k]; if (!other || !it.length) continue;
      const last = it[it.length - 1]; out.push({ with: pubAcc(other), last: { text: last.text || (last.img ? "صورة" : ""), t: last.t, mine: last.from === a.id }, unread: it.filter(m => m.from !== a.id && !m.read).length }); }
    return { threads: out.sort((x, y) => y.last.t - x.last.t) };
  },
  "GET /api/msg/thread": async (req, b, u) => {
    const { a } = needMA(req), o = byHandle(u.searchParams.get("with")); if (!o || o.system) throw httpErr(404, "ما لقيتش حساب بالـ ID ده.");
    const k = dmKey(a.id, o.id), it = db.msgs.dm[k] || [], after = Number(u.searchParams.get("after")) || 0; let ch = false;
    it.forEach(m => { if (m.from !== a.id && !m.read) { m.read = true; ch = true; } }); if (ch) save();
    return { with: pubAcc(o), blocked: (db.msgs.blocks[a.id] || []).includes(o.id), messages: it.filter(m => m.t > after).slice(-100).map(m => msgView(m, a.id)) };
  },
  "POST /api/msg/send": async (req, b) => {
    const { a } = needMA(req), o = byHandle(b.to);
    if (!o || o.system) throw httpErr(404, "ما لقيتش حساب بالـ ID ده. اكتب الـ ID بالظبط (مثال: ahmed_aswan).");
    if (o.id === a.id) throw httpErr(400, "مينفعش تبعت لنفسك.");
    if (blocked(a.id, o.id)) throw httpErr(403, "مش مسموح بالمراسلة مع هذا الحساب."); if ((db.msgs.blocks[a.id] || []).includes(o.id)) throw httpErr(403, "إنت حاظر هذا الحساب.");
    if (limited("dm:" + a.id, 60, 600000)) throw httpErr(429, "رسائل كثيرة، انتظر قليلاً.");
    const text = clean(b.text, 1000), img = b.image ? parseFile(b.image, ["image"], 2 * 1048576) : null; if (!text && !img) throw httpErr(400, "اكتب رسالة.");
    msgMod(a, text); const k = dmKey(a.id, o.id), arr = db.msgs.dm[k] || (db.msgs.dm[k] = []);
    const m = { id: uid("m_"), from: a.id, text, img: img ? storeFile(img) : "", t: now(), read: false }; arr.push(m); if (arr.length > 1000) arr.splice(0, arr.length - 1000); save();
    return { ok: true, message: msgView(m, a.id) };
  },
  "POST /api/msg/block": async (req, b) => { const { a } = needMA(req), o = byHandle(b.handle); if (!o || o.system) throw httpErr(404, "الحساب غير موجود."); const l = db.msgs.blocks[a.id] || (db.msgs.blocks[a.id] = []), i = l.indexOf(o.id); if (b.on === false) { if (i > -1) l.splice(i, 1); } else if (i === -1) l.push(o.id); save(); return { ok: true }; },
  /* --- الغرف --- */
  "GET /api/msg/rooms": async req => {
    const a = meAcc(req);
    return { rooms: Object.values(db.msgs.rooms).filter(r => r.system || !r.kind || (a && r.members.includes(a.id))).map(r => { const l = r.items[r.items.length - 1]; return { id: r.id, name: r.name, desc: r.desc, kind: r.kind || "", avatar: r.avatar || "", members: r.members.length, joined: !!(a && r.members.includes(a.id)), owner: r.owner === "eltaeb" ? "eltaeb" : (MA[r.owner] || {}).handle || "", last: l ? { text: l.text, t: l.t } : null }; }).sort((x, y) => (y.last ? y.last.t : 0) - (x.last ? x.last.t : 0)) };
  },
  "POST /api/msg/room/create": async (req, b) => {
    const { a } = needMA(req), name = clean(b.name, 40), desc = clean(b.desc, 160);
    if (name.length < 3) throw httpErr(400, "اسم الغرفة 3 أحرف على الأقل."); msgMod(a, name + " " + desc);
    if (Object.values(db.msgs.rooms).filter(r => r.owner === a.id).length >= 3) throw httpErr(400, "أقصى عدد غرف لك 3.");
    const kind = b.kind === "channel" ? "channel" : "group", av = b.avatar ? parseFile(b.avatar, ["image"], 2 * 1048576) : null;
    const r = { id: uid("r_"), name, desc, kind, avatar: av ? storeFile(av) : "", mods: [], invite: crypto.randomBytes(9).toString("hex"), sendMode: "all", owner: a.id, members: [a.id], items: [], created: now() }; db.msgs.rooms[r.id] = r; save(); return { ok: true, id: r.id };
  },
  "POST /api/msg/room/join": async (req, b) => {
    const { a } = needMA(req), r = db.msgs.rooms[clean(b.id, 40)]; if (!r) throw httpErr(404, "الغرفة غير موجودة.");
    const i = r.members.indexOf(a.id);
    if (b.on === false) { if (i > -1 && r.owner !== a.id) r.members.splice(i, 1); }
    else if (i === -1) {
      if (r.kind && !r.system && !(r.kind === "channel" && b.invite && safeEq(String(b.invite), r.invite))) throw httpErr(403, r.kind === "channel" ? "القناة تُنضم برابط الدعوة فقط." : "المجموعة تُضاف إليها من المشرفين فقط.");
      r.members.push(a.id);
    }
    save(); return { ok: true, id: r.id };
  },
  "POST /api/msg/room/delete": async (req, b) => { const u = needUser(req), a = maOf(u.id), r = db.msgs.rooms[clean(b.id, 40)]; if (!r || r.system || !(isOwner(u) || (a && r.owner === a.id))) throw httpErr(403, "لا تملك صلاحية الحذف."); delete db.msgs.rooms[r.id]; save(); return { ok: true }; },
  "GET /api/msg/room/thread": async (req, b, u) => {
    const { a } = needMA(req), r = db.msgs.rooms[clean(u.searchParams.get("id"), 40)]; if (!r) throw httpErr(404, "الغرفة غير موجودة.");
    const after = Number(u.searchParams.get("after")) || 0;
    return { room: { id: r.id, name: r.name, desc: r.desc, members: r.members.length, joined: r.members.includes(a.id), kind: r.kind || "", avatar: r.avatar || "", sendMode: r.sendMode || "all", canPost: canPostR(r, a), isMod: isModR(r, a), invite: isModR(r, a) ? (r.invite || "") : "", owner: r.owner === a.id || isOwner(db.users[a.uid]) }, messages: r.items.filter(m => m.t > after).slice(-100).map(m => ({ id: m.id, mine: m.from === a.id, text: m.text, t: m.t, from: pubAcc(MA[m.from] || MA.eltaeb) })) };
  },
  "POST /api/msg/room/send": async (req, b) => {
    const { a } = needMA(req), r = db.msgs.rooms[clean(b.id, 40)]; if (!r) throw httpErr(404, "الغرفة غير موجودة."); if (!r.members.includes(a.id)) throw httpErr(403, "انضم للغرفة أولاً."); if (!canPostR(r, a)) throw httpErr(403, r.kind === "channel" ? "النشر في القناة للمشرفين فقط." : "الإرسال مقيّد للمشرفين حالياً.");
    if (limited("rm:" + a.id, 40, 600000)) throw httpErr(429, "رسائل كثيرة، انتظر قليلاً.");
    const text = clean(b.text, 600); if (!text) throw httpErr(400, "اكتب رسالة."); msgMod(a, text);
    const m = { id: uid("m_"), from: a.id, text, t: now() }; r.items.push(m); if (r.items.length > 500) r.items.splice(0, r.items.length - 500); save();
    return { ok: true, message: { id: m.id, mine: true, text, t: m.t } };
  },
};
Object.assign(routes, mediaRoutes2);

/* ---------- خادم HTTP ---------- */
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".mp4": "video/mp4", ".woff2": "font/woff2" };
const BLOCKED = /^(\.env|server\.js|package(-lock)?\.json|data|node_modules|.*\.sql|.*\.md)$/i;
const SEC = { "x-content-type-options": "nosniff", "x-frame-options": "SAMEORIGIN", "referrer-policy": "strict-origin-when-cross-origin" };
function readBody(req, max = 16 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on("data", c => { n += c.length; if (n > max) { reject(httpErr(413, "الطلب كبير جداً.")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => { if (!chunks.length) return resolve({}); try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); } catch { reject(httpErr(400, "بيانات غير صالحة.")); } });
    req.on("error", reject);
  });
}
function sendJson(res, status, obj) { const s = JSON.stringify(obj); res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...SEC }); res.end(s); }
function serveStatic(u, res) {
  let rel = decodeURIComponent(u.pathname); if (rel === "/" || rel === "") rel = "/index.html";
  const file = path.resolve(PUBLIC_DIR, "." + rel);
  const relTo = path.relative(PUBLIC_DIR, file);
  if (relTo.startsWith("..") || path.isAbsolute(relTo) || relTo.split(path.sep).some(p => BLOCKED.test(p) || p.startsWith("."))) { res.writeHead(404, SEC); return res.end("Not found"); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { "content-type": "text/plain; charset=utf-8", ...SEC }); return res.end("الصفحة غير موجودة"); }
    res.writeHead(200, { "content-type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream", "cache-control": /\.html$/.test(file) ? "no-cache" : "public, max-age=3600", ...SEC });
    fs.createReadStream(file).pipe(res);
  });
}
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, BASE_URL);
  try {
    if (u.pathname === "/api/auth/google" || u.pathname === "/api/auth/facebook") return oauthStart(u.pathname.split("/").pop(), res);
    if (u.pathname === "/api/auth/google/callback" || u.pathname === "/api/auth/facebook/callback") return oauthCallback(u.pathname.split("/")[3], u, res);
    if (u.pathname.startsWith("/uploads/")) return serveUpload(u, req, res);
    if (u.pathname.startsWith("/api/")) {
      const h = routes[req.method + " " + u.pathname];
      if (!h) return sendJson(res, 404, { error: "المسار غير موجود." });
      if (limited("g:" + ipOf(req), 240, 60000)) return sendJson(res, 429, { error: "طلبات كثيرة، انتظر قليلاً." });
      const body = req.method === "POST" ? await readBody(req) : {};
      return sendJson(res, 200, await h(req, body, u));
    }
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405, SEC); return res.end(); }
    serveStatic(u, res);
  } catch (e) {
    const status = e.status && e.status < 600 ? e.status : 500;
    if (e.payload) return sendJson(res, status, { error: e.message, ...e.payload });
    if (e.gem) return sendJson(res, e.status === 429 ? 429 : 502, { error: friendlyGemini(e) });
    if (!e.status) console.error("خطأ:", e);
    sendJson(res, status, { error: e.status ? e.message : "حدث خطأ في السيرفر." });
  }
});
server.listen(PORT, () => {
  console.log(`\n✔ AL TAYEB يعمل على  http://localhost:${PORT}`);
  console.log(GEMINI_API_KEY ? "✔ مفتاح Gemini موجود" : "✖ GEMINI_API_KEY غير موجود في .env — الذكاء الاصطناعي لن يعمل");
  console.log(ADMIN_PASSWORD ? "✔ حساب الأدمن مضبوط" : "✖ ADMIN_PASSWORD غير موجود في .env — لن تستطيع دخول لوحة الإدارة");
  if (GOOGLE_OK()) console.log("✔ تسجيل جوجل مفعّل"); if (E("FACEBOOK_APP_ID")) console.log("✔ تسجيل فيسبوك مفعّل");
});
function GOOGLE_OK() { return !!E("GOOGLE_CLIENT_ID"); }
