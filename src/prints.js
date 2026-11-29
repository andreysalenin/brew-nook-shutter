/* ---------------------------------------------------------------------------------------------
   Printable parts for the bathroom exhaust: each one built directly as a single closed, consistently
   wound triangle mesh (no booleans), so the same geometry is drawn in the scene and exported as
   STEP (faceted B-rep) and STL for the slicer. Units inside: metres, world axes. Exports: millimetres.
   --------------------------------------------------------------------------------------------- */

class SolidBuilder {
  // tg: the surface each triangle belongs to (a label per strip/annulus/face call, or one shared by the strips of a
  // duct), so the display can shade each surface smoothly and keep the creases between surfaces crisp
  constructor() { this.v = []; this.t = []; this.tg = []; this.map = new Map(); this.idm = new Map(); this.g = 0; this.cur = 0; }
  vert(p) {
    let i = this.idm.get(p); // the same point object again (rings are shared by neighbouring strips): no key needed
    if (i !== undefined) return i;
    const k = `${Math.round(p[0] * 1e6)},${Math.round(p[1] * 1e6)},${Math.round(p[2] * 1e6)}`;
    i = this.map.get(k);
    if (i === undefined) { i = this.v.length; this.v.push([p[0], p[1], p[2]]); this.map.set(k, i); }
    this.idm.set(p, i);
    return i;
  }
  label(g) { this.cur = g ?? `s${this.g++}`; }
  // add a triangle, wound so its normal points along `dir` (a vector, or a function of the centroid)
  tri(a, b, c, dir) {
    const A = this.v[a], B = this.v[b], C = this.v[c];
    if (a === b || b === c || a === c) return;
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    if (n[0] * n[0] + n[1] * n[1] + n[2] * n[2] < 1e-18) return;
    const ce = [(A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3, (A[2] + B[2] + C[2]) / 3];
    const d = typeof dir === 'function' ? dir(ce) : dir;
    if (n[0] * d[0] + n[1] * d[1] + n[2] * d[2] >= 0) this.t.push(a, b, c); else this.t.push(a, c, b);
    this.tg.push(this.cur);
  }
  // join two rings (same length) with quads; `side` +1 = normals away from the local axis, -1 = towards it.
  // skip(i) leaves out the quad between point i and i+1
  strip(rA, rB, side, skip, g) {
    this.label(g);
    const n = rA.length, ia = rA.map((p) => this.vert(p)), ib = rB.map((p) => this.vert(p));
    const ca = centroid(rA), cb = centroid(rB);
    for (let i = 0; i < n; i++) {
      if (skip && skip(i)) continue;
      const j = (i + 1) % n;
      const ax = [(ca[0] + cb[0]) / 2, (ca[1] + cb[1]) / 2, (ca[2] + cb[2]) / 2];
      const dir = (ce) => { const d = [ce[0] - ax[0], ce[1] - ax[1], ce[2] - ax[2]]; return [d[0] * side, d[1] * side, d[2] * side]; };
      // split each quad along its shorter diagonal
      const d1 = dist(rA[i], rB[j]), d2 = dist(rA[j], rB[i]);
      if (d1 <= d2) { this.tri(ia[i], ib[i], ib[j], dir); this.tri(ia[i], ib[j], ia[j], dir); }
      else { this.tri(ia[i], ib[i], ia[j], dir); this.tri(ia[j], ib[i], ib[j], dir); }
    }
  }
  // a planar face: outer loop + holes (arrays of 3D points), triangulated in the plane with normal `nrm`
  face(outer, holes, nrm, g) {
    this.label(g);
    const ax = Math.abs(nrm[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
    const e1 = norm(cross(ax, nrm)), e2 = cross(nrm, e1);
    const to2 = (p) => new THREE.Vector2(p[0] * e1[0] + p[1] * e1[1] + p[2] * e1[2], p[0] * e2[0] + p[1] * e2[1] + p[2] * e2[2]);
    const pts = [...outer, ...holes.flat()];
    const idx = pts.map((p) => this.vert(p));
    const tris = THREE.ShapeUtils.triangulateShape(outer.map(to2), holes.map((h) => h.map(to2)));
    for (const [a, b, c] of tris) this.tri(idx[a], idx[b], idx[c], nrm);
  }
  // ring strip between two loops that lie in one plane (an annulus); n = plane normal
  annulus(rA, rB, nrm, g) {
    this.label(g);
    const ia = rA.map((p) => this.vert(p)), ib = rB.map((p) => this.vert(p)), n = rA.length;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.tri(ia[i], ib[i], ib[j], nrm); this.tri(ia[i], ib[j], ia[j], nrm); }
  }
  // check: every edge used exactly twice, once each way
  check() {
    const e = new Map();
    for (let i = 0; i < this.t.length; i += 3) for (let k = 0; k < 3; k++) {
      const a = this.t[i + k], b = this.t[i + (k + 1) % 3], key = `${a},${b}`;
      e.set(key, (e.get(key) || 0) + 1);
    }
    let bad = 0;
    for (const [key, c] of e) { const [a, b] = key.split(','); if (c !== 1 || e.get(`${b},${a}`) !== 1) bad++; }
    let vol = 0;
    for (let i = 0; i < this.t.length; i += 3) { const A = this.v[this.t[i]], B = this.v[this.t[i + 1]], C = this.v[this.t[i + 2]]; vol += (A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0])) / 6; }
    return { badEdges: bad, volume: vol, tris: this.t.length / 3 };
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.v.flat(), 3));
    g.setIndex(this.t.slice());
    return g;
  }
  // for the screen: every surface smooth-shaded on its own (area-weighted vertex normals), so a duct reads as one smooth
  // surface while its edges against flanges and ends stay crisp. Vertices are split only where surfaces meet.
  displayGeometry() {
    const T = this.t, V = this.v, nT = T.length / 3, labels = new Map(), local = new Map();
    const pos = [], nrm = [], idx = new Uint32Array(T.length);
    for (let f = 0; f < nT; f++) {
      let li = labels.get(this.tg[f]); if (li === undefined) { li = labels.size; labels.set(this.tg[f], li); }
      const a = V[T[3 * f]], b = V[T[3 * f + 1]], c = V[T[3 * f + 2]];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; // area-weighted
      for (let k = 0; k < 3; k++) {
        const v = T[3 * f + k], key = li * 4194304 + v;
        let j = local.get(key);
        if (j === undefined) { j = pos.length / 3; local.set(key, j); pos.push(V[v][0], V[v][1], V[v][2]); nrm.push(0, 0, 0); }
        nrm[3 * j] += nx; nrm[3 * j + 1] += ny; nrm[3 * j + 2] += nz;
        idx[3 * f + k] = j;
      }
    }
    for (let j = 0; j < nrm.length; j += 3) { const l = Math.hypot(nrm[j], nrm[j + 1], nrm[j + 2]) || 1; nrm[j] /= l; nrm[j + 1] /= l; nrm[j + 2] /= l; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    return g;
  }
}
function centroid(r) { const c = [0, 0, 0]; for (const p of r) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; } return c.map((v) => v / r.length); }
function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function norm(a) { const l = Math.hypot(...a); return a.map((v) => v / l); }

