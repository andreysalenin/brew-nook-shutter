/* =============================================================================================
   WHITE CEILING SHOE: analytic flow-path model. Plain JavaScript: no imports/exports, no DOM, no THREE;
   every helper is prefixed ws_. Units: metres, world axes (x across towards the brick, y up, z forward).

   CENTRE LINE. The unit tangent is written in pitch e and heading ψ,
        T(s) = [cos e·sin ψ, sin e, cos e·cos ψ]          (s = arc length, 0 … L)
   with two C2 laws built from one "smooth trapezoid" rate k(x; r1, r2) (smootherstep ramp up over r1, hold,
   smootherstep ease-off over r2; its integral J is closed form):
     • PITCH: straight down for l0 (usually 0), then e = −90° + θ, θ = Θ·Jq(x)/Jq(1) on the turn x = (s − l0)/Lt,
       Θ = 90° − φf (φf = the 1° fall), then e = −φf on the straight Ls to the outlet. The rate is q = k·w with
       w = (b0 + c)/(b + c), c = wall + 4 mm: it scales the turning rate to the local half-depth b of the section in
       the bend plane, so a REDUCING section (pvc100) keeps a uniform inside clearance while it shrinks (w ≡ 1
       otherwise, and θ is a closed-form polynomial).
     • HEADING: ψ = ψ0·(1 − G(σ/Σ)) in the HORIZONTAL arc length σ(s) = ∫cos e ds: held at ψ0 for x0·Σ, then a plan
       bend with the same smooth-trapezoid rate (ramps ≥ 40 % of it) easing to zero at the outlet.
   The split decouples the end conditions: the plan law alone fixes ψ0 and Σ from the plan offset (1-D Newton on
   the chord angle), and Lt, Ls follow from a 2 × 2 LINEAR system in (Σ, drop − l0), because the normalised turn
   shape does not depend on Lt. T(0) = [0, −1, 0] and T(L) = T1 exactly; the end point is hit to quadrature
   accuracy (~1e-12 m) and the residual is blended out, so C(1) = C1 exactly. κ² = θ'² + cos⁴e·(dψ/dσ)²: zero at
   both ends, continuous everywhere (the curve is C4 where w ≡ 1, C2+ otherwise).
   FRAME: rotation-minimising in closed form: (Wd, Hd) = (P, E) rotated by χ about T, with P = ∂T/∂ψ / cos e
   (horizontal, across), E = ∂T/∂e (pitch normal) and χ' = −ψ'(s)·sin e (no spin about T); χ(0) aligns the section
   axes with the bend directions where the bends are tightest (in practice χ ≈ 0: the bends are nearly planar).
   SECTION: ellipse |x/a|² + |y/b|² = 1 in (Wd, Hd); a = across, b = in the plane of the down→forward bend. Each
   runs MONOTONICALLY from 0.0715 to riEnd with one smootherstep window, so neither axis ever reverses.
   The free constants v = [l1, r2, lb, x0, pp, l0] are chosen by a small search (grid + pattern search) that
   maximises the worst R/D under the hard constraints, with a small charge for steep section changes and for an
   Idelchik-based loss estimate. See DESIGN.md.
   ============================================================================================= */

function ws_S(x) { if (x <= 0) return 0; if (x >= 1) return 1; return x * x * x * (x * (6 * x - 15) + 10); }
function ws_dS(x) { if (x <= 0 || x >= 1) return 0; const y = x * (1 - x); return 30 * y * y; }
function ws_IS(x) { if (x <= 0) return 0; if (x >= 1) return x - 0.5; const x2 = x * x; return x2 * x2 * (x * (x - 3) + 2.5); } // ∫0^x S
function ws_now() { return typeof performance !== 'undefined' && performance && performance.now ? performance.now() : Date.now(); }
function ws_cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }

// Gauss–Legendre nodes/weights on [0, 1]: 16-point (computed once) and 3-point
function ws_gl16() {
  if (ws_gl16.c) return ws_gl16.c;
  const n = 16, x = [], w = [];
  for (let i = 1; i <= n; i++) {
    let z = Math.cos((Math.PI * (i - 0.25)) / (n + 0.5)), pp = 1;
    for (let it = 0; it < 100; it++) {
      let p1 = 1, p2 = 0;
      for (let j = 1; j <= n; j++) { const p3 = p2; p2 = p1; p1 = ((2 * j - 1) * z * p2 - (j - 1) * p3) / j; }
      pp = (n * (z * p1 - p2)) / (z * z - 1);
      const z1 = z; z = z1 - p1 / pp;
      if (Math.abs(z - z1) < 1e-15) break;
    }
    x.push((1 - z) / 2); w.push(1 / ((1 - z * z) * pp * pp));
  }
  ws_gl16.c = { x, w };
  return ws_gl16.c;
}
function ws_gl3() { const d = Math.sqrt(0.6) / 2; return { x: [0.5 - d, 0.5, 0.5 + d], w: [5 / 18, 8 / 18, 5 / 18] }; }

/* ---------------- the job: routes, geometry, rules ---------------- */
function ws_route(route) {
  if (route === 'pvc') return { r: 0.080, riEnd: 0.0768, socket: true };
  if (route === 'pvc100') return { r: 0.055, riEnd: 0.0518, socket: true };
  if (route === 'flex') return { r: 0.100, riEnd: 0.0715, socket: false };
  return null;
}
function ws_rules(over) {
  return Object.assign({
    inside: 0.004,          // m: inside radius of every bend at the outer wall (R − outer half-depth along the normal)
    ceilMargin: 0.0008,     // m below the flange underside (phased in: the wall leaves the flange at half the duct's descent)
    brick: 0.002,           // m off the brick
    expandDeg: 7,           // max wall angle of a growing axis, and of the equivalent cone (area growth)
    contractDeg: 30,        // max wall angle of a shrinking axis (peak of the smootherstep; 60° included, a smooth nozzle)
    rampMin: 0.2 * 0.143,   // m: shortest curvature ramp (pitch onset, pitch ease-off, plan ease-off), 0.2 × inlet D
    planEase: 0.4,          // the plan bend eases off over at least 40 % of its length (and ramps up as gently when held)
    lossWeight: 0.05,       // secondary score: estimated loss coefficient (0.1 of K is worth 0.005 of R/D)
    tol: 1e-7,              // m, numerical tolerance on the checks
  }, over || {});
}
function ws_geom(p, gap) {
  const W = p.W ?? 1.608, H = p.H ?? 2.665, xv = p.xv ?? 1.388, zv = p.zv ?? 0.42;
  const fall = p.fall ?? Math.tan(Math.PI / 180), Lz = p.Lz ?? 0.22, route = p.route ?? 'pvc';
  const R = ws_route(route);
  if (!R) return null;
  const r0 = 0.0715, t = 0.003, rules = ws_rules(p.rules);
  const xe = W - R.r - 0.013, zE = zv + Lz, ye = H - gap - R.r - Lz * fall;
  return {
    W, H, xv, zv, fall, Lz, route, gap, r: R.r, riEnd: R.riEnd, r0, t, rules,
    tEnd: R.socket ? R.r + 0.0003 + t - R.riEnd : t,
    C0: [xv, H - 0.003, zv], C1: [xe, ye, zE], Dy: H - 0.003 - ye, dx: xe - xv, dz: Lz,
    yFl: H - 0.003, xLim: W - rules.brick, Th: Math.PI / 2 - Math.atan(fall), phiF: Math.atan(fall),
    shrink: R.riEnd < r0 - 1e-9, grow: R.riEnd > r0 + 1e-9,
  };
}
function ws_wall(G, u) { return G.t + (G.tEnd - G.t) * ws_S((u - 0.8) / 0.2); }

