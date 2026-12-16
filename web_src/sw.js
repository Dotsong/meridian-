/* MeridianDesk online demo - service worker.
   Answers every /api/ request inside the browser using SQLite (sql.js), so the
   same front end as the desktop app runs on a static host. Each visitor gets
   their own copy of the fictional demo database, kept in this browser only. */
importScripts("/vendor/sql-wasm.js");

const DEMO_VERSION = "__DEMO_VERSION__";
const IDB_NAME = "meridiandesk-demo", IDB_STORE = "kv";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

/* ---------------- storage ---------------- */
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(IDB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(IDB_STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function kv(op, key, val) {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction(IDB_STORE, op === "get" ? "readonly" : "readwrite");
    const st = tx.objectStore(IDB_STORE);
    const r = op === "get" ? st.get(key) : op === "del" ? st.delete(key) : st.put(val, key);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

let SQL = null, DB = null, loading = null, queue = Promise.resolve(), saveTimer = null;
async function getDb() {
  if (DB) return DB;
  if (!loading) loading = (async () => {
    SQL = SQL || await initSqlJs({ locateFile: (f) => "/vendor/" + f });
    const saved = await kv("get", "db");
    if (saved && saved.version === DEMO_VERSION) DB = new SQL.Database(new Uint8Array(saved.bytes));
    else DB = await freshDb();
    return DB;
  })().finally(() => { loading = null; });
  return loading;
}
async function freshDb() {
  const buf = await fetch("/demo.db?v=" + DEMO_VERSION, { cache: "no-cache" }).then((r) => r.arrayBuffer());
  const db = new SQL.Database(new Uint8Array(buf));
  // Move the sample dates so "today" in the data is the day the demo is opened.
  const base = one(db, "SELECT value FROM settings WHERE key='demo_base'");
  const days = Math.round((Date.now() - Date.parse(base + "T12:00:00")) / 864e5);
  if (days) {
    const s = (days > 0 ? "+" : "") + days + " days";
    const shift = { entries: ["date", "created_at"], tasks: ["due_date", "created_at"], projects: ["start_date", "due_date", "created_at", "updated_at"],
      intakes: ["submitted_at"], clients: ["created_at"], invoices: ["date", "due_date", "created_at"], payments: ["date", "created_at"],
      expenses: ["date", "created_at"], billing_accounts: ["opened_on", "closed_on", "created_at"], tax_payments: ["date", "created_at"] };
    for (const [t, cols] of Object.entries(shift)) for (const c of cols) {
      const fn = /_at$/.test(c) ? "datetime" : "date";
      db.run(`UPDATE ${t} SET ${c}=${fn}(${c}, ?) WHERE ${c} IS NOT NULL AND ${c}!=''`, [s]);
    }
  }
  // Demo tax payments: put the estimated-tax payments on the three most recent federal due dates,
  // and give each row the period it pays for.
  const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const now = new Date(), y = now.getFullYear(), todayIso = iso(now);
  const dues = [];
  for (const yr of [y - 1, y]) dues.push([`${yr}-01-15`, yr - 1, "Q4"], [`${yr}-04-15`, yr, "Q1"], [`${yr}-06-15`, yr, "Q2"], [`${yr}-09-15`, yr, "Q3"]);
  const past = dues.filter(([d]) => d < todayIso).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 3).reverse();
  all(db, "SELECT id FROM tax_payments WHERE kind='estimated_income' AND confirmation LIKE 'IRS-DEMO-%' ORDER BY date").forEach((r, k) => {
    const p = past[k]; if (!p) return;
    const paid = iso(new Date(new Date(p[0] + "T12:00").getTime() - 2 * 864e5));
    db.run("UPDATE tax_payments SET date=?, tax_year=?, period=? WHERE id=?", [paid, p[1], p[2], r.id]);
  });
  db.run("UPDATE tax_payments SET tax_year=CAST(strftime('%Y', date) AS INTEGER), period='Q' || ((CAST(strftime('%m', date) AS INTEGER) + 2) / 3) WHERE period='' OR period IS NULL");
  // appointments move in whole weeks so Mondays stay Mondays
  const weeks = Math.round(days / 7) * 7;
  if (weeks) db.run(`UPDATE appointments SET start=strftime('%Y-%m-%dT%H:%M', start, ?), "end"=strftime('%Y-%m-%dT%H:%M', "end", ?) WHERE start IS NOT NULL AND start!=''`, [`${weeks > 0 ? "+" : ""}${weeks} days`, `${weeks > 0 ? "+" : ""}${weeks} days`]);
  db.run("DELETE FROM settings WHERE key='demo_base'");
  await persist(db);
  return db;
}
async function persist(db = DB) {
  await kv("put", "db", { version: DEMO_VERSION, bytes: db.export().buffer });
}
function schedulePersist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => persist().catch(() => {}), 300);
}

