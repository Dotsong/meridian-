"""MeridianDesk - local project management, intake and Chinese medicine reference.

Run:  python server.py            (opens http://127.0.0.1:8765 in your browser)
      python server.py --lan      (also reachable from other devices on your network,
                                   e.g. a tablet in the waiting room for intake forms)
      python server.py --port 9000 --no-browser

Uses only the Python standard library. Data lives in data/meridiandesk.db.
"""
import argparse
import datetime as dt
import json
import mimetypes
import os
import shutil
import socket
import sqlite3
import sys
import threading
import urllib.request
import webbrowser
import base64
import hashlib
import hmac
import re
import secrets
import time
from urllib.parse import urlencode
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

mimetypes.add_type("font/woff2", ".woff2")
# Windows' registry sometimes maps these wrongly; browsers refuse modules/wasm with the wrong type
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("application/wasm", ".wasm")
if getattr(sys, "frozen", False):
    # Running as MeridianDesk.exe (PyInstaller): bundled files are unpacked to a temp
    # folder, but the database must live permanently next to the .exe.
    BASE = getattr(sys, "_MEIPASS", os.path.dirname(sys.executable))
    HOME = os.path.dirname(os.path.abspath(sys.executable))
else:
    BASE = os.path.dirname(os.path.abspath(__file__))
    HOME = BASE
DATA_DIR = os.path.join(HOME, "data")
BACKUP_DIR = os.path.join(DATA_DIR, "backups")
STATIC = os.path.join(BASE, "static")
DB_PATH = os.path.join(DATA_DIR, "meridiandesk.db")
IMAGE_DIR = os.path.join(DATA_DIR, "images")

