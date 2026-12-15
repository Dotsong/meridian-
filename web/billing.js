/* MeridianDesk - billing (per-patient accounts, invoices, payments) and practice taxes.
   All money is stored as whole cents. Paid / overdue / upcoming are worked out here from
   invoices and payments, so the numbers always agree with each other. */

/* ---------------- money & dates ---------------- */
const money = (c, { sign = false } = {}) => {
  const v = Math.round(c || 0);
  const s = "$" + (Math.abs(v) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return v < 0 ? "-" + s : sign && v > 0 ? "+" + s : s;
};
const toCents = (s) => { const n = parseFloat(String(s ?? "").replace(/[^0-9.\-]/g, "")); return isNaN(n) ? 0 : Math.round(n * 100); };
const centsInput = (c) => (c || c === 0 ? (c / 100).toFixed(2) : "");
const isoAdd = (iso, days) => { const d = new Date((iso || today()) + "T12:00"); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); };
const isoAddMonths = (iso, m) => { const d = new Date((iso || today()) + "T12:00"); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + m); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return d.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((new Date(b + "T12:00") - new Date(a + "T12:00")) / 864e5);
const PAY_METHODS = [["card", "Card"], ["cash", "Cash"], ["check", "Check"], ["hsa_fsa", "HSA / FSA card"], ["insurance", "Insurance"], ["transfer", "Bank transfer"], ["other", "Other"]];
const payMethod = (m) => (PAY_METHODS.find(([k]) => k === m) || [m, m || ""])[1];
const BILL_STATE = { draft: "Draft", void: "Void", paid: "Paid", overdue: "Overdue", due: "Due", upcoming: "Upcoming", credit: "Credit" };
const billPill = (s) => `<span class="pill b-${s}">${BILL_STATE[s] || s}</span>`;
const csvCell = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function downloadCsv(name, rows) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n")], { type: "text/csv" }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ---------------- settings ---------------- */
function billingSettings(s) {
  const prices = String(s.billing_prices || "").split("\n").map((l) => l.split("|").map((x) => x.trim())).filter((r) => r[0])
    .map(([desc, price, tx, cpt]) => ({ desc, price_cents: toCents(price), taxable: /^(y|yes|true|1|taxable)$/i.test(tx || ""), cpt: (cpt || "").trim() }));
  return { prices, taxRate: parseFloat(s.sales_tax_rate) || 0, terms: parseInt(s.payment_terms, 10) || 0, prefix: (s.invoice_prefix || "INV").trim() || "INV",
    practice: s.practice_name || "", address: s.practice_address || "", phone: s.practice_phone || "", email: s.practice_email || "", footer: s.invoice_footer || "",
    provider: { name: s.provider_name || s.practitioner || "", cred: s.provider_credentials || "", npi: s.provider_npi || "", groupNpi: s.practice_npi || "", license: s.provider_license || "",
      taxId: s.provider_tax_id || safeJson(s.tax_profile, {}).ein || "", pos: s.place_of_service || "11" } };
}

/* ---------------- the ledger: who owes what ---------------- */
async function loadBilling(clientId) {
  const q = clientId ? `?client_id=${clientId}` : "";
  const [clients, accounts, invoices, payments, settings] = await Promise.all([
    clientId ? api(`clients/${clientId}`).then((c) => [c]) : api("clients"), api("billing_accounts" + q), api("invoices" + q + (q ? "&" : "?") + "limit=5000"),
    api("payments" + q + (q ? "&" : "?") + "limit=5000"), api("settings")]);
  return computeBilling({ clients, accounts, invoices, payments, settings });
}

function computeBilling({ clients, accounts, invoices, payments, settings }) {
  const T = today();
  const inv = invoices.map((i) => ({ ...i, items: safeJson(i.items, []), paid: 0, balance: 0 }));
  const live = inv.filter((i) => i.status !== "void" && i.status !== "draft");
  const byId = Object.fromEntries(inv.map((i) => [i.id, i]));
  // 1) payments aimed at an invoice  2) the rest goes to that patient's oldest open invoices
  const pool = {};
  const pays = payments.slice().sort((a, b) => (a.date || "").localeCompare(b.date || "") || a.id - b.id);
  for (const p of pays) {
    const target = p.invoice_id && byId[p.invoice_id];
    if (target && target.status !== "void" && target.status !== "draft") target.paid += p.amount_cents;
    else pool[p.client_id || 0] = (pool[p.client_id || 0] || 0) + p.amount_cents;
  }
  // overpayment on one invoice becomes account credit
  for (const i of live) if (i.paid > i.total_cents) { pool[i.client_id || 0] = (pool[i.client_id || 0] || 0) + i.paid - i.total_cents; i.paid = i.total_cents; }
  const byDue = live.slice().sort((a, b) => (a.due_date || a.date || "").localeCompare(b.due_date || b.date || "") || a.id - b.id);
  for (const i of byDue) {
    const k = i.client_id || 0, open = i.total_cents - i.paid;
    if (open > 0 && pool[k] > 0) { const use = Math.min(open, pool[k]); i.paid += use; pool[k] -= use; }
  }
  for (const i of inv) {
    i.balance = i.status === "void" || i.status === "draft" ? 0 : i.total_cents - i.paid;
    i.state = i.status === "void" ? "void" : i.status === "draft" ? "draft" : i.balance <= 0 ? "paid"
      : (i.due_date || i.date) > T ? "upcoming" : (i.due_date || i.date) < T ? "overdue" : "due";
    i.daysLate = i.state === "overdue" ? daysBetween(i.due_date || i.date, T) : 0;
  }
  // accounts: every patient/client with an account record or any billing activity
  const acctBy = Object.fromEntries(accounts.map((a) => [a.client_id, a]));
  const ids = new Set([...accounts.map((a) => a.client_id), ...inv.map((i) => i.client_id), ...payments.map((p) => p.client_id)].filter(Boolean));
  const clientBy = Object.fromEntries(clients.map((c) => [c.id, c]));
  const list = [...ids].map((cid) => {
    const mine = live.filter((i) => i.client_id === cid), pm = payments.filter((p) => p.client_id === cid);
    const billed = mine.reduce((s, i) => s + i.total_cents, 0), paid = pm.reduce((s, p) => s + p.amount_cents, 0);
    const acct = acctBy[cid] || null;
    const openInv = mine.filter((i) => i.balance > 0);
    const nextDue = openInv.filter((i) => i.state === "upcoming").sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
    const lastPay = pm.slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""))[0];
    const c = clientBy[cid] || { id: cid, name: (mine[0] || {}).bill_to || (pm[0] || {}).payer || "Deleted record" };
    return { client: c, account: acct, status: acct ? acct.status : "open", billed, paid, balance: billed - paid,
      overdue: openInv.filter((i) => i.state === "overdue").reduce((s, i) => s + i.balance, 0),
      due: openInv.filter((i) => i.state === "due" || i.state === "overdue").reduce((s, i) => s + i.balance, 0),
      upcoming: openInv.filter((i) => i.state === "upcoming").reduce((s, i) => s + i.balance, 0),
      nextDue, lastPay, opened: acct?.opened_on || (mine.map((i) => i.date).sort()[0]) || "" };
  }).sort((a, b) => b.balance - a.balance || a.client.name.localeCompare(b.client.name));
  const accountBy = Object.fromEntries(list.map((a) => [a.client.id, a]));
  inv.forEach((i) => { i.clientName = clientBy[i.client_id]?.name || i.bill_to || "—"; });
  const payList = payments.map((p) => ({ ...p, clientName: clientBy[p.client_id]?.name || p.payer || "—", invoice: byId[p.invoice_id] || null }));
  return { invoices: inv, payments: payList, accounts: list, accountBy, settings: billingSettings(settings || {}), rawSettings: settings || {}, clients };
}
function safeJson(s, d) { try { return JSON.parse(s || ""); } catch (e) { return d; } }

