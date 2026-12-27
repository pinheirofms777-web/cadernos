// Sticky tabs along the edge of the pages. Each is stuck to one page and pokes out past the paper, so all of them show
// whatever page is open: those of the pages already turned on the left, those still to come on the right. A tap goes there.
// A tab is { id, p: page index, y: 0..1 down the page, c: colour, t: name, e: 1 when its page goes to Eco }, kept with the notebook.
import { $, make, clamp, lerp, easeInOutCubic, tween, ui, phone, wait, broad } from "./util.js";
import { book, draw, geometry, quad } from "./book.js";
import { pages } from "./pages.js";
import { onTurn, turning, whenIdle, flipTo } from "./turn.js";
import { newId } from "./store.js";

export const TINT = [["#f3e263", "rgba(96,92,70,.5)", "amarelo"], ["#5fb0de", "rgba(255,255,255,.75)", "azul"], ["#ee8fb0", "rgba(255,255,255,.75)", "rosa"],
  ["#f28c46", "rgba(140,62,20,.42)", "laranja"], ["#7cc47a", "rgba(40,92,48,.42)", "verde"], ["#dd5a55", "rgba(255,235,225,.6)", "vermelho"]];
const flat = $("flat"), panel = $("notes"), layer = { L: $("tabL"), R: $("tabR"), stay: $("tabStay"), flap: $("tabFlap") };
let api = null, fresh = "", target = 0, editing = "";
const list = () => pages.nb?.tabs || [];
const paint = (e, c) => { const [a, b] = TINT[c] || TINT[0]; e.style.setProperty("--c", a); e.style.setProperty("--d", b); };
const leftAt = (p, spread) => p <= spread * 2;                // which stack its leaf lies in when this spread is open
const say = (t) => t.t || "sem nome";

// ---------------------------------------------------------------- on the open book
function tabEl(t, left, spread) {                             // the part past the paper's edge
  const e = make("button", "tab " + (left ? "l" : "r")), O = book.meta.open, B = O.leftPage, d = Math.abs((left ? spread * 2 : spread * 2 + 1) - t.p) / 2;
  e.type = "button"; e.dataset.id = t.id; paint(e, t.c);
  e.style[left ? "right" : "left"] = (1 - B.x) * 100 + "%";
  e.style.top = (B.y + t.y * B.h) * 100 + "%";
  e.style.setProperty("--in", Math.min(0.9, Math.ceil(d) * 0.14).toFixed(2)); e.style.zIndex = 90 - Math.min(80, Math.ceil(d));
  e.append(make("span", "", String(t.p + 1)));
  e.title = `${say(t)} (página ${t.p + 1})`; e.setAttribute("aria-label", `Post-it ${say(t)}, página ${t.p + 1}`);
  if (t.id === fresh) e.classList.add("new");
  return e;
}
export function flags(el) {                                   // the part stuck on its own page, which turns with it
  const i = +el.dataset.i;
  el.querySelectorAll(".flag").forEach((x) => x.remove());
  for (const t of list()) if (t.p === i) { const f = make("div", "flag tabbed"); f.dataset.id = t.id; paint(f, t.c); f.style.top = t.y * 100 + "%"; if (t.id === fresh) f.classList.add("new"); el.append(f); }
}
export function drawTabs() {
  book.tabs = list().length > 0;
  for (const el of document.querySelectorAll("#flat .page")) flags(el);
  const s = pages.spread;
  layer.L.replaceChildren(...list().filter((t) => leftAt(t.p, s)).map((t) => tabEl(t, true, s)));
  layer.R.replaceChildren(...list().filter((t) => !leftAt(t.p, s)).map((t) => tabEl(t, false, s)));
  layer.stay.replaceChildren(); layer.flap.replaceChildren();
  onLift();
  if (!panel.hidden) rows();
}
// A page in the air takes its tabs over with it; a jump takes along those of every page in between.
onTurn({
  start(next) {
    const s = pages.spread, go = list().filter((t) => leftAt(t.p, s) !== leftAt(t.p, next)), ids = new Set(go.map((t) => t.id));
    for (const l of [layer.L, layer.R]) for (const e of [...l.children]) if (ids.has(e.dataset.id)) e.remove();
    layer.stay.replaceChildren(...go.map((t) => tabEl(t, leftAt(t.p, s), s)));
    layer.flap.replaceChildren(...go.map((t) => tabEl(t, leftAt(t.p, next), next)));
    layer.flap.style.clipPath = "polygon(0 0,0 0,0 0)"; layer.stay.style.clipPath = "none";
  },
  move(still, over, matrix) {
    layer.stay.style.clipPath = still; layer.flap.style.clipPath = over;
    if (matrix) layer.flap.style.transform = matrix;
  },
  end() { drawTabs(); target = api.page(); if (!panel.hidden) rows(); },
});