// a rounded rectangle in a plane z = const (x right, y up), sampled at RR_N points evenly spaced along its outline,
// starting at the middle of the top edge and running anticlockwise. Evenly spaced points pair up with evenly spaced
// points on a circle (circleLike), so the round ends stay truly round and every loft is smooth
const RR_N = 128;
// resolution of the two model-built pieces: sections along the path (M) and points round each section (N)
const SHOE_M = 160, SHOE_N = 192, TRAN_M = 160, TRAN_N = 256;
function rrOffsets(w, h, rT, rB) {
  const hw = w / 2, hh = h / 2, dense = [];
  const line = (n, x0, y0, x1, y1) => { for (let i = 0; i < n; i++) dense.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]); };
  const arc = (n, cx, cy, r, a0, a1) => { for (let i = 0; i < n; i++) { const a = a0 + ((a1 - a0) * i) / n; dense.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } };
  line(200, 0, hh, -hw + rT, hh); arc(60, -hw + rT, hh - rT, rT, Math.PI / 2, Math.PI);
  line(400, -hw, hh - rT, -hw, -hh + rB); arc(60, -hw + rB, -hh + rB, rB, Math.PI, 1.5 * Math.PI);
  line(400, -hw + rB, -hh, hw - rB, -hh); arc(60, hw - rB, -hh + rB, rB, 1.5 * Math.PI, 2 * Math.PI);
  line(400, hw, -hh + rB, hw, hh - rT); arc(60, hw - rT, hh - rT, rT, 0, Math.PI / 2);
  line(200, hw - rT, hh, 0, hh);
  dense.push([0, hh]);
  const cum = [0];
  for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const L = cum[cum.length - 1], out = [];
  let j = 0;
  for (let k = 0; k < RR_N; k++) {
    const s = (L * k) / RR_N;
    while (cum[j + 1] < s) j++;
    const f = (s - cum[j]) / (cum[j + 1] - cum[j] || 1);
    out.push([dense[j][0] + (dense[j + 1][0] - dense[j][0]) * f, dense[j][1] + (dense[j + 1][1] - dense[j][1]) * f]);
  }
  return out;
}
// the contiguous run of points on the flat top (by index, running from the right end to the left end)
function topRun(offs) {
  const hh = Math.max(...offs.map((p) => p[1])), on = (i) => Math.abs(offs[i][1] - hh) < 1e-9;
  let a = 0; while (on((a - 1 + RR_N) % RR_N)) a = (a - 1 + RR_N) % RR_N;
  const run = []; for (let i = a; on(i % RR_N) && run.length < RR_N; i++) run.push(i % RR_N);
  return run;
}
// evenly spaced points on a circle of radius r, starting at the top and running anticlockwise
function circleLike(offs, r) { return offs.map((_, k) => { const a = Math.PI / 2 + (2 * Math.PI * k) / RR_N; return [r * Math.cos(a), r * Math.sin(a)]; }); }
function placeRing(offs, cx, cy, z) { return offs.map(([x, y]) => [cx + x, cy + y, z]); }
function lerpOffs(A, B, a) { return A.map((p, i) => [p[0] + (B[i][0] - p[0]) * a, p[1] + (B[i][1] - p[1]) * a]); }
// circle in a horizontal plane y = const, centre (cx, cz)
function hCircle(cx, y, cz, r, n) { return Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI; return [cx + r * Math.cos(a), y, cz + r * Math.sin(a)]; }); }
const smooth01 = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

/* ---- ducts designed along a flow path ----
   The air follows a centreline. Sections are taken NORMAL to it (not in z planes), each a superellipse
   |x/w|^n + |y/h|^n = 1 (n = 2 an ellipse, n ≈ 10 a rounded rectangle). The inside area of every section is
   set by an area schedule that runs smoothly from the inlet area to the outlet area (no sudden expansions,
   no pinch points). The height h is then held below three limits: the ceiling, the local bend radius (so the
   inside of a bend never folds: inside radius ≥ 0.85 × centreline radius rule), and a maximum flattening;
   the width w follows from the area. Limits are applied as an eroded-and-blurred envelope, so walls stay fair. */
function gammaFn(z) {
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gammaFn(1 - z));
  z -= 1; let x = c[0]; for (let i = 1; i < 9; i++) x += c[i] / (z + i);
  const t = z + 7.5; return Math.sqrt(2 * Math.PI) * t ** (z + 0.5) * Math.exp(-t) * x;
}
const seK = (n) => (4 * gammaFn(1 + 1 / n) ** 2) / gammaFn(1 + 2 / n); // area = seK(n)·w·h
const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vmul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function bez3(P0, P1, P2, P3, u) { const v = 1 - u; return [0, 1, 2].map((k) => v * v * v * P0[k] + 3 * v * v * u * P1[k] + 3 * v * u * u * P2[k] + u * u * u * P3[k]); }
// a dense polyline for the centreline: a straight lead-in along T0, then cubic segments [P0, P1, P2, P3] joined smoothly
function flowPath(P, T0, lead, segs) {
  const pts = [];
  if (lead > 0) for (let i = 0; i < 30; i++) pts.push(vadd(P, vmul(T0, (lead * i) / 30)));
  segs.forEach((g, si) => { for (let i = si ? 1 : 0; i <= 1200; i++) pts.push(bez3(g[0], g[1], g[2], g[3], i / 1200)); });
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i], pts[i - 1]));
  const L = cum[cum.length - 1];
  const at = (s) => { // point, unit tangent and curvature vector at arc-length fraction s
    const d = s * L; let j = 1; while (j < cum.length - 1 && cum[j] < d) j++;
    const f = (d - cum[j - 1]) / (cum[j] - cum[j - 1] || 1), C = vadd(pts[j - 1], vmul(vsub(pts[j], pts[j - 1]), f));
    const k = (o) => pts[Math.min(pts.length - 1, Math.max(0, j + o))];
    const lo = Math.max(0, j - 8), hi = Math.min(pts.length - 1, j + 8);
    const T = norm(vsub(pts[hi], pts[lo]));
    const Ta = norm(vsub(k(0), k(-16))), Tb = norm(vsub(k(16), k(0))), ds = (dist(k(16), k(-16)) / 2) || 1e-9;
    const K = vmul(vsub(Tb, Ta), 1 / ds);
    return { C, T, K: K.every(Number.isFinite) ? K : [0, 0, 0] };
  };
  return { at, L };
}
// section frame: W across (as near to +x as the flow allows), H = T × W ("height", +z at a downward start, +y when flowing along +z)
function frameAt(T) { const X = [1, 0, 0]; const Wd = norm(vsub(X, vmul(T, vdot(X, T)))); return { Wd, Hd: cross(T, Wd) }; }
function seRing(C, Wd, Hd, w, h, n, N, phase) {
  const out = [];
  for (let k = 0; k < N; k++) {
    const f = phase + (2 * Math.PI * k) / N, c = Math.cos(f), s = Math.sin(f);
    const x = Math.sign(c) * Math.abs(c) ** (2 / n) * w, y = Math.sign(s) * Math.abs(s) ** (2 / n) * h;
    out.push(vadd(C, vadd(vmul(Wd, x), vmul(Hd, y))));
  }
  return out;
}
const smoothEnv = (arr, r) => { // erode (running min) then blur: stays at or under every limit, fair curve
  const n = arr.length, er = arr.map((_, i) => Math.min(...arr.slice(Math.max(0, i - r), i + r + 1)));
  return er.map((_, i) => { const sl = er.slice(Math.max(0, i - r), i + r + 1); return sl.reduce((a, b) => a + b, 0) / sl.length; });
};
/* lay out the rings of a duct body. spec: path, M rings, N points, A(s) area, n(s) exponent, h0(s) wished
   height, wall t(s), yMax (outer surface must stay under it from ring `ceilFrom`), aspect max. Returns rings + a report */
