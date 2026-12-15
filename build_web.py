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

    # Diagnosis codes on the cases and measures on each treatment (for superbills and progress charts)
    icd = {0: "G44.209, G47.00", 1: "M25.561, M76.31", 2: "N97.9, N94.6", 3: "E11.42, G62.9", 4: "N95.1, G47.00"}
    for pi, codes in icd.items():
        con.execute("UPDATE projects SET icd10=? WHERE id=?", (codes, pid[pi]))
    curves = {0: {"Pain (0-10)": [7, 6, 5, 3, 2], "Sleep quality (0-10)": [3, 4, 5, 6, 7], "Headaches per week": [4, 2, 1, 0, 1]},
              1: {"Pain (0-10)": [6, 4, 3, 1], "Function (0-10)": [4, 6, 7, 9]},
              2: {"Cramping (0-10)": [7, 6, 5, 3], "Cycle length (days)": [34, 33, 32, 31]},
              4: {"Hot flushes per day": [8, 6, 5], "Sleep quality (0-10)": [3, 4, 6]}}
    for pi, series in curves.items():
        ids = [r[0] for r in con.execute("SELECT id FROM entries WHERE project_id=? AND kind='treatment' ORDER BY date, id", (pid[pi],))]
        for k, eid in enumerate(ids):
            con.execute("UPDATE entries SET measures=? WHERE id=?", (json.dumps({n: v[k] for n, v in series.items() if k < len(v)}), eid))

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

    build_billing(con, base, day, cid, pid)
    build_schedule(con, base, day, cid, pid)
    con.execute("UPDATE invoices SET dx=(SELECT icd10 FROM projects WHERE projects.id=invoices.project_id) WHERE project_id IS NOT NULL")

    con.execute("CREATE TABLE demo_images (kind TEXT, rid INTEGER, query TEXT, wm_src TEXT, wm_meta TEXT, "
                "wm_none INTEGER DEFAULT 0, user_data TEXT, PRIMARY KEY(kind, rid))")
    for r in con.execute("SELECT id, pinyin, common, pharmaceutical FROM herbs").fetchall():
        q = HERB_IMAGE_QUERY.get(r["pinyin"]) or r["common"] or r["pharmaceutical"] or r["pinyin"]
        con.execute("INSERT INTO demo_images(kind, rid, query) VALUES ('herbs', ?, ?)", (r["id"], q))
    con.commit()
    con.execute("VACUUM")
    con.close()


