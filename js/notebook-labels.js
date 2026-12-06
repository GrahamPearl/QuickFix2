/**
 * notebook-labels.js — controller for notebook-labels.html ("Notebook IDs").
 * Permission: "printNotebookLabels" (json/usertypes.json + pages.js). Read-only page: it reads the cached
 * roster and writes nothing to Firestore, so no new Rules are needed (staff-office already reads students).
 * Layout settings are remembered per browser (localStorage).
 */
import { guardCurrentPage } from "./pages.js";
import { getAllStudents } from "./data-service.js";
import { filterStudents, sortStudents } from "./search.js";
import { escapeHtml as esc } from "./html.js";
import * as F from "./notebook-labels-form.js";
import { LABEL_CSS, pageHtml, printDocument, fallbackHandler } from "./notebook-labels-render.js";

const $ = (id) => document.getElementById(id);
const say = (id, t, c = "") => { $(id).className = `plan-msg ${c}`; $(id).textContent = t; };
const { IMAGE_BASE_URL, PHOTO_VERSION = "" } = window.APP_CONFIG;
const ver = PHOTO_VERSION ? `?v=${encodeURIComponent(PHOTO_VERSION)}` : "";
const photoUrl = (f) => (f ? IMAGE_BASE_URL + encodeURI(f) + ver : "");
const SAVE_KEY = "hhs_notebook_labels_v1";

// form control id -> config key
const MAP = {
  cols: "cols", rows: "rows", mTop: "marginTop", mBottom: "marginBottom", mLeft: "marginLeft", mRight: "marginRight",
  gapX: "gapX", gapY: "gapY", offX: "offsetX", offY: "offsetY", copies: "copies", nameFmt: "nameFormat", genderFmt: "genderFormat",
  headerText: "headerText", customLine: "customLine", photoPct: "photoPct", photoShape: "photoShape", fontPt: "fontPt",
  barH: "barHeightMm", barW: "barWidthPct",
};

const S = { roster: [], byAdmin: new Map(), list: [], off: new Set(), used: new Set() };
const id = (s) => String(s.adminNo);

document.addEventListener("error", fallbackHandler, true);

/* ---------- startup ---------- */
const g = await guardCurrentPage();
if (g) {
  try {
    S.roster = (await getAllStudents()).filter((s) => s?.adminNo);
    S.roster.forEach((s) => S.byAdmin.set(id(s), s));
    $("gate").style.display = "none";
    $("app").classList.remove("is-hidden");
    $("userBadge").textContent = g.user.email;
    $("userBadge").classList.remove("is-hidden");
    const st = document.createElement("style");
    st.textContent = LABEL_CSS;
    document.head.appendChild(st);

    const grades = [...new Set(S.roster.map((s) => String(s.grade)).filter(Boolean))].sort((a, b) => a - b);
    $("gradeSel").innerHTML = `<option value="">Grade…</option>` + grades.map((x) => `<option value="${esc(x)}">Grade ${esc(x)}</option>`).join("");
    $("xBox").innerHTML = F.extraFieldKeys(S.roster)
      .map((k) => `<label class="imp-inline"><input type="checkbox" class="cfg" name="xf" value="${esc(k)}"> ${esc(F.fieldLabel(k))}</label>`).join("");
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}"); } catch { /* ignore */ }
    writeConfig(F.normaliseConfig(saved));
    renderList();
    render();
  } catch (err) {
    console.error(err);
    $("gate").innerHTML = `<p class="error-text">Could not load data: ${esc(err.message)}</p>`;
  }
}

/* ---------- config <-> form ---------- */
function readConfig() {
  const raw = Object.fromEntries(Object.entries(MAP).map(([ctl, key]) => [key, $(ctl).value]));
  raw.fields = Object.fromEntries(Object.keys(F.DEFAULTS.fields).map((k) => [k, $(`f_${k}`).checked]));
  raw.extras = [...document.querySelectorAll('input[name="xf"]:checked')].map((i) => i.value);
  raw.guides = $("guides").checked;
  return F.normaliseConfig(raw);
}

function writeConfig(c) {
  Object.entries(MAP).forEach(([ctl, key]) => { $(ctl).value = c[key]; });
  Object.keys(c.fields).forEach((k) => { $(`f_${k}`).checked = c.fields[k]; });
  document.querySelectorAll('input[name="xf"]').forEach((i) => { i.checked = c.extras.includes(i.value); });
  $("guides").checked = c.guides;
}