/* ---------------- the laws ---------------- */
// pitch-rate trapezoid on x = s/Lt ∈ [0, 1] and its integral
// (r1 = 0 allowed: the rate then starts at full value)
function ws_turnK(x, r1, r2) { if (x < 0 || x > 1) return 0; if (x < r1) return ws_S(x / r1); if (x > 1 - r2) return ws_S((1 - x) / r2); return 1; }
function ws_turnJ(x, r1, r2) {
  const J1 = 1 - 0.5 * (r1 + r2);
  if (x <= 0) return 0;
  if (x >= 1) return J1;
  if (x < r1) return r1 * ws_IS(x / r1);
  if (x > 1 - r2) return J1 - r2 * ws_IS((1 - x) / r2);
  return 0.5 * r1 + (x - r1);
}
/* plan law on x = σ/Σ: out[0] = G(x) (0 → 1), out[1] = G'(x). The heading is held for x < x0, then the plan bend
   runs on y = (x − x0)/(1 − x0) with the same smooth-trapezoid rate as the pitch: ramp-up share p1 (0 when x0 = 0:
   the plan curvature may start at once, it costs nothing while the duct is still vertical), ease-off share p2. */
function ws_planGg(x, pl, out) {
  const x0 = pl.x0, p1 = pl.p1, p2 = pl.p2, w = 1 - x0, J1 = 1 - 0.5 * (p1 + p2);
  if (x >= 1) { out[0] = 1; out[1] = 0; return; }
  if (x <= x0) { out[0] = 0; out[1] = x0 > 0 || p1 > 0 ? 0 : 1 / (w * J1); return; }
  const y = (x - x0) / w;
  out[0] = ws_turnJ(y, p1, p2) / J1;
  out[1] = ws_turnK(y, p1, p2) / (w * J1);
}
function ws_planLaw(x0, pp) { return x0 > 1e-9 ? { x0, p1: Math.min(0.5, pp), p2: Math.min(0.5, pp) } : { x0: 0, p1: 0, p2: pp }; }

/* normalised pitch turn: θ(x) (0 → Θ) and θ'(x) on x ∈ [0, 1], plus ct = ∫sin θ, st = ∫cos θ (horizontal and
   vertical travel per unit turn length). beta > 0: the section's b shrinks over x ∈ [0, β] (b0 → b1) and the rate
   carries the factor w = (b0 + c)/(b + c); otherwise w ≡ 1 and everything is closed form. */
function ws_turnProfile(Th, r1, r2, beta, b0, b1, c, M) {
  const gl = ws_gl16();
  let th, rate, peak;
  if (!(beta > 0) || Math.abs(b1 - b0) < 1e-12) {
    const J1 = 1 - 0.5 * (r1 + r2);
    th = (x) => (Th * ws_turnJ(x, r1, r2)) / J1;
    rate = (x) => (Th * ws_turnK(x, r1, r2)) / J1;
    peak = Th / J1;
    beta = 0;
  } else {
    M = M || 96;
    const q = (x) => (ws_turnK(x, r1, r2) * (b0 + c)) / (b0 + (b1 - b0) * ws_S(x / beta) + c);
    const g3 = ws_gl3(), J = new Float64Array(M + 1), Q = new Float64Array(M + 1);
    for (let i = 0; i < M; i++) {
      const a = i / M;
      let v = 0;
      for (let k = 0; k < 3; k++) v += g3.w[k] * q(a + g3.x[k] / M);
      J[i + 1] = J[i] + v / M; Q[i] = q(a);
    }
    Q[M] = 0;
    const sc = Th / J[M], hM = 1 / M;
    th = (x) => {
      if (x <= 0) return 0;
      if (x >= 1) return Th;
      const f0 = x * M, i = Math.min(M - 1, Math.floor(f0)), f = f0 - i, f2 = f * f, f3 = f2 * f;
      return sc * ((2 * f3 - 3 * f2 + 1) * J[i] + (f3 - 2 * f2 + f) * hM * Q[i] + (-2 * f3 + 3 * f2) * J[i + 1] + (f3 - f2) * hM * Q[i + 1]);
    };
    rate = (x) => sc * q(x);
    peak = null; // found on demand (ws_peak)
  }
  let ct = 0, st = 0;
  const c1 = Math.min(r1, 1 - r2), c2 = 1 - r2, cb = beta > 0 && beta < 1 ? beta : -1;
  const piece = (a, b) => {
    if (cb > a && cb < b) { piece(a, cb); piece(cb, b); return; }
    if (b - a <= 1e-12) return;
    for (let k = 0; k < 16; k++) { const v = th(a + (b - a) * gl.x[k]), w = (b - a) * gl.w[k]; ct += w * Math.sin(v); st += w * Math.cos(v); }
  };
  piece(0, c1); piece(c1, c2); piece(c2, 1);
  return { th, rate, peak, ct, st, r1, r2, beta };
}
function ws_peak(prof) {
  if (prof.peak === null) { let pk = 0; for (let i = 0; i <= 2000; i++) pk = Math.max(pk, prof.rate(i / 2000)); prof.peak = pk; }
  return prof.peak;
}