def build_billing(con, base, day, cid, pid):
    """About a year of fictional billing and practice bookkeeping, so the Billing and
    Practice taxes pages have something to show. Dates are relative to the build day
    (the service worker moves them to the visitor's today)."""
    import random
    rnd = random.Random(11)
    settings = {
        "practice_address": "214 Elm Street, Suite 3\nSpringfield",
        "practice_phone": "(555) 610-2200", "practice_email": "hello@willowpine.example.com",
        "invoice_prefix": "WP", "payment_terms": "0", "sales_tax_rate": "6",
        "provider_name": "Lin Avery", "provider_credentials": "L.Ac., Dipl. OM (demo)", "provider_npi": "0000000000 (demo)",
        "provider_license": "Demo license #000000", "place_of_service": "11",
        "billing_prices": "Initial consultation & acupuncture | 120 | n | 97810\nFollow-up acupuncture | 85 | n | 97810\nCupping or gua sha (add-on) | 25 | n\n"
                          "Herbal formula, 1 week (granules) | 35 | y\nPackage: 6 follow-up treatments | 465 | n\nMissed appointment fee | 40 | n",
        "invoice_footer": "Thank you! Card, cash, check and HSA/FSA cards accepted. Questions about your bill: (555) 610-2200.",
        "tax_set_aside_pct": "25",
        "tax_profile": json.dumps({"legal_name": "Willow & Pine Acupuncture LLC (demo)", "entity": "Single-member LLC", "fiscal_year": "Calendar year",
                                   "ein": "00-0000000 (demo)", "state_id": "DEMO-123", "sales_permit": "ST-0000 (demo)", "accountant": "R. Patel, CPA (fictional)",
                                   "accountant_email": "cpa@example.com", "notes": "Home office not claimed. Mileage: standard rate, log in the car."}),
    }
    for k, v in settings.items():
        con.execute("INSERT OR REPLACE INTO settings VALUES (?,?)", (k, v))
    n = [0]

    def invoice(client, d, items, due=0, status="issued", project=None, notes=""):
        n[0] += 1
        sub = sum(round(q * p) for _, q, p, _ in items)
        tax = round(sum(round(q * p) for _, q, p, t in items if t) * 0.06)
        d0 = day(d)
        num = f"WP-{d0[:4]}-{n[0]:04d}"
        cur = con.execute("INSERT INTO invoices(number,client_id,bill_to,project_id,date,due_date,status,items,subtotal_cents,tax_cents,total_cents,notes) "
                          "VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                          (num, cid[client], client, project, d0, day(d + due), status,
                           json.dumps([dict({"desc": a, "qty": q, "price_cents": p, "taxable": t}, **({"cpt": "97810"} if "acupuncture" in a.lower() else {})) for a, q, p, t in items]),
                           sub, tax, sub + tax, notes))
        return cur.lastrowid, sub + tax

    def pay(client, d, amount, method, inv=None, ref=""):
        d = min(d, 0)
        con.execute("INSERT INTO payments(client_id,payer,invoice_id,date,amount_cents,method,reference) VALUES (?,?,?,?,?,?,?)",
                    (cid[client], client, inv, day(d), amount, method, ref))

    FU, INIT, HERB, CUP = ("Follow-up acupuncture", 1, 8500, False), ("Initial consultation & acupuncture", 1, 12000, False), \
        ("Herbal formula, 1 week (granules)", 1, 3500, True), ("Cupping or gua sha (add-on)", 1, 2500, False)
    methods = ["card", "card", "card", "hsa_fsa", "cash", "check"]
    # Treatment visits for the active cases: one invoice per visit, paid at the visit (or later)
    visits = {
        "Maya Thornton": ([-47, -40, -33, -26, -19, -12, -5], 0), "Ben Okafor": ([-28, -24, -14, -9, -2], 1),
        "Elena Rossi": ([-42, -35, -28, -21, -14, -7], 2), "Grace Liu": ([-70, -63, -56, -49, -42], 4),
    }
    for name, (days_, proj) in visits.items():
        for k, d in enumerate(days_):
            items = [INIT if k == 0 else FU] + ([HERB] if name in ("Elena Rossi", "Grace Liu") and k % 2 == 0 else []) + ([CUP] if name == "Ben Okafor" and k % 2 else [])
            iid, tot = invoice(name, d, items, project=pid[proj])
            if name == "Ben Okafor" and d == -14:
                continue                                    # left unpaid: shows as overdue
            if name == "Maya Thornton" and d == -5:
                pay(name, d, 5000, "card", iid, "Visa 4821")   # partly paid: balance due
                continue
            pay(name, d + (0 if rnd.random() < .8 else rnd.randint(1, 6)), tot, rnd.choice(methods), iid)
    # Earlier patients over the past year, so the tax pages have a full year of income
    for name in ("Maya Thornton", "Ben Okafor", "Elena Rossi", "Grace Liu"):
        for d in range(-330, -75, rnd.randint(16, 26)):
            items = [FU] + ([HERB] if rnd.random() < .35 else [])
            iid, tot = invoice(name, d, items)
            pay(name, d, tot, rnd.choice(methods), iid)
    # A wider (fictional) patient base over the past year; some finished treatment and closed their accounts
    extra = ["Aisha Rahman", "Carlos Mendes", "Hannah Kowal", "Jonah Pierce", "Lena Fischer", "Nina Alvarez",
             "Omar Haddad", "Ruth Abernathy", "Sam Whitfield", "Tara Quinn", "Victor Lam", "Zoe Marchetti"]
    for k, name in enumerate(extra):
        start = -350 + rnd.randint(0, 200)
        cur = con.execute("INSERT INTO clients(name,kind,email,phone,notes,created_at) VALUES (?,?,?,?,?,?)",
                          (name, "patient", name.split()[0].lower() + "@example.com", f"(555) 7{k:02d}-{rnd.randint(1000, 9999)}",
                           "Fictional demo patient.", day(start) + " 10:00:00"))
        cid[name] = cur.lastrowid
        finished = k % 4 == 3
        end = min(-3, start + rnd.randint(60, 220)) if finished else -3
        d, first = start, True
        while d <= end:
            items = [INIT if first else FU] + ([HERB] if rnd.random() < .3 else []) + ([CUP] if rnd.random() < .2 else [])
            iid, tot = invoice(name, d, items)
            pay(name, d, tot, rnd.choice(methods), iid)
            first = False
            d += rnd.choice([7, 7, 7, 14, 14, 21])
        con.execute("INSERT INTO billing_accounts(client_id,status,opened_on,closed_on) VALUES (?,?,?,?)",
                    (cid[name], "closed" if finished else "open", day(start), day(end + 5) if finished else ""))
    # Payment plan: Elena's 6-treatment package in 3 monthly instalments (one paid, two upcoming)
    for k in range(3):
        d = -10 + 30 * k
        iid, tot = invoice("Elena Rossi", d, [(f"Instalment {k + 1} of 3: Package: 6 follow-up treatments", 1, 15500, False)], project=pid[2],
                           notes="Payment plan: 3 instalments totalling $465.00.")
        if k == 0:
            pay("Elena Rossi", d, tot, "card", iid, "Mastercard 1102")
    # Walter Kim: first visit booked, invoice issued with 15-day terms (pending, not yet due)
    invoice("Walter Kim", -1, [INIT], due=15, project=pid[3])
    # Client work
    iid, tot = invoice("Northside Yoga Collective", -6, [("Workshop 1: seasonal eating (90 min)", 1, 45000, False)], due=3, project=pid[5])
    iid, tot = invoice("Northside Yoga Collective", -40, [("Deposit: quarterly wellness workshops", 1, 45000, False)], due=14, project=pid[5])
    pay("Northside Yoga Collective", -31, tot, "transfer", iid, "ACH 55102")
    iid, tot = invoice("Bright Path Tech", -5, [("Corporate wellness day: deposit (50%)", 1, 160000, False)], due=-1, project=pid[6])
    invoice("Bright Path Tech", 9, [("Corporate wellness day: balance (50%)", 1, 160000, False)], due=14, project=pid[6])
    iid, tot = invoice("Harbor Physio (partner)", -60, [("Shared workshop room hire", 1, 30000, False)], due=30, project=pid[9])
    pay("Harbor Physio (partner)", -35, tot, "check", iid, "Check 1044")
    # Accounts: open for everyone billed; Harbor Physio closed after the pilot
    for name in ("Maya Thornton", "Ben Okafor", "Elena Rossi", "Walter Kim", "Grace Liu", "Northside Yoga Collective", "Bright Path Tech", "Harbor Physio (partner)"):
        closed = name == "Harbor Physio (partner)"
        con.execute("INSERT INTO billing_accounts(client_id,status,opened_on,closed_on,payment_terms,insurance,notes) VALUES (?,?,?,?,?,?,?)",
                    (cid[name], "closed" if closed else "open", day(-330 if name in visits else -60), day(-30) if closed else "",
                     "14" if name in ("Northside Yoga Collective", "Bright Path Tech") else "",
                     {"Maya Thornton": "HSA card (Lively)", "Walter Kim": "Medicare: acupuncture covered for chronic low back pain only; self-pay for neuropathy"}.get(name, ""),
                     "Pilot finished; account settled." if closed else ""))
    # Practice expenses for the past year
    def expense(d, vendor, cat, desc, cents, method="card"):
        if d > 0:
            return
        con.execute("INSERT INTO expenses(date,vendor,category,description,amount_cents,method,deductible,receipt) VALUES (?,?,?,?,?,?,1,?)",
                    (day(d), vendor, cat, desc, cents, method, "Receipts folder (demo)"))
    for m in range(12):
        d = -11 * 30 + m * 30
        expense(d, "Elm St Properties", "Rent or lease", "Treatment room rent", 95000, "transfer")
        expense(d + 3, "City Power & Light", "Utilities & phone", "Electricity and internet", 18500 + rnd.randint(-2000, 2500))
        expense(d + 5, "Practice software (demo)", "Software & subscriptions", "Scheduling and email", 4500)
        expense(d + 8, "Acu Supply Co.", "Clinical supplies (needles, linens, moxa)", "Needles, cotton, alcohol swabs", 9000 + rnd.randint(0, 6000))
        if m % 2 == 0:
            expense(d + 12, "Golden Mountain Herbs", "Herbs & products for resale", "Granule restock", 38000 + rnd.randint(0, 15000))
        expense(d + 28, "Card processor", "Bank & card processing fees", "Monthly card fees", 6500 + rnd.randint(0, 3500))
    expense(-300, "Practitioner Insurance Group", "Insurance (malpractice, business)", "Annual malpractice policy", 62000)
    expense(-210, "State acupuncture board", "Licenses, dues & certification", "License renewal", 25000)
    expense(-150, "Pacific College CE (demo)", "Continuing education", "Online CEU course: pediatric acupuncture", 39500)
    expense(-95, "Local print shop", "Advertising & marketing", "Brochures and business cards", 21000)
    expense(-60, "Massage table outlet", "Equipment", "Adjustable treatment table", 74900)
    expense(-20, "Office store", "Office supplies", "Printer paper and toner", 8600)
    # Estimated tax payments (the service worker re-dates the periods)
    for d, amt in ((-243, 75000), (-182, 75000), (-90, 75000)):
        con.execute("INSERT INTO tax_payments(date,tax_year,period,agency,kind,amount_cents,confirmation) VALUES (?,?,?,?,?,?,?)",
                    (day(d), int(day(d)[:4]), "", "IRS", "estimated_income", amt, f"IRS-DEMO-{abs(d)}"))
    con.execute("INSERT INTO tax_payments(date,tax_year,period,agency,kind,amount_cents,confirmation) VALUES (?,?,?,?,?,?,?)",
                (day(-75), int(day(-75)[:4]), "", "State sales tax", "sales", 4200, "ST-DEMO-1"))


