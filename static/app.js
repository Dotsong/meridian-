/* MeridianDesk front end - plain JavaScript, no build step. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const h = escHtml;
const view = () => $("#view");

const LABELS = {
  kind: { patient_case: "Patient case", client_project: "Client project", practice: "Practice",
          patient: "Patient", client_request: "Client request", client: "Client", partner: "Partner", internal: "Internal" },
  status: { planned: "Planned", active: "Active", on_hold: "On hold", done: "Done", cancelled: "Cancelled",
            new: "New", reviewing: "Reviewing", accepted: "Accepted", declined: "Declined", todo: "To do", doing: "Doing" },
};
const lab = (group, v) => (LABELS[group] && LABELS[group][v]) || v || "";
const pill = (group, v) => (v ? `<span class="pill ${h(v)}">${h(lab(group, v))}</span>` : "");
// local date (toISOString alone is UTC, which turns into tomorrow in the evening)
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const fmtDate = (d) => {
  if (!d) return "";
  const x = new Date(d.length <= 10 ? d + "T00:00" : d.replace(" ", "T"));
  return isNaN(x) ? d : x.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};
const nl = (s) => h(s || "");

async function api(path, opts = {}) {
  const init = { method: opts.method || "GET", headers: {} };
  if (init.method !== "GET") { init.body = JSON.stringify(opts.body ?? {}); init.headers["Content-Type"] = "application/json"; }
  let r = await fetch("/api/" + path, init);
  if (r.status === 401 && !path.startsWith("auth/") && typeof showLogin === "function") {
    await showLogin(null, true);             // signed out or locked: sign in, then carry on
    r = await fetch("/api/" + path, init);
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { toast(data.error || "Something went wrong"); throw new Error(data.error); }
  return data;
}
function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

/* ---------------- library cache ---------------- */
const LIB = { data: null };
async function lib() {
  if (!LIB.data) {
    const [points, herbs, formulas, patterns] = await Promise.all(
      ["points", "herbs", "formulas", "patterns"].map((t) => api(t)));
    // Order points by channel sequence, then point number (LU-1, LU-2 ... GV-28, extras)
    const ORDER = ["LU", "LI", "ST", "SP", "HT", "SI", "BL", "KI", "PC", "SJ", "GB", "LR", "CV", "GV", "EX"];
    const key = (c) => { const pre = c.split("-")[0]; const i = ORDER.indexOf(pre); const n = parseFloat((c.match(/(\d+(?:\.\d+)?)$/) || [0, 999])[1]);
      return [i < 0 ? 99 : i, pre === "EX" ? c.replace(/-\d+$/, "") : "", n]; };
    points.sort((a, b) => { const x = key(a.code), y = key(b.code); return x[0] - y[0] || x[1].localeCompare(y[1]) || x[2] - y[2]; });
    LIB.data = { points, herbs, formulas, patterns };
    LIB.pointByCode = Object.fromEntries(points.map((p) => [p.code.toUpperCase(), p]));
    // "Zhi Gan Cao" (honey-fried) etc. resolve to the base herb when no separate entry exists
    LIB.herbByName = Object.fromEntries(herbs.map((p) => ["zhi " + p.pinyin.toLowerCase(), p]));
    herbs.forEach((p) => { LIB.herbByName[p.pinyin.toLowerCase()] = p; });
    // Common variant names used in formulas -> the library entry
    const ALIASES = { "huai niu xi": "niu xi", "gan di huang": "sheng di huang", "dang gui wei": "dang gui", "gua lou ren": "gua lou",
      "gua lou pi": "gua lou", "gan cao shao": "gan cao", "jing jie sui": "jing jie", "zhi zi pi": "zhi zi", "gui ban jiao": "gui ban",
      "bai fu zi": "zhi bai fu zi", "shan yang jiao": "shui niu jiao", "ban xia": "zhi ban xia", "fu zi": "zhi fu zi",
      "tian nan xing": "zhi tian nan xing", "he shou wu": "he shou wu (zhi)", "ren shen xu": "ren shen", "fang ji": "fang ji (han)",
      "mu tong / tong cao": "tong cao", "gan di huang / shu di huang": "shu di huang", "wei jiang": "sheng jiang" };
    for (const [a, b] of Object.entries(ALIASES)) if (!LIB.herbByName[a] && LIB.herbByName[b]) LIB.herbByName[a] = LIB.herbByName[b];
    // Lookups ignore notes in parentheses, e.g. "Da Huang (wine-fried)"
    const raw = LIB.herbByName;
    LIB.herbByName = new Proxy(raw, { get: (t, k) => (typeof k === "string" ? (t[k] || t[k.replace(/\s*\(.*\)\s*$/, "").trim()]) : t[k]) });
    LIB.formulaByName = Object.fromEntries(formulas.map((p) => [p.pinyin.toLowerCase(), p]));
  }
  return LIB.data;
}
const libReset = () => { LIB.data = null; };
const splitList = (s) => (s || "").split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);
const POINT_RE = /\b(LU|LI|ST|SP|HT|SI|BL|KI|KD|PC|P|SJ|TE|TB|GB|LR|LV|CV|REN|GV|DU|EX-[A-Z]{1,2})\s?-?\s?(\d{1,2}(?:\.\d)?)\b/gi;
const ALIAS = { KD: "KI", P: "PC", TE: "SJ", TB: "SJ", LV: "LR", REN: "CV", DU: "GV" };
function findPointCodes(text) {
  const out = [];
  for (const m of (text || "").matchAll(POINT_RE)) {
    let ch = m[1].toUpperCase(); ch = ALIAS[ch] || ch;
    const code = `${ch}-${m[2]}`;
    if (!out.includes(code)) out.push(code);
  }
  return out;
}
function pointChips(text) {
  const codes = findPointCodes(text);
  if (!codes.length) return nl(text);
  return codes.map((c) => {
    const p = LIB.pointByCode && LIB.pointByCode[c];
    return p ? `<a class="chip" href="#/library/points/${p.id}" title="${h(p.pinyin + " - " + p.english + (p.cautions ? "\n⚠ " + p.cautions : ""))}">${h(c)}${p.cautions ? " ⚠" : ""}</a>`
             : `<span class="chip miss" title="Not in your library yet">${h(c)}</span>`;
  }).join("");
}
function nameChips(text, kind) {
  return splitList(text).map((n) => {
    const base = n.replace(/\s*\(.*\)\s*$/, "").trim().toLowerCase();
    const f = LIB.formulaByName && LIB.formulaByName[base];
    const hb = kind !== "formulas" && LIB.herbByName && LIB.herbByName[base];
    if (hb) return `<a class="chip" href="#/library/herbs/${hb.id}">${h(n)}</a>`;
    if (f) return `<a class="chip" href="#/library/formulas/${f.id}">${h(n)}</a>`;
    return `<span class="chip miss">${h(n)}</span>`;
  }).join("");
}

/* ---------------- modal ---------------- */
function fieldHtml(f, v) {
  v = v ?? "";
  const cls = f.full ? "full" : "";
  const hint = f.hint ? ` <span class="hint">${h(f.hint)}</span>` : "";
  const L = `${h(f.label)}${hint}`;
  if (f.type === "textarea") return `<label class="${cls}">${L}<textarea name="${f.k}" rows="${f.rows || 3}">${h(v)}</textarea></label>`;
  if (f.type === "select") {
    const opts = f.opts.map((o) => (Array.isArray(o) ? o : [o, lab(f.k, o) || o]));
    return `<label class="${cls}">${L}<select name="${f.k}">${opts.map(([val, txt]) => `<option value="${h(val)}"${String(val) === String(v) ? " selected" : ""}>${h(txt)}</option>`).join("")}</select></label>`;
  }
  return `<label class="${cls}">${L}<input type="${f.type || "text"}" name="${f.k}" value="${h(v)}"${f.req ? " required" : ""}${f.list ? ` list="${f.list}"` : ""}></label>`;
}
function openModal({ title, fields, values = {}, saveLabel = "Save", onSave, extra = "", onInput, wide }) {
  const bg = document.createElement("div");
  bg.className = "modal-bg";
  bg.innerHTML = `<div class="modal" ${wide ? 'style="width:min(920px,100%)"' : ""}><header><h2>${h(title)}</h2><button class="btn ghost" data-x>✕</button></header>
    <form class="body"><div class="form">${fields.map((f) => fieldHtml(f, values[f.k])).join("")}${extra}</div></form>
    <footer><button class="btn ghost" data-x>Cancel</button><button class="btn primary" data-save>${h(saveLabel)}</button></footer></div>`;
  document.body.appendChild(bg);
  const form = $("form", bg);
  const close = () => bg.remove();
  $$("[data-x]", bg).forEach((b) => b.onclick = close);
  bg.addEventListener("mousedown", (e) => { if (e.target === bg) close(); });
  const read = () => Object.fromEntries(fields.map((f) => [f.k, form.elements[f.k].value.trim()]));
  const save = async () => {
    const vals = read();
    const missing = fields.find((f) => f.req && !vals[f.k]);
    if (missing) { toast(`${missing.label} is required`); return; }
    try { await onSave(vals); close(); } catch (e) { /* toast shown */ }
  };
  $("[data-save]", bg).onclick = save;
  form.addEventListener("submit", (e) => { e.preventDefault(); save(); });
  if (onInput) { form.addEventListener("input", () => onInput(read(), bg)); onInput(read(), bg); }
  setTimeout(() => { const first = form.querySelector("input,textarea,select"); first && first.focus(); }, 30);
  return { bg, form, close, read };
}
function confirmBox(msg) { return window.confirm(msg); }

