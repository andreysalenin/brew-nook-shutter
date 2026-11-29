// Test harness for model.js (the white ceiling shoe). Run: node test.mjs [--tradeoff]
// Loads model.js as a plain script (as it will be concatenated), builds the design over routes × Lz × gap, and
// re-checks every hard constraint INDEPENDENTLY of the model's own metrics, from at(u)/wall(u) only:
// 400 stations × 64 section points (superellipse formula of the brief), plus end conditions, C2 continuity,
// frame orthonormality / twist, monotone a, b, area, and plane-to-plane non-intersection of consecutive sections.
import fs from 'fs';
import vm from 'vm';

const src = fs.readFileSync(new URL('./model.js', import.meta.url), 'utf8');
// run as a classic script in this realm (top-level function declarations become globals, as when concatenated)
vm.runInThisContext(src, { filename: 'model.js' });
const { whiteShoeModel, whiteShoeMinGap, ws_memo } = globalThis;

const base = { W: 1.608, H: 2.665, xv: 1.388, zv: 0.42, fall: 0.017455 };
const ROUTES = { pvc: { riEnd: 0.0768, r: 0.080 }, pvc100: { riEnd: 0.0518, r: 0.055 }, flex: { riEnd: 0.0715, r: 0.100 } };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.hypot(a[0], a[1], a[2]);

// ring of section points: C + Wd·a·sgn(cosφ)|cosφ|^(2/n) + Hd·b·sgn(sinφ)|sinφ|^(2/n)
function ring(q, grow, NP) {
  const out = [];
  for (let k = 0; k < NP; k++) {
    const f = (2 * Math.PI * k) / NP, c = Math.cos(f), s = Math.sin(f), e = 2 / q.n;
    const x = Math.sign(c) * Math.abs(c) ** e * (q.a + grow), y = Math.sign(s) * Math.abs(s) ** e * (q.b + grow);
    out.push([q.C[0] + q.Wd[0] * x + q.Hd[0] * y, q.C[1] + q.Wd[1] * x + q.Hd[1] * y, q.C[2] + q.Wd[2] * x + q.Hd[2] * y]);
  }
  return out;
}

function verify(M, route, Lz, gap) {
  const NS = 400, NP = 64, H = base.H, W = base.W, yFl = H - 0.003, R = ROUTES[route];
  const T1 = (() => { const v = [0, -base.fall, 1], l = len(v); return v.map((x) => x / l); })();
  const C1 = [W - R.r - 0.013, H - gap - R.r - Lz * base.fall, base.zv + Lz];
  const f = { ends: 0, frame: 0, ceil: -Infinity, brick: -Infinity, inside: Infinity, planes: Infinity, floorRise: 0, mono: true, kJump: 0, kErr: 0, twist: 0, TvsC: 0 };
  const Q = [], outer = [], inner = [];
  for (let i = 0; i <= NS; i++) { const q = M.at(i / NS); Q.push(q); outer.push(ring(q, M.wall(i / NS), NP)); inner.push(ring(q, 0, NP)); }
  // end conditions
  const q0 = Q[0], q1 = Q[NS];
  f.ends = Math.max(len(sub(q0.C, [base.xv, yFl, base.zv])), len(sub(q0.T, [0, -1, 0])), len(sub(q1.C, C1)), len(sub(q1.T, T1)),
    Math.abs(q0.a - 0.0715), Math.abs(q0.b - 0.0715), Math.abs(q1.a - R.riEnd), Math.abs(q1.b - R.riEnd), Math.abs(q0.kappa), Math.abs(q1.kappa));
  const L = M.L, ds = L / NS;
  let prevFloor = null, prevLevel = false;
  for (let i = 0; i <= NS; i++) {
    const q = Q[i];
    // frame: orthonormal, Hd = T × Wd
    f.frame = Math.max(f.frame, Math.abs(len(q.T) - 1), Math.abs(len(q.Wd) - 1), Math.abs(dot(q.T, q.Wd)), len(sub(q.Hd, crs(q.T, q.Wd))));
    // ceiling (every outer point except the inlet ring; margin phased in over the first 1.6 mm of drop)
    if (i > 0) { const lim = yFl - Math.min(0.0008, 0.5 * (yFl - q.C[1])); for (const p of outer[i]) f.ceil = Math.max(f.ceil, p[1] - lim); }
    for (const p of outer[i]) f.brick = Math.max(f.brick, p[0] - (W - 0.002));
    // inside radius: 1/κ minus the outer half-extent along the bend normal, measured on the sampled points
    if (q.kappa > 1e-6) {
      const N = q.K.map((v) => v / q.kappa);
      let ext = -Infinity; for (const p of outer[i]) ext = Math.max(ext, dot(sub(p, q.C), N));
      f.inside = Math.min(f.inside, 1 / q.kappa - ext);
    }
    // drainage: floor = lowest inner point; must not rise once the tangent is within 45° of horizontal
    let fl = Infinity; for (const p of inner[i]) fl = Math.min(fl, p[1]);
    if (prevFloor !== null && prevLevel) f.floorRise = Math.max(f.floorRise, fl - prevFloor);
    prevFloor = fl; prevLevel = Math.abs(q.T[1]) <= Math.sin(Math.PI / 4) + 1e-12;
    if (i > 0) {
      const p = Q[i - 1];
      // consecutive outer sections must not intersect: ring i strictly downstream of plane i−1 and vice versa
      for (const pt of outer[i]) f.planes = Math.min(f.planes, dot(sub(pt, p.C), p.T));
      for (const pt of outer[i - 1]) f.planes = Math.min(f.planes, -dot(sub(pt, q.C), q.T));
      // monotone axes
      const dir = Math.sign(R.riEnd - 0.0715);
      const bad = (d) => (dir === 0 ? Math.abs(d) > 1e-12 : d * dir < -1e-12);
      if (bad(q.a - p.a) || bad(q.b - p.b) || bad(q.a * q.b - p.a * p.b)) f.mono = false;
      // C2: curvature continuous (no jumps between 0.8 mm stations) and equal to |dT/ds| by finite differences
      f.kJump = Math.max(f.kJump, Math.abs(q.kappa - p.kappa));
      const kFD = len(sub(q.T, p.T)) / ds, kMid = 0.5 * (q.kappa + p.kappa);
      f.kErr = Math.max(f.kErr, Math.abs(kFD - kMid));
      // the tangent really is dC/ds (chord slope vs the tangent at the mid-station: O(κ²h²/24) ≈ 1e-5)
      const dC = sub(q.C, p.C), Tm = M.at((i - 0.5) / NS).T;
      f.TvsC = Math.max(f.TvsC, len(sub(dC.map((v) => v / ds), Tm)));
      // rotation-minimising: no spin of Wd about T (dWd/ds · Hd = 0)
      const Hm = [0.5 * (q.Hd[0] + p.Hd[0]), 0.5 * (q.Hd[1] + p.Hd[1]), 0.5 * (q.Hd[2] + p.Hd[2])];
      f.twist = Math.max(f.twist, Math.abs(dot(sub(q.Wd, p.Wd), Hm)) / ds);
    }
  }
  const pass = f.ends < 1e-6 && f.frame < 1e-9 && f.ceil <= 1e-7 && f.brick <= 1e-7 && f.inside >= 0.004 - 1e-6 && f.planes > 0 && f.floorRise <= 1e-7 && f.mono && f.kErr < 0.05 && f.TvsC < 1e-4 && f.twist < 1e-3;
  return { pass, f };
}

