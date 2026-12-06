/**
 * notebook-labels-render.js
 * Pure string builders for the label sheet: used by the on-screen preview AND the print window,
 * so what you see is what prints. No DOM access except fallbackHandler (runs in the browser).
 */
import { escapeHtml as esc } from "./html.js";
import {
  USED, slotPosition, photoSize, barWidthMm, barcodeSvg, nameOf, genderText, clsOf, initialsOf, extraFieldKeys, fieldLabel, formatValue,
} from "./notebook-labels-form.js";

export const LABEL_CSS = `
.nb-page{position:relative;width:210mm;height:296.5mm;background:#fff;overflow:hidden;box-sizing:border-box;font-family:Arial,Helvetica,sans-serif;color:#000;page-break-after:always;break-after:page}
.nb-page:last-child{page-break-after:auto;break-after:auto}
.nb-label{position:absolute;box-sizing:border-box;padding:2mm;display:flex;flex-direction:column;align-items:center;justify-content:space-between;text-align:center;overflow:hidden}
.nb-label.guides{border:.2mm dashed #888}
.nb-head{font-size:.75em;font-weight:700;letter-spacing:.04em;text-transform:uppercase}
.nb-name{font-weight:700;line-height:1.15;max-width:100%;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.nb-photo{display:block;flex:none;object-fit:cover;object-position:top}
.nb-photo.round,.nb-ini.round{border-radius:50%}
.nb-ini{display:flex;align-items:center;justify-content:center;flex:none;background:#ddd;font-weight:700;color:#444}
.nb-meta{font-weight:600;line-height:1.2;max-width:100%}
.nb-extra{font-size:.78em;line-height:1.2;max-width:100%;overflow:hidden;text-overflow:ellipsis}
.nb-bc{display:block;flex:none}
`;

/** Swaps a broken photo for the learner's initials. Registered as a capture-phase "error" listener. */
export function fallbackHandler(e) {
  const i = e.target;
  if (!i || i.tagName !== "IMG" || !i.dataset.ini) return;
  const d = document.createElement("div");
  d.className = "nb-ini" + (i.dataset.cls || "");
  d.style.cssText = i.style.cssText;
  d.textContent = i.dataset.ini;
  i.replaceWith(d);
}

const r2 = (v) => Math.round(v * 100) / 100;

function photoHtml(s, cfg, geo, ctx) {
  const { w, h } = photoSize(cfg, geo);
  const cls = cfg.photoShape === "round" ? " round" : "";
  const style = `width:${w}mm;height:${h}mm`;
  const ini = esc(initialsOf(s));
  const src = ctx.photoUrl(s.photo);
  return src
    ? `<img class="nb-photo${cls}" style="${style}" src="${esc(src)}" alt="" data-ini="${ini}" data-cls="${cls}"${ctx.preview ? ' loading="lazy"' : ""}>`
    : `<div class="nb-ini${cls}" style="${style}">${ini}</div>`;
}

export function labelHtml(s, cfg, geo, pos, ctx) {
  const F = cfg.fields, parts = [];
  if (cfg.headerText.trim()) parts.push(`<div class="nb-head">${esc(cfg.headerText.trim())}</div>`);
  if (F.name) parts.push(`<div class="nb-name">${esc(nameOf(s, cfg.nameFormat))}</div>`);
  if (F.photo) parts.push(photoHtml(s, cfg, geo, ctx));
  const meta = [];
  if (F.class && clsOf(s)) meta.push(esc(clsOf(s)));
  if (F.admin) meta.push(esc(s.adminNo));
  if (F.gender && genderText(s, cfg.genderFormat)) meta.push(esc(genderText(s, cfg.genderFormat)));
  if (meta.length) parts.push(`<div class="nb-meta">${meta.join(" · ")}</div>`);
  cfg.extras.forEach((k) => {
    const v = formatValue(k, s[k]);
    if (v) parts.push(`<div class="nb-extra"><b>${esc(fieldLabel(k))}:</b> ${esc(v)}</div>`);
  });
  if (cfg.customLine.trim()) parts.push(`<div class="nb-extra">${esc(cfg.customLine.trim())}</div>`);
  if (F.barcode) parts.push(barcodeSvg(String(s.adminNo), barWidthMm(cfg, geo), cfg.barHeightMm));
  return `<div class="nb-label${cfg.guides ? " guides" : ""}" style="left:${r2(pos.left)}mm;top:${r2(pos.top)}mm;width:${r2(geo.w)}mm;height:${r2(geo.h)}mm;font-size:${cfg.fontPt}pt">${parts.join("")}</div>`;
}

/**
 * slots: [student | USED | null]. ctx = { preview, first, photoUrl }.
 * In the preview, page 1 also draws clickable slot markers (click = mark a label as already used).
 */
export function pageHtml(slots, cfg, geo, ctx) {
  const body = slots.map((s, i) => {
    const pos = slotPosition(cfg, geo, i);
    if (s && s !== USED) return labelHtml(s, cfg, geo, pos, ctx);
    if (!(ctx.preview && ctx.first)) return "";
    return `<div class="nb-slot${s === USED ? " is-used" : ""}" data-slot="${i}" title="${s === USED ? "Marked as used. Click to use it again" : "Empty. Click to mark as already used"}" ` +
      `style="left:${r2(pos.left)}mm;top:${r2(pos.top)}mm;width:${r2(geo.w)}mm;height:${r2(geo.h)}mm">${s === USED ? "Used" : ""}</div>`;
  }).join("");
  return `<div class="nb-page">${body}</div>`;
}

/** Complete HTML document for the print window. Prints itself once every photo has loaded. */
export function printDocument(pagesHtml, title = "Notebook labels") {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>@page{size:A4 portrait;margin:0}html,body{margin:0;padding:0;background:#fff}${LABEL_CSS}</style></head>
<body>${pagesHtml}<script>document.addEventListener("error",${fallbackHandler.toString()},true);
window.addEventListener("load",function(){setTimeout(function(){window.print()},300)});<\/script></body></html>`;
}

export { extraFieldKeys };
