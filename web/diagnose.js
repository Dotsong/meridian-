/* Diagnosis assistant: pick symptoms / tongue / pulse -> ranked patterns -> points, formulas, herbs.
   Uses globals from app.js (api, lib, LIB, h, openModal, findPointCodes, splitList, toast, view). */

// Each symptom: [id, label, regex]. Body symptoms match pattern signs + library indications;
// tongue and pulse signs match only the pattern's tongue / pulse description.
const DX_GROUPS = [
  { name: "General", field: "signs", items: [
    ["fatigue", "Fatigue / low energy", /fatigue|tired|exhaust|weakness|weak limbs|lack of strength/],
    ["cold", "Feels cold / cold limbs", /aversion to cold|cold (limbs|hands|feet|legs|back|low back|abdomen)|chills|feel(s|ing)? cold|cold feeling/],
    ["heat", "Hot sensations / flushing", /heat in|hot flush|malar flush|red face|feels? hot|skin feels hot|steaming bone|heat sensation/],
    ["fever", "Fever", /fever/],
    ["nightsweat", "Night sweats", /night sweat/],
    ["sweat", "Sweats easily", /spontaneous sweat|sweating|profuse sweat/],
    ["thirst", "Thirst", /thirst/],
    ["drymouth", "Dry mouth / throat", /dry (mouth|throat)|dry nose/],
    ["heavy", "Heaviness", /heav(y|iness)/],
    ["edema", "Swelling / edema", /edema|swelling/],
    ["weight", "Overweight", /obes/],
    ["bleed", "Bleeding / bruising", /bleed|bruis|blood in|hemoptysis|epistaxis/],
  ]},
  { name: "Head & senses", field: "signs", items: [
    ["headache", "Headache", /headache/],
    ["dizzy", "Dizziness / vertigo", /dizz|vertigo/],
    ["tinnitus", "Tinnitus / hearing", /tinnitus|deaf/],
    ["vision", "Blurred vision / floaters", /blurred vision|floaters|night blindness/],
    ["redeyes", "Red / painful eyes", /red (painful |swollen )?eyes/],
    ["dryeyes", "Dry eyes", /dry eyes/],
    ["throat", "Sore throat / hoarse voice", /sore throat|hoarse|loss of voice|throat/],
    ["nose", "Nasal congestion / sneezing", /nasal|nose|sneez|rhinitis|sinus/],
    ["ulcers", "Mouth ulcers", /ulcer/],
    ["bitter", "Bitter taste", /bitter taste/],
    ["teeth", "Toothache / gums", /tooth|gum/],
    ["neck", "Stiff neck / shoulders", /stiff neck|neck stiff|neck pain|shoulder/],
  ]},
  { name: "Mind & sleep", field: "signs", items: [
    ["insomnia", "Insomnia", /insomnia|sleep/],
    ["dreams", "Vivid dreams", /dream/],
    ["anxiety", "Anxiety / fearfulness", /anxi|fright|timid|fear|startled/],
    ["palpitations", "Palpitations", /palpitation/],
    ["irritable", "Irritability / anger", /irritab|anger|short temper|restless/],
    ["low", "Low mood / sighing", /depress|sigh|constraint|sadness|grief|mood/],
    ["memory", "Poor memory / focus", /memory|forget|concentrat/],
    ["confusion", "Confusion / mental fog", /confusion|disorient|delirium|mania|foggy/],
  ]},
  { name: "Digestion", field: "signs", items: [
    ["appetite", "Poor appetite", /poor appetite|aversion to food/],
    ["bloating", "Bloating / distension", /distension|bloat|fullness/],
    ["nausea", "Nausea / vomiting", /nausea|vomit|retch/],
    ["reflux", "Belching / reflux / hiccup", /belch|acid|regurgitat|hiccup/],
    ["epigastric", "Stomach pain", /epigastric (pain|discomfort)|burning epigastric/],
    ["abdpain", "Abdominal pain", /abdominal pain|hypogastri/],
    ["loose", "Loose stools / diarrhea", /loose|diarrhea|watery stool/],
    ["constipation", "Constipation", /constipat|dry (difficult )?stools?|difficult stools/],
    ["hemorrhoids", "Hemorrhoids / blood in stool", /hemorrhoid|blood in stool/],
  ]},
  { name: "Chest & breathing", field: "signs", items: [
    ["cough", "Cough", /cough/],
    ["phlegm", "Phlegm / sputum", /phlegm|sputum/],
    ["wheeze", "Wheezing / asthma", /wheez|asthma/],
    ["sob", "Shortness of breath", /shortness of breath|breathless|difficulty inhaling/],
    ["chest", "Chest tightness / pain", /chest (oppression|fullness|stuff|pain|tightness)|chest/],
    ["flank", "Rib-side (hypochondriac) pain", /hypochondri/],
    ["colds", "Catches colds easily", /frequent colds|aversion to wind/],
  ]},
  { name: "Urinary & reproductive", field: "signs", items: [
    ["frequrine", "Frequent urination / nocturia", /frequent (clear |pale )?urinat|nocturia|enuresis|incontinence|dribbling/],
    ["painurine", "Painful / dark urination", /painful.*urinat|burning urinat|dark urin|scanty dark|urgent/],
    ["irregular", "Irregular / scanty periods", /irregular mens|irregular menses|early menses|late.*menses|amenorrh|scanty.*menses|scanty pale menses/],
    ["dysmen", "Painful periods", /dysmenorrh/],
    ["heavymenses", "Heavy periods / spotting", /heavy menses|uterine bleeding|spotting|heavy mens/],
    ["clots", "Clots in menses", /clot/],
    ["pms", "PMS / breast tenderness", /breast|pms/],
    ["discharge", "Vaginal discharge", /discharge|leukorrh/],
    ["infertility", "Infertility", /infertil/],
    ["libido", "Low libido / impotence", /impoten|libido|seminal emission|genitals/],
  ]},
  { name: "Pain & body", field: "signs", items: [
    ["lowback", "Low back pain", /low back|lower back|lumbar/],
    ["knee", "Knee pain / weak knees", /knee/],
    ["joints", "Joint pain", /joint/],
    ["numb", "Numbness / tingling", /numb/],
    ["spasm", "Tremor / spasms / cramps", /tremor|spasm|convuls|cramp|\btic\b/],
    ["stabbing", "Fixed or stabbing pain", /stabbing|fixed/],
    ["weaklegs", "Weak legs", /weak (legs|knees)|legs.*weak/],
    ["stroke", "Stroke after-effects", /hemipleg|facial deviation|slurred/],
  ]},
  { name: "Skin & hair", field: "signs", items: [
    ["itch", "Itching", /itch/],
    ["rash", "Rash / eczema / hives", /rash|urticaria|eczema/],
    ["dryskin", "Dry skin / hair loss / greying", /dry (skin|hair)|brittle|hair loss|greying/],
  ]},
  { name: "Tongue", field: "tongue", items: [
    ["t-pale", "Pale", /pale/],
    ["t-red", "Red body", /\bred\b/],
    ["t-tip", "Red tip", /tip/],
    ["t-sides", "Red sides", /sides/],
    ["t-purple", "Purple / dusky", /purple|dusky|dark/],
    ["t-swollen", "Swollen / tooth-marked", /swollen|tooth/],
    ["t-cracked", "Cracked", /crack/],
    ["t-peeled", "Little or no coat", /peeled|little coat|no coat|little or no/],
    ["t-thick", "Thick coat", /thick/],
    ["t-greasy", "Greasy / sticky coat", /greasy|sticky/],
    ["t-yellow", "Yellow coat", /yellow/],
    ["t-white", "White coat", /white/],
    ["t-dry", "Dry", /dry/],
    ["t-wet", "Wet / moist", /wet|moist/],
  ]},
  { name: "Pulse", field: "pulse", items: [
    ["p-wiry", "Wiry", /wiry/],
    ["p-slippery", "Slippery", /slippery/],
    ["p-thin", "Thin", /thin/],
    ["p-rapid", "Rapid", /rapid/],
    ["p-slow", "Slow", /slow/],
    ["p-weak", "Weak / empty", /weak|empty|deficient|faint/],
    ["p-floating", "Floating", /floating/],
    ["p-deep", "Deep", /deep/],
    ["p-choppy", "Choppy", /choppy/],
    ["p-tight", "Tight", /tight/],
    ["p-full", "Full / overflowing", /full|overflowing|flooding|forceful|big/],
    ["p-irregular", "Irregular", /knotted|intermittent|irregular/],
    ["p-soggy", "Soggy", /soggy/],
  ]},
];
const DX_SYM = {};
DX_GROUPS.forEach((g) => g.items.forEach(([id, label, re]) => { DX_SYM[id] = { id, label, re, field: g.field, group: g.name }; }));

