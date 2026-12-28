// The ribbon marks a page, as in a paper notebook. It is sewn in at the top of the spine. Off its page, only its tail
// shows below the book: pull that up and the ribbon peels out from between the pages, and laid down it marks this one.
// While it moves it is a strip of cloth in 3D (points held apart by its length, gravity, the page as a floor), seen by the
// same eye as the book. At rest it is the photographed ribbon again. Lengths are in widths of the flat book's picture.
import { $, clamp, lerp, easeInOutCubic, sineInOut, ui, phone, soonest } from "./util.js";
import { book, geometry } from "./book.js";
import { pages, markSpread } from "./pages.js";
import { turning, settled } from "./turn.js";

const flat = $("flat"), canvas = $("ribbon"), g = canvas.getContext("2d");
const N = 34, WIDE = 25 / 1800, EDGE = 1040 / 1800;          // EDGE: where the paper ends and the tail comes out
const LINE = [[899.5, 91], [899.5, 1030], [900.5, 1042], [903.5, 1054], [908, 1066], [912, 1078], [917, 1090], [922.5, 1102], [928.5, 1114], [935, 1126], [941, 1138], [948.5, 1150], [955, 1162], [963, 1176]].map(([x, y]) => [x / 1800, y / 1800]);
const seg = LINE.slice(1).map((q, i) => Math.hypot(q[0] - LINE[i][0], q[1] - LINE[i][1])), LONG = seg.reduce((a, b) => a + b), STEP = LONG / (N - 1);
const REST = Array.from({ length: N }, (_, i) => {           // the photographed ribbon, as N points an equal way apart
  let d = i * STEP, k = 0;
  while (k < seg.length - 1 && d > seg[k]) d -= seg[k++];
  const t = Math.min(1, d / seg[k]);
  return { x: lerp(LINE[k][0], LINE[k + 1][0], t), y: lerp(LINE[k][1], LINE[k + 1][1], t), z: 0 };
});
const TAIL = REST.findIndex((q) => q.y >= EDGE), END = REST[N - 1], GX = REST[0].x;
let P = [], L = null, api = null;                            // P: the points now; L: what is being done with it
export const ribbonLive = () => !!L;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------------------------------------------------------------- the cloth
function step(h) {
  const { hand, held, front } = L;
  for (let i = 1; i < N; i++) {
    const p = P[i];
    if (i < front) {                                         // still between the pages
      const r = REST[i]; p.x = lerp(p.x, r.x, 0.3); p.y = lerp(p.y, r.y, 0.3); p.z *= 0.6; p.ox = p.x; p.oy = p.y; p.oz = p.z; continue;
    }
    const low = p.z <= 0.0005, drag = low ? 0.86 : 0.982;
    const vx = (p.x - p.ox) * drag, vy = (p.y - p.oy) * drag, vz = (p.z - p.oz) * 0.97;
    p.ox = p.x; p.oy = p.y; p.oz = p.z;
    p.x += vx; p.y += vy + (L.fall ? 0.05 * h * h : 0); p.z += vz - 1.9 * h * h;
  }
  if (L.lay > 0) for (let i = 1; i < N; i++) {               // it settles into the gutter from the spine down
    const a = clamp(L.lay * 2.1 - (i / N) * 1.1), k = 0.3 * a * a, r = REST[i], p = P[i];
    p.x += (r.x - p.x) * k; p.y += (r.y - p.y) * k; p.z += (0 - p.z) * k * 0.7;
  }
  for (let n = 0; n < 14; n++) {
    P[0].x = REST[0].x; P[0].y = REST[0].y; P[0].z = 0;
    if (held >= 0) { P[held].x = hand.x; P[held].y = hand.y; P[held].z = hand.z; }
    for (let i = 0; i < N - 1; i++) join(i, i + 1, STEP, 1, false);
    for (let i = 0; i < N - 2; i++) join(i, i + 2, STEP * 1.86, 0.35, true);     // cloth, not thread: it will not fold sharp
    for (let i = 1; i < N; i++) if (P[i].z < 0) P[i].z = 0;
  }
}
function join(a, b, len, stiff, onlyShort) {
  const p = P[a], q = P[b], fixA = a === 0 || a < L.front || a === L.held, fixB = b < L.front || b === L.held;
  if (fixA && fixB) return;
  const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, d = Math.hypot(dx, dy, dz) || 1e-6;
  if (onlyShort && d >= len) return;
  const k = (stiff * (d - len)) / d / (fixA || fixB ? 1 : 2);
  if (!fixA) { p.x += dx * k; p.y += dy * k; p.z += dz * k; }
  if (!fixB) { q.x -= dx * k; q.y -= dy * k; q.z -= dz * k; }
}

