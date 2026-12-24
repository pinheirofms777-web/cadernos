// A notebook in the hand: lifted off the desk as a solid thing, turned any way round, its sticky tabs standing out of the
// very leaves they are stuck to, each with its name beside it. The same cover picture as everywhere else, on a real shape.
// World units are screen pixels at the depth of the book; the book itself is modelled 1 high, facing the eye.
import { $, make, clamp, lerp, easeInOutCubic, wait, phone, ui, topGap } from "./util.js";
import { book, geometry } from "./book.js";
import { TINT } from "./tabs.js";

const LIB = "../vendor/three.module.min.js";
const W = 0.651, H = 1, T = 0.112, BOARD = 0.009, LIP = 0.012;      // the closed book, measured off the renders
const CROP = { x: 0.31678, y: 0.047, w: 0.36529, h: 0.84098 };        // where the shut cover lies in its picture
const BAND = { black: 0x3b3b3c, navy: 0x46517a, red: 0x9a4540, green: 0x426350, tan: 0xb08a60 }, HIDE = { black: 0x232324, navy: 0x2a3252, red: 0x7a2a27, green: 0x264435, tan: 0x91683f };
const root = $("spin"), canvas = $("spinView"), names = $("spinNames"), lines = $("spinLines"), title = $("spinTitle");
let THREE = null, R = null, api = null, S = null, loading = null;     // S: the book in hand
export const spinning = () => !!S;

export function warmSpin() { return (loading ||= import(LIB).then((m) => { THREE = m; }, (e) => { loading = null; throw e; })); }

function stage() {
  if (R) return;
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  gl.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 10, 20000);
  scene.add(new THREE.HemisphereLight(0xfff6e6, 0x7f86a0, 2.35));
  const key = new THREE.DirectionalLight(0xfff1da, 2.1); key.position.set(-0.5, 0.75, 1); scene.add(key);
  const rim = new THREE.DirectionalLight(0xbfd0ff, 1.1); rim.position.set(1, -0.2, 0.35); scene.add(rim);
  R = { gl, scene, cam, ray: new THREE.Raycaster() };
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); if (S) { api.say("A visão 3D foi interrompida. Tente de novo."); end(); } R = null; });
}
function frame() {
  const w = innerWidth, h = innerHeight, d = h / 2 / Math.tan((12 * Math.PI) / 180);
  if (R.w !== w || R.h !== h) { R.w = w; R.h = h; R.gl.setSize(w, h, false); R.cam.aspect = w / h; R.cam.position.z = d; R.cam.near = d * 0.1; R.cam.far = d * 3; R.cam.updateProjectionMatrix(); }
}

