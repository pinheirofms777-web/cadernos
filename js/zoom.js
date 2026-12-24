// The open page brought closer: a pinch, Ctrl and the wheel, Command with + and -, or the button. While fingers move, the
// drawn book is only stretched; when they rest it is laid out again at that size, so the writing and the pictures are sharp.
import { $, make, clamp, lerp, easeInOutCubic, tween, ui, phone } from "./util.js";
import { book, draw, geometry } from "./book.js";
import { pages, sharpen, spreadCount } from "./pages.js";
import { whenIdle, turning } from "./turn.js";

export const MAX = 3;
const flat = $("flat"), chip = $("zchip"), NEAR = 1.05;
let api = { kept: () => false, changed() {} };
let g0 = null, aim = null, run = 0;                           // g0: the layout under the stretched picture; aim: where it is being taken
export const zoomed = () => (aim || book.zoom).k > 1;
const over = (e) => !!e.target.closest?.("#desk") && !e.target.closest("#shelf, #col");
const live = () => book.state === "open" && !ui.modal && !book.wide;

function begin() { run++; if (!g0) { g0 = geometry(); aim = { ...book.zoom, cx: g0.cx, cy: g0.cy }; } }
function show() {
  const g = geometry(aim); aim.cx = g.cx; aim.cy = g.cy;
  book.live = `translate(${g.oL - g0.oL}px, ${g.oT - g0.oT}px) scale(${g.W / g0.W})`; flat.style.transform = book.live; label(aim.k);
  document.body.classList.toggle("near", aim.k > 1);
}
function commit() {
  if (!aim) return;
  if (aim.k < NEAR && aim.k > 1) return void go(1);
  const mine = run;
  whenIdle(() => {
    if (!aim || mine !== run) return;
    book.zoom = aim; aim = g0 = null; book.live = ""; draw();
    label(book.zoom.k); sharpen(book.zoom.k); api.changed(book.zoom.k > 1);
  });
}
// Bring it to k with the point of the book that was at `from` on the screen now at `to`.
function carry(k, from, to = from) {
  const g = geometry(aim), k1 = clamp(k, 1, MAX), W = (g.W / g.k) * k1, H = W / 1.5, v = g.view;
  aim = { k: k1, cx: ((v.x0 + v.x1) / 2 - to.x) / W + (from.x - g.oL) / g.W, cy: ((v.y0 + v.y1) / 2 - to.y) / H + (from.y - g.oT) / g.H }; show();
}
export async function go(k, at = null) {
  if (!live() && k !== 1) return;
  begin();
  const mine = run, k0 = aim.k, v = geometry(aim).view, p = at || { x: (v.x0 + v.x1) / 2, y: (v.y0 + v.y1) / 2 };
  await tween(240, (t) => { if (mine === run && aim) carry(lerp(k0, k, easeInOutCubic(t)), p); });
  if (mine === run && aim) { aim.k = clamp(k, 1, MAX); commit(); }
}
// The page before or after, still this close, from its top. Seen from here a leaf going over is only a blur, so it does not.
export function turnTo(d) {
  if (!live() || turning() || !zoomed()) return;
  if (aim) commit();
  const i = pages.spread * 2 + (phone() ? (book.pan >= 0.5 ? 1 : 0) : book.zoom.cx > 0.5 ? 1 : 0) + d, O = book.meta.open, p = i % 2 ? O.rightPage : O.leftPage;
  if (i < 0 || i >= spreadCount() * 2) return;
  api.leaf(i); book.zoom = { k: book.zoom.k, cx: p.x + p.w / 2, cy: 0 }; draw();
  const g = geometry(); book.zoom.cx = g.cx; book.zoom.cy = g.cy;
  $("flat").animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 180 });
}
export const fit = () => (zoomed() ? go(1) : Promise.resolve());
export function plain() { run++; aim = g0 = null; book.live = ""; book.zoom = { k: 1, cx: 0.5, cy: 0.5 }; label(1); sharpen(1); api.changed(false); }
export const toggle = () => (zoomed() ? fit() : go(1.6));

function label(k) { chip.hidden = !(k > 1.001); chip.querySelector("b").textContent = Math.round(k * 100) + "%"; }

// The caret stays in sight: r is where it is on the screen.
export function follow(r, down) {
  if (book.zoom.k <= 1 || aim) return;
  const { x0, x1, y0, y1 } = geometry().view, m = 46;
  const dx = r.left < x0 + m ? x0 + m + 40 - r.left : r.left > x1 - m ? x1 - m - 40 - r.left : 0;
  const dy = !down ? 0 : r.top < y0 + 10 ? y0 + 30 - r.top : r.bottom > y1 - m ? y1 - m - 20 - r.bottom : 0;
  if (!dx && !dy) return;
  begin(); carry(aim.k, { x: 0, y: 0 }, { x: dx, y: dy }); commit();
}

