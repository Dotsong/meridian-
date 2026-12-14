/* Motion and animated dashboard graphics.
   Everything here respects the Windows "show animations" setting (prefers-reduced-motion). */
const REDUCED = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- click ripple on every button-like control ---------- */
const RIPPLE_SEL = ".btn, .tile, .seg button, .theme-switch button, .chip, .pt, .tabs a, .nav a, .stat, .kcard, .intake-choices a";
document.addEventListener("pointerdown", (e) => {
  if (REDUCED() || e.button !== 0) return;
  const el = e.target.closest(RIPPLE_SEL);
  if (!el || el.disabled) return;
  const r = el.getBoundingClientRect();
  const size = Math.max(r.width, r.height) * 2.2;
  const dot = document.createElement("span");
  dot.className = "ripple";
  dot.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
  el.appendChild(dot);
  dot.addEventListener("animationend", () => dot.remove());
});

/* ---------- lightweight tooltip for anything with data-tip ---------- */
(function tooltips() {
  let tip;
  document.addEventListener("pointerover", (e) => {
    const el = e.target.closest("[data-tip]");
    if (!el) return;
    if (!tip) { tip = document.createElement("div"); tip.className = "tip"; document.body.appendChild(tip); }
    tip.innerHTML = el.dataset.tip;
    tip.classList.add("show");
    const move = (ev) => {
      const w = tip.offsetWidth, x = Math.min(ev.clientX + 14, innerWidth - w - 8);
      tip.style.transform = `translate(${x}px, ${ev.clientY - tip.offsetHeight - 12}px)`;
    };
    move(e);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", () => { tip.classList.remove("show"); el.removeEventListener("pointermove", move); }, { once: true });
  });
})();

/* ---------- count-up numbers ---------- */
function countUp(root) {
  $$("[data-count]", root).forEach((el, i) => {
    const target = +el.dataset.count;
    if (REDUCED() || !target) { el.textContent = target; return; }
    const dur = 700 + Math.min(target, 400), t0 = performance.now() + i * 60;
    const step = (t) => {
      const p = Math.min(1, Math.max(0, (t - t0) / dur));
      el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(step);
    };
    el.textContent = "0";
    requestAnimationFrame(step);
  });
}

