"use strict";
(function () {
  const $ = (id) => document.getElementById(id);
  const LS = window.localStorage;
  const ROOT = document.documentElement;
  const TABS = [["dash", "Dashboard", "▥"], ["tasks", "Tasks", "▤"], ["activity", "Activity", "⚙"], ["events", "Events", "◔"], ["notify", "Notify", "✉"]];
  const STEPS = ["Init", "Design", "Artifact", "Checks", "Rollouts", "Trial QA", "Submit"];
  const STEP_KEYS = ["init", "design", "artifact", "checks", "rollouts", "trialqa", "submit"];
  const S = { data: null, fixture: false, tab: (LS.getItem("oly.tab") === "stats" ? "dash" : LS.getItem("oly.tab")) || "dash", nearOpen: LS.getItem("oly.nearList") !== "0", presOpen: LS.getItem("oly.pres") === "1", filter: "all", open: new Set(), exp: new Set(), chk: null, allChk: false, hostFlash: false, loading: false, scrollTo: null, src: null, blob: null, key: null };

  /* ---------- theme ---------- */
  function applyTheme(t) { if (t === "light" || t === "dark") ROOT.dataset.theme = t; else delete ROOT.dataset.theme; document.querySelectorAll("[data-th]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.th === (t || "auto")))); }
  applyTheme(LS.getItem("oly.theme") || "auto");

  /* ---------- helpers ---------- */
  function h(tag, a, ...kids) {
    const e = document.createElement(tag);
    if (a) for (const k in a) {
      const v = a[k];
      if (k.startsWith("aria-") && typeof v === "boolean") { e.setAttribute(k, String(v)); continue; }
      if (v == null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    const ap = Element.prototype.append;
    const add = (list) => { for (const c of list.flat(Infinity)) if (c != null && c !== false) ap.call(e, c.nodeType ? c : document.createTextNode(String(c))); };
    add(kids);
    e.append = (...x) => add(x); // arrays of nodes are appended, never stringified
    return e;
  }
  const num = (v, d = 0) => (v == null ? "–" : Number(v).toFixed(d));
  const trim0 = (s) => s.replace(/\.0$/, "");
  function dur(min) {
    if (min == null) return "–";
    if (min < 1) return Math.round(min * 60) + " s";
    if (min < 90) return Math.round(min) + " m";
    if (min < 2880) return trim0((min / 60).toFixed(1)) + " h";
    return trim0((min / 1440).toFixed(1)) + " d";
  }
  const dc = (min) => (min == null ? "–" : dur(min).replace(" ", ""));
  const ageMin = (iso) => (iso ? Math.max(0, (Date.now() - Date.parse(iso)) / 60000) : null);
  const age = (iso) => (iso ? dc(ageMin(iso)) : "–");
  const ago = (iso) => (iso ? dur(ageMin(iso)) + " ago" : "–");
  const minAgo = (iso) => (iso ? Math.round(ageMin(iso)) : null);
  const short = (r) => (r || "").split("/").pop();
  const sevOf = (s) => (s === "crit" ? "crit" : s === "warn" ? "warn" : "info");
  const empty = (t) => h("div", { class: "empty" }, t);
  const card = (title, ...k) => h("section", { class: "card" }, title && h("h2", null, title), k);
  const badge = (t, c) => h("span", { class: "badge " + (c || "") }, t);
  const pct = (r) => (r == null ? "–" : Math.round(r * 100) + "%");
  const toggle = (set, k) => { set.has(k) ? set.delete(k) : set.add(k); renderMain(); };
  const mini = (v, l, c) => h("div", { class: "mini " + (c || "") }, h("b", null, v), h("span", null, l));
  const mini2 = (v, l, sub, c) => h("div", { class: "mini " + (c || "") }, h("div", { class: "mrow" }, h("b", null, v), h("span", null, l)), h("span", { class: "sub" }, sub));
  function sevLevel(v, warn, crit, inv) { const x = inv ? -v : v, w = inv ? -warn : warn, c = inv ? -crit : crit; return x >= c ? "crit" : x >= w ? "warn" : ""; }
  const clock = () => h("span", { class: "ico", "aria-hidden": "true" }, sv("svg", { viewBox: "0 0 12 12", class: "ico" }, sv("circle", { cx: 6, cy: 6, r: 4.8, fill: "none", stroke: "currentColor", "stroke-width": 1.3 }), sv("path", { d: "M6 3.4V6l1.8 1.1", fill: "none", stroke: "currentColor", "stroke-width": 1.3, "stroke-linecap": "round" })));
  const stripSlug = (text, slug) => (slug ? String(text).replace(new RegExp("^" + slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[\\s:,-]*", "i"), "") || text : text);
  function cleanMsg(s) {
    s = String(s || "");
    const m = s.match(/"(?:error|message|msg)"\s*:\s*"((?:[^"\\]|\\.)*)/);
    if (m) s = m[1];
    return s.replace(/^\s*\[[^\]]*\]\s*/, "").replace(/^["'{\s]+|["'}\s,]+$/g, "").replace(/\\"/g, '"').replace(/\\n/g, " ").replace(/\s+/g, " ");
  }
  const slugBtn = (s) => (s ? h("button", { class: "slugchip", onclick: () => jumpTo(s), "aria-label": "Go to task " + s }, s) : null);
  function jumpTo(slug) { S.filter = "all"; S.open.add(slug); S.scrollTo = "task-" + slug; setTab("tasks"); }

  /* one-line row: lead, slug chip, ellipsised text (tap to expand), right text */
  function ol(key, lead, slug, text, right) {
    const open = S.exp.has(key);
    return h("div", { class: "ol" + (open ? " open" : "") }, lead, slugBtn(slug),
      h("button", { class: "olt", "aria-expanded": open, onclick: () => toggle(S.exp, key) }, h("span", { class: "tx" }, text), h("span", { class: "rt" }, right)));
  }
  function more(list, max, key, render) {
    const all = S.exp.has(key), shown = all ? list : list.slice(0, max);
    return [shown.map(render), list.length > max ? h("button", { class: "linkbtn", onclick: () => toggle(S.exp, key) }, all ? "show fewer" : "show all (" + list.length + ")") : null];
  }

  /* ---------- data ---------- */
  function rebase(o, off) {
    if (typeof o === "string") return /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(o) ? new Date(Date.parse(o) + off).toISOString().replace(/\.\d+Z/, "Z") : o;
    if (Array.isArray(o)) return o.map((x) => rebase(x, off));
    if (o && typeof o === "object") { const r = {}; for (const k in o) r[k] = rebase(o[k], off); return r; }
    return o;
  }
  async function getJSON(url) {
    const r = await fetch(url + "?t=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error(r.status);
    return r.json();
  }
  /* encrypted blob: PBKDF2-SHA256 -> AES-256-GCM -> gzip -> JSON */
  const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const toB64 = (u8) => btoa(String.fromCharCode(...u8));
  const KEY_ID = "oly.key";
  function cachedKey(salt) {
    for (const st of [LS, window.sessionStorage]) { try { const o = JSON.parse(st.getItem(KEY_ID) || "null"); if (o && o.salt === salt) return o.k; } catch (e) { /* ignore */ } }
    return null;
  }
  function dropKey() { LS.removeItem(KEY_ID); window.sessionStorage.removeItem(KEY_ID); S.key = null; }
  async function deriveRaw(pass, blob) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveBits"]);
    return toB64(new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: fromB64(blob.salt), iterations: blob.iter, hash: "SHA-256" }, base, 256)));
  }
  async function decryptBlob(blob, rawB64) {
    const key = await crypto.subtle.importKey("raw", fromB64(rawB64), "AES-GCM", false, ["decrypt"]);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(blob.iv) }, key, fromB64(blob.ct));
    let stream = new Blob([pt]).stream();
    if (blob.gz) stream = stream.pipeThrough(new DecompressionStream("gzip"));
    return JSON.parse(await new Response(stream).text());
  }
  async function fetchData() {
    let blob = null;
    try { blob = await getJSON("data/status.enc.json"); } catch (e) { /* not published here */ }
    if (blob && blob.ct) {
      S.blob = blob;
      const raw = S.key && S.key.salt === blob.salt ? S.key.k : cachedKey(blob.salt);
      if (!raw) return { need: true };
      try { const data = await decryptBlob(blob, raw); S.key = { salt: blob.salt, k: raw }; return { data, src: "enc" }; }
      catch (e) { dropKey(); return { need: true, stale: true }; }
    }
    try { return { data: await getJSON("data/status.json"), src: "local" }; } catch (e) { /* fall through to fixture */ }
    const f = await getJSON("data/fixture.json");
    return { data: rebase(f, Date.now() - Date.parse(f.generatedAt) - 40000), src: "fixture" }; // fixture looks 40 s old
  }
  function showGate(msg) {
    $("app").hidden = true; $("gate").hidden = false;
    const e = $("gate-err"); e.textContent = msg || ""; e.hidden = !msg;
    $("pass").focus();
  }
  let toastTimer = 0;
  function toast(msg, cls) {
    const t = $("toast"); t.textContent = msg; t.className = "toast" + (cls ? " " + cls : ""); t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3000);
  }
  const hms = (iso) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  async function load(manual) {
    S.loading = true; $("refresh").classList.add("spin");
    const t0 = Date.now(), prevGen = S.data ? S.data.generatedAt : null;
    let res = null, err = null;
    try { res = await fetchData(); } catch (e) { err = e; }
    const left = 500 - (Date.now() - t0);
    if (left > 0) await new Promise((r) => setTimeout(r, left));
    S.loading = false; $("refresh").classList.remove("spin");
    if (err || !res) { S.lastErr = Date.now(); if (manual || !S.data) toast("Refresh failed · showing the last data", "bad"); tick(); return; }
    if (res.need) { S.data = null; showGate(res.stale ? "Saved key no longer works. Enter the passphrase again." : ""); return; }
    S.lastCheck = Date.now(); S.lastErr = 0;
    const changed = res.data.generatedAt !== prevGen;
    S.data = res.data; S.src = res.src; showApp();
    if (manual) {
      if (changed) toast("Updated · data from " + hms(res.data.generatedAt), "good");
      else toast("Up to date · new data about every minute");
    }
    if (changed && prevGen) { const u = $("upd"); u.classList.add("fresh"); setTimeout(() => u.classList.remove("fresh"), 1500); }
  }
  async function unlock(pass, remember) {
    if (!S.blob) throw new Error("no blob");
    const raw = await deriveRaw(pass, S.blob);
    const data = await decryptBlob(S.blob, raw); // throws on a wrong passphrase
    (remember ? LS : window.sessionStorage).setItem(KEY_ID, JSON.stringify({ salt: S.blob.salt, k: raw }));
    S.key = { salt: S.blob.salt, k: raw }; S.data = data; S.src = "enc";
    showApp();
  }
  const ALIAS = { stats: "dash" };
  function applyHash() {
    const m = new URLSearchParams(location.hash.replace(/^#/, "")), slug = m.get("task"), tk = ALIAS[m.get("tab")] || m.get("tab");
    if (!slug && !tk) return;
    history.replaceState(null, "", location.pathname + location.search);
    if (slug) { S.filter = "all"; S.open.add(slug); S.scrollTo = "task-" + slug; setTab("tasks"); }
    else if (TABS.some((t) => t[0] === tk)) setTab(tk);
  }

  /* ---------- chrome ---------- */
  function tick() {
    if (!S.data) return;
    const el = $("upd");
    const sec = Math.max(0, (Date.now() - Date.parse(S.data.generatedAt)) / 1000);
    el.textContent = sec < 60 ? Math.round(sec) + "s" : dur(sec / 60);
    el.setAttribute("aria-label", "data updated " + el.textContent + " ago");
    el.className = "upd" + (sec > 900 ? " red" : sec > 300 ? " amber" : "") + (el.classList.contains("fresh") ? " fresh" : "") + (S.lastErr ? " err" : "");
    const chk = S.lastCheck ? Math.round((Date.now() - S.lastCheck) / 1000) : null;
    el.title = "data generated " + hms(S.data.generatedAt) + " on the box" + (chk != null ? " · checked " + chk + " s ago" : "") + (S.lastErr ? " · last check FAILED" : "") + " · auto-check every 60 s while open";
  }
  function renderTop() {
    const d = S.data, q = d.quest, ho = d.host, acc = d.throughput && d.throughput.today ? d.throughput.today.accepted : null;
    const bg = $("fixture");
    bg.hidden = S.src === "enc"; bg.textContent = S.src === "fixture" ? "FIXTURE DATA" : "local"; bg.className = "badge " + (S.src === "fixture" ? "fixture" : "info");
    const p = $("pills"); p.textContent = "";
    p.append(
      h("span", { class: "pill", title: "Quest " + q.state }, h("span", { class: "dot " + q.state }), q.state),
      h("span", { class: "pill", title: "Active slots / target" }, q.slots.active + "/" + (q.slots.target ?? "?")),
      acc != null ? h("span", { class: "pill ok", title: "Accepted today" }, "✓" + acc) : null,
      h("span", { class: "pill", title: "Runway (hours of ready forks)" }, (q.runwayHours != null ? Math.round(q.runwayHours) + "h" : "–") + " rw"),
      h("button", { class: "pill", title: "Host " + ho.level, "aria-label": "Host health " + ho.level + ", open machine details", onclick: () => { S.hostFlash = true; S.scrollTo = "machine"; setTab("dash"); } }, h("span", { class: "dot " + ho.level }), "host"));
    tick();
  }
  function renderTabs() {
    const n = S.data.attention.length;
    const nav = $("tabs"); nav.textContent = ""; nav.setAttribute("role", "tablist");
    for (const [k, l, ic] of TABS) {
      nav.append(h("button", { class: "tab", role: "tab", "aria-selected": S.tab === k, id: "tab-" + k, onclick: () => setTab(k) },
        h("i", { "aria-hidden": "true" }, ic), l, k === "tasks" && n ? h("span", { class: "n", "aria-label": n + " need attention" }, n) : null));
    }
  }
  function setTab(k) { S.tab = k; LS.setItem("oly.tab", k); renderTabs(); renderMain(true); }
  function render() { if (!S.data) return; if (!TABS.some((t) => t[0] === S.tab)) S.tab = "dash"; renderTop(); renderTabs(); renderMain(); }
  function renderMain(fresh) {
    const m = $("main"), y = window.scrollY; m.textContent = "";
    m.setAttribute("role", "tabpanel"); m.setAttribute("aria-labelledby", "tab-" + S.tab);
    m.append(({ tasks: vTasks, dash: vStats, activity: vActivity, events: vEvents, notify: vNotify })[S.tab]());
    window.scrollTo(0, fresh ? 0 : y);
    if (S.scrollTo) {
      const e = $(S.scrollTo); S.scrollTo = null;
      if (e) { e.scrollIntoView({ block: "start" }); if (S.hostFlash) { e.classList.add("flash"); S.hostFlash = false; } }
    }
  }

  /* ---------- tasks ---------- */
  const nearSubmit = (t) => !!t.near; // in range and in review, or a vetted regrade owed (near_of, regrade_of in snapshot.py)
  // Stuck = health.sh's stall rule: no task-dir change and no gauntlet heartbeat for 90 min. A red gate or a stopped
  // driver alone is normal iteration (the agent is rewriting bytes between gauntlet runs), so neither counts.
  const STUCK_MIN = 90;
  const stuck = (t) => t.lastProgressMin != null && t.lastProgressMin >= STUCK_MIN;
  const RED_SHORT = { descriptionQuality: "DQ", solutionQuality: "SQ", verifyFairness: "VF", verifyFlakiness: "VFlk", verifySolution: "VSol", verifyTests: "VT", rewardHacking: "RH", trialQa: "TQA", taskQuality: "TQ", scopeGate: "scope", prechecks: "prechecks", build: "build", PlatformRuns: "cohort" };
  const redShort = (r) => { const n = String(r).replace(/^Platform:/, "").split(/[\s:(]/)[0]; return RED_SHORT[n] || n.slice(0, 10); };
  const FILTERS = [["all", "All", () => true], ["near", "Near submit", nearSubmit], ["setback", "Setback", (t) => !!t.setback], ["stuck", "Stuck", stuck], ["exp", "Experiments", (t) => t.flags.includes("experiment")]];
  function attAge(a) { return a.ageDays != null ? a.ageDays : a.at ? ageMin(a.at) / 1440 : null; }
  function needRow(a, i, old) {
    const key = "n" + i + a.title, open = S.exp.has(key), ag = attAge(a);
    const row = h("div", { class: "need-i" + (old ? " old" : "") },
      h("button", { class: "nrow", "aria-expanded": open, onclick: () => toggle(S.exp, key) },
        h("span", { class: "dot " + a.severity, "aria-label": a.severity }), a.slug ? h("b", null, a.slug) : null, h("span", { class: "tx" }, a.title), h("span", { class: "rt" }, ag != null ? dc(ag * 1440) : "")));
    if (open) row.append(h("div", { class: "ndet" }, h("p", null, a.detail), a.command && cmdBox(a.command)));
    return row;
  }
  function vTasks() {
    const d = S.data, root = h("div");
    if (d.attention.length) {
      const fresh = [], older = [];
      d.attention.forEach((a, i) => { const ag = attAge(a); (ag != null && ag > 3 ? older : fresh).push([a, i]); });
      const sevs = fresh.map((x) => x[0].severity);
      const c = h("section", { class: "card need " + (sevs.includes("crit") ? "crit" : sevs.includes("warn") ? "warn" : "info"), "aria-label": "Needs you" }, h("h2", null, "Needs you (" + d.attention.length + ")"));
      fresh.forEach(([a, i]) => c.append(needRow(a, i, false)));
      if (older.length) { c.append(h("div", { class: "sub-h" }, "older (" + older.length + ")")); older.forEach(([a, i]) => c.append(needRow(a, i, true))); }
      root.append(c);
    }
    const chips = h("div", { class: "chips", role: "group", "aria-label": "Filter tasks" });
    for (const [k, l, f] of FILTERS) chips.append(h("button", { class: "chip", "aria-pressed": S.filter === k, onclick: () => { S.filter = k; renderMain(); } }, l + " " + d.tasks.filter(f).length));
    root.append(chips);
    const f = FILTERS.find((x) => x[0] === S.filter)[2];
    const list = d.tasks.filter(f);
    if (!list.length) root.append(empty("No tasks match this filter."));
    else root.append(h("div", { class: "tasklist" }, list.map(taskRow)));
    return root;
  }
  function cmdBox(c) {
    const b = h("button", { "aria-label": "Copy command", onclick: async () => {
      try { await navigator.clipboard.writeText(c); } catch (e) {
        const ta = h("textarea", { style: "position:fixed;opacity:0" }); ta.value = c; document.body.append(ta); ta.select(); try { document.execCommand("copy"); } catch (_) {} ta.remove();
      }
      b.textContent = "Copied"; setTimeout(() => (b.textContent = "Copy"), 1500);
    } }, "Copy");
    return h("div", { class: "cmd" }, h("code", null, c), b);
  }
  function position(t) {
    if (t.near) return t.near.reason;
    if (t.setback && t.stepIndex === 5) return "in Trial QA, out of range: " + t.setback.label.replace(/^cohort ✗ /, "").replace("orion-too-easy", "too easy").replace(/^fair$/, "a test flagged unfair") + (t.cohort ? " · " + t.cohort.label : "");
    if (t.setback) return t.setback.label;
    if (t.stepIndex === 6) return "Submit";
    if ((t.stepIndex === 4 || t.stepIndex === 5) && t.cohort && t.cohort.label) return t.cohort.label;
    if (t.currentGateShort) return t.currentGateShort + (t.driver.currentGateMin != null ? " " + dc(t.driver.currentGateMin) : "");
    return t.stepLabel;
  }
  function taskRow(t) {
    const open = S.open.has(t.slug), fl = t.flags, bd = [];
    if (t.setback) bd.push(badge(t.setback.kind === "tqa-failed" ? "TQA failed" : "cohort stopped", "red"));
    else if (t.reds) { const rs = [...new Set(t.redText.map(redShort))]; bd.push(badge("✗ " + rs.slice(0, 2).join(" ") + (rs.length > 2 ? " +" + (rs.length - 2) : ""), "red")); }
    if (stuck(t)) bd.push(badge("stuck " + dc(t.lastProgressMin), "red"));
    if (fl.includes("experiment")) bd.push(badge("exp", "info"));
    if (fl.includes("plateau-warn")) bd.push(badge("plateau", "warn"));
    if (fl.includes("plateau-stop")) bd.push(badge("plat stop", "red"));
    if (fl.includes("bet")) bd.push(badge("bet", "info"));
    const steps = h("div", { class: "steps", "aria-hidden": "true" }, STEPS.map((_, i) => h("i", { class: i < t.stepIndex ? "on" : i === t.stepIndex ? "on cur" : "" })));
    const tk = t.tokens || {}, v = tk.sinceClimb, stop = tk.stop || 1200, warn = tk.warn || 800;
    const meter = v != null ? h("i", { class: "pm " + (v >= stop ? "crit" : v >= warn ? "warn" : ""), style: "width:" + Math.min(100, (v / stop) * 100) + "%", title: "tokens since climb " + v + " (warn " + warn + ", stop " + stop + ")" }) : null;
    const since = t.lastProgressMin == null ? "–" : dc(t.lastProgressMin);
    const head = h("button", { class: "thead", "aria-expanded": open, "aria-label": t.slug + " " + t.repo + ", " + position(t) + ", last progress " + since + " ago, " + (open ? "collapse" : "expand") },
      h("div", { class: "t1" }, t.problemId
        ? h("span", { class: "slug ext", role: "link", tabindex: "0", title: "Open submission on shipd.ai (new tab)", "aria-label": "Open " + t.slug + " submission on shipd.ai in a new tab",
            onclick: (e) => { e.stopPropagation(); openSub(t); }, onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); openSub(t); } } }, t.slug, h("span", { class: "extic", "aria-hidden": "true" }, "↗"))
        : h("span", { class: "slug" }, t.slug), h("span", { class: "repo" }, short(t.repo))),
      steps,
      h("div", { class: "t3" }, h("span", { class: "lbl" }, position(t)), h("span", { title: "time since last progress", "aria-label": "since last progress " + since }, clock(), since)),
      h("div", { class: "bdg" }, h("span", { class: "bl" }, bd), h("span", { class: "tage", title: "task age" }, t.ageHours != null ? dc(t.ageHours * 60) : "")),
      meter);
    const el = h("article", { class: "task" + (open ? " open" : "") + (t.stale ? " stale" : "") + (t.setback ? " setback" : ""), id: "task-" + t.slug, onclick: (e) => { if (!e.target.closest(".tdet")) toggle(S.open, t.slug); } }, head);
    if (open) el.append(taskDetail(t));
    return el;
  }
  const subUrl = (t) => "https://shipd.ai/quests/olympus/challenges/" + encodeURIComponent(t.problemId);
  const openSub = (t) => window.open(subUrl(t), "_blank", "noopener");
  const act = (t) => { const n = t.subagents.filter((s) => s.active).length; return n + " agent" + (n === 1 ? "" : "s") + " active · " + t.containers.length + " ctr"; };
  function taskDetail(t) {
    const d = h("div", { class: "tdet" }), dr = t.driver;
    d.append(h("dl", { class: "kv", style: "margin:8px 0 0" },
      h("dt", null, "Repo"), h("dd", null, t.repo), h("dt", null, "Fork"), h("dd", { class: "mono" }, t.fork || "–"),
      t.problemId ? h("dt", null, "Submission") : null,
      t.problemId ? h("dd", null, h("a", { href: subUrl(t), target: "_blank", rel: "noopener", onclick: (e) => e.stopPropagation() }, "Open on shipd.ai ↗")) : null,
      h("dt", null, "Age"), h("dd", null, t.ageHours != null ? dur(t.ageHours * 60) : "–"),
      h("dt", null, "Last progress"), h("dd", null, t.lastProgressMin == null ? "–" : dur(t.lastProgressMin) + " ago"),
      h("dt", null, "Activity"), h("dd", null, act(t)),
      t.cohort && t.cohort.label ? [h("dt", null, "Cohort"), h("dd", null, t.cohort.label)] : null,
      h("dt", null, "Session"), h("dd", null, t.session.status + (t.session.uptimeMin != null ? " · up " + dc(t.session.uptimeMin) : "")),
      h("dt", null, "Driver"), h("dd", null, dr.running ? "pid " + dr.pid + " · hb " + dur(dr.heartbeatAgeMin) : "not running"),
      h("dt", null, "Current gate"), h("dd", null, dr.currentGate ? dr.currentGate + " · " + dur(dr.currentGateMin) : "–"),
      h("dt", null, "CPU / mem"), h("dd", null, t.usage ? num((t.usage.cpuPct || 0) / 100, 1) + " cores · " + num((t.usage.memMb || 0) / 1024, 1) + " GB" : "–")));
    if (t.redText.length) { d.append(h("h3", null, "Red gates")); t.redText.forEach((r) => d.append(h("div", { class: "redtxt" }, r))); }
    if (t.advice) d.append(h("h3", null, "Advice"), h("div", { class: "advice" }, t.advice));
    d.append(h("h3", null, "Gates"));
    d.append(t.gates.length ? t.gates.map((g) => h("div", { class: "row" }, h("span", { class: "l" }, g.gate, g.wave ? h("span", { class: "muted" }, " · w" + g.wave) : null), h("span", null, h("span", { class: "st " + g.state }, g.state), g.elapsedS != null ? h("span", { class: "muted" }, " " + dur(g.elapsedS / 60)) : null))) : empty("No gates yet."));
    d.append(h("h3", null, "Last events"));
    const shortPath = (s) => String(s).replace(/\/home\/[^\s/]+\/[^\s]*?Olympus\//g, "").replace(/(?:\S*\/)?corpus\/evidence\/(\S+)/g, (m, rest) => "evidence/…" + rest.slice(-12));
    d.append(t.events.length ? t.events.slice(0, 5).map((e, i) => { const k = "ev" + t.slug + i + e.at, o = S.exp.has(k);
      return h("div", { class: "row", style: "align-items:flex-start" }, h("button", { class: "evt" + (o ? " open" : ""), "aria-expanded": o, onclick: () => toggle(S.exp, k) }, h("span", { class: "ec" }, h("span", { class: "muted" }, e.kind + " · "), shortPath(e.text))), h("span", { class: "muted" }, ago(e.at))); }) : empty("No events."));
    d.append(h("h3", null, "Subagents"));
    const subRow = (s) => h("div", { class: "row" }, h("span", { class: "l" }, h("span", { class: "dot " + (s.active ? "ok" : "") }), " ", s.name, h("span", { class: "muted" }, " · " + s.role)), h("span", null, dur(s.runningMin)));
    const fin = t.subagents.filter((s) => !s.active), fk = "fin" + t.slug, showFin = S.exp.has(fk);
    d.append(t.subagents.length ? [t.subagents.filter((s) => s.active).map(subRow), fin.length ? [h("button", { class: "linkbtn", "aria-expanded": showFin, onclick: () => toggle(S.exp, fk) }, showFin ? "hide finished" : "+" + fin.length + " finished"), showFin ? fin.map(subRow) : null] : null] : empty("No subagents."));
    d.append(h("h3", null, "Containers"));
    d.append(t.containers.length ? t.containers.map((c) => h("div", { class: "row" }, h("span", { class: "l mono" }, c.name), h("span", { class: "muted" }, c.role + " · " + c.status))) : empty("No containers."));
    const tk = t.tokens || {}, v = tk.sinceClimb;
    d.append(h("h3", null, "Tokens since climb"));
    if (v == null) d.append(empty("Unknown."));
    else {
      const cls = v >= tk.stop ? "crit" : v >= tk.warn ? "warn" : "";
      d.append(h("div", { class: "bar", role: "img", "aria-label": v + " of " + tk.stop }, h("i", { class: cls, style: "width:" + Math.min(100, (v / tk.stop) * 100) + "%" })),
        h("div", { class: "t3", style: "margin-top:4px" }, h("span", null, v + " t"), h("span", null, "warn " + tk.warn + " · stop " + tk.stop)));
    }
    return d;
  }

  /* ---------- stats ---------- */
  const NS = "http://www.w3.org/2000/svg";
  function sv(tag, a, ...k) { const e = document.createElementNS(NS, tag); for (const x in a) e.setAttribute(x, a[x]); k.forEach((c) => e.append(c.nodeType ? c : document.createTextNode(c))); return e; }
  const CAUSE_COL = { LEN: "#f59e0b", PASS: "#6366f1", FAIR: "#ef4444", FORK: "#14b8a6", OVERLAP: "#ec4899", HARD: "#8b5e3c" };
  const EXTRA = ["#84cc16", "#a855f7", "#0ea5e9", "#f97316", "#64748b", "#e11d48"];
  function chart(days, stacked, hgt) {
    const W = 340, H = hgt || 140, pad = 16, bw = (W - 8) / days.length;
    const causes = [];
    if (stacked) days.forEach((d) => Object.keys(d.retiredByCause || {}).forEach((c) => !causes.includes(c) && causes.push(c)));
    let xi = 0; const extra = {};
    const col = (c) => CAUSE_COL[c] || extra[c] || (extra[c] = EXTRA[xi++ % EXTRA.length]);
    const tot = (d) => (stacked ? d.retired : d.accepted);
    const max = Math.max(1, ...days.map(tot));
    const svg = sv("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": stacked ? "Retired per day by cause" : "Accepted per day" });
    const hh = (H - pad - 14) / max;
    days.forEach((d, i) => {
      const x = 4 + i * bw, bwi = bw * 0.7, ox = x + bw * 0.15;
      if (stacked) {
        let y = H - pad; const sum = causes.reduce((a, c) => a + (d.retiredByCause[c] || 0), 0);
        causes.forEach((c) => { const v = d.retiredByCause[c] || 0; if (!v) return; const bh = v * hh; y -= bh; svg.append(sv("rect", { x: ox, y, width: bwi, height: bh, fill: col(c), rx: 1 })); });
        if (d.retired > sum) { const bh = (d.retired - sum) * hh; y -= bh; svg.append(sv("rect", { x: ox, y, width: bwi, height: bh, fill: "#9ca3af" })); }
      } else svg.append(sv("rect", { x: ox, y: H - pad - d.accepted * hh, width: bwi, height: Math.max(0, d.accepted * hh), fill: "#22c55e", rx: 2 }));
      svg.append(sv("text", { x: x + bw / 2, y: H - pad - tot(d) * hh - 3, "text-anchor": "middle", class: "v" }, String(tot(d))));
      if (i % 2 === (days.length - 1) % 2) svg.append(sv("text", { x: x + bw / 2, y: H - 4, "text-anchor": "middle" }, d.date.slice(8)));
    });
    return [svg, stacked ? h("div", { class: "legend" }, causes.map((c) => h("span", null, h("i", { style: "background:" + col(c) }), c))) : null];
  }
  function rateTable(rows, key, label) {
    if (!rows.length) return empty("No data.");
    return h("table", null, h("thead", null, h("tr", null, h("th", null, label), h("th", null, "Acc"), h("th", null, "Ret"), h("th", null, "Rate"))),
      h("tbody", null, rows.map((r) => h("tr", null, h("td", null, r[key]), h("td", null, r.accepted), h("td", null, r.retired), h("td", { class: "nw" }, Math.round(r.rate * 100) + "%", h("span", { class: "rate", style: "width:" + Math.round(r.rate * 24) + "px" }))))));
  }
  const PAL = ["#6366f1", "#22c55e", "#f59e0b", "#ec4899", "#14b8a6", "#a855f7", "#9ca3af"];
  function stack(items, label) {
    const tot = items.reduce((a, i) => a + i[1], 0);
    if (!tot) return empty("None running.");
    const on = items.filter((i) => i[1]);
    return [h("div", { class: "sbar", role: "img", "aria-label": label }, on.map((i) => h("i", { style: "flex:" + i[1] + ";background:" + PAL[items.indexOf(i) % PAL.length] }, i[1]))),
      h("div", { class: "legend" }, on.map((i) => h("span", null, h("i", { style: "background:" + PAL[items.indexOf(i) % PAL.length] }), i[0] + " " + i[1])))];
  }
  const tot3 = (o) => o.pass + o.fail + o.error;
  const failRate = (o) => { const n = tot3(o); return n ? (o.fail + o.error) / n : null; };
  const pfe = (o) => o.pass + "/" + o.fail + "/" + o.error;

  const SHOWN = [["DQ", "DQ"], ["SQ", "SQ"], ["VFair", "VF"], ["VF", "VF"], ["TQA", "TQA"]];
  const dayRate = (o) => { const n = tot3(o); return n ? (o.fail + o.error) / n : null; };
  function spark(daily) {
    if (!daily || !daily.length) return null;
    const rs = daily.map(dayRate), mx = Math.max(0.25, ...rs.map((r) => r || 0)), n = rs.length;
    return sv("svg", { viewBox: "0 0 " + n * 5 + " 12", class: "spark", preserveAspectRatio: "none", "aria-hidden": "true" }, ...rs.map((r, i) => sv("rect", { x: i * 5 + 0.5, y: 12 - (r == null ? 0.5 : Math.max(0.8, (r / mx) * 12)), width: 4, height: r == null ? 0.5 : Math.max(0.8, (r / mx) * 12), fill: "currentColor", opacity: i === n - 1 ? 1 : 0.55 })));
  }
  function dayChart(daily) {
    if (!daily || !daily.length) return h("div", { class: "muted cap" }, "No daily data in this snapshot.");
    const rs = daily.map(dayRate), mx = Math.max(0.2, ...rs.map((r) => r || 0));
    return h("div", { class: "dchart", role: "img", "aria-label": "Daily fail rate, last 7 days" }, daily.map((d, i) => h("div", { class: "dc" },
      h("b", null, pct(rs[i])), h("div", { class: "dbar" }, h("i", { style: "height:" + (rs[i] == null ? 0 : Math.max(3, (rs[i] / mx) * 100)) + "%" })),
      h("span", null, new Date(d.date + "T12:00:00").toLocaleDateString([], { weekday: "narrow" })), h("small", null, (d.fail + d.error) + "/" + tot3(d)))));
  }
  function checkTiles(c) {
    const list = [];
    for (const [k, label] of SHOWN) { const x = c.byCheck.find((y) => y.short === k); if (x && !list.some((l) => l.label === label)) list.push({ x, label }); }
    const grid = h("div", { class: "cgrid", role: "group", "aria-label": "Platform checks, 24 h fail rate vs own 7 d baseline" }, list.map(({ x, label }) => {
      const n1 = tot3(x.d1), r1 = failRate(x.d1), r7 = failRate(x.d7), dev = r1 != null && r7 != null ? (r1 - r7) * 100 : 0;
      const cls = n1 < 3 ? "dim" : dev >= 30 ? "crit" : dev >= 15 ? "warn" : "";
      const arrow = n1 < 3 ? "" : dev >= 5 ? "↑" : dev <= -5 ? "↓" : "";
      const open = S.chk === label;
      return h("button", { class: "cc " + cls + (open ? " sel" : ""), "aria-pressed": open, "aria-expanded": open, title: x.check, "aria-label": label + " fail rate " + pct(r1) + " in 24 h, 7 d baseline " + pct(r7) + (arrow === "↑" ? ", worse" : arrow === "↓" ? ", better" : "") + ", show details", onclick: () => { S.chk = open ? null : label; renderMain(); } },
        h("div", { class: "ch" }, h("b", null, label), h("i", { class: "ar" }, arrow)), h("strong", null, pct(r1)), h("small", null, (x.d1.fail + x.d1.error) + "/" + n1), h("small", null, "7d " + pct(r7)), spark(x.daily));
    }));
    const out = [grid];
    const sel = list.find((l) => l.label === S.chk);
    if (sel) {
      const x = sel.x, fails = (x.recentFailures || (c.recentFailures || []).filter((f) => f.short === x.short)).slice(0, 5).map((f) => ({ ...f, short: sel.label }));
      out.push(h("div", { class: "cdet" }, h("div", { class: "row" }, h("b", null, sel.label + " · " + x.check), h("span", { class: "muted" }, "7 d daily fail %")),
        dayChart(x.daily),
        h("div", { class: "row" }, h("span", null, "24 h P/F/E"), h("span", null, pfe(x.d1), " · ", pct(failRate(x.d1)))), h("div", { class: "row" }, h("span", null, "7 d P/F/E"), h("span", null, pfe(x.d7), " · ", pct(failRate(x.d7)))),
        h("h3", { class: "sub-h" }, "last failures"),
        fails.length ? fails.map((f, i) => failRow(f, "cd" + i)) : h("div", { class: "muted cap" }, "No recent failures for " + sel.label + ".")));
    }
    out.push(h("div", { class: "cap" }, "24 h fail rate · colour = vs own 7 d baseline · updated " + dur(minAgo(c.updatedAt) ?? 0) + " ago · every " + (c.cadenceMin || 15) + " min"));
    return out;
  }
  function failRow(f, key) {
    const n = f.count || 1;
    return ol("f" + key + f.slug + f.short + f.at, badge(f.short + (n > 1 ? " ×" + n : ""), f.state === "ERROR" ? "warn" : "red"), f.slug, f.reason || f.state, age(f.at));
  }
  const fmtN = (n) => (n == null ? "–" : Math.round(n).toLocaleString("en-US"));
  function nearBlock(d) {
    const near = d.tasks.filter(nearSubmit), open = S.nearOpen;
    const head = h("div", { class: "dhead nhead" },
      near.length ? h("button", { class: "nbtn", "aria-expanded": open, onclick: () => { S.nearOpen = !S.nearOpen; LS.setItem("oly.nearList", S.nearOpen ? "1" : "0"); renderMain(); } },
        h("b", null, near.length), " near submit ", near.some((t) => t.near.strong) ? h("span", { class: "muted", title: "Trial QA already verified the solves: about 3 in 4 of these pass, against 1 in 4 first reviews" }, "· " + near.filter((t) => t.near.strong).length + " strong ") : null, open ? "▾" : "▸", !open ? h("span", { class: "nin" }, near.slice(0, 2).map((t) => t.slug).join(" · ")) : null) : h("span", { class: "muted" }, "nothing near submit"),
      open && near.length ? h("button", { class: "linkbtn", onclick: () => { S.filter = "near"; setTab("tasks"); } }, "all " + near.length + " →") : null);
    return h("div", { class: "dense near" }, head, open ? near.slice(0, 6).map((t) => h("div", { class: "nr" }, slugBtn(t.slug), h("span", { class: "rp why" }, t.near.reason),
      h("span", { class: "sn", title: t.near.stage === "regrade" ? "since its last Trial QA verdict" : "time in this stage" }, clock(), dc(ageMin(t.near.at))))) : null);
  }
  const INFRA_SHORT = { "server-error": "5xx", "run-stopped": "stopped", "net-timeout": "net", "testsh-limit": "10m", "image-build": "image", "sandbox-empty": "sandbox", "scope-gate": "scope", other: "error" };
  function infraCls(f) {
    const avg = f.d7 / 7;
    return f.d1 > 2 * avg ? "crit" : f.d1 > 1.3 * avg ? "warn" : "";
  }
  function prestigeBlock(d) {
    const p = d.prestige;
    if (!p) return null;
    const me = p.me || {}, o = p.outlook || null, es = (p.entries || []).slice().sort((a, b) => a.rank - b.rank), open = S.presOpen;
    const seatE = es.find((e) => e.rank === p.topN);
    const cut = o && o.seatCutElo != null ? o.seatCutElo : seatE ? seatE.elo : null;
    const cur = o && o.currentElo != null ? o.currentElo : me.elo;
    const proj = o && o.projectedElo != null ? o.projectedElo : me.eloAtRotation;
    const aging = o && o.agingOutTasks != null ? o.agingOutTasks : me.agingOut;
    const st = me.seated === true ? ["seated", "ok"] : me.seated === false ? ["not seated", "crit"] : ["seat ?", ""];
    const rot = (o && o.nextRotationAt) || p.nextRotationAt, mins = rot ? (Date.parse(rot) - Date.now()) / 60000 : null;
    const sg = (n) => (n >= 0 ? "+" : "−") + fmtN(Math.abs(n));
    const parts = [];
    if (aging != null) parts.push(aging + " task" + (aging === 1 ? "" : "s") + " age out" + (o && o.acceptedNow != null && o.acceptedAtRotation != null ? " (" + o.acceptedNow + " → " + o.acceptedAtRotation + ")" : ""));
    if (cut != null) parts.push("seat cut " + fmtN(cut) + (cur != null ? " · " + sg(cur - cut) + " now" + (proj != null ? " / " + sg(proj - cut) + " at rotation" : "") : ""));
    if (mins != null) parts.push(mins <= 0 ? "rotation due" : "rotation in " + dur(mins));
    if (o && o.questPaused) parts.push("quest paused");
    const rows = [];
    es.forEach((e, i) => {
      const mine = e.me;
      rows.push(h("tr", { class: mine ? "me" : "" }, h("td", null, e.rank), h("td", { class: "un" }, e.username), h("td", null, mine ? fmtN(cur) + (proj != null ? " → ~" + fmtN(proj) : "") : fmtN(e.elo)), h("td", null, (e.seated ? "✓" : "") + (e.provisional ? "p" : ""))));
      if (e.rank <= p.topN && (i + 1 === es.length || es[i + 1].rank > p.topN)) rows.push(h("tr", { class: "cut" }, h("td", { colspan: 4 }, "seat line · top " + p.topN + (cut != null ? " · cut " + fmtN(cut) : ""))));
    });
    const lb = es.find((e) => e.me);
    return h("section", { class: "dense pres" },
      h("button", { class: "pbtn", "aria-expanded": open, onclick: () => { S.presOpen = !S.presOpen; LS.setItem("oly.pres", S.presOpen ? "1" : "0"); renderMain(); } },
        h("div", { class: "pl1" }, h("b", null, me.rank != null ? "#" + me.rank : "#–"), " · " + fmtN(cur) + " Elo" + (proj != null ? " → ~" + fmtN(proj) + " at rotation" : "") + " · ", h("b", { class: "st-" + st[1] }, st[0]), me.provisional ? " (prov.)" : "", h("i", { class: "chev" }, open ? "▾" : "▸")),
        parts.length ? h("div", { class: "pl2" }, parts.map((x) => h("span", null, x))) : null),
      open ? [es.length ? h("table", { class: "pt" }, h("thead", null, h("tr", null, h("th", null, "#"), h("th", null, "user"), h("th", null, "Elo"), h("th", null, "seat"))), h("tbody", null, rows)) : empty("No leaderboard entries."),
        h("div", { class: "cap" }, "window " + (p.windowDays ?? "?") + " d · updated " + dur(minAgo(p.updatedAt) ?? 0) + " ago" + (o && lb && Math.round(lb.elo) !== Math.round(o.currentElo) ? " · my Elo from outlook (leaderboard " + fmtN(lb.elo) + ")" : ""))] : null);
  }
  function readyBlock(d) {
    const q = d.queues, r = q.ready, ex = q.experiments, low = r.runnable < r.floor, max = Math.max(r.runnable, r.floor) * 1.25 || 1;
    return h("section", { class: "dense ready" },
      h("div", { class: "rhead" }, h("b", { class: "big " + (low ? "crit" : "ok") }, r.runnable), h("span", { class: "muted" }, " runnable · floor " + r.floor + " "), low ? badge("below floor", "red") : null),
      h("div", { class: "gauge", role: "img", "aria-label": r.runnable + " runnable of floor " + r.floor }, h("i", { class: low ? "crit" : "", style: "width:" + (r.runnable / max) * 100 + "%" }), h("s", { style: "left:" + (r.floor / max) * 100 + "%" })),
      h("div", { class: "kinds" }, [["held", r.held], ["reserve", r.reserve], ["bet", r.bet], ["exp", r.exp], ["other", r.other]].map(([k, v]) => h("span", { class: "kchip" }, h("b", null, v), " " + k))),
      h("div", { class: "cap xq" }, "exp queue · ", h("b", null, ex.running.length), " run · ", h("b", null, ex.awaitingReadout.length), " wait · ", h("b", null, ex.queued.length), " queued"));
  }
  function topPane(d) {
    const out = [], r = d.running, ho = d.host, th = d.throughput;
    const ORI = { ready: "ready", experiment: "exp", bet: "bet", resumed: "resumed", manual: "manual", unknown: "?" };
    const us = d.usage || {}, used = (u, l) => mini(u ? u.usedPct + "%" : "–", l, u ? sevLevel(u.usedPct, 80, 95) : "");
    out.push(h("div", { class: "strip7" }, mini(th.today.accepted, "acc 1d", "ok"), mini(th.last7.accepted, "acc 7d"), mini(th.totalAccepted, "acc all"), mini(th.today.retired, "ret 1d"), mini(th.medianHoursToAccept != null ? num(th.medianHoursToAccept, 0) + "h" : "–", "med h"), used(us.codex, "codex"), used(us.claude, "claude")));
    const tk = d.tokens, po = d.payouts, k = (v) => trim0((v / 1000).toFixed(1)), usd = (v) => (po ? "$" + k(po[v]) + "K" : "–");
    out.push(h("div", { class: "strip5" },
      mini(tk ? k(tk.spent) + "/" + k(tk.allowed) + "K" : "–", "tokens", tk ? sevLevel(100 * tk.spent / tk.allowed, 80, 95) : ""),
      mini(tk ? dc(Math.max(0, (Date.parse(tk.refillAt) - Date.now()) / 60000)) : "–", "to refill"),
      mini(usd("earned"), "earned"), mini(usd("pending"), "pending"), mini(usd("paid"), "paid out")));
    out.push(prestigeBlock(d));
    out.push(th.days.length ? h("section", { class: "card" }, h("h2", null, "Accepted per day"), chart(th.days, false, 90)) : null);
    out.push(readyBlock(d));
    if (r) out.push(h("div", { class: "dense" }, h("div", { class: "dhead" }, h("b", null, r.total), " running now · origin / step"),
      stack(Object.entries(r.byOrigin).map(([k, v]) => [ORI[k] || k, v]), "Running by origin"), stack(STEPS.map((l, i) => [l.toLowerCase(), r.byStep[STEP_KEYS[i]] || 0]), "Running by step")));
    else out.push(empty("No running data in this snapshot."));
    out.push(nearBlock(d));
    const memPct = ho.memAvailMb / ho.memTotalMb;
    out.push(h("div", { id: "machine", class: "mach " + ho.level, role: "group", "aria-label": "Machine health " + ho.level },
      mini(num(ho.memAvailMb / 1024, 0) + "/" + num(ho.memTotalMb / 1024, 0) + "G", "mem free", sevLevel(memPct, 0.2, 0.1, true)),
      mini(num(ho.swapUsedMb / 1024, 1) + "G", "swap (info)"),
      mini(num(ho.load1, 1) + "/" + ho.cpus, "load / cpus"),
      mini("m " + num(ho.psiMem, 0) + " · c " + num(ho.psiCpu, 0), "psi mem · cpu", sevLevel(Math.max(ho.psiMem || 0, (ho.psiCpu || 0) / 2), 10, 25)),
      mini((ho.tempC != null ? ho.tempC + "°" : "–") + " · " + (ho.throttlesPerHour != null ? num(ho.throttlesPerHour, 0) + "/h" : "–"), "temp · throttle", ho.tempC != null ? sevLevel(ho.tempC, 75, 85) : ho.throttlesPerHour > 0 ? "warn" : ""),
      mini(ho.containers, "containers")));
    if (d.checks) out.push(checkTiles(d.checks)); else out.push(empty("No checks data in this snapshot."));
    const f = d.infra;
    if (f) {
      out.push(f.d1 === 0 ? h("div", { class: "okbox slim" }, "✔ no platform infra failures in 24 h" + (f.d7 ? " · " + f.d7 + " in 7 d" : ""))
        : h("div", { class: "infra-line " + infraCls(f) }, h("b", null, f.d1), " platform infra failures 24 h · avg ", num(f.d7 / 7, 1), "/day · last ", ago(f.lastAt)));
      if (f.taskBuild) out.push(h("div", { class: "cap" }, "+" + f.taskBuild.d7 + " task build errors 7 d (" + f.taskBuild.d1 + " in 24 h) · not platform infra"));
    } else out.push(empty("No infra data in this snapshot."));
    return h("div", { class: "pane" }, out);
  }
  function vStats() {
    const d = S.data, t = d.throughput, root = h("div");
    root.append(topPane(d));
    const g = h("div", { class: "grid" });
    const ir = d.infra ? d.infra.recent : null;
    if (ir) g.append(card("Recent infra failures", d.infra.byKind && d.infra.byKind.length ? h("div", { class: "kinds" }, d.infra.byKind.filter((k) => k.d7).map((k) => h("span", { class: "kchip" }, k.label + " ", h("b", null, k.d1), "·", k.d7, ""))) : null,
      ir.length ? more(ir, 5, "allInfra", (x, i) => ol("i" + i + x.at, badge(INFRA_SHORT[x.kind] || x.kind, "warn"), x.slug, cleanMsg(x.text), age(x.at))) : empty("No recent infra failures.")));
    g.append(card("Retired per day by cause", t.days.length ? chart(t.days, true) : empty("No throughput data.")));
    const hs = [...t.byHost].sort((a, b) => b.accepted - a.accepted);
    const top = hs.slice(0, 5), bottom = hs.length > 5 ? hs.slice(-5).filter((x) => !top.includes(x)).reverse() : [];
    g.append(card("By host · top", rateTable(top, "repo", "Host")));
    if (bottom.length) g.append(card("By host · bottom", rateTable(bottom, "repo", "Host")));
    g.append(card("By board model", rateTable(t.byBoardModel, "src", "Model")));
    root.append(g); return root;
  }

  /* ---------- activity ---------- */
  const INIT = { writer: "W", coach: "C", judge: "J", initialiser: "I", reviewer: "R", replay: "R", other: "O" };
  const SESS = { working: "work", done: "done", idle: "idle", gone: "gone" };
  function vActivity() {
    const d = S.data, a = d.activity, root = h("div");
    const grp = (label, o, ab) => h("span", { class: "kchip" }, h("b", null, label), " ", Object.entries(o).filter(([, v]) => v).map(([k, v]) => (ab ? v + (INIT[k] || k[0].toUpperCase()) : v + " " + k)).join(" · ") || "0");
    const nsub = Object.values(a.subagentsByRole).reduce((x, y) => x + y, 0), nctr = Object.values(a.containersByRole).reduce((x, y) => x + y, 0);
    root.append(h("div", { class: "kinds tot" }, grp("sessions", a.sessions), grp("agents " + nsub, a.subagentsByRole, true), h("span", { class: "kchip" }, h("b", null, "drivers"), " " + a.drivers), grp("ctr " + nctr, a.containersByRole, true)), h("div", { class: "cap legend-i" }, "C coach · W writer · J judge · I initialiser · R reviewer/replay · O other"));
    const rows = d.tasks.map((t) => ({ t, cpu: t.usage ? t.usage.cpuPct : null })).sort((x, y) => (y.cpu ?? -1) - (x.cpu ?? -1));
    const tbl = rows.length ? h("table", { class: "act" }, h("thead", null, h("tr", null, h("th", null, "task"), h("th", null, "session"), h("th", null, "agents"), h("th", null, "ctr"), h("th", null, "cores"), h("th", null, "mem"), h("th", null, "long"))),
      h("tbody", null, rows.map(({ t }) => {
        const act_ = t.subagents.filter((s) => s.active), lg = t.subagents.reduce((m, s) => Math.max(m, s.runningMin || 0), 0);
        const ini = [...new Set(act_.map((s) => INIT[s.role] || "O"))].join("");
        return h("tr", null, h("td", null, slugBtn(t.slug)), h("td", null, (SESS[t.session.status] || t.session.status) + " " + dc(t.session.uptimeMin)), h("td", null, act_.length + "/" + t.subagents.length + (ini ? " " + ini : "")),
          h("td", null, t.containers.length), h("td", { class: t.usage && t.usage.cpuPct != null ? sevLevel(t.usage.cpuPct / 100 / (d.host.cpus || 1), 0.25, 0.5) : "" }, t.usage && t.usage.cpuPct != null ? num(t.usage.cpuPct / 100, 1) + "c" : "–"), h("td", null, t.usage && t.usage.memMb != null ? num(t.usage.memMb / 1024, 1) + "G" : "–"), h("td", null, lg ? dc(lg) : "–"));
      }))) : empty("No tasks.");
    const g = h("div", { class: "grid" });
    g.append(card("Local work by load", tbl, h("div", { class: "cap" }, "agents = active/total with role initials · cores = cpu% / 100, colour vs host cpus (" + d.host.cpus + ")")),
      card("Longest running", a.longest.length ? a.longest.map((l, i) => ol("lg" + i, badge(l.kind), l.slug, l.name, dc(l.minutes))) : empty("Nothing running.")));
    root.append(g); return root;
  }

  /* ---------- events ---------- */
  const EVI = { spawned: ["▶", "info"], accepted: ["✔", "ok"], retired: ["✖", "warn"], parked: ["‖", ""], "host-added": ["+", "info"], "host-removed": ["−", ""], quest: ["★", "warn"], other: ["•", ""] };
  function vEvents() {
    const r = S.data.recent;
    return card("Recent events", r.length ? r.map((e, i) => { const [ic, c] = EVI[e.kind] || EVI.other; return ol("e" + i + e.at, h("span", { class: "ic " + c, "aria-label": e.kind, title: e.kind }, ic), e.slug, stripSlug(e.text, e.slug), age(e.at)); }) : empty("No recent events."));
  }

  /* ---------- notify ---------- */
  function vNotify() {
    const n = Object.assign({ channels: [], routes: [], recent: [] }, S.data.notify || {}), root = h("div"), g = h("div", { class: "grid" });
    g.append(card("Channels",
      n.channels.length ? n.channels.map((c) => h("div", { class: "ol" }, h("b", null, c.label), h("span", { class: "olt" }, h("span", { class: "tx muted mono" }, c.type + " · " + c.id + " · " + c.target)),
        badge(c.enabled ? "on" : "off", c.enabled ? "ok" : ""))) : empty("No channels configured — add ~/.config/olympus-dashboard/notify.toml")));
    const cname = (id) => (n.channels.find((c) => c.id === id) || { id }).id;
    g.append(card("Routes", n.routes.length ? n.routes.map((r) => {
      const m = r.match, kinds = m.kinds.length && !m.kinds.includes("*") ? m.kinds.join(", ") : "any event";
      return h("div", { class: "rule" }, h("b", null, r.id), h("div", null, badge(m.minSeverity + (m.minSeverity === "crit" ? "" : "+"), sevOf(m.minSeverity) === "crit" ? "red" : sevOf(m.minSeverity)), " ", kinds, m.slugs ? " for " + m.slugs.join(", ") : ""),
        h("div", { class: "muted" }, "→ " + r.channels.map(cname).join(" + ") + " (" + r.mode + "), cooldown " + (r.cooldownMin ? r.cooldownMin + "m" : "none") + (r.digest !== "off" ? ", digest " + r.digest : "")));
    }) : empty("No routes configured.")));
    root.append(g);
    const rc = card("Recent notifications");
    if (!n.recent.length) rc.append(empty("No notifications sent yet"));
    const list = h("div", { class: "grid" });
    for (const x of n.recent) {
      const e = x.event, sev = sevOf(e.severity);
      list.append(h("div", { class: "card", style: "margin:0;padding:8px" },
        h("div", { class: "muted", style: "font-size:12px" }, e.kind + (e.slug ? " · " + e.slug : "")),
        h("div", { class: "embed " + sev }, h("div", { class: "cb" }), h("div", { class: "bd" },
          h("h4", null, e.title), h("p", null, e.body),
          (e.fields || []).length ? h("div", { class: "fields" }, e.fields.map((f) => h("div", null, h("b", null, f.name), h("span", null, f.value)))) : null,
          h("div", { class: "ts" }, new Date(x.at).toLocaleString() + " · " + ago(x.at)))),
        h("div", { class: "dl" }, (x.deliveries || []).map((d) => badge(cname(d.channel) + ": " + d.status + (d.reason ? " (" + d.reason + ")" : ""), d.status === "sent" ? "ok" : d.status === "failed" ? "red" : "warn")))));
    }
    if (n.recent.length) rc.append(list);
    root.append(rc); return root;
  }

  /* ---------- boot ---------- */
  let timer = null;
  function showApp() {
    $("gate").hidden = true; $("app").hidden = false;
    render();
    if (!timer) {
      timer = setInterval(tick, 1000);
      setInterval(() => { if (document.visibilityState === "visible" && !$("app").hidden) load(); }, 60000);
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && S.data && !$("app").hidden && Date.now() - Date.parse(S.data.generatedAt) > 60000 && S.src !== "fixture") load(); });
      window.addEventListener("hashchange", () => { if (S.data && !$("app").hidden) applyHash(); });
    }
    applyHash();
  }
  $("gate-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pass = $("pass").value, btn = $("gate-form").querySelector("button[type=submit]"), err = $("gate-err");
    if (!pass) { err.textContent = "Passphrase required."; err.hidden = false; return; }
    btn.disabled = true; btn.textContent = "Unlocking…"; err.hidden = true;
    try { await unlock(pass, $("remember").checked); $("pass").value = ""; }
    catch (x) { err.textContent = "Wrong passphrase"; err.hidden = false; $("pass").select(); }
    btn.disabled = false; btn.textContent = "Unlock";
  });
  $("refresh").addEventListener("click", () => { if (!S.loading) load(true); });
  $("menu-btn").addEventListener("click", () => { const m = $("menu"); m.hidden = !m.hidden; $("menu-btn").setAttribute("aria-expanded", String(!m.hidden)); });
  document.addEventListener("click", (e) => { if (!e.target.closest(".menu-wrap")) { $("menu").hidden = true; $("menu-btn").setAttribute("aria-expanded", "false"); } });
  document.querySelectorAll("[data-th]").forEach((b) => b.addEventListener("click", () => { LS.setItem("oly.theme", b.dataset.th); applyTheme(b.dataset.th); }));
  $("lock").addEventListener("click", () => {
    dropKey(); $("menu").hidden = true; S.data = null;
    if (S.blob) showGate(""); else { $("main").textContent = ""; $("app").hidden = true; $("gate").hidden = false; }
  });
  load();
})();