/* ---------------- sql helpers ---------------- */
function all(db, sql, args = []) {
  const st = db.prepare(sql); st.bind(args);
  const out = []; while (st.step()) out.push(st.getAsObject()); st.free(); return out;
}
function get(db, sql, args = []) { return all(db, sql, args)[0] || null; }
function one(db, sql, args = []) { const r = get(db, sql, args); return r ? Object.values(r)[0] : null; }
function run(db, sql, args = []) { db.run(sql, args); return one(db, "SELECT last_insert_rowid()"); }

class Created { constructor(body) { this.body = body; } }
const created = (b) => new Created(b);
class ApiError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

/* ---------------- same rules as server.py ---------------- */
const WRITABLE = {
  clients: ["name", "kind", "email", "phone", "dob", "address", "emergency_contact", "notes"],
  projects: ["title", "kind", "status", "priority", "client_id", "owner", "start_date", "due_date", "budget", "description", "goals", "pattern_ids", "icd10", "completed_at", "outcome"],
  tasks: ["project_id", "title", "status", "assignee", "due_date", "sort"],
  entries: ["project_id", "kind", "date", "summary", "chief_complaint", "tongue", "pulse", "diagnosis", "points", "herbs", "techniques", "response", "next_steps", "measures"],
  intakes: ["kind", "status", "name", "email", "phone", "summary", "data", "client_id", "project_id"],
  points: ["code", "pinyin", "hanzi", "english", "meridian", "location", "actions", "indications", "needling", "cautions", "tags", "notes"],
  herbs: ["pinyin", "hanzi", "common", "pharmaceutical", "category", "nature", "flavor", "channels", "actions", "indications", "dosage", "cautions", "notes"],
  formulas: ["pinyin", "hanzi", "english", "category", "source_text", "ingredients", "actions", "indications", "tongue", "pulse", "cautions", "notes"],
  patterns: ["name", "organ", "category", "signs", "tongue", "pulse", "principle", "points", "formulas", "notes"],
  billing_accounts: ["client_id", "status", "opened_on", "closed_on", "payment_terms", "insurance", "notes"],
  invoices: ["number", "client_id", "bill_to", "project_id", "date", "due_date", "status", "items", "subtotal_cents", "tax_cents", "total_cents", "notes", "dx"],
  payments: ["client_id", "payer", "invoice_id", "date", "amount_cents", "method", "reference", "notes"],
  expenses: ["date", "vendor", "category", "description", "amount_cents", "method", "deductible", "receipt", "notes"],
  tax_payments: ["date", "tax_year", "period", "agency", "kind", "amount_cents", "confirmation", "notes"],
  appointments: ["client_id", "project_id", "title", "kind", "status", "start", "end", "duration", "room", "notes"],
};
const SEARCH_COLS = {
  clients: ["name", "email", "phone", "notes"], projects: ["title", "description", "goals", "owner"],
  intakes: ["name", "email", "summary", "data"],
  points: ["code", "pinyin", "hanzi", "english", "meridian", "actions", "indications", "tags", "notes"],
  herbs: ["pinyin", "hanzi", "common", "pharmaceutical", "category", "actions", "indications", "channels", "notes"],
  formulas: ["pinyin", "hanzi", "english", "category", "ingredients", "actions", "indications", "notes"],
  patterns: ["name", "organ", "signs", "principle", "points", "formulas", "notes"],
  invoices: ["number", "bill_to", "items", "notes"], payments: ["payer", "reference", "notes"],
  expenses: ["vendor", "category", "description", "notes"], tax_payments: ["agency", "period", "confirmation", "notes"],
  appointments: ["title", "notes", "room"],
};
const ORDER = { clients: "name COLLATE NOCASE", projects: "updated_at DESC", tasks: "status='done', sort, id", entries: "date DESC, id DESC",
  intakes: "submitted_at DESC", points: "id", herbs: "category, pinyin", formulas: "category, pinyin", patterns: "organ, name",
  billing_accounts: "id", invoices: "date DESC, id DESC", payments: "date DESC, id DESC", expenses: "date DESC, id DESC", tax_payments: "date DESC, id DESC",
  appointments: "start IS NULL, start, id" };
