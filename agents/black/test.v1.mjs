// Test harness for model.js: loads it as plain script text (as the main build concatenates it), sweeps
// routes x Lb x gap, and validates every model independently on dense rings (400 stations x 128 points).
// The outlet stays at the post (zF0 = 3.078): for each Lb the pipe-stop shoulder is zT = 3.078 - Lb.
// Usage: node test.mjs [--rd]   (--rd also runs the 'maximise min R/D' objective for comparison)
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('./model.js', import.meta.url), 'utf8');
// 1) as the main build uses it: plain script text in the page's realm
const slotTransitionModel = new Function(src + '\nreturn slotTransitionModel;')();
// 2) in a bare vm context: proves the file needs nothing but the language built-ins and defines only bs_* + slotTransitionModel
const ctx = vm.createContext({});
vm.runInContext(src, ctx, { filename: 'model.js' });
const defined = vm.runInContext('Object.getOwnPropertyNames(globalThis)', ctx).filter((k) => !(k in globalThis) || k.startsWith('bs_') || k === 'slotTransitionModel');
const strays = defined.filter((k) => !k.startsWith('bs_') && k !== 'slotTransitionModel');
if (strays.length) { console.log('model.js defines unprefixed globals:', strays); process.exit(1); }
if (!vm.runInContext("slotTransitionModel({ route: 'pvc' }).ok", ctx)) { console.log('model.js fails in a bare context'); process.exit(1); }

const BASE = { W: 1.608, H: 2.665, zv: 0.42, fall: Math.tan(Math.PI / 180), slot: { xc: 1.571, yc: 2.473, a: 0.0215, b: 0.1165, n: 10 } };
const DEFAULT_GAP = { pvc: 0.024, pvc100: 0.034, flex: 0.012 };
const ROUTES = ['pvc', 'pvc100', 'flex'], LBS = [0.18, 0.22, 0.274, 0.32, 0.40], GAPS = [0.012, 0.024, 0.040];
const params = (route, Lb, gap, extra = {}) => ({ ...BASE, route, Lb, gap, zT: +(3.078 - Lb).toFixed(6), ...extra });

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const seKr = (n) => { // area factor by direct integration (independent of the model's Lanczos gamma)
  let s = 0; const N = 4000; for (let i = 0; i < N; i++) { const x = (i + 0.5) / N; s += Math.pow(1 - Math.pow(x, n), 1 / n); } return 4 * s / N;
};

