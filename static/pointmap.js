/* Acupuncture point locator diagrams.
   Coordinates are on the body figure from diagnose.js (viewBox 0 0 200 430, midline x=100).
   F = front view, B = back view. Bilateral points are drawn on the figure's right-hand side
   (x > 100). Positions follow standard landmarks and cun proportions but are SCHEMATIC:
   the written location is always the authority. */

const PM = { coords: {} };
(function buildCoords() {
  const put = (ch, list, view) => list.forEach(([n, x, y, v]) => { PM.coords[`${ch}-${n}`] = { x, y, v: v || view }; });
  // Linear interpolation between anchors: [[n, x, y], ...] (same view)
  const lerp = (ch, anchors, view) => {
    for (let i = 0; i < anchors.length - 1; i++) {
      const [n0, x0, y0, v0] = anchors[i], [n1, x1, y1] = anchors[i + 1];
      for (let n = n0; n < n1; n++) {
        const t = (n - n0) / (n1 - n0);
        PM.coords[`${ch}-${n}`] = { x: +(x0 + (x1 - x0) * t).toFixed(1), y: +(y0 + (y1 - y0) * t).toFixed(1), v: v0 || view };
      }
    }
    const [nl, xl, yl, vl] = anchors[anchors.length - 1];
    PM.coords[`${ch}-${nl}`] = { x: xl, y: yl, v: vl || view };
  };
  // vertebra levels on the back view (lower border of the spinous process)
  const V = { C7: 83, T1: 89, T2: 94.5, T3: 100, T4: 105.5, T5: 111, T6: 116.5, T7: 122, T9: 133, T10: 138.5, T11: 144, T12: 149.5,
              L1: 156, L2: 163, L3: 170, L4: 177, L5: 184, S1: 190, S2: 196, S3: 202, S4: 208 };
  // Lung (front)
  put("LU", [[1, 134, 97], [2, 133, 89], [3, 141, 118], [4, 143, 126], [5, 154, 151], [6, 159, 172], [7, 165, 190], [8, 166, 193], [9, 167, 197], [10, 171, 206], [11, 177.9, 218.3]], "F");
  // Large Intestine (back of arm, then front for neck and face)
  put("LI", [[1, 173.6, 227.6], [2, 174.1, 219.2], [3, 173.7, 214.8], [4, 171.8, 209.5], [5, 167, 196], [6, 165, 188], [7, 163, 180], [8, 161, 170], [9, 160, 165],
    [10, 159, 160], [11, 157, 150], [12, 158, 143], [13, 155, 130], [14, 152, 116], [15, 147, 95], [16, 136, 88],
    [17, 112, 74, "F"], [18, 110, 69, "F"], [19, 103, 46, "F"], [20, 106, 43, "F"]], "B");
  // Stomach (front)
  lerp("ST", [[1, 107, 34], [2, 107, 37], [3, 107, 42], [4, 105, 50], [5, 112, 57], [6, 114, 52], [7, 117, 40], [8, 114, 15], [9, 108, 70],
    [10, 108, 75], [11, 104, 80], [12, 118, 82], [13, 118, 88], [14, 118, 96], [15, 118, 103], [16, 118, 110], [17, 118, 118], [18, 118, 126],
    [19, 112, 140], [25, 112, 170], [30, 112, 212], [31, 122, 226], [32, 125, 262], [33, 125, 272], [34, 125, 278], [35, 123, 293], [36, 124, 306],
    [37, 124, 322], [38, 124, 334], [39, 124, 340]], "F");
  put("ST", [[40, 127, 334], [41, 118, 390], [42, 120, 398], [43, 122, 404], [44, 124, 410], [45, 125, 415]], "F");
  // Spleen (front)
  put("SP", [[1, 114, 413], [2, 113, 409], [3, 113, 404], [4, 112, 400], [5, 112, 392], [6, 110, 370], [7, 109, 352], [8, 108, 318], [9, 107, 302],
    [10, 108, 276], [11, 108, 240], [12, 111, 212], [13, 114, 206], [14, 124, 178], [15, 124, 170], [16, 124, 152], [17, 130, 126], [18, 130, 118],
    [19, 130, 110], [20, 130, 102], [21, 134, 132]], "F");
  // Heart (front, ulnar side of the arm)
  put("HT", [[1, 136, 113], [2, 141, 138], [3, 145, 152], [4, 155, 192], [5, 156, 194.5], [6, 157, 196.5], [7, 158, 199], [8, 162.4, 212.5], [9, 162.2, 225.2]], "F");
  // Small Intestine (back of arm and scapula, then front for face)
  put("SI", [[1, 160.2, 225.2], [2, 159.8, 219.6], [3, 159.2, 214], [4, 156, 204], [5, 156, 199], [6, 157, 194], [7, 152, 176], [8, 144, 151], [9, 134, 110],
    [10, 134, 100], [11, 120, 108], [12, 121, 95], [13, 113, 97], [14, 118, 87], [15, 112, 82],
    [16, 113, 70, "F"], [17, 113, 58, "F"], [18, 111, 44, "F"], [19, 118, 37, "F"]], "B");
  // Bladder (face and top of head front, then back)
  put("BL", [[1, 104, 30, "F"], [2, 105, 26, "F"], [3, 105, 16, "F"], [4, 108, 16, "F"], [5, 108, 13, "F"], [6, 108, 10, "F"], [7, 108, 7, "F"],
    [8, 108, 9], [9, 108, 24], [10, 108, 60],
    [11, 109, V.T1], [12, 109, V.T2], [13, 109, V.T3], [14, 109, V.T4], [15, 109, V.T5], [16, 109, V.T6], [17, 109, V.T7], [18, 109, V.T9],
    [19, 109, V.T10], [20, 109, V.T11], [21, 109, V.T12], [22, 109, V.L1], [23, 109, V.L2], [24, 109, V.L3], [25, 109, V.L4], [26, 109, V.L5],
    [27, 109, V.S1], [28, 109, V.S2], [29, 109, V.S3], [30, 109, V.S4], [31, 104, V.S1], [32, 104, V.S2], [33, 104, V.S3], [34, 104, V.S4],
    [35, 103, 219], [36, 118, 228], [37, 118, 258], [38, 123, 286], [39, 124, 291], [40, 118, 292],
    [41, 118, V.T2], [42, 118, V.T3], [43, 118, V.T4], [44, 118, V.T5], [45, 118, V.T6], [46, 118, V.T7], [47, 118, V.T9], [48, 118, V.T10],
    [49, 118, V.T11], [50, 118, V.T12], [51, 118, V.L1], [52, 118, V.L2], [53, 117, V.S2], [54, 117, V.S4],
    [55, 118, 304], [56, 118, 322], [57, 118, 338], [58, 122, 348], [59, 124, 372], [60, 126, 386], [61, 125, 396], [62, 128, 392],
    [63, 129, 398], [64, 131, 403], [65, 132, 407], [66, 133, 410], [67, 134, 414]], "B");
  // Kidney (front: sole, medial leg, abdomen 0.5 cun and chest 2 cun from the midline)
  put("KI", [[1, 121, 413], [2, 113, 400], [3, 111, 388], [4, 111, 392], [5, 111, 396], [6, 114, 394], [7, 110, 377], [8, 112, 377], [9, 109, 352],
    [10, 106, 294]], "F");
  lerp("KI", [[11, 103, 212], [16, 103, 170], [21, 103, 140]], "F");
  lerp("KI", [[22, 112, 126], [27, 112, 86]], "F");
  // Pericardium (front, middle of the arm)
  put("PC", [[1, 124, 118], [2, 139, 122], [3, 150, 152], [4, 156, 178], [5, 158, 186], [6, 159, 190], [7, 161, 198], [8, 166.6, 211.8], [9, 168.2, 230.4]], "F");
  // San Jiao (back of arm, shoulder, then around the ear on the front view)
  put("SJ", [[1, 163.6, 228], [2, 162.9, 217.6], [3, 163.4, 213], [4, 162, 198], [5, 160, 190], [6, 159, 186], [7, 157, 186], [8, 158, 182], [9, 155, 170],
    [10, 149, 146], [11, 148, 140], [12, 147, 128], [13, 146, 116], [14, 141, 94], [15, 124, 88], [16, 113, 62],
    [17, 119, 45, "F"], [18, 120, 41, "F"], [19, 120, 36, "F"], [20, 119, 24, "F"], [21, 119, 34, "F"], [22, 118, 30, "F"], [23, 113, 27, "F"]], "B");
  // Gallbladder (head, side of the body and lateral leg)
  put("GB", [[1, 113, 30, "F"], [2, 119, 39, "F"], [3, 118, 33, "F"], [4, 116, 19, "F"], [5, 117, 22, "F"], [6, 118, 25, "F"], [7, 119, 28, "F"],
    [8, 119, 20, "F"], [9, 114, 22, "B"], [10, 115, 30, "B"], [11, 115, 38, "B"], [12, 114, 46, "B"], [13, 112, 15, "F"], [14, 107, 22, "F"],
    [15, 107, 15, "F"], [16, 107, 11, "F"], [17, 107, 8, "F"], [18, 108, 12, "B"], [19, 109, 46, "B"], [20, 111, 54, "B"], [21, 128, 84, "B"],
    [22, 133, 114, "F"], [23, 131, 116, "F"], [24, 118, 140, "F"], [25, 132, 152, "F"], [26, 131, 170, "F"], [27, 129, 190, "F"], [28, 128, 195, "F"],
    [29, 134, 212, "F"], [30, 126, 216, "B"], [31, 135, 244, "F"], [32, 134, 254, "F"], [33, 130, 286, "F"], [34, 129, 304, "F"], [35, 128, 348, "F"],
    [36, 126, 352, "F"], [37, 125, 362, "F"], [38, 125, 368, "F"], [39, 124, 374, "F"], [40, 127, 393, "F"], [41, 130, 403, "F"], [42, 131, 406, "F"],
    [43, 131, 410, "F"], [44, 131, 414, "F"]]);
  // Liver (front)
  put("LR", [[1, 117, 414], [2, 118, 410], [3, 118, 402], [4, 114, 390], [5, 110, 362], [6, 110, 352], [7, 108, 304], [8, 106, 292], [9, 106, 262],
    [10, 107, 232], [11, 107, 226], [12, 110, 214], [13, 134, 150], [14, 118, 132]], "F");
  // Conception Vessel (front midline): pubis 212, umbilicus 170 (5 cun), xiphisternal 130 (8 cun)
  lerp("CV", [[1, 100, 221], [2, 100, 212], [8, 100, 170], [16, 100, 130]], "F");
  put("CV", [[17, 100, 112], [18, 100, 104], [19, 100, 96], [20, 100, 90], [21, 100, 86], [22, 100, 80], [23, 100, 70], [24, 100, 54]], "F");
  // Governing Vessel (back midline, then over the vertex to the face)
  put("GV", [[1, 100, 220], [2, 100, 214], [3, 100, V.L4], [4, 100, V.L2], [5, 100, V.L1], [6, 100, V.T11], [7, 100, V.T10], [8, 100, V.T9],
    [9, 100, V.T7], [10, 100, V.T6], [11, 100, V.T5], [12, 100, V.T3], [13, 100, V.T1], [14, 100, V.C7], [15, 100, 60], [16, 100, 55],
    [17, 100, 47], [18, 100, 37], [19, 100, 27], [20, 100, 8], [21, 100, 9, "F"], [22, 100, 12, "F"], [23, 100, 14, "F"], [24, 100, 16, "F"],
    [25, 100, 42, "F"], [26, 100, 46, "F"], [27, 100, 49, "F"], [28, 100, 51, "F"]], "B");
  // Extra points
  const ex = { "EX-HN-1": [104, 9, "F"], "EX-HN-3": [100, 26, "F"], "EX-HN-4": [108, 26, "F"], "EX-HN-5": [115, 28, "F"], "EX-HN-7": [109, 35, "F"],
    "EX-HN-8": [103, 38, "F"], "EX-HN-12": [99, 53, "F"], "EX-HN-13": [101, 53, "F"], "EX-HN-14": [116, 44, "B"], "EX-HN-15": [106, 68, "B"],
    "EX-CA-1": [118, 204, "F"], "EX-B-1": [104, 83, "B"], "EX-B-2": [103, 122, "B"], "EX-B-7": [121, 177, "B"], "EX-B-8": [100, 186, "B"],
    "EX-UE-2": [160, 182, "F"], "EX-UE-7": [166, 207, "B"], "EX-UE-8": [169.6, 213, "B"], "EX-UE-9": [170.2, 217.4, "B"], "EX-UE-10": [168.2, 225, "F"],
    "EX-UE-11": [168.2, 230.4, "F"], "EX-LE-2": [118, 281, "F"], "EX-LE-4": [114, 293, "F"], "EX-LE-6": [128, 314, "F"], "EX-LE-7": [124, 318, "F"],
    "EX-LE-10": [122, 411, "F"], "EX-LE-11": [122, 416, "F"], "ANMIAN": [116, 50, "B"] };
  for (const [c, [x, y, v]] of Object.entries(ex)) PM.coords[c] = { x, y, v };
})();