/* ---------- choosing learners ---------- */
function ordered() {
  const mode = $("sortSel").value;
  if (mode === "added") return [...S.list];
  const byName = sortStudents(S.list);
  return mode === "name" ? byName : byName.sort((a, b) => F.clsOf(a).localeCompare(F.clsOf(b), undefined, { numeric: true }));
}

function add(students) {
  const have = new Set(S.list.map(id));
  let n = 0;
  students.forEach((s) => { if (!have.has(id(s))) { S.list.push(s); have.add(id(s)); n++; } });
  renderList(); render();
  return n;
}

$("stuSearch").addEventListener("input", () => {
  const term = $("stuSearch").value.trim();
  if (term.length < 2) { $("stuMatches").innerHTML = ""; return; }
  $("stuMatches").innerHTML = sortStudents(filterStudents(S.roster, { term, field: "auto" })).slice(0, 8).map((s) =>
    `<button type="button" class="btn btn-ghost nb-match" data-adm="${esc(id(s))}">${esc(s.lastName)}, ${esc(s.firstName)} · Gr ${esc(s.grade)} · ${esc(F.clsOf(s))} · <span class="mono">${esc(id(s))}</span></button>`).join("");
});
$("stuMatches").addEventListener("click", (e) => {
  const b = e.target.closest("[data-adm]");
  if (!b) return;
  const n = add([S.byAdmin.get(b.dataset.adm)]);
  say("addMsg", n ? "Learner added." : "That learner is already in the list.", n ? "ok" : "warn");
  $("stuMatches").innerHTML = ""; $("stuSearch").value = "";
});

$("gradeSel").addEventListener("change", () => {
  const g2 = $("gradeSel").value;
  const classes = [...new Set(S.roster.filter((s) => String(s.grade) === g2).map(F.clsOf).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  $("classSel").innerHTML = `<option value="">Whole grade</option>` + classes.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
});

$("addClassBtn").addEventListener("click", () => {
  const gr = $("gradeSel").value, cl = $("classSel").value;
  if (!gr) return say("addMsg", "Choose a grade first.", "warn");
  const list = S.roster.filter((s) => String(s.grade) === gr && (!cl || F.clsOf(s) === cl));
  if (list.length > 200 && !confirm(`Add all ${list.length} learners of Grade ${gr}?`)) return;
  const n = add(list);
  say("addMsg", `${n} learner(s) added from ${cl || `Grade ${gr}`}${n < list.length ? ` (${list.length - n} already in the list)` : ""}.`, "ok");
});

$("bulkAddBtn").addEventListener("click", () => {
  const { valid, invalid } = F.parseAdminNos($("bulkIn").value);
  if (!valid.length && !invalid.length) return say("addMsg", "Paste one or more admin numbers first.", "warn");
  const found = valid.map((a) => S.byAdmin.get(a)).filter(Boolean);
  const missing = valid.filter((a) => !S.byAdmin.has(a));
  const n = add(found);
  const bad = [...missing, ...invalid];
  say("addMsg", `${n} learner(s) added.${bad.length ? ` Not found or not valid: ${bad.join(", ")}.` : ""}`, bad.length ? "warn" : "ok");
  $("bulkIn").value = bad.join(", ");
});

function renderList() {
  const rows = ordered();
  $("selBody").innerHTML = rows.map((s) => {
    const k = id(s), on = !S.off.has(k), src = photoUrl(s.photo), ini = F.initialsOf(s);
    const photo = src
      ? `<img class="nb-thumb" loading="lazy" src="${esc(src)}" alt="" data-ini="${esc(ini)}" data-cls="" style="width:28px;height:36px">`
      : `<span class="nb-ini" style="width:28px;height:36px">${esc(ini)}</span>`;
    return `<tr class="${on ? "" : "is-unselected"}" data-id="${esc(k)}"><td><input type="checkbox" class="sel-chk" ${on ? "checked" : ""}></td>
      <td>${photo}</td><td>${esc(F.nameOf(s, "surname-first"))}</td><td>${esc(F.clsOf(s))}</td><td class="mono">${esc(k)}</td>
      <td><button type="button" class="cand-remove" data-rm="${esc(k)}" aria-label="Remove">&times;</button></td></tr>`;
  }).join("") || `<tr><td colspan="6" class="empty-hint">No learners yet. Search, add a class or paste admin numbers above.</td></tr>`;
  const ticked = rows.filter((s) => !S.off.has(id(s))).length;
  $("selCount").textContent = rows.length ? `(${ticked} of ${rows.length} ticked)` : "";
}

$("selBody").addEventListener("change", (e) => {
  const tr = e.target.closest("tr");
  if (!tr || !e.target.classList.contains("sel-chk")) return;
  e.target.checked ? S.off.delete(tr.dataset.id) : S.off.add(tr.dataset.id);
  tr.classList.toggle("is-unselected", !e.target.checked);
  renderList(); render();
});
$("selBody").addEventListener("click", (e) => {
  const k = e.target.dataset.rm;
  if (!k) return;
  S.list = S.list.filter((s) => id(s) !== k); S.off.delete(k);
  renderList(); render();
});
$("selAllBtn").addEventListener("click", () => { S.off.clear(); renderList(); render(); });
$("selNoneBtn").addEventListener("click", () => { S.off = new Set(S.list.map(id)); renderList(); render(); });
$("clearBtn").addEventListener("click", () => {
  if (!S.list.length || !confirm("Remove all learners from the list?")) return;
  S.list = []; S.off.clear(); renderList(); render();
});
$("sortSel").addEventListener("change", () => { renderList(); render(); });

/* ---------- preview ---------- */
function build() {
  const cfg = readConfig(), geo = F.geometry(cfg);
  const people = ordered().filter((s) => !S.off.has(id(s)));
  const items = F.expand(people, cfg.copies);
  return { cfg, geo, people, items, pages: F.paginate(items, geo.perPage, S.used) };
}

let timer = null;
const schedule = () => { clearTimeout(timer); timer = setTimeout(render, 150); };

function render() {
  const { cfg, geo, items, pages } = build();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(cfg)); } catch { /* ignore */ }
  $("layoutInfo").textContent = `Label size ${geo.w.toFixed(1)} × ${geo.h.toFixed(1)} mm · ${geo.perPage} labels per page`;
  const problems = F.configProblems(cfg, geo);
  const warns = [...problems];
  const sample = items[0] ? id(items[0]) : "15332";
  if (cfg.fields.barcode && F.moduleMm(sample, F.barWidthMm(cfg, geo)) < F.MIN_MODULE_MM) {
    warns.push("The barcode is narrow and may not scan. Increase the barcode width or use fewer columns.");
  }
  say("printMsg", warns.join(" "), problems.length ? "err" : warns.length ? "warn" : "");
  $("sheetInfo").textContent = items.length
    ? `${items.length} label(s) on ${pages.length} page(s)${S.used.size ? ` · ${S.used.size} label(s) skipped on page 1` : ""}`
    : "Nothing to print yet. Tick at least one learner.";
  $("printBtn").disabled = !items.length || problems.length > 0;
  $("preview").style.zoom = Number($("zoomSel").value) / 100;
  $("preview").innerHTML = pages.map((slots, n) => pageHtml(slots, cfg, geo, { preview: true, first: n === 0, photoUrl })).join("");
}