/* ---------------- billing home ---------------- */
const BS = { q: "" };
async function billingView(tab = "pending") {
  const B = await loadBilling();
  const T = today(), month = T.slice(0, 7), in30 = isoAdd(T, 30);
  const pending = B.invoices.filter((i) => i.state === "due" || i.state === "overdue").sort((a, b) => (a.due_date || "").localeCompare(b.due_date || ""));
  const upcoming = B.invoices.filter((i) => i.state === "upcoming").sort((a, b) => (a.due_date || "").localeCompare(b.due_date || ""));
  const open = B.accounts.filter((a) => a.status !== "closed"), closed = B.accounts.filter((a) => a.status === "closed");
  const sum = (arr, f = (x) => x.balance) => arr.reduce((s, x) => s + f(x), 0);
  const overdue = pending.filter((i) => i.state === "overdue");
  const collected = B.payments.filter((p) => (p.date || "").startsWith(month)).reduce((s, p) => s + p.amount_cents, 0);
  const tabs = [["pending", `Pending payments`, pending.length], ["upcoming", "Upcoming payments", upcoming.length], ["open", "Open accounts", open.length],
    ["closed", "Closed accounts", closed.length], ["payments", "Payments received", B.payments.length], ["invoices", "All invoices", B.invoices.length]];
  view().innerHTML = `<div class="page-head"><div><h1>Billing</h1><p>Patient accounts, invoices and payments.</p></div>
    <div class="row"><button class="btn" id="b-set">Billing settings</button><button class="btn" id="b-pay">Record payment</button><button class="btn primary" id="b-new">New invoice</button></div></div>
  <div class="stats">
    <a class="stat" href="#/billing/pending"><b>${money(sum(pending))}</b><span>Pending · ${pending.length} invoice${pending.length === 1 ? "" : "s"}</span></a>
    <a class="stat ${overdue.length ? "alert" : ""}" href="#/billing/pending"><b>${money(sum(overdue))}</b><span>Overdue · ${overdue.length}</span></a>
    <a class="stat" href="#/billing/upcoming"><b>${money(sum(upcoming.filter((i) => i.due_date <= in30)))}</b><span>Upcoming in 30 days</span></a>
    <a class="stat" href="#/billing/payments"><b>${money(collected)}</b><span>Collected this month</span></a>
    <a class="stat" href="#/billing/open"><b>${open.length}</b><span>Open accounts${closed.length ? ` · ${closed.length} closed` : ""}</span></a>
  </div>
  <div class="tabs">${tabs.map(([k, t, n]) => `<a href="#/billing/${k}" class="${tab === k ? "on" : ""}">${t} <span class="muted">${n}</span></a>`).join("")}</div>
  <div id="b-body"></div>`;
  const body = $("#b-body");
  const invTable = (rows, empty, { showPay = true } = {}) => rows.length ? `<table class="tbl t-inv"><thead><tr><th>Patient</th><th>Invoice</th><th>Issued</th><th>Due</th><th class="num">Total</th><th class="num">Paid</th><th class="num">Balance</th><th>Status</th>${showPay ? "<th></th>" : ""}</tr></thead><tbody>
    ${rows.map((i) => `<tr class="click" data-inv="${i.id}"><td><a href="#/billing/account/${i.client_id}" data-stop>${h(i.clientName)}</a></td><td>${h(i.number || "#" + i.id)}</td><td class="muted">${fmtDate(i.date)}</td>
      <td>${fmtDate(i.due_date)}${i.state === "overdue" ? ` <span class="small warn">${i.daysLate} day${i.daysLate === 1 ? "" : "s"} late</span>` : i.state === "upcoming" ? ` <span class="small muted">in ${daysBetween(T, i.due_date)} days</span>` : ""}</td>
      <td class="num">${money(i.total_cents)}</td><td class="num">${money(i.paid)}</td><td class="num"><b>${money(i.balance)}</b></td><td>${billPill(i.state)}</td>
      ${showPay ? `<td class="no-print">${i.balance > 0 ? `<button class="btn sm" data-paynow="${i.id}">Record payment</button>` : ""}</td>` : ""}</tr>`).join("")}</tbody></table>` : `<div class="card empty">${empty}</div>`;
  const acctTable = (rows, empty) => rows.length ? `<table class="tbl t-acct"><thead><tr><th>Patient / client</th><th>Opened</th><th class="num">Billed</th><th class="num">Paid</th><th class="num">Balance</th><th class="num">Overdue</th><th>Next payment</th><th>Last payment</th><th>Account</th></tr></thead><tbody>
    ${rows.map((a) => `<tr class="click" data-acct="${a.client.id}"><td><b>${h(a.client.name)}</b>${a.account?.insurance ? `<div class="small muted">${h(a.account.insurance)}</div>` : ""}</td><td class="muted">${fmtDate(a.opened)}</td>
      <td class="num">${money(a.billed)}</td><td class="num">${money(a.paid)}</td><td class="num"><b>${a.balance < 0 ? `${money(-a.balance)} credit` : money(a.balance)}</b></td>
      <td class="num">${a.overdue ? `<span class="warn">${money(a.overdue)}</span>` : "—"}</td><td>${a.nextDue ? `${fmtDate(a.nextDue.due_date)} · ${money(a.nextDue.balance)}` : "—"}</td>
      <td class="muted">${a.lastPay ? `${fmtDate(a.lastPay.date)} · ${money(a.lastPay.amount_cents)}` : "—"}</td><td>${a.status === "closed" ? `<span class="pill done">Closed</span>${a.account?.closed_on ? ` <span class="small muted">${fmtDate(a.account.closed_on)}</span>` : ""}` : `<span class="pill active">Open</span>`}</td></tr>`).join("")}</tbody></table>` : `<div class="card empty">${empty}</div>`;
  if (tab === "pending") body.innerHTML = invTable(pending, "Nothing waiting to be paid. Invoices that are due or overdue show here.");
  else if (tab === "upcoming") body.innerHTML = invTable(upcoming, "No upcoming payments. Invoices with a future due date, such as payment-plan instalments, show here.");
  else if (tab === "open") body.innerHTML = acctTable(open, "No open accounts yet. An account opens automatically with a patient's first invoice, or from their record.");
  else if (tab === "closed") body.innerHTML = acctTable(closed, "No closed accounts. Close an account from its page once the balance is settled.");
  else if (tab === "payments") {
    const rows = B.payments.slice().sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.id - a.id);
    body.innerHTML = rows.length ? `<div class="row" style="justify-content:flex-end;margin-bottom:8px"><button class="btn sm" id="b-csv">Export CSV</button></div><table class="tbl t-pay"><thead><tr><th>Date</th><th>Patient / payer</th><th class="num">Amount</th><th>Method</th><th>Applied to</th><th>Reference</th></tr></thead><tbody>
      ${rows.map((p) => `<tr class="click" data-payment="${p.id}"><td>${fmtDate(p.date)}</td><td><a href="#/billing/account/${p.client_id}" data-stop>${h(p.clientName)}</a></td><td class="num"><b>${money(p.amount_cents)}</b>${p.amount_cents < 0 ? ' <span class="pill">Refund</span>' : ""}</td>
        <td>${h(payMethod(p.method))}</td><td>${p.invoice ? h(p.invoice.number || "#" + p.invoice.id) : '<span class="muted">Oldest open invoices</span>'}</td><td class="muted">${h(p.reference || "")}</td></tr>`).join("")}</tbody></table>` : `<div class="card empty">No payments recorded yet.</div>`;
    $("#b-csv") && ($("#b-csv").onclick = () => downloadCsv(`payments-${T}.csv`, [["Date", "Patient / payer", "Amount", "Method", "Invoice", "Reference", "Notes"], ...rows.map((p) => [p.date, p.clientName, (p.amount_cents / 100).toFixed(2), payMethod(p.method), p.invoice?.number || "", p.reference || "", p.notes || ""])]));
  } else {
    const q = BS.q.toLowerCase();
    const rows = B.invoices.filter((i) => !q || `${i.number} ${i.clientName} ${i.items.map((x) => x.desc).join(" ")}`.toLowerCase().includes(q));
    body.innerHTML = `<div class="row" style="margin-bottom:10px"><input id="b-q" placeholder="Search invoices..." value="${h(BS.q)}"><span class="grow"></span><button class="btn sm" id="b-csv">Export CSV</button></div>` + invTable(rows, "No invoices yet.", { showPay: false });
    let tmr; $("#b-q").oninput = (e) => { clearTimeout(tmr); tmr = setTimeout(() => { BS.q = e.target.value; billingView("invoices").then(() => { const i = $("#b-q"); i.focus(); i.setSelectionRange(99, 99); }); }, 250); };
    $("#b-csv").onclick = () => downloadCsv(`invoices-${T}.csv`, [["Number", "Patient", "Issued", "Due", "Status", "Subtotal", "Sales tax", "Total", "Paid", "Balance"],
      ...rows.map((i) => [i.number, i.clientName, i.date, i.due_date, BILL_STATE[i.state], (i.subtotal_cents / 100).toFixed(2), (i.tax_cents / 100).toFixed(2), (i.total_cents / 100).toFixed(2), (i.paid / 100).toFixed(2), (i.balance / 100).toFixed(2)])]);
  }
  wireBillingTables(body, B);
  $("#b-new").onclick = () => invoiceEditor({ B });
  $("#b-pay").onclick = () => paymentEditor({ B });
  $("#b-set").onclick = () => billingSettingsModal(B.rawSettings);
}
function wireBillingTables(root, B) {
  $$("[data-stop]", root).forEach((a) => a.addEventListener("click", (e) => e.stopPropagation()));
  $$("tr[data-inv]", root).forEach((r) => r.onclick = () => location.hash = `#/billing/invoice/${r.dataset.inv}`);
  $$("tr[data-acct]", root).forEach((r) => r.onclick = () => location.hash = `#/billing/account/${r.dataset.acct}`);
  $$("tr[data-payment]", root).forEach((r) => r.onclick = () => paymentEditor({ B, payment: B.payments.find((p) => p.id === +r.dataset.payment) }));
  $$("[data-paynow]", root).forEach((b) => b.onclick = (e) => { e.stopPropagation(); const i = B.invoices.find((x) => x.id === +b.dataset.paynow); paymentEditor({ B, clientId: i.client_id, invoice: i }); });
}