SCHEMA = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS clients (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT DEFAULT 'patient',          -- patient | client | partner | internal
  email TEXT, phone TEXT, dob TEXT, address TEXT,
  emergency_contact TEXT,
  notes TEXT,
  created_at TEXT DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  kind TEXT DEFAULT 'patient_case',     -- patient_case | client_project | practice
  status TEXT DEFAULT 'planned',        -- intake | planned | active | on_hold | done | cancelled
  priority TEXT DEFAULT 'normal',       -- low | normal | high | urgent
  client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  owner TEXT,
  start_date TEXT, due_date TEXT,
  budget TEXT,
  description TEXT,
  goals TEXT,
  pattern_ids TEXT DEFAULT '',          -- comma list of TCM pattern ids (patient cases)
  created_at TEXT DEFAULT (datetime('now','localtime')),
  updated_at TEXT DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  status TEXT DEFAULT 'todo',           -- todo | doing | done
  assignee TEXT, due_date TEXT,
  sort INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY,
  measures TEXT,                        -- JSON {"Pain (0-10)": 6, ...} for progress tracking
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT DEFAULT 'treatment',        -- treatment | meeting | note | milestone
  date TEXT,
  summary TEXT,
  chief_complaint TEXT,
  tongue TEXT, pulse TEXT,
  diagnosis TEXT,
  points TEXT,                          -- e.g. "LI-4, LR-3, ST-36"
  herbs TEXT,                           -- formula name / modifications
  techniques TEXT,                      -- moxa, cupping, gua sha, e-stim, etc.
  response TEXT,
  next_steps TEXT,
  created_at TEXT DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS intakes (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,                   -- patient | client_request | practice
  status TEXT DEFAULT 'new',            -- new | reviewing | accepted | declined
  name TEXT, email TEXT, phone TEXT,
  summary TEXT,
  data TEXT,                            -- JSON of all answers
  client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  submitted_at TEXT DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS points (
  id INTEGER PRIMARY KEY,
  code TEXT UNIQUE, pinyin TEXT, hanzi TEXT, english TEXT, meridian TEXT,
  location TEXT, actions TEXT, indications TEXT, needling TEXT, cautions TEXT,
  tags TEXT, notes TEXT, source TEXT DEFAULT 'user'
);

CREATE TABLE IF NOT EXISTS herbs (
  id INTEGER PRIMARY KEY,
  pinyin TEXT UNIQUE, hanzi TEXT, common TEXT, pharmaceutical TEXT, category TEXT,
  nature TEXT, flavor TEXT, channels TEXT, actions TEXT, indications TEXT,
  dosage TEXT, cautions TEXT, notes TEXT, source TEXT DEFAULT 'user'
);

CREATE TABLE IF NOT EXISTS formulas (
  id INTEGER PRIMARY KEY,
  pinyin TEXT UNIQUE, hanzi TEXT, english TEXT, category TEXT, source_text TEXT,
  ingredients TEXT,                     -- JSON [[herb, dose, role], ...]
  actions TEXT, indications TEXT, tongue TEXT, pulse TEXT, cautions TEXT,
  notes TEXT, source TEXT DEFAULT 'user'
);

CREATE TABLE IF NOT EXISTS patterns (
  id INTEGER PRIMARY KEY,
  name TEXT UNIQUE, organ TEXT, category TEXT, signs TEXT, tongue TEXT, pulse TEXT,
  principle TEXT, points TEXT, formulas TEXT, notes TEXT, source TEXT DEFAULT 'user'
);

CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);

-- ---------- billing (amounts are whole cents) ----------
CREATE TABLE IF NOT EXISTS billing_accounts (
  id INTEGER PRIMARY KEY,
  client_id INTEGER UNIQUE REFERENCES clients(id) ON DELETE CASCADE,
  status TEXT DEFAULT 'open',           -- open | closed
  opened_on TEXT, closed_on TEXT,
  payment_terms TEXT DEFAULT '0',       -- days until due (0 = on receipt)
  insurance TEXT,                       -- carrier / member id / HSA-FSA notes
  notes TEXT,
  created_at TEXT DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY,
  number TEXT,
  client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  bill_to TEXT,                         -- name kept even if the record is deleted
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  date TEXT, due_date TEXT,
  status TEXT DEFAULT 'issued',         -- draft | issued | void (paid/overdue are worked out from payments)
  items TEXT,                           -- JSON [{desc, qty, price_cents, taxable}]
  subtotal_cents INTEGER DEFAULT 0, tax_cents INTEGER DEFAULT 0, total_cents INTEGER DEFAULT 0,
  notes TEXT,
  created_at TEXT DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY,
  client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  payer TEXT,
  invoice_id INTEGER REFERENCES invoices(id) ON DELETE SET NULL,
  date TEXT,
  amount_cents INTEGER DEFAULT 0,       -- negative = refund
  method TEXT,                          -- cash | card | check | hsa_fsa | insurance | transfer | other
  reference TEXT, notes TEXT,
  created_at TEXT DEFAULT (datetime('now','localtime'))
);

-- ---------- practice taxes ----------
CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY,
  date TEXT, vendor TEXT, category TEXT, description TEXT,
  amount_cents INTEGER DEFAULT 0,
  method TEXT, deductible INTEGER DEFAULT 1, receipt TEXT, notes TEXT,
  created_at TEXT DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS tax_payments (
  id INTEGER PRIMARY KEY,
  date TEXT, tax_year INTEGER, period TEXT,   -- Q1..Q4, Annual, or a month
  agency TEXT,                                -- e.g. IRS, state department of revenue
  kind TEXT,                                  -- estimated_income | sales | payroll | annual | other
  amount_cents INTEGER DEFAULT 0,
  confirmation TEXT, notes TEXT,
  created_at TEXT DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS ix_invoices_client ON invoices(client_id);

-- ---------- scheduling ----------
CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY,
  client_id INTEGER REFERENCES clients(id) ON DELETE CASCADE,
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  title TEXT,                           -- used for meetings / blocked time without a patient
  kind TEXT DEFAULT 'follow_up',        -- initial | follow_up | herbal | checkin | meeting | workshop | blocked
  status TEXT DEFAULT 'scheduled',      -- waiting | scheduled | confirmed | checked_in | completed | no_show | cancelled
  start TEXT, "end" TEXT,               -- local time 'YYYY-MM-DDTHH:MM'; empty while on the waiting list
  duration INTEGER DEFAULT 60,          -- minutes
  room TEXT, notes TEXT,
  created_at TEXT DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS ix_appt_start ON appointments(start);

-- ---------- sign-in and activity log ----------
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  role TEXT NOT NULL DEFAULT 'practitioner',   -- owner | practitioner | front_desk
  pin_hash TEXT NOT NULL,                     -- pbkdf2-sha256, never the PIN itself
  active INTEGER DEFAULT 1,
  last_login TEXT,
  created_at TEXT DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  at TEXT DEFAULT (datetime('now','localtime')),
  user_id INTEGER, user_name TEXT,
  action TEXT,                                -- view | create | update | delete | login | login_failed | logout | export | backup | restore | ...
  tbl TEXT, record_id INTEGER,
  client_id INTEGER, client_name TEXT,        -- the patient the record belongs to, when there is one
  detail TEXT, ip TEXT
);
CREATE INDEX IF NOT EXISTS ix_audit_at ON audit_log(at);
CREATE INDEX IF NOT EXISTS ix_audit_client ON audit_log(client_id);
CREATE INDEX IF NOT EXISTS ix_appt_client ON appointments(client_id);
CREATE INDEX IF NOT EXISTS ix_payments_client ON payments(client_id);
"""

# Columns the API may write, per table. Anything else is ignored.
WRITABLE = {
    "clients": ["name", "kind", "email", "phone", "dob", "address", "emergency_contact", "notes"],
    "projects": ["title", "kind", "status", "priority", "client_id", "owner", "start_date",
                 "due_date", "budget", "description", "goals", "pattern_ids", "icd10",
                 "completed_at", "outcome"],
    "tasks": ["project_id", "title", "status", "assignee", "due_date", "sort"],
    "entries": ["project_id", "kind", "date", "summary", "chief_complaint", "tongue", "pulse",
                "diagnosis", "points", "herbs", "techniques", "response", "next_steps", "measures"],
    "intakes": ["kind", "status", "name", "email", "phone", "summary", "data", "client_id", "project_id"],
    "points": ["code", "pinyin", "hanzi", "english", "meridian", "location", "actions", "indications",
               "needling", "cautions", "tags", "notes"],
    "herbs": ["pinyin", "hanzi", "common", "pharmaceutical", "category", "nature", "flavor",
              "channels", "actions", "indications", "dosage", "cautions", "notes"],
    "formulas": ["pinyin", "hanzi", "english", "category", "source_text", "ingredients", "actions",
                 "indications", "tongue", "pulse", "cautions", "notes"],
    "patterns": ["name", "organ", "category", "signs", "tongue", "pulse", "principle", "points",
                 "formulas", "notes"],
    "billing_accounts": ["client_id", "status", "opened_on", "closed_on", "payment_terms", "insurance", "notes"],
    "invoices": ["number", "client_id", "bill_to", "project_id", "date", "due_date", "status", "items",
                 "subtotal_cents", "tax_cents", "total_cents", "notes", "dx"],
    "payments": ["client_id", "payer", "invoice_id", "date", "amount_cents", "method", "reference", "notes"],
    "expenses": ["date", "vendor", "category", "description", "amount_cents", "method", "deductible",
                 "receipt", "notes"],
    "tax_payments": ["date", "tax_year", "period", "agency", "kind", "amount_cents", "confirmation", "notes"],
    "appointments": ["client_id", "project_id", "title", "kind", "status", "start", "end", "duration", "room", "notes"],
}
SEARCH_COLS = {
    "clients": ["name", "email", "phone", "notes"],
    "projects": ["title", "description", "goals", "owner"],
    "intakes": ["name", "email", "summary", "data"],
    "points": ["code", "pinyin", "hanzi", "english", "meridian", "actions", "indications", "tags", "notes"],
    "herbs": ["pinyin", "hanzi", "common", "pharmaceutical", "category", "actions", "indications", "channels", "notes"],
    "formulas": ["pinyin", "hanzi", "english", "category", "ingredients", "actions", "indications", "notes"],
    "patterns": ["name", "organ", "signs", "principle", "points", "formulas", "notes"],
    "invoices": ["number", "bill_to", "items", "notes"],
    "payments": ["payer", "reference", "notes"],
    "expenses": ["vendor", "category", "description", "notes"],
    "tax_payments": ["agency", "period", "confirmation", "notes"],
    "appointments": ["title", "notes", "room"],
}
ORDER = {
    "clients": "name COLLATE NOCASE",
    "projects": "updated_at DESC",
    "tasks": "status='done', sort, id",
    "entries": "date DESC, id DESC",
    "intakes": "submitted_at DESC",
    "points": "id",
    "herbs": "category, pinyin",
    "formulas": "category, pinyin",
    "patterns": "organ, name",
    "billing_accounts": "id",
    "invoices": "date DESC, id DESC",
    "payments": "date DESC, id DESC",
    "expenses": "date DESC, id DESC",
    "tax_payments": "date DESC, id DESC",
    "appointments": "start IS NULL, start, id",
}


SETTING_KEYS = ("practice_name", "practitioner", "default_owner", "fetch_images",
                # billing
                "billing_prices", "sales_tax_rate", "payment_terms", "invoice_prefix", "practice_address",
                "practice_phone", "practice_email", "invoice_footer",
                # practice taxes
                "tax_profile", "tax_set_aside_pct",
                # scheduling
                "sched_hours", "sched_slot", "sched_days", "sched_rooms", "sched_durations",
                # superbills
                "provider_name", "provider_credentials", "provider_npi", "practice_npi", "provider_license",
                "provider_tax_id", "place_of_service",
                # security
                "lock_minutes")
OWNER_SETTING_KEYS = ("tax_profile", "tax_set_aside_pct", "lock_minutes")


def connect():
    con = sqlite3.connect(DB_PATH, timeout=10)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con


def init_db():
    os.makedirs(DATA_DIR, exist_ok=True)
    os.makedirs(BACKUP_DIR, exist_ok=True)
    con = connect()
    con.executescript(SCHEMA)
    # migrations for databases created by earlier versions
    cols = {r["name"] for r in con.execute("PRAGMA table_info(points)")}
    if "hanzi" not in cols:
        con.execute("ALTER TABLE points ADD COLUMN hanzi TEXT")
    for table, col in (("invoices", "dx"), ("projects", "icd10"), ("entries", "measures"),
                       ("projects", "completed_at"), ("projects", "outcome")):
        if col not in {r["name"] for r in con.execute(f"PRAGMA table_info({table})")}:
            con.execute(f"ALTER TABLE {table} ADD COLUMN {col} TEXT")
    os.makedirs(IMAGE_DIR, exist_ok=True)
    seed(con)
    con.commit()
    con.close()


SEED_VERSION = 3


def seed(con):
    """Insert the starter library. Runs once per library version and only ADDS
    entries whose code/name isn't already present, so user edits are never overwritten."""
    row = con.execute("SELECT value FROM settings WHERE key='seed_version'").fetchone()
    if row:
        ver = int(row["value"])
    else:
        ver = 1 if con.execute("SELECT value FROM settings WHERE key='seeded'").fetchone() else 0
    if ver >= SEED_VERSION:
        return
    sys.path.insert(0, BASE)
    if ver < 1:
        seed_v1(con)
    if ver < 2:
        seed_v2(con)
    if ver < 3:
        seed_v3(con)
    con.execute("INSERT OR REPLACE INTO settings VALUES ('seed_version', ?)", (str(SEED_VERSION),))


def _insert_library(con, points, herbs, formulas, patterns):
    con.executemany(
        "INSERT OR IGNORE INTO points(code,pinyin,english,meridian,location,actions,indications,"
        "needling,cautions,tags,source) VALUES (?,?,?,?,?,?,?,?,?,?,'seed')", points)
    con.executemany(
        "INSERT OR IGNORE INTO herbs(pinyin,hanzi,common,pharmaceutical,category,nature,flavor,"
        "channels,actions,indications,dosage,cautions,source) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'seed')", herbs)
    for f in formulas:
        con.execute(
            "INSERT OR IGNORE INTO formulas(pinyin,hanzi,english,category,source_text,ingredients,"
            "actions,indications,tongue,pulse,cautions,source) VALUES (?,?,?,?,?,?,?,?,?,?,?,'seed')",
            (f["pinyin"], f["hanzi"], f["english"], f["category"], f["source"],
             json.dumps(f["ingredients"], ensure_ascii=False), f["actions"], f["indications"],
             f["tongue"], f["pulse"], f["cautions"]))
    for p in patterns:
        con.execute(
            "INSERT OR IGNORE INTO patterns(name,organ,category,signs,tongue,pulse,principle,points,"
            "formulas,source) VALUES (?,?,?,?,?,?,?,?,?,'seed')",
            (p["name"], p["organ"], p["category"], p["signs"], p["tongue"], p["pulse"],
             p["principle"], p["points"], p["formulas"]))


def seed_v3(con):
    """Chinese characters for every acupuncture point (only fills blanks)."""
    from seed_hanzi import POINT_HANZI
    con.executemany("UPDATE points SET hanzi=? WHERE code=? AND (hanzi IS NULL OR hanzi='')",
                    [(hz, code) for code, hz in POINT_HANZI.items()])


def seed_v2(con):
    """Library expansion: all 361 channel points + extras, ~200 herbs, ~110 formulas, ~70 patterns."""
    from seed_points_more import POINTS_MORE_A
    from seed_points_more2 import POINTS_MORE_B
    from seed_herbs_more import HERBS_MORE
    from seed_formulas_more import FORMULAS_MORE
    from seed_patterns_more import PATTERNS_MORE
    _insert_library(con, POINTS_MORE_A + POINTS_MORE_B, HERBS_MORE, FORMULAS_MORE, PATTERNS_MORE)


def seed_v1(con):
    from seed_points import POINTS
    from seed_herbs import HERBS
    from seed_formulas import FORMULAS, PATTERNS

    con.executemany(
        "INSERT OR IGNORE INTO points(code,pinyin,english,meridian,location,actions,indications,"
        "needling,cautions,tags,source) VALUES (?,?,?,?,?,?,?,?,?,?,'seed')", POINTS)
    con.executemany(
        "INSERT OR IGNORE INTO herbs(pinyin,hanzi,common,pharmaceutical,category,nature,flavor,"
        "channels,actions,indications,dosage,cautions,source) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'seed')", HERBS)
    for f in FORMULAS:
        con.execute(
            "INSERT OR IGNORE INTO formulas(pinyin,hanzi,english,category,source_text,ingredients,"
            "actions,indications,tongue,pulse,cautions,source) VALUES (?,?,?,?,?,?,?,?,?,?,?,'seed')",
            (f["pinyin"], f["hanzi"], f["english"], f["category"], f["source"],
             json.dumps(f["ingredients"], ensure_ascii=False), f["actions"], f["indications"],
             f["tongue"], f["pulse"], f["cautions"]))
    for p in PATTERNS:
        con.execute(
            "INSERT OR IGNORE INTO patterns(name,organ,category,signs,tongue,pulse,principle,points,"
            "formulas,source) VALUES (?,?,?,?,?,?,?,?,?,'seed')",
            (p["name"], p["organ"], p["category"], p["signs"], p["tongue"], p["pulse"],
             p["principle"], p["points"], p["formulas"]))
    con.execute("INSERT OR REPLACE INTO settings VALUES ('seeded', ?)", (dt.datetime.now().isoformat(),))
    defaults = {"practice_name": "My Practice", "practitioner": ""}
    for k, v in defaults.items():
        con.execute("INSERT OR IGNORE INTO settings VALUES (?,?)", (k, v))


def make_backup(tag="manual"):
    stamp = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    dest = os.path.join(BACKUP_DIR, f"meridiandesk-{stamp}-{tag}.db")
    src = connect()
    out = sqlite3.connect(dest)
    src.backup(out)
    out.close()
    src.close()
    # keep the 30 most recent automatic backups
    autos = sorted(f for f in os.listdir(BACKUP_DIR) if f.endswith("-auto.db"))
    for old in autos[:-30]:
        try:
            os.remove(os.path.join(BACKUP_DIR, old))
        except OSError:
            pass
    return os.path.basename(dest)


def daily_backup():
    today = dt.date.today().strftime("%Y%m%d")
    if not any(f.startswith(f"meridiandesk-{today}") for f in os.listdir(BACKUP_DIR)):
        make_backup("auto")


def rows(cur):
    return [dict(r) for r in cur.fetchall()]


# ---------------------------------------------------------------------------
# Sign-in, roles and the activity log
# ---------------------------------------------------------------------------
# Logins are off until the owner creates the first account (Settings -> Logins & security).
# PINs/passwords are stored only as salted PBKDF2-SHA256 hashes. Sessions live in memory,
# travel in an HttpOnly SameSite=Strict cookie and end after the idle "lock" time.
PBKDF2_ROUNDS = 240_000
SESSIONS = {}            # token -> {"uid", "name", "role", "seen"}
FAILED = {}              # username -> [count, locked_until]
_auth_lock = threading.Lock()
ROLES = ("owner", "practitioner", "front_desk")
ROLE_LABEL = {"owner": "Owner", "practitioner": "Practitioner", "front_desk": "Front desk"}
# what each role may NOT do (everything else is allowed)
OWNER_ONLY = {"users", "audit", "backup", "export", "restore", "expenses", "tax_payments"}
FRONT_DESK_BLOCKED = {"entries", "diagnose"}   # treatment notes stay with practitioners


def hash_pin(pin):
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", pin.encode("utf-8"), salt, PBKDF2_ROUNDS)
    return f"pbkdf2_sha256${PBKDF2_ROUNDS}${salt.hex()}${dk.hex()}"


def check_pin(pin, stored):
    try:
        _algo, rounds, salt, want = stored.split("$")
        dk = hashlib.pbkdf2_hmac("sha256", pin.encode("utf-8"), bytes.fromhex(salt), int(rounds))
        return hmac.compare_digest(dk.hex(), want)
    except (ValueError, AttributeError):
        return False


def valid_pin(pin):
    pin = str(pin or "")
    if pin.isdigit():
        return 4 <= len(pin) <= 12
    return 6 <= len(pin) <= 128


def lock_seconds(con):
    row = con.execute("SELECT value FROM settings WHERE key='lock_minutes'").fetchone()
    try:
        m = int(row["value"]) if row else 10
    except ValueError:
        m = 10
    return None if m <= 0 else m * 60


def auth_enabled(con):
    return con.execute("SELECT 1 FROM users WHERE active=1 LIMIT 1").fetchone() is not None


def audit(con, user, action, tbl=None, record_id=None, client_id=None, client_name=None, detail=None, ip=None):
    con.execute("INSERT INTO audit_log(user_id,user_name,action,tbl,record_id,client_id,client_name,detail,ip) VALUES (?,?,?,?,?,?,?,?,?)",
                ((user or {}).get("uid"), (user or {}).get("name") or "(no login)", action, tbl, record_id, client_id, client_name,
                 (detail or "")[:500] or None, ip))


PATIENT_TABLES = {"clients", "projects", "entries", "intakes", "invoices", "payments", "appointments", "billing_accounts"}


def record_owner(con, table, rid, row=None):
    """(client_id, client_name) for a record, so the log can answer 'who looked at this patient?'"""
    try:
        if row is None:
            r = con.execute(f"SELECT * FROM {table} WHERE id=?", (rid,)).fetchone()
            row = dict(r) if r else {}
        if table == "clients":
            return rid, row.get("name")
        cid = row.get("client_id")
        if table == "entries" and row.get("project_id"):
            r = con.execute("SELECT client_id FROM projects WHERE id=?", (row["project_id"],)).fetchone()
            cid = r["client_id"] if r else None
        if table == "intakes" and not cid:
            return None, row.get("name")
        if cid:
            r = con.execute("SELECT name FROM clients WHERE id=?", (cid,)).fetchone()
            return cid, (r["name"] if r else None)
    except sqlite3.Error:
        pass
    return None, None


class ApiError(Exception):
    def __init__(self, code, msg):
        super().__init__(msg)
        self.code = code
        self.msg = msg


class Handler(BaseHTTPRequestHandler):
    server_version = "MeridianDesk/1.0"

    def log_message(self, fmt, *args):  # quieter console
        if self.path.startswith("/api/") and not self.command == "GET":
            sys.stderr.write("%s %s\n" % (self.command, self.path))

    # ---------- helpers ----------
    def read_json(self, limit=15_000_000):
        n = int(self.headers.get("Content-Length") or 0)
        if n > limit:
            raise ApiError(413, "Request too large")
        if hasattr(self, "_body"):
            raw = self._body or b"{}"
        else:
            raw = self.rfile.read(n) if n else b"{}"
            self._body = raw
        try:
            return json.loads(raw.decode("utf-8") or "{}")
        except json.JSONDecodeError:
            raise ApiError(400, "Invalid JSON")

    def is_local(self):
        return self.client_address[0] in ("127.0.0.1", "::1", "localhost")

    def serve_static(self, rel):
        rel = rel.lstrip("/") or "index.html"
        path = os.path.normpath(os.path.join(STATIC, rel))
        if not path.startswith(STATIC) or not os.path.isfile(path):
            path = os.path.join(STATIC, "index.html")
        ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript",):
            ctype += "; charset=utf-8"
        with open(path, "rb") as fh:
            data = fh.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)

    # ---------- routing ----------
    def do_GET(self):
        self.dispatch("GET")

    def do_POST(self):
        self.dispatch("POST")

    def do_PUT(self):
        self.dispatch("PUT")

    def do_DELETE(self):
        self.dispatch("DELETE")

    def dispatch(self, method):
        for attr in ("_body", "_deleted_row", "_cookie"):
            self.__dict__.pop(attr, None)
        url = urlparse(self.path)
        parts = [p for p in url.path.split("/") if p]
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        try:
            if not parts or parts[0] != "api":
                if method != "GET":
                    raise ApiError(405, "Method not allowed")
                # Devices on the LAN may only reach the public intake page.
                if not self.is_local() and not url.path.startswith(("/intake", "/intake.html", "/style.css", "/intake.js", "/fonts/", "/icon.png")):
                    self.send_response(302)
                    self.send_header("Location", "/intake")
                    self.end_headers()
                    return
                if url.path.rstrip("/") == "/intake":
                    return self.serve_static("intake.html")
                return self.serve_static(url.path)

            # Public endpoint: intake submission (from LAN tablet or local)
            if parts[1:] == ["public", "intake"] and method == "POST":
                return self.send_json(self.public_intake(self.read_json()), 201)
            if parts[1:] == ["public", "info"] and method == "GET":
                return self.send_json(self.public_info())

            if not self.is_local():
                raise ApiError(403, "The full app is only available on this computer.")
            # Block other websites open in your browser from reaching patient data
            # (DNS-rebinding and cross-site request protection).
            host = (self.headers.get("Host") or "").split(":")[0]
            if host not in ("127.0.0.1", "localhost"):
                raise ApiError(403, "Forbidden host")
            if method != "GET" and "application/json" not in (self.headers.get("Content-Type") or ""):
                raise ApiError(415, "JSON required")
            self.user = None

            # ---- sign-in ----
            con = connect()
            try:
                self.user = self.session_user(con)
                if parts[1] == "auth":
                    result = self.auth(con, method, parts[2:])
                    con.commit()
                    return self.send_json(result, 201 if method == "POST" and parts[2:3] == ["setup"] else 200)
                if auth_enabled(con) and not self.user:
                    raise ApiError(401, "Please sign in")
                self.check_role(method, parts[1:])
                if len(parts) >= 4 and parts[1] == "images":
                    con.close(); con = None
                    return self.images(method, parts[2:], q)
                if parts[1:3] == ["backup", "raw"] and method == "GET":
                    return self.backup_raw(con)
                result = self.api(con, method, parts[1:], q)
                self.log_access(con, method, parts[1:], result)
                con.commit()
            finally:
                if con:
                    con.close()
            code = 201 if method == "POST" else 200
            self.send_json(result, code)
        except ApiError as e:
            self.send_json({"error": e.msg}, e.code)
        except sqlite3.IntegrityError as e:
            self.send_json({"error": f"Database rule: {e}"}, 409)
        except Exception as e:  # pragma: no cover
            import traceback
            traceback.print_exc()
            self.send_json({"error": str(e)}, 500)

    # ---------- sign-in ----------
    def session_token(self):
        for part in (self.headers.get("Cookie") or "").split(";"):
            k, _, v = part.strip().partition("=")
            if k == "md_session":
                return v
        return None

    def session_user(self, con):
        tok = self.session_token()
        if not tok:
            return None
        with _auth_lock:
            s = SESSIONS.get(tok)
            if not s:
                return None
            limit = lock_seconds(con)
            if limit and time.time() - s["seen"] > limit + 30:
                SESSIONS.pop(tok, None)
                return None
            s["seen"] = time.time()
            return dict(s, token=tok)

    def set_cookie_header(self, token, clear=False):
        self._cookie = (f"md_session={token}; Path=/; HttpOnly; SameSite=Strict" + ("; Max-Age=0" if clear else ""))

    def send_json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if getattr(self, "_cookie", None):
            self.send_header("Set-Cookie", self._cookie)
            self._cookie = None
        self.end_headers()
        self.wfile.write(body)

    def start_session(self, con, u):
        tok = secrets.token_urlsafe(32)
        with _auth_lock:
            SESSIONS[tok] = {"uid": u["id"], "name": u["name"], "username": u["username"], "role": u["role"], "seen": time.time()}
        con.execute("UPDATE users SET last_login=datetime('now','localtime') WHERE id=?", (u["id"],))
        self.set_cookie_header(tok)
        return {"id": u["id"], "name": u["name"], "username": u["username"], "role": u["role"]}

    def auth(self, con, method, parts):
        sub = parts[0] if parts else "status"
        ip = self.client_address[0]
        if sub == "status" and method == "GET":
            on = auth_enabled(con)
            me = self.user
            return {"enabled": on, "user": {"id": me["uid"], "name": me["name"], "username": me.get("username"), "role": me["role"]} if me else None,
                    "lock_minutes": (lock_seconds(con) or 0) // 60,
                    "users": [dict(r) for r in con.execute("SELECT name, username FROM users WHERE active=1 ORDER BY name")] if on else []}
        if sub == "setup" and method == "POST":
            if auth_enabled(con):
                raise ApiError(409, "Logins are already set up")
            b = self.read_json()
            name, username, pin = (b.get("name") or "").strip(), (b.get("username") or "").strip(), str(b.get("pin") or "")
            if not name or not re.match(r"^[A-Za-z0-9._-]{2,32}$", username):
                raise ApiError(400, "Enter a name and a user name (letters, numbers, dot, dash)")
            if not valid_pin(pin):
                raise ApiError(400, "Use a PIN of 4-12 digits or a password of at least 6 characters")
            con.execute("DELETE FROM users WHERE username=? COLLATE NOCASE AND active=0", (username,))
            cur = con.execute("INSERT INTO users(name,username,role,pin_hash) VALUES (?,?,?,?)", (name, username, "owner", hash_pin(pin)))
            u = dict(con.execute("SELECT * FROM users WHERE id=?", (cur.lastrowid,)).fetchone())
            audit(con, {"uid": u["id"], "name": name}, "logins_on", detail="Owner account created; logins turned on", ip=ip)
            return {"user": self.start_session(con, u)}
        if sub == "login" and method == "POST":
            b = self.read_json()
            username, pin = (b.get("username") or "").strip().lower(), str(b.get("pin") or "")
            with _auth_lock:
                cnt, until = FAILED.get(username, [0, 0])
            if until > time.time():
                raise ApiError(429, f"Too many attempts. Try again in {int(until - time.time()) + 1} seconds.")
            r = con.execute("SELECT * FROM users WHERE username=? COLLATE NOCASE AND active=1", (username,)).fetchone()
            if not r or not check_pin(pin, r["pin_hash"]):
                cnt += 1
                wait = 0 if cnt < 5 else min(300, 30 * 2 ** (cnt - 5))
                with _auth_lock:
                    FAILED[username] = [cnt, time.time() + wait]
                audit(con, None, "login_failed", detail=f"User name: {username[:40]}", ip=ip)
                con.commit()
                raise ApiError(401, "That user name and PIN don't match" + (f". Locked for {wait} seconds." if wait else "."))
            with _auth_lock:
                FAILED.pop(username, None)
            u = dict(r)
            out = self.start_session(con, u)
            audit(con, {"uid": u["id"], "name": u["name"]}, "login", ip=ip)
            return {"user": out}
        if sub == "logout" and method == "POST":
            b = self.read_json()
            if self.user:
                with _auth_lock:
                    SESSIONS.pop(self.user["token"], None)
                audit(con, self.user, "lock" if b.get("lock") else "logout", ip=ip)
            self.set_cookie_header("", clear=True)
            return {"ok": True}
        if sub == "pin" and method == "PUT":
            if not self.user:
                raise ApiError(401, "Please sign in")
            b = self.read_json()
            r = con.execute("SELECT * FROM users WHERE id=?", (self.user["uid"],)).fetchone()
            if not r or not check_pin(str(b.get("current") or ""), r["pin_hash"]):
                raise ApiError(400, "Your current PIN isn't right")
            if not valid_pin(b.get("new")):
                raise ApiError(400, "Use a PIN of 4-12 digits or a password of at least 6 characters")
            con.execute("UPDATE users SET pin_hash=? WHERE id=?", (hash_pin(str(b["new"])), r["id"]))
            audit(con, self.user, "pin_changed", "users", r["id"], ip=ip)
            return {"ok": True}
        raise ApiError(404, "Not found")

    def check_role(self, method, parts):
        u = self.user
        if not u:
            return                     # logins off: everything allowed, as before
        head = parts[0] if parts else ""
        role = u["role"]
        if role == "owner":
            return
        if head in OWNER_ONLY:
            raise ApiError(403, "Only the practice owner can do this")
        if head == "settings" and method == "PUT":
            try:
                keys = set(json.loads(self.peek_body() or "{}"))
            except ValueError:
                keys = set()
            if keys & set(OWNER_SETTING_KEYS) or role == "front_desk":
                raise ApiError(403, "Only the practice owner can change these settings")
        if role == "front_desk" and head in FRONT_DESK_BLOCKED:
            raise ApiError(403, "Treatment notes are only available to practitioners")

    def peek_body(self):
        if not hasattr(self, "_body"):
            n = int(self.headers.get("Content-Length") or 0)
            self._body = self.rfile.read(n) if n else b""
        return self._body.decode("utf-8", "replace")

    def log_access(self, con, method, parts, result):
        """Activity log: every change, and every opening of an individual patient record."""
        head = parts[0] if parts else ""
        if head not in PATIENT_TABLES and head not in ("settings", "export", "backup", "restore", "users", "expenses", "tax_payments"):
            return
        ip = self.client_address[0]
        if method == "GET":
            if head in PATIENT_TABLES and len(parts) == 2 and parts[1].isdigit():
                rid = int(parts[1])
                cid, cname = record_owner(con, head, rid, result if isinstance(result, dict) else None)
                audit(con, self.user, "view", head, rid, cid, cname, ip=ip)
            elif head == "export":
                audit(con, self.user, "export", detail="Full data export (JSON)", ip=ip)
            return
        action = {"POST": "create", "PUT": "update", "DELETE": "delete"}[method]
        if head == "intakes" and len(parts) == 3 and parts[2] == "convert":
            rid = int(parts[1]); action = "convert"
        elif len(parts) >= 2 and parts[1].isdigit():
            rid = int(parts[1])
        else:
            rid = result.get("id") if isinstance(result, dict) else None
        if head == "settings":
            try:
                keys = ", ".join(sorted(json.loads(self.peek_body() or "{}")))[:300]
            except ValueError:
                keys = ""
            return audit(con, self.user, "settings", detail=f"Changed: {keys}", ip=ip)
        if head == "backup":
            return audit(con, self.user, "backup", detail=str((result or {}).get("file", "")), ip=ip)
        cid, cname = (None, None)
        if head in PATIENT_TABLES and rid:
            row = result if isinstance(result, dict) and "id" in result else (getattr(self, "_deleted_row", None) if method == "DELETE" else None)
            cid, cname = record_owner(con, head, rid, row)
        detail = None
        if method == "PUT":
            try:
                detail = "Fields: " + ", ".join(sorted(json.loads(self.peek_body() or "{}")))[:300]
            except ValueError:
                pass
        audit(con, self.user, action, head, rid, cid, cname, detail, ip)

    def backup_raw(self, con):
        """A consistent copy of the database, for the browser to encrypt and download."""
        tmp = os.path.join(BACKUP_DIR, f".raw-{secrets.token_hex(6)}.db")
        try:
            out = sqlite3.connect(tmp)
            con.backup(out)
            out.close()
            with open(tmp, "rb") as fh:
                data = fh.read()
        finally:
            try:
                os.remove(tmp)
            except OSError:
                pass
        audit(con, self.user, "backup", detail="Encrypted backup downloaded", ip=self.client_address[0])
        con.commit()
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def restore(self, con, body):
        raw = base64.b64decode(body.get("data") or "", validate=False)
        if not raw.startswith(b"SQLite format 3\x00"):
            raise ApiError(400, "That isn't a MeridianDesk database")
        tmp = os.path.join(BACKUP_DIR, f".restore-{secrets.token_hex(6)}.db")
        with open(tmp, "wb") as fh:
            fh.write(raw)
        try:
            src = sqlite3.connect(tmp)
            ok = src.execute("PRAGMA integrity_check").fetchone()[0]
            tables = {r[0] for r in src.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            if ok != "ok" or not {"clients", "projects", "settings"} <= tables:
                src.close()
                raise ApiError(400, "That backup is damaged or isn't a MeridianDesk database")
            safety = make_backup("before-restore")
            con.commit()
            src.backup(con)            # copies the backup into the live database
            src.close()
        finally:
            try:
                os.remove(tmp)
            except OSError:
                pass
        with _auth_lock:
            SESSIONS.clear()           # accounts may differ in the restored data: everyone signs in again
        self.set_cookie_header("", clear=True)
        return {"ok": True, "safety_copy": safety}

    # ---------- images ----------
    def send_file(self, path):
        with open(path, "rb") as fh:
            data = fh.read()
        self.send_response(200)
        self.send_header("Content-Type", mimetypes.guess_type(path)[0] or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)

    def images(self, method, parts, q):
        kind = parts[0]
        if kind not in IMAGE_TYPES or not parts[1].isdigit():
            raise ApiError(404, "Not found")
        rid = int(parts[1])
        os.makedirs(IMAGE_DIR, exist_ok=True)
        user, wm, meta_path = _img_files(kind, rid)
        meta = _read_meta(meta_path)
        if len(parts) == 3 and parts[2] == "meta" and method == "GET":
            out = dict(meta.get("user") and {"source": "user"} or meta.get("wm") or {})
            out["has_user"] = bool(user)
            out["has_wm"] = bool(wm)
            return self.send_json(out)
        if method == "GET":
            if user:
                return self.send_file(user)
            if wm:
                return self.send_file(wm)
            if q.get("fetch") and kind == "herbs":
                con = connect()
                try:
                    on = (con.execute("SELECT value FROM settings WHERE key='fetch_images'").fetchone() or {"value": "1"})["value"]
                    row = con.execute("SELECT * FROM herbs WHERE id=?", (rid,)).fetchone()
                finally:
                    con.close()
                if on != "0" and row:
                    missed = meta.get("missing")
                    recent = missed and (dt.datetime.now() - dt.datetime.fromisoformat(missed)).days < 7
                    if not recent or q.get("retry"):
                        with _fetch_guard:
                            lock = _fetch_locks.setdefault(f"{kind}-{rid}", threading.Lock())
                        with lock:
                            user, wm, _ = _img_files(kind, rid)
                            if not wm:
                                try:
                                    got = fetch_wikimedia(herb_image_query(row))
                                except Exception as e:  # offline, blocked, API change...
                                    sys.stderr.write(f"Image lookup failed for {row['pinyin']}: {e}\n")
                                    raise ApiError(504, "Could not reach Wikimedia (are you online?)")
                                if got:
                                    body, ext, wmeta = got
                                    wm = os.path.join(IMAGE_DIR, f"{kind}-{rid}-wm.{ext}")
                                    with open(wm, "wb") as fh:
                                        fh.write(body)
                                    meta["wm"] = wmeta
                                    meta.pop("missing", None)
                                else:
                                    meta["missing"] = dt.datetime.now().isoformat(timespec="seconds")
                                _write_meta(meta_path, meta)
                            if wm:
                                return self.send_file(wm)
            raise ApiError(404, "No image")
        if not self.is_local():
            raise ApiError(403, "Forbidden")
        if method == "POST":
            body = self.read_json()
            m = re.match(r"data:(image/[a-z+]+);base64,(.*)$", body.get("data", ""), re.S)
            if not m or m.group(1) not in IMAGE_EXT:
                raise ApiError(400, "Please choose a JPG, PNG, WebP or GIF image")
            raw = base64.b64decode(m.group(2))
            if len(raw) > 10_000_000:
                raise ApiError(413, "Image is larger than 10 MB")
            if user:
                os.remove(user)
            path = os.path.join(IMAGE_DIR, f"{kind}-{rid}-user.{IMAGE_EXT[m.group(1)]}")
            with open(path, "wb") as fh:
                fh.write(raw)
            meta["user"] = {"uploaded": dt.datetime.now().isoformat(timespec="seconds"), "name": body.get("name", "")}
            _write_meta(meta_path, meta)
            return self.send_json({"ok": True}, 201)
        if method == "DELETE":
            which = q.get("which", "user")
            if which == "user" and user:
                os.remove(user)
                meta.pop("user", None)
            if which == "wm" and wm:
                os.remove(wm)
                meta.pop("wm", None)
            _write_meta(meta_path, meta)
            return self.send_json({"ok": True})
        raise ApiError(405, "Method not allowed")

    # ---------- public intake ----------
    def public_info(self):
        con = connect()
        try:
            s = {r["key"]: r["value"] for r in con.execute("SELECT * FROM settings")}
        finally:
            con.close()
        return {"practice_name": s.get("practice_name", ""), "practitioner": s.get("practitioner", "")}

    def public_intake(self, body):
        kind = body.get("kind")
        if kind not in ("patient", "client_request", "practice"):
            raise ApiError(400, "Unknown intake type")
        answers = body.get("answers") or {}
        name = (answers.get("name") or "").strip()
        if not name:
            raise ApiError(400, "Name is required")
        summary = (answers.get("chief_complaint") or answers.get("request_summary")
                   or answers.get("idea_summary") or "")[:300]
        con = connect()
        try:
            cur = con.execute(
                "INSERT INTO intakes(kind,name,email,phone,summary,data) VALUES (?,?,?,?,?,?)",
                (kind, name, answers.get("email", ""), answers.get("phone", ""), summary,
                 json.dumps(answers, ensure_ascii=False)))
            con.commit()
            return {"ok": True, "id": cur.lastrowid}
        finally:
            con.close()

    # ---------- private API ----------
    def api(self, con, method, parts, q):
        if not parts:
            raise ApiError(404, "Not found")
        head = parts[0]

        if head == "dashboard" and method == "GET":
            return self.dashboard(con)
        if head == "search" and method == "GET":
            return self.global_search(con, q.get("q", ""))
        if head == "settings":
            if method == "GET":
                return {r["key"]: r["value"] for r in con.execute("SELECT * FROM settings")}
            if method == "PUT":
                for k, v in self.read_json().items():
                    if k in SETTING_KEYS:
                        con.execute("INSERT OR REPLACE INTO settings VALUES (?,?)", (k, str(v)))
                return {"ok": True}
        if head == "backup":
            if method == "POST":
                return {"file": make_backup("manual"), "folder": BACKUP_DIR}
            if method == "GET":
                files = sorted(os.listdir(BACKUP_DIR), reverse=True)
                return {"folder": BACKUP_DIR, "files": files[:50]}
        if head == "users":
            return self.users_api(con, method, parts, q)
        if head == "audit" and method == "GET":
            return self.audit_list(con, q)
        if head == "restore" and method == "POST":
            out = self.restore(con, self.read_json(limit=600_000_000))
            audit(con, self.user, "restore", detail=f"Database restored from an encrypted backup (previous data kept as {out['safety_copy']})", ip=self.client_address[0])
            return out
        if head == "export" and method == "GET":
            out = {}
            for t in WRITABLE:
                out[t] = rows(con.execute(f"SELECT * FROM {t}"))
            out["exported_at"] = dt.datetime.now().isoformat()
            return out
        if head == "intakes" and len(parts) == 3 and parts[2] == "convert" and method == "POST":
            return self.convert_intake(con, int(parts[1]), self.read_json())
        if head == "projects" and len(parts) == 2 and method == "GET":
            p = self.project_detail(con, int(parts[1]))
            if self.user and self.user["role"] == "front_desk":
                p["entries"] = []          # treatment notes stay with practitioners
                p["notes_hidden"] = True
            return p
        if head == "library" and len(parts) == 1 and method == "GET":
            return self.library_lookup(con, q)

        if head not in WRITABLE:
            raise ApiError(404, "Not found")
        table = head

        if method == "GET" and len(parts) == 1:
            return self.list_rows(con, table, q)
        if method == "GET" and len(parts) == 2:
            r = con.execute(f"SELECT * FROM {table} WHERE id=?", (int(parts[1]),)).fetchone()
            if not r:
                raise ApiError(404, "Not found")
            return dict(r)
        if method == "POST" and len(parts) == 1:
            data = self.clean(table, self.read_json())
            if not data:
                raise ApiError(400, "Nothing to save")
            cols = ",".join(data)
            qs = ",".join("?" * len(data))
            cur = con.execute(f"INSERT INTO {table}({cols}) VALUES ({qs})", list(data.values()))
            self.touch(con, table, data)
            return dict(con.execute(f"SELECT * FROM {table} WHERE id=?", (cur.lastrowid,)).fetchone())
        if method == "PUT" and len(parts) == 2:
            rid = int(parts[1])
            data = self.clean(table, self.read_json())
            if data:
                sets = ",".join(f"{c}=?" for c in data)
                if table == "projects":
                    sets += ",updated_at=datetime('now','localtime')"
                    # keep the completion date in step with the status (board drags, the Edit form...)
                    if "status" in data and "completed_at" not in data:
                        sets += (",completed_at=COALESCE(completed_at, date('now','localtime'))"
                                 if data["status"] == "done" else ",completed_at=NULL")
                con.execute(f"UPDATE {table} SET {sets} WHERE id=?", list(data.values()) + [rid])
            row = con.execute(f"SELECT * FROM {table} WHERE id=?", (rid,)).fetchone()
            if not row:
                raise ApiError(404, "Not found")
            self.touch(con, table, dict(row))
            return dict(row)
        if method == "DELETE" and len(parts) == 2:
            rid = int(parts[1])
            row = con.execute(f"SELECT * FROM {table} WHERE id=?", (rid,)).fetchone()
            self._deleted_row = dict(row) if row else None
            con.execute(f"DELETE FROM {table} WHERE id=?", (rid,))
            if row:
                self.touch(con, table, dict(row))
            return {"ok": True}
        raise ApiError(405, "Method not allowed")

    def users_api(self, con, method, parts, q):
        ip = self.client_address[0]
        cols = "id, name, username, role, active, last_login, created_at"
        if method == "GET":
            return rows(con.execute(f"SELECT {cols} FROM users ORDER BY active DESC, name"))
        b = self.read_json()
        if not auth_enabled(con):
            raise ApiError(409, "Turn on logins first (create the owner account)")
        if method == "POST" and len(parts) == 1:
            name, username, pin, role = (b.get("name") or "").strip(), (b.get("username") or "").strip(), str(b.get("pin") or ""), b.get("role")
            if not name or not re.match(r"^[A-Za-z0-9._-]{2,32}$", username):
                raise ApiError(400, "Enter a name and a user name (letters, numbers, dot, dash)")
            if role not in ROLES:
                raise ApiError(400, "Choose a role")
            if not valid_pin(pin):
                raise ApiError(400, "Use a PIN of 4-12 digits or a password of at least 6 characters")
            if con.execute("SELECT 1 FROM users WHERE username=? COLLATE NOCASE", (username,)).fetchone():
                raise ApiError(409, "That user name is taken")
            cur = con.execute("INSERT INTO users(name,username,role,pin_hash) VALUES (?,?,?,?)", (name, username, role, hash_pin(pin)))
            audit(con, self.user, "user_added", "users", cur.lastrowid, detail=f"{name} ({ROLE_LABEL[role]})", ip=ip)
            return dict(con.execute(f"SELECT {cols} FROM users WHERE id=?", (cur.lastrowid,)).fetchone())
        if method == "PUT" and len(parts) == 2:
            uid = int(parts[1])
            u = con.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
            if not u:
                raise ApiError(404, "Not found")
            role = b.get("role", u["role"]); active = int(b.get("active", u["active"]))
            if role not in ROLES:
                raise ApiError(400, "Choose a role")
            owners = con.execute("SELECT COUNT(*) FROM users WHERE role='owner' AND active=1 AND id!=?", (uid,)).fetchone()[0]
            if (u["role"] == "owner" and u["active"]) and (role != "owner" or not active) and owners == 0:
                raise ApiError(400, "Keep at least one active owner account")
            name = (b.get("name") or u["name"]).strip()
            con.execute("UPDATE users SET name=?, role=?, active=? WHERE id=?", (name, role, active, uid))
            changes = []
            if b.get("pin"):
                if not valid_pin(b["pin"]):
                    raise ApiError(400, "Use a PIN of 4-12 digits or a password of at least 6 characters")
                con.execute("UPDATE users SET pin_hash=? WHERE id=?", (hash_pin(str(b["pin"])), uid))
                changes.append("PIN reset")
            if role != u["role"]:
                changes.append(f"role -> {ROLE_LABEL[role]}")
            if active != u["active"]:
                changes.append("reactivated" if active else "deactivated")
            if not active or role != u["role"] or b.get("pin"):
                with _auth_lock:       # sign them out everywhere
                    for t in [t for t, sv in SESSIONS.items() if sv["uid"] == uid]:
                        SESSIONS.pop(t, None)
            audit(con, self.user, "user_changed", "users", uid, detail=f"{name}: {', '.join(changes) or 'details'}", ip=ip)
            return dict(con.execute(f"SELECT {cols} FROM users WHERE id=?", (uid,)).fetchone())
        raise ApiError(405, "Method not allowed")

    def audit_list(self, con, q):
        where, args = [], []
        for k, col in (("user_id", "user_id"), ("client_id", "client_id"), ("action", "action")):
            if q.get(k):
                where.append(f"{col}=?"); args.append(q[k])
        if q.get("from"):
            where.append("at >= ?"); args.append(q["from"])
        if q.get("to"):
            where.append("at < ?"); args.append(q["to"])
        if q.get("q"):
            where.append("(client_name LIKE ? OR user_name LIKE ? OR detail LIKE ?)"); args += [f"%{q['q']}%"] * 3
        limit = min(int(q.get("limit") or 500), 20000)
        sql = "SELECT * FROM audit_log" + (" WHERE " + " AND ".join(where) if where else "") + f" ORDER BY id DESC LIMIT {limit}"
        return rows(con.execute(sql, args))

    @staticmethod
    def clean(table, body):
        out = {}
        for c in WRITABLE[table]:
            if c in body:
                v = body[c]
                if isinstance(v, (list, dict)):
                    v = json.dumps(v, ensure_ascii=False)
                if v == "" and c.endswith("_id"):
                    v = None
                out[c] = v
        return out

    @staticmethod
    def touch(con, table, data):
        pid = data.get("project_id")
        if table in ("tasks", "entries") and pid:
            con.execute("UPDATE projects SET updated_at=datetime('now','localtime') WHERE id=?", (pid,))

    def list_rows(self, con, table, q):
        where, args = [], []
        text = q.get("q", "").strip()
        if text and table in SEARCH_COLS:
            for word in text.split():
                like = f"%{word}%"
                where.append("(" + " OR ".join(f"{c} LIKE ?" for c in SEARCH_COLS[table]) + ")")
                args += [like] * len(SEARCH_COLS[table])
        for key in ("status", "kind", "meridian", "category", "organ", "project_id", "client_id", "invoice_id", "tax_year"):
            if key in q and q[key] != "" and key in WRITABLE[table]:
                where.append(f"{key}=?")
                args.append(q[key])
        if table == "appointments":           # date range: ?from=YYYY-MM-DD&to=YYYY-MM-DD (to is exclusive)
            if q.get("from"):
                where.append("start >= ?"); args.append(q["from"])
            if q.get("to"):
                where.append("start < ?"); args.append(q["to"])
        sql = f"SELECT * FROM {table}"
        if table == "projects":
            sql = ("SELECT p.*, c.name AS client_name, "
                   "(SELECT COUNT(*) FROM tasks t WHERE t.project_id=p.id) AS task_count, "
                   "(SELECT COUNT(*) FROM tasks t WHERE t.project_id=p.id AND t.status='done') AS tasks_done, "
                   "(SELECT MAX(date) FROM entries e WHERE e.project_id=p.id) AS last_entry "
                   "FROM projects p LEFT JOIN clients c ON c.id=p.client_id")
            where = [w.replace("status=", "p.status=").replace("kind=", "p.kind=") if w.endswith("=?") else w
                     for w in where]
            where = [w.replace("title LIKE", "p.title LIKE").replace("description LIKE", "p.description LIKE")
                     for w in where]
        if where:
            sql += " WHERE " + " AND ".join(where)
        order = ORDER[table]
        if table == "projects":
            order = "p.updated_at DESC"
        sql += f" ORDER BY {order} LIMIT {min(int(q.get('limit', 1000)), 5000)}"
        return rows(con.execute(sql, args))

    def project_detail(self, con, pid):
        p = con.execute(
            "SELECT p.*, c.name AS client_name FROM projects p LEFT JOIN clients c ON c.id=p.client_id "
            "WHERE p.id=?", (pid,)).fetchone()
        if not p:
            raise ApiError(404, "Project not found")
        p = dict(p)
        p["tasks"] = rows(con.execute("SELECT * FROM tasks WHERE project_id=? ORDER BY status='done', sort, id", (pid,)))
        p["entries"] = rows(con.execute("SELECT * FROM entries WHERE project_id=? ORDER BY date DESC, id DESC", (pid,)))
        p["intakes"] = rows(con.execute("SELECT * FROM intakes WHERE project_id=?", (pid,)))
        ids = [int(x) for x in (p.get("pattern_ids") or "").split(",") if x.strip().isdigit()]
        p["patterns"] = rows(con.execute(
            f"SELECT * FROM patterns WHERE id IN ({','.join('?' * len(ids))})", ids)) if ids else []
        if p.get("client_id"):
            c = con.execute("SELECT * FROM clients WHERE id=?", (p["client_id"],)).fetchone()
            p["client"] = dict(c) if c else None
        return p

    def convert_intake(self, con, iid, body):
        it = con.execute("SELECT * FROM intakes WHERE id=?", (iid,)).fetchone()
        if not it:
            raise ApiError(404, "Intake not found")
        it = dict(it)
        answers = json.loads(it["data"] or "{}")
        client_id = body.get("client_id") or it.get("client_id")
        if not client_id:
            ckind = {"patient": "patient", "client_request": "client", "practice": "internal"}[it["kind"]]
            if it["kind"] != "practice":
                cur = con.execute(
                    "INSERT INTO clients(name,kind,email,phone,dob,address,emergency_contact,notes) VALUES (?,?,?,?,?,?,?,?)",
                    (it["name"], ckind, it["email"], it["phone"], answers.get("dob", ""),
                     answers.get("address", ""), answers.get("emergency_contact", ""),
                     f"Created from intake #{iid}"))
                client_id = cur.lastrowid
        pkind = {"patient": "patient_case", "client_request": "client_project", "practice": "practice"}[it["kind"]]
        default_title = {
            "patient_case": f"{it['name']} - {answers.get('chief_complaint', 'Treatment plan')[:60]}",
            "client_project": answers.get("project_title") or f"{it['name']} request",
            "practice": answers.get("project_title") or (it["summary"] or "")[:60] or "Practice project",
        }[pkind]
        desc_lines = [f"{k.replace('_', ' ').capitalize()}: {v}" for k, v in answers.items()
                      if v not in ("", None, [], False) and k not in ("name", "email", "phone", "consent")]
        cur = con.execute(
            "INSERT INTO projects(title,kind,status,priority,client_id,owner,due_date,budget,description,goals) "
            "VALUES (?,?,?,?,?,?,?,?,?,?)",
            (body.get("title") or default_title, pkind, "planned",
             answers.get("urgency_level") or body.get("priority") or "normal",
             client_id, body.get("owner", ""), answers.get("deadline", ""), answers.get("budget", ""),
             "\n".join(desc_lines), answers.get("goals", "")))
        pid = cur.lastrowid
        starter = {
            "patient_case": ["Review intake and health history", "Initial consultation & assessment",
                             "Set treatment plan and frequency", "Re-assess after 4 sessions"],
            "client_project": ["Review request", "Reply with scope / quote", "Kick-off", "Deliver"],
            "practice": ["Define scope", "Plan first steps", "Review progress"],
        }[pkind]
        for i, t in enumerate(starter):
            con.execute("INSERT INTO tasks(project_id,title,sort) VALUES (?,?,?)", (pid, t, i))
        if pkind == "patient_case":       # new patient goes on the waiting list, ready to drag onto the calendar
            con.execute("INSERT INTO appointments(client_id,project_id,kind,status,duration,notes) VALUES (?,?,?,?,?,?)",
                        (client_id, pid, "initial", "waiting", 90, f"From intake #{iid}"))
        con.execute("UPDATE intakes SET status='accepted', client_id=?, project_id=? WHERE id=?",
                    (client_id, pid, iid))
        return {"project_id": pid, "client_id": client_id}

    def dashboard(self, con):
        one = lambda sql, *a: con.execute(sql, a).fetchone()[0]
        today = dt.date.today().isoformat()
        week = (dt.date.today() + dt.timedelta(days=7)).isoformat()
        return {
            "counts": {
                "new_intakes": one("SELECT COUNT(*) FROM intakes WHERE status='new'"),
                "active_projects": one("SELECT COUNT(*) FROM projects WHERE status IN ('planned','active')"),
                "patient_cases": one("SELECT COUNT(*) FROM projects WHERE kind='patient_case' AND status IN ('planned','active')"),
                "open_tasks": one("SELECT COUNT(*) FROM tasks WHERE status!='done'"),
                "overdue_tasks": one("SELECT COUNT(*) FROM tasks WHERE status!='done' AND due_date!='' AND due_date<?", today),
                "clients": one("SELECT COUNT(*) FROM clients"),
                "library": one("SELECT (SELECT COUNT(*) FROM points)+(SELECT COUNT(*) FROM herbs)+"
                               "(SELECT COUNT(*) FROM formulas)+(SELECT COUNT(*) FROM patterns)"),
            },
            "status_counts": {r["status"]: r["n"] for r in con.execute("SELECT status, COUNT(*) AS n FROM projects GROUP BY status")},
            "tasks_done": one("SELECT COUNT(*) FROM tasks WHERE status='done'"),
            "tasks_total": one("SELECT COUNT(*) FROM tasks"),
            "weekly": self.weekly_treatments(con),
            "intakes": rows(con.execute("SELECT id,kind,name,summary,submitted_at FROM intakes WHERE status='new' ORDER BY submitted_at DESC LIMIT 6")),
            "due_soon": rows(con.execute(
                "SELECT t.*, p.title AS project_title FROM tasks t JOIN projects p ON p.id=t.project_id "
                "WHERE t.status!='done' AND t.due_date!='' AND t.due_date IS NOT NULL AND t.due_date<=? "
                "ORDER BY t.due_date LIMIT 10", (week,))),
            "recent_entries": rows(con.execute(
                "SELECT e.id,e.date,e.kind,e.summary,e.project_id,p.title AS project_title FROM entries e "
                "JOIN projects p ON p.id=e.project_id ORDER BY e.date DESC, e.id DESC LIMIT 6")),
            "recent_projects": rows(con.execute(
                "SELECT p.id,p.title,p.kind,p.status,p.priority,p.due_date,c.name AS client_name FROM projects p "
                "LEFT JOIN clients c ON c.id=p.client_id WHERE p.status NOT IN ('done','cancelled') "
                "ORDER BY p.updated_at DESC LIMIT 8")),
        }

    @staticmethod
    def weekly_treatments(con, weeks=8):
        """Treatments recorded per week (Monday start) for the last N weeks, oldest first."""
        today = dt.date.today()
        start = today - dt.timedelta(days=today.weekday()) - dt.timedelta(weeks=weeks - 1)
        counts = [0] * weeks
        for r in con.execute("SELECT date FROM entries WHERE kind='treatment' AND date >= ?", (start.isoformat(),)):
            try:
                d = dt.date.fromisoformat((r["date"] or "")[:10])
            except ValueError:
                continue
            i = (d - start).days // 7
            if 0 <= i < weeks:
                counts[i] += 1
        return [{"week": (start + dt.timedelta(weeks=i)).isoformat(), "count": c} for i, c in enumerate(counts)]

    def global_search(self, con, text):
        text = text.strip()
        if not text:
            return {}
        out = {}
        for t in ("projects", "clients", "intakes", "points", "herbs", "formulas", "patterns"):
            out[t] = self.list_rows(con, t, {"q": text, "limit": "8"})
        return out

    def library_lookup(self, con, q):
        """Resolve comma lists of point codes / herb / formula names to library rows."""
        out = {}
        if q.get("points"):
            codes = [c.strip().upper() for c in q["points"].split(",") if c.strip()]
            if codes:
                out["points"] = rows(con.execute(
                    f"SELECT * FROM points WHERE UPPER(code) IN ({','.join('?' * len(codes))})", codes))
        if q.get("herbs"):
            names = [c.strip().lower() for c in q["herbs"].split(",") if c.strip()]
            if names:
                out["herbs"] = rows(con.execute(
                    f"SELECT * FROM herbs WHERE LOWER(pinyin) IN ({','.join('?' * len(names))})", names))
        if q.get("formulas"):
            names = [c.strip().lower() for c in q["formulas"].split(",") if c.strip()]
            if names:
                out["formulas"] = rows(con.execute(
                    f"SELECT * FROM formulas WHERE LOWER(pinyin) IN ({','.join('?' * len(names))})", names))
        return out


IMAGE_TYPES = ("herbs", "points", "formulas", "patterns")
IMAGE_EXT = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif"}
WM_UA = "MeridianDesk/1.0 (local practice software; https://github.com/Dotsong/meridian-)"
_fetch_locks = {}
_fetch_guard = threading.Lock()


def _img_files(kind, rid):
    """Return (user_image, wikimedia_image, meta_path) for an entry, existing files only for images."""
    base = os.path.join(IMAGE_DIR, f"{kind}-{rid}")
    found = {"user": None, "wm": None}
    if os.path.isdir(IMAGE_DIR):
        for name in os.listdir(IMAGE_DIR):
            stem, _, ext = name.rpartition(".")
            if stem == f"{kind}-{rid}-user" and ext != "json":
                found["user"] = os.path.join(IMAGE_DIR, name)
            elif stem == f"{kind}-{rid}-wm" and ext != "json":
                found["wm"] = os.path.join(IMAGE_DIR, name)
    return found["user"], found["wm"], base + ".json"


def _read_meta(path):
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return {}


def _write_meta(path, meta):
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(meta, fh, ensure_ascii=False)


def _wm_get(url, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": WM_UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def _strip_html(t):
    return re.sub(r"<[^>]+>", "", t or "").strip()


def fetch_wikimedia(query):
    """Find the free-licensed lead image of a Wikipedia article and download a thumbnail.
    Returns (bytes, ext, meta) or None. Only images Wikipedia marks as freely licensed are used."""
    api = "https://en.wikipedia.org/w/api.php?"
    params = {"action": "query", "format": "json", "redirects": 1, "titles": query,
              "prop": "pageimages", "piprop": "name", "pilicense": "free"}
    data = json.loads(_wm_get(api + urlencode(params)))
    page = next(iter(data.get("query", {}).get("pages", {}).values()), {})
    name, article = page.get("pageimage"), page.get("title")
    if not name:
        params = {"action": "query", "format": "json", "generator": "search", "gsrsearch": query, "gsrlimit": 1,
                  "prop": "pageimages", "piprop": "name", "pilicense": "free"}
        data = json.loads(_wm_get(api + urlencode(params)))
        page = next(iter(data.get("query", {}).get("pages", {}).values()), {})
        name, article = page.get("pageimage"), page.get("title")
    if not name:
        return None
    for host in ("https://commons.wikimedia.org", "https://en.wikipedia.org"):
        params = {"action": "query", "format": "json", "titles": "File:" + name, "prop": "imageinfo",
                  "iiprop": "url|extmetadata|mime", "iiurlwidth": 800}
        info = json.loads(_wm_get(host + "/w/api.php?" + urlencode(params)))
        fpage = next(iter(info.get("query", {}).get("pages", {}).values()), {})
        if fpage.get("imageinfo"):
            ii = fpage["imageinfo"][0]
            break
    else:
        return None
    url = ii.get("thumburl") or ii.get("url")
    body = _wm_get(url, timeout=30)
    ext = url.rsplit(".", 1)[-1].lower()
    ext = {"jpeg": "jpg"}.get(ext, ext)
    if ext not in ("jpg", "png", "webp", "gif"):
        ext = "jpg"
    em = ii.get("extmetadata", {})
    meta = {
        "source": "wikimedia", "query": query, "article": article,
        "article_url": "https://en.wikipedia.org/wiki/" + (article or "").replace(" ", "_"),
        "file": name, "file_url": ii.get("descriptionurl"),
        "artist": _strip_html(em.get("Artist", {}).get("value")) or "Unknown",
        "license": _strip_html(em.get("LicenseShortName", {}).get("value")),
        "license_url": _strip_html(em.get("LicenseUrl", {}).get("value")),
        "fetched": dt.datetime.now().isoformat(timespec="seconds"),
    }
    return body, ext, meta


def herb_image_query(row):
    from seed_hanzi import HERB_IMAGE_QUERY
    return HERB_IMAGE_QUERY.get(row["pinyin"]) or (row["common"] or row["pharmaceutical"] or row["pinyin"])


def lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return "your-computer-ip"


def main():
    ap = argparse.ArgumentParser(description="MeridianDesk local server")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--lan", action="store_true", help="allow intake forms from other devices on your network")
    ap.add_argument("--no-browser", action="store_true")
    args = ap.parse_args()

    init_db()
    daily_backup()
    host = "0.0.0.0" if args.lan else "127.0.0.1"
    try:
        httpd = ThreadingHTTPServer((host, args.port), Handler)
    except OSError:
        print(f"Port {args.port} is already in use - MeridianDesk may already be running.")
        print(f"Opening http://127.0.0.1:{args.port} in your browser.")
        if not args.no_browser:
            webbrowser.open(f"http://127.0.0.1:{args.port}")
        if getattr(sys, "frozen", False):
            try:
                input("Press Enter to close this window.")
            except EOFError:
                pass
        return
    url = f"http://127.0.0.1:{args.port}"
    print("=" * 60)
    print(" MeridianDesk is running")
    print(f" Open:      {url}")
    if args.lan:
        print(f" Intake form for other devices: http://{lan_ip()}:{args.port}/intake")
        print(" (Other devices can ONLY see the intake form.)")
    print(f" Data file: {DB_PATH}")
    print(" Close this window or press Ctrl+C to stop.")
    print("=" * 60)
    if not args.no_browser:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