/* ---------------- router ---------------- */
async function route() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const key = parts[0] === "library" ? parts.slice(0, 2).join("/") : parts[0] || "";
  $$("#nav a").forEach((a) => a.classList.toggle("on", a.dataset.r === key));
  // Chinese medicine sections: no project/intake buttons, search docked at the bottom
  document.body.dataset.area = /^(library|diagnose)/.test(key) ? "tcm" : "work";
  $("#gresults").hidden = true;
  // Moving between entries of the same library list: keep the list's scroll position
  const sameLib = parts[0] === "library" && view().dataset.section === key && $(".lib .items");
  const keep = sameLib ? { list: $(".lib .items").scrollTop, y: window.scrollY } : null;
  // Redrawing the page you're already on (after a drag, a save, a status change...): keep the old
  // content until the new one is ready and stay at the same scroll position.
  const samePage = location.hash === route.lastHash && view().dataset.section === key;
  route.lastHash = location.hash;
  const y0 = window.scrollY;
  if (!sameLib && !samePage) view().innerHTML = `<p class="muted">Loading...</p>`;
  try {
    switch (parts[0]) {
      case undefined: await dashboardView(); break;
      case "intakes": parts[1] ? await intakeDetail(+parts[1]) : await intakesView(); break;
      case "projects": parts[1] ? await projectDetail(+parts[1], parts[2] || "overview") : await projectsView(); break;
      case "clients": parts[1] ? await clientDetail(+parts[1]) : await clientsView(); break;
      case "library": await libraryView(parts[1] || "points", parts[2] ? +parts[2] : null); break;
      case "schedule": await scheduleView(parts); break;
      case "today": await todayPatientsView(parts[1]); break;
      case "billing":
        if (parts[1] === "superbill" && parts[2]) await superbillView(parts);
        else if (parts[1] === "account" && parts[2]) await billingAccountView(+parts[2]);
        else if (parts[1] === "invoice" && parts[2]) await invoiceView(+parts[2]);
        else await billingView(parts[1] || "pending");
        break;
      case "taxes": await taxesView(parts[1]); break;
      case "settings": parts[1] === "audit" ? await auditView(parts) : await settingsView(); break;
      case "diagnose": await diagnoseView(parts[1] ? +parts[1] : null); break;
      default: view().innerHTML = `<p>Page not found.</p>`;
    }
  } catch (e) { console.error(e); view().innerHTML = `<div class="card">Could not load this page: ${h(e.message)}</div>`; }
  if (keep) restoreLibScroll(keep);
  else if (samePage) window.scrollTo({ top: y0, behavior: "instant" });
  // Page transition: replay the entrance animation when the section changes
  const v = view();
  if (v.dataset.section !== key) {
    v.classList.remove("enter"); void v.offsetWidth; v.classList.add("enter"); v.dataset.section = key;
    clearTimeout(v._enterT); v._enterT = setTimeout(() => v.classList.remove("enter"), 900);
  }
  refreshBadge();
}
function restoreLibScroll(keep) {
  const items = $(".lib .items"), detail = $(".lib .detail");
  if (!items) return;
  items.scrollTop = keep.list;
  const on = $(".item.on", items);
  if (on && (on.offsetTop < items.scrollTop || on.offsetTop + on.offsetHeight > items.scrollTop + items.clientHeight))
    items.scrollTop = on.offsetTop - items.clientHeight / 3;
  if (!detail) return;
  const stacked = getComputedStyle($(".lib .listpane")).position !== "sticky";
  const top = detail.getBoundingClientRect().top + window.scrollY - 12;
  // Side by side: stay put, but don't leave the new entry's heading above the screen.
  // Stacked (narrow window): bring the entry into view below the list.
  window.scrollTo({ top: stacked ? top : Math.min(keep.y, top), behavior: "instant" });
}
async function refreshBadge() {
  const d = await api("intakes?status=new&limit=500").catch(() => []);
  const b = $("#nb-intake"); b.hidden = !d.length; b.textContent = d.length;
  if (typeof refreshBillingBadge === "function") refreshBillingBadge();
}

/* ---------------- dashboard ---------------- */
async function dashboardView() {
  const d = await api("dashboard");
  const c = d.counts;
  view().innerHTML = `
  <div class="page-head"><div><h1>Good ${greeting()}</h1><p>${new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p></div></div>
  <div class="stats">
    <a class="stat ${c.new_intakes ? "alert" : ""}" href="#/intakes"><b data-count="${c.new_intakes}">${c.new_intakes}</b><span>New intakes</span></a>
    <a class="stat" href="#/projects"><b data-count="${c.patient_cases}">${c.patient_cases}</b><span>Open patient cases</span></a>
    <a class="stat" href="#/projects"><b data-count="${c.active_projects}">${c.active_projects}</b><span>Open projects (all)</span></a>
    <a class="stat ${c.overdue_tasks ? "alert" : ""}" href="#/projects"><b data-count="${c.open_tasks}">${c.open_tasks}</b><span>Open tasks${c.overdue_tasks ? ` · ${c.overdue_tasks} overdue` : ""}</span></a>
    <a class="stat" href="#/library/points"><b data-count="${c.library}">${c.library}</b><span>Library entries</span></a>
  </div>
  <div class="viz-row">${organClockCard()}${weeklyCard(d.weekly)}${statusCard(d)}</div>
  <div id="dash-today"></div>
  <div class="grid g2">
    <div class="card"><h3>New intakes <a class="small" href="#/intakes">Inbox →</a></h3>
      ${d.intakes.length ? `<ul class="list">${d.intakes.map((i) => `<li>${pill("kind", i.kind)}<a href="#/intakes/${i.id}">${h(i.name)}</a><span class="muted small grow">${h((i.summary || "").slice(0, 70))}</span><span class="muted small">${fmtDate(i.submitted_at)}</span></li>`).join("")}</ul>` : `<div class="empty">No new intakes. Share the intake form with patients and clients.</div>`}
    </div>
    <div class="card"><h3>Due this week</h3>
      ${d.due_soon.length ? `<ul class="list">${d.due_soon.map((t) => `<li><span class="pill ${t.due_date < today() ? "urgent" : ""}">${fmtDate(t.due_date)}</span><span class="grow">${h(t.title)}</span><a class="small" href="#/projects/${t.project_id}/tasks">${h(t.project_title)}</a></li>`).join("")}</ul>` : `<div class="empty">Nothing due in the next 7 days.</div>`}
    </div>
    <div class="card"><h3>Open projects <a class="small" href="#/projects">All →</a></h3>
      ${d.recent_projects.length ? `<ul class="list">${d.recent_projects.map((p) => `<li>${pill("kind", p.kind)}<a class="grow" href="#/projects/${p.id}">${h(p.title)}</a>${p.priority !== "normal" ? pill("x", p.priority) : ""}${pill("status", p.status)}</li>`).join("")}</ul>` : `<div class="empty">No open projects. <a href="#" onclick="newProject();return false">Start one</a>.</div>`}
    </div>
    <div class="card"><h3>Recent treatments &amp; notes</h3>
      ${d.recent_entries.length ? `<ul class="list">${d.recent_entries.map((e) => `<li><span class="muted small">${fmtDate(e.date)}</span><a href="#/projects/${e.project_id}/log">${h(e.project_title)}</a><span class="muted small grow">${h((e.summary || "").slice(0, 60))}</span></li>`).join("")}</ul>` : `<div class="empty">No entries yet.</div>`}
    </div>
  </div>`;
  startDashboardMotion(view());
  todayScheduleCard($("#dash-today")).catch((e) => console.error(e));
}
function greeting() { const hr = new Date().getHours(); return hr < 12 ? "morning" : hr < 18 ? "afternoon" : "evening"; }

/* ---------------- intakes ---------------- */
const IS = { status: "new", kind: "" };
async function intakesView() {
  const list = await api(`intakes?status=${IS.status}&kind=${IS.kind}`);
  view().innerHTML = `
  <div class="page-head"><div><h1>Intake inbox</h1><p>Forms submitted by patients, clients and staff. Review, then turn them into projects.</p></div>
    <div class="row"><button class="btn primary" id="imp-open">Import email, text or PDF</button><a class="btn" href="/intake?kind=patient" target="_blank">Patient form</a><a class="btn" href="/intake?kind=client_request" target="_blank">Request form</a><a class="btn" href="/intake?kind=practice" target="_blank">Practice idea</a></div></div>
  <div class="row" style="margin-bottom:12px">
    <div class="seg" id="st">${["new", "reviewing", "accepted", "declined", ""].map((s) => `<button data-v="${s}" class="${IS.status === s ? "on" : ""}">${s ? lab("status", s) : "All"}</button>`).join("")}</div>
    <div class="seg" id="kd">${[["", "All types"], ["patient", "Patients"], ["client_request", "Requests"], ["practice", "Practice"]].map(([v, t]) => `<button data-v="${v}" class="${IS.kind === v ? "on" : ""}">${t}</button>`).join("")}</div>
  </div>
  ${list.length ? `<table class="tbl"><thead><tr><th>Received</th><th>Type</th><th>Name</th><th>Summary</th><th>Status</th></tr></thead><tbody>
    ${list.map((i) => `<tr class="click" data-id="${i.id}"><td class="muted">${fmtDate(i.submitted_at)}</td><td>${pill("kind", i.kind)}</td><td><b>${h(i.name)}</b>${/"sample":\s*"yes"/.test(i.data || "") ? ' <span class="pill" title="Demo data from the sample messages">sample</span>' : ""}<div class="muted small">${h(i.email || "")}</div></td><td>${h((i.summary || "").slice(0, 120))}</td><td>${pill("status", i.status)}</td></tr>`).join("")}
  </tbody></table>` : `<div class="card empty">Nothing here.</div>`}`;
  $("#imp-open").onclick = () => openIntakeImport();
  $$("#st button").forEach((b) => b.onclick = () => { IS.status = b.dataset.v; intakesView(); });
  $$("#kd button").forEach((b) => b.onclick = () => { IS.kind = b.dataset.v; intakesView(); });
  $$("tr.click").forEach((r) => r.onclick = () => location.hash = `#/intakes/${r.dataset.id}`);
}