// ---------------------------------------------------------------- on the shut book: past the edge of the pages, under the cover
export function coverTabs(tabs) {
  const box = make("span", "ctabs");
  for (const t of tabs || []) { const e = make("i", "tabbed"); paint(e, t.c); e.style.top = (0.047 + t.y * 0.84 - 0.67557) * 1153 + "px"; box.append(e); }
  return box;
}
export function layCover(box, frame, size) {                  // the name's four corners give the plane of the cover, and the tabs lie along it
  const L = book.meta.lift[frame], sink = 0.02 * Math.cos((L.elev * Math.PI) / 180) * size;
  box.style.transform = quad(L.stamp.map(([x, y]) => [x * size, y * size + sink]));
}
let lifted = null;
function onLift() { lifted?.remove(); lifted = coverTabs(list()); $("lift").prepend(lifted); }
book.onDraw = (q, g) => {
  if (lifted?.childNodes.length) layCover(lifted, q.i, q.size);
  layer.L.style.transform = q.f >= 1 ? "" : `rotateY(${180 * (1 - q.f)}deg)`;
  layer.L.style.zIndex = q.f > 0.5 ? 1 : 0;
  const u = g.W / 100, out = lerp(phone() ? Math.min(27, 3.4 * u) : 3.4 * u, 6.6 * u, book.wide || 0);
  flat.style.setProperty("--out", out + "px"); flat.style.setProperty("--tall", lerp(4.4, 5.2, book.wide || 0) * u + "px");
  document.documentElement.style.setProperty("--notes-top", Math.round(g.book.y + g.book.h + 14) + "px");
};

// ---------------------------------------------------------------- a tap goes to its page; a drag slides it up or down the edge
let hold = null;
const find = (id) => list().find((t) => t.id === id);
flat.addEventListener("pointerdown", (e) => {
  const el = e.target.closest?.(".tab, .flag");
  if (!el || e.button !== 0 || ui.modal || turning() || book.state !== "open" || !pages.ready) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const t = find(el.dataset.id); if (!t) return;
  hold = { t, y0: e.clientY, x0: e.clientX, y: t.y, moved: false, pid: e.pointerId };
  try { flat.setPointerCapture(e.pointerId); } catch { /* fine */ }
}, true);
flat.addEventListener("pointermove", (e) => {
  if (!hold || e.pointerId !== hold.pid) return;
  e.stopImmediatePropagation();
  const dy = e.clientY - hold.y0;
  if (ui.read || (!hold.moved && Math.abs(dy) < 8)) return;
  hold.moved = true; hold.y = clamp(hold.t.y + dy / geometry().left.h, 0.02, 0.9);
  for (const x of flat.querySelectorAll(`[data-id="${hold.t.id}"]`)) { x.style.top = x.classList.contains("flag") ? hold.y * 100 + "%" : (book.meta.open.leftPage.y + hold.y * book.meta.open.leftPage.h) * 100 + "%"; x.classList.add("held"); }
}, true);
const drop = (e) => {
  if (!hold || e.pointerId !== hold.pid) return;
  e.stopImmediatePropagation();
  const h = hold; hold = null;
  if (h.moved) return save(list().map((t) => (t.id === h.t.id ? { ...t, y: +h.y.toFixed(3) } : t)));
  if (e.type !== "pointerup") return;
  if (h.t.p >> 1 === pages.spread && (!book.wide || !phone())) { target = h.t.p; editing = h.t.id; return openNotes(true); }   // already there: its own row
  go(h.t.p);
};
flat.addEventListener("pointerup", drop, true); flat.addEventListener("pointercancel", drop, true);
flat.addEventListener("click", (e) => { if (e.target.closest?.(".tab, .flag")) e.stopPropagation(); }, true);
flat.addEventListener("keydown", (e) => { const el = e.target.closest?.(".tab"); if (el && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopPropagation(); go(find(el.dataset.id).p); } }, true);
async function go(p) {
  document.activeElement?.blur?.();
  const near = !broad() && !document.body.classList.contains("bar-side");
  if (near && !panel.hidden) { await flipTo(p >> 1); target = p; return openNotes(false, p % 2); }   // seen whole: it turns there, then the page comes close
  if (broad()) { target = p; return api.goto(p); }
  whenIdle(() => { flipTo(p >> 1); api.pan(p % 2, 620); target = p; });
}