$("app").addEventListener("input", (e) => {
  if (!e.target.classList.contains("cfg")) return;
  schedule();
});
$("app").addEventListener("change", (e) => {
  if (!e.target.classList.contains("cfg")) return;
  if (e.target.id === "cols" || e.target.id === "rows") S.used.clear(); // slot numbers change with the grid
  schedule();
});
$("zoomSel").addEventListener("change", render);
$("resetUsedBtn").addEventListener("click", () => { S.used.clear(); render(); });
$("resetCfgBtn").addEventListener("click", () => { writeConfig(F.normaliseConfig({})); S.used.clear(); render(); });

// Click a slot on page 1 to mark it as already used (peeled) on a part-used sheet.
$("preview").addEventListener("click", (e) => {
  const el = e.target.closest("[data-slot]");
  if (!el) return;
  const i = Number(el.dataset.slot);
  S.used.has(i) ? S.used.delete(i) : S.used.add(i);
  render();
});

/* ---------- print ---------- */
$("printBtn").addEventListener("click", () => {
  const { cfg, geo, items, pages } = build();
  if (!items.length) return say("printMsg", "Tick at least one learner.", "warn");
  if (F.configProblems(cfg, geo).length) return;
  const w = window.open("", "_blank");
  if (!w) return say("printMsg", "Pop-up blocked. Allow pop-ups for this site and try again.", "err");
  const html = pages.map((slots) => pageHtml(slots, cfg, geo, { preview: false, first: false, photoUrl })).join("");
  w.document.write(printDocument(html, "Notebook labels"));
  w.document.close();
  say("printMsg", `Sent ${items.length} label(s) on ${pages.length} page(s) to the print dialog. Print at 100% (Actual size) with margins set to None.`, "ok");
});