// independent dense validation of one model
function dense(M, p, NS = 400, NP = 128) {
  const W = p.W, H = p.H, zF0 = p.zT + p.Lb, out = { fails: [] };
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity, minIn = Infinity, minRD = Infinity, prevFloor = Infinity, floorRise = 0;
  let prevA = null, monoA = true, monoB = true, monoN = true, monoArea = true, prev = null, sepOK = true;
  const A0 = M.metrics.areaIn / 1e6, A1 = M.metrics.areaOut / 1e6;
  for (let i = 0; i <= NS; i++) {
    const u = i / NS, q = M.at(u), inner = M.ring(u, NP, false, 0), outer = M.ring(u, NP, true, 0);
    for (const P of outer) { maxX = Math.max(maxX, P[0]); maxY = Math.max(maxY, P[1]); maxZ = Math.max(maxZ, P[2]); }
    const floor = Math.min(...inner.map((P) => P[1]));
    if (floor > prevFloor + 1e-9) floorRise = Math.max(floorRise, floor - prevFloor);
    prevFloor = floor;
    // frame sanity: orthonormal, Hd = T x Wd
    const c = [q.T[1] * q.Wd[2] - q.T[2] * q.Wd[1], q.T[2] * q.Wd[0] - q.T[0] * q.Wd[2], q.T[0] * q.Wd[1] - q.T[1] * q.Wd[0]];
    if (Math.abs(dot(q.T, q.T) - 1) > 1e-12 || Math.abs(dot(q.Wd, q.Wd) - 1) > 1e-12 || Math.abs(dot(q.T, q.Wd)) > 1e-12 || Math.hypot(...sub(c, q.Hd)) > 1e-12) out.fails.push(`frame not orthonormal at u=${u}`);
    // bend: inside clearance and R/D from the sampled rings
    const ka = Math.hypot(...q.K);
    if (ka > 1e-9) {
      const N = q.K.map((k) => k / ka), R = 1 / ka;
      const hOut = Math.max(...outer.map((P) => dot(sub(P, q.C), N))), hIn = Math.max(...inner.map((P) => dot(sub(P, q.C), N)));
      minIn = Math.min(minIn, R - hOut); minRD = Math.min(minRD, R / (2 * hIn));
    }
    // section area from the sampled polygon (shoelace in the section plane) and the monotone schedules
    const pts2 = inner.map((P) => [dot(sub(P, q.C), q.Wd), dot(sub(P, q.C), q.Hd)]);
    let A = 0; for (let k = 0; k < NP; k++) { const a = pts2[k], b = pts2[(k + 1) % NP]; A += a[0] * b[1] - a[1] * b[0]; } A /= 2;
    const Aexact = seKr(q.n) * q.a * q.b;
    if (prevA) {
      if ((q.a - prevA.a) * Math.sign(p.slot.a - prevA.a0) < -1e-12) monoA = false;
      if ((q.b - prevA.b) * Math.sign(p.slot.b - prevA.b0) < -1e-12) monoB = false;
      if ((q.n - prevA.n) * Math.sign(p.slot.n - 2) < -1e-12) monoN = false;
      if ((Aexact - prevA.A) * Math.sign(A1 - A0) < -1e-12 * Aexact) monoArea = false;
    }
    prevA = { a: q.a, b: q.b, n: q.n, A: Aexact, a0: prevA ? prevA.a0 : q.a, b0: prevA ? prevA.b0 : q.b };
    if (Math.abs(A - Aexact) / Aexact > 0.01) out.fails.push(`polygon area off by ${(100 * (A - Aexact) / Aexact).toFixed(2)} % at u=${u}`);
    // consecutive sections must not intersect: every point of each ring strictly on its own side of the other's plane
    if (prev) {
      for (const [ra, rb] of [[prev.inner, inner], [prev.outer, outer]]) {
        for (const P of rb) if (dot(sub(P, prev.C), prev.T) <= 0) sepOK = false;
        for (const P of ra) if (dot(sub(P, q.C), q.T) >= 0) sepOK = false;
      }
    }
    prev = { C: q.C, T: q.T, K: q.K, inner, outer };
  }
  // exact landing and zero end curvature
  const q0 = M.at(0), q1 = M.at(1), d = M.design, eq = (a, b) => a.every((x, k) => x === b[k]);
  const T0 = [0, -p.fall / Math.hypot(p.fall, 1), 1 / Math.hypot(p.fall, 1)];
  if (!eq(q1.C, [p.slot.xc, p.slot.yc, zF0]) || !eq(q1.T, [0, 0, 1]) || !eq(q1.Wd, [1, 0, 0]) || !eq(q1.Hd, [0, 1, 0])) out.fails.push('outlet frame not exact');
  if (Math.hypot(...sub(q0.C, d.C0)) > 1e-15 || Math.hypot(...sub(q0.T, T0)) > 1e-15 || !eq(q0.Wd, [1, 0, 0]) || Math.hypot(...sub(q0.Hd, [0, T0[2], -T0[1]])) > 1e-15) out.fails.push('inlet frame not exact');
  // just inside the ends the path must already be continuous with them (C1 within 1e-6 at u = 1e-6) and nearly straight
  for (const u of [1e-6, 1 - 1e-6]) { const q = M.at(u), qe = M.at(Math.round(u)); if (Math.hypot(...sub(q.T, qe.T)) > 1e-6 || Math.hypot(...q.K) > 1e-3) out.fails.push(`not C2 at the end u=${u}`); }
  // curvature continuity by refinement: halving ds must halve the largest step of the curvature vector
  // between neighbouring stations (a jump would not shrink)
  const maxStep = (n) => { let mx = 0, pk = M.at(0).K; for (let i = 1; i <= n; i++) { const k = M.at(i / n).K; mx = Math.max(mx, Math.hypot(...sub(k, pk))); pk = k; } return mx; };
  const s1 = maxStep(1000), s2 = maxStep(2000);
  out.kStepRatio = s2 / s1;
  if (s2 > 0.6 * s1 + 1e-9) out.fails.push(`curvature not continuous (step ratio ${(s2 / s1).toFixed(2)} on refinement)`);
  if (!sepOK) out.fails.push('consecutive sections intersect');
  // u is the arc-length fraction: 2000 equal steps in u must be 2000 equal chords summing to L
  { let sum = 0, worst = 0, pc = M.at(0).C; const h = M.L / 2000;
    for (let i = 1; i <= 2000; i++) { const c = M.at(i / 2000).C, d = Math.hypot(...sub(c, pc)); sum += d; worst = Math.max(worst, Math.abs(d - h) / h); pc = c; }
    out.arcErr = worst; if (Math.abs(sum - M.L) / M.L > 1e-6 || worst > 1e-4) out.fails.push(`u is not arc length (chord error ${worst.toExponential(1)})`); }
  out.minInside_mm = minIn * 1000; out.minRD = minRD; out.brick_mm = (maxX - (W - 0.002)) * 1000; out.ceil_mm = (maxY - (H - 0.002)) * 1000;
  out.zOver_mm = (maxZ - zF0) * 1000; out.floorFalls = floorRise === 0; out.mono = monoA && monoB && monoN && monoArea; out.sepOK = sepOK;
  out.ok = minIn >= 0.004 && out.brick_mm <= 1e-6 && out.ceil_mm <= 1e-6 && out.zOver_mm <= 1e-6 && out.floorFalls && out.mono && sepOK && out.fails.length === 0;
  return out;
}

