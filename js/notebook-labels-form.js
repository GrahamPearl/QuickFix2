/**
 * notebook-labels-form.js
 * Pure helpers for the Notebook IDs label sheets. No DOM, no network.
 * Sheet = A4 portrait, cols x rows labels, mm units. Barcode = Code 128 (subset B) of the admin number.
 */

export const A4 = { w: 210, h: 297 };
export const PAD = 2; // inner padding of a label, mm
export const MIN_MODULE_MM = 0.25; // narrowest bar a typical scanner reads reliably

export const DEFAULTS = Object.freeze({
  cols: 2, rows: 4,
  marginTop: 10, marginBottom: 10, marginLeft: 10, marginRight: 10, gapX: 2, gapY: 2,
  offsetX: 0, offsetY: 0, copies: 1,
  nameFormat: "first-last", genderFormat: "full",
  fields: { name: true, photo: true, class: true, admin: true, gender: true, barcode: true },
  extras: [], headerText: "", customLine: "",
  photoPct: 40, photoShape: "portrait", fontPt: 11, barHeightMm: 9, barWidthPct: 85, guides: false,
});

const num = (v, d) => (v === "" || v === null || v === undefined || !Number.isFinite(Number(v)) ? d : Number(v));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r1 = (v) => Math.round(v * 10) / 10;

/** Always returns a complete, in-range config. */
export function normaliseConfig(c = {}) {
  const d = DEFAULTS;
  const n = (k, lo, hi) => clamp(num(c[k], d[k]), lo, hi);
  const pick = (v, list, dflt) => (list.includes(v) ? v : dflt);
  return {
    cols: Math.round(n("cols", 1, 4)), rows: Math.round(n("rows", 1, 10)),
    marginTop: n("marginTop", 0, 60), marginBottom: n("marginBottom", 0, 60),
    marginLeft: n("marginLeft", 0, 60), marginRight: n("marginRight", 0, 60),
    gapX: n("gapX", 0, 30), gapY: n("gapY", 0, 30), offsetX: n("offsetX", -10, 10), offsetY: n("offsetY", -10, 10),
    copies: Math.round(n("copies", 1, 12)),
    nameFormat: pick(c.nameFormat, ["first-last", "surname-first", "first-SURNAME"], d.nameFormat),
    genderFormat: pick(c.genderFormat, ["full", "letter"], d.genderFormat),
    fields: Object.fromEntries(Object.keys(d.fields).map((k) => [k, c.fields && k in c.fields ? Boolean(c.fields[k]) : d.fields[k]])),
    extras: Array.isArray(c.extras) ? c.extras.map(String) : [],
    headerText: String(c.headerText ?? "").slice(0, 60), customLine: String(c.customLine ?? "").slice(0, 80),
    photoPct: n("photoPct", 10, 70), photoShape: pick(c.photoShape, ["portrait", "square", "round"], d.photoShape),
    fontPt: n("fontPt", 6, 20), barHeightMm: n("barHeightMm", 4, 25), barWidthPct: n("barWidthPct", 40, 100),
    guides: Boolean(c.guides),
  };
}

/* ---------- geometry ---------- */
export function geometry(cfg) {
  return {
    w: (A4.w - cfg.marginLeft - cfg.marginRight - cfg.gapX * (cfg.cols - 1)) / cfg.cols,
    h: (A4.h - cfg.marginTop - cfg.marginBottom - cfg.gapY * (cfg.rows - 1)) / cfg.rows,
    perPage: cfg.cols * cfg.rows,
  };
}

export function slotPosition(cfg, geo, i) {
  const r = Math.floor(i / cfg.cols), c = i % cfg.cols;
  return {
    left: cfg.marginLeft + cfg.offsetX + c * (geo.w + cfg.gapX),
    top: cfg.marginTop + cfg.offsetY + r * (geo.h + cfg.gapY),
  };
}

export function photoSize(cfg, geo) {
  const maxW = geo.w - PAD * 2 - 2;
  let h = (geo.h * cfg.photoPct) / 100;
  let w = cfg.photoShape === "portrait" ? h * 0.75 : h;
  if (w > maxW) { const k = maxW / w; w *= k; h *= k; }
  return { w: r1(w), h: r1(h) };
}

export const barWidthMm = (cfg, geo) => Math.round((geo.w - PAD * 2) * cfg.barWidthPct) / 100;

/** Returns a list of problems (empty = valid). */
export function configProblems(cfg, geo = geometry(cfg)) {
  const p = [];
  if (geo.w < 25 || geo.h < 20) p.push("The labels would be too small. Reduce the margins, gaps, columns or rows.");
  if (geo.w * cfg.cols + 0 > A4.w) p.push("The layout is wider than the page.");
  return p;
}

/* ---------- pagination ---------- */
export const USED = "used";

export const expand = (students, copies) => students.flatMap((s) => Array(copies).fill(s));

/**
 * Splits labels over pages. `used` = slot numbers on page 1 that are already peeled (kept empty).
 * Always returns at least one page. Each page is an array of perPage entries: student | USED | null.
 */
export function paginate(items, perPage, used = new Set()) {
  const pages = [];
  let i = 0;
  do {
    const first = pages.length === 0;
    const slots = [];
    for (let s = 0; s < perPage; s++) {
      if (first && used.has(s)) slots.push(USED);
      else slots.push(i < items.length ? items[i++] : null);
    }
    pages.push(slots);
  } while (i < items.length);
  return pages;
}

