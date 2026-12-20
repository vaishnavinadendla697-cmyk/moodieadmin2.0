(function () {
  "use strict";
  const $ = s => document.querySelector(s);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const dec = s => String(s || "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
  const when = t => t ? new Date(t).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "-";
  const ago = (t, now) => { if (!t) return "never"; const s = Math.max(0, Math.round((now - t) / 1000)); return s < 90 ? "just now" : s < 3600 ? Math.round(s / 60) + " min ago" : s < 86400 ? Math.round(s / 3600) + " h ago" : Math.round(s / 86400) + " d ago"; };
  const FREE_LIMIT = 5;

  let tab = "pay", sum = null, pays = null, users = null, timer = null, loading = false;

  async function api(method, url, body) {
    const r = await fetch(url, { method, credentials: "same-origin", headers: method === "GET" ? {} : { "Content-Type": "application/json", "X-Admin": "1" }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(d.error || "Request failed"); e.status = r.status; throw e; }
    return d;
  }
  function showApp() { $("#login").hidden = true; $("#app").hidden = false; $("#logout").hidden = false; loading = false; load(); clearInterval(timer); timer = setInterval(load, 10000); }
  function showLogin(msg) {
    clearInterval(timer); $("#app").hidden = true; $("#logout").hidden = true;
    const box = $("#login"); box.hidden = false; box.replaceChildren();
    const f = el("form"), pw = el("input"), err = el("div", "err", msg || ""), go = el("button", "btn ok", "Log in");
    pw.type = "password"; pw.placeholder = "Admin password"; pw.autocomplete = "current-password"; pw.setAttribute("aria-label", "Admin password"); go.type = "submit";
    f.append(el("h1", "", "MoodieFoodie Admin"), pw, go, err); box.append(f);
    f.onsubmit = async e => {
      e.preventDefault(); err.textContent = ""; go.disabled = true;
      try { await api("POST", "/api/login", { password: pw.value }); showApp(); }
      catch (x) { err.textContent = x.message; go.disabled = false; pw.select(); }
    };
    pw.focus();
  }
  async function start() {
    try { const s = await api("GET", "/api/session"); if (s.ok) showApp(); else showLogin(); }
    catch (e) { showLogin(e.message); }
  }
  function banner(msg, warn) { const b = $("#banner"); b.hidden = !msg; b.textContent = msg || ""; b.className = "banner" + (warn ? " warn" : ""); }

  $("#logout").onclick = async () => { try { await api("POST", "/api/logout"); } catch (e) { /* ignore */ } showLogin(); };
  $("#refresh").onclick = load;
  $("#csv").onclick = exportCsv;
  document.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { tab = b.dataset.tab; $("#q").value = ""; if (sum) draw(); });
  $("#q").oninput = () => sum && drawTable(); $("#flt").onchange = () => sum && drawTable();

  async function load() {
    if (loading) return; loading = true;
    try { [sum, pays, users] = await Promise.all([api("GET", "/api/summary"), api("GET", "/api/payments"), api("GET", "/api/users")]); }
    catch (e) {
      loading = false;
      if (e.status === 401) { showLogin("Please log in again."); return; }
      banner("Not connected to the user app: " + e.message + " Showing the last data received.", false);
      return;
    }
    loading = false;
    banner(sum.storage && sum.storage.ephemeral ? "The user app is saving data on a disk that is wiped on every restart. Set MONGODB_URI on the user app or accounts and payments will be lost." : "", true);
    $("#upd").textContent = "Linked ✓ · updated " + new Date().toLocaleTimeString("en-IN");
    draw();
  }

  function drawStats() {
    const S = sum, box = $("#stats"); box.replaceChildren();
    [["Pending payments", S.pending, "waiting for your approval", S.pending > 0], ["Online now", S.onlineDevices, S.onlineUsers + " logged-in user(s)"],
     ["Registered users", S.registered, S.newToday + " new today · " + S.new7d + " this week"], ["Free plan", S.freeUsers, "users"],
     ["Premium active", S.premiumActive, "users"],
     ["Recipes stored", S.recipes == null ? "n/a" : S.recipes, S.recipes == null ? "update the user app to see this" : "of " + S.generated + " generated · " + S.recipeCooks + " cook(s)"], ["Paid", S.paidCount, "₹" + S.revenue + " total"],
     ["Active last 24h", S.active24h, "devices"], ["Devices using app", S.devices, S.installed + " added to home screen / app mode"]]
      .forEach(([l, n, sub, hot]) => { const c = el("div", "stat" + (hot ? " hot" : "")); c.append(el("b", "", n), el("span", "", l), el("small", "", sub)); box.append(c); });
    document.title = (S.pending ? "(" + S.pending + ") " : "") + "MoodieFoodie Admin";
  }

  function draw() {
    drawStats();
    document.querySelectorAll("[data-tab]").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
    const f = $("#flt"), opts = tab === "pay" ? [["all", "All payments"], ["pending", "Pending"], ["approved", "Approved"], ["rejected", "Rejected"]] : [["all", "All users"], ["premium", "Premium"], ["online", "Online now"], ["free", "Free plan"]];
    const keep = f.value; f.replaceChildren(...opts.map(([v, t]) => { const o = el("option", "", t); o.value = v; return o; })); if (opts.some(o => o[0] === keep)) f.value = keep;
    drawTable();
  }

  function cell(tr, content) { const td = el("td"); if (content instanceof Node) td.append(content); else td.textContent = content; tr.append(td); return td; }
  function tag(text, cls) { return el("span", "tag " + cls, text); }
  const payRows = () => { const q = $("#q").value.trim().toLowerCase(), flt = $("#flt").value; return pays.items.filter(c => (flt === "all" || c.status === flt) && (!q || (dec(c.name) + " " + dec(c.uid) + " " + c.utr + " " + c.user).toLowerCase().includes(q))); };
  const userRows = () => { const q = $("#q").value.trim().toLowerCase(), flt = $("#flt").value; return users.items.filter(u => (flt === "all" || (flt === "premium" && u.premium) || (flt === "online" && u.online) || (flt === "free" && !u.premium)) && (!q || (dec(u.name) + " " + dec(u.id) + " " + u.key).toLowerCase().includes(q))); };

  function drawTable() {
    const th = $("#th"), tb = $("#tb"), now = sum.now; tb.replaceChildren(); th.replaceChildren();
    const head = cols => { const tr = el("tr"); cols.forEach(c => tr.append(el("th", "", c))); th.append(tr); };
    let rows = 0;
    if (tab === "pay") {
      head(["Time", "Name", "Email / phone", "UTR", "Amount", "Status", "Action"]);
      payRows().forEach(c => {
        rows++; const tr = el("tr");
        cell(tr, when(c.at)); cell(tr, (dec(c.name) || "-") + (c.userExists === false ? " (deleted)" : "")); cell(tr, dec(c.uid) || c.user); cell(tr, el("span", "mono", c.utr)); cell(tr, "₹" + c.amount);
        const st = cell(tr, tag(c.status === "pending" ? "Pending" : c.status === "approved" ? "Approved" : "Rejected", c.status === "pending" ? "warn" : c.status === "approved" ? "ok" : "bad"));
        if (c.status === "approved") st.append(el("div", "mute", (c.by === "auto" ? "auto-verified" : "by admin") + " · until " + when(c.until)));
        const a = el("div", "act");
        if (c.status !== "approved" && c.userExists !== false) { const b = el("button", "btn ok sm", c.status === "rejected" ? "Approve anyway" : "Approve"); b.onclick = () => approve(c); a.append(b); }
        if (c.status === "pending") { const b = el("button", "btn bad sm", "Reject"); b.onclick = () => reject(c); a.append(b); }
        cell(tr, a); tb.append(tr);
      });
    } else {
      head(["User", "Email / phone", "Joined", "Last seen", "Recipes", "Devices", "Plan", "Action"]);
      userRows().forEach(u => {
        rows++; const tr = el("tr"), prem = u.premium;
        const n = el("span"); n.append(el("span", "dot" + (u.online ? " on" : "")), document.createTextNode(dec(u.name) || "-")); cell(tr, n);
        cell(tr, dec(u.id) || u.key); cell(tr, when(u.joined)); cell(tr, u.online ? "online now" : ago(u.lastSeen, now));
        const rc = cell(tr, prem ? String(u.used) : u.used + " / " + FREE_LIMIT); rc.append(el("div", "mute", "follows " + u.following)); if (u.stored != null) rc.append(el("div", "mute", "stored " + u.stored));
        cell(tr, u.devices);
        const p = cell(tr, tag(prem ? "Premium" : "Free", prem ? "ok" : "mute")); if (prem) p.append(el("div", "mute", "until " + when(u.premiumUntil))); else if (u.revoked) p.append(el("div", "mute", "revoked"));
        if (u.paid) p.append(el("div", "mute", "paid ₹" + u.paid));
        const a = el("div", "act"), g = el("button", "btn sm", prem ? "Extend" : "Grant Premium"); g.onclick = () => grantUser(u); a.append(g);
        if (prem) { const r = el("button", "btn sec sm", "Revoke"); r.onclick = () => revoke(u); a.append(r); }
        const pw = el("button", "btn sec sm", "Reset password"); pw.onclick = () => resetPw(u); a.append(pw);
        const del = el("button", "btn bad sm", "Delete"); del.onclick = () => delUser(u); a.append(del);
        cell(tr, a); tb.append(tr);
      });
    }
    const e = $("#empty"); e.hidden = rows > 0; e.textContent = tab === "pay" ? "No payments here yet. When a user submits a UTR it appears here." : "No users match.";
  }

  const csvCell = v => { let s = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const iso = t => t ? new Date(t).toISOString() : "";
  function exportCsv() {
    if (!sum) return;
    const rows = tab === "pay"
      ? [["Time", "Name", "Email/phone", "UTR", "Amount", "Status", "Decided by", "Premium until"], ...payRows().map(c => [iso(c.at), dec(c.name), dec(c.uid) || c.user, c.utr, c.amount, c.status, c.by || "", iso(c.until)])]
      : [["Name", "Email/phone", "Joined", "Last seen", "Recipes used", "Recipes stored", "Following", "Devices", "Plan", "Premium until", "Total paid"], ...userRows().map(u => [dec(u.name), dec(u.id) || u.key, iso(u.joined), iso(u.lastSeen), u.used, u.stored == null ? "" : u.stored, u.following, u.devices, u.premium ? "Premium" : "Free", iso(u.premium ? u.premiumUntil : 0), u.paid])];
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map(r => r.map(csvCell).join(",")).join("\r\n")], { type: "text/csv" }));
    a.download = "moodiefoodie-" + (tab === "pay" ? "payments" : "users") + "-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function ask({ title, desc, days, utr, ok, cls, reveal }) {
    return new Promise(res => {
      const d = $("#dlg"); $("#dt").textContent = title; $("#dd").textContent = desc; $("#derr").textContent = ""; $("#dres").hidden = !reveal; $("#dres").textContent = reveal || "";
      $("#dday").previousElementSibling.hidden = $("#dday").hidden = !days; $("#dutrw").hidden = !utr; $("#dutr").value = "";
      const b = $("#dok"); b.textContent = ok; b.className = "btn " + cls;
      const done = v => { d.close(); $("#df").onsubmit = null; $("#dcancel").onclick = null; d.oncancel = null; res(v); };
      $("#df").onsubmit = e => { e.preventDefault(); const u = $("#dutr").value.trim(); if (utr && u && !/^\d{12}$/.test(u)) { $("#derr").textContent = "UTR must be exactly 12 digits."; return; } done({ days: Number($("#dday").value) || 30, utr: u }); };
      $("#dcancel").onclick = () => done(null); d.oncancel = () => done(null);
      d.showModal();
    });
  }
  async function act(fn) { try { await fn(); loading = false; await load(); } catch (e) { alert(e.message); } }
  const who = u => dec(u.name) || dec(u.id);

  const approve = c => ask({ title: "Approve payment", desc: dec(c.name) + " · UTR " + c.utr + " · ₹" + c.amount + ". Premium switches on in their app within about 15 seconds.", days: true, ok: "Approve", cls: "ok" })
    .then(v => v && act(() => api("POST", "/api/claims/" + encodeURIComponent(c.utr) + "/approve", { days: v.days })));
  const reject = c => ask({ title: "Reject payment?", desc: "UTR " + c.utr + " from " + dec(c.name) + ". The user is told it could not be confirmed.", ok: "Reject", cls: "bad" })
    .then(v => v && act(() => api("POST", "/api/claims/" + encodeURIComponent(c.utr) + "/reject")));
  const grantUser = u => ask({ title: "Give Premium to " + who(u), desc: "Use this when a user paid but has no pending payment in the list.", days: true, utr: true, ok: "Give Premium", cls: "ok" })
    .then(v => v && act(() => api("POST", "/api/users/grant", { key: u.key, days: v.days, utr: v.utr || undefined })));
  const revoke = u => ask({ title: "Revoke Premium?", desc: who(u) + " goes back to the free plan the next time their app checks in.", ok: "Revoke", cls: "bad" })
    .then(v => v && act(() => api("POST", "/api/users/revoke", { key: u.key })));
  const resetPw = u => ask({ title: "Reset password?", desc: "Creates a new random password for " + who(u) + " and logs them out on all devices. They can change it afterwards from the Me tab.", ok: "Create new password", cls: "ok" })
    .then(v => v && act(async () => { const r = await api("POST", "/api/users/reset-password", { key: u.key });
      await ask({ title: "New password ready", desc: "Send this to " + who(u) + " now. It is shown only once.", reveal: r.temp, ok: "Done", cls: "ok" }); }));
  const delUser = u => ask({ title: "Delete this user?", desc: who(u) + " and their login will be removed permanently. Their payment records are kept.", ok: "Delete user", cls: "bad" })
    .then(v => v && act(() => api("POST", "/api/users/delete", { key: u.key })));

  start();
})();