function ductRings(spec) {
  const { path, M, N, phase = 0 } = spec;
  const S = Array.from({ length: M + 1 }, (_, i) => i / M);
  const F = [];
  S.forEach((s, i) => {
    const q = path.at(s);
    let Wd;
    if (spec.transport && i) { const pw = F[i - 1].Wd; Wd = norm(vsub(pw, vmul(q.T, vdot(pw, q.T)))); }
    else if (spec.transport) Wd = norm(vsub(spec.W0, vmul(q.T, vdot(spec.W0, q.T))));
    else Wd = frameAt(q.T).Wd;
    F.push({ ...q, Wd, Hd: cross(q.T, Wd) });
  });
  const A = S.map(spec.A), nE = S.map(spec.n);
  const fixed = S.map((s) => !!(spec.fixed && spec.fixed(s)));
  const RD = spec.RD ?? 0.8, k = spec.taper ?? 0.9, inR = 0.004;
  const ds = path.L / M;
  // per ring: a hard cap (inside of any bend keeps a 4 mm radius; outer wall under the ceiling) and a soft target
  // (bend radius / section depth in the plane of the bend ≥ RD), on h; plan bends give a floor on h (keeps w down)
  const hard = [], soft = [], low = [];
  for (let i = 0; i <= M; i++) {
    const q = F[i], t = spec.t(S[i]), ka = Math.hypot(...q.K);
    let hc = Infinity, sc = spec.h0(S[i]), lo = 0;
    if (ka > 1e-6) {
      const R = 1 / ka, Nk = vmul(q.K, ka ? 1 / ka : 0), cH = Math.abs(vdot(Nk, q.Hd)), cW = Math.abs(vdot(Nk, q.Wd));
      if (cH > 0.25) { hc = Math.min(hc, (R - t - inR) / cH); sc = Math.min(sc, R / (2 * RD * cH)); }
      if (cW > 0.7) lo = A[i] / (seK(nE[i]) * (R / (2 * RD * cW)));
    }
    if (spec.yMax !== undefined && i >= (spec.ceilFrom || 0) && Math.abs(q.Hd[1]) > 1e-3) {
      const wGuess = A[i] / (seK(nE[i]) * Math.min(sc, hc));
      hc = Math.min(hc, (spec.yMax - q.C[1] - Math.abs(q.Wd[1]) * (wGuess + t)) / Math.abs(q.Hd[1]) - t);
    }
    sc = Math.max(sc, Math.sqrt(A[i] / (seK(nE[i]) * spec.aspect)));   // never flatter than the aspect limit
    hard.push(hc); soft.push(fixed[i] ? spec.h0(S[i]) : Math.min(Math.max(sc, Math.min(lo, hc)), hc)); low.push(lo);
  }
  // fair it: the largest curve under every target whose slope is at most k (Lipschitz envelope), but no lower than
  // the fixed ends can reach at that slope; then a light blur
  let h = soft.map((_, i) => Math.min(...soft.map((v, j) => v + k * Math.abs(i - j) * ds)));
  const fixIdx = fixed.map((f, i) => (f ? i : -1)).filter((i) => i >= 0);
  h = h.map((v, i) => (fixed[i] ? soft[i] : Math.max(v, ...fixIdx.map((j) => soft[j] - k * Math.abs(i - j) * ds))));
  for (let pass = 0; pass < 2; pass++) h = h.map((v, i) => (fixed[i] ? v : (h[Math.max(0, i - 1)] + 2 * v + h[Math.min(M, i + 1)]) / 4));
  // no low spot: once the flow is near level, the floor of each section may only fall downstream (condensate runs on out)
  for (let i = M - 1; i >= 0; i--) {
    const q = F[i], qn = F[i + 1];
    if (fixed[i] || q.Hd[1] < 0.7) continue;
    const floorNext = qn.C[1] - h[i + 1] * qn.Hd[1];
    if (q.C[1] - h[i] * q.Hd[1] < floorNext) h[i] = (q.C[1] - floorNext) / q.Hd[1];
  }
  const hardMiss = Math.max(0, ...h.map((v, i) => v - hard[i]));
  const w = h.map((hh, i) => A[i] / (seK(nE[i]) * hh));
  const inner = [], outer = [], report = [];
  for (let i = 0; i <= M; i++) {
    const q = F[i], t = spec.t(S[i]);
    inner.push(seRing(q.C, q.Wd, q.Hd, w[i], h[i], nE[i], N, phase));
    outer.push(seRing(q.C, q.Wd, q.Hd, w[i] + t, h[i] + t, nE[i], N, phase));
    const ka = Math.hypot(...q.K);
    const Nk = ka > 1e-6 ? vmul(q.K, 1 / ka) : [0, 0, 0], dep = 2 * Math.hypot(w[i] * vdot(Nk, q.Wd), h[i] * vdot(Nk, q.Hd));
    report.push({ s: S[i] * path.L, area: A[i], w: 2 * w[i], h: 2 * h[i], R: ka > 1e-6 ? 1 / ka : Infinity, dep, floor: Math.min(...inner[i].map((p) => p[1])), top: Math.max(...outer[i].map((p) => p[1])), Hy: q.Hd[1] });
  }
  return { inner, outer, F, report, w, h, hardMiss };
}
function ductSummary(rep, Hfloor = 0.7) {
  const a = rep.map((r) => r.area * 1e6);
  // turning tightness: centreline radius over the section depth in the plane of the bend (≥ 1 is a gentle bend)
  const rd = rep.filter((r) => isFinite(r.R) && r.dep > 1e-4).map((r) => r.R / r.dep);
  let fallOK = true;
  for (let i = 1; i < rep.length; i++) if (rep[i].Hy > Hfloor && rep[i - 1].Hy > Hfloor && rep[i].floor > rep[i - 1].floor + 2e-4) fallOK = false;
  return { length: rep[rep.length - 1].s * 1000, areaIn: a[0], areaOut: a[a.length - 1], areaMin: Math.min(...a), areaMax: Math.max(...a), maxStep: Math.max(...a.slice(1).map((v, i) => Math.abs(v - a[i]) / a[i])), minRoverD: rd.length ? Math.min(...rd) : Infinity, maxAspect: Math.max(...rep.map((r) => Math.max(r.w / r.h, r.h / r.w))), floorFalls: fallOK };
}

/* ---- smooth (C2) paths from turning angles ----
   The centre line is described by its pitch θ(u) and heading ψ(u) along its length (u = 0…1), built from
   smootherstep 6u⁵−15u⁴+10u³ and the bell 64u³(1−u)³. Both are C2, so the direction, the curvature and the
   rate of change of curvature are all continuous: no kinks anywhere, and the curvature fades to zero where the
   path meets a straight spigot or pipe. The few free numbers (length, turn share, heading) are solved so the
   path lands exactly on the next part. */
