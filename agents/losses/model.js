/* =============================================================================================
   EXHAUST LOSS BUDGET: where the pressure goes in the bathroom-exhaust run. Plain JavaScript: no imports/exports,
   no DOM, no THREE; every helper is prefixed xl_. SI units throughout (m, m/s, Pa, m³/s).

   exhaustLossModel(p) applies ONE set of standard correlations to every part of the run, so the parts compare
   fairly. Distributed mechanisms are integrated along each piece's own flow line; concentrated ones are lumps.

   DISTRIBUTED (per metre of flow path, at the local hydraulic diameter Dh = 4A/P and the local mean velocity V = Q/A):
     • friction  dp/ds = f/Dh · ρV²/2, f from Colebrook–White (Newton-solved) on Re = V·Dh/ν and ε/Dh;
                 laminar 64/Re below Re 2300, blended to Colebrook by 4000. Flex: × the LBNL compression factor.
     • bend      dp/ds = q · kRe·B1(R/D)·C1(AR) · κ/(π/2) · S_bend          (Idelchik, Diagram 6-1, smooth bends)
                 κ = |K| (local curvature), R/D = (1/κ)/(2h_N), h_N = the section's half-depth along the curvature
                 direction N (superellipse support function), AR = across-width / depth (Idelchik's a0/b0).
                 B1 = 0.21 (R/D)^-2.5 (R/D < 1), 0.21 (R/D)^-0.5 (R/D ≥ 1);  C1 = Idelchik's aspect factor;
                 kRe = Idelchik's Reynolds factor (Modelica.Fluid.Dissipation fits, blended across R/D 0.55, 0.70);
                 S_bend = A1(δ)/(δ/90°) per identified bend (δ = its total turning), so a whole bend of any angle
                 integrates to Idelchik's A1·B1·C1·kRe while the density still shows WHERE the turning costs.
     • shape     diffusion (A grows):  dp = φ(θ)·d[ρ/2 (V_a − V)²],  φ = min(1.2, 3.2 tan^1.25 θ)    (Idelchik, conical)
                 contraction (A shrinks): dp = g(α)·d[p(A/A_a)·q],  Idelchik's confuser law (Diagram 3-7)
                 θ = local equivalent-cone half-angle (tan θ = |dR_eq/ds|, R_eq = √(A/π)), α = 2θ, A_a, V_a at the
                 start of each monotone stretch (so each stretch integrates to the whole-fitting value).
   LUMPS: the insect mesh (Idelchik Diagram 8-6: ζ = kRe·[1.3(1−f) + (1/f − 1)²] on the approach velocity, kRe on
     the wire Reynolds number), the exit (one dynamic pressure at the outlet plane, × exitAlpha), and any area step
     found between consecutive segments (Borda–Carnot / Idelchik sudden contraction; none in the planner's design).
   exhaustLossDensity(result, seg, u) interpolates the loss density at any u of a segment (to colour the host's rings);
   exhaustLossSegments(exhaustPrints) builds the planner's run as segments from what buildExhaust keeps.
   See DESIGN.md for sources, ranges of validity and the assumptions.
   ============================================================================================= */

const xl_DEF = {
  Q: 0.025, rho: 1.2, nu: 1.5e-5,
  meshOpen: 0.60,          // open-area fraction of a typical stainless insect mesh (0.60–0.70 clean)
  meshWire: 0.00028,       // m, wire diameter (only sets the mesh's Reynolds correction)
  exitAlpha: 1.0,          // kinetic-energy coefficient at the outlet plane (1 = one mean dynamic pressure)
  roughPVC: 0.0000015,     // m, smooth PVC (Moody: drawn tubing / plastic)
  roughPrint: 0.0001,      // m, FDM-printed ASA/PETG bore (layer lines), engineering estimate
  roughFlex: 0.0010,       // m, fully extended fabric-and-wire flex (ASHRAE lower bound; matches LBNL data)
  flexA: 25.35,            // LBNL compression factor for Ø150 flex: PDCF = 1 + 25.35·rc
  ductSteps: 128,          // Simpson intervals per printed duct (stations = every node: 2·steps + 1)
  straightStations: 5,     // stations per straight pipe / prism
};

/* ---------------- section geometry (superellipse |x/a|^n + |y/b|^n = 1) ---------------- */
function xl_lnGamma(z) { // Lanczos, g = 7, z > 0
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * z))) - xl_lnGamma(1 - z);
  z -= 1;
  let x = c[0];
  for (let i = 1; i < 9; i++) x += c[i] / (z + i);
  const t = z + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}