const DX_QUICK = [
  ["Insomnia", ["insomnia"]], ["Headache", ["headache"]], ["Anxiety & stress", ["anxiety", "irritable"]],
  ["Low back pain", ["lowback"]], ["Digestive upset", ["bloating", "loose"]], ["Painful periods", ["dysmen"]],
  ["Fatigue", ["fatigue"]], ["Cough", ["cough"]], ["Skin & itching", ["itch", "rash"]], ["Fertility", ["infertility"]],
  ["Hot flushes & night sweats", ["heat", "nightsweat"]], ["Dizziness", ["dizzy"]],
];

// ---------- Body map: proportioned human figure (front & back) ----------
// Right half of the outline (viewBox 0 0 200 430, midline x=100), clockwise from the crown.
// Mirrored to the left and smoothed with a Catmull-Rom spline. Arms slightly abducted.
const BODY_HALF = [
  [100, 6], [111, 8], [118.5, 18], [120.5, 31], [119.5, 44], [116.5, 53], [112.5, 60], [111, 65], [111.5, 72],
  [120, 79], [133, 84], [143, 88], [149, 96], [152, 108], [153.5, 124], [156, 140], [158, 152], [161, 166],
  [165, 182], [168, 194],
  // hand (palm forward): thumb, then index, middle, ring and little fingers, then the heel of the hand
  [171, 200], [174.2, 204.5], [176.6, 209.5], [178.2, 214.2], [178.6, 217.8], [177.6, 219.6], [176.2, 219.2], [175.2, 216.6], [174.3, 213.2], [173.4, 211.6],
  [173.9, 215.5], [174.2, 220.5], [174.1, 225.5], [173.3, 228.6], [172, 229.3], [170.8, 228.2], [170.4, 223], [170.2, 218],
  [169.9, 224], [169.7, 229.6], [168.2, 231.2], [166.9, 229.8], [166.6, 224], [166.4, 218.2],
  [166.1, 223.5], [165.8, 228.4], [164.5, 229.6], [163.3, 228.4], [163.1, 223.4], [162.9, 218.4],
  [162.6, 222.2], [162.2, 225.6], [161, 226.6], [159.9, 225.7], [159.6, 222], [159.4, 217], [158.4, 210.8],
  [157, 205], [156.6, 200],
  [152, 186], [147, 168], [143, 152], [140, 136], [137, 118], [134, 112], [131.5, 128], [130, 146], [127, 164],
  [129, 180], [134, 196], [137, 212], [137, 230], [134, 252], [130, 276], [128, 292], [129.5, 310], [129, 330],
  [125, 352], [121, 376], [121.5, 390], [128, 400], [134, 409], [131, 414], [114, 414], [112.5, 402], [112, 384],
  [110.5, 360], [109, 334], [108, 306], [106, 284], [104, 256], [102.5, 232], [100, 222],
];
function bodyOutline() {
  const right = BODY_HALF, left = right.slice(1, -1).reverse().map(([x, y]) => [200 - x, y]);
  const pts = right.concat(left);
  const n = pts.length, P = (k) => pts[(k + n) % n];
  let d = `M${P(0)[0]} ${P(0)[1]}`;
  for (let k = 0; k < n; k++) {
    const [p0, p1, p2, p3] = [P(k - 1), P(k), P(k + 1), P(k + 2)], t = 6; // tension
    d += ` C${(p1[0] + (p2[0] - p0[0]) / t).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / t).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / t).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / t).toFixed(1)} ${p2[0]} ${p2[1]}`;
  }
  return d + "Z";
}
const BODY_PATH = bodyOutline();
const mirror = (fn) => fn(1) + fn(-1);            // draw a shape on both sides of the midline
const X = (dx, side) => 100 + side * dx;           // x offset from midline
const ell = (cx, cy, rx, ry, rot = 0) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"${rot ? ` transform="rotate(${rot} ${cx} ${cy})"` : ""}/>`;