const sm5 = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * x * (x * (6 * x - 15) + 10); };
const bell = (x) => (x <= 0 || x >= 1 ? 0 : 64 * x ** 3 * (1 - x) ** 3);
// a turn whose rate rises smoothly, holds, then falls smoothly (a C2 "trapezoid"): curvature peaks at only
// ~1.3 × its mean instead of ~1.9 × for a plain smootherstep, which matters in the tight space under the ceiling
const TURN = (() => {
  const e = 0.25, n = 2000, g = (x) => sm5(x / e) * sm5((1 - x) / e), c = [0];
  for (let i = 1; i <= n; i++) c.push(c[i - 1] + (g((i - 0.5) / n)) / n);
  const tot = c[n];
  return (x) => { if (x <= 0) return 0; if (x >= 1) return 1; const f = x * n, i = Math.floor(f); return (c[i] + (c[i + 1] - c[i]) * (f - i)) / tot; };
})();
function anglePath(P0, L, theta, psi, n = 2400) {
  const dir = (u) => { const t = theta(u), p = psi(u); return [Math.cos(t) * Math.sin(p), Math.sin(t), Math.cos(t) * Math.cos(p)]; };
  const pts = [P0.slice()], ds = L / n;
  let P = P0.slice();
  for (let i = 0; i < n; i++) { // midpoint rule
    const d = dir((i + 0.5) / n);
    P = vadd(P, vmul(d, ds)); pts.push(P);
  }
  const at = (s) => {
    const u = Math.min(1, Math.max(0, s)), i = Math.min(n - 1, Math.floor(u * n)), f = u * n - i;
    const C = vadd(pts[i], vmul(vsub(pts[i + 1], pts[i]), f));
    const T = norm(dir(u)), e = 1e-4;
    const Ta = norm(dir(Math.max(0, u - e))), Tb = norm(dir(Math.min(1, u + e)));
    const K = vmul(vsub(Tb, Ta), 1 / (L * (Math.min(1, u + e) - Math.max(0, u - e))));
    return { C, T, K };
  };
  return { at, L, end: P, dir };
}
// Newton on a few unknowns so the path's end lands on the target
function solve(f, x0, target, iters = 30) {
  let x = x0.slice();
  for (let it = 0; it < iters; it++) {
    const r = vsub(f(x), target);
    if (Math.hypot(...r) < 1e-7) break;
    const J = x.map((_, j) => { const d = x.slice(); const hgt = 1e-5 * Math.max(1, Math.abs(x[j])); d[j] += hgt; return vmul(vsub(f(d), f(x)), 1 / hgt); });
    // solve J^T columns (3×3): J[j] is the column for unknown j
    const A = [[J[0][0], J[1][0], J[2][0]], [J[0][1], J[1][1], J[2][1]], [J[0][2], J[1][2], J[2][2]]];
    const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const D = det(A);
    if (Math.abs(D) < 1e-14) break;
    const dx = [0, 1, 2].map((c) => det(A.map((row, ri) => row.map((v, ci) => (ci === c ? -r[ri] : v)))) / D);
    const step = Math.min(1, 0.5 / Math.max(1e-9, Math.hypot(...dx)));
    x = x.map((v, i) => v + dx[i] * step);
  }
  return x;
}
// rings along a path with smooth shape schedules (no limits applied here: they are chosen to satisfy them)
function smoothRings(path, M, N, frame, shape, tOf) {
  const F = [], inner = [], outer = [], rep = [];
  for (let i = 0; i <= M; i++) {
    const u = i / M, q = path.at(u);
    let Wd;
    if (frame.transport) Wd = i ? norm(vsub(F[i - 1].Wd, vmul(q.T, vdot(F[i - 1].Wd, q.T)))) : norm(vsub(frame.W0, vmul(q.T, vdot(frame.W0, q.T))));
    else Wd = frameAt(q.T).Wd;
    const f = { ...q, Wd, Hd: cross(q.T, Wd) };
    F.push(f);
    const { w, h, n, A } = shape(u), t = tOf(u);
    inner.push(seRing(q.C, Wd, f.Hd, w, h, n, N, frame.phase || 0));
    outer.push(seRing(q.C, Wd, f.Hd, w + t, h + t, n, N, frame.phase || 0));
    const ka = Math.hypot(...q.K), Nk = ka > 1e-6 ? vmul(q.K, 1 / ka) : [0, 0, 0];
    const dep = 2 * Math.hypot(w * vdot(Nk, Wd), h * vdot(Nk, f.Hd));
    const inside = ka > 1e-6 ? 1 / ka - dep / 2 - t : Infinity;
    rep.push({ s: u * path.L, area: A, w: 2 * w, h: 2 * h, R: ka > 1e-6 ? 1 / ka : Infinity, dep, inside, floor: Math.min(...inner[i].map((p) => p[1])), top: Math.max(...outer[i].map((p) => p[1])), Hy: f.Hd[1] });
  }
  return { F, inner, outer, report: rep };
}

// rings from an analytic model's at(u) → { C, T, Wd, Hd, a, b, n } and wall(u): the agents' contract
/* a rounded rectangle with CIRCULAR corners: half-extents a (across) and b, corner radius rc ≤ min(a, b) (rc = a = b is a
   circle). rrAt gives the point and the inward normal at arc length s, measured anticlockwise from the top centre (+y)
   towards −x — the same start and direction as seRing at phase π/2 — so its rings line up with every other ring here. */
function rrAt(a, b, rc, s) {
  rc = Math.min(rc, a, b);
  const ea = Math.max(0, a - rc), eb = Math.max(0, b - rc), q = (Math.PI * rc) / 2, P = 4 * ea + 4 * eb + 4 * q;
  s = ((s % P) + P) % P;
  const arc = (cx, cy, th0, d) => { const th = th0 + (rc > 0 ? d / rc : 0); return [cx + rc * Math.cos(th), cy + rc * Math.sin(th), -Math.cos(th), -Math.sin(th)]; };
  if (s < ea) return [-s, b, 0, -1]; s -= ea;
  if (s < q) return arc(-ea, eb, Math.PI / 2, s); s -= q;
  if (s < 2 * eb) return [-a, eb - s, 1, 0]; s -= 2 * eb;
  if (s < q) return arc(-ea, -eb, Math.PI, s); s -= q;
  if (s < 2 * ea) return [-ea + s, -b, 0, 1]; s -= 2 * ea;
  if (s < q) return arc(ea, -eb, 1.5 * Math.PI, s); s -= q;
  if (s < 2 * eb) return [a, -eb + s, -1, 0]; s -= 2 * eb;
  if (s < q) return arc(ea, eb, 0, s); s -= q;
  return [ea - s, b, 0, -1];
}
const rrPerim = (a, b, rc) => { rc = Math.min(rc, a, b); return 4 * (a - rc) + 4 * (b - rc) + 2 * Math.PI * rc; };
const rrArea = (a, b, rc) => { rc = Math.min(rc, a, b); return 4 * a * b - (4 - Math.PI) * rc * rc; };
/* How the N points of a section are spread round it: a blend of arc length (1 − β) and turning (β). Pure arc length
   leaves a tight corner with one or two points, so it looks faceted; pure turning leaves the flat sides empty. The
   blend gives each R1.5 slot corner ~16 points at N = 256 and keeps point k pointing in nearly the same direction from
   one section to the next, so the surface doesn't shear as the section morphs from round to slot. On a circle it is
   exactly even, so it meets the round sockets and spigots point for point. */
const RING_BETA = 0.3;
// a rounded rectangle (circular corners) in the plane (Wd, Hd) about C, starting at the top centre and running towards
// −Wd; σ is piecewise linear in arc length, so the spread is exact. bump(x, y) pushes a point inwards (crush ribs)
function rrRing(C, Wd, Hd, a, b, rc, N, bump, beta = RING_BETA) {
  rc = Math.min(rc, a, b);
  const ea = Math.max(0, a - rc), eb = Math.max(0, b - rc), q = (Math.PI * rc) / 2, P = 4 * ea + 4 * eb + 4 * q, hp = Math.PI / 2;
  const segs = [[ea, 0], [q, hp], [2 * eb, 0], [q, hp], [2 * ea, 0], [q, hp], [2 * eb, 0], [q, hp], [ea, 0]];
  const wt = segs.map(([len, turn]) => (1 - beta) * (len / P) + beta * (turn / (2 * Math.PI)));
  const out = [];
  let j = 0, s0 = 0, w0 = 0;
  for (let k = 0; k < N; k++) {
    const target = k / N;
    while (j < segs.length - 1 && w0 + wt[j] <= target) { w0 += wt[j]; s0 += segs[j][0]; j++; }
    const s = s0 + (wt[j] > 0 ? ((target - w0) / wt[j]) * segs[j][0] : 0);
    const [x, y, nx, ny] = rrAt(a, b, rc, s), h = bump ? bump(x, y) : 0, X = x + nx * h, Y = y + ny * h;
    out.push([C[0] + Wd[0] * X + Hd[0] * Y, C[1] + Wd[1] * X + Hd[1] * Y, C[2] + Wd[2] * X + Hd[2] * Y]);
  }
  return out;
}
// the same spread for a superellipse (|x/a|^n + |y/b|^n = 1), through a dense polyline; starts at angle `phase`
function seRingBlend(C, Wd, Hd, a, b, n, N, phase, beta = RING_BETA) {
  if (Math.abs(a - b) < 1e-9 && Math.abs(n - 2) < 1e-9) return seRing(C, Wd, Hd, a, b, n, N, phase); // a circle: already even
  const M = 1024, X = new Float64Array(M + 1), Y = new Float64Array(M + 1), Sg = new Float64Array(M + 1), e = 2 / n;
  for (let i = 0; i <= M; i++) { const f = phase + (2 * Math.PI * i) / M, c = Math.cos(f), sn = Math.sin(f); X[i] = Math.sign(c) * Math.abs(c) ** e * a; Y[i] = Math.sign(sn) * Math.abs(sn) ** e * b; }
  let Ltot = 0, Ttot = 0, prev = Math.atan2(Y[1] - Y[0], X[1] - X[0]);
  const L = new Float64Array(M + 1), T = new Float64Array(M + 1);
  for (let i = 1; i <= M; i++) {
    const dx = X[i] - X[i - 1], dy = Y[i] - Y[i - 1], ang = Math.atan2(dy, dx);
    let d = ang - prev; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); prev = ang;
    Ltot += Math.hypot(dx, dy); Ttot += Math.abs(d); L[i] = Ltot; T[i] = Ttot;
  }
  for (let i = 0; i <= M; i++) Sg[i] = (1 - beta) * (L[i] / Ltot) + beta * (T[i] / (Ttot || 1));
  const out = [];
  for (let k = 0, i = 0; k < N; k++) {
    const target = (k / N) * Sg[M];
    while (i < M - 1 && Sg[i + 1] <= target) i++;
    const f = (target - Sg[i]) / (Sg[i + 1] - Sg[i] || 1), x = X[i] + (X[i + 1] - X[i]) * f, y = Y[i] + (Y[i + 1] - Y[i]) * f;
    out.push([C[0] + Wd[0] * x + Hd[0] * y, C[1] + Wd[1] * x + Hd[1] * y, C[2] + Wd[2] * x + Hd[2] * y]);
  }
  return out;
}

