"""Build the online showcase of MeridianDesk into the  web/  folder.

    python build_web.py

The result is a static website (no Python server needed) that Vercel, Netlify or
GitHub Pages can host. A service worker (web_src/sw.js) runs the same API as
server.py inside each visitor's browser, on SQLite compiled to WebAssembly
(sql.js), starting from a database of FICTIONAL sample data (web_src/demo_data.py).
Visitors' changes stay in their own browser.

Needs: Python 3, Node.js (to pre-parse the sample messages) and the sql.js files
in web_src/vendor (sql-wasm.js, sql-wasm.wasm, from the sql.js npm package).
"""
import datetime as dt
import hashlib
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, "web_src")
OUT = os.path.join(ROOT, "web")
sys.path.insert(0, ROOT)
sys.path.insert(0, SRC)

import server  # noqa: E402
import demo_data as D  # noqa: E402
from seed_hanzi import HERB_IMAGE_QUERY  # noqa: E402


def build_db(path):
    server.DATA_DIR = os.path.dirname(path)
    server.BACKUP_DIR = os.path.join(server.DATA_DIR, "backups")
    server.IMAGE_DIR = os.path.join(server.DATA_DIR, "images")
    server.DB_PATH = path
    server.init_db()
    con = sqlite3.connect(path)
    con.row_factory = sqlite3.Row
    base = dt.date.today()
    day = lambda n: (base + dt.timedelta(days=n)).isoformat()
    stamp = lambda n, hm="10:00:00": f"{day(n)} {hm}"

    for k, v in D.PRACTICE.items():
        con.execute("INSERT OR REPLACE INTO settings VALUES (?,?)", (k, v))
    con.execute("INSERT OR REPLACE INTO settings VALUES ('demo_base', ?)", (base.isoformat(),))

    cid = {}
    for i, c in enumerate(D.CLIENTS):
        cur = con.execute("INSERT INTO clients(name,kind,email,phone,dob,address,emergency_contact,notes,created_at) "
                          "VALUES (?,?,?,?,?,?,?,?,?)", (*c, stamp(-120 + i * 9)))
        cid[c[0]] = cur.lastrowid
    pat = {r["name"]: r["id"] for r in con.execute("SELECT id, name FROM patterns")}
    pid = []
    for i, p in enumerate(D.PROJECTS):
        title, kind, status, prio, cname, s, d, budget, desc, goals, pats = p
        ids = ",".join(str(pat[n]) for n in pats)
        upd = max(s, -30 + i)
        cur = con.execute(
            "INSERT INTO projects(title,kind,status,priority,client_id,owner,start_date,due_date,budget,description,goals,"
            "pattern_ids,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (title, kind, status, prio, cid.get(cname), D.PRACTICE["practitioner"], day(s), day(d), budget, desc, goals,
             ids, stamp(s), stamp(min(upd, 0), "09:%02d:00" % i)))
        pid.append(cur.lastrowid)
    for pi, tasks in D.TASKS.items():
        for j, (t, st, due) in enumerate(tasks):
            con.execute("INSERT INTO tasks(project_id,title,status,assignee,due_date,sort) VALUES (?,?,?,?,?,?)",
                        (pid[pi], t, st, D.PRACTICE["practitioner"], day(due), j))
    for pi, entries in D.ENTRIES.items():
        for e in entries:
            off, *rest = e
            con.execute("INSERT INTO entries(project_id,kind,date,summary,chief_complaint,tongue,pulse,diagnosis,points,herbs,"
                        "techniques,response,next_steps) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        (pid[pi], D.ENTRY_KIND.get(pi, "treatment"), day(off), *rest))
        last = max(e[0] for e in entries)
        con.execute("UPDATE projects SET updated_at=? WHERE id=?", (stamp(min(last, 0), "17:00:00"), pid[pi]))

    # Inbox: three sample messages already imported by the parser, plus two form submissions.
    parsed = parse_samples()
    for n, (idx, off) in enumerate([(3, -1), (4, 0), (0, -2)]):
        s = parsed[idx]
        a = dict(s["answers"], import_source=f"Imported from {s['title'].split(':')[0].lower()}", original_text=s["text"], consent="")
        summ = (a.get("chief_complaint") or a.get("request_summary") or "")[:300]
        con.execute("INSERT INTO intakes(kind,name,email,phone,summary,data,submitted_at) VALUES (?,?,?,?,?,?,?)",
                    (s["kind"], a.get("name", ""), a.get("email", ""), a.get("phone", ""), summ,
                     json.dumps(a, ensure_ascii=False), stamp(off, "%02d:15:00" % (9 + n))))
    forms = [
        ("client_request", -3, {"name": "Marcus Bell", "email": "marcus@riverside-run.example.com", "phone": "(555) 404-8812",
          "organization": "Riverside Running Club", "project_title": "Recovery clinic for marathon runners",
          "request_summary": "We'd like a monthly recovery clinic for our members in the 8 weeks before the city marathon: cupping, gua sha and a short talk on recovery.",
          "budget": "$600-900", "deadline": day(40)}),
        ("practice", -4, {"name": "Jo (front desk)", "project_title": "Community acupuncture evening",
          "idea_summary": "A low-cost, sliding-scale group session every other Thursday evening in the big treatment room. Would bring in new patients and help people who can't afford private sessions.",
          "budget": "Chairs: about $400"}),
    ]
    for kind, off, a in forms:
        con.execute("INSERT INTO intakes(kind,name,email,phone,summary,data,submitted_at) VALUES (?,?,?,?,?,?,?)",
                    (kind, a["name"], a.get("email", ""), a.get("phone", ""), (a.get("request_summary") or a.get("idea_summary"))[:300],
                     json.dumps(a, ensure_ascii=False), stamp(off, "14:40:00")))

    con.execute("CREATE TABLE demo_images (kind TEXT, rid INTEGER, query TEXT, wm_src TEXT, wm_meta TEXT, "
                "wm_none INTEGER DEFAULT 0, user_data TEXT, PRIMARY KEY(kind, rid))")
    for r in con.execute("SELECT id, pinyin, common, pharmaceutical FROM herbs").fetchall():
        q = HERB_IMAGE_QUERY.get(r["pinyin"]) or r["common"] or r["pharmaceutical"] or r["pinyin"]
        con.execute("INSERT INTO demo_images(kind, rid, query) VALUES ('herbs', ?, ?)", (r["id"], q))
    con.commit()
    con.execute("VACUUM")
    con.close()


def parse_samples():
    js = r"""
const fs = require('fs');
global.window = global; global.document = { addEventListener() {} };
const src = fs.readFileSync(process.argv[1], 'utf8');
const [S, P] = new Function(src + ';return [IMPORT_SAMPLES, parseIntakeText];')();
console.log(JSON.stringify(S.map((s) => ({ title: s.title, text: s.text, ...P(s.text) }))));
"""
    out = subprocess.run(["node", "-e", js, os.path.join(ROOT, "static", "importer.js")],
                         capture_output=True, text=True, check=True).stdout
    return json.loads(out)


REPLACE = {
    "app.js": [('document.addEventListener("DOMContentLoaded", function boot() {', 'demoReady(function boot() {')],
    "intake.js": [('document.addEventListener("DOMContentLoaded", bootIntakePage);', 'demoReady(bootIntakePage);'),
                  ("Everything you share stays on this practice's computer.",
                   "This is a demo: please use made-up details, not real health information.")],
    "index.html": [('<link rel="stylesheet" href="/style.css">',
                    '<link rel="stylesheet" href="/style.css">\n<link rel="stylesheet" href="/demo.css">\n<script src="/demo.js"></script>'),
                   ("<title>MeridianDesk</title>", "<title>MeridianDesk - live demo</title>\n<meta name=\"description\" content=\"MeridianDesk: practice and project management with intake forms and a Chinese medicine reference library. Live demo with fictional data.\">"),
                   ("Runs only on this computer.<br>Data: data/meridiandesk.db", "Online demo with fictional data.<br>Saved in this browser only.")],
    "intake.html": [('<link rel="stylesheet" href="/style.css">',
                     '<link rel="stylesheet" href="/style.css">\n<link rel="stylesheet" href="/demo.css">\n<script src="/demo.js"></script>')],
}


def build_site():
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    shutil.copytree(os.path.join(ROOT, "static"), OUT, ignore=shutil.ignore_patterns("icon.ico"))
    for name, pairs in REPLACE.items():
        p = os.path.join(OUT, name)
        text = open(p, encoding="utf-8").read()
        for a, b in pairs:
            if a not in text:
                raise SystemExit(f"build_web: could not find expected text in {name}: {a[:60]}")
            text = text.replace(a, b)
        open(p, "w", encoding="utf-8", newline="\n").write(text)
    for f in ("demo.js", "demo.css"):
        shutil.copy(os.path.join(SRC, f), OUT)
    shutil.copytree(os.path.join(SRC, "vendor"), os.path.join(OUT, "vendor"), dirs_exist_ok=True)
    db = os.path.join(OUT, "demo.db")
    tmp = tempfile.mkdtemp()
    try:
        build_db(os.path.join(tmp, "demo.db"))
        shutil.copy(os.path.join(tmp, "demo.db"), db)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    # Version = content hash, so visitors get the new demo data after each rebuild
    hsh = hashlib.sha256()
    for root, _, files in sorted(os.walk(OUT)):
        for f in sorted(files):
            if f != "demo.db":
                hsh.update(open(os.path.join(root, f), "rb").read())
    hsh.update(open(os.path.join(SRC, "demo_data.py"), "rb").read())
    sw = open(os.path.join(SRC, "sw.js"), encoding="utf-8").read().replace("__DEMO_VERSION__", hsh.hexdigest()[:12])
    open(os.path.join(OUT, "sw.js"), "w", encoding="utf-8", newline="\n").write(sw)
    size = sum(os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(OUT) for f in fs)
    print(f"Built {OUT}  ({size / 1e6:.1f} MB, demo.db {os.path.getsize(db) / 1e6:.1f} MB)")


if __name__ == "__main__":
    build_site()
