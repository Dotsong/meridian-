MeridianDesk
Project management, intake forms and a Chinese medicine reference library
that runs entirely on your own Windows computer.

------------------------------------------------------------
FIRST-TIME SETUP (about 3 minutes)
------------------------------------------------------------
1. Install Python 3.10 or newer from https://www.python.org/downloads/windows/
   On the first installer screen, tick "Add python.exe to PATH".
2. Unzip this MeridianDesk folder somewhere permanent, e.g. Documents\MeridianDesk.
3. Double-click "Start MeridianDesk.bat".
   A black window opens and your browser shows the app at http://127.0.0.1:8765
   Keep the black window open while you work; close it to stop the app.

Nothing else to install. No internet needed after Python is installed.

------------------------------------------------------------
WHAT'S INSIDE
------------------------------------------------------------
Dashboard        Animated overview: live Chinese organ clock (current organ highlighted;
                 click through to that channel's points), treatments per week chart,
                 project status bars, task-completion ring, plus new intakes, tasks
                 due this week, open projects and recent treatments.
Intake inbox     Forms submitted by patients, clients and staff. One click turns an
                 intake into a project (and a patient/client record) with starter tasks.
Projects         Three kinds in one board: Patient cases (treatment plans),
                 Client projects (workshops, consulting, collaborations) and
                 Practice projects (marketing, operations, research...).
                 Drag cards between Planned / Active / On hold / Done.
                 Each project has Overview, Tasks, a Treatment / Log timeline, and Intake.
Treatments       Record tongue, pulse, diagnosis, points, herbs, techniques, response.
                 "Insert suggestions from a pattern" pre-fills points and formula.
                 A live Safety check lists cautions for the points and herbs you enter
                 and puts intake flags (pregnancy, blood thinners...) at the top.
Diagnosis        Diagnosis assistant (sidebar, or the button on a patient's Treatments
assistant        tab): pick common complaints, click areas on the body map, choose
                 symptoms, tongue and pulse signs. Likely patterns are ranked live,
                 with suggested points, formulas and herbs. "To narrow it down" offers
                 the findings that best separate the leading patterns. Pregnancy and
                 blood-thinner toggles strike out contraindicated items (set
                 automatically from the patient's intake). Click points to build a
                 plan, choose a formula, then "Use in a treatment" to pre-fill the
                 treatment record. Decision support only - confirm clinically.
Library          All 361 channel points plus 28 extra points, 263 herbs,
                 134 classical formulas and 72 patterns, all cross-linked (pattern -> points/formulas,
                 formula -> herbs, herb -> formulas it appears in). Add your own
                 entries or edit any entry; add personal notes to anything.
Animations       Buttons, pages, pop-ups and charts animate. They switch off
                 automatically if Windows "Animation effects" is turned off.
Fonts            Fraunces (headings) and Manrope (text), bundled in static/fonts so
                 they work offline. Both are free under the SIL Open Font License.
Theme            Auto / Light / Dark switch at the bottom of the sidebar. Auto follows
                 your Windows light/dark setting; your choice is remembered.
Images           Herb pages show a photo of the plant/mineral/animal source from
                 Wikimedia Commons (free licences, photographer credited). Each photo
                 is downloaded once and stored in data\images, so it then works
                 offline. Settings > "Download all herb photos" fetches them all.
                 Upload your own photo for any herb, point or formula.
                 Every herb, formula and point has a calligraphy panel of its Chinese
                 characters (click to copy), points have a locator diagram with the
                 channel traced, and patterns show their points on a body map.
Search           The box at the top searches everything. Press "/" to jump to it.

------------------------------------------------------------
MAKING AN .EXE (optional)
------------------------------------------------------------
Double-click "Build MeridianDesk exe.bat" (needs Python and an internet
connection the first time). After 1-3 minutes MeridianDesk.exe appears in
this folder with the app icon. Double-click MeridianDesk.exe to start - it
uses the same data folder, so nothing is lost. "MeridianDesk (network
intake).bat" starts the .exe with tablet intake enabled.
You can copy the .exe plus the data folder to another Windows PC; that PC
does not need Python. Windows SmartScreen may warn the first time because the
.exe is not code-signed: choose "More info" > "Run anyway".
Keep MeridianDesk.exe in this folder (or move it together with "data").

------------------------------------------------------------
INTAKE FORMS
------------------------------------------------------------
Click "Open intake forms" to fill in a form on this computer.
To let patients fill in the form on a tablet or phone in your office:
  - Double-click "Start MeridianDesk (network intake).bat"
  - The black window shows an address like http://192.168.1.20:8765/intake
  - Open it on the tablet (same Wi-Fi). Those devices can ONLY see the
    intake form; everything else stays private to this computer.
  - If Windows asks about the firewall, allow Python on PRIVATE networks only.

Importing from an email or message:
  - Intake inbox -> "Import email, text or PDF". Paste an email, text
    message, voicemail transcript, web-form notification or referral
    letter, or drop in a file: .txt, .eml (saved from Outlook or Gmail),
    a PDF, or a photo of a paper form (JPG/PNG).
  - Scanned PDFs and photos are read with built-in text recognition (OCR),
    on this computer, offline. It takes a few seconds per page. Typed
    PDFs are read instantly. Check the text it read for misread words
    before clicking "Read message". Clear, straight scans work best;
    handwriting is usually not readable.
  - Paper forms: ticked boxes are kept, unticked ones ignored, and a
    "No" answer to a Yes/No question is not treated as a safety flag.
    If the form has a signature line, the intake is marked "Consent
    signed on paper" - check the signature on the paper form yourself.
  - MeridianDesk fills in the intake form from it (name, contact details,
    complaint, medications, allergies, safety flags such as pregnancy or
    blood thinners, and the ten questions). Filled fields are highlighted.
    Check and correct everything, then click "Create intake".
  - The original message is saved with the intake. Imported intakes are
    marked "Consent not yet signed" until the patient signs the form.
  - Parsing happens entirely on this computer; nothing is sent anywhere.
  - Six made-up samples are in the  samples  folder (five messages and a
    scanned 2-page paper form as a PDF) and on the import screen ("Add all 5 samples to inbox" to try it out). Delete the
    sample intakes when you're done; they are tagged "Sample".

------------------------------------------------------------
TREATMENT NOTES AND PROGRESS
------------------------------------------------------------
Patient case -> Treatments -> "+ Treatment". The form is laid out as
S / O / A / P (subjective, objective, assessment, plan).
  - "Start from a template" fills empty fields for common visit types
    (follow-up, initial, pain, sleep/anxiety, fertility, digestion,
    herbal consult) and adds the matching measures.
  - "Copy from last visit" copies diagnosis, points, herbs and techniques
    into empty fields.
  - Tongue and pulse: tap the quick-pick words instead of typing.
  - Points: "Pick on body map" opens front and back body maps. Tap points,
    filter by channel, or search by code, pinyin or English name. Tap the
    side label on a chosen point to switch both sides / left / right.
  - Measures: pain (0-10) is always there; add your own (sleep quality,
    headaches per week, hot flushes per day...). Leave blank to skip.
  - The case Overview and the patient's record chart each measure visit
    by visit ("Treatment progress"), with a "Show as table" option.

------------------------------------------------------------
SUPERBILLS
------------------------------------------------------------
For patients who claim reimbursement from their insurer themselves.
  - Billing settings -> provider name, credentials, NPI, license number,
    tax ID (or the EIN from Practice taxes) and place of service (11 =
    office). Add a CPT code as a 4th column in the price list, e.g.
    "Follow-up acupuncture | 85 | n | 97810".
  - Patient case -> Overview -> Diagnosis codes: add ICD-10 codes (search
    the starter list or type any code). New invoices for the case pick
    them up; you can change them per invoice ("Edit codes").
  - Invoice lines have a CPT column (97810 / 97811 / 97813 / 97814 and
    other common codes are suggested).
  - "Superbill" on an invoice gives one visit; "Superbill" on a billing
    account gives every visit in a date range. Print or save as PDF.
    Anything insurers usually need but is missing is listed on screen.
  - The code lists are a starting point, not a coding reference: check
    codes against the patient's insurer.

------------------------------------------------------------
LOGINS, ACTIVITY LOG AND ENCRYPTED BACKUPS
------------------------------------------------------------
Settings -> Logins & security -> "Turn on logins". You become the owner.
  - Add people with a role:
      Owner         everything, incl. people, activity log, backups, taxes
      Practitioner  everything else, incl. treatment notes
      Front desk    schedule, intake, contact details, billing; no
                    treatment notes
  - Each person signs in with a PIN (4-12 digits) or a password. The
    screen locks after a few idle minutes (choose 2-60 minutes) and on
    "Lock" in the side menu; the page is cleared while locked. Five wrong
    PINs lock that name out for a while.
  - PINs are stored only as salted PBKDF2 hashes. A forgotten PIN can be
    reset by an owner; keep at least two owners if you can.
  - Activity log (Settings, owner only): every sign-in, every change,
    and every time a patient record, case, intake, invoice or appointment
    was opened, with who and when. Filter by person, action, patient or
    date; export CSV. On a patient's record: "Who has opened or changed
    this record".
  - Encrypted backup (Settings -> Backups): downloads all data as one file
    locked with a password you choose (AES-256). Keep it on a USB drive
    or in cloud storage. Without the password nobody can open it, and it
    can't be recovered if lost. "Restore from backup" puts it back (the
    current data is saved in the backups folder first).