function ringsFromModel(model, M, N, phase) {
  const F = [], inner = [], outer = [], rep = [];
  for (let i = 0; i <= M; i++) {
    const u = i / M, q = model.at(u), t = model.wall(u);
    // curvature by central difference of the tangent along arc length
    const e = 1e-3, qa = model.at(Math.max(0, u - e)), qb = model.at(Math.min(1, u + e));
    const K = vmul(vsub(qb.T, qa.T), 1 / (model.L * (Math.min(1, u + e) - Math.max(0, u - e))));
    F.push({ C: q.C, T: q.T, Wd: q.Wd, Hd: q.Hd, K });
    const rr = q.rc != null; // rounded rectangles with circular corners (the black model), else superellipses
    inner.push(rr ? rrRing(q.C, q.Wd, q.Hd, q.a, q.b, q.rc, N) : seRingBlend(q.C, q.Wd, q.Hd, q.a, q.b, q.n, N, phase));
    outer.push(rr ? rrRing(q.C, q.Wd, q.Hd, q.a + t, q.b + t, q.rc + t, N) : seRingBlend(q.C, q.Wd, q.Hd, q.a + t, q.b + t, q.n, N, phase));
    const ka = Math.hypot(...K), Nk = ka > 1e-6 ? vmul(K, 1 / ka) : [0, 0, 0];
    const dep = 2 * Math.hypot(q.a * vdot(Nk, q.Wd), q.b * vdot(Nk, q.Hd));
    rep.push({ s: u * model.L, area: q.rc != null ? rrArea(q.a, q.b, q.rc) : seK(q.n) * q.a * q.b, w: 2 * q.a, h: 2 * q.b, R: ka > 1e-6 ? 1 / ka : Infinity, dep, inside: ka > 1e-6 ? 1 / ka - dep / 2 - t : Infinity,
      floor: Math.min(...inner[i].map((pt) => pt[1])), top: Math.max(...outer[i].map((pt) => pt[1])), Hy: q.Hd[1] });
  }
  return { F, inner, outer, report: rep };
}

/* PRINT 1: the ceiling shoe (white). A 3 mm flange on the ceiling over the old grille, a spigot up into the
   bathroom duct, and a duct whose centre line turns smoothly from straight down to the pipe axis while it moves
   across to the brick. The section stays round at both ends and flattens (an ellipse, never more than ~2.8:1)
   only as far as the bend needs, with its area easing from the duct's to the pipe's. Ends in a socket with a stop
   for the PVC, or a spigot for the flex. */