/* plan curve: heading ψ0 and horizontal length Σ that reach the plan offset (dx, dz) with heading 0 at the end */
function ws_planSolve(dx, dz, pl) {
  const ax = Math.abs(dx), sx = dx < 0 ? -1 : 1;
  if (!(dz > 0)) return null;
  if (ax < 1e-9) return { psi0: 0, Sig: dz, pl };
  const w = 1 - pl.x0, cuts = [0, pl.x0, pl.x0 + pl.p1 * w, 1 - pl.p2 * w, 1].filter((v, i, a) => i === 0 || v > a[i - 1] + 1e-12);
  // quadrature nodes of the law once: m(x) = 1 − G(x)
  const gl = ws_gl16(), gg = [0, 0], mx = [], wx = [];
  for (let sgm = 0; sgm + 1 < cuts.length; sgm++) {
    const a = cuts[sgm], b = cuts[sgm + 1];
    for (let k = 0; k < 16; k++) { ws_planGg(a + (b - a) * gl.x[k], pl, gg); mx.push(1 - gg[0]); wx.push((b - a) * gl.w[k]); }
  }
  const nq = mx.length, f = [0, 0, 0, 0];
  // Fs = ∫sin(p·m), Fc = ∫cos(p·m) and their p-derivatives; chord angle φ(p) = atan2(Fs, Fc)
  const F = (p) => {
    let fs = 0, fc = 0, ds = 0, dc = 0;
    for (let k = 0; k < nq; k++) { const a = p * mx[k], sn = Math.sin(a), cs = Math.cos(a), w = wx[k]; fs += w * sn; fc += w * cs; ds += w * mx[k] * cs; dc -= w * mx[k] * sn; }
    f[0] = fs; f[1] = fc; f[2] = ds; f[3] = dc;
    return Math.atan2(fs, fc);
  };
  const target = Math.atan2(ax, dz);
  let lo = 0, hi = 0.95 * Math.PI;
  if (F(hi) < target) return null;
  // Newton on φ(p) = target, safeguarded by bisection
  let p = Math.min(hi, 2 * target);
  for (let it = 0; it < 40; it++) {
    const r = F(p) - target;
    if (r > 0) hi = p; else lo = p;
    if (Math.abs(r) < 1e-14) break;
    const dphi = (f[1] * f[2] - f[0] * f[3]) / (f[0] * f[0] + f[1] * f[1]);
    let np = p - r / dphi;
    if (!(np > lo && np < hi)) np = 0.5 * (lo + hi);
    if (Math.abs(np - p) < 1e-15) { p = np; break; }
    p = np;
  }
  F(p);
  return { psi0: sx * p, Sig: Math.hypot(dx, dz) / Math.hypot(f[0], f[1]), pl };
}

/* ---------------- centre line + frame tables (N uniform steps in s) ---------------- */
function ws_buildPath(G, plan, prof, N, l0) {
  const { phiF, Th } = G, sF = Math.sin(phiF), cF = Math.cos(phiF);
  l0 = Math.max(0, l0 || 0);
  const Dy = G.Dy - l0, det = prof.ct * sF - prof.st * cF;
  // (vertical lead-in l0, then) Lt·ct + Ls·cos φf = Σ ;  Lt·st + Ls·sin φf = drop − l0
  const Lt = (plan.Sig * sF - Dy * cF) / det, Ls = (prof.ct * Dy - prof.st * plan.Sig) / det;
  if (!(Lt > 0)) return { ok: false, fail: 'no turn length lands on the outlet' };
  if (!(Ls > -1e-9)) return { ok: false, fail: `the turn needs ${((Lt * prof.ct - plan.Sig) * 1000).toFixed(0)} mm more forward run than Lz allows`, short: Lt * prof.ct - plan.Sig };
  const L = l0 + Lt + Math.max(0, Ls), { psi0, Sig, pl } = plan, th = prof.th, gg = [0, 0], Le = l0 + Lt;
  const n1 = N + 1, h = L / N;
  const S = new Float64Array(n1), SG = new Float64Array(n1), X = new Float64Array(n1), Y = new Float64Array(n1), Z = new Float64Array(n1), CH = new Float64Array(n1);
  const TH = new Float64Array(n1), KE = new Float64Array(n1), PS = new Float64Array(n1), DP = new Float64Array(n1);
  const thAt = (s) => (s <= l0 ? 0 : s < Le ? th((s - l0) / Lt) : Th);
  // state [σ, x, y, z, χ]; derivative (χ' = −ψ'(s)·sin e: rotation-minimising)
  const d = new Float64Array(20);
  const der = (s, sg, o) => {
    const t = thAt(s), ce = Math.sin(t), se = -Math.cos(t);
    ws_planGg(sg <= 0 ? 0 : sg >= Sig ? 1 : sg / Sig, pl, gg);
    const ps = psi0 * (1 - gg[0]), dps = (-psi0 * gg[1]) / Sig;
    d[o] = ce; d[o + 1] = ce * Math.sin(ps); d[o + 2] = se; d[o + 3] = ce * Math.cos(ps); d[o + 4] = -dps * ce * se;
  };
  let s0 = 0, s1 = G.C0[0], s2 = G.C0[1], s3 = G.C0[2], s4 = 0;
  X[0] = s1; Y[0] = s2; Z[0] = s3;
  for (let i = 0; i < N; i++) {
    const s = i * h;
    der(s, s0, 0);
    der(s + h / 2, s0 + (h / 2) * d[0], 5);
    der(s + h / 2, s0 + (h / 2) * d[5], 10);
    der(s + h, s0 + h * d[10], 15);
    const k = h / 6;
    s0 += k * (d[0] + 2 * d[5] + 2 * d[10] + d[15]); s1 += k * (d[1] + 2 * d[6] + 2 * d[11] + d[16]);
    s2 += k * (d[2] + 2 * d[7] + 2 * d[12] + d[17]); s3 += k * (d[3] + 2 * d[8] + 2 * d[13] + d[18]); s4 += k * (d[4] + 2 * d[9] + 2 * d[14] + d[19]);
    S[i + 1] = (i + 1) * h; SG[i + 1] = s0; X[i + 1] = s1; Y[i + 1] = s2; Z[i + 1] = s3; CH[i + 1] = s4;
  }
  S[N] = L;
  const res = [G.C1[0] - X[N], G.C1[1] - Y[N], G.C1[2] - Z[N]];
  for (let i = 0; i <= N; i++) {
    const s = S[i];
    TH[i] = thAt(s); KE[i] = s > l0 && s < Le ? prof.rate((s - l0) / Lt) / Lt : 0;
    ws_planGg(i === N ? 1 : Math.min(1, Math.max(0, SG[i] / Sig)), pl, gg);
    PS[i] = psi0 * (1 - gg[0]); DP[i] = (-psi0 * gg[1]) / Sig;
    const b = ws_S(s / L);
    X[i] += res[0] * b; Y[i] += res[1] * b; Z[i] += res[2] * b;
  }
  // section orientation: 4θ circular mean of the bend direction in the section frame, weights κ⁴
  let sw = 0, cw = 0;
  for (let i = 0; i <= N; i++) {
    const ce = Math.sin(TH[i]), kp = ce * ce * DP[i], ke = KE[i], k2 = ke * ke + kp * kp;
    if (k2 < 1e-12) continue;
    const beta = Math.atan2(kp, ke) + CH[i], w = k2 * k2;
    sw += w * Math.sin(4 * beta); cw += w * Math.cos(4 * beta);
  }
  const chi0 = sw || cw ? -0.25 * Math.atan2(sw, cw) : 0;
  for (let i = 0; i <= N; i++) CH[i] += chi0;
  return { ok: true, prof, plan, l0, Lt, Ls: Math.max(0, Ls), L, N, h, chi0, res, S, SG, X, Y, Z, CH, TH, KE, PS, DP };
}