const f2 = (x, n = 2) => (typeof x === 'number' && isFinite(x) ? x.toFixed(n) : String(x));
const pad = (s, n) => String(s).padStart(n);
// warm up the JIT once (the first call in a page is reported separately)
let t = performance.now(); slotTransitionModel(params('pvc', 0.274, 0.024)); const coldMs = performance.now() - t;

const rows = [], worst = {};
let allAgree = true, defaultsOK = true, maxMs = 0;
console.log('route   Lb    gap   ok  inside  R/D(model/dense) mono floor brick  ceil   bendLoss turn  roll  kx     ky     ms   dense');
for (const route of ROUTES) for (const Lb of LBS) for (const gap of [...GAPS, DEFAULT_GAP[route], 0.060].filter((g, i, a) => a.indexOf(g) === i).sort()) {
  const p = params(route, Lb, gap);
  t = performance.now(); const M = slotTransitionModel(p); const ms = performance.now() - t; maxMs = Math.max(maxMs, ms);
  const m = M.metrics, D = dense(M, p);
  const agree = M.ok === D.ok && Math.abs(m.minRoverD - D.minRD) < 0.02 * m.minRoverD;
  if (!agree) allAgree = false;
  const isDefault = Lb === 0.274 && gap === DEFAULT_GAP[route];
  if (isDefault && !M.ok) defaultsOK = false;
  if (GAPS.includes(gap) || gap === 0.060) { const w = (worst[route] ||= {}); w[Lb] = Math.min(w[Lb] ?? Infinity, m.minRoverD); }
  const mono = m.monotoneA && m.monotoneB && m.monotoneN && m.monotoneArea;
  console.log(`${route.padEnd(7)} ${Lb.toFixed(3)} ${gap.toFixed(3)} ${M.ok ? 'yes' : 'NO '} ${pad(f2(m.minInside_mm, 1), 6)}  ${pad(f2(m.minRoverD), 5)} /${pad(f2(D.minRD), 5)}    ${mono ? 'yes ' : 'NO  '} ${m.floorFalls ? 'yes  ' : 'NO   '} ${pad(f2(m.maxXOverBrick_mm, 1), 5)} ${pad(f2(m.maxTopAboveLimit_mm, 1), 6)} ${pad(f2(m.bendLoss, 3), 7)}  ${pad(f2(m.turnDeg, 0), 3)}  ${pad(f2(m.maxRollDeg, 1), 4)} ${pad(f2(M.design.kx, 3), 6)} ${pad(f2(M.design.ky, 3), 6)} ${pad(f2(ms, 1), 5)} ${D.ok === M.ok ? 'agrees' : 'DISAGREES'}${D.fails.length ? ' ' + D.fails.join('; ') : ''}${isDefault ? '  <- default' : ''}${M.ok ? '' : '  why: ' + M.why}`);
  rows.push({ route, Lb, gap, ok: M.ok, m, D, ms, kx: M.design.kx, ky: M.design.ky });
}