// ---------------------------------------------------------------- the model
function slab(w, h, r, depth, bevel = 0) {                            // square at the spine, round at the fore edge
  const s = new THREE.Shape(), x = w / 2, y = h / 2, q = 0.004;
  s.moveTo(-x + q, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0); s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2);
  s.lineTo(-x + q, y); s.absarc(-x + q, y - q, q, Math.PI / 2, Math.PI); s.lineTo(-x, -y + q); s.absarc(-x + q, -y + q, q, Math.PI, 1.5 * Math.PI);
  const g = new THREE.ExtrudeGeometry(s, { depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, -(depth - 2 * bevel) / 2);
  return g;
}
function project(g, w, h, u0 = 0, u1 = 1) {                            // lay a picture straight across a slab's face
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, lerp(u0, u1, clamp(p.getX(i) / w + 0.5)), clamp(p.getY(i) / h + 0.5));
}
const sheet2d = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")]; };
function picture(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, R.gl.capabilities.getMaxAnisotropy()); return t; }
async function build(n) {
  const col = BAND[n.cover] ? n.cover : "black", g = new THREE.Group(), junk = [];
  const im = new Image(); await new Promise((ok, bad) => { im.onload = ok; im.onerror = () => bad(new Error("cover")); im.src = `art/out/${col}-cover.webp`; });
  const face = api.font(n), fam = face.split(",")[0].replace(/"/g, "");
  await Promise.race([document.fonts?.load(`64px "${fam}"`, n.name).catch(() => {}), wait(900)]);
  const iw = im.naturalWidth, ih = im.naturalHeight, cw = Math.round(CROP.w * iw), ch = Math.round(CROP.h * ih), cut = (g2) => g2.drawImage(im, CROP.x * iw + 2, CROP.y * ih + 9, cw - 4, ch - 18, 0, 0, cw, ch);
  const [front, fg] = sheet2d(cw, ch); cut(fg);
  let px = 64; fg.font = `${px}px ${face}`; const wide = fg.measureText(n.name).width; if (wide > 520) { px = (px * 520) / wide; fg.font = `${px}px ${face}`; }
  fg.textAlign = "center"; fg.textBaseline = "middle";                // the name, pressed in: a dark edge above, a light one below
  const [light, dark, ink] = col === "tan" ? ["rgba(255,255,255,.2)", "rgba(0,0,0,.1)", "rgba(60,30,8,.62)"] : ["rgba(255,255,255,.08)", "rgba(0,0,0,.5)", col === "red" ? "rgba(255,235,225,.42)" : "rgba(255,255,255,.36)"];
  for (const [c, dy] of [[dark, -1.4], [light, 1.4], [ink, 0]]) { fg.fillStyle = c; fg.fillText(n.name, 0.4462 * cw, 0.794 * ch + dy); }
  const [back, bg] = sheet2d(cw, ch); cut(bg);
  const tf = picture(front), tb = picture(back); junk.push(tf, tb);
  const skin = (map) => new THREE.MeshStandardMaterial({ map, roughness: 0.62, metalness: 0 }), edge = new THREE.MeshStandardMaterial({ color: HIDE[col], roughness: 0.7 });
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
  const board = slab(W, H, 0.055, BOARD, 0.0022), rear = board.clone();
  project(board, W, H); project(rear, W, H, 0.78, 0.03);              // the back is the plain part of the same leather
  const solid = [add(board, [skin(tf), edge], 0, 0, T / 2 - BOARD / 2), add(rear, [skin(tb), edge], 0, 0, -T / 2 + BOARD / 2)];
  // the spine: a rounded strip from one board to the other
  const sp = new THREE.Shape(), a = T / 2, bow = 0.012;
  sp.moveTo(0.012, -a); sp.lineTo(0.002, -a); sp.bezierCurveTo(-bow, -a * 0.8, -bow, a * 0.8, 0.002, a); sp.lineTo(0.012, a); sp.lineTo(0.012, a - 0.008); sp.bezierCurveTo(-bow + 0.012, a * 0.7, -bow + 0.012, -a * 0.7, 0.012, -a + 0.008); sp.closePath();
  const sg = new THREE.ExtrudeGeometry(sp, { depth: H, bevelEnabled: false, curveSegments: 16 }); sg.translate(0, 0, -H / 2);
  const uv = sg.attributes.uv, sps = sg.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.1 + (sps.getY(i) / T + 0.5) * 0.16, sps.getZ(i) / H + 0.5);
  const spine = add(sg, skin(tb), -W / 2, 0, 0); spine.rotation.x = -Math.PI / 2; solid.push(spine);
  // the pages: cream, with the fine lines of their edges
  const [pc, pg] = sheet2d(64, 256); pg.fillStyle = "#e9e1cc"; pg.fillRect(0, 0, 64, 256);
  for (let y = 0; y < 256; y += 2) { pg.fillStyle = `rgba(92,78,54,${0.1 + 0.26 * Math.random()})`; pg.fillRect(0, y, 64, 1); }
  const tp = picture(pc); tp.wrapS = tp.wrapT = THREE.RepeatWrapping; tp.repeat.set(1, 1 / (T - 2 * BOARD)); junk.push(tp);
  const block = slab(W - LIP - 0.004, H - 2 * LIP, 0.044, T - 2 * BOARD), paper = new THREE.MeshStandardMaterial({ map: tp, roughness: 0.95 });
  const thick = add(block, [new THREE.MeshStandardMaterial({ color: 0xe9e1cc, roughness: 0.95 }), paper], -LIP / 2 + 0.002, 0, 0); solid.push(thick);
  // the elastic, all the way round
  const bandMat = new THREE.MeshStandardMaterial({ color: BAND[col], roughness: 0.55 }), bx = (0.849 - 0.5) * W, bw = 0.0375, e = 0.0032;
  add(new THREE.BoxGeometry(bw, H + 2 * e, e), bandMat, bx, 0, T / 2 + e / 2); add(new THREE.BoxGeometry(bw, H + 2 * e, e), bandMat, bx, 0, -T / 2 - e / 2);
  add(new THREE.BoxGeometry(bw, e, T + 2 * e), bandMat, bx, H / 2 + e / 2, 0); add(new THREE.BoxGeometry(bw, e, T + 2 * e), bandMat, bx, -H / 2 - e / 2, 0);
  // how deep a page lies. A notebook has more leaves than are written, so the first ones are near the front
  const tabs = n.tabs || [], leaf = (p) => Math.ceil(p / 2), last = Math.max(0, ...tabs.map((t) => leaf(t.p)), Number.isInteger(n.mark) ? leaf(n.mark) : 0), all = Math.max(14, last * 1.3);
  const deep = (p) => (T - 2 * BOARD) * (0.5 - clamp((leaf(p) + 0.6) / (all + 1), 0.04, 0.96));
  // the ribbon's tail, out of the page it marks
  const rz = Number.isInteger(n.mark) ? deep(n.mark) : 0, pts = [], idx = [], N = 14;
  for (let i = 0; i <= N; i++) { const k = i / N, y = -H / 2 + 0.03 - k * 0.175, x = -0.075 - 0.075 * k * k, z = rz + Math.sin(k * 2.6) * 0.018, tilt = 0.0045 * Math.sin(k * 3); pts.push(x - 0.0125, y - (i === N ? 0.012 : 0), z - tilt, x + 0.0125, y + (i === N ? 0.008 : 0), z + tilt); if (i) { const j = i * 2; idx.push(j - 2, j - 1, j, j - 1, j + 1, j); } }
  const rg = new THREE.BufferGeometry(); rg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3)); rg.setIndex(idx); rg.computeVertexNormals();
  add(rg, new THREE.MeshStandardMaterial({ color: 0xa5342f, roughness: 0.45, side: THREE.DoubleSide }));
  // the sticky tabs: a hair of paper, stuck on the leaf and out past the covers
  const TW = 0.118, TH = 0.079, OUT = W / 2 - LIP, marks = [];
  for (const t of tabs) {
    const [base, dot] = TINT[t.c] || TINT[0], [c, q] = sheet2d(236, 158);
    q.fillStyle = base; q.fillRect(0, 0, 236, 158); q.fillStyle = dot;
    for (let y = 0; y < 10; y++) for (let x = 0; x < 15; x++) { q.beginPath(); q.arc(x * 17 + (y % 2) * 8.5 + 4, y * 17 + 6, 3.6, 0, 7); q.fill(); }
    const both = [0, 1].map((flip) => {                               // the number sits on the part that shows, on either side
      const [c2, q2] = sheet2d(236, 158), at = flip ? 66 : 170; q2.drawImage(c, 0, 0);
      q2.fillStyle = base; q2.beginPath(); q2.roundRect(at - 38, 44, 76, 70, 30); q2.fill(); q2.fillStyle = "rgba(22,24,38,.86)"; q2.font = `62px ${api.font({ font: "Mansalva" })}`; q2.textAlign = "center"; q2.textBaseline = "middle"; q2.fillText(String(t.p + 1), at, 83);
      const tex = picture(c2); junk.push(tex); return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, transparent: true, opacity: 0.95 });
    });
    const plain = new THREE.MeshStandardMaterial({ color: base, roughness: 0.6 }), y = (H - 2 * LIP) * (0.5 - t.y) - TH / 2;
    const m = add(new THREE.BoxGeometry(TW, TH, 0.0012), [plain, plain, plain, plain, both[0], both[1]], OUT + TW / 2 - 0.03, y, deep(t.p));
    m.userData.tab = t; marks.push({ t, m, tip: new THREE.Vector3(OUT + TW - 0.03, y, deep(t.p)), mid: new THREE.Vector3(OUT + TW - 0.036, y, deep(t.p)) });
  }
  return { g, junk, solid, marks };
}
function scrap(m) { m.g.traverse((o) => { o.geometry?.dispose(); for (const x of [o.material].flat()) x?.dispose(); }); m.junk.forEach((t) => t.dispose()); R?.scene.remove(m.g); }

