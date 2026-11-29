// Test harness for model.js (v2, walls first). Loads it as plain script text (as the main build concatenates it), sweeps
// routes x Lb x gap, and validates every model independently on dense rings, in world coordinates:
//   ends exact; closed form vs numeric derivatives; C2 with zero end curvature; frame; u = arc length; sections never cross;
//   the four wall extremes of the INNER bore and of the OUTER surface monotone along the run, both per section (in u)
//   and in true z-slices of the swept surfaces; a, b, n, area monotone; floor falls; brick / ceiling / zF0 / flange
//   clearances; >= 4 mm inside every bend; wall straightness within the design cap.
// The outlet stays at the post (zF0 = 3.078): for each Lb the pipe-stop shoulder is zT = 3.078 - Lb.
// Usage: node test.mjs [--compare] [--quick] [--random N]   (--compare also runs model.v1.js on the same cases with the new
// slot; --random N adds N off-grid cases through the same dense check)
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

const QUICK = process.argv.includes('--quick');
const BASE = { W: 1.608, H: 2.665, zv: 0.42, fall: Math.tan(Math.PI / 180), slot: { xc: 1.571, yc: 2.473, a: 0.0225, b: 0.1175, n: 10 } };
const SLEEVE = { x0: 1.544, x1: 1.598, y0: 2.351, y1: 2.595, z0: 3.084, xc: 1.571, yc: 2.473 };
const DEFAULT_GAP = { pvc: 0.016, pvc100: 0.028, flex: 0.012 };
const PIPE = { pvc: { r: 0.08, sock: true }, pvc100: { r: 0.055, sock: true }, flex: { r: 0.1, sock: false } };
const ROUTES = ['pvc', 'pvc100', 'flex'], LBS = [0.18, 0.22, 0.274, 0.30, 0.40], GAPS = [0.012, 0.016, 0.024, 0.028, 0.040, 0.060];
const params = (route, Lb, gap, extra = {}) => ({ ...BASE, route, Lb, gap, zT: +(3.078 - Lb).toFixed(6), ...extra });
const TOL_WALL = 0.05;   // mm: the most any wall may give back (the user's rule)

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => Math.hypot(a[0], a[1], a[2]);
const seKr = (n) => { // area factor by direct integration (independent of the model's gamma functions)
  let s = 0; const N = 4000; for (let i = 0; i < N; i++) { const x = (i + 0.5) / N; s += Math.pow(1 - Math.pow(x, n), 1 / n); } return (4 * s) / N;
};
// largest give-back of a sequence after any extreme it has reached, in the direction its two ends define (mm)
const giveBack = (w) => { const sg = Math.sign(w[w.length - 1] - w[0]) || 1; let ext = w[0], e = 0; for (const x of w) { if (sg > 0) { ext = Math.max(ext, x); e = Math.max(e, ext - x); } else { ext = Math.min(ext, x); e = Math.max(e, x - ext); } } return e * 1000; };
// extreme of a closed sampled curve in a coordinate (comp) and sign, refined by a parabola through the best sample
const extreme = (pts, comp, sg) => {
  const N = pts.length; let bi = 0; for (let k = 1; k < N; k++) if (sg * pts[k][comp] > sg * pts[bi][comp]) bi = k;
  const y0 = sg * pts[(bi - 1 + N) % N][comp], y1 = sg * pts[bi][comp], y2 = sg * pts[(bi + 1) % N][comp], den = y0 - 2 * y1 + y2;
  return sg * (den < 0 ? y1 - ((y2 - y0) * (y2 - y0)) / (8 * den) : y1);
};

