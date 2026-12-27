// What is on the pages. A notebook is a list of page ids; anything past its end is blank paper, 40 spreads of it.
// Each page of each spread is its own element; the spreads either side of the open one are built ahead of time and
// parked in a hidden holder, so a page can be picked up instantly. Page records are never changed in place: an edit
// makes a new record, so "is this element up to date" is one comparison.
import { $, make, ui } from "./util.js";
import { book } from "./book.js";
import { srcOf } from "./store.js";
import { drawInk, drawInkPart } from "./ink.js";

const BLANK = 40;
const TAPE = ["#d9bd85", "#8fbcae", "#d8a79a", "#a9b8d6"];
const DAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export const pages = { nb: null, map: new Map(), ink: new Map(), spread: 0, ready: false };      // ink: page id -> { k: strokes, u }
export const slots = [$("slotL"), $("slotR")];
const holder = $("pre");
const built = new Map();                              // "spread:side" -> element

export const idAt = (i) => pages.nb?.pages[i] || "";
export const large = (id) => (id ? id.endsWith("-g") : /-g$/.test(pages.nb?.rule || ""));      // a blank page is what the next one written on will be
export const pageAt = (i) => pages.map.get(idAt(i)) || null;
const bare = document.createElement("template");
export const textOf = (html) => { bare.innerHTML = html || ""; return bare.content.textContent.replace(/\u200b/g, "").trim(); };
export const inkAt = (i) => { const r = pages.ink.get(idAt(i)); return r?.k?.length ? r : null; };
export const filled = (p) => !!p && ((p.pics?.length || 0) > 0 || !!textOf(p.html) || pages.ink.get(p.id)?.k?.length > 0);
export function lastFilled() { for (let i = (pages.nb?.pages.length || 0) - 1; i >= 0; i--) if (filled(pageAt(i))) return i; return -1; }
export const spreadCount = () => Math.max(1, Math.ceil((pages.nb?.pages.length || 0) / 2)) + BLANK;
// The page the ribbon was laid on, or none.
export const markSpread = () => (Number.isInteger(pages.nb?.mark) ? pages.nb.mark >> 1 : -1);
export const latest = () => Math.max(0, Math.floor(lastFilled() / 2));

