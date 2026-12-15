/* MeridianDesk - clinical tools: diagnosis/procedure code lists, the body-map point picker,
   SOAP-style treatment notes with tongue/pulse quick-picks and templates, and progress
   tracking (pain and other measures charted visit by visit). */

/* ---------------- codes ----------------
   Common codes for acupuncture practices. They're a starting list, not a coding reference:
   any code can be typed in, and the payer's rules decide what is billable. */
const CPT_CODES = [
  ["97810", "Acupuncture, 1+ needles, without electrical stimulation; initial 15 min of personal one-on-one contact"],
  ["97811", "Acupuncture without electrical stimulation; each additional 15 min, with re-insertion of needles"],
  ["97813", "Acupuncture, 1+ needles, with electrical stimulation; initial 15 min of personal one-on-one contact"],
  ["97814", "Acupuncture with electrical stimulation; each additional 15 min, with re-insertion of needles"],
  ["99202", "Office visit, new patient, straightforward medical decision making"],
  ["99203", "Office visit, new patient, low medical decision making"],
  ["99212", "Office visit, established patient, straightforward medical decision making"],
  ["99213", "Office visit, established patient, low medical decision making"],
  ["97140", "Manual therapy techniques, each 15 min"],
  ["97124", "Massage, each 15 min"],
  ["97026", "Infrared therapy, 1+ areas"],
  ["97010", "Hot or cold packs, 1+ areas"],
];
const ICD10 = [
  ["M54.50", "Low back pain, unspecified"], ["M54.59", "Other low back pain"], ["M54.2", "Cervicalgia (neck pain)"], ["M54.6", "Pain in thoracic spine"],
  ["M54.16", "Radiculopathy, lumbar region"], ["M54.12", "Radiculopathy, cervical region"], ["M54.30", "Sciatica, unspecified side"], ["M54.31", "Sciatica, right side"], ["M54.32", "Sciatica, left side"],
  ["M62.830", "Muscle spasm of back"], ["M79.10", "Myalgia, unspecified site"], ["G89.29", "Other chronic pain"], ["R52", "Pain, unspecified"],
  ["M25.511", "Pain in right shoulder"], ["M25.512", "Pain in left shoulder"], ["M75.41", "Impingement syndrome of right shoulder"], ["M75.42", "Impingement syndrome of left shoulder"],
  ["M77.11", "Lateral epicondylitis, right elbow"], ["M77.12", "Lateral epicondylitis, left elbow"], ["G56.01", "Carpal tunnel syndrome, right upper limb"], ["G56.02", "Carpal tunnel syndrome, left upper limb"],
  ["M25.561", "Pain in right knee"], ["M25.562", "Pain in left knee"], ["M17.11", "Primary osteoarthritis, right knee"], ["M17.12", "Primary osteoarthritis, left knee"],
  ["M76.31", "Iliotibial band syndrome, right leg"], ["M76.32", "Iliotibial band syndrome, left leg"], ["M19.90", "Osteoarthritis, unspecified site"],
  ["G44.209", "Tension-type headache, unspecified, not intractable"], ["G43.909", "Migraine, unspecified, not intractable, without status migrainosus"], ["R51.9", "Headache, unspecified"],
  ["G47.00", "Insomnia, unspecified"], ["F41.1", "Generalized anxiety disorder"], ["F41.9", "Anxiety disorder, unspecified"], ["F32.A", "Depression, unspecified"],
  ["R53.83", "Other fatigue"], ["R42", "Dizziness and giddiness"], ["H93.11", "Tinnitus, right ear"], ["H93.12", "Tinnitus, left ear"], ["H93.13", "Tinnitus, bilateral"],
  ["G62.9", "Polyneuropathy, unspecified"], ["E11.42", "Type 2 diabetes mellitus with diabetic polyneuropathy"],
  ["R11.0", "Nausea"], ["O21.0", "Mild hyperemesis gravidarum"], ["K58.9", "Irritable bowel syndrome without diarrhea"], ["K59.00", "Constipation, unspecified"],
  ["K21.9", "Gastro-esophageal reflux disease without esophagitis"], ["R10.9", "Unspecified abdominal pain"],
  ["N94.6", "Dysmenorrhea, unspecified"], ["N92.6", "Irregular menstruation, unspecified"], ["N97.9", "Female infertility, unspecified"], ["E28.2", "Polycystic ovarian syndrome"],
  ["N95.1", "Menopausal and female climacteric states"], ["J30.9", "Allergic rhinitis, unspecified"], ["F17.210", "Nicotine dependence, cigarettes, uncomplicated"],
];
const ICD_BY = Object.fromEntries(ICD10);
const CPT_BY = Object.fromEntries(CPT_CODES);
/* "M54.50, G47.00" -> [{code, desc}] (a description may follow the code: "M54.50 Low back pain") */
function parseCodes(text) {
  return String(text || "").split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean).map((x) => {
    const m = /^([A-Z][0-9][0-9A-Z](?:\.[0-9A-Z]{1,4})?)\s*[-:–]?\s*(.*)$/i.exec(x);
    if (!m) return { code: x, desc: "" };
    const code = m[1].toUpperCase();
    return { code, desc: m[2] || ICD_BY[code] || "" };
  });
}
const codesText = (list) => list.map((c) => c.code).join(", ");