// ---------------------------------------------------------------- drawing it
function size() {
  const r = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight;
  if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); }
  canvas.style.width = w + "px"; canvas.style.height = h + "px";      // beside a book the desk is narrower than the window: the picture must not be squeezed into it
  g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
}
function paint(alpha = 1) {
  size();
  const m = geometry(), from = Math.max(0, Math.round(L ? L.front : 0)), EYE = 1.25;
  const at = (x, y, z) => { const k = EYE / (EYE - Math.min(z, 0.7)); return [m.oL + (GX + (x - GX) * k) * m.W, m.oT + (0.34 + (y - 0.34) * k) * m.W]; };
  g.globalAlpha = alpha;
  g.lineJoin = "round"; g.lineCap = "butt";
  const Q = curve(from), M = Q.length;                         // drawn along a smooth curve through the points
  shade(Q, m, alpha);
  let wx = 1, wy = 0, wz = 0;                                 // the width of the strip, carried along it without twisting
  const left = [], right = [], lit = [];
  for (let i = 0; i < M; i++) {
    const a = Q[Math.max(0, i - 1)], b = Q[Math.min(M - 1, i + 1)];
    let tx = b.x - a.x, ty = b.y - a.y, tz = b.z - a.z; const d = Math.hypot(tx, ty, tz) || 1; tx /= d; ty /= d; tz /= d;
    const k = wx * tx + wy * ty + wz * tz; wx -= k * tx; wy -= k * ty; wz -= k * tz;
    let e = Math.hypot(wx, wy, wz);
    if (e < 0.05) { wx = -ty; wy = tx; wz = 0; e = Math.hypot(wx, wy) || 1; }
    wx /= e; wy /= e; wz /= e;
    if (Q[i].z < 0.002) { wz *= 0.5; }                        // flat on the paper it lies flat
    const h = WIDE / 2, cut = i === M - 1 ? 0.55 * WIDE : 0;   // the end is cut on the slant
    left.push(at(Q[i].x + wx * h - tx * cut, Q[i].y + wy * h - ty * cut, Q[i].z + wz * h));
    right.push(at(Q[i].x - wx * h + tx * cut * 0.6, Q[i].y - wy * h + ty * cut * 0.6, Q[i].z - wz * h));
    const nz = tx * wy - ty * wx, ny = tz * wx - tx * wz;     // towards the eye; towards the lamp above the page
    lit.push({ face: Math.abs(nz), sheen: clamp(0.5 + 0.9 * ny * Math.sign(nz || 1)), back: nz > 0, y: Q[i].y });
  }
  const order = []; for (let i = 0; i < M - 1; i++) order.push(i);
  order.sort((a, b) => Q[a].z + Q[a + 1].z - Q[b].z - Q[b + 1].z);
  for (const i of order) {
    const s = lit[i], t = lit[i + 1], face = (s.face + t.face) / 2, depth = clamp((s.y - 0.05) / 0.55);
    const lift = Math.min(1, (Q[i].z + Q[i + 1].z) * 9), sheen = (s.sheen + t.sheen) / 2;
    const b = lerp(1, 0.56 + 0.44 * face + 0.34 * (sheen - 0.5), lift) * (1 + 0.12 * lift);
    const c = [lerp(173, 137, depth), lerp(67, 49, depth), lerp(64, 50, depth)].map((v) => Math.round(clamp(v * b, 0, 255)));
    g.fillStyle = g.strokeStyle = `rgb(${c})`; g.lineWidth = 0.7;
    g.beginPath(); g.moveTo(...left[i]); g.lineTo(...left[i + 1]); g.lineTo(...right[i + 1]); g.lineTo(...right[i]); g.closePath(); g.fill(); g.stroke();
    g.lineWidth = Math.max(0.6, WIDE * m.W * 0.05);           // woven edges, and a soft light down the middle
    g.strokeStyle = "rgba(70,12,12,.38)"; g.beginPath(); g.moveTo(...left[i]); g.lineTo(...left[i + 1]); g.moveTo(...right[i]); g.lineTo(...right[i + 1]); g.stroke();
    const mid = (j, u) => [lerp(left[j][0], right[j][0], u), lerp(left[j][1], right[j][1], u)];
    g.strokeStyle = `rgba(255,190,170,${0.05 + 0.16 * lift * clamp(sheen)})`; g.lineWidth = Math.max(0.5, Math.hypot(left[i][0] - right[i][0], left[i][1] - right[i][1]) * 0.34);
    g.beginPath(); g.moveTo(...mid(i, 0.42)); g.lineTo(...mid(i + 1, 0.42)); g.stroke();
  }
  g.globalAlpha = 1;
}