/* ---------------- section schedules (a across along Wd, b in the bend plane along Hd) ---------------- */
function ws_win(v0, v1, u0, u1) {
  if (Math.abs(v1 - v0) < 1e-12 || !(u1 > u0)) return { f: () => v0, d: () => 0, v0, v1, u0: 0, u1: 1 };
  const w = u1 - u0;
  return { f: (u) => v0 + (v1 - v0) * ws_S((u - u0) / w), d: (u) => ((v1 - v0) * ws_dS((u - u0) / w)) / w, v0, v1, u0, u1 };
}
function ws_sectionVariants(G, P) {
  const a0 = G.r0, a1 = G.riEnd, L = P.L, R = G.rules;
  if (!G.grow && !G.shrink) return [{ kind: 'round', A: ws_win(a0, a0, 0, 1), B: ws_win(a0, a0, 0, 1) }];
  if (G.grow) {
    // b keeps the inlet size until the turn starts to ease off, then grows; a grows over the whole length
    const uh = (P.l0 + P.Lt * (1 - P.prof.r2)) / L, ut = (P.l0 + P.Lt) / L;
    const lmin = (1.875 * (a1 - a0)) / Math.tan((R.expandDeg * Math.PI) / 180) / L;
    return [uh, ut].map((ub) => ({ kind: 'grow', A: ws_win(a0, a1, 0, 1), B: ws_win(a0, a1, Math.max(0, Math.min(ub, 1 - lmin)), 1) }));
  }
  // reduction: b over the first β of the turn (the turn rate follows it), then a over the rest of the length
  // (a shrinking straight after b keeps the section from staying oblong; holding a until after the plan bend saves
  // only ~1 % of the loss estimate and runs the duct against the brick margin)
  const ub0 = P.l0 / L, ub1 = (P.l0 + P.prof.beta * P.Lt) / L;
  return [{ kind: 'shrink', A: ws_win(a0, a1, ub1, 1), B: ws_win(a0, a1, ub0, ub1) }];
}