const pmKey = (code) => (code || "").toUpperCase().replace(/^ANMIAN$/, "ANMIAN");
function pmChannelOf(code) { return code.split("-")[0].toUpperCase(); }

function pmFigure(view) {
  return `<path class="pm-sil" d="${BODY_PATH}"/><g class="pm-guides">${view === "F" ? BODY_GUIDES_FRONT : BODY_GUIDES_BACK}</g>`;
}

// Channel line: consecutive points of one channel that sit on the same view
function pmChannelPath(ch, view) {
  const pts = Object.entries(PM.coords).filter(([c]) => c.startsWith(ch + "-"))
    .map(([c, p]) => ({ n: parseFloat(c.split("-").pop()), ...p })).sort((a, b) => a.n - b.n);
  let d = "", prev = null;
  for (const p of pts) {
    if (p.v !== view) { prev = null; continue; }
    d += prev && p.n - prev.n === 1 ? ` L${p.x} ${p.y}` : ` M${p.x} ${p.y}`;
    prev = p;
  }
  return d.trim();
}

/* Close-up diagram for a single point, plus a whole-body locator */
function pointDiagram(code) {
  const key = pmKey(code), p = PM.coords[key];
  if (!p) return "";
  const ch = pmChannelOf(key), isEx = ch === "EX" || ch === "ANMIAN";
  const W = p.y < 72 || p.y > 380 || p.x > 150 ? 54 : 84, H = W * 1.1;
  let x0 = Math.min(Math.max(p.x - W / 2, -8), 208 - W), y0 = Math.min(Math.max(p.y - H / 2, -4), 434 - H);
  const sc = W / 84; // label scale
  // Only the point's own channel is labelled; extra points show just themselves
  const inWin = (q) => q.x > x0 - 2 && q.x < x0 + W + 2 && q.y > y0 - 2 && q.y < y0 + H + 2;
  const neighbours = isEx ? [] : Object.entries(PM.coords).filter(([c, q]) => q.v === p.v && c !== key && c.startsWith(ch + "-") && inWin(q));
  const sameRow = [[key, p], ...neighbours];
  // label to the left when another point of the channel sits just to the right at the same height
  const leftOf = (q) => q.x < 100 || sameRow.some(([, o]) => o !== q && Math.abs(o.y - q.y) < 2.5 * sc && o.x > q.x && o.x - q.x < 14 * sc);
  const label = (c, q, main) => {
    const pt = LIB.pointByCode && LIB.pointByCode[c.replace("ANMIAN", "Anmian").toUpperCase()];
    const href = pt ? `#/library/points/${pt.id}` : null;
    const txt = c.replace("ANMIAN", "Anmian");
    const left = leftOf(q), lx = q.x + (left ? -3.2 : 3.2) * sc, anchor = left ? "end" : "start";
    const body = `<circle class="${main ? "pm-main" : "pm-dot"}" cx="${q.x}" cy="${q.y}" r="${(main ? 2.1 : 1.3) * sc}"/>
      <text class="${main ? "pm-lab main" : "pm-lab"}" x="${lx}" y="${q.y + 1.2 * sc}" text-anchor="${anchor}" style="font-size:${(main ? 4.6 : 3.6) * sc}px">${txt}</text>`;
    return main || !href ? `<g>${body}</g>` : `<a href="${href}" class="pm-link">${body}</a>`;
  };
  const chPath = isEx ? "" : pmChannelPath(ch, p.v);
  const zoom = `<svg class="pm-zoom" viewBox="${x0} ${y0} ${W} ${H}" role="img" aria-label="Location of ${code}">
    ${pmFigure(p.v)}
    ${chPath ? `<path class="pm-channel" d="${chPath}" style="stroke-width:${0.9 * sc}"/>` : ""}
    ${neighbours.map(([c, q]) => label(c, q, false)).join("")}
    <circle class="pm-pulse" cx="${p.x}" cy="${p.y}" r="${2.1 * sc}"/>
    ${label(key, p, true)}
  </svg>`;
  const mini = `<svg class="pm-mini" viewBox="-6 -2 212 436" role="img" aria-label="${p.v === "F" ? "Front" : "Back"} view">
    ${pmFigure(p.v)}${chPath ? `<path class="pm-channel faint" d="${chPath}"/>` : ""}
    <rect class="pm-frame" x="${x0}" y="${y0}" width="${W}" height="${H}" rx="3"/>
    <circle class="pm-main" cx="${p.x}" cy="${p.y}" r="3.2"/></svg>`;
  return `<figure class="pm-figure">${zoom}<div class="pm-side">${mini}<figcaption>${p.v === "F" ? "Front" : "Back"} view${isEx ? "" : ` · ${h(pmChannelName(ch))} channel`}</figcaption></div></figure>
    <div class="small muted pm-note">Schematic diagram: bilateral points are shown on one side. Always locate by the written description and palpation.</div>`;
}
function pmChannelName(ch) {
  return { LU: "Lung", LI: "Large Intestine", ST: "Stomach", SP: "Spleen", HT: "Heart", SI: "Small Intestine", BL: "Bladder", KI: "Kidney",
    PC: "Pericardium", SJ: "San Jiao", GB: "Gallbladder", LR: "Liver", CV: "Conception Vessel", GV: "Governing Vessel" }[ch] || ch;
}