// ---------------------------------------------------------------- fingers
const pts = new Map();
let two = null, one = null, quiet = 0;
const eat = (e) => { e.stopPropagation(); if (e.cancelable) e.preventDefault(); };
function letGo(p) {                                           // whatever that finger had begun is dropped
  const e = new PointerEvent("pointercancel", { pointerId: p.id, bubbles: true }); e.mine = true;
  (p.target.isConnected ? p.target : flat).dispatchEvent(e);
}
const mid = () => { const [a, b] = [...pts.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) }; };
addEventListener("pointerdown", (e) => {
  if (e.mine) return;
  if (!live() || !over(e) || (e.pointerType === "mouse" && e.button)) return;
  if (e.isPrimary) pts.clear();                                // a finger whose end was never told
  const p = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, target: e.target, t: performance.now() };
  if (e.isPrimary) { two = null; one = null; }
  if (pts.size >= 2) return eat(e);
  pts.set(p.id, p);
  if (pts.size === 2) {
    eat(e); if (!one?.on) for (const q of pts.values()) if (q !== p) letGo(q);
    one = null; begin(); two = { m: mid(), k: aim.k }; return;
  }
  run++;                                                       // a finger down stops a page still gliding
  if (aim) commit();
  if (zoomed() && !api.kept(e)) one = { p, on: false, v: [] };
}, true);
addEventListener("pointermove", (e) => {
  const p = pts.get(e.pointerId); if (!p || e.mine) return;
  const was = { x: p.x, y: p.y }; p.x = e.clientX; p.y = e.clientY;
  if (two) { eat(e); if (pts.size < 2) return; const m = mid(); carry((two.k * m.d) / two.m.d, two.last || two.m, m); two.last = m; return; }
  if (!one) return;
  if (!one.on) {
    if (Math.hypot(p.x - p.x0, p.y - p.y0) < 5) return;
    one.on = true; letGo(p); begin(); was.x = p.x0; was.y = p.y0;
  }
  eat(e); carry(aim.k, was, p);
  one.v.push({ t: performance.now(), x: p.x, y: p.y }); while (one.v.length > 2 && one.v[one.v.length - 1].t - one.v[0].t > 80) one.v.shift();
}, true);
function up(e) {
  const p = pts.get(e.pointerId); if (!p || e.mine) return;
  pts.delete(e.pointerId);
  if (two) {
    eat(e); quiet = performance.now() + 400;
    if (pts.size) { const q = [...pts.values()][0]; q.x0 = q.x; q.y0 = q.y; two = null; one = { p: q, on: true, v: [] }; return; }
    two = null; return commit();
  }
  if (!one?.on) { one = null; return; }
  eat(e); quiet = performance.now() + 400;
  const s = one.v, a = s[0], b = s[s.length - 1], dt = a && b ? b.t - a.t : 0; one = null;
  if (dt < 8 || performance.now() - b.t > 60 || aim.k <= 1) return commit();
  glide((b.x - a.x) / dt, (b.y - a.y) / dt);
}
for (const n of ["pointerup", "pointercancel"]) addEventListener(n, up, true);
addEventListener("click", (e) => { if (performance.now() < quiet && e.target.closest?.("#desk")) eat(e); }, true);
function glide(vx, vy) {                                      // px per ms, dying away
  const mine = run; let last = performance.now();
  const f = (now) => {
    if (mine !== run || !aim) return;
    const dt = Math.min(40, now - last); last = now;
    carry(aim.k, { x: 0, y: 0 }, { x: vx * dt, y: vy * dt }); const q = Math.exp(-dt / 180); vx *= q; vy *= q;
    if (Math.hypot(vx, vy) < 0.03) return commit(); requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}

// ---------------------------------------------------------------- the Mac: trackpad, wheel, keys
let rest = 0;
const soon = () => { clearTimeout(rest); const mine = run; rest = setTimeout(() => { if (mine === run) commit(); }, 140); };
addEventListener("wheel", (e) => {
  if (!live() || !over(e)) return;
  const close = e.ctrlKey || e.metaKey; if (!close && !zoomed()) return;
  eat(e); begin(); const u = e.deltaMode === 1 ? 16 : 1, p = { x: e.clientX, y: e.clientY };
  if (close) carry(aim.k * Math.exp(-clamp(e.deltaY * u, -60, 60) * 0.01), p); else carry(aim.k, p, { x: p.x - e.deltaX * u, y: p.y - e.deltaY * u });
  soon();
}, { capture: true, passive: false });
let pinch = 0;                                                // Safari on the Mac tells of a trackpad pinch this way
addEventListener("gesturestart", (e) => { if (!pts.size && live() && over(e)) { begin(); pinch = aim.k; } });
addEventListener("gesturechange", (e) => { if (!pinch || pts.size || !live()) return; e.preventDefault(); begin(); carry(pinch * e.scale, { x: e.clientX, y: e.clientY }); });
addEventListener("gestureend", () => { if (pinch && aim) commit(); pinch = 0; });
addEventListener("keydown", (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || !live()) return;
  const k = (aim || book.zoom).k;
  if (e.key === "+" || e.key === "=") { e.preventDefault(); go(k * 1.25); } else if (e.key === "-") { e.preventDefault(); go(k / 1.25); } else if (e.key === "0") { e.preventDefault(); fit(); }
});

export function initZoom(a) {
  api = a;
  const b = (t, l, fn) => { const x = make("button", "", t); x.type = "button"; x.setAttribute("aria-label", l); x.onclick = fn; return x; }, by = (f) => () => go((aim || book.zoom).k * f);
  chip.replaceChildren(b("‹", "Página anterior", () => turnTo(-1)), b("−", "Afastar", by(0.8)), make("b", "", "100%"), b("+", "Aproximar", by(1.25)), b("›", "Próxima página", () => turnTo(1)), b("inteira", "Ver a página inteira", fit));
}