def build_schedule(con, base, day, cid, pid):
    """Fictional appointments: the past visits behind the demo invoices (completed, with a few
    no-shows and cancellations), the next four weeks of bookings, meetings, classes and a
    waiting list. The service worker moves them in whole weeks so weekdays stay put."""
    import random
    rnd = random.Random(23)
    for k, v in {"sched_hours": "08:30-18:30", "sched_slot": "30", "sched_days": "1,2,3,4,5,6", "sched_rooms": "Room 1, Room 2"}.items():
        con.execute("INSERT OR REPLACE INTO settings VALUES (?,?)", (k, v))
    case_of = {r[0]: r[1] for r in con.execute("SELECT client_id, id FROM projects WHERE kind='patient_case' AND client_id IS NOT NULL")}
    pref = {}

    def slot(name):
        if name not in pref:
            pref[name] = (rnd.choice([9, 10, 11, 13, 14, 15, 16, 17]), rnd.choice([0, 30]), rnd.choice(["Room 1", "Room 2"]))
        return pref[name]

    def when(off, hh, mm):
        d = base + __import__("datetime").timedelta(days=off)
        if d.weekday() == 6:                              # closed on Sundays
            d -= __import__("datetime").timedelta(days=1)
        return f"{d.isoformat()}T{hh:02d}:{mm:02d}"

    def add(client, start, kind, status, dur, room="", title="", notes=""):
        import datetime as _dt
        s = _dt.datetime.fromisoformat(start)
        con.execute("INSERT INTO appointments(client_id,project_id,title,kind,status,start,\"end\",duration,room,notes) VALUES (?,?,?,?,?,?,?,?,?,?)",
                    (cid.get(client) if client else None, case_of.get(cid.get(client)) if client else None, title, kind, status,
                     start, (s + _dt.timedelta(minutes=dur)).strftime("%Y-%m-%dT%H:%M"), dur, room, notes))

    # past visits: one per patient invoice
    for name, d, first in con.execute(
            "SELECT c.name, i.date, i.date = (SELECT MIN(date) FROM invoices j WHERE j.client_id=i.client_id) FROM invoices i "
            "JOIN clients c ON c.id=i.client_id WHERE c.kind='patient' AND i.items NOT LIKE '%Instalment%' AND i.date <= ?", (day(0),)).fetchall():
        hh, mm, room = slot(name)
        off = (__import__("datetime").date.fromisoformat(d) - base).days
        add(name, when(off, hh, mm), "initial" if first else "follow_up", "completed", 90 if first else 60, room)
    # a few no-shows and late cancellations
    for name, off in (("Ben Okafor", -21), ("Tara Quinn", -16), ("Omar Haddad", -45), ("Maya Thornton", -61)):
        if name in cid:
            hh, mm, room = slot(name); add(name, when(off, hh, mm), "follow_up", "no_show", 60, room)
    for name, off in (("Elena Rossi", -18), ("Nina Alvarez", -33), ("Grace Liu", -26), ("Victor Lam", -9)):
        if name in cid:
            hh, mm, room = slot(name); add(name, when(off, hh, mm), "follow_up", "cancelled", 60, room, notes="Cancelled by patient")
    # the next four weeks
    weekly = ["Maya Thornton", "Ben Okafor", "Elena Rossi", "Aisha Rahman", "Carlos Mendes", "Hannah Kowal", "Jonah Pierce",
              "Lena Fischer", "Nina Alvarez", "Sam Whitfield", "Tara Quinn", "Zoe Marchetti"]
    for name in weekly:
        if name not in cid:
            continue
        hh, mm, room = slot(name)
        first = rnd.randint(1, 6)
        for w in range(4 if name != "Ben Okafor" else 2):
            off = first + 7 * w
            st = "confirmed" if off <= 3 else "scheduled"
            add(name, when(off, hh, mm), "follow_up", st, 60, room, notes="Herbal refill due" if name == "Elena Rossi" and w == 1 else "")
        if name in ("Elena Rossi", "Maya Thornton"):
            add(name, when(first + 2, 12, 0), "herbal", "scheduled", 30, "Room 2")
    # today: a full-looking day with some visits already done
    today_list = [("Maya Thornton", 9, 0, "completed"), ("Carlos Mendes", 10, 0, "completed"), ("Hannah Kowal", 11, 0, "checked_in"),
                  ("Zoe Marchetti", 13, 30, "confirmed"), ("Jonah Pierce", 14, 30, "confirmed"), ("Lena Fischer", 16, 0, "scheduled")]
    if base.weekday() != 6:
        for name, hh, mm, st in today_list:
            if name in cid:
                add(name, f"{base.isoformat()}T{hh:02d}:{mm:02d}", "follow_up", st, 60, "Room 1" if hh % 2 else "Room 2")
    # Walter Kim's first visit is already in the list above (his first invoice); next one with a safety note
    add("Walter Kim", when(7, 17, 0), "follow_up", "scheduled", 60, "Room 1", notes="Warfarin: gentle needling only")
    # meetings, classes, blocked time
    for w in range(-8, 5):
        off = w * 7 - base.weekday()           # Mondays
        add(None, when(off, 8, 30), "meeting", "completed" if off < 0 else "scheduled", 30, title="Team huddle")
    add("Northside Yoga Collective", when(8, 17, 0), "workshop", "scheduled", 90, title="Workshop 2: acupressure for stress", notes="At the studio")
    add("Bright Path Tech", when(9, 9, 0), "workshop", "scheduled", 420, title="Corporate wellness day", notes="On site, 1 Innovation Way")
    add(None, when(11, 12, 0), "blocked", "scheduled", 120, title="CEU webinar")
    # waiting list
    for name, kind, dur, note in (("Grace Liu", "follow_up", 60, "Back from travel; wants evenings"), ("Victor Lam", "follow_up", 60, "Call after the 20th"),
                                  ("Ruth Abernathy", "initial", 90, "Returning patient, new complaint")):
        if name in cid:
            con.execute("INSERT INTO appointments(client_id,project_id,kind,status,duration,notes) VALUES (?,?,?,?,?,?)",
                        (cid[name], case_of.get(cid[name]), kind, "waiting", dur, note))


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