/* ---------------- one patient's account ---------------- */
async function billingAccountView(cid) {
  const B = await loadBilling(cid);
  const a = B.accountBy[cid] || { client: B.clients[0], account: null, status: "open", billed: 0, paid: 0, balance: 0, overdue: 0, upcoming: 0 };
  const c = a.client;
  // statement: charges and payments in date order with a running balance
  const lines = [...B.invoices.filter((i) => i.state !== "void" && i.state !== "draft").map((i) => ({ date: i.date, kind: "charge", text: `Invoice ${i.number || "#" + i.id}${i.items[0] ? ` · ${i.items[0].desc}${i.items.length > 1 ? ` +${i.items.length - 1} more` : ""}` : ""}`, amt: i.total_cents, link: `#/billing/invoice/${i.id}` })),
    ...B.payments.map((p) => ({ date: p.date, kind: "payment", text: `${p.amount_cents < 0 ? "Refund" : "Payment"} · ${payMethod(p.method)}${p.reference ? ` · ${p.reference}` : ""}`, amt: -p.amount_cents, pid: p.id }))]
    .sort((x, y) => (x.date || "").localeCompare(y.date || "") || (x.kind === "charge" ? -1 : 1));
  let run = 0; lines.forEach((l) => { run += l.amt; l.run = run; });
  const acct = a.account;
  view().innerHTML = `<div class="page-head"><div><a class="small no-print" href="#/billing/open">← Billing</a><h1>${h(c.name)}</h1>
      <div class="row">${a.status === "closed" ? `<span class="pill done">Account closed${acct?.closed_on ? " " + fmtDate(acct.closed_on) : ""}</span>` : `<span class="pill active">Account open</span>`}
      ${c.kind ? pill("kind", c.kind) : ""}<a class="small no-print" href="#/clients/${c.id}">Patient record →</a></div></div>
    <div class="row"><button class="btn" id="a-edit">Account details</button><button class="btn" id="a-print">Print statement</button><button class="btn" id="a-sb">Superbill</button>
      ${a.status === "closed" ? `<button class="btn" id="a-reopen">Reopen account</button>` : `<button class="btn" id="a-close">Close account</button>`}
      <button class="btn" id="a-pay">Record payment</button><button class="btn primary" id="a-inv">New invoice</button></div></div>
  <div class="print-only stmt-head"><b>${h(B.settings.practice || "")}</b><div>${h(B.settings.address)}</div><div>${h([B.settings.phone, B.settings.email].filter(Boolean).join(" · "))}</div><h2>Statement of account · ${fmtDate(today())}</h2></div>
  <div class="stats">
    <div class="stat ${a.balance > 0 ? "alert" : ""}"><b>${a.balance < 0 ? money(-a.balance) : money(a.balance)}</b><span>${a.balance < 0 ? "Credit on account" : "Balance"}</span></div>
    <div class="stat ${a.overdue ? "alert" : ""}"><b>${money(a.overdue)}</b><span>Overdue</span></div>
    <div class="stat"><b>${money(a.upcoming)}</b><span>Upcoming${a.nextDue ? ` · next ${fmtDate(a.nextDue.due_date)}` : ""}</span></div>
    <div class="stat"><b>${money(a.paid)}</b><span>Paid to date · billed ${money(a.billed)}</span></div>
  </div>
  ${acct && (acct.insurance || acct.notes || +acct.payment_terms) ? `<div class="card"><dl class="kv">${acct.insurance ? `<dt>Insurance / HSA</dt><dd>${h(acct.insurance)}</dd>` : ""}${+acct.payment_terms ? `<dt>Payment terms</dt><dd>Due in ${+acct.payment_terms} days</dd>` : ""}${acct.notes ? `<dt>Notes</dt><dd>${h(acct.notes)}</dd>` : ""}</dl></div>` : ""}
  <div class="card"><h3>Statement</h3>${lines.length ? `<table class="tbl t-stmt"><thead><tr><th>Date</th><th>Description</th><th class="num">Charges</th><th class="num">Payments</th><th class="num">Balance</th></tr></thead><tbody>
    ${lines.map((l) => `<tr ${l.link ? `class="click" data-go="${l.link}"` : l.pid ? `class="click" data-payment="${l.pid}"` : ""}><td>${fmtDate(l.date)}</td><td>${h(l.text)}</td><td class="num">${l.amt > 0 ? money(l.amt) : ""}</td><td class="num">${l.amt < 0 ? money(-l.amt) : l.amt === 0 ? "" : ""}</td><td class="num"><b>${money(l.run)}</b></td></tr>`).join("")}</tbody></table>` : `<div class="empty">No charges or payments yet.</div>`}</div>
  <div class="card no-print"><h3>Invoices</h3>${B.invoices.length ? `<table class="tbl t-acinv"><thead><tr><th>Invoice</th><th>Issued</th><th>Due</th><th class="num">Total</th><th class="num">Balance</th><th>Status</th><th></th></tr></thead><tbody>
    ${B.invoices.map((i) => `<tr class="click" data-inv="${i.id}"><td>${h(i.number || "#" + i.id)}</td><td class="muted">${fmtDate(i.date)}</td><td>${fmtDate(i.due_date)}</td><td class="num">${money(i.total_cents)}</td><td class="num"><b>${money(i.balance)}</b></td><td>${billPill(i.state)}</td><td>${i.balance > 0 ? `<button class="btn sm" data-paynow="${i.id}">Record payment</button>` : ""}</td></tr>`).join("")}</tbody></table>` : `<div class="empty">No invoices yet.</div>`}</div>`;
  wireBillingTables(view(), B);
  $$("tr[data-go]").forEach((r) => r.onclick = () => location.hash = r.dataset.go);
  $("#a-inv").onclick = () => invoiceEditor({ B, clientId: cid });
  $("#a-pay").onclick = () => paymentEditor({ B, clientId: cid });
  $("#a-print").onclick = () => window.print();
  $("#a-sb").onclick = () => openModal({ title: "Superbill for a date range", saveLabel: "Create superbill",
    values: { from: monthStartISO(today()), to: today() }, fields: [{ k: "from", label: "Visits from", type: "date" }, { k: "to", label: "to", type: "date" }],
    extra: `<p class="full small muted">One superbill listing every visit in the range, for ${h(c.name)} to send to their insurer.</p>`,
    onSave: (v) => { location.hash = `#/billing/superbill/account/${cid}/${v.from}/${v.to}`; } });
  $("#a-edit").onclick = () => accountEditor(cid, acct);
  const setStatus = async (status) => {
    const body = status === "closed" ? { status, closed_on: today() } : { status, closed_on: "" };
    if (acct) await api(`billing_accounts/${acct.id}`, { method: "PUT", body }); else await api("billing_accounts", { method: "POST", body: { client_id: cid, opened_on: a.opened || today(), ...body } });
    toast(status === "closed" ? "Account closed" : "Account reopened"); route();
  };
  if ($("#a-close")) $("#a-close").onclick = () => {
    if (a.balance > 0 && !confirmBox(`${c.name} still owes ${money(a.balance)}. Close the account anyway? (You can still record payments.)`)) return;
    if (a.balance <= 0 && !confirmBox(`Close ${c.name}'s account?`)) return;
    setStatus("closed");
  };
  if ($("#a-reopen")) $("#a-reopen").onclick = () => setStatus("open");
}
function accountEditor(cid, acct) {
  openModal({ title: "Account details", values: acct || { payment_terms: "", opened_on: today() }, fields: [
    { k: "opened_on", label: "Opened", type: "date" },
    { k: "payment_terms", label: "Payment terms", type: "select", opts: [["", "Use practice default"], ["0", "Due on receipt"], ["7", "Due in 7 days"], ["15", "Due in 15 days"], ["30", "Due in 30 days"]] },
    { k: "insurance", label: "Insurance / HSA / FSA", full: true, hint: "Carrier, member ID, or card notes" },
    { k: "notes", label: "Billing notes", type: "textarea", full: true }],
  onSave: async (v) => {
    if (acct) await api(`billing_accounts/${acct.id}`, { method: "PUT", body: v }); else await api("billing_accounts", { method: "POST", body: { ...v, client_id: cid, status: "open" } });
    toast("Saved"); route();
  } });
}

/* ---------------- invoice page (printable) ---------------- */
async function invoiceView(id) {
  const one = await api(`invoices/${id}`);
  const B = await loadBilling(one.client_id || undefined);
  const i = B.invoices.find((x) => x.id === id) || computeBilling({ clients: [], accounts: [], invoices: [one], payments: [], settings: B.rawSettings }).invoices[0];
  const S = B.settings, c = B.clients.find((x) => x.id === i.client_id) || {};
  const applied = B.payments.filter((p) => p.invoice_id === id);
  view().innerHTML = `<div class="page-head no-print"><div><a class="small" href="${i.client_id ? `#/billing/account/${i.client_id}` : "#/billing/invoices"}">← ${h(i.clientName)}</a><h1>Invoice ${h(i.number || "#" + i.id)}</h1><div class="row">${billPill(i.state)}${i.state === "overdue" ? `<span class="small warn">${i.daysLate} days late</span>` : ""}</div></div>
    <div class="row">${i.status !== "void" ? `<button class="btn" id="i-edit">Edit</button>` : ""}<button class="btn" id="i-print">Print / save PDF</button>${i.client_id ? `<a class="btn" href="#/billing/superbill/${i.id}">Superbill</a>` : ""}
      ${i.status === "draft" ? `<button class="btn" id="i-issue">Issue invoice</button>` : ""}${i.status !== "void" && !i.paid ? `<button class="btn" id="i-void">Void</button>` : ""}
      ${!applied.length ? `<button class="btn danger" id="i-del">Delete</button>` : ""}${i.balance > 0 ? `<button class="btn primary" id="i-pay">Record payment</button>` : ""}</div></div>
  <div class="card invoice-doc">
    <div class="inv-top"><div><div class="inv-practice">${h(S.practice || "Your practice")}</div><div class="muted small">${h(S.address).replace(/\n/g, "<br>")}${S.phone || S.email ? `<br>${h([S.phone, S.email].filter(Boolean).join(" · "))}` : ""}</div></div>
      <div class="inv-meta"><div class="inv-word">${i.status === "void" ? "VOID" : "Invoice"}</div><dl><dt>Number</dt><dd>${h(i.number || "#" + i.id)}</dd><dt>Date</dt><dd>${fmtDate(i.date)}</dd><dt>Due</dt><dd>${fmtDate(i.due_date) || "On receipt"}</dd></dl></div></div>
    <div class="inv-billto"><div class="muted small">Bill to</div><b>${h(c.name || i.bill_to || "")}</b>${c.address ? `<div class="small">${h(c.address)}</div>` : ""}${c.email || c.phone ? `<div class="small muted">${h([c.email, c.phone].filter(Boolean).join(" · "))}</div>` : ""}</div>
    <table class="tbl inv-items"><thead><tr><th>Description</th><th class="num">Qty</th><th class="num">Price</th><th class="num">Amount</th></tr></thead><tbody>
      ${i.items.map((x) => `<tr><td>${h(x.desc)}${x.taxable ? ' <span class="small muted">(taxable)</span>' : ""}</td><td class="num">${h(String(x.qty ?? 1))}</td><td class="num">${money(x.price_cents)}</td><td class="num">${money(Math.round((x.qty ?? 1) * x.price_cents))}</td></tr>`).join("")}</tbody></table>
    <div class="inv-totals"><dl><dt>Subtotal</dt><dd>${money(i.subtotal_cents)}</dd>${i.tax_cents ? `<dt>Sales tax</dt><dd>${money(i.tax_cents)}</dd>` : ""}<dt><b>Total</b></dt><dd><b>${money(i.total_cents)}</b></dd>
      ${i.paid ? `<dt>Paid</dt><dd>-${money(i.paid)}</dd>` : ""}<dt class="inv-due"><b>Balance due</b></dt><dd class="inv-due"><b>${money(Math.max(0, i.balance))}</b></dd></dl></div>
    ${i.dx ? `<p class="small"><b>Diagnosis:</b> ${parseCodes(i.dx).map((c) => `${h(c.code)}${c.desc ? ` ${h(c.desc)}` : ""}`).join("; ")}</p>` : ""}
    ${i.notes ? `<p class="small">${h(i.notes)}</p>` : ""}${S.footer ? `<p class="small muted">${h(S.footer)}</p>` : ""}
  </div>
  ${applied.length ? `<div class="card no-print"><h3>Payments applied to this invoice</h3><ul class="list">${applied.map((p) => `<li><span>${fmtDate(p.date)}</span><span class="grow">${h(payMethod(p.method))}${p.reference ? ` · ${h(p.reference)}` : ""}</span><b>${money(p.amount_cents)}</b></li>`).join("")}</ul>
    ${i.paid !== applied.reduce((s, p) => s + p.amount_cents, 0) ? `<p class="small muted">Payments recorded without an invoice are applied to the oldest open invoices first.</p>` : ""}</div>` : ""}`;
  $("#i-print").onclick = () => window.print();
  if ($("#i-edit")) $("#i-edit").onclick = () => invoiceEditor({ B, invoice: one });
  if ($("#i-pay")) $("#i-pay").onclick = () => paymentEditor({ B, clientId: i.client_id, invoice: i });
  if ($("#i-issue")) $("#i-issue").onclick = async () => { await api(`invoices/${id}`, { method: "PUT", body: { status: "issued" } }); toast("Invoice issued"); route(); };
  if ($("#i-void")) $("#i-void").onclick = async () => { if (confirmBox("Void this invoice? It stays on record but no longer counts toward the balance.")) { await api(`invoices/${id}`, { method: "PUT", body: { status: "void" } }); route(); } };
  if ($("#i-del")) $("#i-del").onclick = async () => { if (confirmBox("Delete this invoice permanently? Voiding keeps a record; deleting doesn't.")) { await api(`invoices/${id}`, { method: "DELETE" }); location.hash = i.client_id ? `#/billing/account/${i.client_id}` : "#/billing"; } };
}

