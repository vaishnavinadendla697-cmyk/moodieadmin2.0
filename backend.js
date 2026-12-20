// MoodieFoodie ADMIN app (Node 18+).
// It stores no data itself: every screen and action is sent to the USER app's private /internal API
// (USER_API_URL) using the shared ADMIN_API_KEY, so users, free sign-ups, payments and Premium are always live data.
// Access to this page is protected by ADMIN_PASSWORD (signed cookie, works on Vercel too).

const express = require("express");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

["settings.env", ".env"].forEach(f => {
  try {
    fs.readFileSync(path.join(__dirname, f), "utf8").split(/\r?\n/).forEach(l => {
      const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
      if (m && m[2] && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    });
  } catch (e) { /* file not present: fine */ }
});

const SERVERLESS = !!process.env.VERCEL;
const HOSTED = !!process.env.PORT || SERVERLESS;
// Pasted values often carry stray spaces, quotes or a wrong path; clean them so a small slip does not break the link.
const unquote = v => String(v == null ? "" : v).trim().replace(/^["']+|["']+$/g, "").trim();
function normUrl(v) {
  let u = unquote(v); if (!u) return "";
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) u = (/^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(u) ? "http://" : "https://") + u;   // allow "my-app.vercel.app"
  try {
    const p = new URL(u);
    return p.origin + p.pathname.replace(/\/+$/, "").replace(/\/(internal|api)(\/.*)?$/i, "").replace(/\/+$/, "");   // drop a pasted /internal or /api
  } catch (e) { return u; }
}
const RAW_USER_URL = unquote(process.env.USER_API_URL);
const HAS_KEY = !!unquote(process.env.ADMIN_API_KEY);
const USER_API_URL = normUrl(RAW_USER_URL || (HOSTED ? "" : "http://localhost:3000"));
const ADMIN_API_KEY = unquote(process.env.ADMIN_API_KEY) || (HOSTED ? "" : "dev-local-key-change-me");
// Only if the USER app has Vercel "Deployment Protection" switched on and you cannot turn it off:
// Vercel > user project > Settings > Deployment Protection > Protection Bypass for Automation, then put that secret here.
const BYPASS = unquote(process.env.VERCEL_PROTECTION_BYPASS);
let ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "", generatedPw = false;
if (!ADMIN_PASSWORD && !HOSTED) { ADMIN_PASSWORD = crypto.randomBytes(5).toString("hex"); generatedPw = true; }

// Anything missing online is shown on the page itself (instead of a blank "function crashed" error).
const problems = [];
if (HOSTED && !RAW_USER_URL) problems.push("USER_API_URL is not set. Set it to the address of your deployed USER app, for example https://moodiefoodie-user.vercel.app");
else if (USER_API_URL && !/^https?:\/\/[^\s/]+/.test(USER_API_URL)) problems.push("USER_API_URL is not a valid address. Use the address of the USER app, for example https://moodiefoodie-user.vercel.app");
if (HOSTED && !HAS_KEY) problems.push("ADMIN_API_KEY is not set. It must be exactly the same value as ADMIN_API_KEY in the USER app (16+ random characters).");
if (HOSTED && ADMIN_PASSWORD.length < 8) problems.push("ADMIN_PASSWORD is not set (or shorter than 8 characters). This is the password for this admin page.");

const app = express();
app.set("trust proxy", HOSTED ? 1 : "loopback");
app.use(express.json({ limit: "10kb" }));

const lock = res => res.set({ "Cache-Control": "no-store", "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" });
const esc = s => String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

app.get("/healthz", (req, res) => res.send("ok"));
app.use((req, res, next) => {
  if (!problems.length) return next();
  lock(res);
  res.status(500).type("html").send("<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>MoodieFoodie Admin - setup needed</title><body style='font:16px system-ui;max-width:600px;margin:10vh auto;padding:0 16px;line-height:1.5'><h2>MoodieFoodie Admin: setup needed</h2><ul>" + problems.map(p => "<li>" + esc(p) + "</li>").join("") + "</ul><p>Fix this in the Vercel project's Settings, Environment Variables, then redeploy.</p>");
});

// ---------- login (signed cookie, no server memory needed) ----------
const SESSION_MS = 12 * 3600e3;
const SECRET = crypto.createHash("sha256").update("mf-admin|" + ADMIN_PASSWORD + "|" + ADMIN_API_KEY).digest();
const sign = s => crypto.createHmac("sha256", SECRET).update(s).digest("base64url");
const makeToken = () => { const p = (Date.now() + SESSION_MS) + "." + crypto.randomBytes(8).toString("base64url"); return p + "." + sign(p); };
const validToken = t => {
  const a = String(t || "").split("."); if (a.length !== 3) return false;
  const want = Buffer.from(sign(a[0] + "." + a[1])), got = Buffer.from(a[2]);
  return got.length === want.length && crypto.timingSafeEqual(got, want) && Number(a[0]) > Date.now();
};
const authed = req => { const m = String(req.get("cookie") || "").match(/(?:^|;\s*)mf_admin=([^;]+)/); return !!m && validToken(m[1]); };
const cookie = (req, v, age) => "mf_admin=" + v + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" + age + (HOSTED || req.secure ? "; Secure" : "");
const sha = s => crypto.createHash("sha256").update(String(s)).digest();
const fails = new Map();   // best effort per server instance

app.get(["/", "/admin"], (req, res) => { lock(res); res.set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'"); res.sendFile(path.join(__dirname, "admin.html")); });
app.get(["/admin.js", "/admin/admin.js"], (req, res) => { lock(res); res.set("Content-Security-Policy", "default-src 'self'"); res.sendFile(path.join(__dirname, "admin.js")); });

app.use("/api", (req, res, next) => {
  lock(res);
  if (req.method !== "GET" && req.get("x-admin") !== "1") return res.status(403).json({ error: "Bad request." });
  next();
});
app.get("/api/session", (req, res) => res.json({ ok: authed(req) }));
app.post("/api/login", async (req, res) => {
  const now = Date.now(), a = (fails.get(req.ip) || []).filter(t => now - t < 15 * 60e3);
  if (a.length >= 8) return res.status(429).json({ error: "Too many wrong passwords. Try again in 15 minutes." });
  const given = sha((req.body || {}).password), want = sha(ADMIN_PASSWORD);
  if (!crypto.timingSafeEqual(given, want)) {
    a.push(now); fails.set(req.ip, a);
    await new Promise(r => setTimeout(r, 600));
    return res.status(401).json({ error: "Wrong password." });
  }
  fails.delete(req.ip);
  res.set("Set-Cookie", cookie(req, makeToken(), SESSION_MS / 1000)).json({ ok: true });
});
app.post("/api/logout", (req, res) => res.set("Set-Cookie", cookie(req, "", 0)).json({ ok: true }));
app.use("/api", (req, res, next) => authed(req) ? next() : res.status(401).json({ error: "Please log in.", code: "auth" }));

// ---------- forwarding to the user app ----------
// Only these calls are passed on to the user app (this is not an open proxy).
const forward = (method, target) => async (req, res) => {
  try {
    const headers = { "x-admin-key": ADMIN_API_KEY, "content-type": "application/json" };
    if (BYPASS) headers["x-vercel-protection-bypass"] = BYPASS;
    // redirect: "manual" because a followed redirect can silently turn a POST into a GET and drop the request.
    const r = await fetch(USER_API_URL + "/internal" + target(req), {
      method, headers, redirect: "manual",
      body: method === "GET" ? undefined : JSON.stringify(req.body || {}), signal: AbortSignal.timeout(25000)
    });
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get("location") || "(unknown)";
      return res.status(502).json({ error: "USER_API_URL (" + USER_API_URL + ") redirects to " + loc + ". Set USER_API_URL to that final address exactly (for example the https:// or www. version) and redeploy." });
    }
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
    if (!json) {
      if (/_vercel_sso|Authentication Required|vercel\.com\/sso/i.test(text + (r.headers.get("set-cookie") || "")))
        return res.status(502).json({ error: "The user app is protected by Vercel Deployment Protection, which blocks the admin app. In the USER project on Vercel: Settings > Deployment Protection > turn off Vercel Authentication (or create a Protection Bypass for Automation secret and set it here as VERCEL_PROTECTION_BYPASS), then redeploy." });
      const hint = r.status === 404 ? " A 404 usually means USER_API_URL points at the wrong app (for example the admin app itself) or the user app is an old version without the admin API." : " Check that USER_API_URL is the address of the USER app, and that the user app is deployed without errors.";
      return res.status(502).json({ error: "The user app at " + USER_API_URL + " did not answer correctly (HTTP " + r.status + ")." + hint });
    }
    if (r.status === 401 || r.status === 403 || r.status === 503) return res.status(502).json({ error: json.error || "The user app refused the connection (check ADMIN_API_KEY)." });
    res.status(r.status).json(json);
  } catch (e) {
    res.status(502).json({ error: "Cannot reach the user app at " + USER_API_URL + ". " + (e.name === "TimeoutError" ? "It took too long to answer (a free host may be waking up). Try again in a minute." : "Check USER_API_URL and that the user app is running.") });
  }
};

const enc = encodeURIComponent;
app.get("/api/summary", forward("GET", () => "/summary"));
app.get("/api/users", forward("GET", () => "/users"));
app.get("/api/payments", forward("GET", () => "/payments"));
app.post("/api/claims/:utr/approve", forward("POST", r => "/claims/" + enc(r.params.utr) + "/approve"));
app.post("/api/claims/:utr/reject", forward("POST", r => "/claims/" + enc(r.params.utr) + "/reject"));
["grant", "revoke", "reset-password", "delete"].forEach(a => app.post("/api/users/" + a, forward("POST", () => "/users/" + a)));

app.use((err, req, res, next) => { if (res.headersSent) return next(err); res.status(err.status && err.status < 500 ? err.status : 500).json({ error: "Bad request." }); });

if (!SERVERLESS) {
  const PORT = Number(process.env.PORT) || 3001;
  app.listen(PORT, err => {
    if (err) {
      console.error("\nCould NOT start: " + (err.code === "EADDRINUSE" ? "port " + PORT + " is already in use (an older copy may still be running)." : err.message));
      process.exit(1);
    }
    console.log("Admin app running ->  http://localhost:" + PORT);
    console.log("Linked to user app ->  " + USER_API_URL);
    problems.forEach(p => console.log("PROBLEM: " + p));
    if (generatedPw) console.log("Admin password for this session: " + ADMIN_PASSWORD + "   (set ADMIN_PASSWORD in settings.env to keep one)");
    if (!HAS_KEY) console.log("Using the built-in local test key. Set ADMIN_API_KEY (same value in the user app) before putting it online.");
  });
}

module.exports = app;