function shoeSolid(p) {
  if (p.model) { const D = ringsFromModel(p.model, SHOE_M, SHOE_N, 0); return assembleShoe(p, D, (u) => p.model.at(u).C, { hardOK: p.model.ok, model: p.model, ...(Number.isFinite(p.model.metrics?.minRoverD) ? { minRoverD: p.model.metrics.minRoverD } : {}) }); }
  const { H, xv, zv, xe, ye, zE, fall, t, tf, flange, spOut, spIn, hs, mode, riEnd, rSock, sockLen } = p;
  const N = 96, M = 96;
  const P0 = [xv, H - tf, zv];
  const thEnd = -Math.atan(fall);
  const sx = Math.sign(xe - xv) || 1;
  // unknowns: L (length), a (share of the length used to turn down→level), b (heading towards the brick at the start)
  const mk = ([L, a, b]) => {
    const aa = Math.min(0.95, Math.max(0.2, a));
    return anglePath(P0, Math.max(0.05, L), (u) => -Math.PI / 2 + (Math.PI / 2 + thEnd) * TURN(u / aa), (u) => sx * b * (1 - sm5((u - aa) / (1 - aa))), 600);
  };
  const target = [xe, ye, zE];
  const x = solve((v) => mk(v).end, [Math.abs(zE - zv) + 0.6 * (P0[1] - ye), 0.45, 0.7], target);
  const path = mk(x), pathFine = anglePath(P0, Math.max(0.05, x[0]), (u) => -Math.PI / 2 + (Math.PI / 2 + thEnd) * TURN(u / Math.min(0.95, Math.max(0.2, x[1]))), (u) => { const aa = Math.min(0.95, Math.max(0.2, x[1])); return sx * x[2] * (1 - sm5((u - aa) / (1 - aa))); });
  const A0 = Math.PI * spIn * spIn, A1 = Math.PI * riEnd * riEnd;
  // a reduction happens within the turn (so the floor never dips below the pipe's invert); an enlargement after it
  const aT = Math.min(0.95, Math.max(0.2, x[1]));
  const Au = (u) => A0 + (A1 - A0) * (A1 < A0 ? sm5(u / (aT * (p.round ? 0.45 : 1.1))) : sm5(u));
  const tEnd = mode === 'socket' ? rSock + t - riEnd : t;
  const tOf = (u) => t + (tEnd - t) * sm5((u - 0.8) / 0.2);
  // where the turn is tightest: the flattening bell is centred there
  let uK = 0, kMax = 0;
  const ks = Array.from({ length: 201 }, (_, i) => Math.hypot(...pathFine.at(i / 200).K));
  kMax = Math.max(...ks.slice(1, 200));
  uK = ks.findIndex((k, i) => i > 0 && k >= 0.9 * kMax) / 200;          // where the turn reaches its full rate
  let uK2 = uK; for (let i = 200; i > 0; i--) if (ks[i] >= 0.9 * kMax && i / 200 < aT + 0.05) { uK2 = i / 200; break; } // and where it starts to ease off
  // flattening: rises (C2) from round at the ceiling to full by the time the turn is at full rate, holds through
  // the turn, then eases back to round over `ext` of the length
  const shapeFor = (arMax, ext) => (u) => {
    const e0 = uK2, e1 = Math.min(0.98, uK2 + ext);
    const P = sm5(u / Math.max(0.04, uK)) * (1 - sm5((u - e0) / (e1 - e0)));
    const ar = 1 + (arMax - 1) * P, A = Au(u);
    const r = Math.sqrt(A / Math.PI);
    return { w: r * Math.sqrt(ar), h: r / Math.sqrt(ar), n: 2, A };
  };
  // choose the flattening (aspect and extent) that keeps a 4 mm inside radius everywhere, the outer wall under the
  // ceiling, and then gives the gentlest bend for the least flattening
  const yMax = H - tf - 0.0008, frame = { transport: true, W0: norm(cross([sx * Math.sin(x[2]), 0, Math.cos(x[2])], [0, -1, 0])) };
  let best = null;
  for (let arMax = 1; arMax <= (p.round ? 1 : 2.81); arMax += 0.1) for (const half of (p.round ? [0.2] : [0.12, 0.18, 0.24, 0.32, 0.4])) {
    const R = smoothRings(pathFine, 48, 32, frame, shapeFor(arMax, half), tOf).report;
    const ok = R.every((q, i) => q.inside >= 0.004 && (i === 0 || q.top <= yMax));
    const rd = Math.min(...R.filter((q) => isFinite(q.R) && q.dep > 1e-4).map((q) => q.R / q.dep));
    const score = (ok ? 10 : 0) + Math.min(rd, 0.8) - 0.03 * arMax;
    if (!best || score > best.score) best = { score, arMax, half, ok, rd };
  }
  const D = smoothRings(pathFine, M, N, frame, shapeFor(best.arMax, best.half), tOf);
  return assembleShoe(p, D, (u) => pathFine.at(u).C, { hardOK: best.ok, aspectPlan: best.arMax });
}
function assembleShoe(p, D, centreAt, extra) {
  const { H, xv, zv, t, tf, flange, spOut, spIn, hs, mode, rSock, sockLen } = p;
  const N = D.inner[0].length, M = D.inner.length - 1;
  const B = new SolidBuilder();
  const FO = rrOffsets(flange, flange, 0.014, 0.014);
  const fTop = FO.map(([a, b]) => [xv + a, H, zv - b]), fBot = FO.map(([a, b]) => [xv + a, H - tf, zv - b]);
  const f0 = D.F[0], cAt = (y, r) => seRing([xv, y, zv], f0.Wd, f0.Hd, r, r, 2, N, 0);
  const sO0 = cAt(H, spOut), sO1 = cAt(H + hs, spOut), sI1 = cAt(H + hs, spIn);
  B.face(fTop, [sO0], [0, 1, 0]);
  B.strip(fTop, fBot, 1);
  B.face(fBot, [D.outer[0]], [0, -1, 0]);
  B.strip(sO0, sO1, 1);
  B.annulus(sO1, sI1, [0, 1, 0]);
  B.strip(sI1, D.inner[0], -1);
  for (let j = 0; j < M; j++) { B.strip(D.outer[j], D.outer[j + 1], 1, null, 'ductOut'); B.strip(D.inner[j], D.inner[j + 1], -1, null, 'ductIn'); }
  const qE = D.F[M], oE = D.outer[M], iE = D.inner[M];
  const mv = (ring, d) => ring.map((pt) => vadd(pt, vmul(qE.T, d)));
  if (mode === 'socket') {
    const sk = seRing(qE.C, qE.Wd, qE.Hd, rSock, rSock, 2, N, 0);
    B.annulus(iE, sk, qE.T);
    const sk1 = mv(sk, sockLen), oE1 = mv(oE, sockLen);
    B.strip(sk, sk1, -1); B.strip(oE, oE1, 1); B.annulus(oE1, sk1, qE.T);
  } else {
    const iE1 = mv(iE, sockLen), oE1 = mv(oE, sockLen);
    B.strip(iE, iE1, -1); B.strip(oE, oE1, 1); B.annulus(oE1, iE1, qE.T);
  }
  const summ = ductSummary(D.report);
  B.flow = { centre: Array.from({ length: 81 }, (_, i) => centreAt(i / 80)), rings: D.inner.filter((_, i) => i % 8 === 0), inner: D.inner, report: D.report,
    summary: { ...summ, ...extra, minInside: Math.min(...D.report.map((q) => q.inside)) * 1000 } };
  return B;
}

/* PRINT 2: the slot transition (black). From the pipe (a socket with a stop, or a spigot for the flex) along a
   smooth S-path into the 50 × 240 slot; the section morphs from round to a rounded rectangle (superellipse
   exponent 2 → 10) with its area easing from the pipe's to the slot's. Then a flange that stops on the sleeve end
   and a spigot that goes into the sleeve. */
function transitionSolid(p) {
  if (p.model) { const D = ringsFromModel(p.model, TRAN_M, TRAN_N, Math.PI / 2); return assembleTransition(p, D, (u) => p.model.at(u).C, { hardOK: p.model.ok, model: p.model, ...(Number.isFinite(p.model.metrics?.minRoverD) ? { minRoverD: p.model.metrics.minRoverD } : {}) }); }
  const { xr, yT, zT, fall, t, S, slotW, slotH, W, mode, riPipe, rSock, sockLen } = p;
  const N = RR_N, M = 80;
  const zF0 = S.z0 - 0.002 - 0.004, zF1 = S.z0 - 0.002, zS = zF1 + 0.038;
  const tSp = p.tSp ?? t; // the spigot into the sleeve can be thinner than the duct
  const spW = (slotW - 0.001) / 2, spH = (slotH - 0.001) / 2, wI = spW - tSp, hI = spH - tSp, nS = 10;
  const cx = S.xc, cy = (S.y0 + S.y1) / 2;
  const P0 = [xr, yT, zT], th0 = -Math.atan(fall);
  // pitch eases from the pipe's fall to level with an S-bump; heading is an S-bump: unknowns L, pitch bump, heading bump
  const mk = ([L, a, b]) => anglePath(P0, Math.max(0.05, L), (u) => th0 * (1 - sm5(u)) + a * bell(u), (u) => b * bell(u), 600);
  const x = solve((v) => mk(v).end, [zF0 - zT, -0.3, 0.2], [cx, cy, zF0]);
  const path = anglePath(P0, Math.max(0.05, x[0]), (u) => th0 * (1 - sm5(u)) + x[1] * bell(u), (u) => x[2] * bell(u));
  const r0 = mode === 'socket' ? riPipe : 0.0715;
  const A0 = Math.PI * r0 * r0, A1 = seK(nS) * wI * hI;
  const shape = (u) => { const e = sm5(u), n = 2 + (nS - 2) * e, A = A0 + (A1 - A0) * e, h = r0 + (hI - r0) * e; return { w: A / (seK(n) * h), h, n, A }; };
  const tStart = mode === 'socket' ? rSock + t - r0 : t;
  const D = smoothRings(path, M, N, { transport: false, phase: Math.PI / 2 }, shape, (u) => t + (tStart - t) * (1 - sm5(u / 0.2)));
  return assembleTransition(p, D, (u) => path.at(u).C, { hardOK: D.report.every((q) => q.inside >= 0.004) });
}
function assembleTransition(p, D, centreAt, extra) {
  const { t, S, slotW, slotH, W, mode, rSock, sockLen } = p;
  const N = D.inner[0].length, M = D.inner.length - 1;
  const zF0 = S.z0 - 0.002 - 0.004, zF1 = S.z0 - 0.002, zS = p.zSpigotEnd ?? zF1 + 0.038; // the spigot can run right through the sleeve
  const tSp = p.tSp ?? t; // the spigot into the sleeve can be thinner than the duct
  const spW = (slotW - 0.001) / 2, spH = (slotH - 0.001) / 2, wI = spW - tSp, hI = spH - tSp, nS = 10;
  const cx = S.xc, cy = (S.y0 + S.y1) / 2;
  const B = new SolidBuilder();
  const q0 = D.F[0], i0 = D.inner[0], o0 = D.outer[0];
  const mv = (ring, d) => ring.map((pt) => vadd(pt, vmul(q0.T, d)));
  if (mode === 'socket') {
    const sk = seRing(q0.C, q0.Wd, q0.Hd, rSock, rSock, 2, N, Math.PI / 2);
    const sk1 = mv(sk, -sockLen), o1 = mv(o0, -sockLen);
    B.annulus(sk, i0, vmul(q0.T, -1));
    B.strip(sk1, sk, -1); B.strip(o1, o0, 1); B.annulus(o1, sk1, vmul(q0.T, -1));
  } else {
    const i1 = mv(i0, -sockLen), o1 = mv(o0, -sockLen);
    B.strip(i1, i0, -1); B.strip(o1, o0, 1); B.annulus(o1, i1, vmul(q0.T, -1));
  }
  for (let j = 0; j < M; j++) { B.strip(D.outer[j], D.outer[j + 1], 1, null, 'ductOut'); B.strip(D.inner[j], D.inner[j + 1], -1, null, 'ductIn'); }
  const fx0 = S.x0 - 0.006, fx1 = Math.min(W - 0.004, S.x1 + 0.006);
  const fcx = (fx0 + fx1) / 2, fa = (fx1 - fx0) / 2, fb = ((S.y1 - S.y0) + 0.016) / 2;
  const F0 = rrRing([fcx, cy, zF0], [1, 0, 0], [0, 1, 0], fa, fb, 0.006, N), F1 = rrRing([fcx, cy, zF1], [1, 0, 0], [0, 1, 0], fa, fb, 0.006, N);
  B.annulus(D.outer[M], F0, [0, 0, -1]);
  B.strip(F0, F1, 1);
  const Z = (z) => [cx, cy, z];
  // the spigot through the sleeve: circular corners like the steel (sleeve bore R4 less 0.5 clearance → R3.5; its bore R1.5)
  const spR = p.spigotRc ?? 0.0035, X1 = [1, 0, 0], Y1 = [0, 1, 0];
  const S0 = rrRing(Z(zF1), X1, Y1, spW, spH, spR, N), S1 = rrRing(Z(zS), X1, Y1, spW, spH, spR, N);
  const I1 = rrRing(Z(zS), X1, Y1, wI, hI, Math.max(0.0005, spR - tSp), N);
  B.annulus(F1, S0, [0, 0, 1]);
  B.strip(S0, S1, 1);
  B.annulus(S1, I1, [0, 0, 1]);
  B.strip(D.inner[M], I1, -1);
  const summ = ductSummary(D.report);
  B.flow = { centre: Array.from({ length: 81 }, (_, i) => centreAt(i / 80)), rings: D.inner.filter((_, i) => i % 8 === 0), inner: D.inner, report: D.report,
    summary: { ...summ, ...extra, minInside: Math.min(...D.report.map((q) => q.inside)) * 1000 } };
  return B;
}