/* ---------------- constraints and loss heuristics on the path's nodes ---------------- */
// path-only quantities per node (shared by all section variants of a path)
function ws_prep(P) {
  if (P.pre) return P.pre;
  const n1 = P.N + 1, o = {};
  for (const k of ['ce', 'se', 'kp', 'k', 'sb', 'cb', 'sc', 'cc', 'sp', 'cp']) o[k] = new Float64Array(n1);
  for (let i = 0; i < n1; i++) {
    const ce = Math.sin(P.TH[i]), se = -Math.cos(P.TH[i]), kp = ce * ce * P.DP[i], ke = P.KE[i], k = Math.hypot(ke, kp), chi = P.CH[i];
    o.ce[i] = ce; o.se[i] = se; o.kp[i] = kp; o.k[i] = k; o.sc[i] = Math.sin(chi); o.cc[i] = Math.cos(chi);
    if (k > 1e-6) { const beta = Math.atan2(kp, ke) + chi; o.sb[i] = Math.sin(beta); o.cb[i] = Math.cos(beta); }
    o.sp[i] = Math.sin(P.PS[i]); o.cp[i] = Math.cos(P.PS[i]);
  }
  P.pre = o;
  return o;
}
function ws_evaluate(G, P, sec, margin) {
  const R = G.rules, N = P.N, L = P.L, Q = ws_prep(P), insideReq = R.inside + (margin || 0);
  let minRD = Infinity, minIn = Infinity, maxTop = -Infinity, maxX = -Infinity, floorRise = 0, maxExp = 0, maxCon = 0, maxEq = 0, maxAsp = 1, maxAspRate = 0;
  let uMinRD = 0, uMinIn = 0, prevFloor = 0, prevLevel = false, minRDpitch = Infinity, minRDplan = Infinity;
  // loss estimate (referred to the inlet velocity): Idelchik's 90° bend factor B1(R/D) applied per radian of turn,
  // B1 = 0.21 (R/D)^-2.5 below R/D = 1 and 0.21 (R/D)^-0.5 above, plus wall friction λ = 0.02; × (A_in/A)²
  let kBend = 0, kFric = 0, turn = 0, phaseOver = -Infinity;
  const A0 = G.r0 * G.r0;
  for (let i = 0; i <= N; i++) {
    const u = P.S[i] / L, a = sec.A.f(u), b = sec.B.f(u), t = ws_wall(G, u), at_ = a + t, bt = b + t;
    const ce = Q.ce[i], se = Q.se[i], kp = Q.kp[i], ke = P.KE[i], k = Q.k[i], sc = Q.sc[i], cc = Q.cc[i];
    if (k > 1e-6) {
      const sb = Q.sb[i], cb = Q.cb[i];
      const rd = 1 / (2 * k * Math.sqrt(a * a * sb * sb + b * b * cb * cb));
      if (rd < minRD) { minRD = rd; uMinRD = u; }
      if (Math.abs(ke) >= Math.abs(kp)) minRDpitch = Math.min(minRDpitch, rd); else minRDplan = Math.min(minRDplan, rd);
      const ins = 1 / k - Math.sqrt(at_ * at_ * sb * sb + bt * bt * cb * cb);
      if (ins < minIn) { minIn = ins; uMinIn = u; }
      const wq = (i === 0 || i === N ? 0.5 : 1) * P.h, vr = (A0 / (a * b)) ** 2;
      kBend += ((rd < 1 ? 0.21 * rd ** -2.5 : 0.21 / Math.sqrt(rd)) * k * wq * vr) / (Math.PI / 2);
      turn += k * wq;
    }
    kFric += ((i === 0 || i === N ? 0.5 : 1) * P.h * 0.02 * (A0 / (a * b)) ** 2) / (2 * Math.sqrt(a * b));
    const yC = P.Y[i], xC = P.X[i];
    const top = yC + ce * Math.sqrt(at_ * at_ * sc * sc + bt * bt * cc * cc), drop = G.yFl - yC;
    // full limit (flange underside − 0.8 mm) once the centre is 1.6 mm down; before that the margin is phased in
    if (drop >= 2 * R.ceilMargin) maxTop = Math.max(maxTop, top - (G.yFl - R.ceilMargin));
    else if (i > 0) phaseOver = Math.max(phaseOver, top - (G.yFl - 0.5 * drop));
    const sp = Q.sp[i], cp = Q.cp[i], Wx = cc * cp - sc * se * sp, Hx = -sc * cp - cc * se * sp;
    maxX = Math.max(maxX, xC + Math.sqrt(at_ * at_ * Wx * Wx + bt * bt * Hx * Hx) - G.xLim);
    const floor = yC - ce * Math.sqrt(a * a * sc * sc + b * b * cc * cc);
    if (i > 0 && prevLevel) floorRise = Math.max(floorRise, floor - prevFloor);
    prevFloor = floor; prevLevel = P.TH[i] >= Math.PI / 4 - 1e-12; // tangent within 45° of horizontal
    const da = sec.A.d(u) / L, db = sec.B.d(u) / L, req = Math.sqrt(a * b), dreq = (da * b + a * db) / (2 * req);
    if (da > maxExp) maxExp = da;
    if (db > maxExp) maxExp = db;
    if (-da > maxCon) maxCon = -da;
    if (-db > maxCon) maxCon = -db;
    if (dreq > maxEq) maxEq = dreq;
    maxAsp = Math.max(maxAsp, a / b, b / a);
    maxAspRate = Math.max(maxAspRate, Math.abs(da / a - db / b));
  }
  const deg = (v) => (Math.atan(v) * 180) / Math.PI;
  const pl = P.plan.pl, pw = (1 - pl.x0) * P.plan.Sig;
  const ramps = Math.min(P.prof.r1 * P.Lt, P.prof.r2 * P.Lt, pl.p2 * pw, pl.x0 > 0 ? pl.p1 * pw : Infinity);
  const m = {
    minRoverD: minRD, uMinRoverD: uMinRD, minRoverD_pitch: minRDpitch, minRoverD_plan: minRDplan,
    minInside_mm: minIn * 1000, uMinInside: uMinIn, maxTopAboveLimit_mm: maxTop * 1000, maxXOverBrick_mm: maxX * 1000, floorRise_mm: floorRise * 1000,
    maxAreaGrowthHalfAngleDeg: deg(Math.max(0, maxEq)), maxAxisGrowthDeg: deg(maxExp), maxAxisShrinkDeg: deg(maxCon),
    maxAspect: maxAsp, maxAspectRate_perM: maxAspRate, minRamp_mm: ramps * 1000,
    totalTurnDeg: (turn * 180) / Math.PI, lossK_bend: kBend, lossK_fric: kFric, lossK_est: kBend + kFric,
  };
  const why = [];
  if (!(minIn >= insideReq - R.tol)) why.push(`inside radius ${(minIn * 1000).toFixed(1)} mm < ${(R.inside * 1000).toFixed(0)} mm`);
  if (!(maxTop <= R.tol)) why.push(`outer wall ${(maxTop * 1000).toFixed(1)} mm above the ceiling limit`);
  if (!(phaseOver <= R.tol)) why.push(`outer wall rises off the flange line near the inlet (${(phaseOver * 1000).toFixed(2)} mm)`);
  if (!(maxX <= R.tol)) why.push(`outer wall ${(maxX * 1000).toFixed(1)} mm into the brick margin`);
  if (!(floorRise <= R.tol)) why.push(`floor rises ${(floorRise * 1000).toFixed(2)} mm once within 45° of level`);
  if (deg(maxExp) > R.expandDeg + 1e-6 || m.maxAreaGrowthHalfAngleDeg > R.expandDeg + 1e-6) why.push(`enlargement steeper than ${R.expandDeg}°`);
  if (deg(maxCon) > R.contractDeg + 1e-6) why.push(`reduction steeper than ${R.contractDeg}°`);
  if (ramps < R.rampMin - 1e-4) why.push(`curvature ramp ${(ramps * 1000).toFixed(0)} mm < ${(R.rampMin * 1000).toFixed(0)} mm`);
  const viol = Math.max(0, R.rampMin - 1e-4 - ramps) + Math.max(0, insideReq - minIn) + Math.max(0, maxTop) + Math.max(0, phaseOver) + Math.max(0, maxX) + Math.max(0, floorRise) +
    0.001 * Math.max(0, deg(maxCon) - R.contractDeg) + 0.001 * Math.max(0, deg(maxExp) - R.expandDeg);
  return { feasible: why.length === 0, why, viol, m };
}