------------------------------------------------------------
SCHEDULE
------------------------------------------------------------
Work -> Schedule. Four views: Calendar, Timeline, List and Summary.
  - Calendar: Day, Week or Month. Today and the current time are marked.
  - Patients panel (right): find a patient and DRAG them onto a time to
    book them (initial consultation if they've never been booked, a
    follow-up otherwise). Click a patient to see their upcoming visits,
    book with a form, or open their record.
  - Drag any appointment to another time or day to move it, or drag its
    bottom edge to make it longer or shorter. "Undo" appears after every
    change. In Month view, dropping on a day keeps the time (or suggests
    the first free time for a new booking).
  - Waiting list: drag an appointment onto it to unschedule it, drag a
    patient onto it to add them, and drag it back onto the calendar when
    you've found a time. Accepting a patient intake adds an initial
    consultation to the waiting list automatically.
  - On a touch screen, press and hold a patient or appointment for a
    moment, then drag.
  - Click an appointment to confirm, check in, mark completed, no-show
    or cancel it, create an invoice for it, or open the case notes.
    Click an empty slot to book that time.
  - Timeline: each day as a row across the day's hours (1, 2 or 4
    weeks); drag along a row to change the time, or to another row.
  - List: filter by today / this week / next 30 days / past 30 days /
    this month / everything / waiting list, by status or by name; change
    status right in the list; export CSV.
  - Summary: Day (agenda with phone, case, visit number, new patients,
    balances due, and free times you can book), Month (busiest days
    heat map) and 3 months (weekly bars and month-by-month table), each
    with booked time, % of open hours booked, patients, new patients,
    no-show rate, types, busiest days and times. Print from any summary.
  - Schedule settings: opening hours, open days, slot size, rooms (only
    same-room overlaps are flagged) and the usual length of each type.
  - Today's appointments show on the Dashboard; each patient's record
    shows their upcoming visits and a Book button.