/* Whole-body map (front and back) marking several points, e.g. for a pattern or treatment */
function pointsBodyMap(codes) {
  const pts = codes.map((c) => [c, PM.coords[pmKey(c)]]).filter(([, p]) => p);
  if (!pts.length) return "";
  const view = (v) => {
    const mine = pts.filter(([, p]) => p.v === v);
    return `<figure class="pm-body"><svg viewBox="-6 -2 212 436" role="img" aria-label="${v === "F" ? "Front" : "Back"} view with points">
      ${pmFigure(v)}
      ${mine.map(([c, p]) => {
        const pt = LIB.pointByCode && LIB.pointByCode[c.toUpperCase()];
        const right = p.x >= 100;
        const dot = `<circle class="pm-main" cx="${p.x}" cy="${p.y}" r="3.4"/><text class="pm-lab main" x="${p.x + (right ? 5.5 : -5.5)}" y="${p.y + 3}" text-anchor="${right ? "start" : "end"}" style="font-size:10px;stroke-width:2px">${h(c)}</text>`;
        return pt ? `<a href="#/library/points/${pt.id}" class="pm-link" data-tip="<b>${h(c)} ${h(pt.pinyin)}</b> ${h(pt.hanzi || "")}<br>${h(pt.english)}">${dot}</a>` : dot;
      }).join("")}
    </svg><figcaption>${v === "F" ? "Front" : "Back"}${mine.length ? "" : " (none)"}</figcaption></figure>`;
  };
  return `<div class="pm-bodies">${view("F")}${view("B")}</div>`;
}