const SETTING_KEYS = ["practice_name", "practitioner", "default_owner", "fetch_images", "billing_prices", "sales_tax_rate", "payment_terms", "invoice_prefix",
  "practice_address", "practice_phone", "practice_email", "invoice_footer", "tax_profile", "tax_set_aside_pct",
  "sched_hours", "sched_slot", "sched_days", "sched_rooms", "sched_durations",
  "provider_name", "provider_credentials", "provider_npi", "practice_npi", "provider_license", "provider_tax_id", "place_of_service", "lock_minutes"];

function clean(table, body) {
  const out = {};
  for (const c of WRITABLE[table]) if (c in body) {
    let v = body[c];
    if (v && typeof v === "object") v = JSON.stringify(v);
    if (v === "" && c.endsWith("_id")) v = null;
    if (typeof v === "boolean") v = v ? 1 : 0;
    if (v === undefined) v = null;
    out[c] = v;
  }
  return out;
}
function touch(db, table, data) {
  if ((table === "tasks" || table === "entries") && data.project_id)
    db.run("UPDATE projects SET updated_at=datetime('now','localtime') WHERE id=?", [data.project_id]);
}
function listRows(db, table, q) {
  let where = [], args = [];
  const text = (q.q || "").trim();
  if (text && SEARCH_COLS[table]) for (const word of text.split(/\s+/)) {
    where.push("(" + SEARCH_COLS[table].map((c) => `${c} LIKE ?`).join(" OR ") + ")");
    SEARCH_COLS[table].forEach(() => args.push(`%${word}%`));
  }
  for (const key of ["status", "kind", "meridian", "category", "organ", "project_id", "client_id", "invoice_id", "tax_year"])
    if (q[key] !== undefined && q[key] !== "" && WRITABLE[table].includes(key)) { where.push(`${key}=?`); args.push(q[key]); }
  if (table === "appointments") {
    if (q.from) { where.push("start >= ?"); args.push(q.from); }
    if (q.to) { where.push("start < ?"); args.push(q.to); }
  }
  let sql = `SELECT * FROM ${table}`, order = ORDER[table];
  if (table === "projects") {
    sql = "SELECT p.*, c.name AS client_name, (SELECT COUNT(*) FROM tasks t WHERE t.project_id=p.id) AS task_count, " +
      "(SELECT COUNT(*) FROM tasks t WHERE t.project_id=p.id AND t.status='done') AS tasks_done, " +
      "(SELECT MAX(date) FROM entries e WHERE e.project_id=p.id) AS last_entry FROM projects p LEFT JOIN clients c ON c.id=p.client_id";
    where = where.map((w) => w.endsWith("=?") ? w.replace(/^status=/, "p.status=").replace(/^kind=/, "p.kind=").replace(/^client_id=/, "p.client_id=") : w)
      .map((w) => w.replace("title LIKE", "p.title LIKE").replace("description LIKE", "p.description LIKE"));
    order = "p.updated_at DESC";
  }
  if (where.length) sql += " WHERE " + where.join(" AND ");
  sql += ` ORDER BY ${order} LIMIT ${Math.min(parseInt(q.limit || 1000, 10) || 1000, 5000)}`;
  return all(db, sql, args);
}
function projectDetail(db, pid) {
  const p = get(db, "SELECT p.*, c.name AS client_name FROM projects p LEFT JOIN clients c ON c.id=p.client_id WHERE p.id=?", [pid]);
  if (!p) throw new ApiError(404, "Project not found");
  p.tasks = all(db, "SELECT * FROM tasks WHERE project_id=? ORDER BY status='done', sort, id", [pid]);
  p.entries = all(db, "SELECT * FROM entries WHERE project_id=? ORDER BY date DESC, id DESC", [pid]);
  p.intakes = all(db, "SELECT * FROM intakes WHERE project_id=?", [pid]);
  const ids = String(p.pattern_ids || "").split(",").map((x) => x.trim()).filter((x) => /^\d+$/.test(x)).map(Number);
  p.patterns = ids.length ? all(db, `SELECT * FROM patterns WHERE id IN (${ids.map(() => "?").join(",")})`, ids) : [];
  if (p.client_id) p.client = get(db, "SELECT * FROM clients WHERE id=?", [p.client_id]);
  return p;
}
function convertIntake(db, iid, body) {
  const it = get(db, "SELECT * FROM intakes WHERE id=?", [iid]);
  if (!it) throw new ApiError(404, "Intake not found");
  let answers = {}; try { answers = JSON.parse(it.data || "{}"); } catch (e) {}
  let clientId = body.client_id || it.client_id;
  if (!clientId && it.kind !== "practice") {
    const ckind = { patient: "patient", client_request: "client" }[it.kind];
    clientId = run(db, "INSERT INTO clients(name,kind,email,phone,dob,address,emergency_contact,notes) VALUES (?,?,?,?,?,?,?,?)",
      [it.name, ckind, it.email, it.phone, answers.dob || "", answers.address || "", answers.emergency_contact || "", `Created from intake #${iid}`]);
  }
  const pkind = { patient: "patient_case", client_request: "client_project", practice: "practice" }[it.kind];
  const title = body.title || {
    patient_case: `${it.name} - ${String(answers.chief_complaint || "Treatment plan").slice(0, 60)}`,
    client_project: answers.project_title || `${it.name} request`,
    practice: answers.project_title || String(it.summary || "").slice(0, 60) || "Practice project",
  }[pkind];
  const desc = Object.entries(answers).filter(([k, v]) => !["", null, false].includes(v) && !(Array.isArray(v) && !v.length) && !["name", "email", "phone", "consent"].includes(k))
    .map(([k, v]) => `${k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}: ${Array.isArray(v) ? JSON.stringify(v) : v}`).join("\n");
  const pid = run(db, "INSERT INTO projects(title,kind,status,priority,client_id,owner,due_date,budget,description,goals) VALUES (?,?,?,?,?,?,?,?,?,?)",
    [title, pkind, "planned", answers.urgency_level || body.priority || "normal", clientId || null, body.owner || "", answers.deadline || "", answers.budget || "", desc, answers.goals || ""]);
  const starter = { patient_case: ["Review intake and health history", "Initial consultation & assessment", "Set treatment plan and frequency", "Re-assess after 4 sessions"],
    client_project: ["Review request", "Reply with scope / quote", "Kick-off", "Deliver"], practice: ["Define scope", "Plan first steps", "Review progress"] }[pkind];
  starter.forEach((t, i) => db.run("INSERT INTO tasks(project_id,title,sort) VALUES (?,?,?)", [pid, t, i]));
  if (pkind === "patient_case")
    db.run("INSERT INTO appointments(client_id,project_id,kind,status,duration,notes) VALUES (?,?,?,?,?,?)", [clientId || null, pid, "initial", "waiting", 90, `From intake #${iid}`]);
  db.run("UPDATE intakes SET status='accepted', client_id=?, project_id=? WHERE id=?", [clientId || null, pid, iid]);
  return { project_id: pid, client_id: clientId || null };
}
function isoDate(d) { return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); }
function dashboard(db) {
  const n = (sql, a = []) => one(db, sql, a);
  const now = new Date(), today = isoDate(now), week = isoDate(new Date(now.getTime() + 7 * 864e5));
  const status_counts = {}; all(db, "SELECT status, COUNT(*) AS n FROM projects GROUP BY status").forEach((r) => status_counts[r.status] = r.n);
  // weekly treatments, Monday start, last 8 weeks
  const wd = (now.getDay() + 6) % 7, start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - wd - 7 * 7);
  const counts = Array(8).fill(0);
  all(db, "SELECT date FROM entries WHERE kind='treatment' AND date >= ?", [isoDate(start)]).forEach((r) => {
    const d = new Date((r.date || "").slice(0, 10) + "T00:00"); if (isNaN(d)) return;
    const i = Math.floor(Math.round((d - start) / 864e5) / 7); if (i >= 0 && i < 8) counts[i]++;
  });
  return {
    counts: {
      new_intakes: n("SELECT COUNT(*) FROM intakes WHERE status='new'"),
      active_projects: n("SELECT COUNT(*) FROM projects WHERE status IN ('planned','active')"),
      patient_cases: n("SELECT COUNT(*) FROM projects WHERE kind='patient_case' AND status IN ('planned','active')"),
      open_tasks: n("SELECT COUNT(*) FROM tasks WHERE status!='done'"),
      overdue_tasks: n("SELECT COUNT(*) FROM tasks WHERE status!='done' AND due_date!='' AND due_date<?", [today]),
      clients: n("SELECT COUNT(*) FROM clients"),
      library: n("SELECT (SELECT COUNT(*) FROM points)+(SELECT COUNT(*) FROM herbs)+(SELECT COUNT(*) FROM formulas)+(SELECT COUNT(*) FROM patterns)"),
    },
    status_counts,
    tasks_done: n("SELECT COUNT(*) FROM tasks WHERE status='done'"),
    tasks_total: n("SELECT COUNT(*) FROM tasks"),
    weekly: counts.map((c, i) => ({ week: isoDate(new Date(start.getTime() + i * 7 * 864e5)), count: c })),
    intakes: all(db, "SELECT id,kind,name,summary,submitted_at FROM intakes WHERE status='new' ORDER BY submitted_at DESC LIMIT 6"),
    due_soon: all(db, "SELECT t.*, p.title AS project_title FROM tasks t JOIN projects p ON p.id=t.project_id WHERE t.status!='done' AND t.due_date!='' AND t.due_date IS NOT NULL AND t.due_date<=? ORDER BY t.due_date LIMIT 10", [week]),
    recent_entries: all(db, "SELECT e.id,e.date,e.kind,e.summary,e.project_id,p.title AS project_title FROM entries e JOIN projects p ON p.id=e.project_id ORDER BY e.date DESC, e.id DESC LIMIT 6"),
    recent_projects: all(db, "SELECT p.id,p.title,p.kind,p.status,p.priority,p.due_date,c.name AS client_name FROM projects p LEFT JOIN clients c ON c.id=p.client_id WHERE p.status NOT IN ('done','cancelled') ORDER BY p.updated_at DESC LIMIT 8"),
  };
}
function libraryLookup(db, q) {
  const out = {};
  const list = (s, up) => String(s || "").split(",").map((c) => c.trim()).filter(Boolean).map((c) => up ? c.toUpperCase() : c.toLowerCase());
  const ph = (a) => a.map(() => "?").join(",");
  const p = list(q.points, true), hb = list(q.herbs), f = list(q.formulas);
  if (p.length) out.points = all(db, `SELECT * FROM points WHERE UPPER(code) IN (${ph(p)})`, p);
  if (hb.length) out.herbs = all(db, `SELECT * FROM herbs WHERE LOWER(pinyin) IN (${ph(hb)})`, hb);
  if (f.length) out.formulas = all(db, `SELECT * FROM formulas WHERE LOWER(pinyin) IN (${ph(f)})`, f);
  return out;
}
function publicIntake(db, body) {
  if (!["patient", "client_request", "practice"].includes(body.kind)) throw new ApiError(400, "Unknown intake type");
  const a = body.answers || {}, name = String(a.name || "").trim();
  if (!name) throw new ApiError(400, "Name is required");
  const summary = String(a.chief_complaint || a.request_summary || a.idea_summary || "").slice(0, 300);
  const id = run(db, "INSERT INTO intakes(kind,name,email,phone,summary,data) VALUES (?,?,?,?,?,?)",
    [body.kind, name, a.email || "", a.phone || "", summary, JSON.stringify(a)]);
  return { ok: true, id };
}