const fmt = (v, d = 1) => (v === undefined || v === null || Number.isNaN(v) ? '-' : typeof v === 'boolean' ? (v ? 'y' : 'N') : Number(v).toFixed(d));
const rows = [];
let defaultsOK = true;
console.log('route   Lz    gap   | ok  gap_mm  in_mm  R/D   R/D_pl  K_est turn° | monoA B Ar  floor  top_mm  brick_mm | indep: pass in_mm planes_mm  ms');
for (const route of ['pvc', 'pvc100', 'flex']) for (const Lz of [0.16, 0.18, 0.22, 0.30, 0.40]) for (const gap of ['auto', 0.012, 0.024, 0.040]) {
  ws_memo().clear();
  const t0 = performance.now();
  const M = whiteShoeModel({ ...base, route, Lz, gap });
  const ms = performance.now() - t0;
  const m = M.metrics || {};
  const v = M.at ? verify(M, route, Lz, M.gap) : { pass: false, f: {} };
  const isDefault = gap === 'auto' && Lz === 0.22;
  if (isDefault && !(M.ok && v.pass)) defaultsOK = false;
  rows.push({ route, Lz, gap, M, v, ms });
  console.log(`${route.padEnd(7)} ${Lz.toFixed(2)}  ${String(gap).padEnd(5)} | ${fmt(M.ok)}   ${fmt(M.gap * 1000, 0).padStart(4)}  ${fmt(m.minInside_mm).padStart(5)}  ${fmt(m.minRoverD, 3)}  ${fmt(m.minRoverD_plan, 2).padStart(5)}  ${fmt(m.lossK_est, 2)}  ${fmt(m.totalTurnDeg, 0).padStart(4)} |  ${fmt(m.monotoneA)}   ${fmt(m.monotoneB)} ${fmt(m.monotoneArea)}   ${fmt(m.floorFalls).padEnd(4)} ${fmt(m.maxTopAboveLimit_mm).padStart(6)}  ${fmt(m.maxXOverBrick_mm).padStart(6)}   |  ${fmt(v.pass)}   ${fmt(v.f.inside * 1000).padStart(5)}  ${fmt(v.f.planes * 1000, 2).padStart(6)}  ${ms.toFixed(1).padStart(5)}${M.ok ? '' : '  ← ' + M.why}`);
}