/* a superellipse ring in the plane z = const, its N points evenly spaced by arc length, starting at the top and running
   the same way as seRing; bump(x, y) pushes a point inwards (used for crush ribs) */
function seRingArc(cx, cy, z, a, b, n, N, bump) {
  const M = 8192, P = [], L = [0];
  for (let i = 0; i <= M; i++) {
    const f = Math.PI / 2 + (2 * Math.PI * i) / M, c = Math.cos(f), s = Math.sin(f);
    P.push([Math.sign(c) * Math.abs(c) ** (2 / n) * a, Math.sign(s) * Math.abs(s) ** (2 / n) * b]);
    if (i) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  }
  const out = [];
  for (let k = 0, i = 0; k < N; k++) {
    const sk = (k / N) * L[M];
    while (L[i + 1] < sk) i++;
    const f = (sk - L[i]) / (L[i + 1] - L[i] || 1), x = P[i][0] + (P[i + 1][0] - P[i][0]) * f, y = P[i][1] + (P[i + 1][1] - P[i][1]) * f;
    let h = 0, nx = 0, ny = 0;
    if (bump) {
      h = bump(x, y);
      if (h) { const tx = P[i + 1][0] - P[i][0], ty = P[i + 1][1] - P[i][1], tl = Math.hypot(tx, ty) || 1; nx = -ty / tl; ny = tx / tl; } // inward (the ring runs anticlockwise)
    }
    out.push([cx + x + nx * h, cy + y + ny * h, z]);
  }
  return out;
}

/* PRINT 3: the outlet cap (black). The black transition's spigot runs right through the sleeve and stands proud of its
   outside end; this cap presses onto that stub. Its socket has crush ribs (a light, even press fit on a printed part),
   it stops on the end of the spigot so the bore runs straight out flush, and it carries the insect mesh in a 1 mm
   rebate on its face. */
function capSolid(p) {
  const { cx, cy, zEnd, sa, sb, ia, ib } = p, n = p.n ?? 10, t = p.t ?? 0.0025, N = p.N ?? 1152;
  const clr = p.clear ?? 0.00015, ribH = p.ribH ?? 0.00035, ribW = p.ribW ?? 0.0015, depth = p.depth ?? 0.012, front = p.front ?? 0.003, reb = p.rebate ?? 0.001, rebW = p.rebateW ?? 0.0025;
  const ka = sa + clr, kb = sb + clr;                       // socket round the spigot stub
  const ribsY = p.ribsY ?? [-0.09, -0.03, 0.03, 0.09];       // ribs on the long sides, and one in the middle of each short side
  const cos2 = (d) => (Math.abs(d) < ribW ? Math.cos((Math.PI / 2) * (d / ribW)) ** 2 : 0);
  const ribs = (x, y) => {
    let h = 0;
    if (Math.abs(x) > ka * 0.6) for (const yr of ribsY) h = Math.max(h, cos2(y - yr));
    if (Math.abs(y) > kb * 0.6) h = Math.max(h, cos2(x));
    return h * ribH;
  };
  const ramp = (f) => (x, y) => ribs(x, y) * f;
  const zs = zEnd, zb = zs - depth, zf = zs + front, zr = zf - reb;
  // circular corners like the spigot it sits on (R3.5 outside → socket R3.65, outer R6.15 like the sleeve's R6, bore R1.5)
  const kr = (p.spigotRc ?? 0.0035) + clr, br = p.boreRc ?? 0.0015;
  const R = (z, a, b, rc, bump) => rrRing([cx, cy, z], [1, 0, 0], [0, 1, 0], a, b, rc, N, bump);
  const Ob = R(zb, ka + t, kb + t, kr + t), Of = R(zf, ka + t, kb + t, kr + t);
  const Km = R(zb, ka + 0.0006, kb + 0.0006, kr + 0.0006), K1 = R(zb + 0.0008, ka, kb, kr), K2 = R(zb + 0.003, ka, kb, kr, ramp(1)), Ks = R(zs, ka, kb, kr, ramp(1));
  const Bs = R(zs, ia, ib, br), Br = R(zr, ia, ib, br), Rr = R(zr, ia + rebW, ib + rebW, br + rebW), Rf = R(zf, ia + rebW, ib + rebW, br + rebW);
  // every ring runs anticlockwise seen from +z, so the winding is fixed by construction (the generic strip/annulus pick
  // it per triangle from the centroid, which is fragile on the rib flanks of a section this tall and thin)
  const B = new SolidBuilder();
  const ids = (r) => r.map((q) => B.vert(q));
  const wall = (rA, rB, out) => { B.label(); const g = B.cur, a = ids(rA), b = ids(rB), n = a.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (out) B.t.push(a[i], a[j], b[j], a[i], b[j], b[i]); else B.t.push(a[i], b[j], a[j], a[i], b[i], b[j]); B.tg.push(g, g); } };
  const flat = (rO, rI, up) => { B.label(); const g = B.cur, o = ids(rO), q = ids(rI), n = o.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (up) B.t.push(o[i], o[j], q[j], o[i], q[j], q[i]); else B.t.push(o[i], q[j], o[j], o[i], q[i], q[j]); B.tg.push(g, g); } };
  wall(Ob, Of, true);                     // outside
  flat(Ob, Km, false);                    // back face, 1 mm off the sleeve end (silicone bead between)
  wall(Km, K1, false);                    // lead-in chamfer
  wall(K1, K2, false);                    // crush ribs rise
  wall(K2, Ks, false);                    // socket with crush ribs
  flat(Ks, Bs, false);                    // stop face on the end of the spigot
  wall(Bs, Br, false);                    // bore, flush with the spigot's
  flat(Rr, Br, true);                     // rebate floor: the mesh sits here
  wall(Rr, Rf, false);                    // rebate edge
  flat(Of, Rf, true);                     // front face
  B.cap = { zb, zs, zf, zr, outer: [2 * (ka + t), 2 * (kb + t)], bore: [2 * ia, 2 * ib], rebate: [2 * (ia + rebW), 2 * (ib + rebW)], cx, cy, area: rrArea(ia, ib, br), boreRc: br, ribs: 2 * ribsY.length + 2, interference: ribH - clr };
  return B;
}

