// Test harness for model.js (v2, walls first). Loads it as plain script text (as the main build concatenates it), sweeps
// routes x Lb x gap, and validates every model independently on dense rings, in world coordinates:
//   ends exact; closed form vs numeric derivatives; C2 with zero end curvature; frame; u = arc length; sections never cross;
//   the four wall extremes of the INNER bore and of the OUTER surface monotone along the run, both per section (in u)
//   and in true z-slices of the swept surfaces; a, b, n, area monotone; floor falls; brick / ceiling / zF0 / flange
//   clearances; >= 4 mm inside every bend; the floor's straightness within the design cap.
// Top-free models (p.topFree): the same checks, with the top wall (inner and outer, in u and in z-slices) allowed one dip:
//   it may fall to its lowest point and rise from there, giving back nothing on either side (<= 0.05 mm).
// The outlet stays at the post (zF0 = 3.078): for each Lb the pipe-stop shoulder is zT = 3.078 - Lb. Slots: the 50 x 240
// sleeve for pvc and flex, 50 x 200 for pvc100 (same top).
// Every case runs as v2 and top-free (quick: top-free at the default gaps only).
// Sections are rounded rectangles (a, b, corner radius rc): round at the pipe, 45 x 235 R1.5 at the slot.
// Usage: node test.mjs [--compare] [--quick] [--random N] [--case route,Lb,gap[,free] [--profile]]   (--compare also runs
// model.v1.js on the same cases; --random N adds N off-grid cases through the same dense check, every other one top-free;
// --case prints one case's dense check in detail)
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('./model.js', import.meta.url), 'utf8');
const slotTransitionModel = new Function(src + '\nreturn slotTransitionModel;')();
// a bare vm context: the file needs nothing but the language built-ins and defines only bs_* + slotTransitionModel
{
  const ctx = vm.createContext({});
  vm.runInContext(src, ctx, { filename: 'model.js' });
  // const/let at the top level of a script are not properties of globalThis: list the declared names from the source too
  const declared = [...src.matchAll(/^(?:function|const|let|var)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  const globals = vm.runInContext('Object.getOwnPropertyNames(globalThis)', ctx).filter((k) => !(k in globalThis));
  const strays = [...new Set([...declared, ...globals])].filter((k) => !k.startsWith('bs_') && k !== 'slotTransitionModel');
  if (strays.length) { console.log('model.js defines unprefixed globals:', strays); process.exit(1); }
  if (!vm.runInContext("slotTransitionModel({ route: 'pvc' }).ok", ctx)) { console.log('model.js fails in a bare context'); process.exit(1); }
}

const QUICK = process.argv.includes('--quick'), caseMode = process.argv.includes('--case');
const BASE = { W: 1.608, H: 2.665, zv: 0.42, fall: Math.tan(Math.PI / 180) };
// the slot (every route): the spigot bore 45 x 235 R1.5 in the 54 x 244 R6 sleeve (bore 50 x 240 R4)
const SLOT1 = { xc: 1.571, yc: 2.473, a: 0.0225, b: 0.1175, rc: 0.0015 }, SLOT = { pvc: SLOT1, pvc100: SLOT1, flex: SLOT1 };
const SLEEVE1 = { x0: 1.544, x1: 1.598, y0: 2.351, y1: 2.595, z0: 3.084, xc: 1.571, yc: 2.473 }, SLEEVES = { pvc: SLEEVE1, pvc100: SLEEVE1, flex: SLEEVE1 };
const DEFAULT_GAP = { pvc: 0.016, pvc100: 0.028, flex: 0.012 };
const PIPE = { pvc: { r: 0.08, sock: true }, pvc100: { r: 0.055, sock: true }, flex: { r: 0.1, sock: false } };
const ROUTES = ['pvc', 'pvc100', 'flex'], LBS = [0.18, 0.20, 0.22, 0.25, 0.274, 0.30, 0.40], GAPS = [0.012, 0.016, 0.024, 0.028, 0.040, 0.060];
const params = (route, Lb, gap, extra = {}) => ({ ...BASE, slot: SLOT[route], route, Lb, gap, zT: +(3.078 - Lb).toFixed(6), ...extra });
const TOL_WALL = 0.05;   // mm: the most any wall may give back (the user's rule)

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => Math.hypot(a[0], a[1], a[2]);
// ROUNDED RECTANGLES, written here independently of the model: half-sides A, B, corner radius R, in a section frame
const rrSup = (A, B, R, p, q) => (A - R) * Math.abs(p) + (B - R) * Math.abs(q) + R * Math.hypot(p, q);   // extent along (p, q)
const rrPerim = (A, B, R) => 4 * (A - R) + 4 * (B - R) + 2 * Math.PI * R;
// the boundary from the top centre (0, B) running towards -X, in nine pieces (half the top, a corner, the left side, a
// corner, the bottom, a corner, the right side, a corner, half the top): length and point at a fraction f of each
const rrPieces = (A, B, R) => { const fa = A - R, fb = B - R, qa = (Math.PI * R) / 2, arc = (cx, cy, t0) => (f) => [cx + R * Math.cos(t0 + (f * Math.PI) / 2), cy + R * Math.sin(t0 + (f * Math.PI) / 2)];
  return [[fa, (f) => [-fa * f, B]], [qa, arc(-fa, fb, Math.PI / 2)], [2 * fb, (f) => [-A, fb - 2 * fb * f]], [qa, arc(-fa, -fb, Math.PI)], [2 * fa, (f) => [-fa + 2 * fa * f, -B]],
    [qa, arc(fa, -fb, 1.5 * Math.PI)], [2 * fb, (f) => [A, -fb + 2 * fb * f]], [qa, arc(fa, fb, 0)], [fa, (f) => [fa - fa * f, B]]]; };
// the test's own rings: NK points evenly spaced by arc length from the top centre (what the z-slices interpolate along, index
// by index). t is a continuous index in [0, NK)
const NK = 256;
const rrAtIdx = (A, B, R, t) => { const P = rrPieces(A, B, R), tot = P.reduce((x, y) => x + y[0], 0); let s = ((((t % NK) + NK) % NK) * tot) / NK, k = 0;
  while (k < 8 && s > P[k][0]) { s -= P[k][0]; k++; } return P[k][1](P[k][0] > 0 ? Math.min(1, s / P[k][0]) : 0); };
const toWorld = (q, X, Y) => [q.C[0] + q.Wd[0] * X + q.Hd[0] * Y, q.C[1] + q.Wd[1] * X + q.Hd[1] * Y, q.C[2] + q.Wd[2] * X + q.Hd[2] * Y];
const testRing = (q, g) => { const pts = []; for (let k = 0; k < NK; k++) { const [X, Y] = rrAtIdx(q.a + g, q.b + g, q.rc + g, k); pts.push(toWorld(q, X, Y)); } return pts; };
// where a point (X, Y) in the section frame lies: its distance from the boundary, and its arc length from the top centre
const rrLocate = (A, B, R, X, Y) => {
  const fa = A - R, fb = B - R, ax = Math.abs(X), ay = Math.abs(Y); let dist;
  if (ax <= fa) dist = Math.abs(ay - B); else if (ay <= fb) dist = Math.abs(ax - A); else dist = Math.abs(Math.hypot(ax - fa, ay - fb) - R);
  let s = 0; for (const [len, pt] of rrPieces(A, B, R)) { // the nearest point of each piece, by a fine scan (enough for 1e-9)
    let bf = 0, bd = Infinity; for (let j = 0; j <= 64; j++) { const f = j / 64, P = pt(f), d = Math.hypot(P[0] - X, P[1] - Y); if (d < bd) { bd = d; bf = f; } }
    for (let h = 1 / 64; h > 1e-13; h /= 2) for (const f of [bf - h, bf + h]) { if (f < 0 || f > 1) continue; const P = pt(f), d = Math.hypot(P[0] - X, P[1] - Y); if (d < bd) { bd = d; bf = f; } }
    if (bd < 1e-9) return { dist, s: s + bf * len }; s += len; }
  return { dist, s: NaN };
};
// largest give-back of a sequence after any extreme it has reached, in the direction its two ends define (mm)
const giveBack = (w) => { const sg = Math.sign(w[w.length - 1] - w[0]) || 1; let ext = w[0], e = 0; for (const x of w) { if (sg > 0) { ext = Math.max(ext, x); e = Math.max(e, ext - x); } else { ext = Math.min(ext, x); e = Math.max(e, x - ext); } } return e * 1000; };
// the same for a wall allowed one dip: falling up to its lowest sample, rising after it (mm)
const dipBack = (w) => { let m = 0; w.forEach((x, k) => { if (x < w[m]) m = k; }); return Math.max(giveBack([...w.slice(0, m + 1), w[m] - 1]), giveBack([w[m] - 1, ...w.slice(m)])); };
const dipDepth = (w) => Math.max(0, Math.min(w[0], w[w.length - 1]) - Math.min(...w)) * 1000;
// extreme of a closed sampled curve in a coordinate (comp) and sign, refined by a parabola through the best sample
const extreme = (pts, comp, sg) => {
  const N = pts.length; let bi = 0; for (let k = 1; k < N; k++) if (sg * pts[k][comp] > sg * pts[bi][comp]) bi = k;
  const y0 = sg * pts[(bi - 1 + N) % N][comp], y1 = sg * pts[bi][comp], y2 = sg * pts[(bi + 1) % N][comp], den = y0 - 2 * y1 + y2;
  return sg * (den < 0 ? y1 - ((y2 - y0) * (y2 - y0)) / (8 * den) : y1);
};

// ---- independent dense validation of one model ----
function dense(M, p, NS = QUICK ? 400 : 600) {
  const fails = [], out = { fails }, TF = !!M.metrics?.topFree, SLEEVE = SLEEVES[p.route];
  const topBack = TF ? dipBack : giveBack;   // the top of a top-free model may make one dip
  const W = p.W, H = p.H, zF0 = p.zT + p.Lb, A0 = M.metrics.areaIn / 1e6, A1 = M.metrics.areaOut / 1e6;
  const fall = p.fall, c0 = 1 / Math.hypot(1, fall), T0 = [0, -fall * c0, c0];
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity, minIn = Infinity, minRD = Infinity, sepOK = true, polyErr = 0, orthoErr = 0, hdx = 0;
  let monoA = true, monoB = true, monoRc = true, monoArea = true, rcOverA = 0, prev = null;
  const WU = { top: [], floor: [], brick: [], room: [], topO: [], floorO: [], brickO: [], roomO: [] };
  const RI = [], RO = [], Q = [];
  for (let i = 0; i <= NS; i++) {
    const u = i / NS, q = M.at(u), tw = q.t, inner = testRing(q, 0), outer = testRing(q, tw);
    RI.push(inner); RO.push(outer); Q.push(q);
    // walls per section, exactly: the centre +/- the section's extent along each world axis (support function, inner and outer)
    const ext = (g, k) => rrSup(q.a + g, q.b + g, q.rc + g, q.Wd[k], q.Hd[k]);
    WU.top.push(q.C[1] + ext(0, 1)); WU.floor.push(q.C[1] - ext(0, 1)); WU.brick.push(q.C[0] + ext(0, 0)); WU.room.push(q.C[0] - ext(0, 0));
    WU.topO.push(q.C[1] + ext(tw, 1)); WU.floorO.push(q.C[1] - ext(tw, 1)); WU.brickO.push(q.C[0] + ext(tw, 0)); WU.roomO.push(q.C[0] - ext(tw, 0));
    // (and the rings agree with them: their extremes can only fall short of the exact ones, and only by sampling)
    for (const [ring, g] of [[inner, 0], [outer, tw]]) { const ry = Math.max(...ring.map((P) => P[1])), rx = Math.max(...ring.map((P) => P[0])); if (ry > q.C[1] + ext(g, 1) + 1e-12 || rx > q.C[0] + ext(g, 0) + 1e-12) out.ringPastExtent = true; }
    maxX = Math.max(maxX, WU.brickO[i]); maxY = Math.max(maxY, WU.topO[i]); maxZ = Math.max(maxZ, q.C[2] + ext(tw, 2));
    rcOverA = Math.max(rcOverA, q.rc - Math.min(q.a, q.b));
    // frame: orthonormal, Hd = T x Wd, long axis parallel to the brick plane (Hd.x = 0)
    orthoErr = Math.max(orthoErr, Math.abs(dot(q.T, q.T) - 1), Math.abs(dot(q.Wd, q.Wd) - 1), Math.abs(dot(q.T, q.Wd)), norm(sub(cross(q.T, q.Wd), q.Hd)));
    hdx = Math.max(hdx, Math.abs(q.Hd[0]));
    // bend: inside clearance (outer ring) and R/D (inner ring) in the principal normal direction
    const ka = norm(q.K);
    if (ka > 1e-9) {
      const N = q.K.map((k) => k / ka), R = 1 / ka;
      const kw = dot(N, q.Wd), kh = dot(N, q.Hd), hOut = rrSup(q.a + q.t, q.b + q.t, q.rc + q.t, kw, kh), hIn = rrSup(q.a, q.b, q.rc, kw, kh);
      minIn = Math.min(minIn, R - hOut); minRD = Math.min(minRD, R / (2 * hIn));
    }
    // section area from the sampled polygon (shoelace in the section plane) and the monotone schedules
    let A = 0; for (let k = 0; k < NK; k++) { const a = inner[k], b = inner[(k + 1) % NK]; const pa = sub(a, q.C), pb = sub(b, q.C); A += dot(pa, q.Wd) * dot(pb, q.Hd) - dot(pa, q.Hd) * dot(pb, q.Wd); } A /= 2;
    const Aexact = 4 * q.a * q.b - (4 - Math.PI) * q.rc * q.rc;
    polyErr = Math.max(polyErr, Math.abs(A - Aexact) / Aexact);
    if (prev) {
      if (q.a > prev.a + 1e-12) monoA = false;
      if (q.b < prev.b - 1e-12) monoB = false;
      if (q.rc > prev.rc + 1e-12) monoRc = false;
      if ((Aexact - prev.A) * Math.sign(A1 - A0) < -1e-12 * Aexact) monoArea = false;
      // consecutive sections must not intersect: every point of each ring strictly on its own side of the other's plane
      for (const [ra, rb] of [[prev.inner, inner], [prev.outer, outer]]) {
        for (const P of rb) if (dot(sub(P, prev.C), prev.T) <= 0) sepOK = false;
        for (const P of ra) if (dot(sub(P, q.C), q.T) >= 0) sepOK = false;
      }
    }
    prev = { a: q.a, b: q.b, rc: q.rc, A: Aexact, C: q.C, T: q.T, inner, outer };
  }
  if (polyErr > 0.01) fails.push(`polygon area off by ${(100 * polyErr).toFixed(2)} %`);
  if (out.ringPastExtent) fails.push('a ring point lies past the section\'s extent');
  if (rcOverA > 1e-12) fails.push(`corner radius exceeds min(a, b) by ${(rcOverA * 1000).toFixed(4)} mm`);
  // the API's rings: N points evenly spaced by arc length on the section's boundary, from +Hd (the top) towards -Wd
  for (const u of [0, 0.13, 0.5, 0.87, 1]) for (const outer of [false, true]) {
    const q = M.at(u), g = outer ? q.t : 0, A = q.a + g, B = q.b + g, R = q.rc + g, N = 96, P = rrPerim(A, B, R), pts = M.ring(u, N, outer, Math.PI / 2);
    let worstD = 0, worstS = 0;
    pts.forEach((pt, k) => { const d = sub(pt, q.C), L = rrLocate(A, B, R, dot(d, q.Wd), dot(d, q.Hd)); worstD = Math.max(worstD, L.dist); const ds = ((L.s - (k * P) / N) % P + 1.5 * P) % P - 0.5 * P; worstS = Math.max(worstS, Math.abs(ds)); });
    const d1 = sub(pts[1], q.C);
    if (worstD > 1e-12 || worstS > 1e-9 || dot(d1, q.Wd) >= 0) { fails.push(`ring(u=${u}${outer ? ', outer' : ''}) is not the section's boundary from +Hd towards -Wd at even arc length (${worstD.toExponential(1)} / ${worstS.toExponential(1)})`); break; }
  }
  if (orthoErr > 1e-12) fails.push(`frame not orthonormal (${orthoErr.toExponential(1)})`);
  if (hdx > 1e-12) fails.push(`Hd has an x-component (${hdx.toExponential(1)})`);
  // walls in z-slices of the swept surfaces: along each index line, interpolate every crossing of every slice plane. (An index
  // line is a parameter line, not a material one: where the section squares up in a strongly yawed section it can step back
  // in z, so it may cross a slice more than once, and the slice's extreme can sit at such a fold. Each wall takes its extreme
  // crossing per index line, then the extreme over the lines, refined as below.)
  const zSlices = (R, outer) => {
    const NK = R[0].length, zlo = Math.max(...R[0].map((P) => P[2])), zhi = Math.min(...R[R.length - 1].map((P) => P[2])), NZ = NS, dz = (zhi - zlo) / NZ;
    const W4 = [[1, 1], [1, -1], [0, 1], [0, -1]].map(([comp, sg]) => ({ comp, sg, v: new Float64Array((NZ + 1) * NK).fill(-Infinity), i: new Int32Array((NZ + 1) * NK) }));
    for (let k = 0; k < NK; k++) for (let i = 0; i + 1 < R.length; i++) {
      const A = R[i][k], C = R[i + 1][k], za = A[2], zb = C[2]; if (za === zb) continue;
      const j0 = Math.max(0, Math.ceil((Math.min(za, zb) - zlo) / dz - 1e-9)), j1 = Math.min(NZ, Math.floor((Math.max(za, zb) - zlo) / dz + 1e-9));
      for (let j = j0; j <= j1; j++) {
        const z = j === NZ ? zhi : zlo + dz * j; let t = (z - za) / (zb - za); if (t < -1e-9 || t > 1 + 1e-9) continue; t = Math.min(1, Math.max(0, t));
        const o = j * NK + k;
        for (const w of W4) { const x = w.sg * (A[w.comp] + t * (C[w.comp] - A[w.comp])); if (x > w.v[o]) { w.v[o] = x; w.i[o] = i; } }
      }
    }
    // every slice extreme is then refined in t (the continuous index) on the rings themselves: for each t, the crossing of the
    // slice plane between consecutive rings (linear in u, exact on the boundary), over the few ring pairs near the sample's
    // (all crossings, so a fold is followed); golden-section search over t within one sample spacing either side
    const ptAt = (i, t) => { const q = Q[i], g = outer ? q.t : 0, [X, Y] = rrAtIdx(q.a + g, q.b + g, q.rc + g, t); return toWorld(q, X, Y); };
    const valAt = (w, z, t, ic) => {
      let best = -Infinity, pp = ptAt(Math.max(0, ic - 3), t);
      for (let i = Math.max(0, ic - 3); i < Math.min(R.length - 1, ic + 4); i++) { const P = ptAt(i + 1, t);
        if ((pp[2] - z) * (P[2] - z) <= 0 && pp[2] !== P[2]) { const f = (z - pp[2]) / (P[2] - pp[2]); best = Math.max(best, w.sg * (pp[w.comp] + f * (P[w.comp] - pp[w.comp]))); }
        pp = P; }
      return best;
    };
    const ext = (w, j) => {
      const V = w.v, I = w.i, o = j * NK; let bi = 0; for (let k = 1; k < NK; k++) if (V[o + k] > V[o + bi]) bi = k;
      const z = j === NZ ? zhi : zlo + dz * j, ic = I[o + bi], g = 0.5 * (3 - Math.sqrt(5));
      let lo = bi - 1, hi = bi + 1, x1 = lo + g * (hi - lo), x2 = hi - g * (hi - lo), f1 = valAt(w, z, x1, ic), f2 = valAt(w, z, x2, ic);
      for (let it = 0; it < 24; it++) { if (f1 < f2) { lo = x1; x1 = x2; f1 = f2; x2 = hi - g * (hi - lo); f2 = valAt(w, z, x2, ic); } else { hi = x2; x2 = x1; f2 = f1; x1 = lo + g * (hi - lo); f1 = valAt(w, z, x1, ic); } }
      return w.sg * Math.max(V[o + bi], f1, f2);
    };
    const res = { top: [], floor: [], brick: [], room: [] };
    for (let j = 0; j <= NZ; j++) { res.top.push(ext(W4[0], j)); res.floor.push(ext(W4[1], j)); res.brick.push(ext(W4[2], j)); res.room.push(ext(W4[3], j)); }
    return res;
  };
  const ZI = zSlices(RI, false), ZO = zSlices(RO, true);
  if (caseMode) { out.ZI = ZI; out.ZO = ZO; out.WU = WU; }
  out.excU = { top: topBack(WU.top), floor: giveBack(WU.floor), brickSide: giveBack(WU.brick), roomSide: giveBack(WU.room) };
  out.excUO = { top: topBack(WU.topO), floor: giveBack(WU.floorO), brickSide: giveBack(WU.brickO), roomSide: giveBack(WU.roomO) };
  out.excZ = { top: topBack(ZI.top), floor: giveBack(ZI.floor), brickSide: giveBack(ZI.brick), roomSide: giveBack(ZI.room) };
  out.excZO = { top: topBack(ZO.top), floor: giveBack(ZO.floor), brickSide: giveBack(ZO.brick), roomSide: giveBack(ZO.room) };
  out.topDip_mm = { u: dipDepth(WU.top), uOuter: dipDepth(WU.topO), z: dipDepth(ZI.top), zOuter: dipDepth(ZO.top) };
  if (!TF && Math.max(...Object.values(out.topDip_mm)) > TOL_WALL) fails.push(`the top dips ${Math.max(...Object.values(out.topDip_mm)).toFixed(3)} mm (not top-free)`);
  out.excMax = Math.max(...[out.excU, out.excUO, out.excZ, out.excZO].flatMap((e) => Object.values(e)));
  if (out.excMax > TOL_WALL) fails.push(`a wall gives back ${out.excMax.toFixed(3)} mm (limit ${TOL_WALL})`);
  // floor falls (inner floor in u and in z-slices), tolerance 1e-9 m against sampling
  const rises = (w) => { let r = 0; for (let i = 1; i < w.length; i++) r = Math.max(r, w[i] - w[i - 1]); return r; };
  out.floorRise_mm = Math.max(rises(WU.floor), rises(ZI.floor)) * 1000; out.floorRiseU_mm = rises(WU.floor) * 1000; out.floorRiseZ_mm = rises(ZI.floor) * 1000;
  if (caseMode) { const w = ZI.floor; let k0 = 0; for (let k = 1; k < w.length; k++) if (w[k] - w[k - 1] > w[k0] - w[k0 - 1 < 0 ? 0 : k0 - 1]) k0 = k; out.floorRiseAt = k0 / (w.length - 1); }
  // wall straightness: peak rate (per unit run) over mean rate, from the per-section walls against z of the centre
  const zc = Array.from({ length: NS + 1 }, (_, i) => M.at(i / NS).C[2]);
  // (rates over 12 stations, so the ring extremes' few-micron sampling steps do not read as rate spikes)
  const lin = (w) => { const dw = w[NS] - w[0]; if (Math.abs(dw) < 0.003) return null; let pk = 0; for (let i = 12; i <= NS; i++) pk = Math.max(pk, Math.abs((w[i] - w[i - 12]) / (zc[i] - zc[i - 12]))); return pk / Math.abs(dw / (zc[NS] - zc[0])); };
  out.peakRate = { top: lin(WU.top), floor: lin(WU.floor), brickSide: lin(WU.brick), roomSide: lin(WU.room) };
  // the floor and the side walls keep the straightness cap, top-free or not (2 % for sampling). (The top is not checked: a
  // straight top's few mm of travel include the pipe's levelled 1 deg fall, which is not on its schedule.)
  for (const k of ['floor', 'brickSide', 'roomSide']) if (out.peakRate[k] !== null && out.peakRate[k] > M.design.rhoUsed * 1.02 + 0.01) fails.push(`${k} peak rate ${out.peakRate[k].toFixed(2)} x mean, cap ${M.design.rhoUsed}`);
  // exact ends
  const q0 = M.at(0), q1 = M.at(1), d = M.design, eq = (a, b) => a.every((x, k) => x === b[k]);
  if (!eq(q1.C, [p.slot.xc, p.slot.yc, zF0]) || !eq(q1.T, [0, 0, 1]) || !eq(q1.Wd, [1, 0, 0]) || !eq(q1.Hd, [0, 1, 0]) || q1.a !== p.slot.a || q1.b !== p.slot.b || q1.rc !== p.slot.rc) fails.push('outlet section not exact');
  if (norm(sub(q0.C, d.C0)) > 1e-15 || norm(sub(q0.T, T0)) > 1e-15 || !eq(q0.Wd, [1, 0, 0]) || norm(sub(q0.Hd, [0, T0[2], -T0[1]])) > 1e-15 || q0.a !== q0.b || q0.rc !== q0.a) fails.push('inlet section not exact');
  if ('n' in q0 || 'n' in q1) fails.push('at(u) still carries n');
  const pipe = PIPE[p.route], rOut0 = q0.a + M.wall(0), wantOut0 = pipe.sock ? pipe.r + 0.0003 + 0.003 : q0.a + 0.003;
  if (Math.abs(rOut0 - wantOut0) > 1e-12) fails.push(`outer radius at the socket ${(rOut0 * 1000).toFixed(3)} mm, want ${(wantOut0 * 1000).toFixed(3)}`);
  if (Math.abs(M.wall(1) - 0.002) > 1e-15) fails.push(`wall at the flange ${(M.wall(1) * 1000).toFixed(3)} mm, want 2`);
  // the duct's outer ring at u = 1 lies inside the flange outline (66 x 260, 6 mm corners, centred on the slot)
  { const fx0 = SLEEVE.x0 - 0.006, fx1 = Math.min(W - 0.004, SLEEVE.x1 + 0.006), fcx = (fx0 + fx1) / 2, hw = (fx1 - fx0) / 2, hh = (SLEEVE.y1 - SLEEVE.y0 + 0.016) / 2, rc = 0.006;
    for (const P of M.ring(1, 256, true, Math.PI / 2)) { const dx = Math.abs(P[0] - fcx), dy = Math.abs(P[1] - SLEEVE.yc); const inside = dx <= hw && dy <= hh && (dx <= hw - rc || dy <= hh - rc || Math.hypot(dx - (hw - rc), dy - (hh - rc)) <= rc); if (!inside) { fails.push('outer ring at u = 1 is outside the flange outline'); break; } } }
  // closed form vs numeric derivatives: T = dC/ds and K = dT/ds by central differences, normalised by the numeric speed
  // |dC/du| (so the check does not lean on the model's own arc-length table)
  // (Richardson: (4 D(h/2) - D(h)) / 3, so the 6 mm levelling bend's fast curvature change does not swamp the check)
  { let eT = 0, eK = 0; const h = 2e-5;
    const diff = (u, hh) => { const qa = M.at(u - hh), qb = M.at(u + hh), dC = sub(qb.C, qa.C), sp = norm(dC); return { T: dC.map((x) => x / sp), K: sub(qb.T, qa.T).map((x) => x / sp) }; };
    for (let i = 1; i < 200; i++) { const u = i / 200, q = M.at(u), d1 = diff(u, h), d2 = diff(u, h / 2);
      const Tn = d2.T.map((x, k) => (4 * x - d1.T[k]) / 3), Kn = d2.K.map((x, k) => (4 * x - d1.K[k]) / 3);
      eT = Math.max(eT, norm(sub(Tn, q.T)));
      eK = Math.max(eK, norm(sub(Kn, q.K)) / Math.max(1, norm(q.K))); }
    out.derivErr = { T: eT, K: eK };
    if (eT > 1e-7 || eK > 1e-4) fails.push(`closed form differs from numeric derivatives (T ${eT.toExponential(1)}, K ${eK.toExponential(1)})`); }
  // just inside the ends the path is already continuous with them and nearly straight (zero end curvature)
  for (const u of [1e-6, 1 - 1e-6]) { const q = M.at(u), qe = M.at(Math.round(u)); if (norm(sub(q.T, qe.T)) > 1e-6 || norm(q.K) > 1e-3) fails.push(`not C2 at the end u=${u}`); }
  // curvature continuity by refinement: halving ds must halve the largest step of the curvature vector
  const maxStep = (n) => { let mx = 0, pk = M.at(0).K; for (let i = 1; i <= n; i++) { const k = M.at(i / n).K; mx = Math.max(mx, norm(sub(k, pk))); pk = k; } return mx; };
  { const s1 = maxStep(1000), s2 = maxStep(2000); out.kStepRatio = s2 / s1; if (s2 > 0.6 * s1 + 1e-9) fails.push(`curvature not continuous (step ratio ${(s2 / s1).toFixed(2)} on refinement)`); }
  if (!sepOK) fails.push('consecutive sections intersect');
  // u is the arc-length fraction: 2000 equal steps in u must be 2000 equal chords summing to L
  { let sum = 0, worst = 0, pc = M.at(0).C; const h = M.L / 2000;
    for (let i = 1; i <= 2000; i++) { const c = M.at(i / 2000).C, dd = norm(sub(c, pc)); sum += dd; worst = Math.max(worst, Math.abs(dd - h) / h); pc = c; }
    if (Math.abs(sum - M.L) / M.L > 1e-6 || worst > 1e-4) fails.push(`u is not arc length (chord error ${worst.toExponential(1)})`); }
  // frame roll against parallel transport (report)
  { let roll = 0, mr = 0, pq = M.at(0); for (let i = 1; i <= 1000; i++) { const q = M.at(i / 1000); roll += Math.asin(Math.max(-1, Math.min(1, dot(q.Wd, pq.Hd)))); mr = Math.max(mr, Math.abs(roll)); pq = q; } out.maxRollDeg = (mr * 180) / Math.PI; }
  out.minInside_mm = minIn * 1000; out.minRD = minRD; out.brick_mm = (maxX - (W - 0.002)) * 1000; out.ceil_mm = (maxY - (H - 0.002)) * 1000;
  out.zOver_mm = (maxZ - zF0) * 1000; out.mono = monoA && monoB && monoRc && monoArea; out.monoDetail = { a: monoA, b: monoB, rc: monoRc, area: monoArea };
  const hard = [];
  if (minIn < 0.004) hard.push(`inside ${(minIn * 1000).toFixed(2)} mm`);
  if (out.brick_mm > 1e-6) hard.push('brick'); if (out.ceil_mm > 1e-6) hard.push('ceiling'); if (out.zOver_mm > 1e-6) hard.push('past zF0');
  // (the floor per section exactly; in z-slices to 1 micron: linear interpolation between 601 rings along a flat bottom)
  if (out.floorRiseU_mm > 1e-6 || out.floorRiseZ_mm > 1e-3) hard.push(`floor rises ${out.floorRise_mm.toFixed(4)} mm`);
  if (!out.mono) hard.push(`not monotone: ${Object.entries(out.monoDetail).filter(([, v]) => !v).map(([k]) => k).join(', ')}`);
  if (out.excMax > TOL_WALL) hard.push('wall gives back');
  if (hard.length) fails.push(...hard.filter((h) => h !== 'wall gives back'));
  out.hardOK = hard.length === 0; out.ok = fails.length === 0;
  return out;
}

const f2 = (x, n = 2) => (typeof x === 'number' && isFinite(x) ? x.toFixed(n) : String(x));
const pad = (s, n) => String(s).padStart(n);
// warm up the JIT once (the first call in a page is reported separately)
let t = performance.now(); slotTransitionModel(params('pvc', 0.274, 0.016)); const coldMs = performance.now() - t;
t = performance.now(); slotTransitionModel(params('pvc100', 0.274, 0.028, { topFree: true })); const coldMsTF = performance.now() - t;
for (let i = 0; i < 3; i++) for (const r of ROUTES) for (const topFree of [false, true]) slotTransitionModel(params(r, 0.274, DEFAULT_GAP[r], { topFree }));

const caseIdx = process.argv.indexOf('--case');
if (caseIdx > 0) {   // one case in detail: --case route,Lb,gap[,free]
  const [route, Lb, gap, fr] = process.argv[caseIdx + 1].split(','), p = params(route, +Lb, +gap, { topFree: fr === 'free' }), M = slotTransitionModel(p), D = M.at ? dense(M, p) : null;
  if (process.argv.includes('--wall')) { const [key, which] = process.argv[process.argv.indexOf('--wall') + 1].split(','); const w = (which === 'o' ? D.ZO : D.ZI)[key], n = w.length;
    const sg = Math.sign(w[n - 1] - w[0]) || 1; let ext = w[0], worst = 0, at = 0; w.forEach((x, k) => { if (sg > 0) { if (x > ext) ext = x; else if (ext - x > worst) { worst = ext - x; at = k; } } else { if (x < ext) ext = x; else if (x - ext > worst) { worst = x - ext; at = k; } } });
    console.log(key, which, 'worst give-back', (worst * 1000).toFixed(4), 'mm at slice', at, 'of', n - 1); for (let k = Math.max(1, at - 6); k <= Math.min(n - 1, at + 3); k++) console.log('  ', k, (w[k] * 1000).toFixed(4), ((w[k] - w[k - 1]) * 1e6).toFixed(2), 'um'); }
  if (process.argv.includes('--profile')) { const z = D.ZI.top, n = z.length; let m = 0; z.forEach((x, k) => { if (x < z[m]) m = k; }); console.log('z-slice top min at', m, 'of', n - 1);
    for (let k = 1; k < n; k++) { const d = (z[k] - z[k - 1]) * 1e6; if ((k <= m && d > 0.5) || (k > m && d < -0.5)) console.log('  slice', k, 'step', d.toFixed(1), 'um', 'top', (z[k] * 1000).toFixed(3)); } }
  console.log(JSON.stringify({ ok: M.ok, why: M.why, topFree: M.metrics?.topFree, fails: D?.fails, floorRiseU: D?.floorRiseU_mm, floorRiseZ: D?.floorRiseZ_mm, floorRiseAt: D?.floorRiseAt, excU: D?.excU, excUO: D?.excUO, excZ: D?.excZ, excZO: D?.excZO, topDip: D?.topDip_mm, peakRate: D?.peakRate, minInside: D?.minInside_mm, notes: M.notes }, null, 1));
  process.exit(0);
}
const rows = [];
let allGood = true, defaultsOK = true, nOK = 0, nCases = 0;
const ms = { v2: { max: 0, def: 0 }, tf: { max: 0, def: 0 } };
const runCase = (route, Lb, gap, topFree) => {
  const p = params(route, Lb, gap, topFree ? { topFree: true } : {});
  t = performance.now(); const M = slotTransitionModel(p); const dt = performance.now() - t;
  const isDefault = Lb === 0.274 && gap === DEFAULT_GAP[route], k = topFree ? 'tf' : 'v2';
  ms[k].max = Math.max(ms[k].max, dt); if (isDefault) ms[k].def = Math.max(ms[k].def, dt);
  nCases++;
  let D = null, verdict;
  if (M.at) D = dense(M, p);
  if (M.ok) { nOK++; verdict = D.ok ? 'pass' : 'FAIL ' + D.fails.join('; '); if (!D.ok) allGood = false; }
  else { const agrees = !D || !D.hardOK; verdict = agrees ? 'ok:false agrees' : 'ok:false but the dense check passes'; if (!agrees) allGood = false; }
  if (isDefault && !M.ok) defaultsOK = false;
  if (isDefault && M.ok) {   // a returned design passed back as p.design rebuilds the same piece
    const N = slotTransitionModel({ ...p, design: M.design }), d = Math.max(...[0, 0.37, 0.5, 0.81, 1].map((u) => Math.abs(N.at(u).b - M.at(u).b) + Math.abs(N.at(u).rc - M.at(u).rc)));
    if (!N.ok || d > 1e-12) { verdict = 'FAIL design pass-back'; allGood = false; console.log(`  design pass-back: ok ${N.ok}, max |db|+|drc| ${d}`); }
  }
  const m = M.metrics || {}, ex = D ? [D.excU, D.excUO, D.excZ, D.excZO].map((e) => f2(Math.max(...Object.values(e)), 3)).join('/') : '-';
  console.log(`${route.padEnd(7)} ${Lb.toFixed(3)} ${gap.toFixed(3)} ${topFree ? (m.topFree ? 'free' : 'f->s') : 'v2  '} ${M.ok ? 'yes' : 'NO '} ${pad(f2(m.minInside_mm, 1), 6)}  ${pad(f2(m.minRoverD), 5)} /${pad(f2(D?.minRD), 5)}    ${pad(f2(m.bendLoss, 3), 6)} ${pad(f2(m.frictionLoss, 3), 6)} ${pad(f2(m.diffusionLoss, 4), 6)}  ${pad(f2(D?.topDip_mm?.u, 1), 5)}  ${ex.padEnd(27)}  ${pad(f2(D?.maxRollDeg, 1), 4)}  ${f2(M.design?.rhoUsed, 1)} ${pad(f2(dt, 1), 5)} ${verdict}${isDefault ? '  <- default' : ''}${M.ok ? '' : '  why: ' + M.why}`);
  const row = { route, Lb, gap, topFree, ok: M.ok, m, D, ms: dt, M };
  rows.push(row); return row;
};
// v2 (top straight) and top-free on the same grid; quick: a subset, top-free at the default gaps only
console.log('route   Lb    gap   top  ok  inside  R/D(model/dense) bend   fric   diff    dip    give-back mm (u in / u out / z in / z out)  roll  rho  ms   check');
console.log('(top: v2 = straight top; free = top-free model with a free top; f->s = top-free asked, straight top kept)');
for (const topFree of [false, true]) for (const route of ROUTES) for (const Lb of (QUICK ? [0.22, 0.274, 0.40] : LBS))
  for (const gap of [...new Set([...(QUICK ? (topFree ? [] : [0.012, 0.028, 0.060]) : GAPS), DEFAULT_GAP[route]])].sort()) runCase(route, Lb, gap, topFree);
const find = (route, Lb, gap, topFree) => rows.find((x) => x.route === route && x.Lb === Lb && x.gap === gap && x.topFree === topFree);

const table = (title, cell, topFree = false) => {
  console.log(`\n${title}  (rows Lb, columns gap mm ${GAPS.map((g) => g * 1000).join(' ')}; x = ok:false)`);
  for (const route of ROUTES) { console.log(route); for (const Lb of LBS) { const line = GAPS.map((g) => { const r = find(route, Lb, g, topFree); return r ? (r.ok ? cell(r) : 'x') : ' '; }); console.log(`  ${Lb.toFixed(3)} ` + line.map((s) => pad(s, 7)).join('')); } }
};
if (!QUICK) {
  table('v2: min R/D', (r) => f2(r.m.minRoverD));
  table('v2: min R/D of the main bends (the 1 deg levelling bend at the joint excluded)', (r) => f2(r.m.minRoverDMainBends));
  table('v2: bend loss (slot dynamic pressures)', (r) => f2(r.m.bendLoss, 3));
  table('v2: friction loss (slot dynamic pressures)', (r) => f2(r.m.frictionLoss, 3));
  table('v2: diffusion loss estimate (slot dynamic pressures)', (r) => f2(r.m.diffusionLoss, 4));
  table('top-free: min R/D', (r) => f2(r.m.minRoverD), true);
  table('top-free: top dip (mm)', (r) => f2(r.m.topDip_mm.inner, 1), true);
  table('total loss bend + friction + diffusion, v2 > top-free (slot dynamic pressures; s = top kept straight)', (r) => { const q = find(r.route, r.Lb, r.gap, false); return `${q?.ok ? f2(q.m.totalLoss, 3).slice(1) : 'x'}>${f2(r.m.totalLoss, 3).slice(1)}${r.m.topFree ? '' : 's'}`; }, true);
}

// v2 against top-free at each route's default gap (the comparison asked for)
console.log('\nv2 (straight top) against top-free, default gaps (losses in slot dynamic pressures; dip = how far the inner top goes below its lower end; div = the top wall\'s largest divergence from the centre line where the flow slows, - = the flow never slows)');
console.log('route  gap Lb     | v2: ok R/D  bend  fric  diff    total  | free: ok R/D  bend  fric  diff    total   dip mm  div deg | change');
for (const route of ROUTES) for (const Lb of (QUICK ? [0.22, 0.274, 0.40] : LBS)) {
  const a = find(route, Lb, DEFAULT_GAP[route], false), b = find(route, Lb, DEFAULT_GAP[route], true);
  const cell = (r) => `${r.ok ? 'ok' : 'NO'} ${f2(r.m.minRoverD)} ${f2(r.m.bendLoss, 3)} ${f2(r.m.frictionLoss, 3)} ${f2(r.m.diffusionLoss, 4)} ${f2(r.m.totalLoss, 3)}`;
  const dv = (r) => (r.m.maxDivergenceSlowingDeg.top === null ? '-' : f2(r.m.maxDivergenceSlowingDeg.top, 1));
  const chg = a.ok && b.ok ? `${f2((100 * (b.m.totalLoss - a.m.totalLoss)) / a.m.totalLoss, 0)} %` : !a.ok && b.ok ? 'now feasible' : a.ok && !b.ok ? 'LOST' : 'both infeasible';
  console.log(`${route.padEnd(6)} ${pad(DEFAULT_GAP[route] * 1000, 3)} ${Lb.toFixed(3)}  | ${cell(a)}  (div ${dv(a)}) | ${cell(b)}  ${pad(f2(b.m.topDip_mm.inner, 1), 5)}  ${pad(dv(b), 5)}  ${b.m.topFree ? '' : '(straight kept)'} | ${chg}`);
}

console.log('\ndefaults (Lb = 0.274, default gap):');
for (const route of ROUTES) for (const topFree of [false, true]) {
  const r = find(route, 0.274, DEFAULT_GAP[route], topFree), m = r.m, d = r.M.design, D = r.D;
  const lin = Object.entries(m.wallLinearity).map(([k, v]) => `${k} ${f2(v.travel_mm, 1)} mm${v.peakRate ? ` x${f2(v.peakRate)} / ${f2(v.chordDev_pct, 0)}%` : ''}`).join(', ');
  console.log(`${route.padEnd(7)}${topFree ? ' top-free' : ''} ok=${r.ok} gap ${r.gap * 1000} L=${f2(m.length_mm, 1)} mm  area ${f2(m.areaIn, 0)} -> ${f2(m.areaOut, 0)} mm2  minInside ${f2(m.minInside_mm, 1)} mm  minR/D ${f2(m.minRoverD, 3)} (at u=${f2(m.uMinRoverD, 2)}; main bends ${f2(m.minRoverDMainBends, 3)})  ` +
    `bend ${f2(m.bendLoss, 3)} friction ${f2(m.frictionLoss, 3)} diffusion ${f2(m.diffusionLoss, 4)} (cone ${f2(m.diffusionLossCone, 4)}) total ${f2(m.totalLoss, 3)}  turn ${f2(m.turnDeg, 1)} deg  roll ${f2(D.maxRollDeg, 1)} deg  wall ${f2(m.wallThickness_mm.min, 2)}-${f2(m.wallThickness_mm.max, 2)} mm\n` +
    `        give-back (model, inner/outer) top ${f2(m.wallExcursion_mm.top, 3)}/${f2(m.outerWallExcursion_mm.top, 3)}${m.topFree ? ` (one dip; beyond it ${f2(m.topSingleExcursion_mm.inner, 3)}/${f2(m.topSingleExcursion_mm.outer, 3)})` : ''} brick ${f2(m.wallExcursion_mm.brickSide, 3)}/${f2(m.outerWallExcursion_mm.brickSide, 3)} room ${f2(m.wallExcursion_mm.roomSide, 3)}/${f2(m.outerWallExcursion_mm.roomSide, 3)} floor ${f2(m.wallExcursion_mm.floor, 3)}/${f2(m.outerWallExcursion_mm.floor, 3)} mm;` +
    ` dense z-slices inner ${f2(Math.max(...Object.values(D.excZ)), 3)} outer ${f2(Math.max(...Object.values(D.excZO)), 3)} mm\n` +
    `        walls: ${lin}\n        design: ${d.tf ? `centre [${f2(d.c0, 3)}, ${f2(d.c1, 3)}] ramps ${f2(d.r1c, 3)}/${f2(d.r2c, 3)}, depth from ${f2(d.y0, 3)}` : `y0 ${f2(d.y0, 3)}`} x ramps ${f2(d.r1x, 3)}/${f2(d.r2x, 3)} y ramps ${f2(d.r1y, 3)}/${f2(d.r2y, 3)} rho ${d.rhoUsed} outer pair exact: ${d.outerExactX > 0.5 ? 'x' : 'y'} (${d.evals} trial designs, ${f2(r.ms, 1)} ms)`);
}

const randIdx = process.argv.indexOf('--random');
if (randIdx > 0) {   // off-grid spot checks: random route, Lb in [0.18, 0.40], gap in [12, 60] mm
  const N = +process.argv[randIdx + 1] || 20; let s = 987654321; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  let nOk = 0, bad = 0;
  console.log(`\nrandom off-grid cases (${N}):`);
  for (let i = 0; i < N; i++) {
    const route = ROUTES[Math.floor(rnd() * 3)], Lb = +(0.18 + 0.22 * rnd()).toFixed(4), gap = +(0.012 + 0.048 * rnd()).toFixed(4), topFree = i % 2 === 1, p = params(route, Lb, gap, { topFree });
    const M = slotTransitionModel(p), D = M.at ? dense(M, p) : null;
    const good = M.ok ? D.ok : !D || !D.hardOK; if (M.ok) nOk++; if (!good) { bad++; allGood = false; }
    console.log(`  ${route.padEnd(7)} Lb ${Lb.toFixed(4)} gap ${(gap * 1000).toFixed(1)}${topFree ? (M.metrics?.topFree ? ' free' : ' f->s') : ' v2  '}: ${M.ok ? 'ok ' : 'NO '} R/D ${f2(M.metrics?.minRoverD)} bend ${f2(M.metrics?.bendLoss, 3)} give-back ${f2(D?.excMax, 3)} mm  ${good ? (M.ok ? 'pass' : 'ok:false agrees') : 'FAIL ' + (D?.fails || []).join('; ')}${M.ok ? '' : '  why: ' + M.why}`);
  }
  console.log(`  ${nOk}/${N} ok:true, ${bad} disagreements`);
}

if (process.argv.includes('--compare')) {
  const v1src = fs.readFileSync(new URL('./model.v1.js', import.meta.url), 'utf8');
  const v1 = new Function(v1src + '\nreturn slotTransitionModel;')();
  console.log('\nv1 (same cases, same slots) against v2: minRoverD / bendLoss / frictionLoss, and v1 give-back (top / brick-side, mm)');
  for (const route of ROUTES) {
    console.log(route);
    for (const Lb of LBS) {
      let line = `  ${Lb.toFixed(3)}`;
      for (const gap of GAPS) {
        const M1 = v1(params(route, Lb, gap)), r2 = find(route, Lb, gap, false);
        const a = M1.metrics, b = r2?.m;
        line += `  | ${M1.ok ? '' : 'x'}${f2(a.minRoverD)}/${f2(a.bendLoss, 3)}/${f2(a.frictionLoss, 3)} (${f2(a.wallExcursion_mm.top, 0)}/${f2(a.wallExcursion_mm.brickSide, 0)}) -> ${r2?.ok ? '' : 'x'}${b ? `${f2(b.minRoverD)}/${f2(b.bendLoss, 3)}/${f2(b.frictionLoss, 3)}` : '-'}`;
      }
      console.log(line);
    }
  }
}

console.log(`\n${nOK} of ${nCases} cases ok:true; every ok:true design passes the dense check and every ok:false agrees with it: ${allGood}; defaults feasible: ${defaultsOK}`);
console.log(`timings: cold first call ${f2(coldMs, 1)} ms (top-free ${f2(coldMsTF, 1)} ms); defaults warm <= ${f2(ms.v2.def, 1)} ms (top-free ${f2(ms.tf.def, 1)} ms); worst warm ${f2(ms.v2.max, 1)} ms (top-free ${f2(ms.tf.max, 1)} ms) over ${rows.length} models (Node ${process.version})`);
if (!allGood || !defaultsOK) process.exit(1);