/* ---------------- search over the shape constants ---------------- */
// one scalar: worst R/D, less a small charge for steep section changes (10° of axis wall angle = 0.004 of R/D)
function ws_score(ev, R) {
  if (!ev.feasible) return -10 - ev.viol * 100;
  return ev.m.minRoverD - 0.0004 * Math.max(ev.m.maxAxisShrinkDeg, ev.m.maxAxisGrowthDeg) - (R ? R.lossWeight : 0.05) * ev.m.lossK_est;
}
function ws_lbMin(G) { return G.shrink ? (1.875 * (G.r0 - G.riEnd)) / Math.tan((G.rules.contractDeg * Math.PI) / 180) : 0; }
function ws_newCtx(N, M) { return { plans: new Map(), seen: new Map(), paths: 0, evals: 0, fail: null, N: N || 40, M: M || 40 }; }
// v = [l1 (pitch onset length, m), r2 (pitch ease-off share), lb (b-reduction length, m; 0 = none),
//      x0 (share of the plan length with the heading held), pp (plan ease-off share), l0 (vertical lead-in, m)]
function ws_try(G, ctx, v) {
  const R = G.rules, l1 = v[0], r2 = v[1], lb = v[2], x0 = v[3], pp = v[4], l0 = v[5] || 0;
  const key = `${Math.round(v[0] * 1e7)}|${Math.round(v[1] * 1e6)}|${Math.round(v[2] * 1e7)}|${Math.round(v[3] * 1e6)}|${Math.round(v[4] * 1e6)}|${Math.round((v[5] || 0) * 1e7)}`;
  if (ctx.seen.has(key)) return ctx.seen.get(key);
  ctx.seen.set(key, null);
  if (!(l1 >= R.rampMin - 1e-12) || r2 < 0.08 || r2 > 0.92 || lb < 0 || x0 < 0 || x0 > 0.85 || pp < R.planEase - 1e-12 || pp > 1 || l0 < 0 || l0 > 0.6 * G.Dy) return null;
  if (G.shrink && lb < ws_lbMin(G) - 1e-12) return null;
  const pk = `${Math.round(x0 * 1e6)}|${Math.round(pp * 1e6)}`;
  let plan = ctx.plans.get(pk);
  if (plan === undefined) { plan = ws_planSolve(G.dx, G.dz, ws_planLaw(x0, pp)); ctx.plans.set(pk, plan); }
  if (!plan) { ctx.fail = 'the plan offset cannot be reached with the outlet heading'; return null; }
  // r1 = l1/Lt and β = lb/Lt by fixed point (Lt depends only weakly on them)
  const sF = Math.sin(G.phiF), cF = Math.cos(G.phiF), c = G.t + R.inside;
  let r1 = ctx.r1 || 0.2, beta = lb > 0 ? ctx.beta || 0.4 : 0, prof = null;
  for (let it = 0; it < 6; it++) {
    prof = ws_turnProfile(G.Th, r1, r2, beta, G.r0, G.riEnd, c, 24);
    const Lt = (plan.Sig * sF - (G.Dy - l0) * cF) / (prof.ct * sF - prof.st * cF);
    if (!(Lt > 0)) return null;
    const nr1 = l1 / Lt, nb = lb > 0 ? Math.min(1 - 1e-6, lb / Lt) : 0, done = Math.abs(nr1 - r1) < 2e-5 && Math.abs(nb - beta) < 2e-5;
    r1 = nr1; beta = nb;
    if (done) break;
  }
  if (!(r1 > 0.01) || r1 + r2 > 0.97) return null;
  ctx.r1 = r1; ctx.beta = beta;
  prof = ws_turnProfile(G.Th, r1, r2, beta, G.r0, G.riEnd, c, ctx.M);
  const P = ws_buildPath(G, plan, prof, ctx.N, l0);
  ctx.paths++;
  if (!P.ok) { ctx.fail = ctx.fail || P.fail; return null; }
  let best = null;
  for (const sec of ws_sectionVariants(G, P)) {
    const ev = ws_evaluate(G, P, sec, 0.00015); // coarse grid: keep 0.15 mm in hand for the fine check
    ctx.evals++;
    const cand = { v: v.slice(), P, sec, ev, score: ws_score(ev, G.rules) };
    if (!best || cand.score > best.score) best = cand;
  }
  ctx.seen.set(key, best);
  return best;
}
// pattern search from a start point, steps halving
function ws_refine(G, ctx, best, step0, rounds) {
  let step = step0.slice();
  for (let r = 0; r < rounds; r++) {
    let moved = true, guard = 0;
    while (moved && guard++ < 10) {
      moved = false;
      for (let i = 0; i < step.length; i++) for (const sg of [1, -1]) {
        if (!(step[i] > 0)) continue;
        const v = best.v.slice(); v[i] += sg * step[i];
        const cand = ws_try(G, ctx, v);
        if (cand && cand.score > best.score + 1e-9) { best = cand; moved = true; }
      }
    }
    step = step.map((x) => x / 2);
  }
  return best;
}
function ws_steps(G) { const R = G.rules; return [0.5 * R.rampMin, 0.1, G.shrink ? 0.25 * ws_lbMin(G) : 0, 0.15, 0.15, 0.012]; }
function ws_search(G, opts) {
  opts = opts || {};
  const ctx = ws_newCtx(opts.N, opts.M), R = G.rules, lbm = ws_lbMin(G);
  let best = null;
  if (opts.start) {
    best = ws_try(G, ctx, opts.start);
    if (best) return { best: ws_refine(G, ctx, best, ws_steps(G).map((x) => x / 2), 3), ctx };
  }
  // (the onset always wants to be short and the plan curvature as even as allowed: the grid starts there)
  const L1 = [1.0005 * R.rampMin], R2 = [0.2, 0.45], LB = G.shrink ? [1.0005, 1.5].map((q) => q * lbm) : [0];
  const PL = [[0.3, 1.02 * R.planEase], [0.6, 1.02 * R.planEase]], L0 = [0, 0.03];
  const found = [];
  for (const l1 of L1) for (const r2 of R2) for (const lb of LB) for (const [x0, pp] of PL) for (const l0 of L0) {
    const cand = ws_try(G, ctx, [l1, r2, lb, x0, pp, l0]);
    if (cand) found.push(cand);
  }
  if (!found.length) return { best: null, ctx };
  // refine from the two best grid points (the landscape has a ridge where pitch and plan bends trade run length)
  found.sort((p, q) => q.score - p.score);
  for (const c of found.slice(0, opts.starts || 2)) { const r = ws_refine(G, ctx, c, ws_steps(G), 4); if (!best || r.score > best.score) best = r; }
  return { best, ctx };
}

