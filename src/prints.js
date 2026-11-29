/* ---------------------------------------------------------------------------------------------
   Printable parts for the bathroom exhaust: each one built directly as a single closed, consistently
   wound triangle mesh (no booleans), so the same geometry is drawn in the scene and exported as
   STEP (faceted B-rep) and STL for the slicer. Units inside: metres, world axes. Exports: millimetres.
   --------------------------------------------------------------------------------------------- */

class SolidBuilder {
  constructor() { this.v = []; this.t = []; this.map = new Map(); }
  vert(p) {
    const k = `${Math.round(p[0] * 1e6)},${Math.round(p[1] * 1e6)},${Math.round(p[2] * 1e6)}`;
    let i = this.map.get(k);
    if (i === undefined) { i = this.v.length; this.v.push([p[0], p[1], p[2]]); this.map.set(k, i); }
    return i;
  }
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
  }
  // join two rings (same length) with quads; `side` +1 = normals away from the local axis, -1 = towards it.
  // skip(i) leaves out the quad between point i and i+1
  strip(rA, rB, side, skip) {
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
  face(outer, holes, nrm) {
    const ax = Math.abs(nrm[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
    const e1 = norm(cross(ax, nrm)), e2 = cross(nrm, e1);
    const to2 = (p) => new THREE.Vector2(p[0] * e1[0] + p[1] * e1[1] + p[2] * e1[2], p[0] * e2[0] + p[1] * e2[1] + p[2] * e2[2]);
    const pts = [...outer, ...holes.flat()];
    const idx = pts.map((p) => this.vert(p));
    const tris = THREE.ShapeUtils.triangulateShape(outer.map(to2), holes.map((h) => h.map(to2)));
    for (const [a, b, c] of tris) this.tri(idx[a], idx[b], idx[c], nrm);
  }
  // ring strip between two loops that lie in one plane (an annulus); n = plane normal
  annulus(rA, rB, nrm) {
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
}
function centroid(r) { const c = [0, 0, 0]; for (const p of r) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; } return c.map((v) => v / r.length); }
function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function norm(a) { const l = Math.hypot(...a); return a.map((v) => v / l); }

// a rounded rectangle in a plane z = const (x right, y up), sampled at RR_N points evenly spaced along its outline,
// starting at the middle of the top edge and running anticlockwise. Evenly spaced points pair up with evenly spaced
// points on a circle (circleLike), so the round ends stay truly round and every loft is smooth
const RR_N = 128;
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

/* PRINT 1: the ceiling shoe (white). A 3 mm flange on the ceiling over the old grille, a spigot up into the
   bathroom duct, and a duct that turns the air from straight down to forward while it moves across to the brick,
   ending in a socket for the pipe (with a stop that the pipe end butts against, so the bore stays flush). */
function shoeSolid(p) {
  const { H, xv, zv, xe, ye, zE, fall, t, tf, flange, spOut, spIn, hs, mode, riEnd, rSock, sockLen } = p;
  const N = 96, M = 72;
  const T0 = [0, -1, 0], T1 = norm([0, -fall, 1]);
  const P = [xv, H - tf, zv], Q = [xe, ye, zE];
  // the path: a short straight drop, a quarter turn from down to forward-and-towards-the-brick (beta), then one
  // gentle bend in plan that straightens it onto the pipe axis
  const lead = p.lead ?? 0.006, beta = p.beta ?? Math.PI / 4;
  const Tm = norm([Math.sign(xe - xv) * Math.sin(beta), 0, Math.cos(beta)]);
  const Pv = [xv, P[1] - lead, zv];
  const R0 = Pv[1] - ye, kc = 0.5523;
  let Mp = vadd(vadd(Pv, [0, -R0, 0]), vmul(Tm, R0));
  Mp[1] = ye + Math.max(0, zE - Mp[2]) * Math.tan(Math.asin(T1[1] < 0 ? -T1[1] : 0));
  const R = Pv[1] - Mp[1];
  Mp = vadd(vadd(Pv, [0, -R, 0]), vmul(Tm, R));
  const segs = [[Pv, vadd(Pv, [0, -kc * R, 0]), vsub(Mp, vmul(Tm, kc * R)), Mp]];
  const g = dist(Mp, Q) * 0.42;
  segs.push([Mp, vadd(Mp, vmul(Tm, g)), vsub(Q, vmul(T1, g)), Q]);
  const path = flowPath(P, T0, lead, segs);
  const Wd0 = norm(cross(Tm, T0)); // across the turn
  const A0 = Math.PI * spIn * spIn, A1 = Math.PI * riEnd * riEnd;
  const tEnd = mode === 'socket' ? rSock + t - riEnd : t;
  const sched = (s) => (A1 < A0 ? smooth01(s / 0.6) : smooth01(s)); // contract early (it eases the bend), expand late
  const D = ductRings({
    path, M, N, phase: 0, transport: true, W0: Wd0,
    A: (s) => A0 + (A1 - A0) * sched(s), n: () => 2,
    h0: (s) => { const r = Math.sqrt((A0 + (A1 - A0) * sched(s)) / Math.PI); return r; },
    fixed: (s) => s === 0 || s === 1,
    t: (s) => t + (tEnd - t) * smooth01((s - 0.8) / 0.2),
    yMax: H - tf - 0.0008, ceilFrom: 1, aspect: p.aspect ?? 2.6, RD: 0.8,
  });
  const B = new SolidBuilder();
  // flange, top face (with the spigot), its edge and its underside (with the body)
  const FO = rrOffsets(flange, flange, 0.014, 0.014);
  const fTop = FO.map(([x, y]) => [xv + x, H, zv - y]), fBot = FO.map(([x, y]) => [xv + x, H - tf, zv - y]);
  const f0 = D.F[0], cAt = (y, r) => seRing([xv, y, zv], f0.Wd, f0.Hd, r, r, 2, N, 0);
  const sO0 = cAt(H, spOut), sO1 = cAt(H + hs, spOut), sI1 = cAt(H + hs, spIn);
  B.face(fTop, [sO0], [0, 1, 0]);
  B.strip(fTop, fBot, 1);
  B.face(fBot, [D.outer[0]], [0, -1, 0]);
  B.strip(sO0, sO1, 1);
  B.annulus(sO1, sI1, [0, 1, 0]);
  B.strip(sI1, D.inner[0], -1);
  for (let j = 0; j < M; j++) { B.strip(D.outer[j], D.outer[j + 1], 1); B.strip(D.inner[j], D.inner[j + 1], -1); }
  // outlet: socket with a pipe stop, or a plain spigot for the flex
  const qE = D.F[M], oE = D.outer[M], iE = D.inner[M];
  const mv = (ring, d) => ring.map((pt) => vadd(pt, vmul(qE.T, d)));
  if (mode === 'socket') {
    const sk = seRing(qE.C, qE.Wd, qE.Hd, rSock, rSock, 2, N, 0);
    B.annulus(iE, sk, qE.T);                        // the stop the pipe end butts against
    const sk1 = mv(sk, sockLen), oE1 = mv(oE, sockLen);
    B.strip(sk, sk1, -1); B.strip(oE, oE1, 1); B.annulus(oE1, sk1, qE.T);
  } else {
    const iE1 = mv(iE, sockLen), oE1 = mv(oE, sockLen);
    B.strip(iE, iE1, -1); B.strip(oE, oE1, 1); B.annulus(oE1, iE1, qE.T);
  }
  B.flow = { centre: Array.from({ length: 61 }, (_, i) => path.at(i / 60).C), rings: D.inner.filter((_, i) => i % 6 === 0), report: D.report, summary: { ...ductSummary(D.report), hardMiss: D.hardMiss }, D };
  return B;
}

/* PRINT 2: the slot transition (black). From the pipe (a socket with a stop, or a spigot for the flex) along a
   path into the 50 × 240 slot, area running smoothly from the pipe's to the slot's, then a flange that stops on the
   sleeve end and a spigot that goes into the sleeve. */
function transitionSolid(p) {
  const { xr, yT, zT, fall, t, S, slotW, slotH, W, mode, riPipe, rSock, sockLen } = p;
  const N = RR_N, M = 64;
  const zF0 = S.z0 - 0.002 - 0.004, zF1 = S.z0 - 0.002, zS = zF1 + 0.038;
  const spW = (slotW - 0.001) / 2, spH = (slotH - 0.001) / 2, wI = spW - t, hI = spH - t, nS = 10;
  const cx = S.xc, cy = (S.y0 + S.y1) / 2;
  const T0 = norm([0, -fall, 1]), T1 = [0, 0, 1];
  const P = [xr, yT, zT], Q = [cx, cy, zF0];
  const path = flowPath(P, T0, 0, [[P, vadd(P, vmul(T0, 0.42 * (zF0 - zT))), vsub(Q, vmul(T1, 0.42 * (zF0 - zT))), Q]]);
  const r0 = mode === 'socket' ? riPipe : 0.0715;
  const A0 = Math.PI * r0 * r0, A1 = seK(nS) * wI * hI;
  const tStart = mode === 'socket' ? rSock + t - r0 : t;
  const D = ductRings({
    path, M, N, phase: Math.PI / 2,
    A: (s) => A0 + (A1 - A0) * smooth01(s), n: (s) => 2 + (nS - 2) * smooth01((s - 0.1) / 0.85),
    h0: (s) => r0 + (hI - r0) * smooth01(s), fixed: (s) => s === 0 || s === 1,
    t: (s) => t + (tStart - t) * (1 - smooth01(s / 0.2)), aspect: 6, RD: 0.8,
  });
  const B = new SolidBuilder();
  const q0 = D.F[0], i0 = D.inner[0], o0 = D.outer[0];
  const mv = (ring, d) => ring.map((pt) => vadd(pt, vmul(q0.T, d)));
  if (mode === 'socket') {
    const sk = seRing(q0.C, q0.Wd, q0.Hd, rSock, rSock, 2, N, Math.PI / 2);
    const sk1 = mv(sk, -sockLen), o1 = mv(o0, -sockLen);
    B.annulus(sk, i0, vmul(q0.T, -1));             // the stop
    B.strip(sk1, sk, -1); B.strip(o1, o0, 1); B.annulus(o1, sk1, vmul(q0.T, -1));
  } else {
    const i1 = mv(i0, -sockLen), o1 = mv(o0, -sockLen);
    B.strip(i1, i0, -1); B.strip(o1, o0, 1); B.annulus(o1, i1, vmul(q0.T, -1));
  }
  for (let j = 0; j < M; j++) { B.strip(D.outer[j], D.outer[j + 1], 1); B.strip(D.inner[j], D.inner[j + 1], -1); }
  // flange and spigot
  const fx0 = S.x0 - 0.006, fx1 = Math.min(W - 0.004, S.x1 + 0.006);
  const FO = rrOffsets(fx1 - fx0, (S.y1 - S.y0) + 0.016, 0.006, 0.006), fcx = (fx0 + fx1) / 2;
  const F0 = placeRing(FO, fcx, cy, zF0), F1 = placeRing(FO, fcx, cy, zF1);
  const lastO = D.outer[M], lastI = D.inner[M];
  B.annulus(lastO, F0, [0, 0, -1]);
  B.strip(F0, F1, 1);
  const Z = (z) => [cx, cy, z];
  const S0 = seRing(Z(zF1), [1, 0, 0], [0, 1, 0], spW, spH, nS, N, Math.PI / 2), S1 = seRing(Z(zS), [1, 0, 0], [0, 1, 0], spW, spH, nS, N, Math.PI / 2);
  const I1 = seRing(Z(zS), [1, 0, 0], [0, 1, 0], wI, hI, nS, N, Math.PI / 2);
  B.annulus(F1, S0, [0, 0, 1]);
  B.strip(S0, S1, 1);
  B.annulus(S1, I1, [0, 0, 1]);
  B.strip(lastI, I1, -1);
  B.flow = { centre: Array.from({ length: 61 }, (_, i) => path.at(i / 60).C), rings: D.inner.filter((_, i) => i % 6 === 0), report: D.report, summary: ductSummary(D.report) };
  return B;
}

/* PRINT 3: the outlet cowl (black). Slides 8 mm over the outside end of the sleeve and turns the air down. */
function cowlSolid(p) {
  const { S, zLeg, t } = p;
  const x0 = S.x0 - 0.001 - t, x1 = S.x1 + 0.001 + t, yt = S.y1 + 0.001 + t, yb = S.y0 - 0.07, zb = S.z1 - 0.008, zf = zLeg + 0.075;
  const xi0 = x0 + t, xi1 = x1 - t, yti = yt - t, zfi = zf - t;
  const B = new SolidBuilder();
  const P = (x, y, z) => [x, y, z];
  B.face([P(x0, yt, zb), P(x1, yt, zb), P(x1, yt, zf), P(x0, yt, zf)], [], [0, 1, 0]);              // top
  B.face([P(x0, yb, zf), P(x1, yb, zf), P(x1, yt, zf), P(x0, yt, zf)], [], [0, 0, 1]);              // front
  B.face([P(x0, yb, zb), P(x0, yt, zb), P(x0, yt, zf), P(x0, yb, zf)], [], [-1, 0, 0]);             // left
  B.face([P(x1, yb, zb), P(x1, yb, zf), P(x1, yt, zf), P(x1, yt, zb)], [], [1, 0, 0]);              // right
  B.face([P(x0, yb, zb), P(xi0, yb, zb), P(xi0, yti, zb), P(xi1, yti, zb), P(xi1, yb, zb), P(x1, yb, zb), P(x1, yt, zb), P(x0, yt, zb)], [], [0, 0, -1]); // back rim
  B.face([P(x0, yb, zb), P(x0, yb, zf), P(x1, yb, zf), P(x1, yb, zb), P(xi1, yb, zb), P(xi1, yb, zfi), P(xi0, yb, zfi), P(xi0, yb, zb)], [], [0, -1, 0]); // bottom rim
  B.face([P(xi0, yti, zb), P(xi0, yti, zfi), P(xi1, yti, zfi), P(xi1, yti, zb)], [], [0, -1, 0]);   // inside top
  B.face([P(xi0, yb, zfi), P(xi0, yti, zfi), P(xi1, yti, zfi), P(xi1, yb, zfi)], [], [0, 0, -1]);   // inside front
  B.face([P(xi0, yb, zb), P(xi0, yb, zfi), P(xi0, yti, zfi), P(xi0, yti, zb)], [], [1, 0, 0]);      // inside left
  B.face([P(xi1, yb, zb), P(xi1, yti, zb), P(xi1, yti, zfi), P(xi1, yb, zfi)], [], [-1, 0, 0]);     // inside right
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
function makeZip(files) {
  const crcT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc = (d) => { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = crcT[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const enc = new TextEncoder(), parts = [], cent = [];
  let off = 0;
  for (const { name, data } of files) {
    const d = typeof data === 'string' ? enc.encode(data) : data, nm = enc.encode(name), c = crc(d);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint32(14, c, true); lh.setUint32(18, d.length, true); lh.setUint32(22, d.length, true); lh.setUint16(26, nm.length, true);
    parts.push(new Uint8Array(lh.buffer), nm, d);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint32(16, c, true); ch.setUint32(20, d.length, true); ch.setUint32(24, d.length, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
    cent.push(new Uint8Array(ch.buffer), nm);
    off += 30 + nm.length + d.length;
  }
  const cs = cent.reduce((a, b) => a + b.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cs, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...cent, new Uint8Array(end.buffer)], { type: 'application/zip' });
}