const BODY_GUIDES_FRONT = `
  <path d="M100 82 C92 84 84 85 74 87 M100 82 C108 84 116 85 126 87"/>
  <path d="M100 86 V150"/>
  <path d="M82 120 C88 126 96 126 100 122 C104 126 112 126 118 120"/>
  <path d="M84 136 C86 142 86 148 85 154 M116 136 C114 142 114 148 115 154" opacity=".6"/>
  <circle cx="100" cy="170" r="1.6"/>
  <path d="M74 196 C84 206 92 214 100 222 C108 214 116 206 126 196"/>
  ${mirror((s) => `<path d="M${X(14, s)} 288 C${X(22, s)} 284 ${X(22, s)} 296 ${X(14, s)} 300 C${X(10, s)} 296 ${X(10, s)} 290 ${X(14, s)} 288" opacity=".7"/>`)}`;
const BODY_GUIDES_BACK = `
  <path d="M100 76 V208" stroke-dasharray="1.5 3.2"/>
  ${mirror((s) => `<path d="M${X(10, s)} 94 C${X(24, s)} 92 ${X(30, s)} 100 ${X(28, s)} 112 C${X(24, s)} 124 ${X(14, s)} 128 ${X(10, s)} 120" opacity=".8"/>`)}
  <path d="M73 188 C84 180 116 180 127 188"/>
  ${mirror((s) => `<path d="M${X(2, s)} 222 C${X(12, s)} 232 ${X(28, s)} 232 ${X(35, s)} 222" opacity=".8"/>`)}
  ${mirror((s) => `<path d="M${X(9, s)} 296 C${X(13, s)} 299 ${X(19, s)} 299 ${X(23, s)} 296" opacity=".7"/>`)}`;