function intakeSafetyHtml(answers) {
  const flags = splitList(answers.safety_flags);
  if (!flags.length) return "";
  return `<div class="caution"><b>Safety flags:</b> ${flags.map(h).join(" · ")}</div>`;
}
function answersHtml(kind, answers) {
  const hidden = ["original_text", "import_source", "sample", "_age", "paper_consent"];
  const consentPill = answers.consent ? "" : answers.paper_consent ? `<span class="pill planned" title="Check the signature on the original paper form">${h(answers.paper_consent)}</span>` : `<span class="pill high">Consent not yet signed</span>`;
  const src = answers.import_source ? `<div class="row small" style="margin-bottom:10px"><span class="pill client">${h(answers.import_source)}</span>${consentPill}</div>` : "";
  const orig = answers.original_text ? `<details class="orig"><summary>${/scan|pdf|photo/i.test(answers.import_source || "") ? "Text read from the document" : "Original message"}</summary><pre>${h(answers.original_text)}</pre></details>` : "";
  return src + `<dl class="kv">${Object.entries(answers).filter(([k, v]) => v !== "" && v != null && !hidden.includes(k)).map(([k, v]) => `<dt>${h(intakeLabel(kind, k))}</dt><dd>${h(v)}</dd>`).join("")}</dl>` + orig;
}

async function intakeDetail(id) {
  const it = await api(`intakes/${id}`);
  const a = JSON.parse(it.data || "{}");
  view().innerHTML = `
  <div class="page-head"><div><a class="small" href="#/intakes">← Intake inbox</a><h1>${h(it.name)}</h1>
    <div class="row">${pill("kind", it.kind)}${pill("status", it.status)}<span class="muted small">Received ${fmtDate(it.submitted_at)}</span></div></div>
    <div class="row no-print">
      ${it.project_id ? `<a class="btn jade" href="#/projects/${it.project_id}">Open project</a>` : `<button class="btn primary" id="conv">Accept → create project</button>`}
      ${it.status === "new" ? `<button class="btn" id="rev">Mark reviewing</button>` : ""}
      ${!it.project_id && it.status !== "declined" ? `<button class="btn" id="dec">Decline</button>` : ""}
      <button class="btn" onclick="print()">Print</button>
      <button class="btn danger" id="del">Delete</button></div></div>
  ${intakeSafetyHtml(a)}
  <div class="card">${answersHtml(it.kind, a)}</div>`;
  const set = async (status) => { await api(`intakes/${id}`, { method: "PUT", body: { status } }); route(); };
  $("#rev") && ($("#rev").onclick = () => set("reviewing"));
  $("#dec") && ($("#dec").onclick = () => set("declined"));
  $("#del").onclick = async () => { if (confirmBox("Delete this intake permanently?")) { await api(`intakes/${id}`, { method: "DELETE" }); location.hash = "#/intakes"; } };
  $("#conv") && ($("#conv").onclick = async () => {
    const clients = await api("clients");
    const pkind = { patient: "patient_case", client_request: "client_project", practice: "practice" }[it.kind];
    const defTitle = pkind === "patient_case" ? `${it.name} - ${(a.chief_complaint || "Treatment plan").slice(0, 60)}` : (a.project_title || `${it.name} request`);
    const match = clients.find((c) => (c.email && c.email === it.email) || c.name.toLowerCase() === it.name.toLowerCase());
    openModal({
      title: "Create project from intake", saveLabel: "Create project",
      fields: [
        { k: "title", label: "Project title", full: true, req: true },
        { k: "client_id", label: it.kind === "practice" ? "Link to client (optional)" : "Patient / client record", type: "select", full: true,
          opts: [["", it.kind === "practice" ? "None" : `Create new record for ${it.name}`], ...clients.map((c) => [c.id, `${c.name}${c.email ? " · " + c.email : ""}`])] },
        { k: "owner", label: "Owner / practitioner" },
      ],
      values: { title: defTitle, client_id: match ? match.id : "", owner: (await api("settings")).practitioner || "" },
      onSave: async (v) => {
        const r = await api(`intakes/${id}/convert`, { method: "POST", body: v });
        toast("Project created"); location.hash = `#/projects/${r.project_id}`;
      },
    });
  });
}

/* ---------------- projects ---------------- */
const PS = { kind: "", mode: "board", q: "" };
const BOARD = ["planned", "active", "on_hold", "done"];
async function projectsView() {
  const list = await api(`projects?kind=${PS.kind}&q=${encodeURIComponent(PS.q)}`);
  view().innerHTML = `
  <div class="page-head"><div><h1>Projects</h1><p>Patient treatment plans, client work and practice projects in one place.</p></div></div>
  <div class="row" style="margin-bottom:14px">
    <div class="seg" id="pk">${[["", "All"], ["patient_case", "Patient cases"], ["client_project", "Client projects"], ["practice", "Practice"]].map(([v, t]) => `<button data-v="${v}" class="${PS.kind === v ? "on" : ""}">${t}</button>`).join("")}</div>
    <input id="pq" placeholder="Filter..." value="${h(PS.q)}" style="width:200px">
    <span class="grow"></span>
    <div class="seg" id="pm">${[["board", "Board"], ["list", "List"]].map(([v, t]) => `<button data-v="${v}" class="${PS.mode === v ? "on" : ""}">${t}</button>`).join("")}</div>
  </div>
  <div id="pbody"></div>`;
  $$("#pk button").forEach((b) => b.onclick = () => { PS.kind = b.dataset.v; projectsView(); });
  $$("#pm button").forEach((b) => b.onclick = () => { PS.mode = b.dataset.v; projectsView(); });
  let tmr; $("#pq").oninput = (e) => { clearTimeout(tmr); tmr = setTimeout(() => { PS.q = e.target.value; projectsView().then(() => { const i = $("#pq"); i.focus(); i.setSelectionRange(99, 99); }); }, 300); };
  const body = $("#pbody");
  if (PS.mode === "list") {
    body.innerHTML = list.length ? `<table class="tbl"><thead><tr><th>Project</th><th>Type</th><th>Client</th><th>Status</th><th>Priority</th><th>Due</th><th>Tasks</th><th>Last entry</th></tr></thead><tbody>
      ${list.map((p) => `<tr class="click" data-id="${p.id}"><td><b>${h(p.title)}</b></td><td>${pill("kind", p.kind)}</td><td>${h(p.client_name || "")}</td><td>${pill("status", p.status)}</td><td>${pill("x", p.priority)}</td><td>${fmtDate(p.due_date)}</td><td>${p.tasks_done}/${p.task_count}</td><td class="muted">${fmtDate(p.last_entry)}</td></tr>`).join("")}</tbody></table>` : `<div class="card empty">No projects yet.</div>`;
    $$("tr.click", body).forEach((r) => r.onclick = () => location.hash = `#/projects/${r.dataset.id}`);
    return;
  }
  body.innerHTML = `<div class="board">${BOARD.map((s) => {
    const items = list.filter((p) => p.status === s);
    return `<div class="col" data-s="${s}"><h4>${lab("status", s)}<span>${items.length}</span></h4>${items.map((p) => `
      <div class="kcard" draggable="true" data-id="${p.id}">${pill("kind", p.kind)} ${p.priority !== "normal" ? pill("x", p.priority) : ""}
        <b>${h(p.title)}</b><div class="meta">${p.client_name ? `<span>${h(p.client_name)}</span>` : ""}${p.due_date ? `<span>Due ${fmtDate(p.due_date)}</span>` : ""}${p.last_entry ? `<span>Last: ${fmtDate(p.last_entry)}</span>` : ""}</div>
        ${p.task_count ? `<div class="bar"><i style="width:${Math.round(100 * p.tasks_done / p.task_count)}%"></i></div>` : ""}</div>`).join("")}</div>`;
  }).join("")}</div>`;
  $$(".kcard", body).forEach((k) => {
    k.onclick = () => location.hash = `#/projects/${k.dataset.id}`;
    k.ondragstart = (e) => e.dataTransfer.setData("text/plain", k.dataset.id);
  });
  $$(".col", body).forEach((c) => {
    c.ondragover = (e) => { e.preventDefault(); c.classList.add("drop"); };
    c.ondragleave = () => c.classList.remove("drop");
    c.ondrop = async (e) => { e.preventDefault(); c.classList.remove("drop"); const id = e.dataTransfer.getData("text/plain"); await api(`projects/${id}`, { method: "PUT", body: { status: c.dataset.s } }); projectsView(); };
  });
}

async function projectFields(p = {}) {
  const clients = await api("clients");
  return [
    { k: "title", label: "Title", full: true, req: true },
    { k: "kind", label: "Type", type: "select", opts: ["patient_case", "client_project", "practice"] },
    { k: "client_id", label: "Patient / client", type: "select", opts: [["", "None"], ...clients.map((c) => [c.id, c.name])] },
    { k: "status", label: "Status", type: "select", opts: ["planned", "active", "on_hold", "done", "cancelled"] },
    { k: "priority", label: "Priority", type: "select", opts: [["low", "Low"], ["normal", "Normal"], ["high", "High"], ["urgent", "Urgent"]] },
    { k: "owner", label: "Owner / practitioner" },
    { k: "budget", label: "Budget / fee" },
    { k: "start_date", label: "Start date", type: "date" },
    { k: "due_date", label: "Due / review date", type: "date" },
    { k: "description", label: "Description", type: "textarea", full: true, rows: 4 },
    { k: "goals", label: "Goals / outcome measures", type: "textarea", full: true },
  ];
}
async function newProject(preset = {}) {
  const s = await api("settings");
  openModal({
    title: "New project", fields: await projectFields(),
    values: { kind: PS.kind || "patient_case", status: "planned", priority: "normal", owner: s.practitioner || "", start_date: today(), ...preset },
    onSave: async (v) => { const p = await api("projects", { method: "POST", body: v }); location.hash = `#/projects/${p.id}`; },
  });
}