// ---- independent dense validation of one model ----
function dense(M, p, NS = QUICK ? 300 : 600, NP = QUICK ? 128 : 192) {
  const fails = [], out = { fails };
  const W = p.W, H = p.H, zF0 = p.zT + p.Lb, A0 = M.metrics.areaIn / 1e6, A1 = M.metrics.areaOut / 1e6;
  const fall = p.fall, c0 = 1 / Math.hypot(1, fall), T0 = [0, -fall * c0, c0];
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity, minIn = Infinity, minRD = Infinity, sepOK = true, polyErr = 0, orthoErr = 0, hdx = 0;
  let monoA = true, monoB = true, monoN = true, monoArea = true, prev = null;
  const WU = { top: [], floor: [], brick: [], room: [], topO: [], floorO: [], brickO: [], roomO: [] };
  const RI = [], RO = [];
  for (let i = 0; i <= NS; i++) {
    const u = i / NS, q = M.at(u), inner = M.ring(u, NP, false, Math.PI / 2), outer = M.ring(u, NP, true, Math.PI / 2);
    RI.push(inner); RO.push(outer);
    // walls per section, from the sampled rings (inner and outer)
    WU.top.push(extreme(inner, 1, 1)); WU.floor.push(extreme(inner, 1, -1)); WU.brick.push(extreme(inner, 0, 1)); WU.room.push(extreme(inner, 0, -1));
    WU.topO.push(extreme(outer, 1, 1)); WU.floorO.push(extreme(outer, 1, -1)); WU.brickO.push(extreme(outer, 0, 1)); WU.roomO.push(extreme(outer, 0, -1));
    maxX = Math.max(maxX, WU.brickO[i]); maxY = Math.max(maxY, WU.topO[i]); for (const P of outer) maxZ = Math.max(maxZ, P[2]);
    // frame: orthonormal, Hd = T x Wd, long axis parallel to the brick plane (Hd.x = 0)
    orthoErr = Math.max(orthoErr, Math.abs(dot(q.T, q.T) - 1), Math.abs(dot(q.Wd, q.Wd) - 1), Math.abs(dot(q.T, q.Wd)), norm(sub(cross(q.T, q.Wd), q.Hd)));
    hdx = Math.max(hdx, Math.abs(q.Hd[0]));
    // bend: inside clearance (outer ring) and R/D (inner ring) in the principal normal direction
    const ka = norm(q.K);
    if (ka > 1e-9) {
      const N = q.K.map((k) => k / ka), R = 1 / ka;
      const hOut = Math.max(...outer.map((P) => dot(sub(P, q.C), N))), hIn = Math.max(...inner.map((P) => dot(sub(P, q.C), N)));
      minIn = Math.min(minIn, R - hOut); minRD = Math.min(minRD, R / (2 * hIn));
    }
    // section area from the sampled polygon (shoelace in the section plane) and the monotone schedules
    let A = 0; for (let k = 0; k < NP; k++) { const a = inner[k], b = inner[(k + 1) % NP]; const pa = sub(a, q.C), pb = sub(b, q.C); A += dot(pa, q.Wd) * dot(pb, q.Hd) - dot(pa, q.Hd) * dot(pb, q.Wd); } A /= 2;
    const Aexact = seKr(q.n) * q.a * q.b;
    polyErr = Math.max(polyErr, Math.abs(A - Aexact) / Aexact);
    if (prev) {
      if ((q.a - prev.a) * Math.sign(p.slot.a - M.at(0).a) < -1e-12) monoA = false;
      if ((q.b - prev.b) * Math.sign(p.slot.b - M.at(0).b) < -1e-12) monoB = false;
      if ((q.n - prev.n) * Math.sign(p.slot.n - 2) < -1e-12) monoN = false;
      if ((Aexact - prev.A) * Math.sign(A1 - A0) < -1e-12 * Aexact) monoArea = false;
      // consecutive sections must not intersect: every point of each ring strictly on its own side of the other's plane
      for (const [ra, rb] of [[prev.inner, inner], [prev.outer, outer]]) {
        for (const P of rb) if (dot(sub(P, prev.C), prev.T) <= 0) sepOK = false;
        for (const P of ra) if (dot(sub(P, q.C), q.T) >= 0) sepOK = false;
      }
    }
    prev = { a: q.a, b: q.b, n: q.n, A: Aexact, C: q.C, T: q.T, inner, outer };
  }
  if (polyErr > 0.01) fails.push(`polygon area off by ${(100 * polyErr).toFixed(2)} %`);
  if (orthoErr > 1e-12) fails.push(`frame not orthonormal (${orthoErr.toExponential(1)})`);
  if (hdx > 1e-12) fails.push(`Hd has an x-component (${hdx.toExponential(1)})`);
  // walls in z-slices of the swept surfaces: along each phi-line, interpolate the crossing of every slice plane
  const zSlices = (R) => {
    const NK = R[0].length, zlo = Math.max(...R[0].map((P) => P[2])), zhi = Math.min(...R[R.length - 1].map((P) => P[2])), NZ = NS;
    const res = { top: [], floor: [], brick: [], room: [] }, ptr = new Int32Array(NK);
    for (let j = 0; j <= NZ; j++) {
      const z = zlo + ((zhi - zlo) * j) / NZ, pts = [];
      for (let k = 0; k < NK; k++) {
        let i = ptr[k]; while (i < R.length - 2 && R[i + 1][k][2] < z) i++; ptr[k] = i;
        const A = R[i][k], B = R[i + 1][k], t = Math.min(1, Math.max(0, (z - A[2]) / (B[2] - A[2])));
        pts.push([A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1]), z]);
      }
      res.top.push(extreme(pts, 1, 1)); res.floor.push(extreme(pts, 1, -1)); res.brick.push(extreme(pts, 0, 1)); res.room.push(extreme(pts, 0, -1));
    }
    return res;
  };
  const ZI = zSlices(RI), ZO = zSlices(RO);
  out.excU = { top: giveBack(WU.top), floor: giveBack(WU.floor), brickSide: giveBack(WU.brick), roomSide: giveBack(WU.room) };
  out.excUO = { top: giveBack(WU.topO), floor: giveBack(WU.floorO), brickSide: giveBack(WU.brickO), roomSide: giveBack(WU.roomO) };
  out.excZ = { top: giveBack(ZI.top), floor: giveBack(ZI.floor), brickSide: giveBack(ZI.brick), roomSide: giveBack(ZI.room) };
  out.excZO = { top: giveBack(ZO.top), floor: giveBack(ZO.floor), brickSide: giveBack(ZO.brick), roomSide: giveBack(ZO.room) };
  out.excMax = Math.max(...[out.excU, out.excUO, out.excZ, out.excZO].flatMap((e) => Object.values(e)));
  if (out.excMax > TOL_WALL) fails.push(`a wall gives back ${out.excMax.toFixed(3)} mm (limit ${TOL_WALL})`);
  // floor falls (inner floor in u and in z-slices), tolerance 1e-9 m against sampling
  const rises = (w) => { let r = 0; for (let i = 1; i < w.length; i++) r = Math.max(r, w[i] - w[i - 1]); return r; };
  out.floorRise_mm = Math.max(rises(WU.floor), rises(ZI.floor)) * 1000;
  // wall straightness: peak rate (per unit run) over mean rate, from the per-section walls against z of the centre
  const zc = Array.from({ length: NS + 1 }, (_, i) => M.at(i / NS).C[2]);
  const lin = (w) => { const dw = w[NS] - w[0]; if (Math.abs(dw) < 0.003) return null; let pk = 0; for (let i = 1; i <= NS; i++) pk = Math.max(pk, Math.abs((w[i] - w[i - 1]) / (zc[i] - zc[i - 1]))); return pk / Math.abs(dw / (zc[NS] - zc[0])); };
  out.peakRate = { top: lin(WU.top), floor: lin(WU.floor), brickSide: lin(WU.brick), roomSide: lin(WU.room) };
  // exact ends
  const q0 = M.at(0), q1 = M.at(1), d = M.design, eq = (a, b) => a.every((x, k) => x === b[k]);
  if (!eq(q1.C, [p.slot.xc, p.slot.yc, zF0]) || !eq(q1.T, [0, 0, 1]) || !eq(q1.Wd, [1, 0, 0]) || !eq(q1.Hd, [0, 1, 0]) || q1.a !== p.slot.a || q1.b !== p.slot.b || q1.n !== p.slot.n) fails.push('outlet section not exact');
  if (norm(sub(q0.C, d.C0)) > 1e-15 || norm(sub(q0.T, T0)) > 1e-15 || !eq(q0.Wd, [1, 0, 0]) || norm(sub(q0.Hd, [0, T0[2], -T0[1]])) > 1e-15 || q0.n !== 2 || q0.a !== q0.b) fails.push('inlet section not exact');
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
  out.zOver_mm = (maxZ - zF0) * 1000; out.mono = monoA && monoB && monoN && monoArea; out.monoDetail = { a: monoA, b: monoB, n: monoN, area: monoArea };
  const hard = [];
  if (minIn < 0.004) hard.push(`inside ${(minIn * 1000).toFixed(2)} mm`);
  if (out.brick_mm > 1e-6) hard.push('brick'); if (out.ceil_mm > 1e-6) hard.push('ceiling'); if (out.zOver_mm > 1e-6) hard.push('past zF0');
  if (out.floorRise_mm > 1e-6) hard.push(`floor rises ${out.floorRise_mm.toFixed(4)} mm`);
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
for (let i = 0; i < 3; i++) for (const r of ROUTES) slotTransitionModel(params(r, 0.274, DEFAULT_GAP[r]));

