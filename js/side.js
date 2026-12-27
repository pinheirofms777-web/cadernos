// On a wide screen there is no desk to go back to: the pile stays at the left, then a column with the pages of the open
// notebook and its sticky tabs, then the book. Pile and column can each be put away, to write with the whole screen.
import { $, make, lerp, easeInOutCubic, tween, prefs, broad, ui } from "./util.js";
import { book, draw, columns } from "./book.js";
import { pages, pageAt, idAt, large, inkAt, textOf, filled, lastFilled, clean, picEl } from "./pages.js";
import { drawInk } from "./ink.js";
import { TINT } from "./tabs.js";

const col = $("col"), rowsEl = $("pagelist"), heads = $("colTabs");
let api = null, run = 0;
export const want = { pile: prefs.get("pile", 1), col: prefs.get("col", "pages") };      // col: "", "pages" or "tabs"

export function lay() {                                       // where the columns stand now
  const { p, c, pile, col: cw } = columns(), s = document.documentElement.style;
  for (const [k, v] of [["--x", pile + cw], ["--pw", p], ["--cw", c], ["--pile", p ? pile / p : 0]]) { const t = k === "--pile" ? v.toFixed(3) : v.toFixed(1) + "px"; if (s.getPropertyValue(k) !== t) s.setProperty(k, t); }
  document.body.classList.toggle("col-on", cw > 1); document.body.classList.toggle("tight", (innerWidth - pile - cw) / 11 < 50);
}
// open: a book is out, or about to be. With none, the pile is always there to choose from.
export function lanes(open, ms = 240) {
  const to = [open && !want.pile ? 0 : 1, open && want.col ? 1 : 0], from = [book.pile, book.col], id = ++run;
  document.body.classList.toggle("broad", broad()); light();
  if (!broad() || !ms || (to[0] === from[0] && to[1] === from[1])) { [book.pile, book.col] = to; lay(); if (book.state === "open") draw(); return; }
  tween(ms, (k) => { if (id !== run) return; const e = easeInOutCubic(k); book.pile = lerp(from[0], to[0], e); book.col = lerp(from[1], to[1], e); lay(); if (book.state === "open") draw(); });
}
ui.side = prefs.get("lado.col", "");
const shown = () => (ui.rd ? ui.side : want.col);
export function setSide(m) { ui.side = m; prefs.set("lado.col", m); seenAt = ""; }      // the same list, beside a notebook that shares the screen with a book
export function setPile(v) { want.pile = v ? 1 : 0; prefs.set("pile", want.pile); lanes(true); }
export function setCol(m) { want.col = m; prefs.set("col", m); lanes(true); if (m) paintPages(); }
function light() {
  const b = broad(), d = $("tool-desk"), p = $("tool-col"); if (!d || !p) return;
  d.lastChild.textContent = b ? "cadernos" : "mesa"; d.classList.toggle("on", b && !!want.pile); d.title = b ? (want.pile ? "Esconder os cadernos" : "Mostrar os cadernos") : "Fechar e voltar à mesa"; d.setAttribute("aria-label", d.title);
  const on = ui.rd ? !!ui.side : want.col === "pages"; p.classList.toggle("on", on); p.title = on ? "Esconder as páginas e os post-its" : "Mostrar as páginas e os post-its"; p.setAttribute("aria-label", p.title);
  for (const x of heads.children) if (x.dataset.m) x.setAttribute("aria-pressed", x.dataset.m === shown());
}