// ---------------------------------------------------------------- where it is held
const quat = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler((x * Math.PI) / 180, (y * Math.PI) / 180, (z * Math.PI) / 180, "XYZ"));
function onDesk() {                                                    // exactly over its picture on the desk
  const r = api.place(S.n.id), L = book.meta.lift[0];
  if (r.front) return { x: r.x + r.w / 2, y: r.y + r.h / 2, h: r.h * 0.965, q: new THREE.Quaternion(), low: r.low };      // in the pile it lies facing you
  return { x: r.x + L.cx * r.size, y: r.y + (L.cy + 0.012) * r.size, h: 0.735 * r.size, q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (-34 * Math.PI) / 180).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (-20 * Math.PI) / 180)) };
}
function inHand() {
  const T = topGap(), w = innerWidth, h = innerHeight - T, some = S.m.marks.length > 0, tall = phone() ? Math.min((h - 170) * 0.8, w * 0.98) : Math.min((h - 150) * 0.86, w * 0.6);
  return { x: w / 2, y: T + 56 + (h - 56 - 76) / 2, h: tall, q: quat(12, some ? -36 : -26, 0) };
}
function go(to, ms) {                                                  // carry it from where it is; what the finger has turned is part of that
  const from = { ...S.at, q: S.at.q.clone() };
  if (to.whole) { from.q = S.user.clone().multiply(S.at.q); from.h = S.at.h * S.zoom; S.user.identity(); S.zoom = 1; S.vx = S.vy = 0; }
  return new Promise((done) => { S.move = { from, to, t0: performance.now(), ms, done }; });
}
let raf = 0;
function tick(now) {
  if (!S) return;
  raf = requestAnimationFrame(tick);
  const dt = clamp((now - (S.t || now)) / 1000, 0, 0.05); S.t = now;
  if (S.move) {
    const { from, to, t0, ms, done } = S.move, k = clamp((now - t0) / ms), e = easeInOutCubic(k);
    S.at = { low: S.at.low, x: lerp(from.x, to.x, e), y: lerp(from.y, to.y, e) - Math.sin(Math.PI * k) * (to.arc ?? 0), h: lerp(from.h, to.h, e), q: from.q.clone().slerp(to.q, e) };
    if (k >= 1) { S.move = null; done(); if (!S) return; }
  }
  if (!S.down && (Math.abs(S.vx) > 0.02 || Math.abs(S.vy) > 0.02)) { turn(S.vx * dt, S.vy * dt); const f = Math.exp(-2.6 * dt); S.vx *= f; S.vy *= f; }
  paint(now);
}
function turn(ax, ay) {                                                // about the screen's own axes, so it always goes the way the finger does
  S.user.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ax)).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), ay)).normalize();
}
function paint(now) {
  frame();
  const { g } = S.m, a = S.at, k = a.h * S.zoom;
  const q = S.user.clone().multiply(a.q), room = phone() && S.m.marks.length && !S.leaving ? -new THREE.Vector3(1, 0, 0).applyQuaternion(q).x * innerWidth * 0.15 : 0;
  S.lean = lerp(S.lean || 0, room, 0.09);                              // on a phone it keeps aside, to leave the names their room
  g.position.set(a.x + S.lean - innerWidth / 2, innerHeight / 2 - a.y, 0); g.scale.setScalar(k); g.quaternion.copy(q);
  R.gl.render(R.scene, R.cam);
  if (S.held) tags(now);
}