async function projectDetail(id, tab) {
  const [p] = await Promise.all([api(`projects/${id}`), lib()]);
  const tabs = [["overview", "Overview"], ["tasks", `Tasks (${p.tasks.filter((t) => t.status !== "done").length})`],
    ["log", p.kind === "patient_case" ? `Treatments (${p.entries.length})` : `Log (${p.entries.length})`], ["intake", "Intake"]].filter(([k]) => k !== "log" || !p.notes_hidden);
  view().innerHTML = `
  <div class="page-head"><div><a class="small" href="#/projects">← Projects</a><h1>${h(p.title)}</h1>
    <div class="row">${pill("kind", p.kind)}${pill("status", p.status)}${p.priority !== "normal" ? pill("x", p.priority) : ""}
      ${p.client_name ? `<a href="#/clients/${p.client_id}">${h(p.client_name)}</a>` : ""}
      ${p.owner ? `<span class="muted small">Owner: ${h(p.owner)}</span>` : ""}
      ${p.status === "done" && p.completed_at ? `<span class="muted small">Completed ${fmtDate(p.completed_at)}</span>` : p.due_date ? `<span class="muted small">Due ${fmtDate(p.due_date)}</span>` : ""}</div></div>
    <div class="row no-print">${["done", "cancelled"].includes(p.status) ? `<button class="btn" id="reopen" title="Set this ${p.kind === "patient_case" ? "case" : "project"} back to active">Reopen</button>` : `<button class="btn primary" id="complete">✓ Mark complete</button>`}
      ${p.client_id ? `<button class="btn" id="pinv">Invoice</button>` : ""}<button class="btn" id="edit">Edit</button><button class="btn" onclick="print()">Print</button><button class="btn danger" id="del">Delete</button></div></div>
  <div class="tabs">${tabs.map(([k, t]) => `<a href="#/projects/${id}/${k}" class="${tab === k ? "on" : ""}">${t}</a>`).join("")}</div>
  <div id="tab"></div>`;
  if ($("#pinv")) $("#pinv").onclick = () => {
    // pre-fill with the latest visit when it hasn't been billed yet
    const last = p.entries.find((e) => e.kind === "treatment");
    invoiceEditor({ clientId: p.client_id, projectId: p.id, prefillItems: last ? [{ desc: `Treatment ${fmtDate(last.date)}${last.techniques ? ` (${last.techniques})` : ""}`.slice(0, 120), qty: 1, price_cents: 0, taxable: false }] : undefined });
  };
  if ($("#complete")) $("#complete").onclick = () => completeProject(p);
  if ($("#reopen")) $("#reopen").onclick = async () => { await api(`projects/${id}`, { method: "PUT", body: { status: "active" } }); toast(`${p.kind === "patient_case" ? "Case" : "Project"} reopened`); route(); };
  $("#edit").onclick = async () => openModal({ title: "Edit project", fields: await projectFields(p), values: p,
    onSave: async (v) => { await api(`projects/${id}`, { method: "PUT", body: v }); route(); } });
  $("#del").onclick = async () => { if (confirmBox("Delete this project with all its tasks and log entries?")) { await api(`projects/${id}`, { method: "DELETE" }); location.hash = "#/projects"; } };
  const T = $("#tab");
  if (tab === "tasks") return projectTasks(p, T);
  if (tab === "log") return p.notes_hidden ? (T.innerHTML = `<div class="card empty">Treatment notes are only available to practitioners.</div>`) : projectLog(p, T);
  if (tab === "intake") {
    T.innerHTML = p.intakes.length ? p.intakes.map((it) => { const a = JSON.parse(it.data || "{}"); return `${intakeSafetyHtml(a)}<div class="card"><h3>${h(lab("kind", it.kind))} intake · ${fmtDate(it.submitted_at)}</h3>${answersHtml(it.kind, a)}</div>`; }).join("")
      : `<div class="card empty">This project wasn't created from an intake form.</div>`;
    return;
  }
  // overview
  const done = p.tasks.filter((t) => t.status === "done").length;
  const flags = p.intakes.flatMap((it) => splitList(JSON.parse(it.data || "{}").safety_flags));
  T.innerHTML = `
  ${p.status === "done" ? `<div class="card done-card"><div class="row"><span class="done-tick" aria-hidden="true">✓</span><h3 class="grow" style="margin:0">${p.kind === "patient_case" ? "Case" : "Project"} completed${p.completed_at ? ` · ${fmtDate(p.completed_at)}` : ""}</h3><button class="btn sm no-print" id="outcome-edit">Edit</button></div>
    ${p.outcome ? `<div class="pre">${nl(p.outcome)}</div>` : `<div class="small muted">No outcome summary recorded.</div>`}</div>` : ""}
  ${flags.length ? `<div class="caution"><b>Safety flags from intake:</b> ${flags.map(h).join(" · ")}</div>` : ""}
  <div class="grid g2">
    <div>${p.kind === "patient_case" ? `<div class="card"><div class="row"><h3 class="grow" style="margin:0">Diagnosis codes <span class="small muted">ICD-10</span></h3><button class="btn sm no-print" id="icd-edit">${p.icd10 ? "Edit" : "+ Add"}</button></div>
        <div class="code-row">${codeChips(p.icd10) || `<span class="small muted">Used on invoices and superbills for this case.</span>`}</div></div>` : ""}
      <div class="card"><h3>Description</h3><div class="pre">${nl(p.description) || '<span class="muted">No description.</span>'}</div>
      ${p.goals ? `<h3 style="margin-top:14px">Goals</h3><div class="pre">${nl(p.goals)}</div>` : ""}</div></div>
    <div>${p.kind === "patient_case" && !p.notes_hidden ? progressHtml(p.entries) : ""}
      ${p.kind === "patient_case" ? `<div class="card"><h3>TCM patterns <button class="btn sm" id="addpat">+ Add</button></h3>
        ${p.patterns.length ? p.patterns.map((x) => `<div style="margin:8px 0 12px"><a href="#/library/patterns/${x.id}"><b>${h(x.name)}</b></a> <button class="btn ghost sm" data-rm="${x.id}">remove</button>
          <div class="small muted">${h(x.principle)}</div><div>${pointChips(x.points)}</div><div>${nameChips(x.formulas, "formulas")}</div></div>`).join("")
          : `<div class="muted">Link the patterns you've identified to see suggested points and formulas here.</div>`}</div>` : ""}
      <div class="card"><h3>Progress</h3>
        <dl class="kv"><dt>Tasks</dt><dd>${done} of ${p.tasks.length} done</dd><dt>${p.kind === "patient_case" ? "Treatments" : "Log entries"}</dt><dd>${p.entries.length}${p.entries[0] ? ` · last ${fmtDate(p.entries[0].date)}` : ""}</dd>
        <dt>Started</dt><dd>${fmtDate(p.start_date) || "—"}</dd><dt>Budget / fee</dt><dd>${h(p.budget || "—")}</dd><dt>Created</dt><dd>${fmtDate(p.created_at)}</dd></dl>
        ${p.tasks.length ? `<div class="bar"><i style="width:${Math.round(100 * done / p.tasks.length)}%"></i></div>` : ""}</div>
      ${p.entries[0] ? `<div class="card"><h3>Latest entry <a class="small" href="#/projects/${id}/log">All →</a></h3>${entryHtml(p.entries[0])}</div>` : ""}
    </div></div>`;
  if ($("#outcome-edit")) $("#outcome-edit").onclick = () => completeProject(p);
  if ($("#icd-edit")) $("#icd-edit").onclick = () => icdPicker({ title: "Diagnosis codes for this case (ICD-10)", value: p.icd10, onSave: async (v) => { await api(`projects/${id}`, { method: "PUT", body: { icd10: v } }); route(); } });
  const ids = () => (p.pattern_ids || "").split(",").filter(Boolean);
  $("#addpat") && ($("#addpat").onclick = () => openModal({
    title: "Link a pattern", saveLabel: "Link",
    fields: [{ k: "pid", label: "Pattern", type: "select", full: true, opts: LIB.data.patterns.filter((x) => !ids().includes(String(x.id))).map((x) => [x.id, `${x.name} (${x.organ})`]) }],
    onSave: async (v) => { await api(`projects/${id}`, { method: "PUT", body: { pattern_ids: [...ids(), v.pid].join(",") } }); route(); },
  }));
  $$("[data-rm]").forEach((b) => b.onclick = async () => { await api(`projects/${id}`, { method: "PUT", body: { pattern_ids: ids().filter((x) => x !== b.dataset.rm).join(",") } }); route(); });
}

// A short course-of-care summary to start the outcome note from: visits, dates and how each measure moved.
function courseSummary(p) {
  const tx = p.entries.filter((e) => e.kind === "treatment").map((e) => e.date).filter(Boolean).sort();
  const lines = [];
  if (tx.length) lines.push(`${tx.length} treatment${tx.length === 1 ? "" : "s"}${tx.length > 1 ? `, ${fmtDate(tx[0])} to ${fmtDate(tx[tx.length - 1])}` : ` on ${fmtDate(tx[0])}`}.`);
  const S = typeof measureSeries === "function" ? measureSeries(p.entries) : {};
  const moved = Object.entries(S).filter(([, pts]) => pts.length > 1).map(([k, pts]) => `${k}: ${pts[0].v} → ${pts[pts.length - 1].v}`);
  if (moved.length) lines.push(moved.join("; ") + ".");
  return lines.join("\n");
}
async function completeProject(p) {
  const isCase = p.kind === "patient_case", already = p.status === "done";
  // upcoming bookings tied to this case, so they don't stay on the calendar by accident
  const upcoming = already ? [] : (await api(`appointments?project_id=${p.id}`).catch(() => []))
    .filter((a) => ["scheduled", "confirmed", "waiting"].includes(a.status) && (!a.start || a.start.slice(0, 10) >= today()));
  const start = courseSummary(p);
  openModal({
    title: already ? "Outcome summary" : `Mark ${isCase ? "case" : "project"} complete`, saveLabel: already ? "Save" : "Mark complete",
    fields: [
      { k: "completed_at", label: "Completed on", type: "date", req: true },
      { k: "outcome", label: isCase ? "Outcome / discharge summary" : "Outcome", type: "textarea", full: true, rows: 6,
        hint: isCase ? "Results, goals met, home care and when to return" : "" },
    ],
    values: { completed_at: p.completed_at || today(), outcome: p.outcome || (start ? `${start}\n` : "") },
    extra: upcoming.length ? `<label class="full chk" style="flex-wrap:wrap"><input type="checkbox" id="cx-upcoming" checked> Cancel ${upcoming.length} upcoming appointment${upcoming.length === 1 ? "" : "s"} for this case
      <span class="hint">${upcoming.map((a) => a.start ? fmtDate(a.start.slice(0, 10)) : "waiting list").join(", ")}</span></label>` : "",
    onSave: async (v) => {
      const cancel = upcoming.length && document.getElementById("cx-upcoming")?.checked;
      await api(`projects/${p.id}`, { method: "PUT", body: { status: "done", completed_at: v.completed_at, outcome: v.outcome } });
      if (cancel) for (const a of upcoming) await api(`appointments/${a.id}`, { method: "PUT", body: { status: "cancelled" } });
      toast(already ? "Outcome saved" : `${isCase ? "Case" : "Project"} marked complete${cancel ? ` · ${upcoming.length} appointment${upcoming.length === 1 ? "" : "s"} cancelled` : ""}`);
      route();
    },
  });
}