/* ---- export ---- */
function solidMM(B) { // vertices in mm, shifted so the part sits at the origin
  const mn = [Infinity, Infinity, Infinity];
  for (const v of B.v) for (let k = 0; k < 3; k++) mn[k] = Math.min(mn[k], v[k]);
  return { v: B.v.map((v) => v.map((c, k) => (c - mn[k]) * 1000)), t: B.t };
}
function toSTL(B, name) {
  const { v, t } = solidMM(B), n = t.length / 3;
  const buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
  const head = `${name} (millimetres) from the Brew Nook planner`.slice(0, 79);
  for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i) & 127);
  dv.setUint32(80, n, true);
  let o = 84;
  for (let i = 0; i < t.length; i += 3) {
    const A = v[t[i]], Bv = v[t[i + 1]], C = v[t[i + 2]];
    const nn = norm(cross([Bv[0] - A[0], Bv[1] - A[1], Bv[2] - A[2]], [C[0] - A[0], C[1] - A[1], C[2] - A[2]]));
    for (const q of [nn, A, Bv, C]) for (let k = 0; k < 3; k++) { dv.setFloat32(o, q[k], true); o += 4; }
    dv.setUint16(o, 0, true); o += 2;
  }
  return new Uint8Array(buf);
}
function toSTEP(B, name, fileName) {
  const { v, t } = solidMM(B);
  const L = [];
  let id = 0;
  const e = (s) => { id++; L.push(`#${id}=${s};`); return id; };
  const f = (x) => { const s = (Math.abs(x) < 5e-7 ? 0 : x).toFixed(4); return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '.') : `${s}.`; };
  const ctx = e("APPLICATION_CONTEXT('core data for automotive mechanical design processes')");
  e(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#${ctx})`);
  const pctx = e(`PRODUCT_CONTEXT('',#${ctx},'mechanical')`);
  const prod = e(`PRODUCT('${name}','${name}','',(#${pctx}))`);
  e(`PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(#${prod}))`);
  const pdf = e(`PRODUCT_DEFINITION_FORMATION('','',#${prod})`);
  const pdc = e(`PRODUCT_DEFINITION_CONTEXT('part definition',#${ctx},'design')`);
  const pd = e(`PRODUCT_DEFINITION('design','',#${pdf},#${pdc})`);
  const pds = e(`PRODUCT_DEFINITION_SHAPE('','',#${pd})`);
  const mm = e('( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) )');
  const rad = e('( NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.) )');
  const sr = e('( NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT() )');
  const unc = e(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-03),#${mm},'distance_accuracy_value','confusion accuracy')`);
  const gctx = e(`( GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#${unc})) GLOBAL_UNIT_ASSIGNED_CONTEXT((#${mm},#${rad},#${sr})) REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY') )`);
  const o0 = e('CARTESIAN_POINT(\'\',(0.,0.,0.))'), dz = e("DIRECTION('',(0.,0.,1.))"), dx = e("DIRECTION('',(1.,0.,0.))");
  const ax0 = e(`AXIS2_PLACEMENT_3D('',#${o0},#${dz},#${dx})`);
  const pts = v.map((p) => e(`CARTESIAN_POINT('',(${f(p[0])},${f(p[1])},${f(p[2])}))`));
  const faces = [];
  for (let i = 0; i < t.length; i += 3) {
    const A = v[t[i]], Bv = v[t[i + 1]], C = v[t[i + 2]];
    const n = norm(cross([Bv[0] - A[0], Bv[1] - A[1], Bv[2] - A[2]], [C[0] - A[0], C[1] - A[1], C[2] - A[2]]));
    const ref = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const xd = norm(cross(cross(n, ref), n)).map((c) => -c);
    const loop = e(`POLY_LOOP('',(#${pts[t[i]]},#${pts[t[i + 1]]},#${pts[t[i + 2]]}))`);
    const bnd = e(`FACE_OUTER_BOUND('',#${loop},.T.)`);
    const nd = e(`DIRECTION('',(${f(n[0])},${f(n[1])},${f(n[2])}))`), xdd = e(`DIRECTION('',(${f(xd[0])},${f(xd[1])},${f(xd[2])}))`);
    const pl = e(`PLANE('',#${e(`AXIS2_PLACEMENT_3D('',#${pts[t[i]]},#${nd},#${xdd})`)})`);
    faces.push(e(`FACE_SURFACE('',(#${bnd}),#${pl},.T.)`));
  }
  const shell = e(`CLOSED_SHELL('',(${faces.map((x) => `#${x}`).join(',')}))`);
  const brep = e(`FACETED_BREP('${name}',#${shell})`);
  const rep = e(`FACETED_BREP_SHAPE_REPRESENTATION('${name}',(#${ax0},#${brep}),#${gctx})`);
  e(`SHAPE_DEFINITION_REPRESENTATION(#${pds},#${rep})`);
  const now = new Date().toISOString().slice(0, 19);
  return ['ISO-10303-21;', 'HEADER;', `FILE_DESCRIPTION(('${name}'),'2;1');`,
    `FILE_NAME('${fileName}','${now}',('Brew Nook planner'),(''),'Brew Nook planner','Brew Nook planner','');`,
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));", 'ENDSEC;', 'DATA;', ...L, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
}
// a plain (stored, uncompressed) zip
async function makeZip(files) {
  // deflate each file where the browser can (CompressionStream: Chrome, Edge, Firefox, Safari 16.4+), else store it.
  // STEP files are text and shrink to about a fifth.
  const crcT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc = (d) => { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = crcT[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const deflate = async (d) => {
    if (typeof CompressionStream !== 'function') return null;
    try { return new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); } catch { return null; }
  };
  const enc = new TextEncoder(), parts = [], cent = [];
  let off = 0;
  for (const { name, data } of files) {
    const d = typeof data === 'string' ? enc.encode(data) : data, nm = enc.encode(name), c = crc(d);
    const z = await deflate(d), method = z && z.length < d.length ? 8 : 0, body = method ? z : d;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, method, true);
    lh.setUint32(14, c, true); lh.setUint32(18, body.length, true); lh.setUint32(22, d.length, true); lh.setUint16(26, nm.length, true);
    parts.push(new Uint8Array(lh.buffer), nm, body);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, method, true);
    ch.setUint32(16, c, true); ch.setUint32(20, body.length, true); ch.setUint32(24, d.length, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
    cent.push(new Uint8Array(ch.buffer), nm);
    off += 30 + nm.length + body.length;
  }
  const cs = cent.reduce((a, b) => a + b.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cs, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...cent, new Uint8Array(end.buffer)], { type: 'application/zip' });
}