/* ICD-10 picker: search the list or type any code */
function icdPicker({ title = "Diagnosis codes (ICD-10)", value = "", onSave }) {
  let chosen = parseCodes(value);
  const bg = document.createElement("div");
  bg.className = "modal-bg";
  bg.innerHTML = `<div class="modal" style="width:min(640px,100%)"><header><h2>${h(title)}</h2><button class="btn ghost" data-x>✕</button></header>
    <div class="body"><div class="code-chosen" id="ic-chosen"></div>
      <input id="ic-q" placeholder="Search: back, headache, M54... or type a code and press Enter" autocomplete="off">
      <div class="code-list" id="ic-list"></div>
      <p class="small muted" style="margin-bottom:0">A starter list of common codes. Type any ICD-10-CM code you need. Check codes against your payer's requirements.</p></div>
    <footer><button class="btn ghost" data-x>Cancel</button><button class="btn primary" id="ic-save">Save</button></footer></div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  $$("[data-x]", bg).forEach((b) => b.onclick = close);
  const paint = () => {
    $("#ic-chosen", bg).innerHTML = chosen.length ? chosen.map((c, i) => `<span class="code-chip"><b>${h(c.code)}</b> ${h(c.desc)}<button data-rm="${i}" aria-label="Remove ${h(c.code)}">✕</button></span>`).join("") : `<span class="muted small">No codes yet.</span>`;
    const q = $("#ic-q", bg).value.trim().toLowerCase();
    const list = ICD10.filter(([c, d]) => !chosen.some((x) => x.code === c) && (!q || c.toLowerCase().startsWith(q) || d.toLowerCase().includes(q))).slice(0, 40);
    $("#ic-list", bg).innerHTML = list.map(([c, d]) => `<button type="button" data-add="${c}"><b>${c}</b> ${h(d)}</button>`).join("") || `<div class="small muted">No match in the starter list. Press Enter to add "${h($("#ic-q", bg).value.trim())}" as typed.</div>`;
    $$("[data-rm]", bg).forEach((b) => b.onclick = () => { chosen.splice(+b.dataset.rm, 1); paint(); });
    $$("[data-add]", bg).forEach((b) => b.onclick = () => { chosen.push({ code: b.dataset.add, desc: ICD_BY[b.dataset.add] }); $("#ic-q", bg).value = ""; paint(); $("#ic-q", bg).focus(); });
  };
  $("#ic-q", bg).oninput = paint;
  $("#ic-q", bg).onkeydown = (e) => {
    if (e.key !== "Enter") return; e.preventDefault();
    const add = parseCodes(e.target.value)[0]; if (!add) return;
    if (!chosen.some((x) => x.code === add.code)) chosen.push(add);
    e.target.value = ""; paint();
  };
  $("#ic-save", bg).onclick = async () => { await onSave(chosen.map((c) => c.desc && !ICD_BY[c.code] ? `${c.code} ${c.desc}` : c.code).join(", ")); close(); };
  paint(); setTimeout(() => $("#ic-q", bg).focus(), 30);
}
function codeChips(text) {
  const list = parseCodes(text);
  return list.length ? list.map((c) => `<span class="code-chip static" title="${h(c.desc)}"><b>${h(c.code)}</b> ${h(c.desc)}</span>`).join("") : "";
}