function projectTasks(p, T) {
  T.innerHTML = `<div class="card">
    <form id="tf" class="row" style="margin-bottom:8px"><input name="title" class="grow" placeholder="Add a task and press Enter"><input name="due" type="date"><input name="who" placeholder="Assignee" style="width:140px"><button class="btn primary">Add</button></form>
    ${p.tasks.length ? p.tasks.map((t) => `<div class="task ${t.status}" data-id="${t.id}">
      <input type="checkbox" ${t.status === "done" ? "checked" : ""}><span class="t">${h(t.title)}</span>
      ${t.assignee ? `<span class="muted small">${h(t.assignee)}</span>` : ""}
      <input type="date" value="${h(t.due_date || "")}" class="small" style="padding:3px 6px;${t.due_date && t.due_date < today() && t.status !== "done" ? "border-color:var(--warn);color:var(--warn)" : ""}">
      <button class="btn ghost sm" data-ed>Edit</button><button class="btn ghost sm danger" data-del>✕</button></div>`).join("") : `<div class="empty">No tasks yet.</div>`}</div>`;
  $("#tf").onsubmit = async (e) => {
    e.preventDefault(); const f = e.target;
    if (!f.title.value.trim()) return;
    await api("tasks", { method: "POST", body: { project_id: p.id, title: f.title.value.trim(), due_date: f.due.value, assignee: f.who.value, sort: p.tasks.length } });
    route();
  };
  $$(".task", T).forEach((row) => {
    const id = row.dataset.id;
    $("input[type=checkbox]", row).onchange = async (e) => { await api(`tasks/${id}`, { method: "PUT", body: { status: e.target.checked ? "done" : "todo" } }); route(); };
    $("input[type=date]", row).onchange = async (e) => { await api(`tasks/${id}`, { method: "PUT", body: { due_date: e.target.value } }); toast("Due date saved"); };
    $("[data-del]", row).onclick = async () => { await api(`tasks/${id}`, { method: "DELETE" }); route(); };
    $("[data-ed]", row).onclick = () => { const t = p.tasks.find((x) => x.id == id); openModal({ title: "Edit task", values: t,
      fields: [{ k: "title", label: "Task", full: true, req: true }, { k: "status", label: "Status", type: "select", opts: ["todo", "doing", "done"] }, { k: "assignee", label: "Assignee" }, { k: "due_date", label: "Due", type: "date" }],
      onSave: async (v) => { await api(`tasks/${id}`, { method: "PUT", body: v }); route(); } }); };
  });
}

function entryHtml(e) {
  const rows = [["Chief complaint", e.chief_complaint], ["Tongue", e.tongue], ["Pulse", e.pulse], ["Diagnosis", e.diagnosis]]
    .filter(([, v]) => v).map(([k, v]) => `<dt>${k}</dt><dd>${nl(v)}</dd>`).join("")
    + (e.points ? `<dt>Points</dt><dd>${pointChips(e.points)}</dd>` : "")
    + (e.herbs ? `<dt>Herbs / formula</dt><dd>${nl(e.herbs)}</dd>` : "")
    + [["Techniques", e.techniques], ["Response", e.response], ["Next steps", e.next_steps]].filter(([, v]) => v).map(([k, v]) => `<dt>${k}</dt><dd>${nl(v)}</dd>`).join("")
    + (() => { const ms = Object.entries(safeJson(e.measures, {})); return ms.length ? `<dt>Measures</dt><dd>${ms.map(([k, v]) => `<span class="ms-pill">${h(k.replace(" (0-10)", ""))} <b>${h(String(v))}</b>${/0-10/.test(k) ? "/10" : ""}</span>`).join(" ")}</dd>` : ""; })();
  return `<div class="entry ${h(e.kind)}"><div class="when">${fmtDate(e.date)} · ${h(cap(e.kind))}</div>
    ${e.summary ? `<div class="pre"><b>${nl(e.summary)}</b></div>` : ""}${rows ? `<dl class="kv">${rows}</dl>` : ""}${e.kind === "treatment" && e.points && e.id ? treatmentPointsHtml(e) : ""}</div>`;
}
const cap = (s) => (s || "").replace(/^./, (c) => c.toUpperCase());

function safetyCheck(v, flags) {
  const pregnant = flags.some((f) => /pregnan|conceive/i.test(f));
  const blood = flags.some((f) => /thinner|anticoag|bleeding/i.test(f));
  const items = [];
  for (const c of findPointCodes(v.points)) {
    const p = LIB.pointByCode[c];
    if (p && p.cautions) items.push([c, p.cautions]);
  }
  const names = splitList(v.herbs).map((n) => n.replace(/\s*\(.*\)\s*$/, "").replace(/\s+\d.*$/, "").trim().toLowerCase());
  for (const n of names) {
    const f = LIB.formulaByName[n];
    if (f) {
      if (f.cautions) items.push([f.pinyin, f.cautions]);
      for (const [herb] of JSON.parse(f.ingredients || "[]")) { const hb = LIB.herbByName[herb.toLowerCase()]; if (hb && hb.cautions) items.push([`${f.pinyin} → ${hb.pinyin}`, hb.cautions]); }
    }
    const hb = LIB.herbByName[n];
    if (hb && hb.cautions) items.push([hb.pinyin, hb.cautions]);
  }
  if (!items.length && !flags.length) return "";
  const hot = (txt) => (pregnant && /pregnan/i.test(txt)) || (blood && /anticoag|warfarin|bleeding/i.test(txt));
  items.sort((a, b) => hot(b[1]) - hot(a[1]));
  return `<div class="caution"><b>Safety check</b>${flags.length ? ` · intake flags: ${flags.map(h).join(", ")}` : ""}
    ${items.length ? `<ul style="margin:6px 0 0;padding-left:18px">${items.map(([k, t]) => `<li${hot(t) ? ' style="font-weight:700"' : ""}>${h(k)}: ${h(t)}</li>`).join("")}</ul>` : `<div class="small">No library cautions for the points and herbs entered.</div>`}</div>`;
}

let PENDING_ENTRY = null; // set by the diagnosis assistant, opened as a new treatment

function projectLog(p, T) {
  const patient = p.kind === "patient_case";
  const flags = p.intakes.flatMap((it) => splitList(JSON.parse(it.data || "{}").safety_flags));
  T.innerHTML = `<div class="row no-print" style="margin-bottom:14px">
      ${patient ? `<button class="btn primary" data-k="treatment">+ Treatment</button><a class="btn jade" href="#/diagnose/${p.id}">Diagnosis assistant</a>` : ""}
      <button class="btn ${patient ? "" : "primary"}" data-k="${patient ? "note" : "meeting"}">+ ${patient ? "Note" : "Meeting"}</button>
      <button class="btn" data-k="${patient ? "meeting" : "note"}">+ ${patient ? "Meeting" : "Note"}</button>
      <button class="btn" data-k="milestone">+ Milestone</button></div>
    <div class="card">${p.entries.length ? p.entries.map((e) => `<div style="position:relative">${entryHtml(e)}<div class="no-print" style="position:absolute;top:0;right:0"><button class="btn ghost sm" data-ed="${e.id}">Edit</button><button class="btn ghost sm danger" data-del="${e.id}">✕</button></div></div>`).join("")
      : `<div class="empty">${patient ? "No treatments recorded yet." : "No log entries yet."}</div>`}</div>`;
  const open = (kind, e = {}) => {
    const isT = kind === "treatment";
    const fields = [
      { k: "date", label: "Date", type: "date" },
      { k: "kind", label: "Type", type: "select", opts: [["treatment", "Treatment"], ["meeting", "Meeting"], ["note", "Note"], ["milestone", "Milestone"]] },
      { k: "summary", label: isT ? "Summary" : "Summary / notes", type: "textarea", full: true, rows: isT ? 2 : 5 },
    ];
    if (isT) fields.push(
      { k: "chief_complaint", label: "Chief complaint today", full: true },
      { k: "measures", label: "Measures", type: "hidden" },
      { k: "tongue", label: "Tongue" }, { k: "pulse", label: "Pulse" },
      { k: "diagnosis", label: "TCM diagnosis / pattern", full: true },
      { k: "points", label: "Points", full: true, hint: "e.g. LI-4, LR-3, ST-36 (bilateral)" },
      { k: "herbs", label: "Herbs / formula", full: true, hint: "Formula or herb pinyin, comma separated, e.g. Xiao Yao San, Dan Shen" },
      { k: "techniques", label: "Techniques", hint: "moxa, cupping, gua sha, e-stim..." },
      { k: "response", label: "Response / patient feedback" });
    fields.push({ k: "next_steps", label: "Next steps", full: true });
    const helper = isT ? `<div class="full row helper" style="grid-column:1/-1"><select id="frompat"><option value="">Insert suggestions from a pattern...</option>${LIB.data.patterns.map((x) => `<option value="${x.id}">${h(x.name)}</option>`).join("")}</select></div><div class="preview" id="pv"></div>` : "";
    const m = openModal({
      title: e.id ? "Edit entry" : `New ${kind}`, fields, wide: isT, extra: helper,
      values: { date: today(), kind, ...e },
      onInput: isT ? (v, bg) => { $("#pv", bg).innerHTML = safetyCheck(v, flags); } : null,
      onSave: async (v) => {
        v.project_id = p.id;
        if (v.measures === "{}") v.measures = "";
        if (e.id) await api(`entries/${e.id}`, { method: "PUT", body: v }); else await api("entries", { method: "POST", body: v });
        if (p.status === "planned" && v.kind === "treatment") await api(`projects/${p.id}`, { method: "PUT", body: { status: "active" } });
        route();
      },
    });
    if (isT) enhanceTreatmentForm(m, p, e);
    const fp = $("#frompat", m.bg);
    if (fp) fp.onchange = () => {
      const pat = LIB.data.patterns.find((x) => x.id == fp.value); if (!pat) return;
      const F = m.form.elements;
      if (!F.diagnosis.value) F.diagnosis.value = pat.name;
      F.points.value = [F.points.value, findPointCodes(pat.points).join(", ")].filter(Boolean).join(", ");
      const fm = splitList(pat.formulas).map((n) => n.replace(/\s*\(.*\)\s*$/, "")).filter((n) => LIB.formulaByName[n.toLowerCase()]);
      if (fm.length && !F.herbs.value) F.herbs.value = fm[0];
      m.form.dispatchEvent(new Event("input")); fp.value = "";
    };
  };
  $$("[data-k]", T).forEach((b) => b.onclick = () => open(b.dataset.k));
  if (PENDING_ENTRY) { const e = PENDING_ENTRY; PENDING_ENTRY = null; setTimeout(() => open("treatment", e), 50); }
  $$("[data-ed]", T).forEach((b) => b.onclick = () => { const e = p.entries.find((x) => x.id == b.dataset.ed); open(e.kind, e); });
  $$("[data-del]", T).forEach((b) => b.onclick = async () => { if (confirmBox("Delete this entry?")) { await api(`entries/${b.dataset.del}`, { method: "DELETE" }); route(); } });
}