const rows = [];
let allGood = true, defaultsOK = true, maxMs = 0, maxMsDefault = 0, nOK = 0, nCases = 0;
console.log('route   Lb    gap   ok  inside  R/D(model/dense) bend   fric   give-back mm (u in / u out / z in / z out)  roll  rho  ms   check');
for (const route of ROUTES) for (const Lb of (QUICK ? [0.22, 0.274, 0.40] : LBS)) for (const gap of [...new Set([...(QUICK ? [0.012, 0.028, 0.060] : GAPS), DEFAULT_GAP[route]])].sort()) {
  const p = params(route, Lb, gap);
  t = performance.now(); const M = slotTransitionModel(p); const ms = performance.now() - t; maxMs = Math.max(maxMs, ms);
  const isDefault = Lb === 0.274 && gap === DEFAULT_GAP[route];
  if (isDefault) maxMsDefault = Math.max(maxMsDefault, ms);
  nCases++;
  let D = null, verdict;
  if (M.at) D = dense(M, p);
  if (M.ok) { nOK++; verdict = D.ok ? 'pass' : 'FAIL ' + D.fails.join('; '); if (!D.ok) allGood = false; }
  else { const agrees = !D || !D.hardOK; verdict = agrees ? 'ok:false agrees' : 'ok:false but the dense check passes'; if (!agrees) allGood = false; }
  if (isDefault && !M.ok) defaultsOK = false;
  const m = M.metrics || {}, ex = D ? [D.excU, D.excUO, D.excZ, D.excZO].map((e) => f2(Math.max(...Object.values(e)), 3)).join('/') : '-';
  console.log(`${route.padEnd(7)} ${Lb.toFixed(3)} ${gap.toFixed(3)} ${M.ok ? 'yes' : 'NO '} ${pad(f2(m.minInside_mm, 1), 6)}  ${pad(f2(m.minRoverD), 5)} /${pad(f2(D?.minRD), 5)}    ${pad(f2(m.bendLoss, 3), 6)} ${pad(f2(m.frictionLoss, 3), 6)}  ${ex.padEnd(27)}  ${pad(f2(D?.maxRollDeg, 1), 4)}  ${f2(M.design?.rhoUsed, 1)} ${pad(f2(ms, 1), 5)} ${verdict}${isDefault ? '  <- default' : ''}${M.ok ? '' : '  why: ' + M.why}`);
  rows.push({ route, Lb, gap, ok: M.ok, m, D, ms, M });
}