/* ---------------- superbill ---------------- */
const monthStartISO = (iso) => iso.slice(0, 8) + "01";
async function superbillView(parts) {
  const S = billingSettings(await api("settings"));
  let invs, cid, from = null, to = null;
  if (parts[2] === "account") {
    cid = +parts[3]; from = parts[4]; to = parts[5];
    invs = (await api(`invoices?client_id=${cid}&limit=5000`)).filter((i) => i.status !== "void" && i.status !== "draft" && (!from || i.date >= from) && (!to || i.date <= to));
  } else {
    const one = await api(`invoices/${+parts[2]}`); invs = [one]; cid = one.client_id;
  }
  const B = await loadBilling(cid);
  const c = B.clients.find((x) => x.id === cid) || {}, acct = B.accountBy[cid]?.account;
  const ids = new Set(invs.map((i) => i.id));
  const rowsI = B.invoices.filter((i) => ids.has(i.id)).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  // diagnoses: invoice codes, else the case's codes
  const projects = await api(`projects?client_id=${cid}`).catch(() => []);
  const caseDx = Object.fromEntries(projects.map((p) => [p.id, p.icd10 || ""]));
  const dxAll = []; const add = (list) => list.forEach((d) => { if (!dxAll.some((x) => x.code === d.code)) dxAll.push(d); });
  rowsI.forEach((i) => add(parseCodes(i.dx || caseDx[i.project_id] || "")));
  const letter = (k) => "ABCDEFGHIJKL"[k] || "";
  const ptr = (i) => parseCodes(i.dx || caseDx[i.project_id] || "").map((d) => letter(dxAll.findIndex((x) => x.code === d.code))).filter(Boolean).join("") || (dxAll.length ? "A" : "");
  const lines = rowsI.flatMap((i) => i.items.map((x) => ({ date: i.date, cpt: x.cpt || "", desc: x.desc, units: x.qty ?? 1, fee: Math.round((x.qty ?? 1) * x.price_cents), ptr: ptr(i), inv: i.number })));
  const total = rowsI.reduce((s, i) => s + i.total_cents, 0), paid = rowsI.reduce((s, i) => s + i.paid, 0), tax = rowsI.reduce((s, i) => s + i.tax_cents, 0);
  const P = S.provider;
  const missing = [!P.npi && "provider NPI", !P.license && "license number", !P.taxId && "tax ID (EIN)", !P.name && "provider name", !dxAll.length && "diagnosis codes", lines.some((l) => !l.cpt) && "CPT codes on some lines"].filter(Boolean);
  view().innerHTML = `<div class="page-head no-print"><div><a class="small" href="#/billing/account/${cid}">← ${h(c.name || "Account")}</a><h1>Superbill</h1><p>${rowsI.length} visit${rowsI.length === 1 ? "" : "s"}${from ? ` · ${fmtDate(from)} – ${fmtDate(to)}` : ""}</p></div>
    <div class="row"><button class="btn" id="sb-set">Provider details</button><button class="btn primary" onclick="print()">Print / save PDF</button></div></div>
  ${missing.length ? `<div class="caution no-print"><b>Missing:</b> ${missing.join(", ")}. Insurers usually need these. Add provider details in Billing settings, diagnosis codes on the case or invoice, and CPT codes on the invoice lines.</div>` : ""}
  <div class="card superbill">
    <div class="sb-top"><div><div class="inv-practice">${h(S.practice || "Your practice")}</div>
      <div class="small">${h(P.name)}${P.cred ? `, ${h(P.cred)}` : ""}</div><div class="small muted">${h(S.address).replace(/\n/g, "<br>")}${S.phone || S.email ? `<br>${h([S.phone, S.email].filter(Boolean).join(" · "))}` : ""}</div></div>
      <div class="sb-title"><div class="inv-word">Superbill</div><div class="small muted">Statement for insurance reimbursement</div><div class="small">Prepared ${fmtDate(today())}</div></div></div>
    <div class="sb-grid">
      <div><h4>Provider</h4><dl class="kv tight"><dt>NPI</dt><dd>${h(P.npi || "—")}</dd>${P.groupNpi ? `<dt>Group NPI</dt><dd>${h(P.groupNpi)}</dd>` : ""}<dt>License</dt><dd>${h(P.license || "—")}</dd><dt>Tax ID</dt><dd>${h(P.taxId || "—")}</dd><dt>Place of service</dt><dd>${h(P.pos)}${P.pos === "11" ? " (office)" : ""}</dd></dl></div>
      <div><h4>Patient</h4><dl class="kv tight"><dt>Name</dt><dd>${h(c.name || "")}</dd><dt>Date of birth</dt><dd>${c.dob ? fmtDate(c.dob) : "—"}</dd><dt>Address</dt><dd>${h(c.address || "—")}</dd><dt>Phone</dt><dd>${h(c.phone || "—")}</dd>${acct?.insurance ? `<dt>Insurance</dt><dd>${h(acct.insurance)}</dd>` : ""}</dl></div>
    </div>
    <h4>Diagnoses (ICD-10-CM)</h4>
    ${dxAll.length ? `<table class="tbl sb-dx"><tbody>${dxAll.map((d, k) => `<tr><td style="width:34px"><b>${letter(k)}</b></td><td style="width:110px"><b>${h(d.code)}</b></td><td>${h(d.desc || "")}</td></tr>`).join("")}</tbody></table>` : `<p class="small muted">No diagnosis codes.</p>`}
    <h4>Services</h4>
    <table class="tbl sb-svc"><thead><tr><th>Date of service</th><th>CPT</th><th>Description</th><th>Dx</th><th class="num">Units</th><th class="num">Fee</th></tr></thead><tbody>
      ${lines.map((l) => `<tr><td>${fmtDate(l.date)}</td><td><b>${h(l.cpt || "—")}</b></td><td>${h(l.desc)}</td><td>${h(l.ptr)}</td><td class="num">${h(String(l.units))}</td><td class="num">${money(l.fee)}</td></tr>`).join("")}</tbody></table>
    <div class="inv-totals"><dl><dt>Total charges</dt><dd>${money(total - tax)}</dd>${tax ? `<dt>Sales tax (not reimbursable)</dt><dd>${money(tax)}</dd>` : ""}<dt>Amount paid by patient</dt><dd>${money(paid)}</dd><dt class="inv-due"><b>Balance due</b></dt><dd class="inv-due"><b>${money(Math.max(0, total - paid))}</b></dd></dl></div>
    ${total - paid <= 0 ? `<p class="sb-paid"><b>Paid in full by the patient.</b> Please send any reimbursement directly to the patient.</p>` : ""}
    <div class="sb-sign"><div><span></span>Provider signature</div><div><span></span>Date</div></div>
    <p class="small muted">I certify that the services listed were medically indicated and provided by me. Patient: attach this form to your insurer's claim form.</p>
  </div>`;
  $("#sb-set").onclick = async () => billingSettingsModal(await api("settings"));
}