console.log('\nworst min R/D over gap in {0.012, 0.024, 0.040, 0.060}, by Lb (zT = 3.078 - Lb):');
console.log('route   ' + LBS.map((l) => pad(l.toFixed(3), 7)).join(''));
for (const route of ROUTES) console.log(route.padEnd(8) + LBS.map((l) => pad(f2(worst[route][l]), 7)).join(''));

console.log('\nmin R/D at the default gap, by Lb:');
for (const route of ROUTES) console.log(route.padEnd(8) + LBS.map((l) => pad(f2(rows.find((x) => x.route === route && x.Lb === l && x.gap === DEFAULT_GAP[route]).m.minRoverD), 7)).join(''));

console.log('\ndefaults (Lb = 0.274, default gap):');
for (const route of ROUTES) {
  const r = rows.find((x) => x.route === route && x.Lb === 0.274 && x.gap === DEFAULT_GAP[route]), m = r.m;
  console.log(`${route.padEnd(7)} ok=${r.ok} kx=${f2(r.kx, 3)} ky=${f2(r.ky, 3)} L=${f2(m.length_mm, 1)} mm  area ${f2(m.areaIn, 0)} -> ${f2(m.areaOut, 0)} mm2  minInside ${f2(m.minInside_mm, 1)} mm  minR/D ${f2(m.minRoverD, 3)} (at u=${f2(m.uMinRoverD, 2)})  ` +
    `offset x ${f2(m.offsetX_mm, 1)} y ${f2(m.offsetY_mm, 1)} mm, floor drop ${f2(m.floorDrop_mm, 1)} mm  brick ${f2(m.maxXOverBrick_mm, 1)} ceil ${f2(m.maxTopAboveLimit_mm, 1)} z ${f2(m.maxZBeyondOutlet_mm, 3)} mm  ` +
    `bend ${f2(m.bendLoss, 3)} friction ${f2(m.frictionLoss, 3)} (slot dynamic pressures)  turn ${f2(m.turnDeg, 1)} deg  roll ${f2(m.maxRollDeg, 1)} deg  ` +
    `cone ${f2(m.minConeHalfAngleDeg, 1)}..${f2(m.maxConeHalfAngleDeg, 1)} deg  walls a ${f2(m.maxWallAngleA_deg, 1)} b ${f2(m.maxWallAngleB_deg, 1)} deg  ` +
    `wall excursions top ${f2(m.wallExcursion_mm.top, 1)} brick-side ${f2(m.wallExcursion_mm.brickSide, 1)} room-side ${f2(m.wallExcursion_mm.roomSide, 1)} floor ${f2(m.wallExcursion_mm.floor, 1)} mm`);
}

if (process.argv.includes('--rd')) {
  console.log("\nobjective comparison at the defaults ('loss' = min bend loss x separation-risk factor (Rt = 1.25), 'rd' = max min R/D, planar = kx = ky = 0):");
  for (const route of ROUTES) for (const [name, extra] of [['loss', {}], ['rd', { objective: 'rd' }], ['planar', { kx: 0, ky: 0 }]]) {
    const M = slotTransitionModel(params(route, 0.274, DEFAULT_GAP[route], extra)), m = M.metrics;
    console.log(`${route.padEnd(7)} ${name.padEnd(7)} ok=${M.ok ? 'y' : 'n'} minR/D ${f2(m.minRoverD, 3)} bendLoss ${f2(m.bendLoss, 4)} turn ${f2(m.turnDeg, 1)} deg roll ${f2(m.maxRollDeg, 1)} kx ${f2(M.design.kx, 3)} ky ${f2(M.design.ky, 3)}`);
  }
}

console.log(`\ntimings: cold first call ${f2(coldMs, 1)} ms, worst warm ${f2(maxMs, 1)} ms over ${rows.length} models (Node ${process.version})`);
console.log(`model ok/false agrees with the dense check everywhere: ${allAgree}; defaults feasible: ${defaultsOK}`);
if (!allAgree || !defaultsOK) process.exit(1);
