// Reads handwriting: strokes in, words out. All of it happens on this device (js/hand-work.js, vendor/hand); nothing written is sent anywhere.
// The reader weighs some 25 MB, brought the first time it is wanted and kept from then on.
import { make } from "./util.js";

let work = null, n = 0; const due = new Map();
export function wake() {                                     // starts bringing the reader in, so that it is ready when asked
  if (work) return; work = new Worker(new URL("./hand-work.js", import.meta.url), { type: "module" });
  work.onmessage = ({ data: d }) => { const w = due.get(d.id); if (!w) return; due.delete(d.id); d.bad ? w.no(new Error(d.bad)) : w.ok(d.t); };
  const fall = (e) => { const all = [...due.values()]; due.clear(); work?.terminate(); work = null; for (const w of all) w.no(e); };      // nobody is left waiting; the next time it starts over
  work.onerror = (e) => { e.preventDefault?.(); fall(new Error(e.message || "worker")); };
  ask({ wake: 1 }).catch(fall);
}
const ask = (m, move) => new Promise((ok, no) => { m.id = ++n; due.set(m.id, { ok, no }); work.postMessage(m, move || []); });

const span = (k) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const p of k.pts) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); } return { k, x0: a, y0: b, x1: c, y1: d, h: d - b, m: (b + d) / 2 }; };
// The strokes in lines, each line in words. pitch: how far apart the lines of the sheet are.
export function lay(ks, pitch) {
  const all = ks.map(span).sort((a, b) => a.x0 - b.x0), hs = all.map((s) => s.h).sort((a, b) => a - b), tall = hs[Math.floor(hs.length * 0.8)] || 1, gap = Math.max(pitch * 0.95, tall * 1.1), lines = [];
  const far = (s, l) => { const near = l.big.slice(-4); return near.reduce((a, t) => a + t.m, 0) / near.length - s.m; };
  for (const s of all) if (s.h >= tall * 0.33) {
    const l = lines.map((l) => [Math.abs(far(s, l)), l]).sort((a, b) => a[0] - b[0])[0];
    if (l && l[0] < gap * 0.5) l[1].big.push(s); else lines.push({ big: [s], all: [] });
  }
  if (!lines.length) lines.push({ big: all, all: [] });
  for (const l of lines) l.all = [...l.big];
  for (const s of all) if (!lines.some((l) => l.all.includes(s))) {    // accents, dots, dashes: they go with the letters they are nearest to, mostly those below them
    let best = lines[0], bd = 1e9;
    for (const l of lines) { const by = [...l.big].sort((a, b) => Math.max(0, a.x0 - s.x1, s.x0 - a.x1) - Math.max(0, b.x0 - s.x1, s.x0 - b.x1)).slice(0, 2), y0 = Math.min(...by.map((t) => t.y0)), y1 = Math.max(...by.map((t) => t.y1)), d = s.m < y0 ? y0 - s.m : s.m > y1 ? (s.m - y1) * 1.8 : 0; if (d < bd) { bd = d; best = l; } }
    best.all.push(s);
  }
  for (const l of lines) {
    l.all.sort((a, b) => a.x0 - b.x0); const m = l.big.map((s) => s.m).sort((a, b) => a - b), ends = l.big.map((s) => s.y1).sort((a, b) => a - b);
    l.m = m[m.length >> 1]; l.base = ends[Math.floor(ends.length * 0.4)]; l.x0 = Math.min(...l.all.map((s) => s.x0)); l.x1 = Math.max(...l.all.map((s) => s.x1));
    l.words = []; let x = -1e9; for (const s of l.all) { if (s.x0 - x > gap * 0.2) l.words.push([]); l.words.at(-1).push(s); x = Math.max(x, s.x1); }
  }
  return Object.assign(lines.sort((a, b) => a.m - b.m), { gap });
}

// A word drawn 48 dots high, the way the reader wants it, in a few hands: thinner, thicker, more and less slanted.
const HANDS = [[3, 0, 1], [5, 0, 1], [4, 0.15, 1], [4, -0.12, 1], [4, 0, 1.15], [4, 0, 0.88]];
let cv = null;
function picture(word, [lw, lean, wide], unit) {
  lw *= unit; const P = word.map(({ k }) => k.pts.map(([x, y]) => [(x - lean * y) * wide, y])), xs = P.flat().map((p) => p[0]), ys = P.flat().map((p) => p[1]), pad = 7 * unit + lw / 2, x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, W = Math.max(...xs) + pad - x0, H = Math.max(...ys) + pad - y0, s = 48 / H, w = Math.max(48, Math.min(1600, Math.ceil(W * s)));
  cv ||= make("canvas"); cv.width = w; cv.height = 48; const g = cv.getContext("2d", { willReadFrequently: true }); g.fillStyle = "#fff"; g.fillRect(0, 0, w, 48); g.setTransform(w / W, 0, 0, s, (-x0 * w) / W, -y0 * s); g.lineCap = g.lineJoin = "round"; g.lineWidth = lw; g.strokeStyle = "#000";
  for (const p of P) { g.beginPath(); g.moveTo(p[0][0], p[0][1]); if (p.length === 1) g.lineTo(p[0][0] + 0.1, p[0][1]); for (const q of p) g.lineTo(q[0], q[1]); g.stroke(); }
  g.setTransform(1, 0, 0, 1, 0, 0); const d = g.getImageData(0, 0, w, 48).data, a = new Float32Array(w * 48); for (let i = 0; i < a.length; i++) a[i] = d[i * 4] / 127.5 - 1; return { w, a };
}
// lines: from lay(). own: words the notebooks and the books already use, which weigh more.
export async function read(lines, own = []) {
  wake(); const unit = lines.gap / 66.7, W = lines.map((l) => l.words.map((w) => HANDS.map((h) => picture(w, h, unit))));
  return ask({ W, own }, W.flat(2).map((p) => p.a.buffer));
}