function api(db, method, parts, q, body) {
  const head = parts[0];
  if (!head) throw new ApiError(404, "Not found");
  if (head === "public" && parts[1] === "intake" && method === "POST") return created(publicIntake(db, body));
  if (head === "public" && parts[1] === "info") {
    const s = Object.fromEntries(all(db, "SELECT * FROM settings").map((r) => [r.key, r.value]));
    return { practice_name: s.practice_name || "", practitioner: s.practitioner || "" };
  }
  if (head === "dashboard" && method === "GET") return dashboard(db);
  if (head === "search" && method === "GET") {
    const t = (q.q || "").trim(); if (!t) return {};
    const out = {}; for (const tb of ["projects", "clients", "intakes", "points", "herbs", "formulas", "patterns"]) out[tb] = listRows(db, tb, { q: t, limit: "8" });
    return out;
  }
  if (head === "settings") {
    if (method === "GET") return Object.fromEntries(all(db, "SELECT * FROM settings").map((r) => [r.key, r.value]));
    if (method === "PUT") {
      for (const [k, v] of Object.entries(body)) if (SETTING_KEYS.includes(k))
        db.run("INSERT OR REPLACE INTO settings VALUES (?,?)", [k, String(v)]);
      return { ok: true };
    }
  }
  // the online demo has no accounts and keeps no activity log
  if (head === "users") { if (method === "GET") return []; throw new ApiError(403, "Logins aren't available in the online demo"); }
  if (head === "audit" && method === "GET") return [];
  if (head === "restore" && method === "POST") {
    const bin = atob(body.data || ""), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (new TextDecoder().decode(bytes.slice(0, 15)) !== "SQLite format 3") throw new ApiError(400, "That isn't a MeridianDesk database");
    return { ok: true, _replace: bytes };
  }
  if (head === "backup") {
    if (method === "POST") return { file: "Not needed in the demo: everything is saved in this browser automatically" };
    return { folder: "Online demo: data is saved in this browser only. Use Export to download it.", files: [] };
  }
  if (head === "export" && method === "GET") {
    const out = {}; for (const t of Object.keys(WRITABLE)) out[t] = all(db, `SELECT * FROM ${t}`);
    out.exported_at = new Date().toISOString(); return out;
  }
  if (head === "intakes" && parts.length === 3 && parts[2] === "convert" && method === "POST") return created(convertIntake(db, +parts[1], body));
  if (head === "projects" && parts.length === 2 && method === "GET") return projectDetail(db, +parts[1]);
  if (head === "library" && parts.length === 1 && method === "GET") return libraryLookup(db, q);
  if (!WRITABLE[head]) throw new ApiError(404, "Not found");
  const table = head;
  if (method === "GET" && parts.length === 1) return listRows(db, table, q);
  if (method === "GET" && parts.length === 2) {
    const r = get(db, `SELECT * FROM ${table} WHERE id=?`, [+parts[1]]); if (!r) throw new ApiError(404, "Not found"); return r;
  }
  if (method === "POST" && parts.length === 1) {
    const d = clean(table, body); const cols = Object.keys(d);
    if (!cols.length) throw new ApiError(400, "Nothing to save");
    const id = run(db, `INSERT INTO ${table}(${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`, Object.values(d));
    touch(db, table, d);
    return created(get(db, `SELECT * FROM ${table} WHERE id=?`, [id]));
  }
  if (method === "PUT" && parts.length === 2) {
    const rid = +parts[1], d = clean(table, body), cols = Object.keys(d);
    if (cols.length) {
      let sets = cols.map((c) => `${c}=?`).join(",");
      if (table === "projects") {
        sets += ",updated_at=datetime('now','localtime')";
        if ("status" in d && !("completed_at" in d)) sets += d.status === "done" ? ",completed_at=COALESCE(completed_at, date('now','localtime'))" : ",completed_at=NULL";
      }
      db.run(`UPDATE ${table} SET ${sets} WHERE id=?`, [...Object.values(d), rid]);
    }
    const row = get(db, `SELECT * FROM ${table} WHERE id=?`, [rid]);
    if (!row) throw new ApiError(404, "Not found");
    touch(db, table, row); return row;
  }
  if (method === "DELETE" && parts.length === 2) {
    const rid = +parts[1], row = get(db, `SELECT * FROM ${table} WHERE id=?`, [rid]);
    db.run(`DELETE FROM ${table} WHERE id=?`, [rid]);
    if (row) touch(db, table, row);
    return { ok: true };
  }
  throw new ApiError(405, "Method not allowed");
}

