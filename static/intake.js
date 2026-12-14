/* Intake form definitions + renderer. Also loaded by the main app for labels. */
const INTAKE_FORMS = {
  patient: {
    title: "New patient intake",
    blurb: "Please complete this before your first visit. Everything you share stays on this practice's computer.",
    sections: [
      { title: "About you", fields: [
        { k: "name", label: "Full name", type: "text", req: true },
        { k: "dob", label: "Date of birth", type: "date" },
        { k: "sex", label: "Sex", type: "select", opts: ["", "Female", "Male", "Intersex", "Prefer not to say"] },
        { k: "pronouns", label: "Pronouns", type: "text" },
        { k: "email", label: "Email", type: "email" },
        { k: "phone", label: "Phone", type: "tel" },
        { k: "address", label: "Address", type: "text", full: true },
        { k: "emergency_contact", label: "Emergency contact (name & phone)", type: "text", full: true },
      ]},
      { title: "Main concern", fields: [
        { k: "chief_complaint", label: "What brings you in?", type: "textarea", req: true, full: true },
        { k: "duration", label: "How long has this been going on?", type: "text" },
        { k: "onset", label: "How did it start?", type: "select", opts: ["", "Suddenly", "Gradually", "After an injury", "After illness", "Not sure"] },
        { k: "severity", label: "Severity right now (0 = none, 10 = worst)", type: "scale", full: true },
        { k: "better_worse", label: "What makes it better or worse?", type: "textarea", full: true },
        { k: "goals", label: "What would you like to get from treatment?", type: "textarea", full: true },
        { k: "urgency_level", label: "How soon do you need to be seen?", type: "select", opts: ["normal", "high", "urgent", "low"] },
      ]},
      { title: "Health history & safety", fields: [
        { k: "medical_history", label: "Diagnosed conditions, surgeries, hospitalizations", type: "textarea", full: true },
        { k: "medications", label: "Current medications and supplements (including herbs)", type: "textarea", full: true },
        { k: "allergies", label: "Allergies", type: "text", full: true },
        { k: "safety_flags", label: "Do any of these apply?", type: "checks", full: true, opts: [
          "Pregnant or possibly pregnant", "Trying to conceive", "Breastfeeding", "Pacemaker or implanted device",
          "Blood thinners / anticoagulants", "Bleeding or clotting disorder", "Diabetes", "Epilepsy / seizures",
          "Hepatitis or HIV", "Cancer (current or past)", "Recent surgery", "Fainting with needles or blood draws"] },
        { k: "previous_acupuncture", label: "Have you had acupuncture before?", type: "radio", opts: ["Yes", "No"] },
        { k: "needle_comfort", label: "Comfort with needles", type: "radio", opts: ["Comfortable", "A bit nervous", "Very nervous"] },
      ]},
      { title: "Ten questions (general wellbeing)", fields: [
        { k: "temperature", label: "Do you tend to feel", type: "radio", opts: ["Cold", "Hot", "Alternating", "Neither"] },
        { k: "sweating", label: "Sweating", type: "checks", opts: ["Normal", "Easily / spontaneous", "Night sweats", "Rarely sweat"] },
        { k: "energy", label: "Energy level (0 = exhausted, 10 = great)", type: "scale", full: true },
        { k: "sleep", label: "Sleep", type: "checks", full: true, opts: ["Sleep well", "Hard to fall asleep", "Wake often", "Wake early", "Vivid dreams", "Unrefreshed"] },
        { k: "appetite", label: "Appetite & digestion", type: "checks", full: true, opts: ["Good", "Poor appetite", "Always hungry", "Bloating", "Reflux / heartburn", "Nausea", "Food cravings"] },
        { k: "thirst", label: "Thirst", type: "radio", opts: ["Normal", "Often thirsty", "Rarely thirsty", "Prefer warm drinks", "Prefer cold drinks"] },
        { k: "bowels", label: "Bowel movements", type: "checks", opts: ["Regular", "Constipated", "Loose", "Alternating", "Urgent"] },
        { k: "urination", label: "Urination", type: "checks", opts: ["Normal", "Frequent", "At night", "Urgent", "Burning", "Dark"] },
        { k: "head_body", label: "Head, body & pain", type: "textarea", full: true, hint: "Headaches, dizziness, pain locations, numbness..." },
        { k: "emotions", label: "Emotional wellbeing", type: "checks", full: true, opts: ["Generally calm", "Stressed", "Irritable", "Anxious", "Low mood", "Worry / overthinking", "Grief"] },
        { k: "menstrual", label: "Menstrual / reproductive health (if applicable)", type: "textarea", full: true, hint: "Cycle length, flow, pain, clots, PMS, menopause symptoms..." },
        { k: "lifestyle", label: "Diet, exercise, alcohol, caffeine, smoking", type: "textarea", full: true },
      ]},
      { title: "Consent", fields: [
        { k: "consent", label: "I understand acupuncture and herbal medicine carry small risks (bruising, soreness, rarely fainting or infection), that this practitioner will discuss them with me, and that this information is accurate to the best of my knowledge.", type: "checkbox", req: true, full: true },
      ]},
    ],
  },
  client_request: {
    title: "Project request",
    blurb: "Tell us about the workshop, collaboration, consulting or other project you have in mind.",
    sections: [
      { title: "Contact", fields: [
        { k: "name", label: "Your name", type: "text", req: true },
        { k: "organization", label: "Organization", type: "text" },
        { k: "email", label: "Email", type: "email", req: true },
        { k: "phone", label: "Phone", type: "tel" },
      ]},
      { title: "The project", fields: [
        { k: "project_title", label: "Project name", type: "text", full: true },
        { k: "request_type", label: "Type", type: "select", opts: ["", "Workshop / class", "Speaking", "Corporate wellness", "Consulting", "Research collaboration", "Retreat / event", "Product / formulation", "Other"] },
        { k: "audience", label: "Who is it for? (size, audience)", type: "text" },
        { k: "request_summary", label: "Describe what you need", type: "textarea", req: true, full: true },
        { k: "goals", label: "What does success look like?", type: "textarea", full: true },
        { k: "deadline", label: "Target date", type: "date" },
        { k: "budget", label: "Budget", type: "text" },
        { k: "location", label: "Location / online", type: "text" },
        { k: "urgency_level", label: "Priority", type: "select", opts: ["normal", "high", "urgent", "low"] },
        { k: "referral", label: "How did you hear about us?", type: "text", full: true },
      ]},
    ],
  },
  practice: {
    title: "Practice project idea",
    blurb: "Internal: capture an idea or need for the practice (marketing, operations, research, facility...).",
    sections: [
      { title: "Idea", fields: [
        { k: "name", label: "Submitted by", type: "text", req: true },
        { k: "project_title", label: "Project name", type: "text", req: true },
        { k: "category", label: "Area", type: "select", opts: ["", "Marketing", "Operations", "Clinical protocols", "Research / case study", "Education / CE", "Facility / equipment", "Finance", "Inventory / herbal pharmacy", "Other"] },
        { k: "urgency_level", label: "Priority", type: "select", opts: ["normal", "high", "urgent", "low"] },
        { k: "idea_summary", label: "What and why", type: "textarea", req: true, full: true },
        { k: "goals", label: "Expected outcome", type: "textarea", full: true },
        { k: "deadline", label: "Target date", type: "date" },
        { k: "budget", label: "Estimated cost", type: "text" },
      ]},
    ],
  },
};