/* ---------------- public: the model ---------------- */
function whiteShoeModel(p) {
  const T0 = ws_now();
  p = p || {};
  const route = p.route ?? 'pvc', notes = [];
  if (!ws_route(route)) return { ok: false, why: `unknown route '${route}' (use 'pvc', 'pvc100' or 'flex')`, notes, metrics: null };
  const Lz = p.Lz ?? 0.22;
  let gap = p.gap, auto = false;
  if (gap === 'auto' || gap === undefined || gap === null) {
    auto = true;
    const g = whiteShoeMinGap(route, Lz, p);
    if (g === null) { gap = 0.060; notes.push('no feasible gap from 12 to 60 mm: showing the 60 mm design'); } else notes.push(`gap 'auto' → ${((gap = g) * 1000).toFixed(0)} mm (smallest feasible on the 2 mm grid)`);
  }
  if (!(typeof gap === 'number' && isFinite(gap))) return { ok: false, why: `bad gap ${p.gap}`, notes, metrics: null };
  const key = ws_key(p, route, Lz, gap), memo = ws_memo();
  let out = memo.get(key);
  if (!out) {
    const G = ws_geom(Object.assign({}, p, { route, Lz }), gap), pre = [];
    if (Lz < 0.16 - 1e-9 || Lz > 0.40 + 1e-9) pre.push(`Lz = ${Lz} m is outside the designed range 0.16–0.40`);
    if (gap < 0.012 - 1e-9 || gap > 0.060 + 1e-9) pre.push(`gap = ${gap} m is outside the designed range 0.012–0.060`);
    const sr = ws_search(G, { N: 40 });
    out = sr.best ? ws_final(G, sr.best, pre, sr.ctx) : { ok: false, why: sr.ctx.fail || 'no centre line reaches the outlet', gap, notes: pre, metrics: null };
    memo.set(key, out);
    if (memo.size > 300) memo.delete(memo.keys().next().value);
  }
  return Object.assign({}, out, { notes: notes.concat(out.notes || []), gapAuto: auto, buildMs: ws_now() - T0 });
}
function ws_key(p, route, Lz, gap) { return [route, Lz, gap, p.W ?? 1.608, p.H ?? 2.665, p.xv ?? 1.388, p.zv ?? 0.42, p.fall ?? Math.tan(Math.PI / 180), p.rules ? JSON.stringify(p.rules) : ''].join('|'); }
function ws_memo() { if (!ws_memo.m) ws_memo.m = new Map(); return ws_memo.m; }
// rebuild the chosen design on the fine grid (400 steps: the stations of the reported checks) and package it
function ws_final(G, best, pre, ctx) {
  const pr = best.P.prof;
  const prof = ws_turnProfile(G.Th, pr.r1, pr.r2, pr.beta, G.r0, G.riEnd, G.t + G.rules.inside, 256);
  const P = ws_buildPath(G, best.P.plan, prof, 400, best.P.l0);
  let pick = null;
  for (const s of ws_sectionVariants(G, P)) { const ev = ws_evaluate(G, P, s); if (!pick || ws_score(ev, G.rules) > ws_score(pick.ev, G.rules)) pick = { s, ev }; }
  return ws_package(G, P, pick.s, pick.ev, pre, ctx, best.v);
}

function ws_package(G, P, sec, ev, notes, ctx, v) {
  const { L, N, h, Lt, l0 } = P, { psi0, Sig, pl } = P.plan, prof = P.prof, Th = G.Th, gg = [0, 0], Le = l0 + Lt;
  const nodeT = (i) => { const ce = Math.sin(P.TH[i]), se = -Math.cos(P.TH[i]); return [ce * Math.sin(P.PS[i]), se, ce * Math.cos(P.PS[i])]; };
  const chiD = (i) => { const ce = Math.sin(P.TH[i]), se = -Math.cos(P.TH[i]); return -P.DP[i] * ce * se; };
  const at = (u) => {
    u = Math.min(1, Math.max(0, +u || 0));
    const s = u * L, i = Math.min(N - 1, Math.floor(s / h)), f = (s - i * h) / h, f2 = f * f, f3 = f2 * f;
    const h00 = 2 * f3 - 3 * f2 + 1, h10 = (f3 - 2 * f2 + f) * h, h01 = -2 * f3 + 3 * f2, h11 = (f3 - f2) * h;
    // cubic Hermite between nodes: σ (σ' = cos e), χ (χ' closed form), C (C' = T)
    const sg = h00 * P.SG[i] + h10 * Math.sin(P.TH[i]) + h01 * P.SG[i + 1] + h11 * Math.sin(P.TH[i + 1]);
    const chi = h00 * P.CH[i] + h10 * chiD(i) + h01 * P.CH[i + 1] + h11 * chiD(i + 1);
    const Ta = nodeT(i), Tb = nodeT(i + 1);
    const C = [h00 * P.X[i] + h10 * Ta[0] + h01 * P.X[i + 1] + h11 * Tb[0], h00 * P.Y[i] + h10 * Ta[1] + h01 * P.Y[i + 1] + h11 * Tb[1], h00 * P.Z[i] + h10 * Ta[2] + h01 * P.Z[i + 1] + h11 * Tb[2]];
    if (u <= 0) { C[0] = G.C0[0]; C[1] = G.C0[1]; C[2] = G.C0[2]; }
    if (u >= 1) { C[0] = G.C1[0]; C[1] = G.C1[1]; C[2] = G.C1[2]; }
    const th = s <= l0 ? 0 : s < Le ? prof.th((s - l0) / Lt) : Th, ke = s > l0 && s < Le ? prof.rate((s - l0) / Lt) / Lt : 0;
    ws_planGg(u >= 1 ? 1 : Math.min(1, Math.max(0, sg / Sig)), pl, gg);
    const ps = psi0 * (1 - gg[0]), dps = (-psi0 * gg[1]) / Sig;
    const ce = th <= 0 ? 0 : Math.sin(th), se = th <= 0 ? -1 : -Math.cos(th), sp = Math.sin(ps), cp = Math.cos(ps);
    const T = [ce * sp, se, ce * cp], Pv = [cp, 0, -sp], Ev = [-se * sp, ce, -se * cp];
    const cc = Math.cos(chi), sc = Math.sin(chi);
    const Wd = [cc * Pv[0] + sc * Ev[0], cc * Pv[1] + sc * Ev[1], cc * Pv[2] + sc * Ev[2]];
    const Hd = ws_cross(T, Wd), kp = ce * ce * dps;
    const K = [ke * Ev[0] + kp * Pv[0], ke * Ev[1] + kp * Pv[1], ke * Ev[2] + kp * Pv[2]];
    return { C, T, Wd, Hd, a: sec.A.f(u), b: sec.B.f(u), n: 2, K, kappa: Math.hypot(ke, kp), s };
  };
  const wall = (u) => ws_wall(G, Math.min(1, Math.max(0, +u || 0)));
  // monotone checks, 4001 samples
  const dir = Math.sign(G.riEnd - G.r0);
  const bad = (dv, eps) => (dir === 0 ? Math.abs(dv) > eps : dv * dir < -eps);
  let mA = true, mB = true, mAr = true, pa = sec.A.f(0), pb = sec.B.f(0);
  for (let k = 1; k <= 4000; k++) {
    const u = k / 4000, a = sec.A.f(u), b = sec.B.f(u);
    if (bad(a - pa, 1e-13)) mA = false;
    if (bad(b - pb, 1e-13)) mB = false;
    if (bad(a * b - pa * pb, 1e-16)) mAr = false;
    pa = a; pb = b;
  }
  const m = ev.m, deg = (r) => (r * 180) / Math.PI;
  const metrics = Object.assign({
    areaIn: Math.PI * G.r0 * G.r0 * 1e6, areaOut: Math.PI * G.riEnd * G.riEnd * 1e6, // mm²
    floorFalls: m.floorRise_mm <= G.rules.tol * 1000, monotoneA: mA, monotoneB: mB, monotoneArea: mAr, length_mm: L * 1000,
  }, m);
  const design = {
    psi0Deg: deg(psi0), Sigma: Sig, leadIn: l0, Lt, Ls: P.Ls, r1: prof.r1, r2: prof.r2, beta: prof.beta, plan: Object.assign({}, pl), onset_mm: prof.r1 * Lt * 1000, easeOff_mm: prof.r2 * Lt * 1000,
    minTurnR_mm: (1000 * Lt) / ws_peak(prof), chi0Deg: deg(P.chi0), chiEndDeg: deg(P.CH[N]),
    aWindow: [sec.A.u0, sec.A.u1], bWindow: [sec.B.u0, sec.B.u1], section: sec.kind, tEnd: G.tEnd,
    C0: G.C0.slice(), C1: G.C1.slice(), endResidual_m: Math.hypot(P.res[0], P.res[1], P.res[2]), searchPaths: ctx ? ctx.paths : 0, searchEvals: ctx ? ctx.evals : 0, v,
  };
  const n2 = (notes || []).slice();
  n2.push(`axes: a = across (along Wd), b = in the plane of the down→forward bend (along Hd). Inlet: Wd horizontal, ${deg(P.chi0).toFixed(1)}° about T from the plan-across direction; outlet: Wd at ${deg(P.CH[N]).toFixed(1)}° about T from +x (towards the brick), Hd ≈ up`);
  n2.push(`${l0 > 0 ? `straight down ${(l0 * 1000).toFixed(0)} mm, then ` : ''}turn: rate ramps up over ${design.onset_mm.toFixed(0)} mm, tightest R ${design.minTurnR_mm.toFixed(0)} mm, eases off over ${design.easeOff_mm.toFixed(0)} mm (turn ${(Lt * 1000).toFixed(0)} mm), then ${(P.Ls * 1000).toFixed(0)} mm straight at the 1° fall; plan: starts heading ${deg(psi0).toFixed(1)}° towards the brick, ${pl.x0 > 0 ? `held for ${(pl.x0 * Sig * 1000).toFixed(0)} mm of the ${(Sig * 1000).toFixed(0)} mm plan length, then a plan bend back to the run` : `plan curvature from the start over the ${(Sig * 1000).toFixed(0)} mm plan length, easing to 0 over the last ${(pl.p2 * 100).toFixed(0)} %`}`);
  if (sec.kind === 'shrink') n2.push(`reduction: b shrinks over the first ${(sec.B.u1 * L * 1000).toFixed(0)} mm (turn rate scaled to it), then a over the remaining ${((1 - sec.A.u0) * L * 1000).toFixed(0)} mm`);
  if (sec.kind === 'grow') n2.push(`enlargement: a grows over the whole length, b from ${(sec.B.u0 * L * 1000).toFixed(0)} mm (after the tightest part of the turn) to the end`);
  return { ok: ev.feasible, why: ev.feasible ? '' : ev.why.join('; '), gap: G.gap, L, at, wall, metrics, design, notes: n2, route: G.route, Lz: G.Lz };
}