const table = (title, cell) => {
  console.log(`\n${title}  (rows Lb, columns gap mm ${GAPS.map((g) => g * 1000).join(' ')}; x = ok:false)`);
  for (const route of ROUTES) { console.log(route); for (const Lb of LBS) { const line = GAPS.map((g) => { const r = rows.find((x) => x.route === route && x.Lb === Lb && x.gap === g); return r ? (r.ok ? cell(r) : 'x') : ' '; }); console.log(`  ${Lb.toFixed(3)} ` + line.map((s) => pad(s, 7)).join('')); } }
};
if (!QUICK) {
  table('min R/D', (r) => f2(r.m.minRoverD));
  table('min R/D of the main bends (the 1 deg levelling bend at the joint excluded)', (r) => f2(r.m.minRoverDMainBends));
  table('bend loss (slot dynamic pressures)', (r) => f2(r.m.bendLoss, 3));
  table('friction loss (slot dynamic pressures)', (r) => f2(r.m.frictionLoss, 3));
}

console.log('\ndefaults (Lb = 0.274, default gap):');
for (const route of ROUTES) {
  const r = rows.find((x) => x.route === route && x.Lb === 0.274 && x.gap === DEFAULT_GAP[route]), m = r.m, d = r.M.design, D = r.D;
  const lin = Object.entries(m.wallLinearity).map(([k, v]) => `${k} ${f2(v.travel_mm, 1)} mm${v.peakRate ? ` x${f2(v.peakRate)} / ${f2(v.chordDev_pct, 0)}%` : ''}`).join(', ');
  console.log(`${route.padEnd(7)} ok=${r.ok} gap ${r.gap * 1000} L=${f2(m.length_mm, 1)} mm  area ${f2(m.areaIn, 0)} -> ${f2(m.areaOut, 0)} mm2  minInside ${f2(m.minInside_mm, 1)} mm  minR/D ${f2(m.minRoverD, 3)} (at u=${f2(m.uMinRoverD, 2)}; main bends ${f2(m.minRoverDMainBends, 3)})  ` +
    `bend ${f2(m.bendLoss, 3)} friction ${f2(m.frictionLoss, 3)}  turn ${f2(m.turnDeg, 1)} deg  roll ${f2(D.maxRollDeg, 1)} deg  wall ${f2(m.wallThickness_mm.min, 2)}-${f2(m.wallThickness_mm.max, 2)} mm\n` +
    `        give-back (model, inner/outer) top ${f2(m.wallExcursion_mm.top, 3)}/${f2(m.outerWallExcursion_mm.top, 3)} brick ${f2(m.wallExcursion_mm.brickSide, 3)}/${f2(m.outerWallExcursion_mm.brickSide, 3)} room ${f2(m.wallExcursion_mm.roomSide, 3)}/${f2(m.outerWallExcursion_mm.roomSide, 3)} floor ${f2(m.wallExcursion_mm.floor, 3)}/${f2(m.outerWallExcursion_mm.floor, 3)} mm;` +
    ` dense z-slices inner ${f2(Math.max(...Object.values(D.excZ)), 3)} outer ${f2(Math.max(...Object.values(D.excZO)), 3)} mm\n` +
    `        walls: ${lin}\n        design: y0 ${f2(d.y0, 3)} x ramps ${f2(d.r1x, 3)}/${f2(d.r2x, 3)} y ramps ${f2(d.r1y, 3)}/${f2(d.r2y, 3)} rho ${d.rhoUsed} outer pair exact: ${d.outerExactX > 0.5 ? 'x' : 'y'} (${d.evals} trial designs, ${f2(r.ms, 1)} ms)`);
}