// ---------------------------------------------------------------- the pages, each with a small picture of itself
const rows = new Map();                                       // page index -> its row
const eye = new IntersectionObserver((es) => { for (const e of es) { e.target._seen = e.isIntersecting; if (e.isIntersecting) thumb(e.target); } }, { root: rowsEl, rootMargin: "300px" });
function thumb(r) {
  const i = r._i, p = pageAt(i), k = inkAt(i), t = r.firstChild;
  const big = large(idAt(i)); if (r._p === p && r._k === k && r._id === pages.nb.id && r._big === big) return;
  r._big = big; r._p = p; r._k = k; r._id = pages.nb.id;
  const pg = make("div", "page " + (i % 2 ? "right" : "left") + (large(idAt(i)) ? " large" : "")), doc = make("div", "doc"); doc.append(clean(p?.html)); pg.append(doc);
  if (p?.pics?.length) { const b = make("div", "pics"); b.append(...p.pics.map(picEl)); pg.append(b); }
  if (k) { const c = make("canvas", "ink"); pg.append(c); drawInk(c, k.k, 220); }
  for (const im of pg.querySelectorAll(".pic img")) small(im);
  t.replaceChildren(pg);
}
const minis = new Map();                                      // a picture's address -> a small copy: a column of whole photographs would fill the memory
function small(im) {
  const src = im.getAttribute("src"); if (minis.has(src)) { im.src = minis.get(src); return; }
  im.decode().then(() => {
    if (im.naturalWidth < 300) return;
    const c = document.createElement("canvas"); c.width = 160; c.height = Math.round((160 * im.naturalHeight) / im.naturalWidth); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    minis.set(src, c.toDataURL("image/jpeg", 0.8)); im.src = minis.get(src);
  }).catch(() => {});
}
const lineOf = (p, i) => {
  const box = document.createElement("template"); box.innerHTML = (p?.html || "").replace(/<(div|p|li|br)\b/gi, "\n<$1");
  const t = box.content.textContent.split("\n").map((s) => s.replace(/\u200b/g, "").trim()).find(Boolean);
  return t ? t.slice(0, 60) : inkAt(i) ? "escrita à mão" : p?.pics?.length ? p.pics.find((q) => q.cap)?.cap || "imagem" : "";
};
let due = 0, seenAt = "";
const none = make("p", "cnone", "Nenhum post-it neste caderno. Cole o primeiro em “post-its”, na barra."); none.hidden = true; rowsEl.append(none);
export function paintPages(ms = 0) { clearTimeout(due); due = setTimeout(paint, ms); }
function paint() {
  if (!pages.nb || (ui.rd ? !ui.side : !broad() || want.col !== "pages")) return;
  const only = ui.rd && ui.side === "tabs";                    // just the pages with a sticky tab
  const tabs = pages.nb.tabs || [], n = Math.max(0, lastFilled(), pages.nb.mark ?? 0, ...tabs.map((t) => t.p), pages.spread * 2 + 1) + 1;
  for (const [i, r] of rows) if (i >= n) { eye.unobserve(r); r.remove(); rows.delete(i); }
  for (let i = 0; i < n; i++) {
    let r = rows.get(i);
    if (!r) {
      r = make("button", "prow"); r.type = "button"; r._i = i; r.append(make("span", "thumb"), make("span", "what")); r.onclick = () => api.go(i);
      rows.set(i, r); rowsEl.append(r); eye.observe(r);
    }
    const mine = tabs.filter((t) => t.p === i).sort((a, b) => a.y - b.y), text = lineOf(pageAt(i), i), sig = JSON.stringify([text, mine, pages.nb.mark === i, filled(pageAt(i))]);
    if (r._sig !== sig) {
      r._sig = sig; const w = r.lastChild; w.replaceChildren(make("b", text ? "" : "none", text || "em branco"), make("small", "", `página ${i + 1}${pages.nb.mark === i ? ", com a fita" : ""}`));
      for (const t of mine) { const e = make("em", "", t.t || "post-it"); e.style.setProperty("--c", (TINT[t.c] || TINT[0])[0]); w.append(e); }
    }
    r.hidden = only && !mine.length;
    r.setAttribute("aria-current", i >> 1 === pages.spread); if (r._seen) thumb(r);
  }
  none.hidden = !only || tabs.length > 0;
  const at = pages.nb.id + ":" + pages.spread;
  if (at !== seenAt) { seenAt = at; const r = rows.get(pages.spread * 2), l = rows.get(pages.spread * 2 + 1) || r, b = rowsEl; if (r.offsetTop < b.scrollTop || l.offsetTop + l.offsetHeight > b.scrollTop + b.clientHeight) b.scrollTop = r.offsetTop - 60; }
}
addEventListener("cad-spread", () => paintPages());
addEventListener("cad-put", () => paintPages(500));
export function initSide(a) {
  api = a;
  const b = (t, m, fn, l) => { const x = make("button", "", t); x.type = "button"; if (m) x.dataset.m = m; if (l) x.setAttribute("aria-label", l); x.onclick = fn; return x; };
  heads.append(b("páginas", "pages", () => a.show("pages")), b("post-its", "tabs", () => a.show("tabs")), b("esconder", "", () => a.show(""), "Esconder as páginas e os post-its"));
  lanes(false, 0);
}
