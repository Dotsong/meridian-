/* Import an intake from an email, text message, voicemail transcript, referral letter or
   web-form notification. Runs entirely in the browser (no AI service, nothing leaves the
   computer). The parser fills what it can; the practitioner reviews before saving. */

const IMPORT_SAMPLES = [
  { title: "Email with signature", file: "1 - Email - migraines.eml", text:
`From: Rachel Moreno <rachel.moreno@example.com>
To: front.desk@example.com
Subject: New patient - migraines
Date: Mon, 7 Dec 2026 09:14:22 -0500

Hello,

My friend recommended your clinic and I'd like to book a first appointment. I've been getting migraines for about 2 years now, usually 3-4 a week, and they're around 7/10 on a bad day. They seem worse before my period and when I'm stressed at work. Bright light and lack of sleep make them worse; lying down in a dark room helps a little.

I'm 38 (born March 4, 1988). I take sumatriptan when they hit and I'm on the birth control pill. I'm allergic to penicillin. I've never had acupuncture before and I'm a bit nervous about needles, but I'm hoping to cut down how often I get headaches.

Other things that might help: I wake up a lot during the night, my hands and feet are always cold, and I drink 3 coffees a day.

Thanks so much,
Rachel Moreno
(555) 214-8890
22 Alder Lane, Springfield` },
  { title: "Text message", file: "2 - Text message - low back pain.txt", text:
`hi its dan kowalski, got your number from my gym. threw my lower back out moving a couch about 3 wks ago and its still bad, like a 6 out of 10, worse when i sit at my desk. had acupuncture before for my shoulder and it helped. just taking ibuprofen. anything this week? 555.302.7714` },
  { title: "Website contact form", file: "3 - Website form - fertility.txt", text:
`New submission from: Contact form (meridiandesk website)

Name: Priya Natarajan
Email: priya.n@example.com
Phone: +1 555 418 2290
Date of birth: 1991-11-22
Preferred appointment: weekday evenings

Message:
My husband and I have been trying to conceive for 14 months. My cycles are irregular (35-40 days) with painful periods and clots, and I get bad PMS with breast tenderness and irritability. My doctor says my bloodwork is normal. I'm taking a prenatal vitamin and vitamin D. I also get bloating after meals and loose stools when I'm anxious. I would like to support my fertility naturally alongside our doctor's plan. No allergies.` },
  { title: "Referral letter", file: "4 - Referral letter - neuropathy.txt", text:
`Riverside Family Medicine
45 Main Street, Springfield

December 9, 2026

Re: Harold Jensen   DOB: 07/19/1952
Phone: (555) 760-3381

Dear Practitioner,

I am referring Mr. Jensen, a 74-year-old retired teacher, for acupuncture to help with peripheral neuropathy. He reports numbness and burning in both feet for the past 3 years, worse at night, which is affecting his sleep.

Past medical history: type 2 diabetes (well controlled), atrial fibrillation, hypertension. He has a pacemaker (implanted 2021).
Current medications: warfarin 5 mg daily, metformin 1000 mg twice daily, lisinopril 10 mg daily.
Allergies: sulfa drugs.

Please note he is anticoagulated. He would like to be seen as soon as possible. His daughter, Karen Jensen, can be reached at (555) 760-9120 as emergency contact.

Kind regards,
Dr. Amelia Ortiz, MD` },
  { title: "Voicemail transcript", file: "5 - Voicemail - pregnancy nausea.txt", text:
`Voicemail transcript (received 4:42 PM, 1 min 12 sec):

"Hi, this is Sofia Lindqvist, I'm calling because I'm 24 weeks pregnant and I've been dealing with really bad nausea and heartburn, it hasn't let up since the first trimester. I also can't sleep well, I keep waking up early and I'm exhausted all day. My midwife suggested acupuncture. I'm not on anything except prenatal vitamins. I tend to feel hot all the time. Could you call me back as soon as you can? My number is 555-889-0423 and my email is sofia.l@example.com. Thank you!"` },
];