// the defaults in detail
console.log('\nDefaults (Lz = 0.22, gap auto):');
for (const route of ['pvc', 'pvc100', 'flex']) {
  const r = rows.find((x) => x.route === route && x.Lz === 0.22 && x.gap === 'auto');
  const m = r.M.metrics, d = r.M.design, f = r.v.f;
  console.log(`  ${route}: ok ${r.M.ok}, gap ${(r.M.gap * 1000).toFixed(0)} mm, L ${(r.M.L * 1000).toFixed(0)} mm, worst R/D ${m.minRoverD.toFixed(3)} (pitch ${m.minRoverD_pitch.toFixed(3)}, plan ${m.minRoverD_plan.toFixed(3)}), inside ${m.minInside_mm.toFixed(1)} mm, ` +
    `area ${m.areaIn.toFixed(0)}→${m.areaOut.toFixed(0)} mm², growth half-angle ${m.maxAreaGrowthHalfAngleDeg.toFixed(1)}°, axis walls +${m.maxAxisGrowthDeg.toFixed(1)}°/−${m.maxAxisShrinkDeg.toFixed(1)}°, max aspect ${m.maxAspect.toFixed(3)}, ` +
    `top ${m.maxTopAboveLimit_mm.toFixed(1)} mm, brick ${m.maxXOverBrick_mm.toFixed(1)} mm, K≈${m.lossK_est.toFixed(2)}, turn ${m.totalTurnDeg.toFixed(0)}°, ψ0 ${d.psi0Deg.toFixed(1)}°, build ${r.ms.toFixed(1)} ms`);
  console.log(`     independent 400×64: ends ${f.ends.toExponential(1)}, frame ${f.frame.toExponential(1)}, ceiling ${(f.ceil * 1000).toFixed(2)} mm, brick ${(f.brick * 1000).toFixed(2)} mm, inside ${(f.inside * 1000).toFixed(2)} mm, ` +
    `plane clearance ${(f.planes * 1000).toFixed(3)} mm, floor rise ${(f.floorRise * 1000).toFixed(4)} mm, κ jump ${f.kJump.toFixed(3)} /m, |κ−|dT/ds|| ${f.kErr.toExponential(1)}, |T−dC/ds| ${f.TvsC.toExponential(1)}, twist ${f.twist.toExponential(1)} rad/m → ${r.v.pass ? 'PASS' : 'FAIL'}`);
}

// timing: warm builds (memo cleared each time) of the defaults
for (const route of ['pvc', 'pvc100', 'flex']) {
  let best = Infinity;
  for (let k = 0; k < 5; k++) { ws_memo().clear(); const t0 = performance.now(); whiteShoeModel({ ...base, route, Lz: 0.22, gap: 'auto' }); best = Math.min(best, performance.now() - t0); }
  const M = whiteShoeModel({ ...base, route, Lz: 0.22, gap: 'auto' });
  const t0 = performance.now(); for (let k = 0; k < 100; k++) M.at(k / 99); const tAt = performance.now() - t0;
  console.log(`timing ${route}: auto build (warm JIT, memo cleared) ${best.toFixed(1)} ms; memo hit ${(() => { const t = performance.now(); whiteShoeModel({ ...base, route, Lz: 0.22, gap: 'auto' }); return (performance.now() - t).toFixed(2); })()} ms; 100 × at(u) ${tAt.toFixed(2)} ms`);
}

// trade-off: gap vs worst R/D (and estimated loss) for Lz = 0.18, 0.22, 0.30
if (process.argv.includes('--tradeoff')) {
  console.log('\nTrade-off (worst R/D | K_est; x = infeasible):');
  const gaps = []; for (let g = 0.012; g <= 0.0601; g += 0.004) gaps.push(+g.toFixed(3));
  console.log('route   Lz   minGap | ' + gaps.map((g) => String(g * 1000).padStart(11)).join(''));
  for (const route of ['pvc', 'pvc100', 'flex']) for (const Lz of [0.18, 0.22, 0.30]) {
    const mg = whiteShoeMinGap(route, Lz, base);
    const cells = gaps.map((gap) => { const M = whiteShoeModel({ ...base, route, Lz, gap }); return M.ok ? `${M.metrics.minRoverD.toFixed(3)}|${M.metrics.lossK_est.toFixed(2)}` : 'x'; });
    console.log(`${route.padEnd(7)} ${Lz.toFixed(2)}  ${String(mg === null ? '-' : mg * 1000).padStart(5)}  | ` + cells.map((c) => c.padStart(11)).join(''));
  }
}

const allIndep = rows.filter((r) => r.M.ok).every((r) => r.v.pass);
console.log(`\n${defaultsOK ? 'OK' : 'FAIL'}: defaults feasible and independently verified; every ok:true design passes the independent checks: ${allIndep ? 'yes' : 'NO'}`);
if (!defaultsOK || !allIndep) process.exit(1);