// area factor K(n): A = K·a·b (π at n = 2, 4 as n → ∞)
function xl_areaK(n) {
  if (Math.abs(n - 2) < 1e-12) return Math.PI;
  const m = xl_areaK.m || (xl_areaK.m = new Map()), key = Math.round(n * 1e9);
  let v = m.get(key);
  if (v === undefined) { v = 4 * Math.exp(2 * xl_lnGamma(1 + 1 / n) - xl_lnGamma(1 + 2 / n)); if (m.size > 5000) m.clear(); m.set(key, v); }
  return v;
}
// perimeter: Ramanujan II for the ellipse, else chords on the angular parameter (16 per quadrant; error < 0.05 %
// for n 2–10 and aspect 1–5.3; it only enters Dh)
function xl_perimeter(a, b, n) {
  if (Math.abs(n - 2) < 1e-9) { const h = ((a - b) / (a + b)) ** 2; return Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h))); }
  const NC = 16, e = 2 / n;
  let P = 0, px = a, py = 0;
  for (let k = 1; k <= NC; k++) {
    const f = (k / NC) * (Math.PI / 2), x = a * Math.pow(Math.cos(f), e), y = b * Math.pow(Math.sin(f), e);
    P += Math.hypot(x - px, y - py); px = x; py = y;
  }
  return 4 * P;
}
// support function (half-extent) of the superellipse along the in-plane unit direction (cx, cy)
function xl_support(a, b, n, cx, cy) {
  if (Math.abs(n - 2) < 1e-9) return Math.sqrt(a * a * cx * cx + b * b * cy * cy);
  const m = n / (n - 1), s = Math.pow(Math.abs(a * cx), m) + Math.pow(Math.abs(b * cy), m);
  return s > 0 ? Math.pow(s, 1 / m) : 0;
}
function xl_section(a, b, n, rc) {
  // rc given: a rounded rectangle with circular corners (the black model and the slot since the R6-corner change)
  if (rc != null) { const r = Math.min(rc, a, b), A = 4 * a * b - (4 - Math.PI) * r * r, P = 4 * (a - r) + 4 * (b - r) + 2 * Math.PI * r; return { A, P, Dh: (4 * A) / P }; }
  const A = xl_areaK(n) * a * b, P = xl_perimeter(a, b, n); return { A, P, Dh: (4 * A) / P };
}

/* ---------------- correlations ---------------- */
// Darcy friction factor: Colebrook–White (Newton on x = 1/√f from Swamee–Jain); laminar 64/Re; blend 2300–4000
function xl_colebrook(Re, rr) {
  const x0 = -2 * Math.log10(rr / 3.7 + 5.74 / Math.pow(Re, 0.9)); // Swamee–Jain start, x = 1/√f
  let x = x0 > 0 ? x0 : 4;
  const c = 2.51 / Re, L10 = Math.LN10;
  for (let it = 0; it < 8; it++) {
    const g = rr / 3.7 + c * x, h = x + 2 * Math.log10(g), dh = 1 + (2 / L10) * (c / g), dx = h / dh;
    x -= dx;
    if (Math.abs(dx) < 1e-12 * x) break;
  }
  return 1 / (x * x);
}
function xl_frictionF(Re, rr) {
  if (!(Re > 0)) return 0;
  if (Re >= 4000) return xl_colebrook(Re, rr);
  if (Re <= 2300) return 64 / Re;
  const w = xl_smooth((Re - 2300) / 1700);
  return (1 - w) * (64 / Re) + w * xl_colebrook(4000, rr);
}
function xl_smooth(x) { if (x <= 0) return 0; if (x >= 1) return 1; return x * x * (3 - 2 * x); }
// Idelchik smooth bend, Diagram 6-1: B1(R/D)
function xl_B1(rd) { return rd < 1 ? 0.21 * Math.pow(rd, -2.5) : 0.21 / Math.sqrt(rd); }
// A1(δ°): 0.9 sin δ (δ ≤ 70°), 1.0 (90°), 0.7 + 0.35 δ/90 (δ ≥ 100°); linear between the anchors
function xl_A1(dDeg) {
  if (dDeg <= 70) return 0.9 * Math.sin((dDeg * Math.PI) / 180);
  const a70 = 0.9 * Math.sin((70 * Math.PI) / 180), a100 = 0.7 + 0.35 * (100 / 90);
  if (dDeg <= 90) return a70 + ((1 - a70) * (dDeg - 70)) / 20;
  if (dDeg <= 100) return 1 + ((a100 - 1) * (dDeg - 90)) / 10;
  return 0.7 + (0.35 * dDeg) / 90;
}
// per-bend scale so that a bend of total turning δ integrates to A1(δ) (the density is per radian)
function xl_bendScale(dDeg) { return dDeg > 1e-6 ? xl_A1(dDeg) / (dDeg / 90) : 0.9 * (Math.PI / 2); }
// Idelchik's aspect factor C1(a0/b0), a0 = across, b0 = depth in the bend plane (1 for a circle)
const xl_C1T = { x: [0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0], y: [1.30, 1.17, 1.09, 1.00, 0.90, 0.85, 0.85, 0.90, 0.95, 0.98, 1.00, 1.00] };
function xl_interp(x, X, Y) {
  if (x <= X[0]) return Y[0];
  const n = X.length;
  if (x >= X[n - 1]) return Y[n - 1];
  let i = 1;
  while (X[i] < x) i++;
  return Y[i - 1] + ((Y[i] - Y[i - 1]) * (x - X[i - 1])) / (X[i] - X[i - 1]);
}
function xl_C1(ar) { return Math.abs(ar - 1) < 1e-6 ? 1 : xl_interp(ar, xl_C1T.x, xl_C1T.y); }
// Idelchik's bend Reynolds factor (fits from Modelica.Fluid.Dissipation, Idelchik 2006 diag. 6-1), never below 1,
// blended smoothly over R/D 0.525–0.575 and 0.675–0.725 so the density has no jumps
function xl_kReBend(Re, rd) {
  const k1 = Math.max(1, 1 + 4400 / Re), k2 = Math.max(1, 5.45 / Math.pow(Re, 0.118)), k3 = Math.max(1, 11.5 / Math.pow(Re, 0.19));
  const w12 = xl_smooth((rd - 0.525) / 0.05), w23 = xl_smooth((rd - 0.675) / 0.05);
  return (1 - w12) * k1 + w12 * ((1 - w23) * k2 + w23 * k3);
}
// Idelchik's conical diffuser expansion coefficient φ(θ), θ = half-angle (capped at 1.2: wide-angle diffusers)
function xl_phiExp(th) { return th > 0 ? Math.min(1.2, 3.2 * Math.pow(Math.tan(Math.min(th, 1.2)), 1.25)) : 0; }
// Idelchik's conical confuser (Diagram 3-7): ζ_loc = P(n0)·(α³ − 2πα² − 10α), n0 = A_out/A_in, α total angle (rad),
// on the outlet velocity. Here split as pc(n0)·gc(α) ≥ 0, with P shifted so the loss vanishes at n0 = 1
function xl_Pc(n) { return (((-0.0125 * n + 0.0224) * n - 0.00723) * n + 0.00444) * n - 0.00745; }
function xl_pc(n0) { return Math.max(0, xl_Pc(1) - xl_Pc(Math.min(1, Math.max(0, n0)))); }
function xl_gc(al) { al = Math.min(Math.PI, Math.max(0, al)); return 10 * al + 2 * Math.PI * al * al - al * al * al; }
// woven wire screen, Idelchik Diagram 8-6: ζ_quad = 1.3(1 − f) + (1/f − 1)², × kRe(Re_w), Re_w = (V/f)·d/ν
const xl_ScrT = { x: [50, 100, 150, 200, 300, 400, 500, 1000], y: [1.44, 1.24, 1.13, 1.08, 1.03, 1.01, 1.01, 1.00] };
function xl_kReScreen(Re) {
  if (Re >= 1000) return 1;
  const lx = Math.log(Math.max(Re, 1)), X = xl_ScrT.x.map(Math.log);
  if (lx <= X[0]) return xl_ScrT.y[0] + (xl_ScrT.y[0] - xl_ScrT.y[1]) * Math.min(1, (X[0] - lx) / (X[1] - X[0])); // mild extrapolation below 50, clamped
  return xl_interp(lx, X, xl_ScrT.y);
}
function xl_screenZeta(f) { return 1.3 * (1 - f) + (1 / f - 1) ** 2; }