// Clickable regions -> symptom ids. Each sits on the matching anatomy.
const DX_BODY = [
  { id: "headache", label: "Head", shape: ell(100, 31, 17, 22) },
  { id: "throat", label: "Throat", shape: ell(100, 71, 7, 6) },
  { id: "neck", label: "Neck & shoulders", shape: mirror((s) => ell(X(36, s), 89, 13, 8, s * 18)) },
  { id: "chest", label: "Chest", shape: ell(100, 108, 26, 15) },
  { id: "flank", label: "Rib-side (hypochondrium)", shape: mirror((s) => ell(X(25, s), 136, 7, 13, s * -12)) },
  { id: "epigastric", label: "Stomach (epigastrium)", shape: ell(100, 140, 13, 10) },
  { id: "abdpain", label: "Lower abdomen", shape: ell(100, 183, 21, 15) },
  { id: "joints", label: "Elbows & wrists (joints)", shape: mirror((s) => ell(X(50, s), 152, 7, 8) + ell(X(62, s), 196, 6, 6)) },
  { id: "numb", label: "Hands (numbness / tingling)", shape: mirror((s) => ell(X(67, s), 215, 7, 12, s * -14)) },
  { id: "knee", label: "Knees", shape: mirror((s) => ell(X(18, s), 294, 10, 11)) },
  { id: "weaklegs", label: "Legs", shape: mirror((s) => ell(X(19, s), 248, 11, 28) + ell(X(18, s), 344, 8, 30)) },
];
const DX_BACK = [
  { id: "headache", label: "Back of head", shape: ell(100, 31, 17, 22) },
  { id: "neck", label: "Neck & upper back", shape: `<path d="M92 66 H108 L110 80 C122 84 134 88 138 98 C134 116 120 126 100 128 C80 126 66 116 62 98 C66 88 78 84 90 80 Z"/>` },
  { id: "lowback", label: "Low back (lumbar)", shape: `<path d="M74 158 C86 154 114 154 126 158 C128 170 128 182 126 190 C114 186 86 186 74 190 C72 182 72 170 74 158 Z"/>` },
  { id: "joints", label: "Elbows & wrists (joints)", shape: mirror((s) => ell(X(50, s), 152, 7, 8) + ell(X(62, s), 196, 6, 6)) },
  { id: "knee", label: "Backs of knees", shape: mirror((s) => ell(X(18, s), 296, 10, 10)) },
  { id: "weaklegs", label: "Legs (thighs & calves)", shape: mirror((s) => ell(X(19, s), 252, 11, 28) + ell(X(18, s), 340, 8, 28)) },
];

const DX = { sel: new Set(), pregnant: false, blood: false, project: null, chosenPoints: null, formula: null };

function dxScore(patterns) {
  const sel = [...DX.sel].map((id) => DX_SYM[id]).filter(Boolean);
  const total = sel.reduce((s, x) => s + (x.field === "signs" ? 1 : 0.75), 0);
  return patterns.map((p) => {
    const matched = sel.filter((s) => s.re.test(String(p[s.field] || "").toLowerCase()));
    const score = matched.reduce((s, x) => s + (x.field === "signs" ? 1 : 0.75), 0);
    return { p, matched, score, pct: total ? Math.round(100 * score / total) : 0 };
  }).filter((r) => r.score > 0).sort((a, b) => b.score - a.score || a.p.signs.length - b.p.signs.length);
}

function dxRefine(ranked) {
  // Unselected symptoms that split the leading candidates - good next questions
  const cands = ranked.slice(0, 10).map((r) => r.p);
  if (cands.length < 2) return [];
  const out = [];
  for (const s of Object.values(DX_SYM)) {
    if (DX.sel.has(s.id)) continue;
    const n = cands.filter((p) => s.re.test(String(p[s.field] || "").toLowerCase())).length;
    if (n > 0 && n < cands.length) out.push([s, Math.abs(n / cands.length - 0.5)]);
  }
  return out.sort((a, b) => a[1] - b[1]).slice(0, 14).map(([s]) => s);
}