// ---------------------------------------------------------------- the names beside the tabs
function tags(now) {
  const { marks, g, solid } = S.m, v = new THREE.Vector3(), out = [];
  g.updateMatrixWorld();
  if (!S.seen || now - S.seenAt > 90) {                                // which tabs the book itself is not hiding
    S.seenAt = now; S.seen = marks.map((q) => { v.copy(q.mid).applyMatrix4(g.matrixWorld); const dir = v.clone().sub(R.cam.position), far = dir.length(); R.ray.set(R.cam.position, dir.normalize()); R.ray.far = far - 1; return !R.ray.intersectObjects(solid, false).length; });
  }
  const mid = v.set(0, 0, 0).applyMatrix4(g.matrixWorld).project(R.cam).x;
  marks.forEach((q, i) => {
    const p = v.copy(q.tip).applyMatrix4(g.matrixWorld).project(R.cam), x = ((p.x + 1) / 2) * innerWidth, y = ((1 - p.y) / 2) * innerHeight;
    out.push({ i, x, y, side: p.x >= mid - 0.02 ? 1 : -1, on: S.seen[i] });
  });
  let d = "";
  for (const side of [1, -1]) {
    const row = out.filter((o) => o.on && o.side === side).sort((a, b) => a.y - b.y), gap = 34;
    row.forEach((o, j) => { o.ly = j ? Math.max(o.y, row[j - 1].ly + gap) : o.y; });
    const low = innerHeight - 96, spill = row.length ? Math.max(0, row[row.length - 1].ly - low) : 0;
    for (const o of row) {
      const b = S.tags[o.i], w = (b._w ||= b.offsetWidth), lx = side > 0 ? Math.min(o.x + 16, innerWidth - w - 8) : Math.max(8, o.x - 16 - w), ly = o.ly - spill;
      b.style.transform = `translate(${lx.toFixed(1)}px, ${(ly - 17).toFixed(1)}px)`;
      d += `M${o.x.toFixed(1)} ${o.y.toFixed(1)}L${(side > 0 ? lx : lx + w).toFixed(1)} ${ly.toFixed(1)}`;
    }
  }
  out.forEach((o) => S.tags[o.i].classList.toggle("off", !o.on));
  lines.firstElementChild.setAttribute("d", d);
}