// A curve through the points that show, three steps to each, with the last small kinks eased out while it is in the air.
function curve(from) {
  const S = P.map((p, i) => { const a = P[i - 1], b = P[i + 1]; if (!a || !b) return p; const k = Math.min(0.5, p.z * 25 + 0.12) * 0.9; return { x: lerp(p.x, (a.x + b.x) / 2, k), y: lerp(p.y, (a.y + b.y) / 2, k), z: lerp(p.z, (a.z + b.z) / 2, k) }; });
  const out = [], n = N - 1;
  for (let i = from; i < n; i++) for (let j = 0; j < 4; j++) {
    const t = j / 4, q = [S[Math.max(from, i - 1)], S[i], S[i + 1], S[Math.min(n, i + 2)]], o = {};
    for (const c of ["x", "y", "z"]) o[c] = 0.5 * (2 * q[1][c] + (q[2][c] - q[0][c]) * t + (2 * q[0][c] - 5 * q[1][c] + 4 * q[2][c] - q[3][c]) * t * t + (3 * q[1][c] - q[0][c] - 3 * q[2][c] + q[3][c]) * t * t * t);
    o.z = Math.max(0, o.z); out.push(o);
  }
  out.push(S[n]);
  return out;
}
// Its shadow: drawn small and stretched, which softens it; it slides off and spreads as the ribbon rises.
const soft = document.createElement("canvas"), sg = soft.getContext("2d"), SMALL = 7;
function shade(Q, m, alpha) {
  const w = Math.ceil(innerWidth / SMALL), h = Math.ceil(innerHeight / SMALL);
  if (soft.width !== w || soft.height !== h) { soft.width = w; soft.height = h; }
  sg.clearRect(0, 0, w, h); sg.lineCap = "round"; sg.strokeStyle = "rgb(34,20,8)";
  for (let i = 0; i < Q.length - 1; i++) {
    const p = Q[i], q = Q[i + 1], z = (p.z + q.z) / 2;
    sg.lineWidth = (WIDE * m.W * (0.95 + z * 4)) / SMALL;
    sg.beginPath(); sg.moveTo((m.oL + (p.x + p.z * 0.3 + 0.0012) * m.W) / SMALL, (m.oT + (p.y + p.z * 0.42 + 0.0015) * m.W) / SMALL); sg.lineTo((m.oL + (q.x + q.z * 0.3 + 0.0012) * m.W) / SMALL, (m.oT + (q.y + q.z * 0.42 + 0.0015) * m.W) / SMALL); sg.stroke();
  }
  g.globalAlpha = 0.34 * alpha; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  g.drawImage(soft, 0, 0, w * SMALL, h * SMALL);
  g.globalAlpha = alpha;
}