// ---------------------------------------------------------------- the writing, as markup we are willing to show
// Built up again from a short list of tags and styles, so nothing else that finds its way into a page survives.
const TAGS = new Set(["DIV", "P", "BR", "SPAN", "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "FONT", "UL", "OL", "LI"]);
const STYLE = { "background-color": /^(#[0-9a-f]{3,8}|rgba?\([\d.,\s%]+\)|transparent)$/i, color: /^(#[0-9a-f]{3,8}|rgba?\([\d.,\s%]+\))$/i,
  "text-align": /^(left|right|center|start|end)$/, "font-weight": /^(normal|bold|[1-9]00)$/, "font-style": /^(normal|italic)$/,
  "text-decoration-line": /^(none|underline|line-through)( (underline|line-through))?$/ };
const ATTR = { size: /^[1-7]$/, face: /^[\w "',-]{1,80}$/, color: /^#[0-9a-f]{3,8}$/i };
export function clean(html) {
  const src = new DOMParser().parseFromString("<body>" + (html || ""), "text/html").body, out = document.createDocumentFragment();
  const walk = (from, to) => {
    for (const n of from.childNodes) {
      if (n.nodeType === 3) { to.append(n.data); continue; }
      if (n.nodeType !== 1 || /^(SCRIPT|STYLE|TEMPLATE|IFRAME|OBJECT|SVG|MATH)$/i.test(n.tagName)) continue;
      if (!TAGS.has(n.tagName)) { walk(n, to); continue; }
      const e = document.createElement(n.tagName);
      if (n.tagName === "FONT") for (const [k, ok] of Object.entries(ATTR)) { const v = n.getAttribute(k); if (v && ok.test(v)) e.setAttribute(k, v); }
      for (const [k, ok] of Object.entries(STYLE)) { const v = n.style.getPropertyValue(k); if (v && ok.test(v)) e.style.setProperty(k, v); }
      to.append(e); walk(n, e);
    }
  };
  walk(src, out);
  return out;
}

// ---------------------------------------------------------------- building
export function picEl(p) {
  const e = make("div", "pic");
  e.dataset.id = p.id;
  e.style.left = p.x * 100 + "%"; e.style.top = p.y * 100 + "%"; e.style.width = p.w * 100 + "%"; e.style.rotate = p.r + "deg";
  const print = make("div", "print"), tape = make("div", "tape"), img = make("img");
  tape.style.setProperty("--tape", TAPE[(p.tape || 0) % 4]);
  img.alt = p.cap || ""; img.draggable = false; img.style.aspectRatio = String(p.k || 1); img.src = srcOf(p.src);
  print.append(tape, img);
  e.append(print);
  if (p.cap) e.append(make("div", "cap", p.cap));
  return e;
}
const size = (el) => el.classList.toggle("large", large(idAt(+el.dataset.i)));
function fill(el, p) {
  size(el);
  const doc = el.querySelector(".doc"), was = el._p;
  if (!was || was.html !== p?.html) if (doc.innerHTML !== (p?.html || "")) doc.replaceChildren(clean(p?.html));
  if (!was || was.pics !== p?.pics) el.querySelector(".pics").replaceChildren(...(p?.pics || []).map(picEl));
  written(el); mark(el, p);
}
let wet = 0, inkW = 1100, close = false;
export function sharpen(k) { close = k > 1.4; inkW = close ? 2200 : 1100; if (!wet) wet = setTimeout(dry, 0); }      // brought close, the ink on the open pages is drawn finer
function written(el) {                                // the handwriting: one picture over the page, drawn when there is a moment
  const r = inkAt(+el.dataset.i); let c = el.querySelector(".ink");
  el._ink = r;
  if (!r) { el.querySelector(".lens")?.remove(); return c?.remove(); }
  if (!c) { c = make("canvas", "ink"); c.setAttribute("role", "img"); c.setAttribute("aria-label", "escrita à mão"); el.append(c); }
  c._k = r.k; if (!wet) wet = setTimeout(dry, 0);
}
function dry() {
  wet = 0; const t0 = performance.now(), near = (e) => (e.closest("#pre") ? 1 : 0), fine = (e) => (near(e) ? 1100 : inkW);
  for (const c of [...built.values()].map((e) => e.querySelector(".ink")).filter((c) => c && (c._k !== c._done || c._w !== fine(c))).sort((a, b) => near(a) - near(b))) {
    if (performance.now() - t0 > 30) { wet = setTimeout(dry, 30); return; }
    drawInk(c, c._k, (c._w = fine(c))); c._done = c._k;
  }
  lens();
}
// Up close, what is on the screen of each open page is drawn once more, dot for dot, and the picture of the whole page makes way for it.
function lens() {
  for (const el of built.values()) {
    const c = el.querySelector(".ink"); let l = el.querySelector(".lens");
    const r = close && c && !el.closest("#pre") ? el.getBoundingClientRect() : null, m = 60;
    const x0 = r ? Math.max(0, (-m - r.left) / r.width) : 0, y0 = r ? Math.max(0, (-m - r.top) / r.height) : 0, x1 = r ? Math.min(1, (innerWidth + m - r.left) / r.width) : 0, y1 = r ? Math.min(1, (innerHeight + m - r.top) / r.height) : 0;
    if (!r || x1 <= x0 || y1 <= y0) { l?.remove(); if (c) c.style.clipPath = ""; continue; }
    if (!l) { l = make("canvas", "lens"); l.setAttribute("aria-hidden", "true"); el.append(l); }
    const w = x1 - x0, h = y1 - y0, dots = Math.min(3, devicePixelRatio || 1) * r.width / 1000, s = dots * Math.min(1, Math.sqrt(12e6 / (w * 1000 * dots * h * 1545 * dots))), p = (v) => (v * 100).toFixed(4) + "%";
    drawInkPart(l, c._k, x0 * 1000, y0 * 1545, w * 1000, h * 1545, s);
    l.style.left = p(x0); l.style.top = p(y0); l.style.width = p(w); l.style.height = p(h);
    c.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${p(x0)} ${p(y0)}, ${p(x0)} ${p(y1)}, ${p(x1)} ${p(y1)}, ${p(x1)} ${p(y0)}, ${p(x0)} ${p(y0)})`;
  }
}
export function mark(el, p) {                         // the date in the corner, the hint on a new notebook
  el._p = p;
  const d = p?.at && filled(p) ? new Date(p.at) : null;
  el.querySelector(".when").textContent = d ? `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : "";
  el.querySelector(".doc").classList.toggle("fresh", +el.dataset.i === 0 && !textOf(p?.html) && !p?.pics?.length && lastFilled() < 0);
}
function build(i) {
  const el = make("div", "page " + (i % 2 ? "right" : "left")), doc = make("div", "doc");
  el.dataset.i = i;
  doc.contentEditable = pages.ready && !ui.read ? "true" : "false";
  doc.spellcheck = true; doc.lang = "pt-BR";
  doc.setAttribute("role", "textbox"); doc.setAttribute("aria-multiline", "true"); doc.setAttribute("aria-label", "Página " + (i + 1));
  el.append(make("div", "when"), doc, make("div", "pics"), make("div", "num", String(i + 1)));
  fill(el, pageAt(i));
  pages.flags?.(el);
  return el;
}
export function pageEl(spread, side) {
  const key = spread + ":" + side;
  if (!built.has(key)) { const el = build(spread * 2 + side); built.set(key, el); holder.append(el); }
  return built.get(key);
}
export const elAt = (i) => pageEl(i >> 1, i % 2);
export const stash = (el) => { if (el) holder.append(el); };

// Bring every built page up to date with its record, touching only what differs. Never while a page is in the air.
export function sync({ keep = null } = {}) {
  for (const el of built.values()) { size(el); const p = pageAt(+el.dataset.i); if (el !== keep && el._p !== p) fill(el, p); else if ((el._ink || null) !== inkAt(+el.dataset.i)) { written(el); mark(el, p); } }
  for (const s of slots) if (s.firstElementChild) mark(s.firstElementChild, s.firstElementChild._p);
  ribbon();
}
export function setReady(v) { pages.ready = v; for (const el of built.values()) el.querySelector(".doc").contentEditable = v && !ui.read ? "true" : "false"; }
export const ribbon = () => $("flat").classList.toggle("marked", pages.spread === markSpread());

// Keep the open spread and its neighbours built; drop the rest.
export function tidy() {
  const keep = new Set();
  for (let s = pages.spread - 1; s <= pages.spread + 1; s++) {
    if (s < 0 || s >= spreadCount()) continue;
    for (const side of [0, 1]) { keep.add(s + ":" + side); pageEl(s, side); }
  }
  for (const [key, el] of built) if (!keep.has(key)) { el.remove(); built.delete(key); }
  if (close && !wet) wet = setTimeout(dry, 0);
  ribbon(); dispatchEvent(new Event("cad-spread"));
}
export function show(spread = pages.spread) {
  pages.spread = Math.max(0, Math.min(spread, spreadCount() - 1));
  for (const side of [0, 1]) {
    const old = slots[side].firstElementChild, el = pageEl(pages.spread, side);
    if (old !== el) { slots[side].replaceChildren(el); stash(old); }
  }
  tidy();
}
export function setNotebook(nb, spread = 0) {
  for (const el of built.values()) el.remove();
  built.clear(); slots.forEach((s) => s.replaceChildren());
  pages.nb = nb; pages.map = new Map(); pages.ink = new Map(); pages.ready = false;
  if (nb) show(spread);
}
// Put the page boxes where the render says the paper is, as fractions of the flat book.
export function placePages() {
  const O = book.meta.open, pc = (v) => (v * 100).toFixed(3) + "%";
  for (const [el, b] of [[slots[0], O.leftPage], [slots[1], O.rightPage], [holder, O.rightPage]]) {
    el.style.left = pc(b.x); el.style.top = pc(b.y); el.style.width = pc(b.w); el.style.height = pc(b.h);
  }
}