/* ---------- Chinese organ clock (horary cycle) ---------- */
const ORGAN_CLOCK = [
  ["LU", "Lung", 3, "Metal"], ["LI", "Large Intestine", 5, "Metal"], ["ST", "Stomach", 7, "Earth"], ["SP", "Spleen", 9, "Earth"],
  ["HT", "Heart", 11, "Fire"], ["SI", "Small Intestine", 13, "Fire"], ["BL", "Bladder", 15, "Water"], ["KI", "Kidney", 17, "Water"],
  ["PC", "Pericardium", 19, "Fire"], ["SJ", "San Jiao", 21, "Fire"], ["GB", "Gallbladder", 23, "Wood"], ["LR", "Liver", 1, "Wood"],
];
const hourLabel = (hh) => { const x = ((hh % 24) + 24) % 24; return x === 0 ? "12 am" : x === 12 ? "12 pm" : x < 12 ? `${x} am` : `${x - 12} pm`; };
function arcPath(cx, cy, r0, r1, a0, a1) {
  const p = (r, a) => [cx + r * Math.sin(a * Math.PI / 180), cy - r * Math.cos(a * Math.PI / 180)];
  const [x0, y0] = p(r1, a0), [x1, y1] = p(r1, a1), [x2, y2] = p(r0, a1), [x3, y3] = p(r0, a0);
  return `M${x0} ${y0} A${r1} ${r1} 0 0 1 ${x1} ${y1} L${x2} ${y2} A${r0} ${r0} 0 0 0 ${x3} ${y3}Z`;
}
function organNow(date = new Date()) {
  const hf = date.getHours() + date.getMinutes() / 60;
  const idx = Math.floor((((hf - 3) % 24) + 24) % 24 / 2);
  return { hf, idx, organ: ORGAN_CLOCK[idx], opposite: ORGAN_CLOCK[(idx + 6) % 12] };
}
function organClockCard() {
  const { hf, idx, organ, opposite } = organNow();
  const segs = ORGAN_CLOCK.map(([code, name, start, el], i) => {
    const a0 = start * 15 + 0.8, a1 = start * 15 + 30 - 0.8, mid = start * 15 + 15;
    const lx = 100 + 76 * Math.sin(mid * Math.PI / 180), ly = 100 - 76 * Math.cos(mid * Math.PI / 180);
    return `<g class="oseg ${i === idx ? "now" : ""}" style="--i:${i}" data-tip="<b>${name}</b><br>${hourLabel(start)} - ${hourLabel(start + 2)} · ${el}">
      <path d="${arcPath(100, 100, 60, 92, a0, a1)}"/><text x="${lx}" y="${ly + 3.5}">${code}</text></g>`;
  }).join("");
  const ticks = [0, 6, 12, 18].map((hh) => {
    const a = hh * 15, x = 100 + 52 * Math.sin(a * Math.PI / 180), y = 100 - 52 * Math.cos(a * Math.PI / 180);
    return `<text class="tick" x="${x}" y="${y + 3}">${hourLabel(hh).replace(" ", "")}</text>`;
  }).join("");
  return `<div class="card viz-card clock-card"><h3>Organ clock <span class="muted small">qi flow by the hour</span></h3>
    <div class="clock-wrap"><svg class="organ-clock" viewBox="0 0 200 200" role="img" aria-label="Organ clock: ${organ[1]} time now">
      <circle class="face" cx="100" cy="100" r="96"/>${segs}${ticks}
      <g class="hand" style="--a:${hf * 15}deg"><line x1="100" y1="100" x2="100" y2="14"/><circle cx="100" cy="14" r="3.5"/></g>
      <circle class="hub" cx="100" cy="100" r="5"/>
    </svg>
    <div class="clock-info"><div class="muted small">Now</div><div class="clock-organ">${organ[1]}</div>
      <div class="small">${hourLabel(organ[2])} - ${hourLabel(organ[2] + 2)} · ${organ[3]}</div>
      <div class="small muted" style="margin-top:8px">Opposite (low ebb): ${opposite[1]}</div>
      <a class="small" href="#/library/points" data-meridian="${organ[1]}">${organ[1]} channel points →</a></div></div></div>`;
}

/* ---------- treatments per week (single series column chart) ---------- */
function weeklyCard(weekly) {
  if (!weekly || !weekly.length) return "";
  const W = 320, H = 150, padL = 22, padB = 22, padT = 16;
  const max = Math.max(4, ...weekly.map((w) => w.count));
  const step = Math.ceil(max / 4);
  const top = step * 4;
  const bw = (W - padL) / weekly.length;
  const y = (v) => H - padB - (v / top) * (H - padB - padT);
  const grid = [0, 1, 2, 3, 4].map((k) => `<line class="gl" x1="${padL}" x2="${W}" y1="${y(k * step)}" y2="${y(k * step)}"/><text class="yl" x="${padL - 5}" y="${y(k * step) + 3}">${k * step}</text>`).join("");
  const total = weekly.reduce((s, w) => s + w.count, 0);
  const peak = Math.max(...weekly.map((w) => w.count));
  const bars = weekly.map((w, i) => {
    const x = padL + i * bw + bw * 0.2, bwid = bw * 0.6, h = Math.max(0, y(0) - y(w.count));
    const d = new Date(w.week + "T00:00");
    const label = d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const cur = i === weekly.length - 1;
    const show = w.count && (cur || w.count === peak);
    return `<g class="col-g" data-tip="Week of ${label}<br><b>${w.count}</b> treatment${w.count === 1 ? "" : "s"}">
      <rect class="hit" x="${padL + i * bw}" y="${padT}" width="${bw}" height="${H - padB - padT}"/>
      ${h ? `<path class="bar ${cur ? "cur" : ""}" style="--i:${i}" d="M${x} ${y(0)} V${y(w.count) + Math.min(4, h)} Q${x} ${y(w.count)} ${x + Math.min(4, h)} ${y(w.count)} H${x + bwid - Math.min(4, h)} Q${x + bwid} ${y(w.count)} ${x + bwid} ${y(w.count) + Math.min(4, h)} V${y(0)} Z"/>` : ""}
      ${show ? `<text class="vl" x="${x + bwid / 2}" y="${y(w.count) - 5}">${w.count}</text>` : ""}
      ${i % 2 === weekly.length % 2 || cur ? `<text class="xl" x="${x + bwid / 2}" y="${H - 6}">${cur ? "This wk" : label}</text>` : ""}</g>`;
  }).join("");
  return `<div class="card viz-card"><h3>Treatments per week <span class="muted small">last 8 weeks · ${total} total</span></h3>
    <svg class="weekly" viewBox="0 0 ${W} ${H}" role="img" aria-label="Treatments per week">${grid}<line class="base" x1="${padL}" x2="${W}" y1="${y(0)}" y2="${y(0)}"/>${bars}</svg>
    <details class="small viz-table"><summary>Show as table</summary><table class="tbl"><tr><th>Week of</th><th>Treatments</th></tr>${weekly.map((w) => `<tr><td>${fmtDate(w.week)}</td><td>${w.count}</td></tr>`).join("")}</table></details></div>`;
}