/* ---------------- one duct (a model's at(u)): 2N+1 evaluation points, N intervals ---------------- */
function xl_v3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function xl_cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function xl_evalPoint(q, L, Kfd, env, rough, reCorr) {
  const a = q.a, b = q.b, n = q.n || 2, sec = xl_section(a, b, n, q.rc), V = env.Q / sec.A, qd = 0.5 * env.rho * V * V;
  const Re = (V * sec.Dh) / env.nu, f = xl_frictionF(Re, rough / sec.Dh);
  const K = q.K || Kfd;
  const kap = K ? Math.hypot(K[0], K[1], K[2]) : 0;
  let rd = Infinity, ar = 1, kRe = 1, bendRaw = 0, Bn = null;
  if (kap > 1e-9 && q.Wd && q.Hd) {
    let cx = (K[0] * q.Wd[0] + K[1] * q.Wd[1] + K[2] * q.Wd[2]) / kap, cy = (K[0] * q.Hd[0] + K[1] * q.Hd[1] + K[2] * q.Hd[2]) / kap;
    const cn = Math.hypot(cx, cy) || 1; cx /= cn; cy /= cn;
    const hN = xl_support(a, b, n, cx, cy), hW = xl_support(a, b, n, -cy, cx);
    rd = 1 / kap / (2 * hN); ar = hW / hN;
    kRe = reCorr ? xl_kReBend(Re, rd) : 1;
    bendRaw = (qd * kRe * xl_B1(rd) * xl_C1(ar) * kap) / (Math.PI / 2);
    Bn = xl_cross(q.T, [K[0] / kap, K[1] / kap, K[2] / kap]);
  }
  return { a, b, n, A: sec.A, Dh: sec.Dh, V, qd, Re, f, fric: (f / sec.Dh) * qd, kap, rd, ar, kRe, bendRaw, Bn };
}
function xl_duct(seg, env, N, rough, reCorr) {
  const L = seg.L, M = 2 * N, pts = new Array(M + 1);
  for (let j = 0; j <= M; j++) {
    const u = j / M, q = seg.at(u);
    let Kfd = null;
    if (!q.K) { // curvature by central difference of the tangent if the model gives none
      const e = 1e-3, qa = seg.at(Math.max(0, u - e)), qb = seg.at(Math.min(1, u + e)), ds = L * (Math.min(1, u + e) - Math.max(0, u - e));
      Kfd = [(qb.T[0] - qa.T[0]) / ds, (qb.T[1] - qa.T[1]) / ds, (qb.T[2] - qa.T[2]) / ds];
    }
    const pt = xl_evalPoint(q, L, Kfd, env, rough, reCorr);
    pt.u = u; pt.s = u * L;
    pts[j] = pt;
  }
  const h = L / N;
  // per interval: Simpson on friction, raw bend density and turning
  const fric = new Float64Array(N), bRaw = new Float64Array(N), turn = new Float64Array(N), shape = new Float64Array(N), shapeKind = new Int8Array(N);
  let kmax = 0;
  for (let j = 0; j <= M; j++) kmax = Math.max(kmax, pts[j].kap);
  for (let i = 0; i < N; i++) {
    const p0 = pts[2 * i], p1 = pts[2 * i + 1], p2 = pts[2 * i + 2];
    fric[i] = (h / 6) * (p0.fric + 4 * p1.fric + p2.fric);
    bRaw[i] = (h / 6) * (p0.bendRaw + 4 * p1.bendRaw + p2.bendRaw);
    turn[i] = (h / 6) * (p0.kap + 4 * p1.kap + p2.kap);
  }
  // bends: runs of intervals with curvature above 3 % of the peak, split where the bend plane turns > 50° from the
  // run's curvature-weighted mean binormal; each interval then belongs to the nearest bend (domains meet half way)
  const thr = 0.03 * kmax, runs = [];
  let cur = null;
  for (let i = 0; i < N; i++) {
    const p1 = pts[2 * i + 1], act = Math.max(pts[2 * i].kap, p1.kap, pts[2 * i + 2].kap) > thr && kmax > 1e-6;
    if (!act) { if (cur) { runs.push(cur); cur = null; } continue; }
    const B = p1.Bn || pts[2 * i].Bn || pts[2 * i + 2].Bn;
    if (cur && B) {
      const m = cur.b, mn = Math.hypot(m[0], m[1], m[2]);
      if (mn > 0 && xl_v3(B, m) / mn < Math.cos((50 * Math.PI) / 180)) { runs.push(cur); cur = null; }
    }
    if (!cur) cur = { i0: i, i1: i, b: [0, 0, 0] };
    cur.i1 = i;
    if (B) { const w = turn[i]; cur.b[0] += B[0] * w; cur.b[1] += B[1] * w; cur.b[2] += B[2] * w; }
  }
  if (cur) runs.push(cur);
  const bendOf = new Int32Array(N).fill(-1), bends = [];
  for (let k = 0; k < runs.length; k++) {
    const lo = k === 0 ? 0 : Math.ceil((runs[k - 1].i1 + runs[k].i0 + 1) / 2), hi = k === runs.length - 1 ? N - 1 : Math.ceil((runs[k].i1 + runs[k + 1].i0 + 1) / 2) - 1;
    let d = 0;
    for (let i = lo; i <= hi; i++) { bendOf[i] = k; d += turn[i]; }
    const dDeg = (d * 180) / Math.PI;
    bends.push({ i0: lo, i1: hi, deg: dDeg, A1: xl_A1(dDeg), S: xl_bendScale(dDeg), uStart: lo / N, uEnd: (hi + 1) / N, Pa: 0, minRD: Infinity, uMinRD: 0 });
  }
  const bend = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const k = bendOf[i];
    if (k < 0) continue;
    bend[i] = bRaw[i] * bends[k].S; bends[k].Pa += bend[i];
    for (const p of [pts[2 * i], pts[2 * i + 1], pts[2 * i + 2]]) if (p.rd < bends[k].minRD) { bends[k].minRD = p.rd; bends[k].uMinRD = p.u; }
  }
  // shape: monotone stretches anchored at their start (diffusion: φ(θ)·d[ρ/2 (V_a − V)²]; contraction: g(α)·d[p(A/A_a) q])
  let mode = 0, Aa = 0, Va = 0, Fp = 0;
  const half = 0.5 * env.rho;
  for (let i = 0; i < N; i++) {
    const p0 = pts[2 * i], p2 = pts[2 * i + 2], rel = (p2.A - p0.A) / p0.A, sg = rel > 1e-9 ? 1 : rel < -1e-9 ? -1 : 0;
    if (sg !== 0 && sg !== mode) { mode = sg; Aa = p0.A; Va = env.Q / Aa; Fp = 0; }
    if (mode === 0) continue;
    const th = Math.atan(Math.abs(Math.sqrt(p2.A / Math.PI) - Math.sqrt(p0.A / Math.PI)) / h);
    if (mode > 0) {
      const F = half * (Va - p2.V) ** 2, dF = Math.max(0, F - Fp);
      Fp = Math.max(Fp, F); shape[i] = xl_phiExp(th) * dF; shapeKind[i] = 1;
    } else {
      const F = xl_pc(p2.A / Aa) * p2.qd, dF = Math.max(0, F - Fp);
      Fp = Math.max(Fp, F); shape[i] = xl_gc(2 * th) * dF; shapeKind[i] = -1;
    }
  }
  let F = 0, Bt = 0, Sh = 0, minRD = Infinity, uMinRD = 0, turnTot = 0;
  for (let i = 0; i < N; i++) { F += fric[i]; Bt += bend[i]; Sh += shape[i]; turnTot += turn[i]; }
  for (const p of pts) if (p.rd < minRD) { minRD = p.rd; uMinRD = p.u; }
  return { N, h, pts, fric, bend, shape, shapeKind, bendOf, bends, sum: { friction: F, bend: Bt, shape: Sh }, minRD, uMinRD, turnDeg: (turnTot * 180) / Math.PI, A0: pts[0].A, A1: pts[M].A };
}