/* ---------------- images (Wikimedia, fetched by the visitor's browser) ---------------- */
const IMAGE_TYPES = ["herbs", "points", "formulas", "patterns"];
async function wmJson(host, params) {
  const u = host + "/w/api.php?" + new URLSearchParams({ ...params, format: "json", origin: "*" });
  const r = await fetch(u); if (!r.ok) throw new Error("wm"); return r.json();
}
const firstPage = (d) => Object.values((d.query || {}).pages || {})[0] || {};
const strip = (t) => String(t || "").replace(/<[^>]+>/g, "").trim();
async function fetchWikimedia(query) {
  const W = "https://en.wikipedia.org";
  let page = firstPage(await wmJson(W, { action: "query", redirects: 1, titles: query, prop: "pageimages", piprop: "name", pilicense: "free" }));
  if (!page.pageimage) page = firstPage(await wmJson(W, { action: "query", generator: "search", gsrsearch: query, gsrlimit: 1, prop: "pageimages", piprop: "name", pilicense: "free" }));
  if (!page.pageimage) return null;
  let ii = null;
  for (const host of ["https://commons.wikimedia.org", W]) {
    const f = firstPage(await wmJson(host, { action: "query", titles: "File:" + page.pageimage, prop: "imageinfo", iiprop: "url|extmetadata|mime", iiurlwidth: 800 }));
    if (f.imageinfo) { ii = f.imageinfo[0]; break; }
  }
  if (!ii) return null;
  const em = ii.extmetadata || {};
  return { src: ii.thumburl || ii.url, meta: { source: "wikimedia", query, article: page.title, file: page.pageimage, file_url: ii.descriptionurl,
    artist: strip((em.Artist || {}).value) || "Unknown", license: strip((em.LicenseShortName || {}).value), license_url: strip((em.LicenseUrl || {}).value) } };
}
async function images(method, parts, q, body) {
  const [kind, idStr, sub] = parts;
  if (!IMAGE_TYPES.includes(kind) || !/^\d+$/.test(idStr || "")) return jsonResp({ error: "Not found" }, 404);
  const id = +idStr, db = await getDb();
  const row = get(db, "SELECT * FROM demo_images WHERE kind=? AND rid=?", [kind, id]) || { kind, rid: id };
  const save = (r) => { db.run("INSERT OR REPLACE INTO demo_images(kind,rid,query,wm_src,wm_meta,wm_none,user_data) VALUES (?,?,?,?,?,?,?)",
    [kind, id, r.query || null, r.wm_src || null, r.wm_meta || null, r.wm_none || 0, r.user_data || null]); schedulePersist(); };
  if (sub === "meta" && method === "GET") {
    const m = row.wm_meta ? JSON.parse(row.wm_meta) : {};
    return jsonResp({ ...m, has_user: !!row.user_data, has_wm: !!row.wm_src });
  }
  if (method === "POST") {
    const m = /^data:(image\/(jpeg|png|webp|gif));base64,/.exec(body.data || "");
    if (!m) return jsonResp({ error: "Please choose a JPEG, PNG, WebP or GIF image" }, 400);
    save({ ...row, user_data: body.data }); return jsonResp({ ok: true }, 201);
  }
  if (method === "DELETE") {
    if (q.which === "wm") save({ ...row, wm_src: null, wm_meta: null, wm_none: 1 });
    else save({ ...row, user_data: null });
    return jsonResp({ ok: true });
  }
  if (row.user_data) {
    const [, mime, b64] = /^data:([^;]+);base64,(.*)$/s.exec(row.user_data);
    const bin = atob(b64), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Response(bytes, { headers: { "Content-Type": mime } });
  }
  if (row.wm_src) return Response.redirect(row.wm_src, 302);
  const s = Object.fromEntries(all(db, "SELECT * FROM settings").map((r) => [r.key, r.value]));
  if (kind === "herbs" && q.fetch && s.fetch_images !== "0" && (!row.wm_none || q.retry)) {
    const herb = get(db, "SELECT pinyin, common, pharmaceutical FROM herbs WHERE id=?", [id]);
    if (herb) {
      try {
        const found = await fetchWikimedia(row.query || herb.common || herb.pharmaceutical || herb.pinyin);
        if (found) { save({ ...row, wm_src: found.src, wm_meta: JSON.stringify(found.meta), wm_none: 0 }); return Response.redirect(found.src, 302); }
        save({ ...row, wm_none: 1 });
      } catch (e) { return jsonResp({ error: "Could not reach Wikimedia" }, 504); }
    }
  }
  return jsonResp({ error: "No image" }, 404);
}