// ---------------------------------------------------------------- from rest, through the air, to rest
function begin(marked) {
  P = REST.map((q) => ({ ...q, ox: q.x, oy: q.y, oz: 0 }));
  L = { front: marked ? 0 : TAIL, hand: { ...END }, held: N - 1, lay: 0, t: performance.now(), marked, page: api.page(), done: null, run: null };
  ui.modal++;
  document.activeElement?.blur?.();
  paint(); canvas.hidden = false; flat.classList.add("rib-live");
  if (phone()) api.pan(0.5, 320);                             // the gutter comes to the middle, so the whole ribbon is in sight
  soonest(tick);
  return L;
}
function tick(now) {
  if (!L) return;
  const dt = clamp((now - L.t) / 1000, 0, 0.034); L.t = now;
  try {
    L.run?.(now, dt);
    if (!L) return;
    const n = Math.max(1, Math.round(dt / 0.0042));
    for (let i = 0; i < n; i++) step(0.0042);
    paint();
  } catch (e) { reportError(e); if (L) dropIt(); return; }
  soonest(tick);
}
// Whatever goes wrong, the ribbon goes back to where it was and the notebook is free again.
export function dropIt() { const l = L; press = null; L = null; canvas.hidden = true; flat.classList.remove("rib-live"); if (!l) return; ui.modal = Math.max(0, ui.modal - 1); api.mark(undefined); l.done?.(); }
async function finish(marked) {
  const l = L; L = null;
  P = REST.map((q) => ({ ...q })); const front = marked ? 0 : TAIL;
  api.mark(marked ? (l.marked ? undefined : l.page) : l.off ? null : undefined);       // undefined: as it was
  flat.classList.remove("rib-live");
  const t0 = performance.now();
  await new Promise((ok) => { const fade = () => { const k = clamp((performance.now() - t0) / 170); if (!L) { L = { front }; try { paint(1 - k); } finally { L = null; } } k < 1 ? soonest(fade) : ok(); }; fade(); });
  canvas.hidden = true;
  ui.modal--;
  if (phone()) api.pan(l.page % 2, 420);
  l.done?.();
}
const near = () => (phone() ? 0.62 : 1);                     // a phone is narrow: the hand keeps closer to the spine
// A smooth way for the hand through a few points, in ms.
function path(pts, ms, then) {
  const t0 = performance.now(), n = pts.length - 1;
  L.run = (now) => {
    const k = clamp((now - t0) / ms), u = sineInOut(k) * n, i = Math.min(n - 1, Math.floor(u)), t = u - i;
    const q = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(n, i + 2)]];
    for (const a of ["x", "y", "z"]) L.hand[a] = 0.5 * (2 * q[1][a] + (q[2][a] - q[0][a]) * t + (2 * q[0][a] - 5 * q[1][a] + 4 * q[2][a] - q[3][a]) * t * t + (3 * q[1][a] - q[0][a] - 3 * q[2][a] + q[3][a]) * t * t * t);
    L.hand.z = Math.max(0, L.hand.z);
    pts.each?.(k);
    if (k >= 1) then();
  };
}
const peel = (y) => { L.front = Math.min(L.front, Math.max(0, TAIL * (1 - clamp(((EDGE - y) / EDGE) * 1.75)))); };   // it comes out of the pages as the hand goes up
function settleDown(ms = 620) {                               // let go: it pours into the gutter
  const from = { ...L.hand }, t0 = performance.now(), l = L;
  L.fall = true;
  L.run = (now) => {
    const k = clamp((now - t0) / ms), e = easeInOutCubic(k);
    if (l.held >= 0) { const r = REST[l.held]; l.hand.x = lerp(from.x, r.x, e); l.hand.y = lerp(from.y, r.y, e) ; l.hand.z = from.z * (1 - e) + Math.sin(Math.PI * k) * 0.012; }
    l.lay = k * 1.0 + 0.001;
    if (k >= 1) l.run = (n2) => { l.lay = 1; const far = Math.max(...P.map((p, i) => Math.hypot(p.x - REST[i].x, p.y - REST[i].y, p.z))); if (far < 0.0012 || n2 - t0 > ms + 420) finish(true); };
  };
}
function bringOver(quick) {                                   // the hand carries the end up over the page and back down the gutter
  const h = { ...L.hand }, side = h.x < GX ? -1 : 1, c = (x, y, z) => ({ x: GX + side * x * near(), y, z });
  const pts = quick ? [h, c(0.12, 0.27, 0.13), c(0.07, 0.42, 0.09)] : [h, c(0.15, 0.5, 0.07), c(0.2, 0.3, 0.14), c(0.12, 0.27, 0.13), c(0.06, 0.44, 0.08)];
  pts.each = () => peel(L.hand.y);
  path(pts, quick ? 520 : 980, () => { L.front = 0; settleDown(); });
}

// The tool, or a tap on the tail: mark the page in view.
export async function layRibbon() {
  if (L || ui.modal || turning() || book.state !== "open" || !pages.ready) return;
  await settled();
  if (calm()) return api.mark(api.page());
  begin(false);
  return new Promise((ok) => { L.done = ok; bringOver(false); });
}
// Take it off this page: the end goes up, and the ribbon is tucked away under the pages again.
export async function tuckRibbon() {
  if (L || ui.modal || turning() || book.state !== "open" || !pages.ready) return;
  await settled();
  if (calm()) return api.mark(null);
  begin(true); L.off = true;
  return new Promise((ok) => {
    L.done = ok;
    const pts = [{ ...END }, { x: GX + 0.15 * near(), y: 0.5, z: 0.07 }, { x: GX + 0.17 * near(), y: 0.36, z: 0.11 }, { x: GX + 0.13 * near(), y: 0.52, z: 0.06 }, { ...END }];
    pts.each = (k) => { if (k > 0.42) L.front = Math.max(L.front, TAIL * easeInOutCubic(clamp((k - 0.42) / 0.5))); };
    path(pts, 1050, () => { L.lay = 1; const t = performance.now(); L.run = (n) => { if (n - t > 160) finish(false); }; });
  });
}