/* ---------------- public: the loss model ---------------- */
function exhaustLossModel(p) {
  const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  p = p || {};
  const D = xl_DEF, notes = [], assumptions = [];
  const env = { Q: p.Q ?? D.Q, rho: p.rho ?? D.rho, nu: p.nu ?? D.nu };
  const meshOpen = p.meshOpen ?? D.meshOpen, meshWire = p.meshWire ?? D.meshWire, exitAlpha = p.exitAlpha ?? D.exitAlpha;
  const reCorr = p.reCorr !== false, N = Math.max(8, Math.round(p.ductSteps ?? D.ductSteps)), NS = Math.max(2, Math.round(p.straightStations ?? D.straightStations));
  const segs = Array.isArray(p.segments) ? p.segments : [];
  const fail = (why) => ({ ok: false, why, Q: env.Q, total: { Pa: NaN, K: NaN, by: null }, parts: [], groups: [], stations: [], lumps: [], bends: [], segRange: [], notes, assumptions, buildMs: 0 });
  if (!(env.Q > 0 && env.rho > 0 && env.nu > 0)) return fail('Q, rho and nu must be positive');
  if (!(meshOpen > 0.05 && meshOpen < 1)) return fail(`meshOpen = ${meshOpen} is outside 0.05–1`);
  if (!segs.length) return fail('no segments');
  const kinds = { duct: 1, pipe: 1, prism: 1, screen: 1, exit: 1 };
  for (let k = 0; k < segs.length; k++) {
    const s = segs[k], nm = s && s.name ? `'${s.name}'` : `#${k}`;
    if (!s || !kinds[s.kind]) return fail(`segment ${nm}: unknown kind '${s && s.kind}'`);
    if (s.kind === 'duct' && !(typeof s.at === 'function' && s.L > 0)) return fail(`segment ${nm}: a duct needs L > 0 and at(u)`);
    if (s.kind === 'pipe' && !(s.L >= 0 && s.D > 0)) return fail(`segment ${nm}: a pipe needs L ≥ 0 and D > 0`);
    if (s.kind === 'prism' && !(s.L >= 0 && s.a > 0 && s.b > 0)) return fail(`segment ${nm}: a prism needs L ≥ 0, a, b > 0`);
    if ((s.kind === 'screen' || s.kind === 'exit') && !(s.a > 0 && s.b > 0)) return fail(`segment ${nm}: needs a, b > 0`);
  }
  // reference: the dynamic pressure in the (longest) pipe segment, else in the first section
  let ref = p.refSeg;
  if (!(Number.isInteger(ref) && segs[ref])) {
    ref = -1;
    for (let k = 0; k < segs.length; k++) if (segs[k].kind === 'pipe' && (ref < 0 || segs[k].L > segs[ref].L)) ref = k;
  }
  const secOf = (s, end) => {
    if (s.kind === 'pipe') return xl_section(s.D / 2, s.D / 2, 2);
    if (s.kind === 'duct') { const q = s.at(end ? 1 : 0); return xl_section(q.a, q.b, q.n || 2, q.rc); }
    return xl_section(s.a, s.b, s.n || 2, s.rc);
  };
  const refSec = ref >= 0 ? secOf(segs[ref], 0) : secOf(segs[0], 0), Vref = env.Q / refSec.A, qRef = 0.5 * env.rho * Vref * Vref;
  const parts = [], stations = [], lumps = [], bendsOut = [], segRange = [];
  let sCum = 0, cum = 0, cumAll = 0, prevSec = null, prevName = null, ReMin = Infinity, ReMax = 0;
  const z5 = () => ({ friction: 0, bend: 0, shape: 0, screen: 0, exit: 0 });
  for (let k = 0; k < segs.length; k++) {
    const s = segs[k], by = z5(), part = { name: s.name || s.kind, kind: s.kind, group: s.group || s.name || s.kind, Pa: 0, K: 0, by, L: s.L || 0 };
    // an area step at the joint into this segment (flush joints have none)
    const inSec = secOf(s, 0);
    if (prevSec && Math.abs(inSec.A - prevSec.A) / Math.min(inSec.A, prevSec.A) > 0.005) {
      const A1 = prevSec.A, A2 = inSec.A, V1 = env.Q / A1, V2 = env.Q / A2;
      const Pa = A2 > A1 ? 0.5 * env.rho * (V1 - V2) ** 2 : 0.5 * Math.pow(1 - A2 / A1, 0.75) * 0.5 * env.rho * V2 * V2;
      lumps.push({ seg: k, name: `Step ${prevName} → ${part.name}`, kind: 'step', sCum, Pa, K: Pa / qRef });
      by.shape += Pa; cumAll += Pa;
      notes.push(`area step at the joint into '${part.name}': ${(A1 * 1e6).toFixed(0)} → ${(A2 * 1e6).toFixed(0)} mm² (${A2 > A1 ? 'Borda–Carnot expansion' : 'Idelchik sudden contraction'}), ${Pa.toFixed(2)} Pa`);
    }
    const i0 = stations.length;
    if (s.kind === 'duct') {
      const rough = s.rough ?? D.roughPrint, R = xl_duct(s, env, N, rough, reCorr);
      // a station at every Simpson node: interval ends carry the exact running sum, midpoints half the interval
      for (let j = 0; j <= 2 * R.N; j++) {
        const pt = R.pts[j], mid = j % 2 === 1, i = mid ? (j - 1) / 2 : j / 2;
        const il = mid ? i : Math.max(0, i - 1), ir = mid ? i : Math.min(R.N - 1, i);
        const shD = (0.5 * (R.shape[il] + R.shape[ir])) / R.h, bk = R.bendOf[ir] >= 0 ? R.bends[R.bendOf[ir]].S : 0;
        const fr = pt.fric, be = pt.bendRaw * bk;
        let c = cum, ca = cumAll;
        if (mid) { const d = 0.5 * (R.fric[i] + R.bend[i] + R.shape[i]); c += d; ca += d; }
        else if (j > 0) { const d = R.fric[i - 1] + R.bend[i - 1] + R.shape[i - 1]; cum += d; cumAll += d; c = cum; ca = cumAll; }
        stations.push({ seg: k, u: pt.u, s: pt.s, sCum: sCum + pt.s, v: pt.V, PaPerM: fr + be + shD, by: { friction: fr, bend: be, shape: shD }, cumPa: c, cumPaAll: ca,
          Re: pt.Re, Dh: pt.Dh, A: pt.A, f: pt.f, RD: pt.rd, kRe: pt.kRe, q: pt.qd });
        ReMin = Math.min(ReMin, pt.Re); ReMax = Math.max(ReMax, pt.Re);
      }
      by.friction += R.sum.friction; by.bend += R.sum.bend; by.shape += R.sum.shape;
      for (const b of R.bends) bendsOut.push({ seg: k, name: part.name, uStart: b.uStart, uEnd: b.uEnd, deg: b.deg, A1: b.A1, scale: b.S, minRD: b.minRD, uMinRD: b.uMinRD, Pa: b.Pa, K: b.Pa / qRef });
      Object.assign(part, { minRD: R.minRD, uMinRD: R.uMinRD, turnDeg: R.turnDeg, areaIn: R.A0, areaOut: R.A1, shapeMode: R.A1 > R.A0 * 1.000001 ? 'diffusing' : R.A1 < R.A0 * 0.999999 ? 'contracting' : 'constant' });
      if (R.minRD < 0.5) notes.push(`'${part.name}': R/D ${R.minRD.toFixed(2)} at u = ${R.uMinRD.toFixed(2)} is below Idelchik's 0.5 (B1 extrapolated)`);
    } else if (s.kind === 'pipe' || s.kind === 'prism') {
      const sec = s.kind === 'pipe' ? xl_section(s.D / 2, s.D / 2, 2) : xl_section(s.a, s.b, s.n || 2, s.rc);
      const V = env.Q / sec.A, qd = 0.5 * env.rho * V * V, Re = (V * sec.Dh) / env.nu;
      const flex = s.kind === 'pipe' && !!s.flex, rough = s.rough ?? (flex ? D.roughFlex : s.kind === 'pipe' ? D.roughPVC : D.roughPrint);
      const rc = flex ? Math.max(0, s.compression ?? 0) : 0, pdcf = flex ? 1 + (s.flexA ?? D.flexA) * rc : 1;
      const f = xl_frictionF(Re, rough / sec.Dh) * pdcf, dens = (f / sec.Dh) * qd, Pa = dens * s.L;
      for (let i = 0; i < NS; i++) {
        const u = i / (NS - 1), d = (Pa * (i ? 1 : 0)) / (NS - 1);
        cum += d; cumAll += d;
        stations.push({ seg: k, u, s: u * s.L, sCum: sCum + u * s.L, v: V, PaPerM: dens, by: { friction: dens, bend: 0, shape: 0 }, cumPa: cum, cumPaAll: cumAll, Re, Dh: sec.Dh, A: sec.A, f, RD: Infinity, kRe: 1, q: qd });
      }
      ReMin = Math.min(ReMin, Re); ReMax = Math.max(ReMax, Re);
      by.friction += Pa;
      Object.assign(part, { D: s.D, Dh: sec.Dh, V, Re, f, rough, flex, compression: rc, pdcf, areaIn: sec.A, areaOut: sec.A });
    } else if (s.kind === 'screen') {
      const sec = xl_section(s.a, s.b, s.n || 2, s.rc), fo = s.open ?? meshOpen, V = env.Q / sec.A, qd = 0.5 * env.rho * V * V;
      const ReW = ((V / fo) * (s.wire ?? meshWire)) / env.nu, kRe = reCorr ? xl_kReScreen(ReW) : 1, zeta = kRe * xl_screenZeta(fo), Pa = zeta * qd;
      lumps.push({ seg: k, name: part.name, kind: 'screen', sCum, Pa, K: Pa / qRef, zeta, open: fo, V, Vopen: V / fo, ReWire: ReW, kRe });
      by.screen += Pa; cumAll += Pa;
      Object.assign(part, { zeta, open: fo, V, Vopen: V / fo, ReWire: ReW, kRe, areaIn: sec.A, areaOut: sec.A });
      if (ReW < 50) notes.push(`mesh wire Reynolds number ${ReW.toFixed(0)} is below Idelchik's table (50): its factor is extrapolated`);
    } else if (s.kind === 'exit') {
      const sec = xl_section(s.a, s.b, s.n || 2, s.rc), V = env.Q / sec.A, qd = 0.5 * env.rho * V * V, al = s.alpha ?? exitAlpha, Pa = al * qd;
      lumps.push({ seg: k, name: part.name, kind: 'exit', sCum, Pa, K: Pa / qRef, V, alpha: al });
      by.exit += Pa; cumAll += Pa;
      Object.assign(part, { V, alpha: al, areaIn: sec.A, areaOut: sec.A });
    }
    segRange.push([i0, stations.length - 1]);
    part.Pa = by.friction + by.bend + by.shape + by.screen + by.exit;
    part.K = part.Pa / qRef;
    parts.push(part);
    if (s.kind !== 'screen' && s.kind !== 'exit') { prevSec = secOf(s, 1); prevName = part.name; sCum += s.L || 0; }
    else if (s.kind === 'screen') { prevSec = secOf(s, 1); prevName = part.name; }
  }
  const tby = z5();
  for (const pt of parts) for (const m in tby) tby[m] += pt.by[m];
  const totalPa = tby.friction + tby.bend + tby.shape + tby.screen + tby.exit;
  // groups: parts that share a group (default: their name), in order of first appearance
  const groups = [], gi = new Map();
  for (let k = 0; k < parts.length; k++) {
    const pt = parts[k];
    if (!gi.has(pt.group)) { gi.set(pt.group, groups.length); groups.push({ name: pt.group, Pa: 0, K: 0, by: z5(), segs: [] }); }
    const g = groups[gi.get(pt.group)];
    g.segs.push(k); g.Pa += pt.Pa; for (const m in g.by) g.by[m] += pt.by[m];
  }
  for (const g of groups) g.K = g.Pa / qRef;
  // notes and assumptions
  assumptions.push(`Q = ${(env.Q * 1000).toFixed(1)} L/s, ρ = ${env.rho} kg/m³, ν = ${env.nu.toExponential(2)} m²/s`);
  assumptions.push(`K values are referred to the dynamic pressure in ${ref >= 0 ? `'${parts[ref].name}'` : 'the first section'}: V = ${Vref.toFixed(3)} m/s, q = ${qRef.toFixed(3)} Pa`);
  assumptions.push(`roughness: PVC ${(D.roughPVC * 1e3).toFixed(4)} mm, printed ASA/PETG ${(D.roughPrint * 1e3).toFixed(2)} mm, insulated flex ${(D.roughFlex * 1e3).toFixed(1)} mm fully extended (unless a segment gives rough)`);
  assumptions.push(`insect mesh ${(meshOpen * 100).toFixed(0)} % open, ${(meshWire * 1e3).toFixed(2)} mm wire; exit ${exitAlpha.toFixed(2)} × the outlet dynamic pressure`);
  assumptions.push('joints flush (an area step > 0.5 % between segments would be charged as a lump); bends charged independently (no interaction factor)');
  if (!reCorr) assumptions.push('Reynolds corrections of the bend and mesh coefficients switched off (reCorr: false)');
  let kLo = Infinity, kHi = 0;
  for (const st of stations) if (st.by.bend > 0.05 * (st.PaPerM || 1) && st.by.bend > 0) { kLo = Math.min(kLo, st.kRe); kHi = Math.max(kHi, st.kRe); }
  if (reCorr && kHi > 0) notes.push(`Idelchik's bend Reynolds factor along the bends: ${kLo.toFixed(2)}–${kHi.toFixed(2)}${ReMin < 4e4 ? ` (Modelica applies these fits from Re 4e4; extrapolated here down to Re ${ReMin.toFixed(0)})` : ''}`);
  for (const pt of parts) if (pt.flex && pt.compression > 0) notes.push(`'${pt.name}': ${(pt.compression * 100).toFixed(1)} % compressed, friction × ${pt.pdcf.toFixed(2)} (LBNL)`);
  if (ReMin < 1e4 && reCorr) notes.push(`Re down to ${ReMin.toFixed(0)}: below Idelchik's bend table (1e4), its Reynolds factor is extrapolated`);
  if (ReMin < 4000) notes.push(`Re down to ${ReMin.toFixed(0)}: transitional flow, friction blended towards laminar`);
  notes.push(`Re ${ReMin.toFixed(0)}–${ReMax.toFixed(0)} along the run`);
  const segByName = {};
  parts.forEach((pt, k) => { if (!(pt.name in segByName)) segByName[pt.name] = k; });
  const t1 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  return {
    ok: isFinite(totalPa), why: isFinite(totalPa) ? '' : 'a loss came out non-finite',
    Q: env.Q, rho: env.rho, nu: env.nu, meshOpen, meshWire, qRef: { seg: ref, V: Vref, Pa: qRef },
    total: { Pa: totalPa, K: totalPa / qRef, by: tby },
    parts, groups, stations, lumps, bends: bendsOut, segRange, segByName, notes, assumptions, buildMs: t1 - t0,
  };
}

