/* Library media: calligraphy panels, herb photos (Wikimedia Commons, cached locally),
   your own uploaded photos, and point diagrams (pointmap.js). */

function calligraphy(hanzi, pinyin, english) {
  if (!hanzi) return "";
  const chars = [...hanzi.replace(/\s+/g, "")];
  return `<figure class="callig" title="Click to copy the characters" data-copy="${h(hanzi)}">
    <div class="callig-chars ${chars.length > 5 ? "long" : ""}" lang="zh-Hans">${chars.map((c) => `<span>${h(c)}</span>`).join("")}</div>
    <figcaption><b>${h(pinyin || "")}</b>${english ? `<span>${h(english)}</span>` : ""}</figcaption>
    <span class="callig-seal" aria-hidden="true">${h(chars[0])}</span></figure>`;
}

/* A photo block. kind = herbs | points | formulas | patterns.
   For herbs we ask the server to fetch a free-licensed photo the first time (fetch=1). */
function photoBlock(kind, item, { fetch = false, placeholder = "", compact = false } = {}) {
  const src = `/api/images/${kind}/${item.id}${fetch ? "?fetch=1" : ""}`;
  return `<figure class="photo ${compact ? "compact" : ""}" data-kind="${kind}" data-id="${item.id}">
    <div class="photo-frame">
      <img alt="${h(item.pinyin || item.name || item.code || "")}" src="${src}" decoding="async">
      <div class="photo-ph">${placeholder || `<span class="muted small">No photo yet</span>`}</div>
      <div class="photo-loading"><span></span></div>
    </div>
    <figcaption class="credit"></figcaption>
    <div class="photo-tools no-print">
      <label class="btn sm">${compact ? "Add your photo" : "Upload your own photo"}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden></label>
      <button class="btn sm ghost" data-rm hidden>Remove my photo</button>
      ${kind === "herbs" ? `<button class="btn sm ghost" data-retry hidden>Find photo online</button>` : ""}
    </div></figure>`;
}

async function wireMedia(root) {
  $$(".callig", root).forEach((el) => el.onclick = () => {
    try { navigator.clipboard.writeText(el.dataset.copy); toast(`Copied ${el.dataset.copy}`); } catch (e) {}
  });
  for (const fig of $$(".photo", root)) {
    const kind = fig.dataset.kind, id = fig.dataset.id;
    const img = $("img", fig), credit = $(".credit", fig), rm = $("[data-rm]", fig), retry = $("[data-retry]", fig);
    const loadMeta = async () => {
      const m = await fetch(`/api/images/${kind}/${id}/meta`).then((r) => r.json()).catch(() => ({}));
      rm.hidden = !m.has_user;
      if (retry) retry.hidden = m.has_user || m.has_wm;
      if (m.has_user) credit.innerHTML = `Your photo`;
      else if (m.has_wm && m.artist !== undefined) {
        credit.innerHTML = `Photo: ${h(m.artist)}${m.license ? ` · ${m.license_url ? `<a href="${h(m.license_url)}" target="_blank" rel="noopener">${h(m.license)}</a>` : h(m.license)}` : ""} · <a href="${h(m.file_url || "#")}" target="_blank" rel="noopener">Wikimedia Commons</a>${m.article ? ` <span class="muted">(${h(m.article)})</span>` : ""}`;
      } else credit.innerHTML = "";
    };
    fig.classList.add("loading");
    img.onload = () => { fig.classList.remove("loading", "empty"); fig.classList.add("loaded"); loadMeta(); };
    img.onerror = () => { fig.classList.remove("loading", "loaded"); fig.classList.add("empty"); loadMeta(); };
    if (img.complete && img.naturalWidth) img.onload();
    $("input[type=file]", fig).onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      if (file.size > 10e6) return toast("Please choose an image under 10 MB");
      const data = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(file); });
      await api(`images/${kind}/${id}`, { method: "POST", body: { data, name: file.name } });
      img.src = `/api/images/${kind}/${id}?t=${Date.now()}`; toast("Photo saved");
    };
    rm.onclick = async () => {
      await api(`images/${kind}/${id}?which=user`, { method: "DELETE" });
      img.src = `/api/images/${kind}/${id}?t=${Date.now()}`;
    };
    if (retry) retry.onclick = () => { fig.classList.add("loading"); img.src = `/api/images/${kind}/${id}?fetch=1&retry=1&t=${Date.now()}`; };
  }
}

/* Settings helper: download every herb photo so the library works offline */
async function downloadAllHerbPhotos(btn, out) {
  const herbs = (await lib()).herbs;
  let done = 0, found = 0, failed = 0, stop = false;
  btn.disabled = true;
  const queue = herbs.slice();
  const worker = async () => {
    while (queue.length && !stop) {
      const hb = queue.shift();
      const r = await fetch(`/api/images/herbs/${hb.id}?fetch=1`, { method: "GET" }).catch(() => null);
      if (r && r.ok) found++; else if (r && r.status === 504) { failed++; if (failed > 5) stop = true; }
      done++;
      out.innerHTML = `<div class="bar"><i style="width:${(100 * done / herbs.length).toFixed(1)}%"></i></div>
        <div class="small muted">${done} of ${herbs.length} checked · ${found} photos saved${failed ? ` · ${failed} could not connect` : ""}</div>`;
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  btn.disabled = false;
  out.insertAdjacentHTML("beforeend", stop
    ? `<div class="small warn">Stopped: Wikimedia could not be reached. Check your internet connection and try again.</div>`
    : `<div class="small">Done. Photos are stored in your data folder and work offline.</div>`);
}