/* ---------- student fields ---------- */
export const clsOf = (s) => String(s?.registrationClass || s?.class || "").trim();
export const initialsOf = (s) => `${(s.firstName || "?")[0]}${(s.lastName || "?")[0]}`.toUpperCase();

export function nameOf(s, fmt = "first-last") {
  const f = String(s.firstName || "").trim(), l = String(s.lastName || "").trim();
  if (!f && !l) return String(s.fullName || s.adminNo);
  if (fmt === "surname-first") return [l.toUpperCase(), f].filter(Boolean).join(", ");
  if (fmt === "first-SURNAME") return [f, l.toUpperCase()].filter(Boolean).join(" ");
  return [f, l].filter(Boolean).join(" ");
}

export function genderText(s, fmt = "full") {
  const g = String(s.gender || "").trim();
  return fmt === "letter" && g ? g[0].toUpperCase() : g;
}

// Fields the label draws itself, plus technical ones that are never worth printing.
const CORE = new Set(["adminNo", "firstName", "lastName", "fullName", "class", "registrationClass", "gender", "photo", "id", "searchTokens"]);
const isEmpty = (v) => v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length) ||
  (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length);

/** Every other field that holds data on at least one student, so future fields appear automatically. */
export function extraFieldKeys(students) {
  const keys = new Set();
  students.forEach((s) => Object.keys(s).forEach((k) => { if (!CORE.has(k) && !isEmpty(s[k])) keys.add(k); }));
  return [...keys].sort();
}

const LABELS = { subjectsSummary: "Subjects", enrollments: "Subject details", agegroup: "Age group", teams: "Teams", birthdate: "Birthdate" };
export const fieldLabel = (k) => LABELS[k] || k.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

const teamText = (t) => (t.teamName
  ? `${t.teamName}${t.ageGroup ? ` ${t.ageGroup}` : ""}${t.role && t.role !== "Member" ? ` (${t.role})` : ""}`
  : Object.values(t).join(" "));

/** Plain text for any field value (strings, numbers, arrays, objects). "" = nothing to print. */
export function formatValue(key, v) {
  if (isEmpty(v)) return "";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.map((x) => (x && typeof x === "object" ? teamText(x) : String(x))).filter(Boolean).join(", ");
  if (typeof v === "object") {
    if (key === "enrollments") {
      return Object.values(v)
        .map((e) => `${[e?.subject, e?.teacher].filter(Boolean).join(" – ")}${e?.line ? ` (L${e.line})` : ""}`)
        .filter(Boolean).join("; ");
    }
    return Object.entries(v).map(([k, x]) => [k, formatValue(k, x)]).filter(([, t]) => t)
      .map(([k, t]) => `${fieldLabel(k)}: ${t}`).join("; ");
  }
  return String(v);
}

/** "15332, 14944 15216" -> { valid: ["15332", ...], invalid: [...] } (1-6 digits, padded to 5). */
export function parseAdminNos(text) {
  const valid = [], invalid = [];
  String(text).split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean).forEach((t) => {
    if (!/^\d{1,6}$/.test(t)) invalid.push(t);
    else valid.push(t.padStart(5, "0"));
  });
  return { valid: [...new Set(valid)], invalid };
}

/* ---------- Code 128 (subset B) ---------- */
// bar/space widths for symbol values 0-105, then the stop pattern (index 106)
const P = ("212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 " +
  "123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 " +
  "232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 " +
  "313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 " +
  "111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 " +
  "111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 " +
  "114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112").split(" ");

/** Widths string (bar, space, bar...) for the text, or null if it holds characters Code 128 B cannot encode. */
export function code128B(text) {
  const s = String(text ?? "");
  if (!s || [...s].some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) > 126)) return null;
  const vals = [104, ...[...s].map((ch) => ch.charCodeAt(0) - 32)];
  const sum = vals.reduce((a, v, i) => a + (i === 0 ? v : v * i), 0);
  vals.push(sum % 103, 106);
  return vals.map((v) => P[v]).join("");
}

const QUIET = 10; // modules of white space each side
const modulesOf = (w) => [...w].reduce((a, d) => a + Number(d), 0) + QUIET * 2;

/** Width of one bar in mm when the whole symbol (with quiet zones) is widthMm wide. */
export function moduleMm(text, widthMm) {
  const w = code128B(text);
  return w ? widthMm / modulesOf(w) : 0;
}

/** Inline SVG of the barcode, sized in mm. "" if the text cannot be encoded. */
export function barcodeSvg(text, widthMm, heightMm) {
  const w = code128B(text);
  if (!w) return "";
  let x = QUIET, bar = true, rects = "";
  for (const d of w) {
    const n = Number(d);
    if (bar) rects += `<rect x="${x}" y="0" width="${n}" height="1"/>`;
    x += n; bar = !bar;
  }
  return `<svg class="nb-bc" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${modulesOf(w)} 1" preserveAspectRatio="none" ` +
    `width="${widthMm}mm" height="${heightMm}mm" fill="#000" shape-rendering="crispEdges" role="img" aria-label="Barcode ${String(text)}">${rects}</svg>`;
}