/* ---------------- point picker ---------------- */
const SIDE_LABEL = { B: "both sides", L: "left", R: "right" };
function parsePointSelection(text) {
  return findPointCodes(text).map((code) => {
    const [ch, num] = [code.slice(0, code.lastIndexOf("-")), code.slice(code.lastIndexOf("-") + 1)];
    const alt = { LR: "LR|LV", SJ: "SJ|TE|TB|TW", BL: "BL|UB", KI: "KI|KD", PC: "PC|P", CV: "CV|REN", GV: "GV|DU" }[ch] || ch.replace(/-/g, "[-\\s]?");
    const m = new RegExp(`\\b(?:${alt})[-\\s]?${num}\\b\\s*\\((L|R|left|right|B|bilat\\w*)\\)`, "i").exec(text || "");
    return { code, side: m ? (/^l/i.test(m[1]) ? "L" : /^r/i.test(m[1]) ? "R" : "B") : "B" };
  });
}
const pointSelectionText = (sel) => sel.map((p) => p.side === "B" ? p.code : `${p.code} (${p.side})`).join(", ");
function openPointPicker(current, onDone) {
  let sel = parsePointSelection(current);
  let view = "F", ch = "", q = "";
  const channels = ["LU", "LI", "ST", "SP", "HT", "SI", "BL", "KI", "PC", "SJ", "GB", "LR", "CV", "GV", "EX"];
  const bg = document.createElement("div");
  bg.className = "modal-bg";
  bg.innerHTML = `<div class="modal" style="width:min(980px,100%)"><header><h2>Pick points</h2><button class="btn ghost" data-x>✕</button></header>
    <div class="body pp-body">
      <div class="pp-left"><div class="row" style="gap:8px;margin-bottom:8px"><div class="seg sm pp-views"><button data-v="F" class="on">Front</button><button data-v="B">Back</button></div>
        <select id="pp-ch"><option value="">All channels</option>${channels.map((c) => `<option value="${c}">${c} · ${h(c === "EX" ? "Extra points" : pmChannelName(c))}</option>`).join("")}</select></div>
        <div class="pp-fig" id="pp-fig"></div><p class="small muted" style="margin:6px 0 0">Tap a point to add or remove it. Bilateral points are drawn on one side.</p></div>
      <div class="pp-right"><input id="pp-q" placeholder="Search: ST-36, Zusanli, Leg Three Miles..." autocomplete="off">
        <div class="pp-results" id="pp-res"></div>
        <h3 style="margin:12px 0 6px">Selected <span class="muted small" id="pp-n"></span></h3><div class="pp-sel" id="pp-sel"></div>
        <p class="small muted">Tap the side label to switch between both sides, left and right.</p></div>
    </div><footer><button class="btn ghost" data-x>Cancel</button><button class="btn primary" id="pp-done">Use these points</button></footer></div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  $$("[data-x]", bg).forEach((b) => b.onclick = close);
  const info = (code) => LIB.pointByCode?.[code] || {};
  const has = (c) => sel.some((p) => p.code === c);
  const toggle = (c) => { if (has(c)) sel = sel.filter((p) => p.code !== c); else sel.push({ code: c, side: "B" }); paint(); };
  const inFilter = (c) => (!ch || pmChannelOf(c) === ch || (ch === "EX" && /^(EX|ANMIAN)/.test(c)));
  const paint = () => {
    const pts = Object.entries(PM.coords).filter(([c, p]) => p.v === view && inFilter(c));
    $("#pp-fig", bg).innerHTML = `<svg viewBox="-6 -2 212 436" role="img" aria-label="${view === "F" ? "Front" : "Back"} view of the body">
      ${pmFigure(view)}${ch && ch !== "EX" ? `<path class="pm-channel" d="${pmChannelPath(ch, view)}"/>` : ""}
      ${pts.map(([c, p]) => `<g class="pp-pt ${has(c) ? "on" : ""}" data-pt="${c}" tabindex="0" role="button" aria-label="${c} ${h(info(c).pinyin || "")}"><title>${c} ${h(info(c).pinyin || "")}${info(c).english ? " · " + h(info(c).english) : ""}</title>
        <circle class="hit" cx="${p.x}" cy="${p.y}" r="${ch ? 5 : 3.6}"/><circle class="dot" cx="${p.x}" cy="${p.y}" r="${has(c) ? 3 : ch ? 2.2 : 1.5}"/>
        ${has(c) || ch ? `<text x="${p.x + (p.x >= 100 ? 4 : -4)}" y="${p.y + 1.6}" text-anchor="${p.x >= 100 ? "start" : "end"}">${c.replace("ANMIAN", "Anmian")}</text>` : ""}</g>`).join("")}</svg>`;
    $$("[data-pt]", bg).forEach((g) => { g.onclick = () => toggle(g.dataset.pt); g.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(g.dataset.pt); } }; });
    const qq = q.trim().toLowerCase(), squash = (x) => x.toLowerCase().replace(/[\s\-'’]/g, "");
    const res = qq || ch ? (LIB.data?.points || []).filter((p) => inFilter(p.code.toUpperCase()) && (!qq || `${p.code} ${p.pinyin} ${p.english} ${p.hanzi || ""}`.toLowerCase().includes(qq)
      || squash(`${p.code}|${p.pinyin}|${p.english}`).includes(squash(qq)))).slice(0, 40) : [];
    $("#pp-res", bg).innerHTML = res.map((p) => `<button type="button" class="${has(p.code.toUpperCase()) ? "on" : ""}" data-res="${h(p.code.toUpperCase())}"><b>${h(p.code)}</b> ${h(p.pinyin)} <span class="muted">${h(p.english || "")}</span></button>`).join("") || (qq ? `<div class="small muted">No match.</div>` : "");
    $$("[data-res]", bg).forEach((b) => b.onclick = () => { const c = b.dataset.res; if (PM.coords[c] && PM.coords[c].v !== view) { view = PM.coords[c].v; $$(".pp-views button", bg).forEach((x) => x.classList.toggle("on", x.dataset.v === view)); } toggle(c); });
    $("#pp-n", bg).textContent = sel.length ? `${sel.length}` : "";
    $("#pp-sel", bg).innerHTML = sel.length ? sel.map((p, i) => `<span class="pp-chip"><b>${h(p.code)}</b> ${h(info(p.code).pinyin || "")}<button type="button" class="pside" data-side="${i}" title="Change side">${p.side === "B" ? "both" : p.side === "L" ? "left" : "right"}</button><button type="button" data-rm="${i}" aria-label="Remove ${h(p.code)}">✕</button></span>`).join("") : `<span class="small muted">None yet.</span>`;
    $$("[data-side]", bg).forEach((b) => b.onclick = () => { const p = sel[+b.dataset.side]; p.side = { B: "L", L: "R", R: "B" }[p.side]; paint(); });
    $$("#pp-sel [data-rm]", bg).forEach((b) => b.onclick = () => { sel.splice(+b.dataset.rm, 1); paint(); });
  };
  $$(".pp-views button", bg).forEach((b) => b.onclick = () => { view = b.dataset.v; $$(".pp-views button", bg).forEach((x) => x.classList.toggle("on", x === b)); paint(); });
  $("#pp-ch", bg).onchange = (e) => { ch = e.target.value; paint(); };
  $("#pp-q", bg).oninput = (e) => { q = e.target.value; paint(); };
  $("#pp-done", bg).onclick = () => { onDone(pointSelectionText(sel)); close(); };
  paint();
}

/* ---------------- treatment form: SOAP layout, quick-picks, templates, measures ---------------- */
const TONGUE_PICKS = { Body: ["Pale", "Pink", "Red", "Dark red", "Purple", "Red tip", "Red sides", "Pale sides"], Shape: ["Swollen", "Teeth marks", "Thin", "Cracks", "Stiff", "Deviated", "Trembling"],
  Coat: ["Thin white", "Thick white", "Yellow", "Greasy", "Dry", "Wet", "Peeled", "No coat"] };
const PULSE_PICKS = { Quality: ["Floating", "Deep", "Slow", "Rapid", "Wiry", "Slippery", "Choppy", "Thin", "Weak", "Tight", "Full", "Empty", "Knotted"],
  Position: ["Weak cun (Lung/Heart)", "Wiry guan (Liver)", "Weak guan (Spleen)", "Weak chi (Kidney)", "Left stronger", "Right stronger"] };
const NOTE_TEMPLATES = {
  follow_up: { label: "Follow-up", summary: "Follow-up treatment", techniques: "Needling, 25 min retention", next_steps: "Re-assess next visit", measures: ["Pain (0-10)"] },
  initial: { label: "Initial visit", summary: "Initial consultation and treatment", next_steps: "Weekly for 6 weeks, then re-assess", measures: ["Pain (0-10)"] },
  pain: { label: "Musculoskeletal pain", summary: "Pain treatment", techniques: "Local and distal needling, cupping", next_steps: "Home stretches; re-assess range of motion", measures: ["Pain (0-10)", "Function (0-10)"] },
  sleep: { label: "Sleep / anxiety", summary: "Calm shen, support sleep", techniques: "Needling, ear seeds (Shenmen)", measures: ["Sleep quality (0-10)", "Anxiety (0-10)"] },
  cycle: { label: "Fertility / cycle", summary: "Cycle-phase treatment", next_steps: "Next visit timed to cycle phase", measures: ["Cycle day", "Cramping (0-10)"] },
  digestion: { label: "Digestion", summary: "Harmonise the middle jiao", techniques: "Needling, moxa on ST-36", measures: ["Bloating (0-10)", "Bowel regularity (0-10)"] },
  herbal: { label: "Herbal consult", summary: "Herbal consult / formula adjustment", next_steps: "Review formula in 2 weeks", measures: [] },
};
function toggleTerm(input, term) {
  const parts = input.value.split(/,\s*/).map((x) => x.trim()).filter(Boolean);
  const i = parts.findIndex((x) => x.toLowerCase() === term.toLowerCase());
  if (i >= 0) parts.splice(i, 1); else parts.push(term);
  input.value = parts.join(", ");
  input.dispatchEvent(new Event("input", { bubbles: true }));
}
function quickPicks(input, groups) {
  const box = document.createElement("div");
  box.className = "qpicks";
  const paint = () => {
    const cur = input.value.toLowerCase().split(/,\s*/);
    box.innerHTML = Object.entries(groups).map(([g, terms]) => `<div><span>${g}</span>${terms.map((t) => `<button type="button" class="${cur.includes(t.toLowerCase()) ? "on" : ""}" data-term="${h(t)}">${h(t)}</button>`).join("")}</div>`).join("");
    $$("[data-term]", box).forEach((b) => b.onclick = () => { toggleTerm(input, b.dataset.term); paint(); });
  };
  input.addEventListener("input", paint);
  paint();
  return box;
}
/* called from projectLog() after the treatment form opens */
function enhanceTreatmentForm(m, p, e) {
  const F = m.form.elements, form = m.form;
  const label = (name) => F[name]?.closest("label");
  const head = (txt, before) => { const el = document.createElement("h4"); el.className = "soap-h full"; el.innerHTML = txt; label(before)?.before(el); };
  // toolbar: templates + copy last visit
  const prev = p.entries.filter((x) => x.kind === "treatment" && x.id !== e.id).sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.id - a.id)[0];
  const bar = document.createElement("div");
  bar.className = "full row soap-tools";
  bar.innerHTML = `<select id="tn-tpl"><option value="">Start from a template...</option>${Object.entries(NOTE_TEMPLATES).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join("")}</select>
    ${prev ? `<button type="button" class="btn sm" id="tn-copy" title="Copies diagnosis, points, herbs and techniques">Copy from last visit (${fmtDate(prev.date)})</button>` : ""}`;
  label("summary")?.before(bar);
  head(`<b>S</b> Subjective`, "chief_complaint");
  head(`<b>O</b> Objective`, "tongue");
  head(`<b>A</b> Assessment`, "diagnosis");
  head(`<b>P</b> Plan / treatment`, "points");
  // tongue & pulse quick-picks
  if (F.tongue) label("tongue").appendChild(quickPicks(F.tongue, TONGUE_PICKS));
  if (F.pulse) label("pulse").appendChild(quickPicks(F.pulse, PULSE_PICKS));
  // point picker button
  if (F.points) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "btn sm pp-open"; b.textContent = "Pick on body map";
    b.onclick = () => openPointPicker(F.points.value, (txt) => { F.points.value = txt; form.dispatchEvent(new Event("input")); });
    label("points").appendChild(b);
  }
  // measures (progress tracking)
  const hidden = F.measures;
  if (hidden) {
    label("measures").hidden = true;
    let vals = safeJson(e.measures, {});
    const known = [...new Set(["Pain (0-10)", ...p.entries.flatMap((x) => Object.keys(safeJson(x.measures, {})))])];
    let names = [...new Set([...known, ...Object.keys(vals)])];
    const box = document.createElement("div");
    box.className = "full measures";
    const sync = () => { hidden.value = JSON.stringify(Object.fromEntries(Object.entries(vals).filter(([, v]) => v !== "" && v != null && !isNaN(v)).map(([k, v]) => [k, +v]))); };
    const paint = () => {
      box.innerHTML = `<div class="ms-head"><b>Measures</b><span class="small muted">Recorded each visit and charted on the case. Leave blank to skip.</span></div>
        ${names.map((n, i) => { const scale = /0-10/.test(n); const lastV = prevMeasure(n);
          return `<div class="ms-row"><span class="ms-name">${h(n)}</span>
            ${scale ? `<input type="range" min="0" max="10" step="1" data-mr="${i}" value="${vals[n] ?? 0}" class="${vals[n] == null ? "unset" : ""}" aria-label="${h(n)}">` : ""}
            <input type="number" step="any" ${scale ? 'min="0" max="10"' : ""} data-mn="${i}" value="${vals[n] ?? ""}" placeholder="—" aria-label="${h(n)} value">
            <span class="small muted">${lastV != null ? `last: ${lastV}` : ""}</span></div>`; }).join("")}
        <div class="row" style="margin-top:6px"><input id="ms-new" placeholder="Add a measure, e.g. Headaches per week" style="flex:1"><button type="button" class="btn sm" id="ms-add">Add</button></div>`;
      $$("[data-mr]", box).forEach((r) => r.oninput = () => { const n = names[+r.dataset.mr]; vals[n] = +r.value; r.classList.remove("unset"); $(`[data-mn="${r.dataset.mr}"]`, box).value = r.value; sync(); });
      $$("[data-mn]", box).forEach((r) => r.oninput = () => { const n = names[+r.dataset.mn]; vals[n] = r.value === "" ? "" : +r.value; const s = $(`[data-mr="${r.dataset.mn}"]`, box); if (s) { s.value = r.value || 0; s.classList.toggle("unset", r.value === ""); } sync(); });
      const add = () => { const n = $("#ms-new", box).value.trim(); if (n && !names.includes(n)) { names.push(n); paint(); } };
      $("#ms-add", box).onclick = add;
      $("#ms-new", box).onkeydown = (ev) => { if (ev.key === "Enter") { ev.preventDefault(); add(); } };
    };
    const prevMeasure = (n) => { const x = prev && safeJson(prev.measures, {}); return x && x[n] != null ? x[n] : null; };
    label("chief_complaint")?.after(box);
    paint(); sync();
    m.addMeasures = (list) => { list.forEach((n) => { if (!names.includes(n)) names.push(n); }); paint(); };
  }
  $("#tn-tpl", m.bg).onchange = (ev) => {
    const t = NOTE_TEMPLATES[ev.target.value]; if (!t) return;
    for (const k of ["summary", "techniques", "next_steps"]) if (t[k] && F[k] && !F[k].value.trim()) F[k].value = t[k];
    if (t.measures && m.addMeasures) m.addMeasures(t.measures);
    ev.target.value = ""; form.dispatchEvent(new Event("input"));
  };
  if ($("#tn-copy", m.bg)) $("#tn-copy", m.bg).onclick = () => {
    for (const k of ["diagnosis", "points", "herbs", "techniques"]) if (F[k] && prev[k] && !F[k].value.trim()) F[k].value = prev[k];
    form.dispatchEvent(new Event("input")); toast("Copied from the last visit (only into empty fields)");
  };
}

/* ---------------- progress charts ---------------- */
function measureSeries(entries) {
  const out = {};
  entries.filter((e) => e.kind === "treatment" && e.measures).slice().sort((a, b) => (a.date || "").localeCompare(b.date || "") || a.id - b.id).forEach((e) => {
    for (const [k, v] of Object.entries(safeJson(e.measures, {}))) if (v != null && v !== "" && !isNaN(v)) (out[k] ||= []).push({ date: e.date, v: +v, pid: e.project_id });
  });
  return out;
}
function progressHtml(entries, { empty = true } = {}) {
  const S = measureSeries(entries), names = Object.keys(S);
  if (!names.length) return empty ? `<div class="card"><h3>Treatment progress</h3><div class="empty small">Record pain or other measures on each treatment (Treatments tab) to see progress here.</div></div>` : "";
  const chart = (name, pts) => {
    const scale = /0-10/.test(name), max = scale ? 10 : Math.max(1, ...pts.map((p) => p.v)) * 1.15, min = 0;
    const W = 320, H = 120, L = 26, R = 10, T = 10, B = 22, n = pts.length;
    const x = (i) => n === 1 ? (L + W - R) / 2 : L + (W - L - R) * i / (n - 1), y = (v) => T + (H - T - B) * (1 - (v - min) / (max - min));
    const ticks = scale ? [0, 5, 10] : [0, Math.round(max / 2), Math.round(max)];
    const first = pts[0], last = pts[n - 1], d = last.v - first.v;
    return `<div class="pg-chart"><div class="pg-head"><b>${h(name)}</b><span>${n > 1 ? `${first.v} → <b>${last.v}</b> <em>${d === 0 ? "no change" : (d > 0 ? "+" : "") + +d.toFixed(2)}</em> over ${n} visits` : `${last.v} · 1 visit`}</span></div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${h(name)} over ${n} visits, from ${first.v} to ${last.v}">
        ${ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="pg-grid"/><text x="${L - 5}" y="${y(t) + 3.5}" text-anchor="end" class="pg-ax">${t}</text>`).join("")}
        ${n > 1 ? `<polyline class="pg-line" points="${pts.map((p, i) => `${x(i)},${y(p.v)}`).join(" ")}"/>` : ""}
        ${pts.map((p, i) => `<g data-tip="<b>${fmtDate(p.date)}</b><br>${h(name)}: ${p.v}"><circle class="pg-hit" cx="${x(i)}" cy="${y(p.v)}" r="9"/><circle class="pg-dot" cx="${x(i)}" cy="${y(p.v)}" r="${i === n - 1 ? 4 : 3}"/></g>`).join("")}
        <text x="${L}" y="${H - 5}" class="pg-ax">${fmtDate(first.date)}</text>${n > 1 ? `<text x="${W - R}" y="${H - 5}" text-anchor="end" class="pg-ax">${fmtDate(last.date)}</text>` : ""}
      </svg></div>`;
  };
  return `<div class="card"><h3>Treatment progress</h3><div class="pg-grid-wrap">${names.map((n) => chart(n, S[n])).join("")}</div>
    <details class="small"><summary>Show as table</summary><table class="tbl"><thead><tr><th>Date</th>${names.map((n) => `<th class="num">${h(n)}</th>`).join("")}</tr></thead><tbody>
    ${[...new Set(names.flatMap((n) => S[n].map((p) => p.date)))].sort().map((d) => `<tr><td>${fmtDate(d)}</td>${names.map((n) => `<td class="num">${S[n].filter((p) => p.date === d).map((p) => p.v).join(", ") || ""}</td>`).join("")}</tr>`).join("")}</tbody></table></details></div>`;
}
async function clientProgressCard(cid, el) {
  if (!can.notes()) return;
  const projects = await api(`projects?client_id=${cid}`);
  const lists = await Promise.all(projects.filter((p) => p.kind === "patient_case").map((p) => api(`entries?project_id=${p.id}`).catch(() => [])));
  el.innerHTML = progressHtml(lists.flat(), { empty: false });
}