const preg = (t) => /pregnan/i.test(t || "");
const bloodRisk = (t) => /anticoag|warfarin|bleeding disorder|blood thinner/i.test(t || "");
function dxFlag(caution) {
  if (DX.pregnant && preg(caution)) return "avoid";
  if (DX.blood && bloodRisk(caution)) return "avoid";
  return caution ? "has-caution" : "";
}

async function diagnoseView(projectId) {
  await lib();
  if (projectId && (!DX.project || DX.project.id !== projectId)) {
    const p = await api(`projects/${projectId}`);
    const flags = p.intakes.flatMap((it) => splitList(JSON.parse(it.data || "{}").safety_flags));
    DX.project = { id: p.id, title: p.title, flags };
    DX.sel.clear(); DX.chosenPoints = null; DX.formula = null; // fresh start for each patient
    DX.pregnant = flags.some((f) => /pregnan|conceive/i.test(f));
    DX.blood = flags.some((f) => /thinner|anticoag|bleeding/i.test(f));
  }
  if (!projectId) DX.project = null;
  view().innerHTML = `
  <div class="page-head"><div><h1>Diagnosis assistant</h1>
    <p>${DX.project ? `For <a href="#/projects/${DX.project.id}">${h(DX.project.title)}</a> · ` : ""}Choose what the patient presents with. Matching patterns, points, formulas and herbs update as you go.</p></div>
    <div class="row"><label class="toggle"><input type="checkbox" id="dx-preg" ${DX.pregnant ? "checked" : ""}> Pregnant / trying to conceive</label>
      <label class="toggle"><input type="checkbox" id="dx-blood" ${DX.blood ? "checked" : ""}> Blood thinners / bleeding disorder</label>
      <button class="btn" id="dx-clear">Clear</button></div></div>
  <div class="dx">
    <div class="dx-pick" id="dx-pick"></div>
    <div class="dx-out" id="dx-out"></div>
  </div>`;
  $("#dx-preg").onchange = (e) => { DX.pregnant = e.target.checked; DX.chosenPoints = null; DX.formula = null; dxRender(); };
  $("#dx-blood").onchange = (e) => { DX.blood = e.target.checked; DX.chosenPoints = null; DX.formula = null; dxRender(); };
  $("#dx-clear").onclick = () => { DX.sel.clear(); DX.chosenPoints = null; DX.formula = null; dxRender(); };
  dxRender();
}

function bodySvg(regions, title, guides) {
  return `<figure class="bodymap"><svg viewBox="0 0 200 430" role="img" aria-label="${title} view of the body">
    <defs><linearGradient id="skin-${title}" x1="0" x2="1"><stop offset="0" class="sk0"/><stop offset=".5" class="sk1"/><stop offset="1" class="sk0"/></linearGradient></defs>
    <path class="sil" d="${BODY_PATH}" fill="url(#skin-${title})"/>
    <g class="guides">${guides}</g>
    ${regions.map((r) => `<g class="rg ${DX.sel.has(r.id) ? "on" : ""}" data-s="${r.id}" tabindex="0" role="button" aria-pressed="${DX.sel.has(r.id)}" aria-label="${h(r.label)}" data-tip="${h(r.label)}">${r.shape}</g>`).join("")}
  </svg><figcaption>${title}</figcaption></figure>`;
}