/* ---------------- public: the planner's run as segments ----------------
   From the host's exhaustPrints ({ route, geo, shoe, transition, cowl }: the two models ride in shoe/transition
   .flow.summary.model, the cap in cowl.cap) or from { route, geo, white, black, cap }. Flow order, inlet to outside:
     Shoe inlet spigot (30 mm spigot + 3 mm flange, Ø143, grouped with the white piece) → White piece (its model)
     → [flex only: the white piece's 50 mm Ø143 outlet spigot inside the flex] → the pipe, zE → zT along the 1° fall
     (the flex less its 2 × 50 mm on the spigots) → [flex only: the black piece's 50 mm inlet spigot]
     → Black piece (its model) → Spigot through the post (from the flange face S.z0 − 6 mm to the mesh plane cap.zr: the
     spigot bore and the cap's 2 mm of flush bore) → Insect mesh → Outlet.
   o: { roughPrint, roughPVC, roughFlex, compression (flex), flexD } */
function exhaustLossSegments(p, o) {
  p = p || {}; o = o || {};
  const route = p.route, g = p.geo || {}, flex = route === 'flex';
  const white = p.white || (p.shoe && p.shoe.flow && p.shoe.flow.summary && p.shoe.flow.summary.model);
  const black = p.black || (p.transition && p.transition.flow && p.transition.flow.summary && p.transition.flow.summary.model);
  const cap = p.cap || (p.cowl && p.cowl.cap);
  const no = (why) => ({ ok: false, why, segments: [] });
  if (!(route === 'pvc' || route === 'pvc100' || flex)) return no(`unknown route '${route}'`);
  if (!white || typeof white.at !== 'function' || !(white.L > 0)) return no('the white piece has no analytic model (at(u))');
  if (!black || typeof black.at !== 'function' || !(black.L > 0)) return no('the black piece has no analytic model (at(u)): it is the built-in stand-in');
  if (!cap || !cap.bore || !(cap.zr > 0) || !g.S || !(g.zT > g.zE)) return no('needs geo (zE, zT, riPipe, S) and the outlet cap (bore, zr)');
  const fall = g.fall ?? Math.tan(Math.PI / 180), Lpipe = (g.zT - g.zE) * Math.hypot(1, fall);
  const a = cap.bore[0] / 2, b = cap.bore[1] / 2, n = 10, rc = cap.boreRc ?? null, Lsp = cap.zr - (g.S.z0 - 0.006);
  const pr = o.roughPrint ?? xl_DEF.roughPrint, Dp = 2 * (g.riPipe ?? 0.0715);
  const segs = [
    { kind: 'pipe', name: 'Shoe inlet spigot', group: 'White piece', L: 0.033, D: 0.143, rough: pr },
    { kind: 'duct', name: 'White piece', L: white.L, at: white.at, rough: pr },
  ];
  if (flex) segs.push(
    { kind: 'pipe', name: 'White spigot in the flex', group: 'White piece', L: 0.05, D: 0.143, rough: pr },
    { kind: 'pipe', name: 'Ø150 insulated flex', L: Lpipe - 0.10, D: o.flexD ?? Dp, flex: true, compression: o.compression ?? 0, rough: o.roughFlex ?? xl_DEF.roughFlex },
    { kind: 'pipe', name: 'Black spigot in the flex', group: 'Black piece', L: 0.05, D: 0.143, rough: pr });
  else segs.push({ kind: 'pipe', name: route === 'pvc100' ? 'DN100 PVC' : 'DN150 PVC', L: Lpipe, D: Dp, rough: o.roughPVC ?? xl_DEF.roughPVC });
  segs.push(
    { kind: 'duct', name: 'Black piece', L: black.L, at: black.at, rough: pr },
    { kind: 'prism', name: 'Spigot through the post', L: Lsp, a, b, n, rc, rough: pr },
    { kind: 'screen', name: 'Insect mesh', a, b, n, rc },
    { kind: 'exit', name: 'Outlet', a, b, n, rc });
  return { ok: true, why: '', segments: segs, Lpipe, Lspigot: Lsp };
}