/* ---------------- invoice editor ---------------- */
async function nextInvoiceNumber(prefix, date) {
  const yr = (date || today()).slice(0, 4), stem = `${prefix}-${yr}-`;
  const all = await api(`invoices?q=${encodeURIComponent(stem)}&limit=5000`);
  const n = all.map((i) => (i.number || "").startsWith(stem) ? parseInt(i.number.slice(stem.length), 10) : 0).filter((x) => !isNaN(x));
  return (k = 0) => stem + String(Math.max(0, ...n) + 1 + k).padStart(4, "0");
}
async function invoiceEditor({ B, clientId, invoice, projectId, prefillItems }) {
  B = B || await loadBilling();
  const S = billingSettings(await api("settings")), editing = !!invoice;
  const clients = (await api("clients")).sort((a, b) => a.name.localeCompare(b.name));
  const inv = invoice ? { ...invoice, items: Array.isArray(invoice.items) ? invoice.items : safeJson(invoice.items, []) } : null;
  const cid0 = inv?.client_id || clientId || "";
  const acctTerms = (cid) => { const a = B.accountBy[cid]?.account; return a && a.payment_terms !== "" && a.payment_terms != null ? +a.payment_terms : S.terms; };
  const items = inv?.items?.length ? inv.items.map((x) => ({ ...x })) : prefillItems || [{ desc: "", qty: 1, price_cents: 0, taxable: false }];
  const date0 = inv?.date || today();
  const bg = document.createElement("div");
  bg.className = "modal-bg";
  bg.innerHTML = `<div class="modal" style="width:min(940px,100%)"><header><h2>${editing ? `Edit invoice ${h(inv.number || "")}` : "New invoice"}</h2><button class="btn ghost" data-x>✕</button></header>
    <form class="body" id="ie"><div class="form">
      <label>Patient / client<select name="client_id" required><option value="">Choose...</option>${clients.map((c) => `<option value="${c.id}" ${c.id === +cid0 ? "selected" : ""}>${h(c.name)}</option>`).join("")}</select></label>
      <label>Case (optional)<select name="project_id"><option value="">None</option></select></label>
      <label>Invoice date<input type="date" name="date" value="${h(date0)}"></label>
      <label>Due<select name="terms">${[[0, "On receipt"], [7, "In 7 days"], [15, "In 15 days"], [30, "In 30 days"], ["custom", "Pick a date"]].map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select></label>
      <label class="due-custom" hidden>Due date<input type="date" name="due_date" value="${h(inv?.due_date || "")}"></label>
    </div>
    <h3 style="margin:16px 0 6px">Items</h3>
    <div class="ie-dx"><span class="small"><b>Diagnosis codes</b> (ICD-10, for superbills)</span><span id="ie-dx-chips" class="code-row"></span><button type="button" class="btn sm" id="ie-dx">Edit codes</button></div>
    <datalist id="cpt-list">${CPT_CODES.map(([c, d]) => `<option value="${c}">${h(d)}</option>`).join("")}</datalist>
    <datalist id="price-list">${S.prices.map((p) => `<option value="${h(p.desc)}">${money(p.price_cents)}</option>`).join("")}</datalist>
    <table class="tbl line-items"><thead><tr><th>Service or product</th><th style="width:96px" title="Procedure code for superbills (optional)">CPT</th><th class="num" style="width:70px">Qty</th><th class="num" style="width:120px">Price</th><th style="width:70px" title="Charge sales tax on this line">Tax</th><th class="num" style="width:110px">Amount</th><th style="width:40px"></th></tr></thead><tbody id="ie-lines"></tbody></table>
    <div class="row" style="margin-top:6px"><button type="button" class="btn sm" id="ie-add">+ Add line</button>${S.prices.length ? `<span class="small muted">Quick add:</span>${S.prices.slice(0, 6).map((p, k) => `<button type="button" class="btn sm ghost" data-quick="${k}">${h(p.desc)}</button>`).join("")}` : `<span class="small muted">Tip: add your price list in Billing settings for one-click lines.</span>`}</div>
    <div class="ie-bottom"><div class="form" style="flex:1">
        <label class="full">Notes on the invoice<textarea name="notes" rows="2">${h(inv?.notes || "")}</textarea></label>
        ${editing ? "" : `<label class="full chk"><input type="checkbox" name="plan"> Split into a payment plan</label>
        <div class="plan-opts full row" hidden><label>Instalments<input type="number" name="n" min="2" max="24" value="3" style="width:90px"></label><label>Every<select name="every"><option value="1">month</option><option value="0.5">2 weeks</option><option value="3">3 months</option></select></label><span class="small muted plan-note"></span></div>
        <label class="full chk"><input type="checkbox" name="draft"> Save as draft (not billed yet)</label>`}
      </div>
      <dl class="ie-totals"><dt>Subtotal</dt><dd id="ie-sub"></dd><dt>Sales tax <span class="small muted">${S.taxRate ? S.taxRate + "%" : "(none set)"}</span></dt><dd id="ie-tax"></dd><dt><b>Total</b></dt><dd><b id="ie-tot"></b></dd></dl></div>
    </form><footer><button class="btn ghost" data-x>Cancel</button><button class="btn primary" id="ie-save">${editing ? "Save changes" : "Create invoice"}</button></footer></div>`;
  document.body.appendChild(bg);
  const f = $("#ie", bg), close = () => bg.remove();
  $$("[data-x]", bg).forEach((b) => b.onclick = close);
  bg.addEventListener("mousedown", (e) => { if (e.target === bg) close(); });
  // due date: custom when editing an invoice whose due date doesn't match a preset
  const setTerms = () => {
    const t = acctTerms(f.client_id.value);
    if (editing && inv.due_date) { const d = daysBetween(inv.date || date0, inv.due_date); f.terms.value = [0, 7, 15, 30].includes(d) ? String(d) : "custom"; }
    else f.terms.value = [0, 7, 15, 30].includes(t) ? String(t) : "custom";
    if (f.terms.value === "custom" && !f.due_date.value) f.due_date.value = isoAdd(f.date.value, t);
    $(".due-custom", bg).hidden = f.terms.value !== "custom";
  };
  f.terms.onchange = () => { $(".due-custom", bg).hidden = f.terms.value !== "custom"; if (f.terms.value === "custom" && !f.due_date.value) f.due_date.value = f.date.value; };
  const loadCases = async () => {
    const cid = f.client_id.value, sel = f.project_id;
    sel.innerHTML = `<option value="">None</option>`;
    if (!cid) return;
    const ps = await api(`projects?client_id=${cid}`);
    sel.innerHTML += ps.map((p) => `<option value="${p.id}" ${(inv?.project_id || projectId) === p.id ? "selected" : ""}>${h(p.title)}</option>`).join("");
    if (!editing && !projectId && ps.length === 1) sel.value = ps[0].id;
    caseCodes = Object.fromEntries(ps.map((p) => [p.id, p.icd10 || ""]));
    if (!dxTouched && !editing) { dx = caseCodes[sel.value] || ""; paintDx(); }
  };
  let dx = inv?.dx || "", dxTouched = !!inv?.dx, caseCodes = {};
  const paintDx = () => { $("#ie-dx-chips", bg).innerHTML = codeChips(dx) || `<span class="small muted">none</span>`; };
  $("#ie-dx", bg).onclick = () => icdPicker({ value: dx, onSave: (v) => { dx = v; dxTouched = true; paintDx(); } });
  f.project_id.addEventListener("change", () => { if (!dxTouched) { dx = caseCodes[f.project_id.value] || ""; paintDx(); } });
  paintDx();
  f.client_id.onchange = () => { loadCases(); if (!editing) setTerms(); };
  const totals = () => {
    const sub = items.reduce((s, x) => s + Math.round((+x.qty || 0) * x.price_cents), 0);
    const taxBase = items.filter((x) => x.taxable).reduce((s, x) => s + Math.round((+x.qty || 0) * x.price_cents), 0);
    const tax = Math.round(taxBase * S.taxRate / 100);
    return { sub, tax, tot: sub + tax };
  };
  const paint = () => {
    $("#ie-lines", bg).innerHTML = items.map((x, k) => `<tr data-k="${k}"><td><input list="price-list" data-f="desc" value="${h(x.desc)}" placeholder="e.g. Follow-up acupuncture"></td>
      <td><input list="cpt-list" data-f="cpt" value="${h(x.cpt || "")}" placeholder="—" maxlength="12"></td>
      <td><input data-f="qty" type="number" min="0" step="0.5" value="${h(String(x.qty ?? 1))}" class="num"></td><td><input data-f="price" inputmode="decimal" value="${centsInput(x.price_cents)}" class="num" placeholder="0.00"></td>
      <td style="text-align:center"><input type="checkbox" data-f="taxable" ${x.taxable ? "checked" : ""}></td><td class="num" data-amt>${money(Math.round((+x.qty || 0) * x.price_cents))}</td>
      <td><button type="button" class="btn sm ghost" data-rm title="Remove line">✕</button></td></tr>`).join("");
    refresh();
  };
  const refresh = () => {
    const t = totals();
    $("#ie-sub", bg).textContent = money(t.sub); $("#ie-tax", bg).textContent = money(t.tax); $("#ie-tot", bg).textContent = money(t.tot);
    $$("#ie-lines tr", bg).forEach((tr) => { const x = items[+tr.dataset.k]; $("[data-amt]", tr).textContent = money(Math.round((+x.qty || 0) * x.price_cents)); });
    const plan = f.plan && f.plan.checked, n = Math.max(2, Math.min(24, parseInt(f.n?.value, 10) || 2));
    if (f.plan) { $(".plan-opts", bg).hidden = !plan; $(".plan-note", bg).textContent = plan ? `${n} invoices of about ${money(Math.floor(t.tot / n))}, the first due on the invoice date` : ""; }
  };
  $("#ie-lines", bg).addEventListener("input", (e) => {
    const tr = e.target.closest("tr"), x = items[+tr.dataset.k], fld = e.target.dataset.f;
    if (fld === "desc") {
      x.desc = e.target.value;
      const p = S.prices.find((p) => p.desc.toLowerCase() === x.desc.toLowerCase());
      if (p && !x.price_cents) { x.price_cents = p.price_cents; x.taxable = p.taxable; $("[data-f=price]", tr).value = centsInput(p.price_cents); $("[data-f=taxable]", tr).checked = p.taxable; }
      if (p && p.cpt && !x.cpt) { x.cpt = p.cpt; $("[data-f=cpt]", tr).value = p.cpt; }
    } else if (fld === "cpt") x.cpt = e.target.value.trim().toUpperCase();
    else if (fld === "qty") x.qty = parseFloat(e.target.value) || 0;
    else if (fld === "price") x.price_cents = toCents(e.target.value);
    else if (fld === "taxable") x.taxable = e.target.checked;
    refresh();
  });
  $("#ie-lines", bg).addEventListener("change", (e) => { if (e.target.dataset.f === "taxable") { items[+e.target.closest("tr").dataset.k].taxable = e.target.checked; refresh(); } });
  $("#ie-lines", bg).addEventListener("click", (e) => { if (e.target.closest("[data-rm]")) { items.splice(+e.target.closest("tr").dataset.k, 1); if (!items.length) items.push({ desc: "", qty: 1, price_cents: 0, taxable: false }); paint(); } });
  $("#ie-add", bg).onclick = () => { items.push({ desc: "", qty: 1, price_cents: 0, taxable: false }); paint(); $$("#ie-lines input[data-f=desc]", bg).pop().focus(); };
  $$("[data-quick]", bg).forEach((b) => b.onclick = () => {
    const p = S.prices[+b.dataset.quick];
    const blank = items.findIndex((x) => !x.desc && !x.price_cents);
    const line = { desc: p.desc, qty: 1, price_cents: p.price_cents, taxable: p.taxable, cpt: p.cpt || "" };
    if (blank >= 0) items[blank] = line; else items.push(line);
    paint();
  });
  f.addEventListener("input", (e) => { if (["plan", "n", "every"].includes(e.target.name)) refresh(); });
  f.addEventListener("change", (e) => { if (["plan", "every"].includes(e.target.name)) refresh(); });
  setTerms(); await loadCases(); paint();
  $("#ie-save", bg).onclick = async () => {
    const cid = +f.client_id.value;
    if (!cid) return toast("Choose who this invoice is for");
    const lines = items.filter((x) => x.desc.trim() || x.price_cents).map((x) => ({ desc: x.desc.trim() || "Item", qty: +x.qty || 0, price_cents: x.price_cents, taxable: !!x.taxable, ...(x.cpt ? { cpt: x.cpt } : {}) }));
    if (!lines.length) return toast("Add at least one item");
    const t = totals(), date = f.date.value || today();
    const due = f.terms.value === "custom" ? (f.due_date.value || date) : isoAdd(date, +f.terms.value);
    const client = clients.find((c) => c.id === cid);
    const base = { client_id: cid, bill_to: client?.name || "", project_id: f.project_id.value || "", notes: f.notes.value.trim(), dx };
    if (editing) {
      await api(`invoices/${inv.id}`, { method: "PUT", body: { ...base, date, due_date: due, items: lines, subtotal_cents: t.sub, tax_cents: t.tax, total_cents: t.tot } });
      close(); toast("Invoice saved"); route(); return;
    }
    // make sure the patient has an account record (opens it automatically)
    if (!B.accountBy[cid]?.account) { const ex = await api(`billing_accounts?client_id=${cid}`); if (!ex.length) await api("billing_accounts", { method: "POST", body: { client_id: cid, status: "open", opened_on: date } }); }
    else if (B.accountBy[cid].status === "closed" && confirmBox(`${client.name}'s account is closed. Reopen it for this invoice?`)) await api(`billing_accounts/${B.accountBy[cid].account.id}`, { method: "PUT", body: { status: "open", closed_on: "" } });
    const num = await nextInvoiceNumber(S.prefix, date);
    const status = f.draft.checked ? "draft" : "issued";
    let first;
    if (f.plan.checked) {
      const n = Math.max(2, Math.min(24, parseInt(f.n.value, 10) || 2)), every = parseFloat(f.every.value);
      const per = Math.floor(t.tot / n), perSub = Math.floor(t.sub / n);
      const what = lines.map((x) => x.desc).join(", ");
      for (let k = 0; k < n; k++) {
        const last = k === n - 1;
        const dueK = every === 0.5 ? isoAdd(due, 14 * k) : isoAddMonths(due, every * k);
        const tot = last ? t.tot - per * (n - 1) : per, sub = last ? t.sub - perSub * (n - 1) : perSub, tax = tot - sub;
        const r = await api("invoices", { method: "POST", body: { ...base, number: num(k), date: k === 0 ? date : dueK, due_date: dueK, status,
          items: [{ desc: `Instalment ${k + 1} of ${n}: ${what}`, qty: 1, price_cents: sub, taxable: false }],
          subtotal_cents: sub, tax_cents: tax, total_cents: tot, notes: base.notes || `Payment plan: ${n} instalments totalling ${money(t.tot)}.` } });
        if (!first) first = r;
      }
      close(); toast(`Payment plan created: ${n} invoices`); location.hash = `#/billing/account/${cid}`; route(); return;
    }
    first = await api("invoices", { method: "POST", body: { ...base, number: num(0), date, due_date: due, status, items: lines, subtotal_cents: t.sub, tax_cents: t.tax, total_cents: t.tot } });
    close(); toast(status === "draft" ? "Draft saved" : "Invoice created"); location.hash = `#/billing/invoice/${first.id}`;
  };
  setTimeout(() => (cid0 ? $("#ie-lines input", bg) : f.client_id).focus(), 30);
}