/* ---------------- public: smallest feasible gap (0.002 steps from 0.012, at most 0.060) ----------------
   One full search at a mid gap gives the inside-clearance margin of the best design there; the margin moves
   ≈ 1 mm per mm of gap, which predicts the threshold. Warm-started local searches then confirm it on the
   2 mm grid (step down while feasible, up while not), each confirmed on the fine grid that whiteShoeModel builds;
   the confirmed build is cached so whiteShoeModel does not repeat it. */
function whiteShoeMinGap(route, Lz, base) {
  base = base || {};
  if (!ws_route(route)) return null;
  const memo = ws_memo(), key = 'min|' + ws_key(base, route, Lz, 'auto');
  if (memo.has(key)) return memo.get(key);
  const gapAt = (k) => +(0.012 + 0.002 * k).toFixed(3), inside = ws_rules(base.rules).inside;
  const tried = new Map();
  let start = null;
  const feas = (k, full) => {
    if (tried.has(k)) return tried.get(k);
    const gap = gapAt(k), G = ws_geom(Object.assign({}, base, { route, Lz }), gap);
    const sr = ws_search(G, start && !full ? { N: 40, start } : { N: 40, starts: 1 });
    let best = sr.best;
    // a warm start that comes out infeasible is re-checked with the full grid search (it decides the answer)
    if (start && !full && (!best || !best.ev.feasible)) { const f2 = ws_search(G, { N: 40 }).best; if (f2 && (!best || f2.score > best.score)) best = f2; }
    let ok = false;
    if (best) {
      start = best.v;
      // the coarse search keeps 0.15 mm of inside clearance in hand: within that, the fine check decides
      if (best.ev.feasible || best.ev.viol < 0.0002) {
        const pre = [];
        if (Lz < 0.16 - 1e-9 || Lz > 0.40 + 1e-9) pre.push(`Lz = ${Lz} m is outside the designed range 0.16–0.40`);
        const fin = ws_final(G, best, pre, sr.ctx);
        if (fin.ok) { ok = true; memo.set(ws_key(base, route, Lz, gap), fin); }
      }
    }
    const r = { ok, best };
    tried.set(k, r);
    return r;
  };
  const margin = (r) => (r.best ? r.best.ev.m.minInside_mm / 1000 - inside : -0.05);
  const r6 = feas(6, true);
  // predicted threshold: clearance margin / (≈ 1.0 mm per mm of gap), in 2 mm steps, rounded towards feasible
  const m6 = margin(r6);
  let k = m6 >= 0 ? 6 - Math.floor(m6 / 1.0 / 0.002) : 6 + Math.ceil(-m6 / 1.0 / 0.002);
  if (!r6.ok && k <= 6) k = 7;
  k = Math.max(0, Math.min(24, k));
  let res = null;
  if (feas(k).ok) {
    while (k > 0 && feas(k - 1).ok) k--;
    res = gapAt(k);
  } else {
    while (k < 24 && !feas(k + 1).ok) k++;
    res = k < 24 ? gapAt(k + 1) : null;
  }
  memo.set(key, res);
  return res;
}