/* ---------------- clients ---------------- */
const CLIENT_FIELDS = [
  { k: "name", label: "Name", req: true },
  { k: "kind", label: "Type", type: "select", opts: ["patient", "client", "partner", "internal"] },
  { k: "email", label: "Email", type: "email" }, { k: "phone", label: "Phone", type: "tel" },
  { k: "dob", label: "Date of birth", type: "date" }, { k: "emergency_contact", label: "Emergency contact" },
  { k: "address", label: "Address", full: true }, { k: "notes", label: "Notes", type: "textarea", full: true },
];
const CS = { q: "", kind: "" };
async function clientsView() {
  const list = await api(`clients?q=${encodeURIComponent(CS.q)}&kind=${CS.kind}`);
  view().innerHTML = `<div class="page-head"><div><h1>Patients &amp; clients</h1><p>Everyone you work with.</p></div><button class="btn primary" id="nc">New record</button></div>
  <div class="row" style="margin-bottom:12px"><div class="seg" id="ck">${[["", "All"], ["patient", "Patients"], ["client", "Clients"], ["partner", "Partners"]].map(([v, t]) => `<button data-v="${v}" class="${CS.kind === v ? "on" : ""}">${t}</button>`).join("")}</div><input id="cq" placeholder="Search..." value="${h(CS.q)}"></div>
  ${list.length ? `<table class="tbl"><thead><tr><th>Name</th><th>Type</th><th>Email</th><th>Phone</th><th>Added</th></tr></thead><tbody>${list.map((c) => `<tr class="click" data-id="${c.id}"><td><b>${h(c.name)}</b></td><td>${pill("kind", c.kind)}</td><td>${h(c.email || "")}</td><td>${h(c.phone || "")}</td><td class="muted">${fmtDate(c.created_at)}</td></tr>`).join("")}</tbody></table>` : `<div class="card empty">No records yet. Accepted intakes create records automatically.</div>`}`;
  $("#nc").onclick = () => openModal({ title: "New record", fields: CLIENT_FIELDS, values: { kind: CS.kind || "patient" }, onSave: async (v) => { const c = await api("clients", { method: "POST", body: v }); location.hash = `#/clients/${c.id}`; } });
  $$("#ck button").forEach((b) => b.onclick = () => { CS.kind = b.dataset.v; clientsView(); });
  let tmr; $("#cq").oninput = (e) => { clearTimeout(tmr); tmr = setTimeout(() => { CS.q = e.target.value; clientsView().then(() => { const i = $("#cq"); i.focus(); i.setSelectionRange(99, 99); }); }, 300); };
  $$("tr.click").forEach((r) => r.onclick = () => location.hash = `#/clients/${r.dataset.id}`);
}
async function clientDetail(id) {
  const [c, projects, intakes] = await Promise.all([api(`clients/${id}`), api(`projects?client_id=${id}`), api(`intakes?client_id=${id}`)]);
  view().innerHTML = `<div class="page-head"><div><a class="small" href="#/clients">← Patients &amp; clients</a><h1>${h(c.name)}</h1><div class="row">${pill("kind", c.kind)}</div></div>
    <div class="row"><button class="btn primary" id="np">New project</button><button class="btn" id="ed">Edit</button><button class="btn danger" id="dl">Delete</button></div></div>
  <div class="grid g2"><div class="card"><h3>Details</h3><dl class="kv">${CLIENT_FIELDS.filter((f) => f.k !== "name" && f.k !== "kind" && c[f.k]).map((f) => `<dt>${f.label}</dt><dd>${h(f.k === "dob" ? fmtDate(c[f.k]) : c[f.k])}</dd>`).join("") || "<dd class='muted'>No details.</dd>"}</dl></div>
  <div><div class="card"><h3>Projects</h3>${projects.length ? `<ul class="list">${projects.map((p) => `<li>${pill("kind", p.kind)}<a class="grow" href="#/projects/${p.id}">${h(p.title)}</a>${pill("status", p.status)}</li>`).join("")}</ul>` : `<div class="empty">None yet.</div>`}</div>
  <div class="card"><h3>Intake forms</h3>${intakes.length ? `<ul class="list">${intakes.map((i) => `<li><a href="#/intakes/${i.id}">${h(lab("kind", i.kind))} intake</a><span class="muted small">${fmtDate(i.submitted_at)}</span></li>`).join("")}</ul>` : `<div class="empty">None.</div>`}</div>
  <div id="client-sched"></div><div id="client-billing"></div><div id="client-progress"></div>
  ${can.owner() ? `<p class="small no-print"><a href="#/settings/audit/client/${id}">Who has opened or changed this record →</a></p>` : ""}</div></div>`;
  clientProgressCard(id, $("#client-progress")).catch((e) => console.error(e));
  clientScheduleCard(id, $("#client-sched")).catch((e) => console.error(e));
  clientBillingCard(id, $("#client-billing")).catch((e) => console.error(e));
  $("#ed").onclick = () => openModal({ title: "Edit record", fields: CLIENT_FIELDS, values: c, onSave: async (v) => { await api(`clients/${id}`, { method: "PUT", body: v }); route(); } });
  $("#dl").onclick = async () => { if (confirmBox("Delete this record? Projects stay but are unlinked. Invoices and payments are kept under the person's name.")) { await api(`clients/${id}`, { method: "DELETE" }); location.hash = "#/clients"; } };
  $("#np").onclick = () => newProject({ client_id: id, kind: c.kind === "patient" ? "patient_case" : "client_project", title: c.kind === "patient" ? `${c.name} - ` : "" });
}

/* ---------------- library ---------------- */
const LIBDEF = {
  points: { title: "Acupuncture points", filter: "meridian", label: (x) => `${x.code} ${x.pinyin}`, sub: (x) => x.english,
    fields: [{ k: "code", label: "Code", req: true, hint: "e.g. LI-4" }, { k: "meridian", label: "Channel" }, { k: "pinyin", label: "Pinyin" }, { k: "hanzi", label: "Chinese characters" }, { k: "english", label: "English name", full: true },
      { k: "location", label: "Location", type: "textarea", full: true }, { k: "actions", label: "Actions", type: "textarea", full: true }, { k: "indications", label: "Indications", type: "textarea", full: true },
      { k: "needling", label: "Needling", full: true }, { k: "cautions", label: "Cautions / contraindications", full: true }, { k: "tags", label: "Categories", full: true, hint: "yuan-source, back-shu..." }, { k: "notes", label: "Your notes", type: "textarea", full: true }] },
  herbs: { title: "Herbs", filter: "category", label: (x) => x.pinyin, sub: (x) => `${x.common || ""} · ${x.category || ""}`,
    fields: [{ k: "pinyin", label: "Pinyin", req: true }, { k: "hanzi", label: "Chinese characters" }, { k: "common", label: "Common name" }, { k: "pharmaceutical", label: "Pharmaceutical name" },
      { k: "category", label: "Category" }, { k: "nature", label: "Nature (temperature)" }, { k: "flavor", label: "Flavor" }, { k: "channels", label: "Channels entered" },
      { k: "actions", label: "Actions", type: "textarea", full: true }, { k: "indications", label: "Indications", type: "textarea", full: true }, { k: "dosage", label: "Dosage" },
      { k: "cautions", label: "Cautions / contraindications", type: "textarea", full: true }, { k: "notes", label: "Your notes", type: "textarea", full: true }] },
  formulas: { title: "Formulas", filter: "category", label: (x) => x.pinyin, sub: (x) => x.english,
    fields: [{ k: "pinyin", label: "Pinyin", req: true }, { k: "hanzi", label: "Chinese characters" }, { k: "english", label: "English name", full: true }, { k: "category", label: "Category" }, { k: "source_text", label: "Source text" },
      { k: "ingredients", label: "Ingredients", type: "textarea", full: true, rows: 6, hint: "One per line: Herb | dose | role" },
      { k: "actions", label: "Actions", type: "textarea", full: true }, { k: "indications", label: "Indications", type: "textarea", full: true }, { k: "tongue", label: "Tongue" }, { k: "pulse", label: "Pulse" },
      { k: "cautions", label: "Cautions", type: "textarea", full: true }, { k: "notes", label: "Your notes / modifications", type: "textarea", full: true }] },
  patterns: { title: "Patterns", filter: "organ", label: (x) => x.name, sub: (x) => `${x.organ} · ${x.category}`,
    fields: [{ k: "name", label: "Pattern name", req: true, full: true }, { k: "organ", label: "Organ / system" }, { k: "category", label: "Category", hint: "Excess, deficiency..." },
      { k: "signs", label: "Signs & symptoms", type: "textarea", full: true }, { k: "tongue", label: "Tongue" }, { k: "pulse", label: "Pulse" }, { k: "principle", label: "Treatment principle", full: true },
      { k: "points", label: "Points", full: true, hint: "Point codes, comma separated" }, { k: "formulas", label: "Formulas", full: true, hint: "Formula pinyin, comma separated" }, { k: "notes", label: "Your notes", type: "textarea", full: true }] },
};
const LS = { q: "", f: "" };
let lastLibType = "";