/* ---------------- payments ---------------- */
async function paymentEditor({ B, clientId, invoice, payment }) {
  B = B || await loadBilling();
  const clients = (await api("clients")).sort((a, b) => a.name.localeCompare(b.name));
  const editing = !!payment;
  const p0 = payment || { client_id: clientId || invoice?.client_id || "", invoice_id: invoice?.id || "", amount_cents: invoice ? invoice.balance : "", date: today(), method: "card" };
  const openInvoices = (cid) => B.invoices.filter((i) => i.client_id === +cid && (i.balance > 0 || i.id === +p0.invoice_id));
  const fields = [
    { k: "client_id", label: "Patient / client", type: "select", req: true, opts: [["", "Choose..."], ...clients.map((c) => [String(c.id), c.name])] },
    { k: "amount", label: "Amount ($)", req: true, hint: "Use a minus sign for a refund" },
    { k: "date", label: "Date", type: "date" },
    { k: "method", label: "Method", type: "select", opts: PAY_METHODS },
    { k: "invoice_id", label: "Apply to", type: "select", full: true, opts: [["", "Oldest open invoices first (automatic)"]] },
    { k: "reference", label: "Reference", hint: "Check no., last 4 of card, claim no." },
    { k: "notes", label: "Notes" },
  ];
  const m = openModal({ title: editing ? "Edit payment" : "Record payment", fields, saveLabel: editing ? "Save" : "Record payment",
    values: { ...p0, client_id: String(p0.client_id || ""), invoice_id: String(p0.invoice_id || ""), amount: centsInput(p0.amount_cents) },
    extra: editing ? `<div class="full"><button type="button" class="btn sm danger" id="pay-del">Delete payment</button></div>` : "",
    onSave: async (v) => {
      const amount_cents = toCents(v.amount);
      if (!amount_cents) { toast("Enter an amount"); throw new Error("amount"); }
      const c = clients.find((x) => x.id === +v.client_id);
      const body = { client_id: +v.client_id, payer: c?.name || "", invoice_id: v.invoice_id || "", date: v.date || today(), amount_cents, method: v.method, reference: v.reference, notes: v.notes };
      if (editing) await api(`payments/${payment.id}`, { method: "PUT", body }); else await api("payments", { method: "POST", body });
      toast(editing ? "Payment saved" : `${money(amount_cents)} recorded`); route();
    } });
  const fillInv = () => {
    const sel = m.form.elements.invoice_id, keep = sel.value;
    sel.innerHTML = `<option value="">Oldest open invoices first (automatic)</option>` + openInvoices(m.form.elements.client_id.value)
      .map((i) => `<option value="${i.id}">${h(i.number || "#" + i.id)} · ${fmtDate(i.date)} · balance ${money(i.balance)}</option>`).join("");
    sel.value = keep && [...sel.options].some((o) => o.value === keep) ? keep : "";
  };
  fillInv();
  m.form.elements.client_id.onchange = fillInv;
  m.form.elements.invoice_id.onchange = (e) => { const i = B.invoices.find((x) => x.id === +e.target.value); if (i && !editing) m.form.elements.amount.value = centsInput(i.balance); };
  if (editing) $("#pay-del", m.bg).onclick = async () => { if (confirmBox("Delete this payment?")) { await api(`payments/${payment.id}`, { method: "DELETE" }); m.close(); route(); } };
}

/* ---------------- billing settings ---------------- */
function billingSettingsModal(s) {
  openModal({ title: "Billing settings", wide: true, values: s, fields: [
    { k: "practice_address", label: "Practice address (shown on invoices)", type: "textarea", rows: 2, full: true },
    { k: "practice_phone", label: "Phone" }, { k: "practice_email", label: "Email" },
    { k: "invoice_prefix", label: "Invoice number prefix", hint: "e.g. INV gives INV-2026-0001" },
    { k: "payment_terms", label: "Default payment terms", type: "select", opts: [["0", "Due on receipt"], ["7", "Due in 7 days"], ["15", "Due in 15 days"], ["30", "Due in 30 days"]] },
    { k: "sales_tax_rate", label: "Sales tax rate (%)", hint: "Only for lines you mark taxable, e.g. herbs or retail products. Leave 0 if you don't collect sales tax." },
    { k: "billing_prices", label: "Price list", type: "textarea", rows: 7, full: true, hint: "One per line: Service | price | taxable (y/n). Example: Follow-up acupuncture | 85 | n" },
    { k: "invoice_footer", label: "Invoice footer", full: true, hint: "e.g. payment instructions or a thank-you note" },
    { k: "provider_name", label: "Provider name (superbills)", hint: "As licensed, e.g. Lin Avery" }, { k: "provider_credentials", label: "Credentials", hint: "e.g. L.Ac., Dipl. OM (NCCAOM)" },
    { k: "provider_npi", label: "Provider NPI", hint: "10-digit individual NPI" }, { k: "practice_npi", label: "Practice (group) NPI", hint: "Optional" },
    { k: "provider_license", label: "License number and state", hint: "e.g. NY Acupuncturist #012345" }, { k: "provider_tax_id", label: "Tax ID (EIN)", hint: "Uses the EIN from Practice taxes if left blank" },
    { k: "place_of_service", label: "Place of service code", hint: "11 = office" }],
  onSave: async (v) => { await api("settings", { method: "PUT", body: v }); toast("Billing settings saved"); route(); } });
}

/* ---------------- patient record: billing card ---------------- */
async function clientBillingCard(cid, el) {
  const B = await loadBilling(cid);
  const a = B.accountBy[cid];
  const recent = B.invoices.slice(0, 4);
  el.innerHTML = `<div class="card"><div class="row"><h3 class="grow" style="margin:0">Billing</h3>${a ? (a.status === "closed" ? `<span class="pill done">Closed</span>` : `<span class="pill active">Open</span>`) : ""}</div>
    ${a ? `<div class="bill-mini"><div><b class="${a.balance > 0 ? "warn" : ""}">${a.balance < 0 ? money(-a.balance) + " credit" : money(a.balance)}</b><span>Balance</span></div><div><b>${money(a.overdue)}</b><span>Overdue</span></div><div><b>${money(a.upcoming)}</b><span>Upcoming</span></div></div>
      ${recent.length ? `<ul class="list">${recent.map((i) => `<li><a class="grow" href="#/billing/invoice/${i.id}">${h(i.number || "#" + i.id)}</a><span class="small muted">${fmtDate(i.date)}</span><span class="num">${money(i.total_cents)}</span>${billPill(i.state)}</li>`).join("")}</ul>` : ""}`
      : `<div class="empty small">No billing yet.</div>`}
    <div class="row" style="margin-top:10px"><button class="btn sm primary" data-cb="inv">New invoice</button><button class="btn sm" data-cb="pay">Record payment</button>${a ? `<a class="btn sm ghost" href="#/billing/account/${cid}">Account &amp; statement →</a>` : ""}</div></div>`;
  $("[data-cb=inv]", el).onclick = () => invoiceEditor({ B, clientId: cid });
  $("[data-cb=pay]", el).onclick = () => paymentEditor({ B, clientId: cid });
}

/* nav badge: overdue invoices */
async function refreshBillingBadge() {
  const b = $("#nb-billing"); if (!b) return;
  try {
    const [invoices, payments] = await Promise.all([api("invoices?limit=5000"), api("payments?limit=5000")]);
    const n = computeBilling({ clients: [], accounts: [], invoices, payments, settings: {} }).invoices.filter((i) => i.state === "overdue").length;
    b.hidden = !n; b.textContent = n; b.title = `${n} overdue invoice${n === 1 ? "" : "s"}`;
  } catch (e) { b.hidden = true; }
}

/* =====================================================================
   PRACTICE TAXES
   ===================================================================== */
const EXPENSE_CATEGORIES = ["Rent or lease", "Clinical supplies (needles, linens, moxa)", "Herbs & products for resale", "Equipment", "Insurance (malpractice, business)",
  "Licenses, dues & certification", "Continuing education", "Advertising & marketing", "Software & subscriptions", "Utilities & phone", "Office supplies",
  "Legal & professional fees", "Bank & card processing fees", "Contract labor", "Repairs & maintenance", "Car & travel", "Meals (business)", "Other"];