/* ---------------- treatment points: animated body map on each treatment note + full-screen viewer ----------------
   Sides: on the front view the patient's left is the viewer's right; on the back view it's the viewer's left. */
function txPointDots(sel) {
  const out = [];
  sel.forEach(({ code, side }, i) => {
    const p = PM.coords[pmKey(code)];
    if (!p) return;
    const mid = Math.abs(p.x - 100) < 2.5;
    const hi = Math.max(p.x, 200 - p.x), lo = Math.min(p.x, 200 - p.x);
    const leftHigh = p.v === "F"; // where the patient's left side sits
    const xs = mid ? [p.x] : side === "L" ? [leftHigh ? hi : lo] : side === "R" ? [leftHigh ? lo : hi] : [hi, lo];
    xs.forEach((x, k) => out.push({ code, side, i, v: p.v, x, y: p.y, label: k === 0 }));
  });
  return out;
}
function txBodySvg(sel, v, { cur = -1, big = false } = {}) {
  const dots = txPointDots(sel).filter((d) => d.v === v);
  const chans = [...new Set(sel.map((s) => pmChannelOf(pmKey(s.code))).filter((c) => !["EX", "ANMIAN"].includes(c)))];
  const fs = big ? 9 : 10;
  return `<svg class="tx-svg" viewBox="-6 -2 212 436" role="img" aria-label="${v === "F" ? "Front" : "Back"} view with the points used">
    ${pmFigure(v)}
    ${chans.map((c) => { const d = pmChannelPath(c, v); return d ? `<path class="pm-channel tx-chan" pathLength="1" d="${d}"/>` : ""; }).join("")}
    <text class="tx-side" x="4" y="16">${v === "F" ? "R" : "L"}</text><text class="tx-side" x="196" y="16" text-anchor="end">${v === "F" ? "L" : "R"}</text>
    ${dots.map((d) => {
      const on = cur === d.i, dim = cur >= 0 && !on, right = d.x >= 100;
      return `<g class="tx-dot ${on ? "on" : ""} ${dim ? "dim" : ""}" data-pt="${d.i}" style="--i:${d.i}" tabindex="0" role="button" aria-label="${h(d.code)}">
        <circle class="pm-pulse" cx="${d.x}" cy="${d.y}" r="${on ? 4.2 : 3.2}"/>
        <circle class="pm-main" cx="${d.x}" cy="${d.y}" r="${on ? 4.6 : 3.4}"/>
        <circle class="tx-hit" cx="${d.x}" cy="${d.y}" r="9"/>
        ${d.label || on ? `<text class="pm-lab main" x="${d.x + (right ? 6 : -6)}" y="${d.y + 3}" text-anchor="${right ? "start" : "end"}" style="font-size:${on ? fs + 2 : fs}px;stroke-width:2.2px">${h(d.code)}</text>` : ""}</g>`;
    }).join("")}
  </svg>`;
}
function txBodies(sel, opts = {}) {
  const has = (v) => txPointDots(sel).some((d) => d.v === v);
  const views = ["F", "B"].filter(has);
  return `<div class="tx-bodies">${views.map((v) => `<figure class="tx-body">${txBodySvg(sel, v, opts)}<figcaption>${v === "F" ? "Front" : "Back"}</figcaption></figure>`).join("")}</div>`;
}
/* Shown inside a saved treatment note */
function treatmentPointsHtml(e) {
  const sel = parsePointSelection(e.points || "");
  if (!sel.some((s) => PM.coords[pmKey(s.code)])) return "";
  TXV.byEntry[e.id] = sel;
  return `<div class="tx-points" data-tx-entry="${e.id}">${txBodies(sel)}
    <div class="tx-points-bar no-print"><span class="small muted">Tap a point to see it up close.</span><button type="button" class="btn sm" data-tx-full>⛶ Full screen</button></div></div>`;
}
const TXV = { byEntry: {} };
document.addEventListener("click", (ev) => {
  const box = ev.target.closest("[data-tx-entry]");
  if (!box || ev.target.closest(".txv")) return;
  const sel = TXV.byEntry[box.dataset.txEntry];
  if (!sel) return;
  const dot = ev.target.closest("[data-pt]");
  if (dot) { ev.preventDefault(); openPointViewer(sel, +dot.dataset.pt, box.dataset.txEntry); }
  else if (ev.target.closest("[data-tx-full]")) openPointViewer(sel, -1, box.dataset.txEntry);
});
document.addEventListener("keydown", (ev) => {
  const dot = ev.target.closest && ev.target.closest("[data-tx-entry] [data-pt]");
  if (dot && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); dot.dispatchEvent(new MouseEvent("click", { bubbles: true })); }
});