// ---------------------------------------------------------------- by hand
// The tail, pulled up: marks this page. The ribbon where it lies: picked up and let fall, for the feel of it.
let press = null;
const spot = (e) => { const m = geometry(); return { x: (e.clientX - m.oL) / m.W, y: (e.clientY - m.oT) / m.W }; };
function down(e) {
  if (L || ui.modal || turning() || book.state !== "open" || e.button !== 0 || !pages.ready) return;
  e.preventDefault(); e.stopPropagation();
  press = { id: e.pointerId, el: e.currentTarget, x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY, live: false, here: markSpread() === pages.spread };
  try { press.el.setPointerCapture(e.pointerId); } catch { /* fine */ }
}
function move(e) {
  if (!press || e.pointerId !== press.id) return;
  press.cx = e.clientX; press.cy = e.clientY;
  if (press.live || Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return;
  if (L || ui.modal || turning() || book.state !== "open") { press = null; return; }     // something else began meanwhile
  const q = spot({ clientX: press.x, clientY: press.y });
  press.live = true;
  begin(press.here);
  let j = N - 1;
  if (press.here) { let best = 9; REST.forEach((r, i) => { const d = Math.hypot(r.x - q.x, r.y - q.y); if (i > 3 && d < best) { best = d; j = i; } }); }
  L.held = j; L.hand = { ...REST[j] }; L.off0 = { x: REST[j].x - q.x, y: REST[j].y - q.y };
  const p = press;
  L.run = (_, dt) => {                                       // the finger holds the ribbon off the page, higher the further it is taken
    const s = spot({ clientX: p.cx, clientY: p.cy }), h = L.hand, k = 1 - Math.pow(0.0000005, dt), far = Math.hypot(s.x + L.off0.x - REST[j].x, s.y + L.off0.y - REST[j].y);
    let x = s.x + L.off0.x, y = s.y + L.off0.y; const z = Math.min(0.12, 0.015 + far * 0.3);
    const reach = j * STEP * 0.97, dx = x - REST[0].x, dy = y - REST[0].y, d = Math.hypot(dx, dy, z);   // it is sewn in at the top: no further than its length
    if (d > reach) { const c = reach / d; x = REST[0].x + dx * c; y = REST[0].y + dy * c; }
    h.x = lerp(h.x, x, k); h.y = lerp(h.y, y, k); h.z = lerp(h.z, z, k);
    if (!p.here) peel(h.y);
  };
}
function up(e) {
  if (!press || e.pointerId !== press.id) return;
  const p = press; press = null;
  if (!p.live) { if (e.type === "pointerup") tapped(p); return; }
  if (!L) return;
  if (p.here) { L.held = L.held === N - 1 ? L.held : -1; return settleDown(560); }
  if (L.front < TAIL * 0.72) return bringOver(L.front < TAIL * 0.3);
  const l = L, from = { ...l.hand }, t0 = performance.now(), f0 = l.front;                        // hardly pulled: it slips back under the pages
  l.run = (now) => { const k = clamp((now - t0) / 260), a = easeInOutCubic(k); for (const c of ["x", "y", "z"]) l.hand[c] = lerp(from[c], END[c] ?? 0, a); l.front = lerp(f0, TAIL, a); l.lay = a; if (k >= 1) finish(false); };
}
function tapped(p) {
  const at = markSpread();
  if (at === pages.spread) { if (p.el.id === "tailHit") nudge(); }
  else if (at >= 0) api.go();                                 // a finger in at the ribbon: the book falls open there
  else layRibbon();
}
function nudge() {
  if (calm()) return;
  begin(true); const j = N - 1, t0 = performance.now(); L.held = j;
  L.run = (now) => { const k = clamp((now - t0) / 260), s = Math.sin(Math.PI * k * 0.5); L.hand.x = END.x + 0.03 * s; L.hand.y = END.y - 0.045 * s; L.hand.z = 0.05 * s; if (k >= 1) settleDown(420); };
}

export function initRibbon(a) {
  api = a;
  for (const el of [$("tailHit"), $("ribHit")]) {
    el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    el.addEventListener("click", (e) => e.stopPropagation());
  }
}