const TAX_KINDS = [["estimated_income", "Estimated income tax"], ["sales", "Sales tax"], ["payroll", "Payroll tax"], ["annual", "Annual return balance"], ["other", "Other"]];
const ENTITY_TYPES = ["", "Sole proprietor", "Single-member LLC", "Multi-member LLC", "S corporation", "C corporation", "Partnership", "Professional corporation"];
// US federal estimated-tax periods and due dates (IRS Form 1040-ES). A due date on a weekend moves to the next weekday.
function estimatedPeriods(year) {
  const shift = (iso) => { const d = new Date(iso + "T12:00"); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); };
  return [
    { q: "Q1", label: "Jan 1 – Mar 31", from: `${year}-01-01`, to: `${year}-03-31`, due: shift(`${year}-04-15`) },
    { q: "Q2", label: "Apr 1 – May 31", from: `${year}-04-01`, to: `${year}-05-31`, due: shift(`${year}-06-15`) },
    { q: "Q3", label: "Jun 1 – Aug 31", from: `${year}-06-01`, to: `${year}-08-31`, due: shift(`${year}-09-15`) },
    { q: "Q4", label: "Sep 1 – Dec 31", from: `${year}-09-01`, to: `${year}-12-31`, due: shift(`${year + 1}-01-15`) },
  ];
}
async function taxesView(yearArg) {
  const [payments, invoices, expenses, taxPays, settings] = await Promise.all([api("payments?limit=5000"), api("invoices?limit=5000"), api("expenses?limit=5000"), api("tax_payments?limit=5000"), api("settings")]);
  const T = today(), thisYear = +T.slice(0, 4);
  const years = [...new Set([thisYear, thisYear - 1, thisYear - 2, ...payments.map((p) => +(p.date || "").slice(0, 4)), ...expenses.map((e) => +(e.date || "").slice(0, 4)), ...taxPays.map((t) => +t.tax_year)].filter(Boolean))].sort((a, b) => b - a);
  const year = +yearArg || thisYear;
  const inYear = (d) => (d || "").startsWith(String(year));
  const pay = payments.filter((p) => inYear(p.date)), exp = expenses.filter((e) => inYear(e.date)), tp = taxPays.filter((t) => +t.tax_year === year);
  const ded = exp.filter((e) => +e.deductible !== 0);
  const S = (arr, f) => arr.reduce((s, x) => s + (f(x) || 0), 0);
  const receipts = S(pay, (p) => p.amount_cents), expTotal = S(ded, (e) => e.amount_cents), net = receipts - expTotal;
  const estPaid = S(tp.filter((t) => t.kind === "estimated_income"), (t) => t.amount_cents);
  const salesBilled = S(invoices.filter((i) => inYear(i.date) && i.status !== "void" && i.status !== "draft"), (i) => i.tax_cents);
  const salesPaid = S(tp.filter((t) => t.kind === "sales"), (t) => t.amount_cents);
  const pct = parseFloat(settings.tax_set_aside_pct);
  const profile = safeJson(settings.tax_profile, {});
  const per = estimatedPeriods(year).map((q) => {
    const inQ = (d) => d >= q.from && d <= q.to;
    const r = S(pay.filter((p) => inQ(p.date)), (p) => p.amount_cents), e = S(ded.filter((x) => inQ(x.date)), (x) => x.amount_cents);
    const paid = S(tp.filter((t) => t.kind === "estimated_income" && t.period === q.q), (t) => t.amount_cents);
    return { ...q, receipts: r, expenses: e, net: r - e, paid };
  });
  // by month for the chart
  const months = Array.from({ length: 12 }, (_, m) => { const k = `${year}-${String(m + 1).padStart(2, "0")}`;
    return { k, label: new Date(year, m, 1).toLocaleDateString(undefined, { month: "short" }), inc: S(pay.filter((p) => (p.date || "").startsWith(k)), (p) => p.amount_cents), exp: S(ded.filter((x) => (x.date || "").startsWith(k)), (x) => x.amount_cents) }; });
  const byCat = Object.entries(ded.reduce((m, e) => { const c = e.category || "Other"; m[c] = (m[c] || 0) + e.amount_cents; return m; }, {})).sort((a, b) => b[1] - a[1]);
  const setAside = pct > 0 ? Math.max(0, Math.round(net * pct / 100)) : null;
  const statusFor = (q) => q.paid > 0 ? `<span class="pill b-paid">Paid ${money(q.paid)}</span>` : q.due < T ? (q.net > 0 ? `<span class="pill b-overdue">No payment recorded</span>` : `<span class="muted small">—</span>`) :
    daysBetween(T, q.due) <= 30 ? `<span class="pill b-due">Due in ${daysBetween(T, q.due)} day${daysBetween(T, q.due) === 1 ? "" : "s"}</span>` : `<span class="pill b-upcoming">Upcoming</span>`;
  view().innerHTML = `<div class="page-head"><div><h1>Practice taxes</h1><p>Income, expenses and tax payments for your tax preparer.</p></div>
    <div class="row"><label class="small">Tax year <select id="tx-year">${[...new Set([...years, year])].sort((a, b) => b - a).map((y) => `<option ${y === year ? "selected" : ""}>${y}</option>`).join("")}</select></label>
      <button class="btn" id="tx-export">Export for accountant</button><button class="btn" id="tx-pay">Record tax payment</button><button class="btn primary" id="tx-exp">Add expense</button></div></div>
  <div class="stats">
    <div class="stat"><b>${money(receipts)}</b><span>Gross receipts (payments received)</span></div>
    <div class="stat"><b>${money(expTotal)}</b><span>Deductible expenses</span></div>
    <div class="stat"><b>${money(net)}</b><span>Net profit before tax (estimate)</span></div>
    <div class="stat"><b>${money(estPaid)}</b><span>Estimated tax paid for ${year}</span></div>
    ${setAside !== null ? `<div class="stat ${setAside - estPaid > 0 ? "alert" : ""}"><b>${money(Math.max(0, setAside - estPaid))}</b><span>Still to set aside at your ${pct}% rate</span></div>` : `<a class="stat" href="#" id="tx-pct"><b>—</b><span>Set a set-aside % to track tax savings</span></a>`}
  </div>
  <div class="card"><h3>Quarterly estimated tax <span class="small muted">US federal schedule</span></h3>
      <table class="tbl t-q"><thead><tr><th>Period</th><th class="num">Receipts</th><th class="num">Expenses</th><th class="num">Net</th><th>Payment due</th><th>Status</th></tr></thead><tbody>
      ${per.map((q) => `<tr><td><b>${q.q}</b> <span class="small muted">${q.label}</span></td><td class="num">${money(q.receipts)}</td><td class="num">${money(q.expenses)}</td><td class="num">${money(q.net)}</td><td>${fmtDate(q.due)}</td><td>${statusFor(q)}</td></tr>`).join("")}
      </tbody></table>
      <p class="small muted" style="margin-bottom:0">Due dates follow IRS Form 1040-ES and move to the next weekday if they fall on a weekend; holidays can move them too. Most states with an income tax use the same dates. Record payments with the matching period so they show here.</p></div>
  <div class="grid g2">
    <div class="card"><h3>Income and expenses by month</h3>${monthChart(months)}
      ${salesBilled || salesPaid ? `<dl class="kv" style="margin-top:12px"><dt>Sales tax billed</dt><dd>${money(salesBilled)}</dd><dt>Sales tax paid</dt><dd>${money(salesPaid)}</dd>${salesBilled - salesPaid > 0 ? `<dt>Owed (est.)</dt><dd class="warn">${money(salesBilled - salesPaid)}</dd>` : ""}</dl>` : ""}</div>
    <div class="card"><h3>Expenses by category</h3>${byCat.length ? `<div class="catbars">${byCat.map(([c, v]) => `<div class="catbar"><span>${h(c)}</span><div class="bar"><i style="width:${(100 * v / byCat[0][1]).toFixed(1)}%"></i></div><b>${money(v)}</b><em>${expTotal ? Math.round(100 * v / expTotal) : 0}%</em></div>`).join("")}</div>` : `<div class="empty">No expenses for ${year} yet.</div>`}</div>
  </div>
  <div class="card"><div class="row"><h3 class="grow" style="margin:0">Tax profile</h3><button class="btn sm" id="tx-prof">Edit</button></div>
      ${Object.values(profile).some(Boolean) ? `<dl class="kv">${[["Legal business name", profile.legal_name], ["Entity type", profile.entity], ["EIN", profile.ein], ["State tax ID", profile.state_id], ["Sales tax permit", profile.sales_permit], ["Tax year", profile.fiscal_year],
        ["Accountant", [profile.accountant, profile.accountant_email, profile.accountant_phone].filter(Boolean).join(" · ")], ["Notes", profile.notes]].filter(([, v]) => v).map(([k, v]) => `<dt>${k}</dt><dd>${h(v)}</dd>`).join("")}</dl>`
        : `<div class="empty small">Add your business name, entity type, tax IDs and accountant's details so they're in one place.</div>`}
      <p class="small muted">Set-aside rate: ${pct > 0 ? `${pct}% of net profit` : "not set"} · <a href="#" id="tx-pct2">change</a></p></div>
  <div class="card"><div class="row"><h3 class="grow" style="margin:0">Expenses ${year}</h3><select id="tx-cat"><option value="">All categories</option>${EXPENSE_CATEGORIES.map((c) => `<option>${h(c)}</option>`).join("")}</select></div>
    <div id="tx-exp-list" style="margin-top:10px"></div></div>
  <div class="card"><h3>Tax payments for ${year}</h3>${tp.length ? `<table class="tbl t-tp"><thead><tr><th>Date paid</th><th>Type</th><th>Period</th><th>Paid to</th><th class="num">Amount</th><th>Confirmation</th></tr></thead><tbody>
    ${tp.map((t) => `<tr class="click" data-tp="${t.id}"><td>${fmtDate(t.date)}</td><td>${h((TAX_KINDS.find(([k]) => k === t.kind) || [, t.kind])[1])}</td><td>${h(t.period || "")}</td><td>${h(t.agency || "")}</td><td class="num"><b>${money(t.amount_cents)}</b></td><td class="muted">${h(t.confirmation || "")}</td></tr>`).join("")}</tbody></table>` : `<div class="empty">No tax payments recorded for ${year}.</div>`}</div>
  <p class="small muted">These figures organise your records; they are not tax advice. Receipts are counted when money is received (cash basis) and refunds reduce them. Check with your accountant or tax preparer before filing or paying.</p>`;
  let showAll = false;
  const paintExp = () => {
    const cat = $("#tx-cat").value, all = exp.filter((e) => !cat || e.category === cat), rows = showAll ? all : all.slice(0, 25);
    $("#tx-exp-list").innerHTML = rows.length ? `<table class="tbl t-exp"><thead><tr><th>Date</th><th>Vendor</th><th>Category</th><th>Description</th><th class="num">Amount</th><th>Deductible</th></tr></thead><tbody>
      ${rows.map((e) => `<tr class="click" data-exp="${e.id}"><td>${fmtDate(e.date)}</td><td>${h(e.vendor || "")}</td><td>${h(e.category || "")}</td><td class="muted">${h(e.description || "")}</td><td class="num"><b>${money(e.amount_cents)}</b></td><td>${+e.deductible !== 0 ? "Yes" : '<span class="muted">No</span>'}</td></tr>`).join("")}
      </tbody><tfoot><tr><td colspan="4"><b>Total${cat ? ` · ${h(cat)}` : ""}</b> <span class="small muted">${all.length} expense${all.length === 1 ? "" : "s"}</span></td><td class="num"><b>${money(S(all, (e) => e.amount_cents))}</b></td><td></td></tr></tfoot></table>
      ${all.length > rows.length ? `<div class="row" style="margin-top:8px"><button class="btn sm" id="tx-more">Show all ${all.length}</button></div>` : ""}` : `<div class="empty">No expenses${cat ? " in this category" : ""} for ${year}.</div>`;
    if ($("#tx-more")) $("#tx-more").onclick = () => { showAll = true; paintExp(); };
    $$("tr[data-exp]").forEach((r) => r.onclick = () => expenseEditor(exp.find((e) => e.id === +r.dataset.exp)));
  };
  $("#tx-cat").onchange = paintExp; paintExp();
  $("#tx-year").onchange = (e) => { location.hash = `#/taxes/${e.target.value}`; };
  $("#tx-exp").onclick = () => expenseEditor(null, year);
  $("#tx-pay").onclick = () => taxPaymentEditor(null, year);
  $$("tr[data-tp]").forEach((r) => r.onclick = () => taxPaymentEditor(tp.find((t) => t.id === +r.dataset.tp), year));
  $("#tx-prof").onclick = () => taxProfileEditor(profile);
  const pctEdit = (e) => { e.preventDefault(); openModal({ title: "Tax set-aside rate", values: { tax_set_aside_pct: settings.tax_set_aside_pct || "" }, fields: [{ k: "tax_set_aside_pct", label: "Percent of net profit to put aside for taxes", type: "number", hint: "Ask your accountant what fits you; leave blank to hide." }],
    onSave: async (v) => { await api("settings", { method: "PUT", body: v }); route(); } }); };
  $("#tx-pct") && ($("#tx-pct").onclick = pctEdit); $("#tx-pct2").onclick = pctEdit;
  $("#tx-export").onclick = () => taxExportMenu({ year, pay, exp, tp, per, byCat, receipts, expTotal, net, estPaid, salesBilled, salesPaid, profile, invoices });
}
function monthChart(months) {
  const raw = Math.max(100, ...months.flatMap((m) => [m.inc, m.exp]));
  const mag = Math.pow(10, Math.floor(Math.log10(raw))), max = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((v) => v >= raw);
  const tick = (c) => c >= 100000 ? "$" + (c / 100000).toFixed(c % 100000 ? 1 : 0) + "k" : "$" + Math.round(c / 100);
  const W = 560, H = 190, P = 40, bw = (W - P) / 12;
  const y = (v) => H - 22 - (H - 40) * v / max;
  return `<svg class="mchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Income and expenses by month">
    ${[0, .5, 1].map((t) => `<line x1="${P}" x2="${W}" y1="${y(max * t)}" y2="${y(max * t)}" class="mc-grid"/><text x="${P - 4}" y="${y(max * t) + 4}" class="mc-ax" text-anchor="end">${tick(max * t)}</text>`).join("")}
    ${months.map((m, i) => { const x = P + i * bw + 4, w = (bw - 10) / 2;
      return `<g data-tip="<b>${m.label}</b><br>Income ${money(m.inc)}<br>Expenses ${money(m.exp)}"><rect x="${x}" y="${y(m.inc)}" width="${w}" height="${Math.max(0, H - 22 - y(m.inc))}" rx="2" class="mc-inc"/>
        <rect x="${x + w + 2}" y="${y(m.exp)}" width="${w}" height="${Math.max(0, H - 22 - y(m.exp))}" rx="2" class="mc-exp"/><rect x="${x - 2}" y="0" width="${bw}" height="${H}" fill="transparent"/>
        <text x="${x + w}" y="${H - 6}" class="mc-ax" text-anchor="middle">${m.label}</text></g>`; }).join("")}
  </svg><div class="mc-legend small"><span><i class="mc-inc"></i>Income received</span><span><i class="mc-exp"></i>Deductible expenses</span></div>
  <details class="small"><summary>Show as table</summary><table class="tbl"><thead><tr><th>Month</th><th class="num">Income</th><th class="num">Expenses</th></tr></thead><tbody>${months.map((m) => `<tr><td>${m.label}</td><td class="num">${money(m.inc)}</td><td class="num">${money(m.exp)}</td></tr>`).join("")}</tbody></table></details>`;
}
function expenseEditor(e, year) {
  const v0 = e ? { ...e, amount: centsInput(e.amount_cents), deductible: String(+e.deductible !== 0 ? 1 : 0) } : { date: year && year !== +today().slice(0, 4) ? `${year}-12-31` : today(), deductible: "1", method: "card" };
  const m = openModal({ title: e ? "Edit expense" : "Add expense", values: v0, fields: [
    { k: "date", label: "Date", type: "date" }, { k: "amount", label: "Amount ($)", req: true },
    { k: "vendor", label: "Vendor / paid to" }, { k: "category", label: "Category", type: "select", opts: EXPENSE_CATEGORIES.map((c) => [c, c]) },
    { k: "description", label: "Description", full: true },
    { k: "method", label: "Paid with", type: "select", opts: PAY_METHODS.filter(([k]) => !["insurance", "hsa_fsa"].includes(k)) },
    { k: "deductible", label: "Business expense?", type: "select", opts: [["1", "Yes, deductible"], ["0", "No / personal"]] },
    { k: "receipt", label: "Receipt kept where", full: true, hint: "e.g. Receipts folder 2026, email, shoebox" }, { k: "notes", label: "Notes", full: true }],
    extra: e ? `<div class="full"><button type="button" class="btn sm danger" id="ex-del">Delete expense</button></div>` : "",
    onSave: async (v) => {
      const body = { ...v, amount_cents: toCents(v.amount), deductible: +v.deductible }; delete body.amount;
      if (!body.amount_cents) { toast("Enter an amount"); throw new Error("amount"); }
      if (e) await api(`expenses/${e.id}`, { method: "PUT", body }); else await api("expenses", { method: "POST", body });
      toast("Expense saved"); route();
    } });
  if (e) $("#ex-del", m.bg).onclick = async () => { if (confirmBox("Delete this expense?")) { await api(`expenses/${e.id}`, { method: "DELETE" }); m.close(); route(); } };
}
function taxPaymentEditor(t, year) {
  const per = estimatedPeriods(year || +today().slice(0, 4));
  const guessQ = (per.find((q) => today() <= q.due) || per[3]).q;
  const v0 = t ? { ...t, amount: centsInput(t.amount_cents), tax_year: String(t.tax_year) } : { date: today(), tax_year: String(year || today().slice(0, 4)), kind: "estimated_income", period: guessQ, agency: "IRS" };
  const m = openModal({ title: t ? "Edit tax payment" : "Record tax payment", values: v0, fields: [
    { k: "kind", label: "Type", type: "select", opts: TAX_KINDS }, { k: "amount", label: "Amount ($)", req: true },
    { k: "date", label: "Date paid", type: "date" }, { k: "tax_year", label: "For tax year", type: "number" },
    { k: "period", label: "Period", type: "select", opts: [["Q1", "Q1 (due Apr 15)"], ["Q2", "Q2 (due Jun 15)"], ["Q3", "Q3 (due Sep 15)"], ["Q4", "Q4 (due Jan 15)"], ["Annual", "Annual"], ...["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"].map((x) => [x, x])] },
    { k: "agency", label: "Paid to", list: "tax-agencies", hint: "IRS, your state, city..." },
    { k: "confirmation", label: "Confirmation number", full: true }, { k: "notes", label: "Notes", full: true }],
    extra: `<datalist id="tax-agencies"><option value="IRS"><option value="State department of revenue"><option value="City / local"><option value="State sales tax"></datalist>` + (t ? `<div class="full"><button type="button" class="btn sm danger" id="tp-del">Delete payment</button></div>` : ""),
    onSave: async (v) => {
      const body = { ...v, amount_cents: toCents(v.amount), tax_year: +v.tax_year }; delete body.amount;
      if (!body.amount_cents) { toast("Enter an amount"); throw new Error("amount"); }
      if (t) await api(`tax_payments/${t.id}`, { method: "PUT", body }); else await api("tax_payments", { method: "POST", body });
      toast("Tax payment saved"); route();
    } });
  if (t) $("#tp-del", m.bg).onclick = async () => { if (confirmBox("Delete this tax payment?")) { await api(`tax_payments/${t.id}`, { method: "DELETE" }); m.close(); route(); } };
}
function taxProfileEditor(p) {
  openModal({ title: "Tax profile", wide: true, values: p, fields: [
    { k: "legal_name", label: "Legal business name", full: true }, { k: "entity", label: "Entity type", type: "select", opts: ENTITY_TYPES.map((x) => [x, x || "Choose..."]) },
    { k: "fiscal_year", label: "Tax year", hint: "Calendar year for most practices" }, { k: "ein", label: "EIN", hint: "Kept only on this computer" }, { k: "state_id", label: "State tax ID" },
    { k: "sales_permit", label: "Sales tax permit no." }, { k: "accountant", label: "Accountant / preparer" }, { k: "accountant_email", label: "Accountant email" }, { k: "accountant_phone", label: "Accountant phone" },
    { k: "notes", label: "Notes", type: "textarea", full: true, hint: "Filing reminders, home-office details, mileage method..." }],
  onSave: async (v) => { await api("settings", { method: "PUT", body: { tax_profile: JSON.stringify(v) } }); toast("Tax profile saved"); route(); } });
}
function taxExportMenu(d) {
  const y = d.year, c2 = (c) => (c / 100).toFixed(2);
  const files = {
    summary: () => downloadCsv(`tax-summary-${y}.csv`, [["MeridianDesk tax summary", y], [], ["Gross receipts", c2(d.receipts)], ["Deductible expenses", c2(d.expTotal)], ["Net profit (estimate)", c2(d.net)], ["Estimated tax paid", c2(d.estPaid)], ["Sales tax billed", c2(d.salesBilled)], ["Sales tax paid", c2(d.salesPaid)], [],
      ["Period", "Receipts", "Expenses", "Net", "Due date", "Estimated tax paid"], ...d.per.map((q) => [`${q.q} (${q.label})`, c2(q.receipts), c2(q.expenses), c2(q.net), q.due, c2(q.paid)]), [], ["Expense category", "Amount"], ...d.byCat.map(([k, v]) => [k, c2(v)])]),
    income: () => downloadCsv(`income-${y}.csv`, [["Date", "Patient / payer", "Amount", "Method", "Reference"], ...d.pay.slice().sort((a, b) => (a.date || "").localeCompare(b.date || "")).map((p) => [p.date, p.payer || "", c2(p.amount_cents), payMethod(p.method), p.reference || ""])]),
    expenses: () => downloadCsv(`expenses-${y}.csv`, [["Date", "Vendor", "Category", "Description", "Amount", "Deductible", "Paid with", "Receipt"], ...d.exp.slice().sort((a, b) => (a.date || "").localeCompare(b.date || "")).map((e) => [e.date, e.vendor || "", e.category || "", e.description || "", c2(e.amount_cents), +e.deductible !== 0 ? "Yes" : "No", payMethod(e.method), e.receipt || ""])]),
    taxpay: () => downloadCsv(`tax-payments-${y}.csv`, [["Date", "Type", "Tax year", "Period", "Paid to", "Amount", "Confirmation"], ...d.tp.map((t) => [t.date, (TAX_KINDS.find(([k]) => k === t.kind) || [, t.kind])[1], t.tax_year, t.period || "", t.agency || "", c2(t.amount_cents), t.confirmation || ""])]),
  };
  const m = openModal({ title: `Export ${y} for your accountant`, fields: [], saveLabel: "Download all", extra: `<div class="full"><p class="small muted" style="margin-top:0">Spreadsheet files (CSV) that open in Excel, Numbers or Google Sheets.</p>
    <div class="exp-list">${[["summary", "Summary", "Totals, quarters and expense categories"], ["income", "Income", `${d.pay.length} payments received`], ["expenses", "Expenses", `${d.exp.length} expenses`], ["taxpay", "Tax payments", `${d.tp.length} payments`]]
      .map(([k, t, s]) => `<button type="button" class="btn" data-dl="${k}"><b>${t}</b><span class="small muted">${s}</span></button>`).join("")}</div></div>`,
    onSave: async () => { for (const f of Object.values(files)) { f(); await new Promise((r) => setTimeout(r, 300)); } } });
  $$("[data-dl]", m.bg).forEach((b) => b.onclick = () => files[b.dataset.dl]());
}