// ---------------------------------------------------------------- the slip with all of them, and the notebook seen whole
function save(tabs) { api.save(tabs.slice().sort((a, b) => a.p - b.p || a.y - b.y)); drawTabs(); draw(); }
function freeY() {                                            // down the edge like steps, in the first free place after the last one stuck
  const n = 9, used = list().map((t) => t.y), last = list().reduce((m, t) => (t.id > (m?.id || "") ? t : m), null), from = last ? Math.round((last.y - 0.04) / 0.1) + 1 : 0;
  for (let k = 0; k < n; k++) { const y = 0.04 + ((from + k) % n) * 0.1; if (!used.some((v) => Math.abs(v - y) < 0.06)) return y; }
  return 0.04 + (from % n) * 0.1;
}
async function stick(c) {
  const t = { id: newId(), p: target, y: +freeY().toFixed(3), c, t: "" };
  fresh = t.id; editing = t.id; save([...list(), t]);
  if (!matchMedia("(pointer: coarse)").matches) panel.querySelector(".edit input")?.focus();
  await wait(600); fresh = "";
}
const btn = (cls, text, label, fn) => { const b = make("button", cls, text); b.type = "button"; if (label) b.setAttribute("aria-label", label); b.onclick = fn; return b; };
const dots = (now, fn) => { const r = make("div", "dots"); TINT.forEach(([, , n], c) => { const b = btn("chip tabbed" + (c === now ? " on" : ""), "", "Post-it " + n, () => fn(c)); paint(b, c); r.append(b); }); return r; };
function rows() {
  if (panel.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;        // never under the pen
  const s = pages.spread * 2, y = panel.scrollTop;
  if (target >> 1 !== pages.spread) target = api.page();
  const head = make("div", "nhead"), which = make("div", "which");
  which.append(make("span", "", "colar na pág."));
  for (const p of [s, s + 1]) { const b = btn(p === target ? "on" : "", String(p + 1), "Página " + (p + 1), () => { target = p; rows(); }); b.setAttribute("aria-pressed", p === target); which.append(b); }
  const shut = btn("shut", "fechar", "", () => openNotes(false, target % 2));
  head.append(which, shut);
  const body = make("div", "nlist");
  for (const t of list()) {
    const r = make("div", "nrow"), chip = make("span", "chip tabbed", String(t.p + 1)); paint(chip, t.c);
    if (t.id === editing) {
      r.classList.add("edit");
      const f = make("input"); f.id = "tab-" + t.id; f.maxLength = 32; f.value = t.t; f.placeholder = broad() ? "nome" : "nome do post-it"; f.autocomplete = "off"; f.setAttribute("aria-label", "Nome do post-it");
      const keep = () => { const v = f.value.trim(); if (v !== find(t.id)?.t) api.save(list().map((x) => (x.id === t.id ? { ...x, t: v } : x))); };
      f.oninput = () => { clearTimeout(f.t); f.t = setTimeout(keep, 500); };
      f.onblur = () => { clearTimeout(f.t); keep(); };
      f.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter" || e.key === "Escape") { f.blur(); editing = ""; drawTabs(); } };
      const top = make("div", "nline"); top.append(chip, f, btn("quiet", "pronto", "", () => { editing = ""; drawTabs(); }));
      const low = make("div", "nline low"); low.append(dots(t.c, (c) => save(list().map((x) => (x.id === t.id ? { ...x, c } : x)))), btn("danger", "tirar", "Tirar este post-it", () => {
        editing = ""; save(list().filter((x) => x.id !== t.id)); api.say("Post-it tirado.", 6000, "desfazer", () => save([...list(), t])); }));
      const eco = btn("eco" + (t.e ? " on" : ""), t.e ? "vai para o Eco" : "mandar para o Eco", "", () => {
        const e = t.e ? undefined : 1; save(list().map((x) => { if (x.id !== t.id) return x; const { e: _, ...o } = x; return e ? { ...o, e } : o; }));
        api.say(e ? (api.synced() ? "Esta página vai virar nota no Eco." : "Marcado. Para chegar ao Eco, conecte a sincronização na mesa.") : "O Eco não recebe mais as mudanças desta página. A nota que já está lá continua.", 5000); });
      eco.setAttribute("aria-pressed", !!t.e);
      r.append(top, low, eco);
    } else {
      const b = btn("goto", "", `Ir para ${say(t)}, página ${t.p + 1}`, () => go(t.p)); b.append(chip, make("span", t.t ? "" : "none", say(t))); if (t.e) b.append(make("em", "", "Eco"));
      if (t.p >> 1 === pages.spread) b.classList.add("here");
      r.append(b, btn("quiet", "editar", `Editar ${say(t)}`, () => { editing = t.id; rows(); }));
    }
    body.append(r);
  }
  if (!list().length) body.append(make("p", "", "Escolha uma cor para colar o primeiro. Ele fica para fora da folha, e um toque nele abre a página."));
  panel.replaceChildren(head, dots(-1, stick), body);
  panel.scrollTop = y;
}
let run = 0;
export const notesOpen = () => !panel.hidden;
export function openNotes(on = panel.hidden, side = null) {
  if (on && (ui.modal || turning() || book.state !== "open" || !pages.ready)) return;
  if (on) { document.activeElement?.blur?.(); if (panel.hidden && !editing) target = api.page(); }
  else editing = "";
  api.opened(on);
  panel.hidden = !on; document.body.classList.toggle("noting", on);
  if (on) { rows(); panel.querySelector(".edit")?.scrollIntoView({ block: "nearest" }); }
  const wide = on && !broad() && !document.body.classList.contains("bar-side") ? 1 : 0, from = book.wide || 0, id = ++run;
  if (side !== null && phone() && from) { book.pan = side; api.pan(side, 1); }
  document.body.classList.toggle("whole", !!wide);
  if (from !== wide) return tween(360, (k) => { if (id === run) { book.wide = lerp(from, wide, easeInOutCubic(k)); draw(); } });
}
export function resetNotes() { run++; book.wide = 0; editing = ""; panel.hidden = true; document.body.classList.remove("noting", "whole", "naming"); }
panel.addEventListener("focusin", (e) => { if (e.target.tagName === "INPUT" && matchMedia("(pointer: coarse)").matches) document.body.classList.add("naming"); });   // up, clear of the keyboard
panel.addEventListener("focusout", () => setTimeout(() => { if (document.activeElement?.closest?.("#notes")?.tagName && document.activeElement.tagName === "INPUT") return; document.body.classList.remove("naming"); }, 120));
flat.addEventListener("lwa-press", (e) => {                   // seen whole, a tap on a page brings that page close
  if (!book.wide || panel.hidden) return;
  const side = e.detail.x >= geometry().right.x ? 1 : 0;
  target = pages.spread * 2 + side; openNotes(false, side);
});
export function initTabs(a) { api = a; }