// Out of the pile and back into it: what lies under the next notebook stays hidden until it is clear of it.
function slide(low, ms, out) {
  if (low == null) return;
  const shut = `inset(0 0 ${Math.max(0, innerHeight - low)}px 0)`, free = "inset(0 0 0 0)";
  canvas.animate({ clipPath: out ? [shut, shut, free] : [free, shut, shut], offset: out ? [0, 0.12, 0.62] : [0.2, 0.86, 1] }, { duration: ms, easing: "linear", fill: "none" });
}

// ---------------------------------------------------------------- picking up, putting back, opening
export async function pickUp(n, grip = null) {                         // grip: the pointer already dragging it
  if (S || ui.modal || book.state !== "shut") return;
  ui.modal++;
  S = { n, user: null, zoom: 1, vx: 0, vy: 0, down: null, held: false, pre: [0, 0] };
  if (grip) S.down = { id: grip.pointerId, x: grip.clientX, y: grip.clientY, moved: true };
  try {
    const slow = setTimeout(() => api.say("Preparando a visão 3D…", 0), 500);
    try { await warmSpin(); stage(); S.m = await build(n); } finally { clearTimeout(slow); if ($("say").textContent.startsWith("Preparando")) api.say(""); }
  } catch { S = null; ui.modal--; api.say("Não consegui montar a visão 3D neste aparelho."); return false; }
  S.user = new THREE.Quaternion(); S.at = onDesk(); turn(S.pre[0], S.pre[1]);
  R.scene.add(S.m.g);
  title.textContent = n.name; root.hidden = false;
  S.tags = S.m.marks.map(({ t }) => { const b = make("button", "stag"); b.type = "button"; b.style.setProperty("--c", (TINT[t.c] || TINT[0])[0]); b.append(make("span", "", t.t || "página " + (t.p + 1))); b.setAttribute("aria-label", `Abrir na página ${t.p + 1}${t.t ? ", " + t.t : ""}`); b.onclick = () => openAt(t.p); return b; });
  names.replaceChildren(...S.tags); lines.firstElementChild.setAttribute("d", "");
  frame(); paint(0); void root.offsetWidth; root.classList.add("on"); api.lifted(n.id);
  raf = requestAnimationFrame(tick);
  slide(S.at.low, 620, true);
  await go({ ...inHand(), arc: S.at.low == null ? 24 : 130 }, S.at.low == null ? 560 : 620);
  if (!S) return;
  S.held = true; root.classList.add("held");
}
export async function putBack() {
  if (!S || S.leaving) return;
  S.leaving = true; S.held = false; root.classList.remove("held", "on");
  const home = onDesk(); slide(home.low, 520, false);
  await go({ ...home, whole: true, arc: home.low == null ? 18 : 90 }, home.low == null ? 480 : 520);
  end();
}
function end() {
  cancelAnimationFrame(raf);
  if (S?.m) scrap(S.m);
  R?.gl.clear();
  S = null; root.hidden = true; root.classList.remove("on", "held"); ui.modal--; names.replaceChildren();
  api.landed();
}
async function openAt(page = null) {                                   // it comes round to face you, and the cover opens
  if (!S || S.leaving || !S.held) return;
  S.leaving = true; S.held = false; root.classList.remove("held");
  const id = S.n.id;
  api.open(id, page, async () => {
    const g = geometry(), h = CROP.h * g.H;
    await go({ x: innerWidth / 2, y: g.oT + (CROP.y + CROP.h / 2) * g.H, h: h * 0.965, q: new THREE.Quaternion(), whole: true }, 520);
    return end;
  });
}
function flip() { if (S?.held) go({ ...S.at, q: S.at.q, whole: true }, 1).then(() => { if (!S) return; const f = new THREE.Vector3(0, 0, 1).applyQuaternion(S.at.q).z > 0; go({ ...inHand(), q: f ? quat(12, S.m.marks.length ? 180 + 40 : 180 - 28, 0) : inHand().q }, 620); }); }