async function libraryView(type, id) {
  if (!LIBDEF[type]) type = "points";
  if (type !== lastLibType) { LS.q = ""; LS.f = ""; lastLibType = type; }
  const D = LIBDEF[type];
  const all = (await lib())[type];
  const filterVals = [...new Set(all.map((x) => x[D.filter]).filter(Boolean))].sort();
  const words = LS.q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = all.filter((x) => (!LS.f || x[D.filter] === LS.f) && words.every((w) => Object.values(x).join(" ").toLowerCase().includes(w)));
  const cur = id ? all.find((x) => x.id === id) : null;
  view().innerHTML = `<div class="page-head"><div><h1>${D.title}</h1><p>${all.length} entries · searchable by any field, including indications and your notes.</p></div><button class="btn primary" id="add">Add ${type.slice(0, -1)}</button></div>
  <div class="lib"><div class="listpane"><div class="filters"><input id="lq" placeholder="Search ${type}..." value="${h(LS.q)}">
    <select id="lf"><option value="">All ${D.filter === "organ" ? "organs" : D.filter === "meridian" ? "channels" : "categories"}</option>${filterVals.map((v) => `<option${v === LS.f ? " selected" : ""}>${h(v)}</option>`).join("")}</select>
    <div class="small muted">${list.length} shown</div></div>
    <div class="items">${list.map((x) => `<a class="item ${cur && cur.id === x.id ? "on" : ""} ${type === "herbs" ? "with-thumb" : ""}" href="#/library/${type}/${x.id}">${type === "herbs" ? `<span class="thumb" lang="zh-Hans">${h((x.hanzi || "").slice(0, 1))}<img src="/api/images/herbs/${x.id}" loading="lazy" alt="" onerror="this.remove()"></span>` : ""}<b>${h(D.label(x))}</b>${x.hanzi ? ` <span class="hanzi">${h(x.hanzi)}</span>` : ""}${x.cautions ? ' <span title="Has cautions" style="color:var(--warn)">⚠</span>' : ""}<small>${h(D.sub(x) || "")}</small></a>`).join("") || `<div class="empty">No matches.</div>`}</div></div>
  <div class="detail">${cur ? libDetail(type, cur) : `<div class="card empty">Select an entry on the left.</div>`}
    <div class="disclaimer">Reference material for trained practitioners. Verify locations, dosages, contraindications, drug interactions and the legal status of herbs in your jurisdiction against authoritative texts before use.</div></div></div>`;
  let tmr;
  $("#lq").oninput = (e) => { clearTimeout(tmr); tmr = setTimeout(() => { LS.q = e.target.value; libraryView(type, id).then(() => { const i = $("#lq"); i.focus(); i.setSelectionRange(99, 99); }); }, 200); };
  $("#lf").onchange = (e) => { LS.f = e.target.value; libraryView(type, id); };
  $("#add").onclick = () => libEdit(type);
  if (cur) {
    wireMedia(view());
    $("#led").onclick = () => libEdit(type, cur);
    $("#ldel").onclick = async () => { if (confirmBox(`Delete ${D.label(cur)} from your library?`)) { await api(`${type}/${cur.id}`, { method: "DELETE" }); libReset(); location.hash = `#/library/${type}`; } };
  }
  if (!id && list[0] && window.innerWidth > 980) location.replace(`#/library/${type}/${list[0].id}`);
}

function libEdit(type, cur) {
  const D = LIBDEF[type];
  const values = { ...(cur || {}) };
  if (type === "formulas" && cur) values.ingredients = JSON.parse(cur.ingredients || "[]").map((r) => r.join(" | ")).join("\n");
  openModal({ title: cur ? `Edit ${D.label(cur)}` : `Add ${type.slice(0, -1)}`, fields: D.fields, values, wide: true,
    onSave: async (v) => {
      if (type === "formulas") v.ingredients = JSON.stringify(v.ingredients.split("\n").map((l) => l.split("|").map((s) => s.trim())).filter((r) => r[0]).map((r) => [r[0], r[1] || "", r[2] || ""]));
      const r = cur ? await api(`${type}/${cur.id}`, { method: "PUT", body: v }) : await api(type, { method: "POST", body: v });
      libReset(); toast("Saved"); location.hash = `#/library/${type}/${r.id}`; route();
    } });
}

function kv(pairs) { return `<dl class="kv">${pairs.filter(([, v]) => v).map(([k, v, raw]) => `<dt>${k}</dt><dd>${raw ? v : nl(v)}</dd>`).join("")}</dl>`; }
function caution(t) { return t ? `<div class="caution"><b>Cautions:</b> ${h(t)}</div>` : ""; }
const hasCode = (text, code) => findPointCodes(text).includes(code.toUpperCase());

function libDetail(type, x) {
  const L = LIB.data;
  const head = (title, sub) => `<div class="row"><div class="grow"><h1>${title}</h1><div class="muted">${sub}</div></div><button class="btn" id="led">Edit</button><button class="btn danger" id="ldel">Delete</button></div>`;
  const tag = x.source === "seed" ? `<span class="pill" title="From the starter library">starter</span>` : `<span class="pill practice">your entry</span>`;
  if (type === "points") {
    const pats = L.patterns.filter((p) => hasCode(p.points, x.code));
    return `<div class="card">${head(`${h(x.code)} · ${h(x.pinyin)} <span class="hanzi">${h(x.hanzi || "")}</span>`, `${h(x.english)} · ${h(x.meridian)} channel ${tag}`)}
      ${caution(x.cautions)}
      <div class="media-row">${calligraphy(x.hanzi, x.pinyin, x.english)}${pointDiagram(x.code)}</div>
      ${kv([["Location", x.location], ["Actions", x.actions], ["Indications", x.indications], ["Needling", x.needling], ["Categories", x.tags], ["Your notes", x.notes]])}
      ${pats.length ? `<h3 style="margin-top:16px">Appears in patterns</h3>${pats.map((p) => `<a class="chip" href="#/library/patterns/${p.id}">${h(p.name)}</a>`).join("")}` : ""}
      <h3 style="margin-top:16px">Your photos</h3>${photoBlock("points", x, { compact: true })}</div>`;
  }
  if (type === "herbs") {
    const fs = L.formulas.filter((f) => JSON.parse(f.ingredients || "[]").some((r) => LIB.herbByName[r[0].toLowerCase()] === x));
    return `<div class="card">${head(`${h(x.pinyin)} <span class="hanzi">${h(x.hanzi || "")}</span>`, `${h(x.common || "")} · <i>${h(x.pharmaceutical || "")}</i> ${tag}`)}
      ${caution(x.cautions)}
      <div class="media-row">${photoBlock("herbs", x, { fetch: true, placeholder: `<span class="ph-hz" lang="zh-Hans">${h(x.hanzi || "")}</span><span class="muted small">No photo yet. Connect to the internet to fetch one, or upload your own.</span>` })}${calligraphy(x.hanzi, x.pinyin, x.common)}</div>
      ${kv([["Category", x.category], ["Nature", x.nature], ["Flavor", x.flavor], ["Channels", x.channels], ["Actions", x.actions], ["Indications", x.indications], ["Dosage", x.dosage], ["Your notes", x.notes]])}
      ${fs.length ? `<h3 style="margin-top:16px">Used in formulas</h3>${fs.map((f) => `<a class="chip" href="#/library/formulas/${f.id}">${h(f.pinyin)}</a>`).join("")}` : ""}</div>`;
  }
  if (type === "formulas") {
    const ing = JSON.parse(x.ingredients || "[]");
    const herbCautions = ing.map(([n]) => LIB.herbByName[n.toLowerCase()]).filter((hb) => hb && hb.cautions);
    const pats = L.patterns.filter((p) => splitList(p.formulas).some((n) => n.replace(/\s*\(.*\)\s*$/, "").toLowerCase() === x.pinyin.toLowerCase()));
    return `<div class="card">${head(`${h(x.pinyin)} <span class="hanzi">${h(x.hanzi || "")}</span>`, `${h(x.english || "")} ${tag}`)}
      ${caution(x.cautions)}
      <div class="media-row">${calligraphy(x.hanzi, x.pinyin, x.english)}<div class="ing-strip">${ing.map(([n, d]) => { const hb = LIB.herbByName[n.toLowerCase()]; return hb ? `<a class="ing" href="#/library/herbs/${hb.id}" data-tip="<b>${h(hb.pinyin)}</b> ${h(hb.hanzi || "")}<br>${h(d)}"><span class="ing-img"><img src="/api/images/herbs/${hb.id}?fetch=1" loading="lazy" alt="" onerror="this.remove()"><span class="ing-hz" lang="zh-Hans">${h((hb.hanzi || "").slice(0, 2))}</span></span><span class="ing-name">${h(n)}</span></a>` : ""; }).join("")}</div></div>
      ${kv([["Category", x.category], ["Source", x.source_text]])}
      <h3 style="margin-top:14px">Ingredients</h3>
      <table class="tbl ingredients"><thead><tr><th>Herb</th><th>Dose</th><th>Role</th></tr></thead><tbody>${ing.map(([n, d, r]) => { const hb = LIB.herbByName[n.toLowerCase()]; return `<tr><td>${hb ? `<a href="#/library/herbs/${hb.id}">${h(n)}</a> <span class="hanzi small">${h(hb.hanzi || "")}</span>` : h(n)}</td><td>${h(d)}</td><td>${h(r)}</td></tr>`; }).join("")}</tbody></table>
      <div style="height:12px"></div>
      ${kv([["Actions", x.actions], ["Indications", x.indications], ["Tongue", x.tongue], ["Pulse", x.pulse], ["Your notes", x.notes]])}
      ${herbCautions.length ? `<h3 style="margin-top:16px">Ingredient cautions</h3><ul class="small">${herbCautions.map((hb) => `<li><b>${h(hb.pinyin)}:</b> ${h(hb.cautions)}</li>`).join("")}</ul>` : ""}
      ${pats.length ? `<h3 style="margin-top:16px">Used for patterns</h3>${pats.map((p) => `<a class="chip" href="#/library/patterns/${p.id}">${h(p.name)}</a>`).join("")}` : ""}</div>`;
  }
  // patterns
  return `<div class="card">${head(h(x.name), `${h(x.organ)} · ${h(x.category)} ${tag}`)}
    ${findPointCodes(x.points).length ? `<div class="media-row pattern-map"><div><h3>Suggested points</h3>${pointsBodyMap(findPointCodes(x.points))}<div class="small muted">Schematic: click a point to open it.</div></div></div>` : ""}
    ${kv([["Signs & symptoms", x.signs], ["Tongue", x.tongue], ["Pulse", x.pulse], ["Treatment principle", x.principle],
          ["Points", pointChips(x.points), true], ["Formulas", nameChips(x.formulas, "formulas"), true], ["Your notes", x.notes]])}
    <div style="margin-top:14px" class="no-print"><button class="btn" onclick="newProject({kind:'patient_case'})">Start a patient case</button></div></div>`;
}