const randIdx = process.argv.indexOf('--random');
if (randIdx > 0) {   // off-grid spot checks: random route, Lb in [0.18, 0.40], gap in [12, 60] mm
  const N = +process.argv[randIdx + 1] || 20; let s = 987654321; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  let nOk = 0, bad = 0;
  console.log(`\nrandom off-grid cases (${N}):`);
  for (let i = 0; i < N; i++) {
    const route = ROUTES[Math.floor(rnd() * 3)], Lb = +(0.18 + 0.22 * rnd()).toFixed(4), gap = +(0.012 + 0.048 * rnd()).toFixed(4), p = params(route, Lb, gap);
    const M = slotTransitionModel(p), D = M.at ? dense(M, p) : null;
    const good = M.ok ? D.ok : !D || !D.hardOK; if (M.ok) nOk++; if (!good) { bad++; allGood = false; }
    console.log(`  ${route.padEnd(7)} Lb ${Lb.toFixed(4)} gap ${(gap * 1000).toFixed(1)}: ${M.ok ? 'ok ' : 'NO '} R/D ${f2(M.metrics?.minRoverD)} bend ${f2(M.metrics?.bendLoss, 3)} give-back ${f2(D?.excMax, 3)} mm  ${good ? (M.ok ? 'pass' : 'ok:false agrees') : 'FAIL ' + (D?.fails || []).join('; ')}${M.ok ? '' : '  why: ' + M.why}`);
  }
  console.log(`  ${nOk}/${N} ok:true, ${bad} disagreements`);
}

if (process.argv.includes('--compare')) {
  const v1src = fs.readFileSync(new URL('./model.v1.js', import.meta.url), 'utf8');
  const v1 = new Function(v1src + '\nreturn slotTransitionModel;')();
  console.log('\nv1 (same cases, same 2 mm-wall slot 45 x 235) against v2: minRoverD / bendLoss / frictionLoss, and v1 give-back (top / brick-side, mm)');
  for (const route of ROUTES) {
    console.log(route);
    for (const Lb of LBS) {
      let line = `  ${Lb.toFixed(3)}`;
      for (const gap of GAPS) {
        const M1 = v1(params(route, Lb, gap)), r2 = rows.find((x) => x.route === route && x.Lb === Lb && x.gap === gap);
        const a = M1.metrics, b = r2?.m;
        line += `  | ${M1.ok ? '' : 'x'}${f2(a.minRoverD)}/${f2(a.bendLoss, 3)}/${f2(a.frictionLoss, 3)} (${f2(a.wallExcursion_mm.top, 0)}/${f2(a.wallExcursion_mm.brickSide, 0)}) -> ${r2?.ok ? '' : 'x'}${b ? `${f2(b.minRoverD)}/${f2(b.bendLoss, 3)}/${f2(b.frictionLoss, 3)}` : '-'}`;
      }
      console.log(line);
    }
  }
}

console.log(`\n${nOK} of ${nCases} cases ok:true; every ok:true design passes the dense check and every ok:false agrees with it: ${allGood}; defaults feasible: ${defaultsOK}`);
console.log(`timings: cold first call ${f2(coldMs, 1)} ms, defaults warm <= ${f2(maxMsDefault, 1)} ms, worst warm ${f2(maxMs, 1)} ms over ${rows.length} models (Node ${process.version})`);
if (!allGood || !defaultsOK) process.exit(1);