// ---------------------------------------------------------------- the finger
const touches = new Map();
addEventListener("pointerdown", (e) => {
  if (!S || S.leaving || !e.target.closest?.("#spin") || e.target.closest("button")) return;
  e.preventDefault();
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  try { root.setPointerCapture(e.pointerId); } catch { /* fine */ }
  if (touches.size === 2) { const [a, b] = [...touches.values()]; S.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: S.zoom }; S.down = null; return; }
  S.down = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false, t: performance.now() }; S.vx = S.vy = 0;
});
addEventListener("pointermove", (e) => {
  if (!S || S.leaving) return;
  if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (S.pinch && touches.size === 2) { const [a, b] = [...touches.values()]; S.zoom = clamp((S.pinch.z * Math.hypot(a.x - b.x, a.y - b.y)) / S.pinch.d, 0.7, 2.2); return; }
  const d = S.down;
  if (!d || e.pointerId !== d.id) return;
  if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return;
  const now = performance.now(), dt = Math.max(0.008, (now - (d.t2 || now - 16)) / 1000), k = Math.PI / (phone() ? 270 : 420), ax = (e.clientX - d.x) * k, ay = (e.clientY - d.y) * k;
  d.moved = true; d.x = e.clientX; d.y = e.clientY; d.t2 = now;
  if (!S.user) { S.pre[0] += ax; S.pre[1] += ay; return; }             // the model is still being made: remember how far it was turned
  turn(ax, ay); S.vx = lerp(S.vx, ax / dt, 0.45); S.vy = lerp(S.vy, ay / dt, 0.45);
});
const lift = (e) => {
  touches.delete(e.pointerId);
  if (!S) return;
  if (S.pinch && touches.size < 2) { S.pinch = null; S.down = null; return; }
  const d = S.down;
  if (!d || e.pointerId !== d.id) return;
  S.down = null;
  if (performance.now() - (d.t2 || 0) > 70) S.vx = S.vy = 0;
  if (d.moved || e.type !== "pointerup" || !S.held) return;
  R.ray.far = Infinity; R.ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), R.cam);
  const hit = R.ray.intersectObjects(S.m.g.children, false)[0];
  if (!hit) return putBack();
  const t = hit.object.userData.tab; openAt(t ? t.p : null);
};
addEventListener("pointerup", lift); addEventListener("pointercancel", lift);
root.addEventListener("wheel", (e) => { e.preventDefault(); if (S?.held) S.zoom = clamp(S.zoom * Math.exp(-e.deltaY * 0.0015), 0.7, 2.2); }, { passive: false });
addEventListener("keydown", (e) => {
  if (!S) return;
  if (e.key === "Escape") { e.stopImmediatePropagation(); putBack(); }
  const v = { ArrowLeft: [-3, 0], ArrowRight: [3, 0], ArrowUp: [0, -3], ArrowDown: [0, 3] }[e.key];
  if (v && S.held) { e.preventDefault(); S.vx = v[0]; S.vy = v[1]; }
}, true);
addEventListener("resize", () => { if (S?.held && !S.leaving) go(inHand(), 200); });

export function initSpin(a) {
  api = a;
  $("spinMore").onclick = async () => { const id = S?.n.id; if (!id) return; await putBack(); api.more(id); };
  $("spinOpen").onclick = () => openAt(null); $("spinFlip").onclick = flip; $("spinBack").onclick = putBack;
}