function dxRender() {
  const L = LIB.data;
  // ----- picker -----
  const pick = $("#dx-pick");
  const scrollTop = pick.scrollTop;
  pick.innerHTML = `
    <div class="card"><h3>Common complaints</h3><div class="tiles">${DX_QUICK.map(([t, ids]) =>
      `<button class="tile ${ids.every((i) => DX.sel.has(i)) ? "on" : ""}" data-q="${ids.join(",")}">${h(t)}</button>`).join("")}</div></div>
    <div class="card"><h3>Where is the problem? <span class="muted small">click to select</span></h3>
      <div class="bodies">${bodySvg(DX_BODY, "Front", BODY_GUIDES_FRONT)}${bodySvg(DX_BACK, "Back", BODY_GUIDES_BACK)}</div></div>
    <div class="card"><input id="dx-find" placeholder="Find a symptom..." style="width:100%;margin-bottom:8px">
      ${DX_GROUPS.map((g) => `<div class="dx-group" data-g="${h(g.name)}"><div class="dx-gname">${h(g.name)}</div>${g.items.map(([id, label]) =>
        `<button class="chip sym ${DX.sel.has(id) ? "on" : ""}" data-s="${id}">${h(label)}</button>`).join("")}</div>`).join("")}</div>`;
  pick.scrollTop = scrollTop;
  const toggle = (id) => { DX.sel.has(id) ? DX.sel.delete(id) : DX.sel.add(id); DX.chosenPoints = null; DX.formula = null; dxRender(); };
  $$("[data-s]", pick).forEach((b) => { b.onclick = () => toggle(b.dataset.s); b.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(b.dataset.s); } }; });
  $$("[data-q]", pick).forEach((b) => b.onclick = () => {
    const ids = b.dataset.q.split(","); const all = ids.every((i) => DX.sel.has(i));
    ids.forEach((i) => (all ? DX.sel.delete(i) : DX.sel.add(i))); DX.chosenPoints = null; DX.formula = null; dxRender();
  });
  $("#dx-find").oninput = (e) => {
    const q = e.target.value.toLowerCase();
    $$(".chip.sym", pick).forEach((c) => { c.hidden = q && !c.textContent.toLowerCase().includes(q); });
    $$(".dx-group", pick).forEach((g) => { g.hidden = q && !$$(".chip.sym", g).some((c) => !c.hidden); });
  };

  // ----- results -----
  const out = $("#dx-out");
  if (!DX.sel.size) {
    out.innerHTML = `<div class="card dx-empty"><h2>Start with the main complaint</h2><p class="muted">Pick a common complaint, click an area on the body, or choose symptoms. Then add tongue and pulse findings to narrow the patterns down.</p></div>`;
    return;
  }
  const ranked = dxScore(L.patterns);
  const top = ranked.slice(0, 6);
  const best = top[0] ? top[0].score : 1;
  const selected = [...DX.sel].map((id) => DX_SYM[id]);
  const refine = dxRefine(ranked);

  // Aggregate points from top patterns, weighted by pattern score
  const pw = new Map();
  top.slice(0, 4).forEach((r) => findPointCodes(r.p.points).forEach((c, i) => pw.set(c, (pw.get(c) || 0) + r.score * (1 - i * 0.04))));
  // Points whose own indications match the selected body symptoms
  const bodySel = selected.filter((s) => s.field === "signs");
  const direct = new Map();
  for (const pt of L.points) {
    const txt = (pt.indications + " " + pt.actions).toLowerCase();
    const n = bodySel.filter((s) => s.re.test(txt)).length;
    if (n) direct.set(pt.code.toUpperCase(), n);
  }
  for (const [c, n] of direct) if (pw.has(c)) pw.set(c, pw.get(c) + n * 0.5);
  let points = [...pw.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => LIB.pointByCode[c]).filter(Boolean).slice(0, 16);
  const extra = [...direct.entries()].filter(([c]) => !pw.has(c)).sort((a, b) => b[1] - a[1]).map(([c]) => LIB.pointByCode[c]).filter(Boolean).slice(0, 10);
  const avoidLast = (arr, cf) => arr.sort((a, b) => (dxFlag(cf(a)) === "avoid") - (dxFlag(cf(b)) === "avoid"));
  avoidLast(points, (p) => p.cautions);
  if (!DX.chosenPoints) DX.chosenPoints = new Set(points.filter((p) => dxFlag(p.cautions) !== "avoid").slice(0, 8).map((p) => p.code));

  // Formulas from top patterns
  const fw = new Map();
  top.slice(0, 4).forEach((r) => splitList(r.p.formulas).forEach((n) => {
    const f = LIB.formulaByName[n.replace(/\s*\(.*\)\s*$/, "").trim().toLowerCase()];
    if (f) fw.set(f, (fw.get(f) || 0) + r.score);
  }));
  const formulas = avoidLast([...fw.entries()].sort((a, b) => b[1] - a[1]).map(([f]) => f).slice(0, 8), (f) => formulaCautions(f));
  if (DX.formula && !formulas.includes(DX.formula)) DX.formula = null;
  if (DX.formula === null && formulas.length) DX.formula = formulas.find((f) => dxFlag(formulaCautions(f)) !== "avoid") || false;

  // Herbs: in suggested formulas + herbs indicated for selected symptoms
  const hw = new Map();
  formulas.slice(0, 4).forEach((f) => JSON.parse(f.ingredients || "[]").forEach(([n]) => { const hb = LIB.herbByName[n.toLowerCase()]; if (hb) hw.set(hb, (hw.get(hb) || 0) + 1); }));
  for (const hb of L.herbs) {
    const n = bodySel.filter((s) => s.re.test((hb.indications + " " + hb.actions).toLowerCase())).length;
    if (n) hw.set(hb, (hw.get(hb) || 0) + n * 1.5);
  }
  const herbs = avoidLast([...hw.entries()].sort((a, b) => b[1] - a[1]).map(([hb]) => hb).slice(0, 18), (hb) => hb.cautions);

  const badge = (c) => { const f = dxFlag(c); return f === "avoid" ? `<span class="pill urgent" title="${h(c)}">avoid</span>` : f ? `<span class="warn" title="${h(c)}">⚠</span>` : ""; };
  out.innerHTML = `
    <div class="card dx-selected"><div class="row"><b>Selected:</b>${selected.map((s) => `<button class="chip on" data-x="${s.id}">${h(s.label)} <span class="x">✕</span></button>`).join("")}</div>
      ${refine.length ? `<div class="dx-refine"><span class="muted small">To narrow it down, do any of these also apply?</span><div>${refine.map((s) => `<button class="chip ghost" data-add="${s.id}">+ ${h(s.group === "Tongue" ? "Tongue: " : s.group === "Pulse" ? "Pulse: " : "")}${h(s.label)}</button>`).join("")}</div></div>` : ""}</div>

    <div class="card"><h3>Likely patterns <span class="muted small">${ranked.length} match</span></h3>
      ${top.length ? top.map((r, i) => `<div class="pat ${i === 0 ? "lead" : ""}">
        <div class="row"><a href="#/library/patterns/${r.p.id}"><b>${h(r.p.name)}</b></a><span class="muted small">${h(r.p.organ)} · ${h(r.p.category)}</span><span class="grow"></span><span class="small"><b>${r.matched.length}</b> of ${selected.length} findings</span></div>
        <div class="meter" title="${r.pct}% of selected findings match"><i style="width:${Math.min(100, r.pct)}%"></i></div>
        <div class="small"><span class="muted">Principle:</span> ${h(r.p.principle)}</div>
        <div class="small muted">Matches: ${r.matched.map((m) => h(m.label)).join(", ")}</div>
        <details class="small"><summary>Signs, tongue &amp; pulse</summary><div>${h(r.p.signs)}</div><div><b>Tongue:</b> ${h(r.p.tongue)} · <b>Pulse:</b> ${h(r.p.pulse)}</div></details>
      </div>`).join("") : `<div class="empty">No pattern matches these findings yet. Try adding tongue and pulse signs.</div>`}
    </div>

    <div class="grid g2">
      <div class="card"><h3>Suggested points <span class="muted small">click to include in plan</span></h3>
        <div>${points.map((p) => `<span class="pt ${DX.chosenPoints.has(p.code) ? "on" : ""} ${dxFlag(p.cautions)}" data-pt="${h(p.code)}" title="${h(p.pinyin + " · " + p.english + "\n" + (p.indications || "") + (p.cautions ? "\n⚠ " + p.cautions : ""))}">
          <b>${h(p.code)}</b> ${h(p.pinyin)} ${badge(p.cautions)}<a href="#/library/points/${p.id}" class="go" title="Open in library">↗</a></span>`).join("") || '<span class="muted">None</span>'}</div>
        ${extra.length ? `<div class="small muted" style="margin-top:10px">Also indicated for these symptoms:</div><div>${extra.map((p) => `<span class="pt ${DX.chosenPoints.has(p.code) ? "on" : ""} ${dxFlag(p.cautions)}" data-pt="${h(p.code)}" title="${h(p.pinyin + " · " + p.english + "\n" + (p.indications || ""))}"><b>${h(p.code)}</b> ${h(p.pinyin)} ${badge(p.cautions)}<a href="#/library/points/${p.id}" class="go">↗</a></span>`).join("")}</div>` : ""}
      </div>
      <div class="card"><h3>Formulas <span class="muted small">choose one for the plan</span></h3>
        ${formulas.map((f) => { const c = formulaCautions(f); return `<label class="frm ${dxFlag(c)}"><input type="radio" name="dxf" value="${f.id}" ${DX.formula === f ? "checked" : ""}>
          <span><a href="#/library/formulas/${f.id}"><b>${h(f.pinyin)}</b></a> <span class="hanzi">${h(f.hanzi || "")}</span> ${badge(c)}<br><span class="small muted">${h(f.actions)}</span><br>
          <span class="small">${JSON.parse(f.ingredients || "[]").map(([n]) => { const hb = LIB.herbByName[n.toLowerCase()]; return hb ? `<a href="#/library/herbs/${hb.id}">${h(n)}</a>` : h(n); }).join(", ")}</span></span></label>`; }).join("") || '<span class="muted">None linked</span>'}
        <label class="frm"><input type="radio" name="dxf" value="" ${DX.formula === false ? "checked" : ""}><span class="muted">No formula</span></label>
      </div>
    </div>

    <div class="card"><h3>Relevant herbs</h3>
      <div class="herbs">${herbs.map((hb) => `<a class="herb ${dxFlag(hb.cautions)}" href="#/library/herbs/${hb.id}" title="${h((hb.actions || "") + (hb.cautions ? "\n⚠ " + hb.cautions : ""))}">
        <b>${h(hb.pinyin)}</b> <span class="hanzi">${h(hb.hanzi || "")}</span> ${badge(hb.cautions)}<small>${h(hb.category)} · ${h(hb.nature)}</small></a>`).join("")}</div></div>

    <div class="card dx-plan"><div class="row"><div class="grow"><b>Treatment plan:</b> ${[...DX.chosenPoints].map(h).join(", ") || "no points"}${DX.formula ? ` · ${h(DX.formula.pinyin)}` : ""}</div>
      <button class="btn primary" id="dx-use">${DX.project ? "Add to this patient's treatments" : "Use in a treatment"}</button></div>
      <div class="disclaimer" style="margin-top:8px">Decision support only. Pattern matching is keyword based; confirm the diagnosis and every point and herb with your own assessment.</div></div>`;

  $$("[data-x]", out).forEach((b) => b.onclick = () => toggle(b.dataset.x));
  $$("[data-add]", out).forEach((b) => b.onclick = () => toggle(b.dataset.add));
  $$(".pt", out).forEach((el) => el.onclick = (e) => {
    if (e.target.closest(".go")) return;
    const c = el.dataset.pt; DX.chosenPoints.has(c) ? DX.chosenPoints.delete(c) : DX.chosenPoints.add(c);
    el.classList.toggle("on"); $(".dx-plan .grow", out).innerHTML = `<b>Treatment plan:</b> ${[...DX.chosenPoints].map(h).join(", ") || "no points"}${DX.formula ? ` · ${h(DX.formula.pinyin)}` : ""}`;
  });
  $$("input[name=dxf]", out).forEach((r) => r.onchange = () => { DX.formula = r.value ? formulas.find((f) => String(f.id) === r.value) : false; dxRender(); });
  $("#dx-use").onclick = () => dxUse(top[0], selected);
}