------------------------------------------------------------
BILLING
------------------------------------------------------------
Finance -> Billing. Every patient or client gets a billing account.
  - New invoice: pick the patient, add lines (your price list gives
    one-click lines), choose when it's due. Tick "Split into a payment
    plan" for instalments (monthly, every 2 weeks or every 3 months).
    "Invoice" on a patient case pre-fills the latest treatment.
  - Record payment: card, cash, check, HSA/FSA, insurance or transfer.
    Choose an invoice, or leave it on automatic and the money is applied
    to that person's oldest open invoices. A minus amount is a refund.
  - Tabs: Pending payments (due or overdue), Upcoming payments (future
    due dates, e.g. instalments), Open accounts, Closed accounts,
    Payments received and All invoices. The Billing menu item shows how
    many invoices are overdue.
  - Each account has a statement with a running balance (Print statement),
    insurance/HSA notes and payment terms. Close an account once it's
    settled; it moves to Closed accounts and can be reopened.
  - Each invoice prints cleanly (Print / save PDF). Void keeps a record;
    Delete removes it (only possible before payments are applied).
  - Billing settings: practice address/phone/email for invoices, number
    prefix, default terms, sales tax rate (only on lines marked taxable,
    e.g. herbs) and your price list.
  - The patient's record page shows their balance and recent invoices.

------------------------------------------------------------
PRACTICE TAXES
------------------------------------------------------------
Finance -> Practice taxes, one tax year at a time.
  - Gross receipts (payments received, refunds subtracted), deductible
    expenses and net profit, by quarter and by month.
  - Quarterly estimated tax table using the US federal schedule (Apr 15,
    Jun 15, Sep 15, Jan 15) with what you've recorded as paid.
  - Expenses: add rent, supplies, herbs, insurance, CE, fees and so on
    with a category; see totals by category.
  - Tax payments: estimated income tax, sales tax, payroll or other.
  - Set-aside rate: the % of net profit you put aside for taxes (ask
    your accountant); the page shows how much is still to set aside.
  - Tax profile: legal name, entity type, EIN, state IDs, accountant.
  - Export for accountant: summary, income, expenses and tax payments as
    spreadsheet (CSV) files.
  These pages organise your records; they are not tax advice.

------------------------------------------------------------
YOUR DATA AND BACKUPS
------------------------------------------------------------
Everything is in the  data  folder:
  data\meridiandesk.db      the database (one file)
  data\backups\             automatic daily backups (last 30 kept)
Settings & backup page: back up now, or export everything as JSON.
To move to a new computer, copy the whole MeridianDesk folder.

Privacy: patient records are health information. Turn on BitLocker / Device
Encryption, use a Windows password, and keep backup copies encrypted. Check
your local record-keeping rules (HIPAA, PIPEDA, GDPR, state board rules...).

------------------------------------------------------------
ABOUT THE CHINESE MEDICINE LIBRARY
------------------------------------------------------------
The starter library is reference material for trained practitioners, compiled
from standard teaching material. Verify point locations, needling depths,
dosages, contraindications, drug-herb interactions and the legal status of
herbs (e.g. Ma Huang, Fu Zi) in your jurisdiction against authoritative texts
before clinical use. It is not a substitute for clinical training or judgment.

------------------------------------------------------------
ADVANCED
------------------------------------------------------------
Different port:      py server.py --port 9000
Don't open browser:  py server.py --no-browser
Start a fresh empty database: close the app, move the data folder elsewhere,
start again (the starter library is re-created).

Updating: when you copy in a newer version of MeridianDesk, new library entries
are added the next time you start it. Your own entries, notes and edits are never
overwritten, and starter entries you deleted are not brought back.
