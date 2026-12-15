# MeridianDesk

Local-first project management, intake forms and a Chinese medicine reference
for acupuncturists and herbalists. Runs entirely on your own Windows computer -
no cloud, no accounts.

**Features**

- **Intake inbox** - patient, client-request and practice-idea forms (also on a
  tablet over your local network); one click turns an intake into a project.
- **Projects** - patient cases, client projects and practice projects on a
  kanban board, with tasks and a treatment / log timeline.
- **Treatment records** - tongue, pulse, diagnosis, points, herbs and techniques,
  with a live safety check against intake flags (pregnancy, blood thinners).
- **Chinese medicine library** - all 361 channel points plus 28 extra points,
  263 herbs, 134 classical formulas and 72 patterns, cross-linked and editable.
- **Diagnosis assistant** - body map, symptoms, tongue and pulse -> ranked
  patterns with suggested points, formulas and herbs.
- **Dashboard** - animated organ clock, weekly treatments chart, project status.
- Light / dark theme, animations (respecting reduced-motion), daily backups.

## Clinical notes, superbills and security

- **Treatment notes** in SOAP layout with templates, "copy from last visit", tongue/pulse
  quick-picks and a body-map point picker (front/back, by channel, sides).
- **Progress tracking**: pain and custom measures per visit, charted on the case and patient record.
- **Superbills**: CPT codes per invoice line, ICD-10 codes per case/invoice, provider NPI/license/tax ID;
  printable per visit or for a date range.
- **Logins** (optional): owner / practitioner / front-desk roles enforced by the server, PINs stored
  as PBKDF2 hashes, auto-lock, an **activity log** of sign-ins, changes and record views, and
  **encrypted backups** (AES-256-GCM in the browser via Web Crypto) with restore.

## Schedule

Calendar (day / week / month), timeline and list views. Drag patients from the side panel onto
a time to book them, drag appointments between times and days (or resize them), and drag them on
and off a waiting list; touch screens use press-and-hold. Day, month and 3-month summaries show
the agenda, free times, utilisation, new patients, no-shows and busiest days and hours.

## Billing and practice taxes

- **Billing**: a billing account per patient/client, invoices with a price list, sales tax on
  taxable lines, payment plans, payments (applied to a chosen invoice or the oldest open ones),
  pending/upcoming payments, open/closed accounts, printable invoices and statements.
- **Practice taxes**: receipts, deductible expenses by category, net profit by quarter and month,
  US federal estimated-tax schedule with recorded payments, tax profile and CSV exports for
  your accountant. Record-keeping only, not tax advice.

## Intake import

Intake inbox → *Import email, text or PDF* turns an email, text message, letter,
typed or **scanned PDF**, or photo of a paper form into a pre-filled intake form.
Scans are read with [Tesseract.js](https://github.com/naptha/tesseract.js) OCR and PDFs
with [pdf.js](https://github.com/mozilla/pdf.js) (both Apache-2.0), bundled in
`static/vendor`, so it works offline and nothing leaves the computer. Test files are in
`samples/` (`tools/make_scan_sample.py` regenerates the scanned PDF).

## Run

Requires Python 3.10+ (standard library only).

```
python server.py          # opens http://127.0.0.1:8765
python server.py --lan    # also serve the intake form to devices on your network
```

On Windows, double-click `Start MeridianDesk.bat`.
To build a standalone `MeridianDesk.exe`, double-click `Build MeridianDesk exe.bat`.

Data is stored in `data/meridiandesk.db` (git-ignored). See `README.txt` for the
full user guide.

## Online demo (Vercel)

`web/` is a static showcase of the app that any static host can serve. A service
worker (`web_src/sw.js`) answers the app's `/api/` requests inside the visitor's
browser using SQLite compiled to WebAssembly ([sql.js](https://github.com/sql-js/sql.js),
MIT licence), starting from a database of fictional sample data
(`web_src/demo_data.py`). Each visitor's changes stay in their own browser and
can be cleared with **Reset demo**. Herb photos are fetched by the visitor's
browser from Wikipedia/Wikimedia Commons.

Deploy: import this repository in Vercel and keep the defaults. `vercel.json`
serves the `web/` folder with no build step, and `.vercelignore` uploads only that folder.

Rebuild after changing the app: `python build_web.py` (needs Node.js), then commit `web/`.

The demo is a showcase only. Don't use a hosted copy for real patient records.

## Disclaimer

The Chinese medicine library is reference material for trained practitioners.
Verify point locations, dosages, contraindications, drug-herb interactions and
the legal status of herbs against authoritative sources before clinical use.
The diagnosis assistant is decision support only.

Fonts: Fraunces and Manrope, SIL Open Font License (see `static/fonts`).