function formulaCautions(f) {
  const parts = [f.cautions || ""];
  JSON.parse(f.ingredients || "[]").forEach(([n]) => { const hb = LIB.herbByName[n.toLowerCase()]; if (hb && hb.cautions) parts.push(`${hb.pinyin}: ${hb.cautions}`); });
  return parts.filter(Boolean).join(" | ");
}

async function dxUse(lead, selected) {
  const t = selected.filter((s) => s.field === "tongue").map((s) => s.label).join(", ");
  const p = selected.filter((s) => s.field === "pulse").map((s) => s.label).join(", ");
  const symptoms = selected.filter((s) => s.field === "signs").map((s) => s.label).join(", ");
  const entry = { kind: "treatment", chief_complaint: symptoms, tongue: t, pulse: p,
    diagnosis: lead ? lead.p.name : "", points: [...DX.chosenPoints].join(", "), herbs: DX.formula ? DX.formula.pinyin : "",
    next_steps: lead ? `Treatment principle: ${lead.p.principle}` : "" };
  const go = (pid, patterns) => {
    PENDING_ENTRY = entry;
    if (lead && patterns !== undefined) {
      const ids = (patterns || "").split(",").filter(Boolean);
      if (!ids.includes(String(lead.p.id))) api(`projects/${pid}`, { method: "PUT", body: { pattern_ids: [...ids, lead.p.id].join(",") } });
    }
    location.hash = `#/projects/${pid}/log`;
  };
  if (DX.project) { const pr = await api(`projects/${DX.project.id}`); return go(pr.id, pr.pattern_ids); }
  const cases = (await api("projects?kind=patient_case")).filter((x) => !["done", "cancelled"].includes(x.status));
  openModal({
    title: "Add to which patient case?", saveLabel: "Continue",
    fields: [{ k: "pid", label: "Patient case", type: "select", full: true, opts: [["new", "+ Start a new patient case"], ...cases.map((c) => [c.id, `${c.title}${c.client_name ? " · " + c.client_name : ""}`])] }],
    values: { pid: cases[0] ? cases[0].id : "new" },
    onSave: async (v) => {
      if (v.pid === "new") {
        const pr = await api("projects", { method: "POST", body: { title: `New case - ${lead ? lead.p.name : "assessment"}`, kind: "patient_case", status: "planned", start_date: today(), pattern_ids: lead ? String(lead.p.id) : "" } });
        PENDING_ENTRY = entry; location.hash = `#/projects/${pr.id}/log`; toast("Case created: edit it to link the patient");
      } else {
        const pr = cases.find((c) => String(c.id) === String(v.pid)); go(pr.id, pr.pattern_ids);
      }
    },
  });
}