/* ---------------- settings ---------------- */
async function settingsView() {
  const [s, b] = await Promise.all([api("settings"), can.owner() ? api("backup") : Promise.resolve(null)]);
  view().innerHTML = `<div class="page-head"><div><h1>Settings &amp; backup</h1></div></div>
  <div class="grid g2">
    <div class="card"><h3>Practice</h3><form id="sf" class="form">
      <label class="full">Practice name<input name="practice_name" value="${h(s.practice_name || "")}"></label>
      <label class="full">Practitioner (default owner)<input name="practitioner" value="${h(s.practitioner || "")}"></label>
      <div><button class="btn primary">Save</button></div></form></div>
    ${b ? `<div class="card"><h3>Backups</h3>
      <p class="small">A backup is made automatically the first time you start the app each day (last 30 kept) in the backups folder on this computer. For a copy to keep somewhere else (USB drive, cloud storage), download an <b>encrypted backup</b>: it's locked with a password you choose.</p>
      <div class="row"><button class="btn primary" id="ebk">Download encrypted backup</button><button class="btn" id="rbk">Restore from backup</button></div>
      <div class="row" style="margin-top:8px"><button class="btn sm" id="bk">Back up now (this computer)</button><button class="btn sm" id="ex">Export everything (JSON)</button></div>
      <p class="small muted" style="word-break:break-all">Folder: ${h(b.folder)}</p>
      <ul class="list small">${b.files.filter((f) => f.endsWith(".db")).slice(0, 6).map((f) => `<li>${h(f)}</li>`).join("")}</ul></div>` : ""}
    <div id="sec-card" class="span-all"></div>
    <div class="card"><h3>Billing &amp; taxes</h3>
      <p class="small">Price list, invoice details, payment terms and sales tax are set on the Billing page. Your tax profile and set-aside rate are on the Practice taxes page.</p>
      <div class="row"><a class="btn" href="#/billing">Billing</a><button class="btn" id="bset">Billing settings</button><a class="btn" href="#/taxes">Practice taxes</a></div></div>
    <div class="card"><h3>Herb photos</h3>
      <p class="small">Herb pages show a free-licensed photo of the plant, mineral or animal source from Wikimedia Commons, with the photographer and licence credited. Each photo is downloaded once and then stored in your data folder, so it works offline. You can upload your own photo for any herb, point or formula.</p>
      <label class="toggle" style="margin-bottom:10px"><input type="checkbox" id="fi" ${s.fetch_images === "0" ? "" : "checked"}> Fetch photos from Wikimedia Commons when online</label>
      <div class="row"><button class="btn" id="dlall">Download all herb photos now</button></div>
      <div id="dlout" style="margin-top:10px"></div></div>
    <div class="card"><h3>Intake on a tablet or phone</h3>
      <p class="small">Start the app with <b>Start MeridianDesk (network intake).bat</b>. The window shows an address like <code>http://192.168.1.20:8765/intake</code>. Open that on any device on the same Wi-Fi. Those devices can only see and submit intake forms; the rest of the app stays private to this computer.</p>
      <p class="small">Windows may ask to allow Python through the firewall the first time: allow it on <b>Private</b> networks only.</p></div>
    <div class="card"><h3>Privacy</h3>
      <p class="small">Patient health information is stored in <code>data/meridiandesk.db</code> on this computer, not in the cloud. Protect it: turn on BitLocker (or Device Encryption), use a Windows password, and keep backups encrypted. Check your local health-privacy rules (e.g. HIPAA, PIPEDA, GDPR) for record-keeping requirements.</p></div>
  </div>`;
  $("#sf").onsubmit = async (e) => { e.preventDefault(); await api("settings", { method: "PUT", body: { practice_name: e.target.practice_name.value, practitioner: e.target.practitioner.value } }); $("#practice-name").textContent = e.target.practice_name.value; toast("Saved"); };
  $("#fi").onchange = async (e) => { await api("settings", { method: "PUT", body: { fetch_images: e.target.checked ? "1" : "0" } }); toast("Saved"); };
  $("#dlall").onclick = (e) => downloadAllHerbPhotos(e.target, $("#dlout"));
  $("#bset").onclick = () => billingSettingsModal(s);
  if ($("#ebk")) { $("#ebk").onclick = encryptedBackupModal; $("#rbk").onclick = restoreBackupModal; }
  securitySettingsCard($("#sec-card")).catch((e) => console.error(e));
  if ($("#bk")) $("#bk").onclick = async () => { const r = await api("backup", { method: "POST" }); toast(`Backup saved: ${r.file}`); settingsView(); };
  if ($("#ex")) $("#ex").onclick = async () => {
    const data = await api("export");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = `meridiandesk-export-${today()}.json`; a.click();
  };
}

/* ---------------- global search ---------------- */
function setupSearch() {
  const inp = $("#gsearch"), box = $("#gresults");
  let tmr;
  const groups = [["projects", "Projects", (x) => `#/projects/${x.id}`, (x) => x.title],
    ["clients", "Patients & clients", (x) => `#/clients/${x.id}`, (x) => x.name],
    ["intakes", "Intakes", (x) => `#/intakes/${x.id}`, (x) => `${x.name} · ${lab("kind", x.kind)}`],
    ["points", "Points", (x) => `#/library/points/${x.id}`, (x) => `${x.code} ${x.pinyin} · ${x.english}`],
    ["herbs", "Herbs", (x) => `#/library/herbs/${x.id}`, (x) => `${x.pinyin} · ${x.common}`],
    ["formulas", "Formulas", (x) => `#/library/formulas/${x.id}`, (x) => `${x.pinyin} · ${x.english}`],
    ["patterns", "Patterns", (x) => `#/library/patterns/${x.id}`, (x) => x.name]];
  inp.oninput = () => {
    clearTimeout(tmr);
    tmr = setTimeout(async () => {
      const q = inp.value.trim();
      if (!q) { box.hidden = true; return; }
      const r = await api(`search?q=${encodeURIComponent(q)}`);
      const html = groups.filter(([k]) => r[k] && r[k].length).map(([k, t, href, txt]) => `<div class="grp">${t}</div>${r[k].map((x) => `<a href="${href(x)}">${h(txt(x))}</a>`).join("")}`).join("");
      box.innerHTML = html || `<div class="empty">No results</div>`;
      box.hidden = false;
    }, 220);
  };
  inp.onkeydown = (e) => { if (e.key === "Escape") { box.hidden = true; inp.blur(); } if (e.key === "Enter") { const a = $("a", box); if (a) { location.hash = a.getAttribute("href"); inp.value = ""; } } };
  box.onclick = () => { box.hidden = true; inp.value = ""; };
  document.addEventListener("click", (e) => { if (!e.target.closest(".search")) box.hidden = true; });
  document.addEventListener("keydown", (e) => { if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); inp.focus(); } });
}

/* ---------------- theme ---------------- */
function setupTheme() {
  const get = () => { try { return localStorage.getItem("mdesk-theme") || "auto"; } catch (e) { return "auto"; } };
  const apply = (t) => {
    if (t === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
    try { localStorage.setItem("mdesk-theme", t); } catch (e) {}
    $$("#theme-switch button").forEach((b) => b.classList.toggle("on", b.dataset.t === t));
  };
  $$("#theme-switch button").forEach((b) => b.onclick = () => apply(b.dataset.t));
  apply(get());
}

/* ---------------- boot ---------------- */
// Start after all scripts (including diagnose.js) have loaded
document.addEventListener("DOMContentLoaded", function boot() {
  setupTheme();
  setupSearch();
  $("#new-project").onclick = () => newProject();
  fetch("/api/public/info").then((r) => r.json()).then((s) => { if (s.practice_name) $("#practice-name").textContent = s.practice_name; }).catch(() => {});
  secInit().finally(() => {
    window.addEventListener("hashchange", route);
    route();
  });
});