/* ---------- projects by status + task completion ring ---------- */
function statusCard(d) {
  const sc = d.status_counts || {};
  const order = [["planned", "Planned"], ["active", "Active"], ["on_hold", "On hold"], ["done", "Done"]];
  const max = Math.max(1, ...order.map(([k]) => sc[k] || 0));
  const done = d.tasks_done || 0, total = d.tasks_total || 0;
  const pct = total ? done / total : 0;
  const C = 2 * Math.PI * 34;
  return `<div class="card viz-card"><h3>Projects &amp; tasks</h3>
    <div class="status-rows">${order.map(([k, t], i) => `<a class="srow" href="#/projects" data-tip="${t}: <b>${sc[k] || 0}</b> project${(sc[k] || 0) === 1 ? "" : "s"}">
      <span class="sl">${t}</span><span class="track"><i style="--w:${((sc[k] || 0) / max) * 100}%;--i:${i}"></i></span><b data-count="${sc[k] || 0}">${sc[k] || 0}</b></a>`).join("")}</div>
    <div class="ring-row"><svg class="ring" viewBox="0 0 84 84" role="img" aria-label="${Math.round(pct * 100)}% of tasks done">
      <circle class="ring-bg" cx="42" cy="42" r="34"/><circle class="ring-fg" cx="42" cy="42" r="34" style="--c:${C};--off:${C * (1 - pct)}" transform="rotate(-90 42 42)"/>
      <text x="42" y="47"><tspan data-count="${Math.round(pct * 100)}">${Math.round(pct * 100)}</tspan>%</text></svg>
      <div><b>${done}</b> of ${total} tasks done<div class="small muted">${total - done} still open${d.counts.overdue_tasks ? ` · <span class="warn">${d.counts.overdue_tasks} overdue</span>` : ""}</div></div></div></div>`;
}

let CLOCK_TIMER = null;
function startDashboardMotion(root) {
  countUp(root);
  clearInterval(CLOCK_TIMER);
  CLOCK_TIMER = setInterval(() => {
    const card = $(".clock-card", root);
    if (!card || !document.body.contains(card)) { clearInterval(CLOCK_TIMER); return; }
    const fresh = document.createElement("div"); fresh.innerHTML = organClockCard();
    const nc = fresh.firstElementChild; nc.classList.add("no-intro");
    card.replaceWith(nc);
  }, 60000);
}

/* Organ clock link: open the point library filtered to the current channel */
document.addEventListener("click", (e) => {
  const m = e.target.closest("[data-meridian]");
  if (m) { lastLibType = "points"; LS.q = ""; LS.f = m.dataset.meridian; }
});