/* ---------------- request handling ---------------- */
function jsonResp(obj, code = 200) {
  return new Response(JSON.stringify(obj), { status: code, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
async function handle(request) {
  const url = new URL(request.url), method = request.method;
  const parts = url.pathname.split("/").filter(Boolean).slice(1);
  const q = Object.fromEntries(url.searchParams);
  let body = {};
  if (method !== "GET" && method !== "HEAD") { try { body = JSON.parse((await request.text()) || "{}"); } catch (e) { return jsonResp({ error: "Invalid JSON" }, 400); } }
  if (parts[0] === "auth") {
    if (parts[1] === "status") return jsonResp({ enabled: false, user: null, lock_minutes: 0, users: [], demo: true });
    if (parts[1] === "logout") return jsonResp({ ok: true });
    return jsonResp({ error: "Logins aren't available in the online demo" }, 403);
  }
  if (parts[0] === "backup" && parts[1] === "raw" && method === "GET") {
    const db = await getDb();
    return new Response(db.export(), { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "no-store" } });
  }
  if (parts[0] === "demo" && parts[1] === "reset" && method === "POST") {
    DB = null; await kv("del", "db"); await getDb(); return jsonResp({ ok: true });
  }
  if (parts[0] === "images") return images(method, parts.slice(1), q, body);
  // One request at a time, like a single database connection.
  const job = queue.then(async () => {
    const db = await getDb();
    try {
      db.run("BEGIN");
      let res = api(db, method, parts, q, body), code = method === "POST" ? 201 : 200;
      if (res instanceof Created) { res = res.body; code = 201; }
      if (res && res._replace) {           // restore: swap in the uploaded database
        db.run("COMMIT"); DB = new SQL.Database(res._replace); await persist(); return jsonResp({ ok: true });
      }
      db.run("COMMIT");
      if (method !== "GET") schedulePersist();
      return jsonResp(res, code);
    } catch (e) {
      try { db.run("ROLLBACK"); } catch (x) {}
      if (e instanceof ApiError) return jsonResp({ error: e.message }, e.code);
      if (/constraint/i.test(e.message)) return jsonResp({ error: "Database rule: " + e.message }, 409);
      return jsonResp({ error: String(e.message || e) }, 500);
    }
  });
  queue = job.catch(() => {});
  return job;
}
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin === self.location.origin && url.pathname.startsWith("/api/")) e.respondWith(handle(e.request));
});
