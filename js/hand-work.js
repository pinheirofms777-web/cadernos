// The reader of handwriting, away from the screen's own thread. A small network gives, for each strip of a word's picture, how likely each letter is
// (PaddleOCR's PP-OCRv6, cut down to our letters and trained further on the owner's own hand); then the words of the language are held against that.
import * as ort from "../vendor/hand/ort.wasm.min.mjs";

const HOME = new URL("../vendor/hand/", import.meta.url).href, CASED = "GnRH LH FSH TSH ACTH GH IGF HDL LDL VLDL ATP ADP AMP AMPc GMPc DNA RNA mRNA RNAm NADH NAD FADH2 GABA PTH ADH CRH TRH hCG IMC TMB HbA1c pH CoA mTOR AMPK IL TNF SNC SNA SNP PRL T3 T4 CCK GLP GLUT4 VO2".split(" ");
const LM = 1.6, STRANGE = 20, OWN = -5, INNER = 4;        // how much the use of a word weighs; what a word nobody knows costs; the use given to the owner's words; a capital inside a line
let ready = null;
const get = async (f) => { const r = await fetch(HOME + f); if (!r.ok) throw new Error(f + " " + r.status); return r; };
const fold = (s) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const bits = (s) => { let m = 0; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i) - 97; if (c >= 0 && c < 26) m |= 1 << c; } return m; };
const count = (n) => { n -= (n >>> 1) & 0x55555555; n = (n & 0x33333333) + ((n >>> 2) & 0x33333333); return (((n + (n >>> 4)) & 0xf0f0f0f) * 0x1010101) >>> 24; };
async function start() {
  ort.env.wasm.wasmPaths = HOME; ort.env.wasm.numThreads = 1; ort.env.logLevel = "error";
  const [net, chars, words] = await Promise.all([get("letra.onnx").then((r) => r.arrayBuffer()), get("letras.json").then((r) => r.json()), get("palavras.txt").then((r) => r.text())]);
  const ses = await ort.InferenceSession.create(net, { executionProviders: ["wasm"], graphOptimizationLevel: "all" }), lex = [], by = new Map();
  const add = (w, p) => { const f = fold(w), e = { w, p, f, b: bits(f) }; lex.push(e); by.set(w, e); };
  for (const l of words.split("\n")) { const i = l.indexOf(" "); if (i < 0) continue; const p = -l.slice(0, i) / 10; for (const w of l.slice(i + 1).split(" ")) add(w, p); }
  for (const w of CASED) add(w, -4.5);
  return { ses, chars, ix: new Map(chars.map((c, i) => [c, i])), lex, by, add };
}
async function run(E, { w, a }) {
  const x = new Float32Array(w * 48 * 3); for (let c = 0; c < 3; c++) x.set(a, c * a.length);
  const out = await E.ses.run({ [E.ses.inputNames[0]]: new ort.Tensor("float32", x, [1, 3, 48, w]) }), t = out[E.ses.outputNames[0]], [, T, C] = t.dims, L = new Float32Array(t.data.length);
  for (let i = 0; i < L.length; i++) L[i] = Math.log(Math.max(t.data[i], 1e-7)); return { T, C, L };
}
function plain(E, { T, C, L }) { let s = "", was = 0; for (let t = 0; t < T; t++) { let b = 0; for (let c = 1; c < C; c++) if (L[t * C + c] > L[t * C + b]) b = c; if (b && b !== was) s += E.chars[b]; was = b; } return s.trim(); }
const sum = (a, b) => (a < b ? b + Math.log1p(Math.exp(a - b)) : a === -Infinity ? a : a + Math.log1p(Math.exp(b - a)));
function chance({ T, C, L }, ys) {                          // that the picture says exactly these letters, however wide each one is
  const S = ys.length * 2 + 1, y = new Int32Array(S); ys.forEach((c, i) => { y[i * 2 + 1] = c; }); let a = new Float64Array(S).fill(-1e9), b = new Float64Array(S); a[0] = L[0]; a[1] = L[y[1]];
  for (let t = 1; t < T; t++) { for (let s = 0; s < S; s++) { let v = a[s]; if (s) v = sum(v, a[s - 1]); if (s > 1 && y[s] && y[s] !== y[s - 2]) v = sum(v, a[s - 2]); b[s] = v + L[t * C + y[s]]; } [a, b] = [b, a]; }
  return sum(a[S - 1], a[S - 2]);
}
const row = new Uint8Array(64), row2 = new Uint8Array(64);
function off(a, b, most) {                                   // how many letters apart two words are, or 99 when more than most
  let p = row, q = row2; const n = b.length; for (let j = 0; j <= n; j++) p[j] = j;
  for (let i = 1; i <= a.length; i++) { q[0] = i; let low = i; const x = a.charCodeAt(i - 1); for (let j = 1; j <= n; j++) { const v = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (x === b.charCodeAt(j - 1) ? 0 : 1)); q[j] = v; if (v < low) low = v; } if (low > most) return 99; [p, q] = [q, p]; }
  return p[n];
}
const PARTS = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u, up = (w) => w[0].toUpperCase() + w.slice(1);
function best(E, Ls, own, first) {
  const raw = [...new Set(Ls.map((L) => plain(E, L)))].filter(Boolean), got = new Map(); if (!raw.length) return "";
  const fit = (s) => { const ys = []; for (const c of s) { const i = E.ix.get(c); if (!i) return -1e9; ys.push(i); } return Ls.reduce((a, L) => a + Math.max(chance(L, ys), -40), 0) / Ls.length; };
  const seen = new Map(), say = (s, more) => { if (!s) return; if (!seen.has(s)) seen.set(s, fit(s)); const v = seen.get(s) + more; if (v > (got.get(s) ?? -1e9)) got.set(s, v); };
  for (const g of raw) {
    const [, pre, core, post] = PARTS.exec(g); if (!core || /^[\p{N}.,%/-]+$/u.test(core)) { say(g, -4); continue; }
    say(g, -STRANGE); const f = fold(core), n = f.length, B = bits(f), most = n <= 2 ? 1 : n <= 5 ? 2 : n <= 8 ? 3 : 5, near = [], caps = (core.match(/\p{Lu}/gu) || []).length; if (n > 40) continue;
    for (const e of E.lex) if (Math.abs(e.f.length - n) <= 2 && e.f.length < 60 && count(e.b ^ B) <= most * 2) { const d = off(f, e.f, most); if (d <= most) near.push([d, own.has(e.w) ? Math.max(e.p, OWN) : e.p, e.w]); }
    near.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    for (const [, p, w] of near.slice(0, 80)) { const vs = w !== w.toLowerCase() ? [w] : caps > 1 ? [w, up(w), w.toUpperCase()] : [w, up(w)]; for (const v of vs) say(pre + v + post, LM * p); }
  }
  const top = [...got].sort((a, b) => b[1] - a[1])[0]?.[0].toLowerCase(), cap = (s) => (!first && /^\P{L}*\p{Lu}\p{Ll}/u.test(s) ? INNER : 0);      // first which word it is, then whether it begins with a capital
  return [...got].filter(([s]) => s.toLowerCase() === top).sort((a, b) => b[1] - cap(b[0]) - a[1] + cap(a[0]))[0]?.[0] || "";
}
onmessage = async ({ data: d }) => {
  try {
    ready ||= start(); const E = await ready; if (d.wake) return postMessage({ id: d.id, t: "" });
    const own = new Set(d.own); for (const w of own) if (!E.by.has(w)) E.add(w, OWN);
    const out = []; for (const l of d.W) { const ws = []; for (const w of l) { const Ls = []; for (const p of w) Ls.push(await run(E, p)); const t = best(E, Ls, own, !ws.length && !out.length); if (t) ws.push(t); } if (ws.length) out.push(ws.join(" ").replace(/ (?=[,.;!?)]+( |$))/g, "")); }
    postMessage({ id: d.id, t: out.join("\n") });
  } catch (e) { ready = null; postMessage({ id: d.id, bad: String(e?.message || e) }); }
};