/* Full-screen viewer for showing a patient their points. cur = -1 shows the whole-body overview. */
function openPointViewer(sel, cur = -1) {
  document.querySelector(".txv")?.remove();
  const el = document.createElement("div");
  el.className = "txv"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Treatment points");
  document.body.appendChild(el);
  let timer = null;
  const known = sel.map((s) => ({ ...s, pt: LIB.pointByCode && LIB.pointByCode[pmKey(s.code)] }));
  const render = () => {
    const s = known[cur];
    const detail = s ? `<div class="txv-detail">
        <div class="txv-head"><span class="txv-code">${h(s.code)}</span>${s.pt ? `<span class="txv-name"><b>${h(s.pt.pinyin)}</b> ${h(s.pt.english || "")}</span>` : ""}<span class="pill">${h(SIDE_LABEL[s.side] || "both sides")}</span></div>
        <div class="txv-media">${s.pt?.hanzi ? calligraphy(s.pt.hanzi, s.pt.pinyin, s.pt.english) : ""}${pointDiagram(s.code)}</div>
        ${s.pt ? `<dl class="kv txv-kv">${[["Location", s.pt.location], ["Actions", s.pt.actions], ["Needling", s.pt.needling], ["Cautions", s.pt.cautions]].filter(([, v]) => v).map(([k, v]) => `<dt>${k}</dt><dd>${nl(v)}</dd>`).join("")}</dl>` : `<p class="muted">This point isn't in your library yet.</p>`}
      </div>` : `<div class="txv-detail txv-intro"><h2>Today's points</h2><p class="muted">${known.length} point${known.length === 1 ? "" : "s"}. Tap one on the body or below to see where it is and what it does.</p>
        <div class="txv-list">${known.map((k, i) => `<button class="txv-li" data-go="${i}"><b>${h(k.code)}</b>${k.pt ? ` ${h(k.pt.pinyin)}<small>${h(k.pt.english || "")}</small>` : ""}</button>`).join("")}</div></div>`;
    el.innerHTML = `<div class="txv-top"><b>Treatment points</b><span class="grow"></span>
        <button class="btn sm" data-play>${timer ? "❚❚ Pause" : "▶ Play"}</button><button class="btn sm" data-ov ${cur < 0 ? "disabled" : ""}>Overview</button><button class="btn sm" data-x aria-label="Close">✕ Close</button></div>
      <div class="txv-main"><div class="txv-map">${txBodies(known, { cur, big: true })}</div>${detail}</div>
      <div class="txv-strip"><button class="btn ghost" data-prev aria-label="Previous point">‹</button>
        ${known.map((k, i) => `<button class="txv-chip ${i === cur ? "on" : ""}" data-go="${i}">${h(k.code)}${k.side !== "B" ? ` <small>${k.side}</small>` : ""}</button>`).join("")}
        <button class="btn ghost" data-next aria-label="Next point">›</button></div>`;
  };
  const go = (i) => { cur = (i + known.length) % known.length; render(); };
  const stop = () => { clearInterval(timer); timer = null; };
  const close = () => {
    stop(); el.remove(); document.removeEventListener("keydown", onKey); window.removeEventListener("hashchange", close);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
  const onKey = (ev) => {
    if (ev.key === "Escape") close();
    else if (ev.key === "ArrowRight") { stop(); go(cur + 1); }
    else if (ev.key === "ArrowLeft") { stop(); go(cur < 0 ? known.length - 1 : cur - 1); }
  };
  el.addEventListener("click", (ev) => {
    const t = ev.target;
    if (t.closest("[data-x]")) return close();
    if (t.closest("[data-play]")) { if (timer) stop(); else { timer = setInterval(() => go(cur + 1), 6000); go(cur + 1); } return render(); }
    if (t.closest("[data-ov]")) { stop(); cur = -1; return render(); }
    if (t.closest("[data-prev]")) { stop(); return go(cur < 0 ? known.length - 1 : cur - 1); }
    if (t.closest("[data-next]")) { stop(); return go(cur + 1); }
    const g = t.closest("[data-go],[data-pt]");
    if (g) { stop(); go(+(g.dataset.go ?? g.dataset.pt)); }
  });
  document.addEventListener("keydown", onKey);
  window.addEventListener("hashchange", close);
  render();
  if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
}