function intakeLabel(kind, key) {
  const f = INTAKE_FORMS[kind];
  if (f) for (const s of f.sections) for (const x of s.fields) if (x.k === key) return x.label;
  return key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

function escHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function renderIntakeField(f) {
  const req = f.req ? " required" : "";
  const cls = f.full ? "full" : "";
  const hint = f.hint ? ` <span class="hint">${escHtml(f.hint)}</span>` : "";
  const lab = `${escHtml(f.label)}${f.req ? " *" : ""}${hint}`;
  switch (f.type) {
    case "textarea":
      return `<label class="${cls}">${lab}<textarea name="${f.k}"${req}></textarea></label>`;
    case "select":
      return `<label class="${cls}">${lab}<select name="${f.k}"${req}>${f.opts.map((o) => `<option value="${escHtml(o)}">${escHtml(o || "Choose...")}</option>`).join("")}</select></label>`;
    case "radio":
      return `<label class="${cls}">${lab}<div class="opts">${f.opts.map((o) => `<label><input type="radio" name="${f.k}" value="${escHtml(o)}"> ${escHtml(o)}</label>`).join("")}</div></label>`;
    case "checks":
      return `<label class="${cls}">${lab}<div class="opts">${f.opts.map((o) => `<label><input type="checkbox" name="${f.k}" value="${escHtml(o)}"> ${escHtml(o)}</label>`).join("")}</div></label>`;
    case "scale":
      return `<label class="${cls}">${lab}<div class="scale">${[...Array(11).keys()].map((n) => `<label><input type="radio" name="${f.k}" value="${n}">${n}</label>`).join("")}</div></label>`;
    case "checkbox":
      return `<label class="${cls}" style="flex-direction:row;gap:10px;font-weight:400;color:var(--ink)"><input type="checkbox" name="${f.k}" value="yes"${req} style="margin-top:3px"> <span>${escHtml(f.label)}</span></label>`;
    default:
      return `<label class="${cls}">${lab}<input type="${f.type}" name="${f.k}"${req}></label>`;
  }
}

function collectIntake(form, def) {
  const out = {};
  for (const s of def.sections) for (const f of s.fields) {
    if (f.type === "checks") {
      out[f.k] = [...form.querySelectorAll(`input[name="${f.k}"]:checked`)].map((i) => i.value).join(", ");
    } else if (f.type === "radio" || f.type === "scale") {
      const c = form.querySelector(`input[name="${f.k}"]:checked`);
      out[f.k] = c ? c.value : "";
    } else if (f.type === "checkbox") {
      out[f.k] = form.querySelector(`input[name="${f.k}"]`).checked ? "yes" : "";
    } else {
      out[f.k] = form.elements[f.k].value.trim();
    }
  }
  return out;
}

async function bootIntakePage() {
  const root = document.getElementById("intake-root");
  if (!root) return;
  let info = {};
  try { info = await (await fetch("/api/public/info")).json(); } catch (e) {}
  const practice = info.practice_name || "";
  const kind = new URLSearchParams(location.search).get("kind");
  const head = `<div class="masthead"><div class="seal">医</div><h1>${escHtml(practice || "Intake")}</h1>`;
  if (!INTAKE_FORMS[kind]) {
    root.innerHTML = `${head}<p class="muted">Choose the form that fits.</p></div>
      <div class="intake-choices">
        <a href="?kind=patient"><b>New patient</b><div class="muted">Health history before your first treatment.</div></a>
        <a href="?kind=client_request"><b>Project request</b><div class="muted">Workshops, collaborations, consulting and other work.</div></a>
        <a href="?kind=practice"><b>Practice project idea</b><div class="muted">Staff only: propose something for the practice.</div></a>
      </div>`;
    return;
  }
  const def = INTAKE_FORMS[kind];
  root.innerHTML = `${head}<h2 style="font-weight:500">${escHtml(def.title)}</h2><p class="muted">${escHtml(def.blurb)}</p></div>
    <form id="f">${def.sections.map((s) => `<fieldset><legend>${escHtml(s.title)}</legend><div class="form">${s.fields.map(renderIntakeField).join("")}</div></fieldset>`).join("")}
    <div class="row"><a class="btn ghost" href="?">Back</a><span class="grow"></span><button class="btn primary" type="submit">Submit</button></div></form>`;
  const form = document.getElementById("f");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const answers = collectIntake(form, def);
    const btn = form.querySelector("button[type=submit]");
    btn.disabled = true; btn.textContent = "Sending...";
    const r = await fetch("/api/public/intake", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, answers }) });
    if (r.ok) {
      root.innerHTML = `${head}<h2 style="font-weight:500">Thank you, ${escHtml(answers.name.split(" ")[0])}.</h2>
        <p class="muted">Your form was received.</p><p><a class="btn" href="?">Fill in another form</a></p></div>`;
      window.scrollTo(0, 0);
    } else {
      const err = await r.json().catch(() => ({}));
      alert(err.error || "Something went wrong. Please try again.");
      btn.disabled = false; btn.textContent = "Submit";
    }
  });
}
document.addEventListener("DOMContentLoaded", bootIntakePage);