/* ---------- small helpers ---------- */
const IMP = {};
IMP.norm = (t) => (t || "").replace(/\r\n?/g, "\n").replace(/ /g, " ").replace(/[ \t]+/g, " ");
IMP.ABBR = /\b(Mr|Mrs|Ms|Dr|St|Mt|Jr|Sr|vs|approx|e\.g|i\.e|etc|No)\./g;
IMP.sentences = (t) => {
  const prot = t.replace(IMP.ABBR, "$1\u2024");                  // protect "Mr." etc.
  const out = [];
  for (const line of prot.split(/\n+/)) {
    for (let piece of line.split(/(?<=[.!?])["')]?\s+/)) {
      piece = piece.trim().replace(/^["'(]+|["')]+$/g, "");
      if (!piece) continue;
      // casual messages often have no full stops: split very long runs into clauses
      if (piece.length > 170) out.push(...piece.split(/,\s+|;\s+|\s+-\s+/).map((c) => c.trim()).filter((c) => c.length > 3));
      else out.push(piece);
    }
  }
  return out.map((s) => s.replace(/\u2024/g, "."));
};
// remove greetings, self-introductions and transcript headers from the start of a sentence
IMP.strip = (s) => s.replace(/^.*?\btranscript\b[^:]*:\s*/i, "").replace(/^["'\s]+/, "")
  .replace(/^(?:hi|hello|hey|dear)\b[^,.!]*[,.!]\s*/i, "")
  .replace(/^(?:this is|my name is|it'?s|its)\s+[A-Za-z' -]+?[,.]\s*/i, "")
  .replace(/^i'?m (?:calling|writing|reaching out|contacting you|emailing)(?: because| about| to ask about)?\s*/i, "")
  .replace(/^(?:got your (?:number|name|details) from [^,.]+[,.]\s*)/i, "").trim();
IMP.first = (re, t, g = 1) => { const m = t.match(re); return m ? (m[g] || "").trim() : ""; };
IMP.cap1 = (s) => s ? s[0].toUpperCase() + s.slice(1) : s;
IMP.cap = (s) => s.replace(/\b([a-z])([a-z']*)/g, (_, a, b) => a.toUpperCase() + b);
IMP.clean = (s) => (s || "").replace(/^[\s,;:.-]+|[\s,;:-]+$/g, "").replace(/\s+/g, " ");

/* Text from a paper form (scanned/OCR'd PDF or photo, or a typed form): tidy it so the
   label rules below can read it. Splits "Name: ... Sex: ..." rows, joins answers that run
   onto the next lines, keeps only ticked checkboxes and turns Yes/No questions into plain
   statements (a "No" answer is dropped so "blood thinners? No" isn't flagged). */
IMP.LABEL_START = /^[A-Z][A-Za-z'/]*(?:[ -](?:[A-Za-z'/]+|\([^)]{1,14}\))){0,6}\s*:/;
IMP.looksLikeForm = (t) => (t.match(/^\s*[A-Z][A-Za-z' /()-]{1,45}:[ \t]/gm) || []).length >= 5 || /\[\s*[xX]\s*\]|☒|☑/.test(t);
IMP.CHECKED = /(?:\[\s*[xX×%✓✔]\s*[\]|1lI]?|☒|☑|\(\s*[xX]\s*\))/;
IMP.UNCHECKED = /(?:\[\s*(?:\]|[1lI|]\s*\]?)|\[\s{1,3}(?=[A-Za-z])|☐|\(\s{1,2}\))/;
IMP.formify = (text) => {
  const BOX = new RegExp(`(${IMP.CHECKED.source}|${IMP.UNCHECKED.source})`, "g");
  const junkTail = (s) => {                       // OCR specks: " 2", " :", " ) )", " ow 3"
    let t = s.trim().split(/\s+/);
    const REAL = /^(no|ok|mg|ml|mcg|am|pm|in|on|to|up|of|is|it|me|my|we|us|so|or|as|at|by|do|go|he|if|iv|ii|x|st|rd|dr|ln|ct|nd|th|mr|ms|jr|sr|md|dc|pa|np|nw|ne|sw|se)$/i;
    while (t.length) {
      const w = t[t.length - 1], prev = t[t.length - 2] || "";
      if (/^[^\w$%]{1,3}$/.test(w) || /^\d$/.test(w) && prev && !/[\d:]$/.test(prev) && !/^(type|stage|grade|level|vitamin|step|phase|no\.?)$/i.test(prev) || w.length <= 3 && /[.!?]$/.test(prev) && !/^\d/.test(w) ||
          /^[A-Za-z]{1,2}$/.test(w) && !REAL.test(w) && !(/^[A-Z]$/.test(w) && /^(vitamin|type|hepatitis|grade|stage|plan)$/i.test(prev))) t.pop();
      else break;
    }
    return t.join(" ");
  };
  const lines = [], ticked = [];
  let checklistQ = "";
  for (let ln of text.split("\n")) {
    ln = ln.replace(/(?<=\d)[Oo©](?=[\d\/])|(?<=^|[\s:(])[©Oo](?=\d[\d\/-])/g, "0")      // OCR: "©4/18/1983" -> "04/18/1983"
      .replace(/^\|\s/, "I ").replace(/ \| (?=[a-z])/g, " I ")          // OCR reads "I" as "|"
      .replace(/^[^\w\[(☐☒☑]{1,3}\s*(?=[A-Z\[])/, "").replace(/^[a-z]{1,2}\s+(?=[A-Z][a-z])/, "").replace(/\s+/g, " ").trim();   // leading specks: ’ ~ © "
    if (!ln) { lines.push(""); continue; }
    // OCR noise from form rules and specks: "—_—", "anil ah ER Ee", "- - REE Sha"
    const toks = ln.split(" ");
    if (!/[:\d@]/.test(ln) && !/\[|☐|☒|☑/.test(ln) && toks.length <= 5 && toks.every((w) => w.replace(/[^A-Za-z]/g, "").length <= 4) && !/[.!?]$/.test(ln)) { lines.push(""); continue; }
    if (!/[A-Za-z0-9]{2}/.test(ln)) { lines.push(""); continue; }
    if (BOX.test(ln)) {
      BOX.lastIndex = 0;
      const parts = ln.split(BOX).map((x) => x.trim());
      const q = parts[0].replace(/[\s.:-]+$/, "");
      const picks = [];
      for (let i = 1; i < parts.length; i += 2) if (IMP.CHECKED.test(parts[i]) && !IMP.UNCHECKED.test(parts[i])) picks.push(junkTail(parts[i + 1] || "").replace(/[^\w)]+$/, ""));
      const yn = picks.length === 1 && /^(yes|no)$/i.test(picks[0]) && q;
      if (yn) {
        if (/^yes$/i.test(picks[0])) lines.push(/\bpregnan/i.test(q) ? "Currently pregnant (answered yes on the form)." : /acupuncture/i.test(q) ? "I have had acupuncture before." : `${q} Yes.`);
        else if (/acupuncture/i.test(q)) lines.push("I have never had acupuncture.");
        continue;
      }
      if (q && !picks.length) continue;
      ticked.push(...picks.filter(Boolean));
      continue;
    }
    if (/\b(?:mark|check|tick) all that apply\b|\bany of (?:these|the following)\b/i.test(ln)) { checklistQ = ln; continue; }
    if (/^[A-Z][A-Z &.,'/-]{6,}\b.*\bpage\s*\w+\s*(?:of|0f)/i.test(ln)) { lines.push(""); continue; }   // repeated page header
    if (ticked.length) { lines.push(`${/condition|history|illness/i.test(checklistQ) || !checklistQ ? "Conditions" : "Checked"}: ${ticked.join(", ")}`); ticked.length = 0; }
    // split "Phone: x Email: y" into separate lines
    const segs = ln.split(/\s+(?=[A-Z][A-Za-z'/]*(?: [A-Za-z'/]+| \([^)]{1,14}\)){0,4}:\s)/);
    for (const seg of segs) {
      if (!IMP.LABEL_START.test(seg)) { lines.push(junkTail(seg)); continue; }
      lines.push(seg.replace(/^([^:]*):\s*(.*)$/, (_, lab, v) => {
        v = junkTail(v);
        if (/^\S{1,2}$/.test(v) && !/\d|level|energy|scale|rate|age|number|how many|sex|gender|score/i.test(lab)) v = "";   // a lone speck, not an answer
        return lab + ": " + v;
      }));
    }
  }
  if (ticked.length) lines.push(`Conditions: ${ticked.join(", ")}`);
  // "Main concern:" with the answer on the following lines -> one line
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    let l = lines[i];
    if (/:\s*$/.test(l) && IMP.LABEL_START.test(l)) {
      const more = [];
      while (i + 1 < lines.length && lines[i + 1] && !IMP.LABEL_START.test(lines[i + 1]) && !/^[A-Z][A-Z &/-]{3,}$/.test(lines[i + 1]) && more.length < 6) more.push(lines[++i]);
      l = l.replace(/\s*$/, " ") + more.join(" ");
    }
    if (l.trim()) out.push(l.trim());
  }
  return out.join("\n");
};

function decodeEml(raw) {
  // Minimal .eml handling: unfold headers, decode quoted-printable, strip HTML
  let t = raw.replace(/\r\n?/g, "\n");
  const split = t.indexOf("\n\n");
  let head = split > 0 ? t.slice(0, split) : "", body = split > 0 ? t.slice(split + 2) : t;
  // only a real email has headers like From:/Subject: before the first blank line
  if (!/^[A-Za-z-]+:\s/.test(head) || !/^(?:From|To|Subject|Received|Return-Path|MIME-Version|Message-ID|Delivered-To):/im.test(head)) { head = ""; body = t; }
  if (/quoted-printable/i.test(head + body.slice(0, 400))) {
    body = body.replace(/=\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, x) => String.fromCharCode(parseInt(x, 16)));
  }
  if (/<html|<body|<p[ >]|<br/i.test(body)) {
    body = body.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|tr)>/gi, "\n").replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
  }
  head = head.replace(/\n[ \t]+/g, " ");
  return { head, body };
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
function parseDate(s) {
  if (!s) return "";
  let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})/);        // US style M/D/Y
  if (m) { let y = +m[3]; if (y < 100) y += y > 30 ? 1900 : 2000; return `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`; }
  m = s.match(/([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/);
  if (m && MONTHS[m[1].slice(0, 4).toLowerCase()] || m && MONTHS[m[1].slice(0, 3).toLowerCase()]) {
    const mo = MONTHS[m[1].slice(0, 4).toLowerCase()] || MONTHS[m[1].slice(0, 3).toLowerCase()];
    return `${m[3]}-${String(mo).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  }
  m = s.match(/(\d{1,2})\s+([A-Za-z]{3,9})\.?\s+(\d{4})/);
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()]) return `${m[3]}-${String(MONTHS[m[2].slice(0, 3).toLowerCase()]).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return "";
}

const COMMON_MEDS = ["sumatriptan", "rizatriptan", "ibuprofen", "naproxen", "acetaminophen", "paracetamol", "aspirin", "warfarin", "apixaban", "eliquis",
  "rivaroxaban", "xarelto", "clopidogrel", "plavix", "heparin", "metformin", "insulin", "lisinopril", "losartan", "amlodipine", "atorvastatin", "simvastatin",
  "levothyroxine", "synthroid", "sertraline", "fluoxetine", "citalopram", "escitalopram", "bupropion", "venlafaxine", "duloxetine", "gabapentin",
  "pregabalin", "prednisone", "omeprazole", "pantoprazole", "metoprolol", "propranolol", "hydrochlorothiazide", "furosemide", "zolpidem", "melatonin",
  "prenatal vitamin", "prenatal vitamins", "vitamin d", "fish oil", "magnesium", "birth control", "the pill", "letrozole", "clomid", "clomiphene",
  "albuterol", "montelukast", "cetirizine", "loratadine", "tramadol", "oxycodone", "methotrexate", "adalimumab"];

/* ---------- the parser ---------- */
function parseIntakeText(raw, forceKind) {
  let { head, body } = decodeEml(raw || "");
  const isForm = IMP.looksLikeForm(body);
  if (isForm) body = IMP.formify(body);
  const all = IMP.norm(head + "\n" + body);
  const text = IMP.norm(body);
  const low = text.toLowerCase();
  const sents = IMP.sentences(text);
  const a = {}, found = new Set();
  const set = (k, v) => { v = typeof v === "string" ? IMP.clean(v) : v; if (v && !a[k]) { a[k] = v; found.add(k); } };
  const label = (names) => IMP.first(new RegExp(`^\\s*(?:${names})\\s*[:\\-]\\s*(.+)$`, "im"), text);

  // --- kind: patient vs. project request
  const requestWords = /(workshop|speak(ing)? at|corporate wellness|collaborat|consulting|retreat|our team|our company|event on|lecture|class for)/i;
  const kind = forceKind || (requestWords.test(text) && !/(pain|symptom|pregnan|appointment for (me|my)|i've been|i have been)/i.test(text) ? "client_request" : "patient");

  // --- contact details
  const fromHdr = IMP.first(/^From:\s*(.+)$/im, head);
  const fromName = IMP.first(/^"?([^"<@]+?)"?\s*</, fromHdr);
  const email = IMP.first(/([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i, label("e-?mail") || text) || IMP.first(/([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i, fromHdr);
  set("email", email);
  const phoneRe = /(\+?1[\s.-]?)?\(?\b(\d{3})\)?[\s.-]?(\d{3})[\s.-]?(\d{4})\b/;
  const phoneLine = label("phone|tel|telephone|cell|mobile|number");
  // prefer a phone not attached to "emergency contact" / the referrer's office
  const phones = [...text.matchAll(new RegExp(phoneRe.source, "g"))].map((m) => ({ m, ctx: text.slice(Math.max(0, m.index - 90), m.index).toLowerCase() }));
  const pick = phoneLine.match(phoneRe) ? { m: phoneLine.match(phoneRe) } : phones.find((p) => !/emergency|daughter|son|husband|wife|partner|office|fax|clinic/.test(p.ctx)) || phones[0];
  if (pick) set("phone", `(${pick.m[2]}) ${pick.m[3]}-${pick.m[4]}`);

  // name: explicit label > Re: line > "this is / my name is / I'm" > From header > signature
  let name = label("name|full ?name|patient name|patient");
  if (!name) name = IMP.first(/^\s*Re:\s*(?:patient\s*[:\-]?\s*)?(?:mr\.?|mrs\.?|ms\.?|miss|dr\.?)?\s*([A-Z][a-z]+(?:\s+[A-Z][a-z'-]+)+)/m, text);
  const NOT_NAME = /^(calling|writing|reaching|looking|interested|pregnant|having|just|not|so|also|a|an|the|allergic|on|in|from|here|back|sorry|hoping|trying|dealing|getting|still|really|very|due)\b/i;
  if (!name) { const n = IMP.first(/\b(?:[Tt]his is|[Mm]y name is|[Ii]t'?s|[Ii]ts)\s+([A-Za-z][a-z'-]+(?:\s+[A-Za-z][a-z'-]+)?)\b/, text); if (n && !NOT_NAME.test(n)) name = n; }
  if (!name) { const n = IMP.first(/\b(?:I am|I'm|Im)\s+([A-Z][a-z'-]+(?:\s+[A-Z][a-z'-]+)?)\b/, text); if (n && !NOT_NAME.test(n)) name = n; }
  if (!name && fromName) name = fromName;
  if (!name) {
    const sig = text.match(/\n\s*(?:thanks|thank you|many thanks|best|best wishes|regards|kind regards|warm regards|sincerely|cheers)[^\n]*,?\s*\n\s*([A-Z][a-z]+(?:\s+[A-Z][a-z'-]+)+)\s*\n/i);
    if (sig) name = sig[1];
  }
  if (!name) name = IMP.first(/\b(?:thanks|thank you|regards|best|sincerely|cheers)[,!]?\s+([A-Z][a-z]+\s+[A-Z][a-z'-]+)\b/, text);
  if (name) set("name", IMP.cap(name.replace(/\s+(DOB|Date|Phone).*$/i, "")));

  // date of birth
  const dobRaw = label("dob|d\\.o\\.b\\.?|date of birth|birth ?date|born") ||
    IMP.first(/\b(?:born(?: on)?|DOB:?|date of birth:?|birthday is)\s*([A-Za-z0-9 ,./-]{6,20})/i, all);
  set("dob", parseDate(dobRaw));
  const age = IMP.first(/\b(?:i'm|i am|aged?|a)\s*(\d{1,2})[- ](?:years?[- ]old|y\/?o|yo)\b|\bI'm (\d{2})\b(?!\s*(?:weeks|%))/i, text);
  const address = label("address|addr") || IMP.first(/\n(\d{1,5}\s+[A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+)*\s+(?:St|Street|Ave|Avenue|Rd|Road|Lane|Ln|Dr|Drive|Blvd|Way|Ct|Court|Pl|Place)\b[^\n]*)/, "\n" + text);
  // a street address at the very top of a referral letter is the referring clinic's, not the patient's
  const isLetterhead = address && /referr/i.test(text) && text.split("\n").slice(0, 4).join("\n").includes(address);
  if (!isLetterhead) set("address", address);
  const ec = label("emergency contact") || IMP.first(/([A-Z][a-z]+(?: [A-Z][a-z]+)?)[^.\n]{0,40}\b(?:emergency contact)/i, text) ||
    IMP.first(/\b(?:his|her|their|my)\s+(?:daughter|son|husband|wife|partner|mother|father|sister|brother),?\s+([A-Z][a-z]+ [A-Z][a-z]+)/, text);
  if (ec) {
    const ecPhone = phones.find((p) => p.ctx.includes(ec.split(" ")[0].toLowerCase()) || /emergency|daughter|son|husband|wife|partner/.test(p.ctx) && p !== pick);
    set("emergency_contact", ec + (ecPhone && !phoneRe.test(ec) ? `, (${ecPhone.m[2]}) ${ecPhone.m[3]}-${ecPhone.m[4]}` : ""));
  }

  if (kind === "client_request") return parseRequest(text, a, found, sents);

  // --- main concern
  const symptomRe = /(pain|ache|migraine|headache|nausea|insomnia|sleep|anxiety|stress|fertility|conceive|neuropathy|numb|fatigue|tired|digest|bloat|reflux|heartburn|cough|allerg|eczema|rash|period|cycle|menopaus|hot flash|depress|back|neck|shoulder|knee|hip|sciatica|tinnitus|dizz|constipat|diarrh|ibs|asthma|sinus|cramp)/i;
  const concernLabel = label("reason(?: for (?:visit|referral))?|concern|main concern|complaint|chief complaint|presenting complaint|issue|problem");
  let concern = concernLabel;
  if (!concern) {
    const msgStart = text.search(/^\s*(message|comments?)\s*:/im);
    const pool = msgStart >= 0 ? IMP.sentences(text.slice(msgStart).replace(/^\s*(message|comments?)\s*:\s*/i, "")) : sents;
    const hits = pool.map(IMP.strip).filter((s) => symptomRe.test(s) && !/^(re:|dear|thanks|thank you|past medical history|current medications|allergies)\b/i.test(s) && s.length > 15);
    concern = hits.slice(0, 2).join(" ");
  }
  set("chief_complaint", IMP.cap1(concern.replace(/^"|"$/g, "")));
  const durLabel = label("how long[^:\n]{0,40}|duration|since when");
  if (durLabel) set("duration", durLabel);
  const sexL = label("sex|gender").toLowerCase();
  if (/^(m|male|man)\b/.test(sexL)) set("sex", "Male"); else if (/^(f|female|woman)\b/.test(sexL)) set("sex", "Female");
  set("pronouns", label("pronouns"));
  set("better_worse", IMP.cap1(label("what makes it better or worse|better or worse|aggravating[^:\n]*|what helps[^:\n]*")));
  set("goals", IMP.cap1(label("(?:your )?goals?(?: for treatment)?|treatment goals?|what would you like[^:\n]*")));
  const dur = IMP.first(/\b(?:for|over|since|past|last)\s+(?:the\s+)?(?:past\s+|last\s+)?(about\s+|around\s+|nearly\s+|almost\s+)?(\d+|a|an|one|two|three|four|five|six|several|a few|many)\s*(days?|wks?|weeks?|months?|mos?|years?|yrs?)\b/i, text, 0) ||
    IMP.first(/\b(\d+|a|one|two|three)\s*(days?|wks?|weeks?|months?|years?)\s+ago\b/i, text, 0) || IMP.first(/\bsince (?:the )?([a-z ]{3,30}?)(?:[,.]|$)/i, text, 0);
  set("duration", dur.replace(/\bwks?\b/i, "weeks").replace(/\byrs?\b/i, "years"));
  if (/injur|moving|lifting|threw|fell|fall|accident|sprain/i.test(low)) set("onset", "After an injury");
  else if (/sudden|out of nowhere|all of a sudden/i.test(low)) set("onset", "Suddenly");
  else if (/gradual|slowly|over time|creeping/i.test(low)) set("onset", "Gradually");
  const sev = IMP.first(/\b(\d{1,2})\s*(?:\/|out of)\s*10\b/i, label("pain level[^:\n]*|severity[^:\n]*|pain[^:\n]{0,12}") || text) || IMP.first(/^(\d{1,2})\b/, label("pain level[^:\n]*|severity[^:\n]*"));
  if (sev && +sev <= 10) set("severity", String(+sev));
  set("better_worse", sents.map(IMP.strip).filter((s) => /\b(worse|better|relieves?|aggravat\w*|triggers?|eases?|helps a little|helps)\b/i.test(s) && !/\b(referring|to help with|help with)\b/i.test(s)).map((s) => s.length > 160 ? s.slice(0, 160) + "..." : s).slice(0, 2).join(" "));
  const goalSents = sents.map(IMP.strip).filter((s) => /\b(hoping to|hope to|goal is|would love to|i'?d like to|i would like to|want to|aim is)\b/i.test(s) && !/\b(book|schedule|make an appointment|appointment|call me|come in)\b/i.test(s));
  set("goals", goalSents.length ? IMP.cap1(goalSents[0].replace(/^.*?\b(?=(?:hoping|hope|i'?d like|i would like|would love|want|my goal|the goal|our goal)\b)/i, "")) : "");
  const lowNoEc = low.replace(/emergency contact/g, "");
  if (/\b(asap|as soon as (?:possible|you can)|urgent|emergency|right away|this week)\b/i.test(lowNoEc)) set("urgency_level", /\b(urgent|emergency)\b/i.test(lowNoEc) ? "urgent" : "high");

  // --- health history and safety
  const med = label("medications?|current medications?|meds|medicines|current meds|taking");
  const medsFound = COMMON_MEDS.filter((m) => new RegExp(`\\b${m.replace(/ /g, "\\s+")}\\b`, "i").test(text));
  const medSent = sents.map(IMP.strip).filter((s) => s.length < 200 && /\b(taking|take|on the|i'm on|im on|prescribed|medication|supplement|vitamins?)\b/i.test(s) && (medsFound.some((m) => s.toLowerCase().includes(m)) || /medication|vitamin|supplement/i.test(s)));
  set("medications", med || (medSent.length ? medSent.join(" ") : medsFound.join(", ")));
  if (/\bnot (?:on|taking) anything\b|\bno medications?\b/i.test(low) && !a.medications) set("medications", "None reported");
  const allergy = label("allerg(?:y|ies)") || IMP.first(/\ballergic to\s+([^.!?\n]+)/i, text) || (/\bno (?:known )?allergies\b|\bnkda\b/i.test(low) ? "None known" : "");
  set("allergies", allergy);
  const hist = label("past medical history|medical history|pmh|conditions|diagnos(?:is|es)|history") ||
    sents.filter((s) => /\b(diagnosed|history of|surgery|condition|diabetes|hypertension|thyroid|asthma|cancer|fibrillation)\b/i.test(s)).slice(0, 2).join(" ");
  set("medical_history", hist);

  const flags = [];
  const F = (re, label) => { if (re.test(low) && !flags.includes(label)) flags.push(label); };
  F(/\b(\d{1,2}\s*weeks? pregnant|i'?m pregnant|currently pregnant|expecting a baby|first trimester|second trimester|third trimester)\b/, "Pregnant or possibly pregnant");
  F(/\b(trying to conceive|ttc|trying for a baby|fertility treatment|ivf|iui)\b/, "Trying to conceive");
  F(/\b(breastfeeding|nursing my|lactating)\b/, "Breastfeeding");
  F(/\b(pacemaker|defibrillator|icd implant|implanted device|cochlear implant)\b/, "Pacemaker or implanted device");
  F(/\b(warfarin|coumadin|apixaban|eliquis|rivaroxaban|xarelto|heparin|clopidogrel|plavix|blood thinners?|anticoagulat)/, "Blood thinners / anticoagulants");
  F(/\b(hemophilia|haemophilia|bleeding disorder|von willebrand|low platelets)\b/, "Bleeding or clotting disorder");
  F(/\b(diabetes|diabetic|type [12] diabetes|metformin|insulin)\b/, "Diabetes");
  F(/\b(epilep\w*|seizures?)\b/, "Epilepsy / seizures");
  F(/\b(hepatitis|hiv)\b/, "Hepatitis or HIV");
  F(/\b(cancer|chemo|chemotherapy|radiation therapy|oncolog)/, "Cancer (current or past)");
  F(/\b(recent surgery|surgery last|had surgery|post-?op)\b/, "Recent surgery");
  F(/\b(faint|pass(ed)? out)\b.{0,40}\b(needles?|blood)\b/, "Fainting with needles or blood draws");
  if (flags.length) { a.safety_flags = flags.join(", "); found.add("safety_flags"); }
  if (/\b(never had acupuncture|first time (?:trying|having) acupuncture|new to acupuncture|haven'?t had acupuncture)\b/i.test(low)) set("previous_acupuncture", "No");
  else if (/\b(had acupuncture before|tried acupuncture|acupuncture (?:before|in the past)|had acupuncture for)\b/i.test(low)) set("previous_acupuncture", "Yes");
  const needleL = label("(?:how do you feel about |comfort with )?needles?[^:\n]{0,20}").toLowerCase();
  if (needleL) set("needle_comfort", /very|terrif|phobia|scared|afraid/.test(needleL) ? "Very nervous" : /bit|little|slightly|somewhat|nervous|anxious/.test(needleL) ? "A bit nervous" : /fine|ok|comfortable|no problem|not bothered/.test(needleL) ? "Comfortable" : "");
  if (/\b(terrified|very scared|really scared|phobia)\b.{0,30}needles?|needles?.{0,30}\b(terrify|terrified|phobia)/i.test(low)) set("needle_comfort", "Very nervous");
  else if (/\b(nervous|scared|afraid|anxious|worried)\b.{0,30}\bneedles?\b/i.test(low)) set("needle_comfort", "A bit nervous");
  else if (/\b(fine|okay|ok|comfortable) with needles\b/i.test(low)) set("needle_comfort", "Comfortable");

  // --- ten questions (map to the intake form's options)
  if (/\b(always cold|feel cold|cold hands|cold feet|hands and feet are always cold|chilly)\b/i.test(low)) set("temperature", "Cold");
  else if (/\b(feel hot|run hot|hot flash|hot flushes|overheat|tend to feel hot)\b/i.test(low)) set("temperature", "Hot");
  const sweat = []; if (/night sweats?/i.test(low)) sweat.push("Night sweats"); if (/sweat (?:a lot|easily|profusely)/i.test(low)) sweat.push("Easily / spontaneous");
  if (sweat.length) set("sweating", sweat.join(", "));
  const sleep = [];
  if (/\b(trouble|hard|difficult|can'?t)\s+(?:time\s+)?(?:falling|getting to) sleep\b/i.test(low)) sleep.push("Hard to fall asleep");
  if (/\b(wake up a lot|waking (?:up )?(?:during|in) the night|wake (?:up )?(?:several|many) times|wake often|keep waking up)\b/i.test(low)) sleep.push("Wake often");
  if (/\b(wak(?:e|ing) (?:up )?early)\b/i.test(low)) sleep.push("Wake early");
  if (/\b(vivid dreams|nightmares|dream a lot)\b/i.test(low)) sleep.push("Vivid dreams");
  if (/\b(exhausted|unrefreshed|never feel rested|wake up tired|tired all day)\b/i.test(low)) sleep.push("Unrefreshed");
  if (!sleep.length && /\b(can'?t sleep|insomnia|poor sleep|sleep(?:ing)? badly|affecting (?:his|her|my) sleep)\b/i.test(low)) sleep.push("Wake often");
  if (sleep.length) set("sleep", [...new Set(sleep)].join(", "));
  const app = [];
  if (/\bbloat/i.test(low)) app.push("Bloating"); if (/\b(heartburn|reflux|acid)\b/i.test(low)) app.push("Reflux / heartburn");
  if (/\bnausea|nauseous|morning sickness/i.test(low)) app.push("Nausea"); if (/\bpoor appetite|no appetite|not hungry\b/i.test(low)) app.push("Poor appetite");
  if (/\bcravings?\b/i.test(low)) app.push("Food cravings");
  if (app.length) set("appetite", app.join(", "));
  const bowel = []; if (/constipat/i.test(low)) bowel.push("Constipated"); if (/\b(loose stools?|diarrh)/i.test(low)) bowel.push("Loose"); if (/\burgen(?:t|cy) (?:bowel|stool)/i.test(low)) bowel.push("Urgent");
  if (bowel.length) set("bowels", bowel.join(", "));
  const emo = [];
  if (/\bstress/i.test(low)) emo.push("Stressed"); if (/\birritab|short[- ]tempered|angry\b/i.test(low)) emo.push("Irritable");
  if (/\banxi(?:ous|ety)\b/i.test(low)) emo.push("Anxious"); if (/\b(depress|low mood|feeling down)\b/i.test(low)) emo.push("Low mood");
  if (/\b(grief|grieving|bereave)/i.test(low)) emo.push("Grief"); if (/\b(worry|worrying|overthink)/i.test(low)) emo.push("Worry / overthinking");
  if (emo.length) set("emotions", emo.join(", "));
  const energyL = IMP.first(/^(\d{1,2})\b/, label("energy[^:\n]{0,20}"));
  const energy = energyL && +energyL <= 10 ? String(+energyL) : /\b(exhausted|no energy|tired all day|fatigue|wiped out)\b/i.test(low) ? "3" : "";
  if (energy) set("energy", energy);
  set("menstrual", sents.filter((s) => /\b(period|cycle|menstru|menopaus|pms|clots?|perimenopaus)\b/i.test(s)).join(" "));
  set("lifestyle", ["exercise", "diet", "alcohol", "caffeine|coffee", "smok\\w*", "occupation|work"].map((k) => { const v = label(k); return v ? `${IMP.cap1(k.split("|")[0].replace(/\\w\*$/, "ing"))}: ${v}` : ""; }).filter(Boolean).join(". "));
  set("lifestyle", sents.map(IMP.strip).filter((s) => /\b(coffees?|caffeine|alcohol|wine|beer|drinks?|smoke|smoking|vape|exercise|workouts?|diet)\b/i.test(s) && !/got your number|from my gym/i.test(s)).map((s) => s.replace(/^.*?(?=\b(?:i drink|i smoke|i exercise|i work out|i don'?t drink))/i, "")).join(" "));
  const inCC = (s) => a.chief_complaint && a.chief_complaint.toLowerCase().includes(s.replace(/^[^:\n]{1,40}:\s*/, "").toLowerCase().slice(0, 40));
  set("head_body", sents.filter((s) => /\b(numb|tingl|burning|dizz|pain in|pain at|shooting)\b/i.test(s) && s !== a.chief_complaint && !inCC(s)).slice(0, 2).join(" "));
  // a signed paper form: note it (the practitioner still checks the actual signature)
  if (isForm && /\bconsent\b/i.test(low)) {
    const sd = IMP.first(/^\s*(?:signature[^\n]*?)?date(?: signed)?\s*:\s*([0-9\/.-]{6,10}|[A-Za-z]+\.? \d{1,2},? \d{4})/im, text);
    if (/^\s*signature\s*:/im.test(text)) a.paper_consent = "Consent signed on paper" + (sd ? ` (dated ${sd})` : "");
  }
  if (age && !a.dob) a._age = age;
  return { kind, answers: a, found };
}

function parseRequest(text, a, found, sents) {
  const set = (k, v) => { v = IMP.clean(v || ""); if (v && !a[k]) { a[k] = v; found.add(k); } };
  set("organization", IMP.first(/^\s*(?:organi[sz]ation|company)\s*[:\-]\s*(.+)$/im, text) || IMP.first(/\b(?:at|from|with)\s+([A-Z][A-Za-z&]+(?:\s+[A-Z][A-Za-z&]+){0,3})\b/, text));
  set("request_summary", sents.slice(0, 3).join(" "));
  const t = text.toLowerCase();
  set("request_type", /workshop|class/.test(t) ? "Workshop / class" : /speak|lecture|talk/.test(t) ? "Speaking" : /corporate|employee|staff wellness/.test(t) ? "Corporate wellness" :
    /research|study/.test(t) ? "Research collaboration" : /retreat|event/.test(t) ? "Retreat / event" : /consult/.test(t) ? "Consulting" : "");
  set("budget", IMP.first(/(\$\s?\d[\d,]*(?:\s?-\s?\$?\d[\d,]*)?)/, text));
  set("deadline", parseDate(IMP.first(/\b(?:by|on|before|date)\s+([A-Za-z]+\.? \d{1,2},? \d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})/i, text)));
  set("audience", IMP.first(/\b(\d+\s+(?:people|staff|employees|attendees|participants|students))\b/i, text));
  return { kind: "client_request", answers: a, found };
}

/* ---------- PDFs, scans and photos -> text (all on this computer) ----------
   Text-based PDFs are read directly with pdf.js. Scanned PDFs and photos of forms are
   read with Tesseract OCR (WebAssembly). Both libraries and the English language model
   are bundled in static/vendor, so nothing is downloaded or sent anywhere. */
const DOC_READER = {};
DOC_READER.script = (src) => new Promise((res, rej) => {
  if (document.querySelector(`script[src="${src}"]`)) return res();
  const el = document.createElement("script"); el.src = src; el.onload = res; el.onerror = () => rej(new Error("Could not load " + src));
  document.head.appendChild(el);
});
DOC_READER.pdfjs = async () => {
  if (!DOC_READER._pdf) {
    DOC_READER._pdf = await import("/vendor/pdfjs/pdf.min.mjs");
    DOC_READER._pdf.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.mjs";
  }
  return DOC_READER._pdf;
};
DOC_READER.ocr = async (progress) => {
  await DOC_READER.script("/vendor/tesseract/tesseract.min.js");
  const base = new URL("/vendor/tesseract/", location.href).href;
  return Tesseract.createWorker("eng", 1, {
    workerPath: base + "worker.min.js", corePath: base + "core", langPath: base + "lang",
    gzip: false, cacheMethod: "none", workerBlobURL: false,
    logger: (m) => m.status === "recognizing text" && progress && progress(m.progress),
  });
};
/* Returns { text, pages, ocrPages, kind: "pdf" | "image" } */
async function readDocument(file, onStatus = () => {}) {
  const isPdf = /pdf$/i.test(file.type) || /\.pdf$/i.test(file.name);
  if (!isPdf) {
    onStatus("Reading the image (text recognition)...", 0);
    const w = await DOC_READER.ocr((p) => onStatus("Reading the image (text recognition)...", p));
    try { const r = await w.recognize(file); return { text: r.data.text, pages: 1, ocrPages: 1, kind: "image" }; }
    finally { await w.terminate(); }
  }
  onStatus("Opening the PDF...", 0);
  const pdfjs = await DOC_READER.pdfjs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  const n = Math.min(doc.numPages, 20);
  const out = []; let worker = null, ocrPages = 0;
  try {
    for (let i = 1; i <= n; i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      const typed = tc.items.map((it) => it.str + (it.hasEOL ? "\n" : " ")).join("").replace(/[ \t]+\n/g, "\n");
      if (typed.replace(/\s/g, "").length > 40) { out.push(typed); continue; }        // has a real text layer
      // scanned page: render at ~300 dpi and run OCR
      ocrPages++;
      const vp0 = page.getViewport({ scale: 1 });
      const scale = Math.min(300 / 72, 3400 / Math.max(vp0.width, vp0.height));
      const vp = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height);
      const ctx = canvas.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const label = `Reading page ${i} of ${n} (text recognition)...`;
      onStatus(label, 0);
      if (!worker) worker = await DOC_READER.ocr((p) => onStatus(label, p));
      out.push((await worker.recognize(canvas)).data.text);
      canvas.width = canvas.height = 0;
    }
  } finally { if (worker) await worker.terminate(); doc.destroy(); }
  return { text: out.join("\n\n"), pages: doc.numPages, ocrPages, kind: "pdf" };
}

/* ---------- import dialog ---------- */
function openIntakeImport() {
  const bg = document.createElement("div");
  bg.className = "modal-bg";
  bg.innerHTML = `<div class="modal imp" style="width:min(1100px,100%)"><header><h2>Import intake from an email, text, PDF or scan</h2><button class="btn ghost" data-x>✕</button></header>
    <div class="body" id="imp-body"></div><footer id="imp-foot"></footer></div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  bg.addEventListener("mousedown", (e) => { if (e.target === bg) close(); });
  $("[data-x]", bg).onclick = close;
  let source = "";
  const step1 = (prefill = "") => {
    $("#imp-body", bg).innerHTML = `
      <p class="small muted" style="margin-top:0">Paste an email, text message, voicemail transcript, referral letter or web-form notification, or drop in a file: <b>.txt</b>, <b>.eml</b>, a <b>PDF</b> (typed or scanned) or a <b>photo</b> of a paper form. MeridianDesk reads it on this computer (nothing is sent anywhere) and fills in an intake form for you to check.</p>
      <div class="imp-drop" id="imp-drop"><textarea id="imp-text" rows="14" placeholder="Paste the message here...">${h(prefill)}</textarea>
        <div class="imp-drop-hint">Drop a .txt, .eml, PDF or photo here</div>
        <div class="imp-busy" id="imp-busy" hidden><b id="imp-busy-t">Reading...</b><div class="bar"><i id="imp-busy-bar"></i></div><span class="small muted">Scanned pages take a few seconds each.</span></div></div>
      <div class="small muted" id="imp-docinfo" ${source ? "" : "hidden"}>${h(source || "")}</div>
      <div class="row" style="margin-top:10px"><label class="btn sm">Choose a file<input type="file" id="imp-file" accept=".txt,.eml,.pdf,text/plain,message/rfc822,application/pdf,image/png,image/jpeg,image/webp,image/bmp,image/tiff" hidden></label>
        <span class="muted small">Try a sample:</span>${IMPORT_SAMPLES.map((s, i) => `<button class="btn sm ghost" data-sample="${i}">${i + 1}. ${h(s.title)}</button>`).join("")}<button class="btn sm ghost" data-pdfsample>${IMPORT_SAMPLES.length + 1}. Scanned paper form (PDF)</button></div>`;
    $("#imp-foot", bg).innerHTML = `<button class="btn ghost" data-demo title="Adds the five sample messages to your inbox as marked demo intakes">Add all 5 samples to inbox</button><span class="grow"></span><button class="btn ghost" data-x2>Cancel</button><button class="btn primary" id="imp-go">Read message →</button>`;
    $("[data-x2]", bg).onclick = close;
    const ta = $("#imp-text", bg);
    $$("[data-sample]", bg).forEach((b) => b.onclick = () => { ta.value = IMPORT_SAMPLES[+b.dataset.sample].text; ta.focus(); });
    $$("[data-sample]", bg).forEach((b) => b.addEventListener("click", () => { source = ""; $("#imp-docinfo", bg).hidden = true; }));
    const readFile = async (file) => {
      if (!file) return;
      const info = $("#imp-docinfo", bg);
      if (/\.(txt|eml|text)$/i.test(file.name) || /^text\/|rfc822/.test(file.type)) {
        const r = new FileReader(); r.onload = () => { ta.value = r.result; source = ""; info.hidden = true; }; r.readAsText(file); return;
      }
      if (!/pdf$|^image\//i.test(file.type) && !/\.(pdf|png|jpe?g|webp|bmp|tiff?)$/i.test(file.name)) return toast("Please choose a text, email, PDF or image file");
      if (file.size > 40e6) return toast("That file is too large (40 MB maximum)");
      const busy = $("#imp-busy", bg), go = $("#imp-go", bg);
      busy.hidden = false; go.disabled = true;
      try {
        const r = await readDocument(file, (t, p) => { $("#imp-busy-t", bg).textContent = t; $("#imp-busy-bar", bg).style.width = Math.round((p || 0) * 100) + "%"; });
        if (!r.text.trim()) { toast("No text could be read from that file"); return; }
        ta.value = r.text.trim();
        source = r.kind === "image" ? `Photo / scan: ${file.name}` : r.ocrPages ? `Scanned PDF: ${file.name}` : `PDF: ${file.name}`;
        info.innerHTML = `${h(file.name)}: ${r.kind === "image" ? "image read with text recognition" : `${r.pages} page${r.pages === 1 ? "" : "s"}${r.ocrPages ? `, ${r.ocrPages === r.pages ? "all" : r.ocrPages} scanned (read with text recognition)` : ", typed text"}`}${r.pages > 20 ? " · only the first 20 pages were read" : ""}. Check the text below for misread words, then click <b>Read message</b>.`;
        info.hidden = false;
      } catch (e) { console.error(e); toast("Could not read that file: " + e.message); }
      finally { busy.hidden = true; go.disabled = false; }
    };
    $("#imp-file", bg).onchange = (e) => readFile(e.target.files[0]);
    $("[data-pdfsample]", bg).onclick = async () => {
      const blob = await fetch("/samples/scanned-intake-form.pdf").then((r) => r.ok ? r.blob() : null).catch(() => null);
      if (!blob) return toast("Sample PDF not found");
      readFile(new File([blob], "6 - Scanned paper form - shoulder pain.pdf", { type: "application/pdf" }));
    };
    const drop = $("#imp-drop", bg);
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("over"); };
    drop.ondragleave = () => drop.classList.remove("over");
    drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove("over"); readFile(e.dataTransfer.files[0]); };
    $("#imp-go", bg).onclick = () => { if (!ta.value.trim()) return toast("Paste a message first"); step2(ta.value); };
    $("[data-demo]", bg).onclick = async (e) => {
      e.target.disabled = true;
      for (const s of IMPORT_SAMPLES) {
        const r = parseIntakeText(s.text);
        await fetch("/api/public/intake", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind: r.kind, answers: { ...r.answers, import_source: `Sample: ${s.title}`, sample: "yes", original_text: s.text } }) });
      }
      close(); toast("5 sample intakes added"); IS.status = "new"; route();
    };
    setTimeout(() => ta.focus(), 30);
  };
  const step2 = (raw, forceKind) => {
    const r = parseIntakeText(raw, forceKind);
    const def = INTAKE_FORMS[r.kind];
    $("#imp-body", bg).innerHTML = `
      <div class="imp-grid">
        <div><div class="row" style="margin-bottom:8px"><b>Found ${r.found.size} detail${r.found.size === 1 ? "" : "s"}</b>
          <span class="muted small">Highlighted fields were filled from the message. Check everything before saving.</span><span class="grow"></span>
          <label class="small">Form <select id="imp-kind">${[["patient", "New patient"], ["client_request", "Project request"]].map(([v, t]) => `<option value="${v}" ${v === r.kind ? "selected" : ""}>${t}</option>`).join("")}</select></label></div>
          ${r.answers._age ? `<div class="small muted" style="margin-bottom:6px">Age mentioned: ${h(r.answers._age)} (no birth date found)</div>` : ""}
          ${r.answers.safety_flags ? `<div class="caution"><b>Safety flags detected:</b> ${h(r.answers.safety_flags)}</div>` : ""}
          <form id="imp-form">${def.sections.filter((s) => s.title !== "Consent").map((s) => `<fieldset><legend>${h(s.title)}</legend><div class="form">${s.fields.map(renderIntakeField).join("")}</div></fieldset>`).join("")}</form></div>
        <aside class="imp-src"><div class="small muted" style="margin-bottom:6px">Original message (saved with the intake)</div><pre>${highlightSource(raw, r.answers)}</pre></aside>
      </div>`;
    const form = $("#imp-form", bg);
    fillIntakeForm(form, def, r.answers, r.found);
    $("#imp-kind", bg).onchange = (e) => step2(raw, e.target.value);
    $("#imp-foot", bg).innerHTML = `<button class="btn ghost" id="imp-back">← Edit message</button><span class="grow"></span><button class="btn ghost" data-x2>Cancel</button><button class="btn primary" id="imp-save">Create intake</button>`;
    $("[data-x2]", bg).onclick = close;
    $("#imp-back", bg).onclick = () => step1(raw);
    $("#imp-save", bg).onclick = async () => {
      const kind = $("#imp-kind", bg).value;
      const answers = collectIntake(form, { sections: INTAKE_FORMS[kind].sections.filter((s) => s.title !== "Consent") });
      if (!answers.name) return toast("Please enter the person's name");
      answers.import_source = source ? `Imported from ${source.replace(/^(\w)/, (c) => c.toLowerCase())}` : "Imported from email/text";
      answers.consent = "";
      if (r.answers.paper_consent) answers.paper_consent = r.answers.paper_consent;
      answers.original_text = raw.slice(0, 20000);
      const res = await fetch("/api/public/intake", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, answers }) });
      const out = await res.json();
      if (!res.ok) return toast(out.error || "Could not save");
      close(); toast("Intake created"); location.hash = `#/intakes/${out.id}`;
    };
  };
  step1();
}

function fillIntakeForm(form, def, ans, found) {
  for (const s of def.sections) for (const f of s.fields) {
    const v = ans[f.k]; if (!v) continue;
    const mark = (el) => el && (el.closest("label") || el).classList.add("auto");
    if (f.type === "checks") {
      splitList(v).forEach((x) => { const box = form.querySelector(`input[name="${f.k}"][value="${CSS.escape(x)}"]`); if (box) { box.checked = true; mark(box.closest(".opts")); } });
    } else if (f.type === "radio" || f.type === "scale") {
      const r = form.querySelector(`input[name="${f.k}"][value="${CSS.escape(String(v))}"]`); if (r) { r.checked = true; mark(r.closest(".opts, .scale")); }
    } else if (form.elements[f.k]) {
      const el = form.elements[f.k];
      if (el.tagName === "SELECT" && ![...el.options].some((o) => o.value === v)) continue;
      el.value = v; mark(el);
    }
  }
}

function highlightSource(raw, ans) {
  let out = h(raw);
  const vals = Object.entries(ans).filter(([k, v]) => typeof v === "string" && !k.startsWith("_") && v.length >= 4 && v.length < 140 && !/^(Yes|No|Cold|Hot)$/.test(v))
    .map(([, v]) => v).sort((x, y) => y.length - x.length);
  for (const v of vals) {
    const esc = h(v).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(esc, "i"), (m) => `<mark>${m}</mark>`);
  }
  return out;
}