/* ---------------- public: loss density at any u of a segment (for colouring the host's own rings) ----------------
   Linear interpolation between the result's stations of segment `seg` (u = the segment's arc-length fraction, as in
   its at(u)). Returns { PaPerM, by: { friction, bend, shape }, v, cumPa, s, sCum } or null for a lump segment. */
function exhaustLossDensity(result, seg, u) {
  if (!result || !result.segRange || !result.segRange[seg]) return null;
  const [i0, i1] = result.segRange[seg], S = result.stations;
  if (!(i1 >= i0) || !S[i0] || S[i0].seg !== seg) return null;
  u = Math.min(1, Math.max(0, +u || 0));
  let lo = i0, hi = i1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m].u <= u) lo = m; else hi = m; }
  const A = S[lo], B = S[hi], w = B.u > A.u ? (u - A.u) / (B.u - A.u) : 0, L = (x, y) => x + (y - x) * w;
  return {
    PaPerM: L(A.PaPerM, B.PaPerM), by: { friction: L(A.by.friction, B.by.friction), bend: L(A.by.bend, B.by.bend), shape: L(A.by.shape, B.by.shape) },
    v: L(A.v, B.v), cumPa: L(A.cumPa, B.cumPa), s: L(A.s, B.s), sCum: L(A.sCum, B.sCum), u,
  };
}
