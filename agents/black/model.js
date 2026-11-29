/* =============================================================================================
   THE BLACK SLOT TRANSITION, v2: walls first (pure function; no imports, no DOM, no THREE).
   Units: metres, world axes (x across towards the brick, y up, z forward along the run).

   slotTransitionModel(p) -> { ok, why, L, at(u), wall(u), ring(u, N, outer, phase), metrics, rows, design, notes }
   (p.topFree: let the top wall dip once, section 6)

   The user's rule: a wall never gives back an extreme it has reached, and walls run as straight as the ends allow.
   So the model is built from the four walls of the bore, and the centre line and the section follow from them.

   1. SCHEDULES. A "smooth trapezoid" W(v) on a window [v0, 1] (v = (z - zT)/Lb): its rate W' ramps up, holds, ramps
      down; each ramp is itself trapezoidal in acceleration (bs_ramp), so W is straight in the middle, C3, with zero
      slope and curvature at both ends. Closed form (piecewise polynomial), with int W too. Its peak rate 1/(L J1) is
      the wall's straightness: every wall's peak rate is held to rhoMax (1.6) x its mean rate over the run.
      WX (room side) runs on [0, 1]; WY (brick side, top, floor, wall taper) on [y0, 1]: for a contraction it waits
      (y0 >= 0.02) so the section narrows before it deepens.
   2. WALLS (inner bore, per section; each a monotone function of v for ANY design constants):
        room  Xr = Xr0 + dXr WX                         brick Xb = Xb0 + dXb WB,  WB = beta WX + (1 - beta) WY
        top   Yt = y + hy                               floor Yf = y - hy
      with the centre line and half-extents in closed form:
        x = xr + (dXb WB + dXr WX)/2       y = yT - fall Lb E(v) + (yc1 - yT + fall Lb E(1)) WY       z = zT + Lb v
        hx = r0 + (dXb WB - dXr WX)/2      hy = r0 / sqrt(1 + (fall Lb E')^2 / (Lb^2 + x'^2)) + (b1 - r0)((1 - kap) WY + kap WX)
      E fades the pipe's 1 deg fall: over the first 6 mm when the top must rise (else it would dip), on WY otherwise.
      The first term of hy keeps the round bore exactly round while it levels and tilts; kap = 2e-4 opens top and floor
      symmetrically with the room side so b grows from the start.
   3. FRAME (long axis kept parallel to the brick plane): Hd = normalize(0, Tz, -Ty), Wd = Hd x T (so Hd = T x Wd).
      The section's x half-extent is then exactly a sqrt(1 - Tx^2): a = hx / sqrt(1 - Tx^2) exactly; b follows from hy by
      the superellipse support function (a coupling of a few 0.1 % through the small Wd.y).
   4. SHAPE. ln K(n) (area factor, pi at n = 2 .. 3.943 at n = 10) follows D = ln(hx hy / Tz) = ln(a b) less that coupling:
      contraction (pvc, flex): ln K = ln pi + c (D0 - D), c = dlnK / (D0 - D1) < 1, so the corners square up exactly as the
      section shrinks and the area is monotone whenever a b is; expansion (pvc100): ln K grows wherever D falls (a
      smooth positive part of -D', integrated) plus what is left of the budget on WX, so the area can only grow.
   5. WALL THICKNESS t(u): the outer surface is the inner grown by t on both semi-axes; t is set so that one outer pair
      is exactly inner +/- tau, tau going from the socket's (r + 3.3 mm) outer to 2 mm at the flange on WY: the x pair
      (t = tau / sqrt(1 - Tx^2)) when the top falls far, else the y pair (t by Newton). The other pair carries the
      section's tilt ripple (<= ~0.05 mm), which is checked.
   The design constants (y0, r1x, r2x and the split of WY's ramps) are searched at construction: straightness first,
   then the Idelchik bend loss, under every hard constraint (inside >= 4 mm, a b n area monotone, walls monotone,
   nothing past zF0). Only if nothing passes at rhoMax is the cap relaxed (1.8, 2.0, 2.4); else ok:false.
   6. TOP FREE (p.topFree, default false; false gives exactly the walls above). The centre's vertical move gets its own
      schedule WC on [c0, c1]; WY keeps the depth, the brick side and the wall taper, on [h0, 1]. With the centre moving
      ahead of the depth, the vertical S-bend is made while the section is still shallow, and the top dips and recovers
      (one smooth dip, checked inner and outer); the floor still falls all the way at <= rhoMax x its mean rate, and the
      brick and room sides are as above. WC = WY gives the v2 design back, so the search starts there; the free top is
      kept only if it passes the same dense check and lowers the loss (penalized bend + friction + diffusion).
   7. DIFFUSION (metrics, both modes): where the area grows, Idelchik's expansion coefficient 3.2 tan^1.25(theta) on the
      widest local divergence of any wall from the centre line, in his (1 - A_in/A_out)^2 form, applied locally (an
      estimate; bs_phiExp). DN150 and flex contract all the way (zero); DN100 grows 2.6 % with its 50 x 200 slot.
   ============================================================================================= */

function bs_sm5(x) { if (x <= 0) return 0; if (x >= 1) return 1; return x * x * x * (x * (6 * x - 15) + 10); }
function bs_sm5d(x) { if (x <= 0 || x >= 1) return 0; const w = x * (1 - x); return 30 * w * w; }
function bs_I1(t) { const t2 = t * t; return t2 * t2 * (2.5 - 3 * t + t2); }                 // int_0^t S
function bs_I2(t) { const t2 = t * t; return t2 * t2 * t * (0.5 - 0.5 * t + t2 / 7); }        // int int S
function bs_I3(t) { const t2 = t * t, t6 = t2 * t2 * t2; return t6 * (1 / 12 - t / 14 + t2 / 56); }   // int int int S
// the ramp shape R on [0, 1]: R' is itself a smooth trapezoid with smootherstep transitions over q = 1/4 of the ramp, so a
// ramp's acceleration rises, holds and falls (peak 4/3 instead of a bare smootherstep's 15/8). R(0) = 0, R(1) = 1,
// R'(0) = R'(1) = R''(0) = R''(1) = 0; R(t) + R(1 - t) = 1. Returns R, R', int_0^t R, int_0^t int R into o.
const bs_RQ = 0.25, bs_RJ = 1 - bs_RQ;
const bs_RL = (() => { const q = bs_RQ, xe = 1 - q, Ke = (q * q) / 7 + (xe * xe) / 2 - (q * xe) / 2;
  const Lq = q * q * q * bs_I3(1), Lm = Lq + (q * q * (xe - q)) / 7 + (xe * xe * xe - q * q * q) / 6 - (q * (xe * xe - q * q)) / 4;
  return { Ke, Lq, Lm, L1: Lm + Ke * q + (bs_RJ * q * q) / 2 - (q * q * q) / 7 + q * q * q * bs_I3(1) }; })();
function bs_ramp(t, o) {
  const q = bs_RQ, J1 = bs_RJ, xe = 1 - q, C = bs_RL;
  let J, k, K, Lt;
  if (t <= 0) { o.R = 0; o.R1 = 0; o.IR = 0; o.IIR = 0; return o; }
  if (t >= 1) { o.R = 1; o.R1 = 0; o.IR = 0.5 + (t - 1); o.IIR = C.L1 / J1 + 0.5 * (t - 1) + 0.5 * (t - 1) * (t - 1); return o; }
  if (t < q) { const s = t / q; J = q * bs_I1(s); k = bs_sm5(s); K = q * q * bs_I2(s); Lt = q * q * q * bs_I3(s); }
  else if (t <= xe) { J = t - q / 2; k = 1; K = (q * q) / 7 + (t * t) / 2 - (q * t) / 2; Lt = C.Lq + (q * q * (t - q)) / 7 + (t * t * t - q * q * q) / 6 - (q * (t * t - q * q)) / 4; }
  else { const s = (1 - t) / q, d = t - xe; J = 1 - q - q * bs_I1(s); k = bs_sm5(s); K = C.Ke + J1 * d - q * q * (1 / 7 - bs_I2(s)); Lt = C.Lm + C.Ke * d + (J1 * d * d) / 2 - (q * q * d) / 7 + q * q * q * (bs_I3(1) - bs_I3(s)); }
  o.R = J / J1; o.R1 = k / J1; o.IR = K / J1; o.IIR = Lt / J1; return o;
}
const bs_RII1 = bs_RL.L1 / bs_RJ;   // int_0^1 int_0^t R
// smooth trapezoid schedule on [v0, 1], ramps r1, r2 (fractions of the window): the rate W' ramps up on R, holds, ramps
// down on R; W is straight in the middle and C3 (its curvature W'' is a C2 trapezoid-in-a-trapezoid).
// o.W, o.W1 = W', o.W2 = W'', o.IW = int_0^v W
function bs_trap(v0, r1, r2, v1 = 1) {   // window [v0, v1] (v1 = 1 but for the top-free centre schedule)
  const L = v1 - v0, J1 = 1 - (r1 + r2) / 2, xe = 1 - r2, Ke = r1 * r1 * bs_RII1 + (xe * xe) / 2 - (r1 * xe) / 2, K1 = Ke + J1 * r2 - r2 * r2 * bs_RII1;
  const rr = {};
  const f = (v, o) => {
    const x = (v - v0) / L;
    if (x <= 0) { o.W = 0; o.W1 = 0; o.W2 = 0; o.IW = 0; return o; }
    if (x >= 1) { o.W = 1; o.W1 = 0; o.W2 = 0; o.IW = (L * K1) / J1 + (v - v1); return o; }
    let J, k, k1, K;
    if (x < r1) { bs_ramp(x / r1, rr); J = r1 * rr.IR; k = rr.R; k1 = rr.R1 / r1; K = r1 * r1 * rr.IIR; }
    else if (x <= xe) { J = x - r1 / 2; k = 1; k1 = 0; K = r1 * r1 * bs_RII1 + (x * x) / 2 - (r1 * x) / 2; }
    else { const s = (1 - x) / r2; bs_ramp(s, rr); J = 1 - r1 / 2 - r2 / 2 - r2 * rr.IR; k = rr.R; k1 = -rr.R1 / r2; K = Ke + J1 * (x - xe) - r2 * r2 * (bs_RII1 - rr.IIR); }
    o.W = J / J1; o.W1 = k / (J1 * L); o.W2 = k1 / (J1 * L * L); o.IW = (L * K) / J1; return o;
  };
  f.peak = 1 / (L * J1);   // max W' (the wall's peak rate relative to its mean rate over the run)
  return f;
}
function bs_lngamma(z) { // Lanczos (g = 7), z > 0.5
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  z -= 1; let x = c[0]; for (let i = 1; i < 9; i++) x += c[i] / (z + i);
  const t = z + 7.5; return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}
function bs_digamma(x) { // x >= 1
  let r = 0; while (x < 6) { r -= 1 / x; x += 1; }
  const f = 1 / (x * x); return r + Math.log(x) - 0.5 / x - f * (1 / 12 - f * (1 / 120 - f * (1 / 252 - f * (1 / 240 - f / 132))));
}
// area of |x/a|^n + |y/b|^n <= 1 is K(n) a b; with q = 1/n: ln K = ln 4 + 2 lnG(1+q) - lnG(1+2q)  (pi at n = 2, 3.9429 at n = 10)
function bs_lnK(q) { return Math.log(4) + 2 * bs_lngamma(1 + q) - bs_lngamma(1 + 2 * q); }
function bs_seK(n) { return Math.exp(bs_lnK(1 / n)); }
// q = 1/n as a function of L = ln K on [ln K(10), ln pi]: a 128-interval cubic Hermite table (dq/dL exact at the nodes)
const bs_QTAB = (() => {
  const N = 160, q = new Float64Array(N + 1), L = new Float64Array(N + 1), dq = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) { q[i] = 0.5 - (0.48 * i) / N; L[i] = bs_lnK(q[i]); dq[i] = 1 / (2 * bs_digamma(1 + q[i]) - 2 * bs_digamma(1 + 2 * q[i])); }
  return { N, q, L, dq };
})();
// n with ln K(n) = L, clamped to [n0, n1] (ln K is decreasing in q = 1/n); exact: one Newton step on the table value
function bs_nOfLnK(L, n0, n1, L0, L1, exact) {
  const T = bs_QTAB;
  if (L <= L0) return n0; if (L >= L1) return n1;
  let lo = 0, hi = T.N;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (T.L[mid] <= L) lo = mid; else hi = mid; }
  const h = T.L[hi] - T.L[lo], x = (L - T.L[lo]) / h, x2 = x * x, x3 = x2 * x;
  let q = (2 * x3 - 3 * x2 + 1) * T.q[lo] + (x3 - 2 * x2 + x) * h * T.dq[lo] + (-2 * x3 + 3 * x2) * T.q[hi] + (x3 - x2) * h * T.dq[hi];
  if (exact) q -= (bs_lnK(q) - L) / (2 * bs_digamma(1 + q) - 2 * bs_digamma(1 + 2 * q));
  return 1 / q;
}
// support function of the superellipse (semi-axes A, B, exponent n, m = n/(n-1)) in the in-plane direction (p, q):
// max over the section of (p X + q Y) = ((A|p|)^m + (B|q|)^m)^(1/m)  (Hoelder; exact for every n > 1)
function bs_support(A, B, m, p, q) {
  const s = Math.pow(A * Math.abs(p), m) + Math.pow(B * Math.abs(q), m);
  return s > 0 ? Math.pow(s, 1 / m) : 0;
}
// perimeter of the superellipse (for the hydraulic diameter), 24 chords per quadrant (~0.1 %)
function bs_perimeter(a, b, n, NC = 24) {
  let P = 0, px = a, py = 0;
  for (let k = 1; k <= NC; k++) {
    const f = (k / NC) * (Math.PI / 2), x = a * Math.pow(Math.cos(f), 2 / n), y = b * Math.pow(Math.sin(f), 2 / n);
    P += Math.hypot(x - px, y - py); px = x; py = y;
  }
  return 4 * P;
}
// r: pipe outer radius, r0: bore radius at the joint, gap: default pipe top below the ceiling (set by the white piece),
// slot: the default outlet section (the spigot bore: the sleeve's clear opening less 1 mm fitting clearance and 2 mm walls):
// 50 x 240 sleeve for DN150 and flex, 50 x 200 for DN100 (sized to the pipe; same top, so its centre is 20 mm higher)
function bs_routeSpec(route) {
  const slot240 = { xc: 1.571, yc: 2.473, a: 0.0225, b: 0.1175, n: 10 };
  if (route === 'pvc') return { r: 0.080, r0: 0.0768, socket: true, gap: 0.016, beta: 0, label: 'DN150 PVC', slot: slot240 };
  if (route === 'pvc100') return { r: 0.055, r0: 0.0518, socket: true, gap: 0.028, beta: 0, label: 'DN100 PVC', slot: { xc: 1.571, yc: 2.493, a: 0.0225, b: 0.0975, n: 10 } };
  if (route === 'flex') return { r: 0.100, r0: 0.0715, socket: false, gap: 0.012, beta: 0.15, label: '150 flex on a spigot', slot: slot240 };
  return null;
}
// Idelchik's R/D factor for a smooth bend (his B1 / 0.21): (R/D)^-0.5 above R/D = 1, (R/D)^-2.5 below
function bs_bendB(rd) { return rd >= 1 ? 1 / Math.sqrt(rd) : Math.pow(rd, -2.5); }
// C1 smooth positive part (x for x >= d, 0 for x <= -d)
function bs_pos(x, d) { return x >= d ? x : x <= -d ? 0 : ((x + d) * (x + d)) / (4 * d); }
// DIFFUSION (an estimate). Idelchik's expansion coefficient of a diffuser of half-angle th: phi = 3.2 tan^1.25 th
// (circular section, stated for total angles below 40 deg), capped at 1.2 (his wide-angle values, a little above a sudden
// expansion). The loss of a diffuser is phi (1 - A_in/A_out)^2 inlet dynamic pressures; it is applied locally,
// d zeta = phi(th(s)) d[(1 - A_a/A(s))^2] (A1/A_a)^2 slot dynamic pressures over each stretch where the area grows (A_a its
// start), which integrates to Idelchik's whole-diffuser value when th is constant. Friction is counted separately.
function bs_phiExp(th) { return th > 0 ? Math.min(1.2, 3.2 * Math.pow(Math.tan(Math.min(th, 1.2)), 1.25)) : 0; }
// largest give-back of a sequence from a single dip (falls to its lowest point, then rises): 0 for a monotone or V-shaped run
function bs_dipGiveBack(w) {
  let m = 0; for (let k = 1; k < w.length; k++) if (w[k] < w[m]) m = k;
  let e = 0, ext = w[0]; for (let k = 0; k <= m; k++) { ext = Math.min(ext, w[k]); e = Math.max(e, w[k] - ext); }
  ext = w[m]; for (let k = m; k < w.length; k++) { ext = Math.max(ext, w[k]); e = Math.max(e, ext - w[k]); }
  return e;
}

function slotTransitionModel(p) {
  const tStart0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  const notes = [];
  const W = p.W ?? 1.608, H = p.H ?? 2.665, zv = p.zv ?? 0.42, zT = p.zT ?? 2.804, Lb = p.Lb ?? 0.274;
  const fall = p.fall ?? Math.tan(Math.PI / 180), route = p.route || 'pvc', slot = p.slot || {};
  const RS = bs_routeSpec(route);
  const fail = (why) => ({ ok: false, why, L: 0, at: null, wall: null, ring: null, metrics: null, rows: [], design: null, notes: [why] });
  if (!RS) return fail(`unknown route '${route}' (use 'pvc', 'pvc100' or 'flex')`);
  if (!(Lb > 0.05)) return fail(`Lb = ${Lb} is too short to model`);
  const gap = p.gap ?? RS.gap;
  // slot section at the outlet: the spigot outline (49 x 239, or 49 x 199 for DN100) less 2 mm spigot walls (tSp = 0.002)
  const SD = RS.slot, xc1 = slot.xc ?? SD.xc, yc1 = slot.yc ?? SD.yc, a1 = slot.a ?? SD.a, b1 = slot.b ?? SD.b, n1 = slot.n ?? SD.n;
  const r = RS.r, r0 = RS.r0, n0 = 2;
  const t1 = p.t ?? 0.002;                                                  // duct wall at the flange (= spigot wall)
  const tStart = RS.socket ? (r + 0.0003) + 0.003 - r0 : 0.003;           // so the outer at u = 0 is rSock + 3 mm (PVC)
  const xr = W - r - 0.013, yT = H - gap - r - (zT - zv) * fall, zF0 = zT + Lb;
  const zMax = p.zMax ?? 3.078, brickLim = W - 0.002, ceilLim = H - 0.002, insideMin = 0.004;
  const rdTarget = p.rdTarget ?? 1.25, rhoMax = p.rhoMax ?? 1.6;   // walls' peak rate / mean rate
  const beta = p.beta ?? RS.beta, lf = p.fadeLen ?? 0.006;
  if (Lb < 0.18 - 1e-9 || Lb > 0.40 + 1e-9) notes.push(`Lb = ${Lb} is outside the allowed 0.18-0.40`);
  if (gap < 0.012 - 1e-9 || gap > 0.060 + 1e-9) notes.push(`gap = ${gap} is outside the allowed 0.012-0.060`);

  // ---- fixed geometry: end walls, end frames ----
  const c0 = 1 / Math.hypot(1, fall), s0 = fall * c0, fl = fall * Lb;
  const C0 = [xr, yT, zT], C1 = [xc1, yc1, zF0], T0 = [0, -s0, c0], T1 = [0, 0, 1];
  const Wd0 = [1, 0, 0], Hd0 = [0, c0, s0], Wd1 = [1, 0, 0], Hd1 = [0, 1, 0];        // Hd0 = cross(T0, Wd0)
  const Xb0 = xr + r0, Xr0 = xr - r0, Yt0 = yT + r0 * c0, Yf0 = yT - r0 * c0;          // walls of the tilted round bore
  const Xb1 = xc1 + a1, Xr1 = xc1 - a1, Yt1 = yc1 + b1, Yf1 = yc1 - b1;
  const dXb = Xb1 - Xb0, dXr = Xr1 - Xr0, dTopRaw = Yt1 - Yt0;
  // which outer pair is exact: the one with the smaller travel (the other pair carries the section-tilt ripple, ~0.1 mm)
  const dXbo = (xc1 + a1 + t1) - (xr + r0 + tStart), dYto = (yc1 + b1 + t1) - (yT + (r0 + tStart) * c0);
  // (a rising top keeps its outer pair exact: it already carries the 0.04 mm dip inherited from the pipe's fall)
  const muX = p.outerExact === 'x' ? 1 : p.outerExact === 'y' ? 0 : (1 - (dTopRaw >= 0 ? 1 : 1 - bs_sm5(-dTopRaw / 0.005))) * bs_sm5((Math.abs(dYto) - Math.abs(dXbo) - 0.004) / 0.004);
  const tau0 = tStart * c0, dtau = t1 - tau0, taux0 = tStart, dtaux = t1 - tStart;
  const LK0 = bs_lnK(1 / n0), LK1 = bs_lnK(1 / n1), dLK = LK1 - LK0;
  const A0 = Math.PI * r0 * r0, A1 = Math.exp(LK1) * a1 * b1, D0 = 2 * Math.log(r0), D1 = Math.log(a1 * b1);
  const contraction = D0 - D1 > dLK, cK = dLK / (D0 - D1);                      // proportional shape rule when c < 1
  // pipe-fall fade: a rising top must stop falling at once (a 1 deg micro-bend over lf, trapezoid curvature profile),
  // a falling top lets the floor's own schedule take the fall over (no micro-bend); blended over 5 mm of top travel
  const lam = dTopRaw >= 0 ? 1 : 1 - bs_sm5(-dTopRaw / 0.005), phi = lf / Lb, FD = bs_trap(0, 0.25, 0.25);
  const kap = p.kappa ?? 2e-4;      // top and floor open symmetrically by kap (b1 - r0) with the room side, so b grows from the start
  if (Lb < 0.06 || phi > 0.08) return fail(`Lb = ${Lb} is too short to model`);

  // ---- one design: schedules, walls, flow line, frame, section (closed form at any v) ----
  const makeDesign = (P) => {
    const X = bs_trap(P.x0, P.r1x, P.r2x), Y = bs_trap(P.y0, P.r1y, P.r2y), ex = {}, ey = {}, fd = {};
    // top-free (P.tf): the centre's vertical move runs on its own schedule WC on [c0, c1]; WY then carries only the depth,
    // the brick side and the wall taper. Without it WC is WY itself (the v2 walls, arithmetic unchanged)
    const tf = !!P.tf, CS = tf ? bs_trap(P.c0, P.r1c, P.r2c, P.c1) : null, ec = tf ? {} : ey;
    X(1, ex); Y(1, ey); if (tf) CS(1, ec);
    const E1 = lam * (phi / 2) + (1 - lam) * (1 - ec.IW);
    const dcy = yc1 - yT + fl * E1;
    // geometry at v into o (scalars only): schedules, walls, C, C', C'', frame, curvature, hx, hy, hx', hy', tau
    const geo = (v, o) => {
      X(v, ex); Y(v, ey); if (tf) CS(v, ec);
      const WYe = ey.W, WYe1 = ey.W1, WYe2 = ey.W2, WC = ec.W, WC1 = ec.W1, WC2 = ec.W2;
      const WB = beta * ex.W + (1 - beta) * WYe, WB1 = beta * ex.W1 + (1 - beta) * WYe1, WB2 = beta * ex.W2 + (1 - beta) * WYe2;
      let G, G1, G2;
      if (v < phi) { FD(v / phi, fd); G = v - phi * fd.IW; G1 = 1 - fd.W; G2 = -fd.W1 / phi; } else { G = phi / 2; G1 = 0; G2 = 0; }
      const E = lam * G + (1 - lam) * (v - ec.IW), E_1 = lam * G1 + (1 - lam) * (1 - WC), E_2 = lam * G2 - (1 - lam) * WC1;
      // hold the round bore exactly round (radius r0) under the pipe's fall and any sideways tilt: the y half-extent of a
      // disc of radius r0 normal to T = (x', -fl E', Lb) is r0 / sqrt(1 + (fl E')^2 / (Lb^2 + x'^2))
      o.x = xr + (dXb * WB + dXr * ex.W) / 2; o.x1 = (dXb * WB1 + dXr * ex.W1) / 2; o.x2 = (dXb * WB2 + dXr * ex.W2) / 2;
      o.y = yT - fl * E + dcy * WC; o.y1 = -fl * E_1 + dcy * WC1; o.y2 = -fl * E_2 + dcy * WC2;
      o.z = zT + Lb * v;
      o.hx = r0 + (dXb * WB - dXr * ex.W) / 2; o.hx1 = (dXb * WB1 - dXr * ex.W1) / 2;
      const fe = fl * E_1, fe1 = fl * E_2, g2 = Lb * Lb + o.x1 * o.x1, Qh = (fe * fe) / g2, Qh1 = (2 * fe * fe1) / g2 - (Qh * 2 * o.x1 * o.x2) / g2;
      const hh = r0 / Math.sqrt(1 + Qh), hh1 = -0.5 * hh * (Qh1 / (1 + Qh));
      o.hy = hh + (b1 - r0) * ((1 - kap) * WYe + kap * ex.W); o.hy1 = hh1 + (b1 - r0) * ((1 - kap) * WYe1 + kap * ex.W1);
      o.tau = tau0 + dtau * WYe; o.taux = taux0 + dtaux * WYe; o.WX = ex.W; o.WYe = WYe; o.WC = WC;
      const s2 = o.x1 * o.x1 + o.y1 * o.y1 + Lb * Lb, sp = Math.sqrt(s2), Tx = o.x1 / sp, Ty = o.y1 / sp, Tz = Lb / sp;
      const dd = (o.x2 * Tx + o.y2 * Ty) / s2;
      o.Kx = o.x2 / s2 - dd * Tx; o.Ky = o.y2 / s2 - dd * Ty; o.Kz = -dd * Tz;
      const rho = Math.sqrt(Ty * Ty + Tz * Tz);
      o.sp = sp; o.sp1 = (o.x1 * o.x2 + o.y1 * o.y2) / sp; o.Tx = Tx; o.Ty = Ty; o.Tz = Tz; o.rho = rho;
      o.Wx = rho; o.Wy = (-Tx * Ty) / rho; o.Wz = (-Tx * Tz) / rho; o.Hx = 0; o.Hy = Tz / rho; o.Hz = -Ty / rho;
      o.D = Math.log((o.hx * o.hy * sp) / Lb);                                // ln(a b~), b~ = hy / Hy
      o.D1 = o.hx1 / o.hx + o.hy1 / o.hy + o.sp1 / sp;                        // its v-derivative
      const rho1 = (-Tx * sp * o.Kx) / rho;                                    // dTx/dv = sp Kx
      o.la1 = o.hx1 / o.hx - rho1 / rho;                                       // (ln a)'
      o.lb1 = o.hy1 / o.hy + rho1 / rho + o.sp1 / sp;                          // (ln b~)'
      return o;
    };
    // section from the geometry and ln K: n, m, a, b (exact inversion of the walls), A, wall thickness t (outer top exact)
    const section = (o, lnK, exactT) => {
      const n = bs_nOfLnK(lnK, n0, n1, LK0, LK1, exactT), m = n / (n - 1), a = o.hx / o.rho;
      const rw = (a * Math.abs(o.Wy)) / o.hy, rm = rw > 1e-12 ? Math.pow(rw, m) : 0;                    // corner coupling (a few 0.1 %)
      const b = ((rm > 1e-16 ? o.hy * Math.pow(1 - rm, 1 / m) : o.hy * (1 - rm / m))) / o.Hy;
      let t = o.tau / o.Hy;
      if (muX < 1 && !exactT && rm > 1e-16) {   // first order in t: tau / (d sup/dA + d sup/dB)
        const h = o.hy, wy = Math.abs(o.Wy); t = o.tau / (wy * Math.pow((a * wy) / h, m - 1) + o.Hy * Math.pow((b * o.Hy) / h, m - 1));
      }
      if (muX < 1 && exactT) {   // sup(a + t, b + t) in y = hy + tau  (monotone in t: Newton)
        const wy = Math.abs(o.Wy), hy = o.Hy;
        for (let i = 0; i < 8; i++) {
          const A = (a + t) * wy, B = (b + t) * hy, h = bs_support(a + t, b + t, m, wy, hy);
          const dh = (A > 0 ? wy * Math.pow(A / h, m - 1) : 0) + hy * Math.pow(B / h, m - 1), dt = (h - o.hy - o.tau) / dh;
          t -= dt; if (Math.abs(dt) < 1e-16) break;
        }
      }
      if (muX > 0) t = (1 - muX) * t + (muX * o.taux) / o.rho;          // x-pair exact: (a + t) rho = hx + tau_x
      o.n = n; o.m = m; o.a = a; o.b = b; o.t = t; o.lnK = lnK; o.A = Math.exp(lnK) * a * b;
      return o;
    };
    return { X, Y, geo, section, E1, dcy };
  };
  // ln K along the run for a design: closed form (contraction) or from w = pos(-D') integrated on v-nodes (expansion)
  const shapeRule = (geo, nodes) => {
    if (contraction) return { lnK: (o) => Math.min(LK1, Math.max(LK0, LK0 + cK * (D0 - o.D))), budget: 0 };
    // expansion: Simpson on the nodes (they must include 0 and 1); Hermite interpolation with the exact rate
    const N = nodes, o = {}, w = new Float64Array(N + 1), Phi = new Float64Array(N + 1), WXn = new Float64Array(N + 1);
    const dlt = 0.02, wAt = (v) => { geo(v, o); return bs_pos(-o.D1, dlt); };
    for (let i = 0; i <= N; i++) { w[i] = wAt(i / N); WXn[i] = o.WX; }
    for (let i = 1; i <= N; i++) Phi[i] = Phi[i - 1] + (w[i - 1] + 4 * wAt((i - 0.5) / N) + w[i]) / (6 * N);
    const tot = Phi[N], rest = dLK - tot;
    const phiAt = (v) => {
      if (v <= 0) return 0; if (v >= 1) return tot;
      const f = v * N, i = Math.min(N - 1, Math.floor(f)), x = f - i, x2 = x * x, x3 = x2 * x, h = 1 / N;
      return (2 * x3 - 3 * x2 + 1) * Phi[i] + (x3 - 2 * x2 + x) * h * w[i] + (-2 * x3 + 3 * x2) * Phi[i + 1] + (x3 - x2) * h * w[i + 1];
    };
    return { lnK: (q, v) => Math.min(LK1, Math.max(LK0, LK0 + phiAt(v) + Math.max(0, rest) * q.WX)), budget: tot };
  };

  // ---- trial evaluation of a design on M stations ----
  // a, b and (contraction) a b are checked on their closed-form v-derivatives with a small margin, at the stations and
  // at check-only stations where the ramps start; the outlet end is checked exactly (endViol). Every inner wall and the
  // exact outer pair are monotone by construction; the other outer pair carries the section-tilt ripple, which is measured.
  const marg = { inside: 0.0002, outer: 0.00002, z: 0, eps: 0.01 };
  // the inner walls' divergence from the centre line (world y-z / x-z projections; > 0 diverging): top, floor, brick, room
  const bs_divMax = (o) => { const cy = Math.atan(o.y1 / Lb), cx = Math.atan(o.x1 / Lb);
    return Math.max(Math.atan((o.y1 + o.hy1) / Lb) - cy, cy - Math.atan((o.y1 - o.hy1) / Lb), Math.atan((o.x1 + o.hx1) / Lb) - cx, cx - Math.atan((o.x1 - o.hx1) / Lb)); };
  const extraV = [];
  const sgnA = Math.sign(A1 - A0);
  const sg1 = muX < 0.5 ? Math.sign(dXbo) : Math.sign(dYto) || 1, sg2 = muX < 0.5 ? 1 : -1;   // room side always rises, floor always falls
  // margins vanish to 6th order at each schedule's own start and at the outlet (the ramps start quartically)
  const muAt = (v, v0) => { if (v <= v0) return 0; const w = (v - v0) / (1 - v0), q = w * (1 - w), q3 = q * q * q; return marg.eps * 4096 * q3 * q3; };
  const shapeViol = (o, v, P) => {
    let s = 0;
    const ma = muAt(v, P.x0), mb = muAt(v, P.y0);
    if (o.la1 > -ma) s += (o.la1 + ma) * 0.01;                                  // a falls
    if (o.lb1 < mb) s += (mb - o.lb1) * 0.01;                                   // b grows (or holds before y0)
    if (contraction && o.D1 > -ma * (D0 - D1)) s += (o.D1 + ma * (D0 - D1)) * 0.01;   // a b falls (so n and the area are monotone)
    return s;
  };
  // the outlet end, exactly: 1 - W -> cW eps^5 for every schedule (cW = 0.5/(q^3 J_q) / (J1 L^5 r2^4)), so a b reaches
  // a1 b1 from the side the ramps decide: a must arrive from above, and (contraction) a b too
  const endViol = (P) => {
    const cR = 0.5 / (bs_RQ * bs_RQ * bs_RQ * bs_RJ), AX = cR / ((1 - (P.r1x + P.r2x) / 2) * Math.pow(1 - P.x0, 5) * Math.pow(P.r2x, 4)), AY = cR / ((1 - (P.r1y + P.r2y) / 2) * Math.pow(1 - P.y0, 5) * Math.pow(P.r2y, 4));
    let s = 0;
    const ax = AX * (dXr - beta * dXb), ay = AY * (1 - beta) * Math.max(0, dXb);
    if (ax < 1.3 * ay) s += (1.3 * ay - ax) / (ax + ay);
    if (contraction) {
      const Px = (dXr - beta * dXb) / (2 * a1) - (kap * (b1 - r0)) / b1, Py = ((1 - beta) * dXb) / (2 * a1) + ((1 - kap) * (b1 - r0)) / b1;
      if (AX * Px < 1.3 * AY * Py) s += (1.3 * AY * Py - AX * Px) / (AX * Px + AY * Py);
    }
    return s * 0.01;
  };
  // top-free designs: the floor keeps v2's rule (falls, peak rate <= rhoUsed x its mean, 1 % slack for the fall's fade);
  // the top may make one dip (checked inner and outer), and the objective adds the diffusion estimate and friction
  const dYf = Yf1 - Yf0;
  const evalDesign = (P, M) => {
    const Dz = makeDesign(P), rule = shapeRule(Dz.geo, M), o = {}, tf = !!P.tf;
    let viol = endViol(P), zeta = 0, minRD = Infinity, pA = 0, xbE = 0, xrE = 0, excB = 0, excR = 0;
    let diff = 0, zfr = 0, Aa = 0, inD = false, phP = 0;
    const topI = tf ? new Float64Array(M + 1) : null, topO = tf ? new Float64Array(M + 1) : null, flO = tf ? new Float64Array(M + 1) : null, fCap = rhoUsed * 1.01 * Math.abs(dYf);
    if (!contraction && rule.budget > dLK * 0.97) viol += (rule.budget - dLK * 0.97) * 0.1;
    for (let i = 0; i <= M; i++) {
      const v = i / M; Dz.geo(v, o); Dz.section(o, rule.lnK(o, v), false);
      const ao = o.a + o.t, bo = o.b + o.t, ka = Math.hypot(o.Kx, o.Ky, o.Kz);
      if (ka > 1e-9) {
        const kw = o.Kx * o.Wx + o.Ky * o.Wy + o.Kz * o.Wz, kh = o.Ky * o.Hy + o.Kz * o.Hz;
        const rd = 1 / (2 * bs_support(o.a, o.b, o.m, kw, kh)); if (rd < minRD) minRD = rd;
        const need = insideMin + marg.inside;
        if ((1 - (ao * Math.abs(kw) + bo * Math.abs(kh))) / ka < need) { const inside = (1 - bs_support(ao, bo, o.m, kw, kh)) / ka; if (inside < need) viol += need - inside; }
        zeta += 0.9 * 0.21 * ka * bs_bendB(rd) * (1 + Math.pow(rdTarget / rd, 8)) * (A1 / o.A) * (A1 / o.A) * (o.sp / M) * ((i === 0 || i === M) ? 0.5 : 1);
      }
      if (i < M && o.z + ao * Math.abs(o.Wz) + bo * Math.abs(o.Hz) > zF0 - marg.z) { const zm = o.z + bs_support(ao, bo, o.m, o.Wz, o.Hz); if (zm > zF0 - marg.z) viol += zm - zF0 + marg.z; }
      viol += shapeViol(o, v, P);
      if (i && (o.A - pA) * sgnA < 0) viol += (Math.abs(o.A - pA) / A0) * 0.05;
      if (tf) {
        // (with the y pair exact, the outer top and floor are y +/- (hy + tau))
        const fr = o.y1 - o.hy1, hyo = muX > 0 ? bs_support(ao, bo, o.m, o.Wy, o.Hy) : o.hy + o.tau;
        if (fr > 0) viol += fr * 0.01; else if (-fr > fCap) viol += (-fr - fCap) * 0.01;
        topI[i] = o.y + o.hy; topO[i] = o.y + hyo; flO[i] = o.y - hyo;
        if (!contraction) {   // (a contraction's area only falls: no diffusion)
          const ph = bs_phiExp(bs_divMax(o));
          if (i && o.A > pA) { if (!inD) { Aa = pA; inD = true; } diff += 0.5 * (ph + phP) * ((1 - Aa / o.A) ** 2 - (1 - Aa / pA) ** 2) * (A1 / Aa) ** 2; } else inD = false;
          phP = ph;
        }
        if (i % 4 === 0) zfr += 0.02 * (bs_perimeter(o.a, o.b, o.n, 6) / (4 * o.A)) * (A1 / o.A) * (A1 / o.A) * ((4 * o.sp) / M) * ((i === 0 || i === M) ? 0.5 : 1);
      }
      pA = o.A;
      if (tf && muX >= 0.5) continue;   // (top and floor outer are measured below)
      // the outer pair that is not exact: measured give-back (x pair: brick | room; y pair: top | floor)
      let w1, w2;
      if (muX < 0.5) { w1 = o.x + ao * o.rho; w2 = o.x - ao * o.rho; }
      else { const hyo = bs_support(ao, bo, o.m, o.Wy, o.Hy); w1 = o.y + hyo; w2 = o.y - hyo; }
      if (!i) { xbE = w1; xrE = w2; }
      if (sg1 > 0) { xbE = Math.max(xbE, w1); excB = Math.max(excB, xbE - w1); } else { xbE = Math.min(xbE, w1); excB = Math.max(excB, w1 - xbE); }
      if (sg2 > 0) { xrE = Math.max(xrE, w2); excR = Math.max(excR, xrE - w2); } else { xrE = Math.min(xrE, w2); excR = Math.max(excR, w2 - xrE); }
    }
    for (const v of [0.004, 0.01, 0.018, P.y0 + 0.004, P.y0 + 0.01, P.y0 + 0.02, ...extraV]) {   // check-only stations: onsets, and where a build found trouble
      if (v <= 0 || v >= 1) continue;
      Dz.geo(v, o); viol += shapeViol(o, v, P);
    }
    viol += Math.max(0, excB - marg.outer) + Math.max(0, excR - marg.outer);
    if (tf) {
      const gbF = (() => { let ext = flO[0], e = 0; for (const x of flO) { ext = Math.min(ext, x); e = Math.max(e, x - ext); } return e; })();
      viol += Math.max(0, bs_dipGiveBack(topI) - marg.outer) + Math.max(0, bs_dipGiveBack(topO) - marg.outer) + Math.max(0, gbF - marg.outer);
      for (const v of [P.c0 + 0.004, P.c0 + 0.01, P.c0 + 0.02, P.c1 - 0.01, P.c1 - 0.004]) { if (v > 0 && v < 1) { Dz.geo(v, o); viol += shapeViol(o, v, P); } }
    }
    const loss = tf ? zeta + diff + zfr : zeta;
    return { J: viol > 0 ? 100 + 1e4 * viol : loss, viol, zeta, minRD, diff, zfr };
  };

  // ---- design space: x0 | y0 via d; room-side ramps r1x, r2x; the other walls' ramps fill their linearity cap,
  // split sy : 1 - sy. Every wall's peak rate is at most rhoMax x its mean rate over the run ----
  let rhoUsed = rhoMax;
  // the room side never lags; when the centre must rise, the y-walls also wait until the fall is levelled (else b dips)
  const dMin = Math.max(contraction ? 0.02 : 0, yc1 > yT - 0.002 ? lam * phi * 1.2 : 0);
  const clampP = (q) => {
    const d = Math.min(0.25, Math.max(dMin, q.d)), x0 = Math.max(0, -d), y0 = Math.max(0, d);
    const capX = Math.min(0.96, 2 * (1 - 1 / (rhoUsed * (1 - x0)))), capY = Math.min(0.96, 2 * (1 - 1 / (rhoUsed * (1 - y0))));
    let r1x = Math.max(0.05, q.r1x), r2x = Math.max(0.05, q.r2x);
    if (r1x + r2x > capX) { const k = capX / (r1x + r2x); r1x *= k; r2x *= k; }
    const sy = Math.min(0.85, Math.max(0.15, q.sy ?? (q.r1y / (q.r1y + q.r2y))));
    const sumY = q.sy === undefined && q.r1y !== undefined ? Math.min(capY, q.r1y + q.r2y) : capY;
    return { d, x0, y0, r1x, r2x, sy, r1y: sumY * sy, r2y: sumY * (1 - sy), capX, capY };
  };
  let evals = 0;
  const trial = (q, M) => { const P = clampP(q); if (P.capX < 0.1 || P.capY < 0.1) return { J: 1e9, viol: 1, P }; evals++; return { ...evalDesign(P, M), P }; };
  const KEYS = ['d', 'r1x', 'r2x', 'sy'], SCALE = { d: 0.6, r1x: 1, r2x: 1, sy: 1.5 };
  const refine = (best, M, step0, stepMin, sweeps = 4, keys = KEYS, tr = trial) => {
    for (let step = step0; step > stepMin * 0.999; step *= 0.5) {
      let moved = true, guard = 0;
      while (moved && guard++ < sweeps) {
        moved = false;
        for (const k of keys) for (const s of [1, -1]) {
          const e = tr({ ...best.P, [k]: best.P[k] + s * step * SCALE[k] }, M);
          if (e.J < best.J - 1e-12) { best = e; moved = true; }
        }
      }
    }
    return best;
  };
  const searchCoarse = () => {
    const grid = contraction
      ? { d: [0.03, 0.08, 0.13], r1x: [0.17, 0.27], r2x: [0.1, 0.24], sy: [0.42, 0.58] }
      : { d: [0, 0.04], r1x: [0.13, 0.22], r2x: [0.35, 0.55], sy: [0.32, 0.45, 0.58] };
    const cand = [];
    for (const d of grid.d) for (const r1x of grid.r1x) for (const r2x of grid.r2x) for (const sy of grid.sy) cand.push(trial({ d, r1x, r2x, sy }, 24));
    cand.sort((x, y) => x.J - y.J);
    let best = null;
    for (const c of cand.slice(0, 2)) { const e = refine(c, 24, 0.05, 0.025, 3); if (!best || e.J < best.J) best = e; }
    if (best.viol > 0) {   // nothing feasible near the grid: sample the whole space
      let s = 12345; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
      for (let i = 0; i < (p.thorough || 300); i++) { const e = trial({ d: 0.25 * rnd(), r1x: 0.05 + 0.45 * rnd(), r2x: 0.05 + 0.65 * rnd(), sy: 0.15 + 0.7 * rnd() }, 24); if (e.J < best.J) best = e; }
      best = refine(best, 24, 0.04, 0.02, 3);
    }
    return best;
  };
  const searchFine = (best) => refine({ ...trial(best.P, 40), P: best.P }, 40, 0.012, 0.006, 3);
  // ---- top-free designs (p.topFree): the centre's vertical move WC on [c0, c1] (c0 = y0, ramps rc split sc) and the depth,
  // brick side and wall taper WY on [h0, 1], h0 = c0 + hd (1 - c0), at the straightness cap. hd = 0, c1 = 1, sc = sy,
  // rc = WY's ramps give back the v2 design exactly; the search starts there ----
  const clampTF = (q) => {
    const B = clampP(q), c0 = B.y0, hd = Math.min(0.6, Math.max(0, q.hd ?? 0)), h0 = c0 + hd * (1 - c0);
    const c1 = Math.min(1, Math.max(c0 + 0.25, q.c1 ?? 1)), capY = Math.min(0.96, 2 * (1 - 1 / (rhoUsed * (1 - h0))));
    let sc = Math.min(0.85, Math.max(0.15, q.sc ?? B.sy)), rc = Math.min(0.96, Math.max(0.1, q.rc ?? B.r1y + B.r2y));
    if (p.topFree === 'straight') { sc = B.sy; rc = capY; return { ...B, tf: true, hd: 0, c0, c1: 1, sc, rc, r1c: rc * sc, r2c: rc * (1 - sc), y0: c0, r1y: capY * B.sy, r2y: capY * (1 - B.sy), capY }; }
    return { ...B, tf: true, hd, c0, c1, sc, rc, r1c: rc * sc, r2c: rc * (1 - sc), y0: h0, r1y: capY * B.sy, r2y: capY * (1 - B.sy), capY };
  };
  const tfCache = new Map();
  const trialTF = (q, M) => { const P = clampTF(q); if (P.capX < 0.1 || P.capY < 0.1) return { J: 1e9, viol: 1, P };
    const key = `${M}|${extraV.length}|${marg.inside}|${marg.z}|${marg.outer}|${rhoUsed}|${KEYS_TF.map((k) => P[k]).join('|')}`, c = tfCache.get(key);
    if (c) return c;
    evals++; const e = { ...evalDesign(P, M), P }; tfCache.set(key, e); return e; };
  const KEYS_TF = ['d', 'r1x', 'r2x', 'sy', 'hd', 'c1', 'sc', 'rc'];
  Object.assign(SCALE, { hd: 1, c1: 1.5, sc: 1.5, rc: 1.5 });
  const seedTF = (P2) => ({ d: P2.d, r1x: P2.r1x, r2x: P2.r2x, sy: P2.sy, hd: 0, c1: 1, sc: P2.sy, rc: P2.r1y + P2.r2y });
  const searchTF = (P2, J2) => {
    const s0 = seedTF(P2), cand = [trialTF(s0, 24)];
    if (p.topFree === 'straight') { const r24 = refine(cand[0], 24, 0.05, 0.025, 3, KEYS, trialTF); return refine({ ...trialTF(r24.P, 40), P: r24.P }, 40, 0.012, 0.006, 3, KEYS, trialTF); }
    // the centre moving ahead of the depth: an earlier centre ramp (sc), a later depth (hd), a centre done before the outlet
    // (c1); wider when the v2 walls found nothing feasible here (the free top may still)
    const wide = cand[0].viol > 0;
    for (const c1 of wide ? [1, 0.8, 0.6] : [1, 0.85]) for (const hd of wide ? [0, 0.15, 0.3] : [0, 0.15]) for (const sc of [s0.sc, s0.sc - 0.12]) for (const rc of wide ? [s0.rc, 0.5] : [s0.rc])
      if (c1 < 1 || hd > 0 || sc !== s0.sc || rc !== s0.rc) cand.push(trialTF({ ...s0, c1, hd, sc, rc }, 24));
    cand.sort((x, y) => x.J - y.J);
    let best = null;
    // (more effort where the straight-top design bends tightly: there the free top gains most)
    const EF = J2.minRD < 0.8 ? [0.025, 0.006, 3, 2] : [0.05, 0.012, 2, 2];
    for (const c of cand.slice(0, wide ? 2 : 1)) { const e = refine(c, 24, 0.05, wide ? 0.025 : EF[0], EF[2], KEYS_TF, trialTF); if (!best || e.J < best.J) best = e; }
    const b40 = trialTF(best.P, 40);
    return refine(b40.J <= J2.J ? b40 : J2, 40, 0.012, wide ? 0.006 : EF[1], wide ? 3 : EF[3], KEYS_TF, trialTF);
  };
  const fixed = ['d', 'r1x', 'r2x', 'r1y', 'r2y'].every((k) => p.design && typeof p.design[k] === 'number');
  let best = fixed ? { P: p.design.tf ? clampTF(p.design) : clampP(p.design), viol: 0 } : null;   // otherwise searched below, together with the dense check

  // ---- a complete model for a design: arc-length table, shape table, public functions, dense metrics ----
  const build = (P) => {
    const Dz = makeDesign(P), NA = 128, rule = shapeRule(Dz.geo, NA);
    const sv = new Float64Array(NA + 1), dsv = new Float64Array(NA + 1), o = {};
    const speed = (v) => { Dz.geo(v, o); return o.sp; };
    dsv[0] = speed(0);
    for (let i = 1; i <= NA; i++) { // Simpson per cell
      const v0 = (i - 1) / NA, v1 = i / NA, fm = speed((v0 + v1) / 2), f1 = speed(v1);
      sv[i] = sv[i - 1] + ((v1 - v0) / 6) * (dsv[i - 1] + 4 * fm + f1); dsv[i] = f1;
    }
    const L = sv[NA];
    const vOfU = (u) => { // cubic Hermite of v(s) with the exact dv/ds at the nodes
      if (u <= 0) return 0; if (u >= 1) return 1;
      const s = u * L; let lo = 0, hi = NA;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (sv[mid] <= s) lo = mid; else hi = mid; }
      const h = sv[hi] - sv[lo], x = (s - sv[lo]) / h, x2 = x * x, x3 = x2 * x;
      const m0 = (h / dsv[lo]) * NA, m1 = (h / dsv[hi]) * NA;
      return (lo + (x3 - 2 * x2 + x) * m0 + (-2 * x3 + 3 * x2) + (x3 - x2) * m1) / NA;
    };
    const uOfV = (v) => {
      if (v <= 0) return 0; if (v >= 1) return 1;
      const fi = v * NA, i = Math.min(NA - 1, Math.floor(fi)), x = fi - i, x2 = x * x, x3 = x2 * x, h = 1 / NA;
      return ((2 * x3 - 3 * x2 + 1) * sv[i] + (x3 - 2 * x2 + x) * h * dsv[i] + (-2 * x3 + 3 * x2) * sv[i + 1] + (x3 - x2) * h * dsv[i + 1]) / L;
    };
    const full = (v) => { const q = {}; Dz.geo(v, q); Dz.section(q, rule.lnK(q, v), true); return q; };
    const atV = (v) => {
      if (v <= 0) return { C: C0.slice(), T: T0.slice(), Wd: Wd0.slice(), Hd: Hd0.slice(), a: r0, b: r0, n: n0, K: [0, 0, 0], v: 0, m: n0 / (n0 - 1), t: tStart, lnK: LK0 };
      if (v >= 1) return { C: C1.slice(), T: T1.slice(), Wd: Wd1.slice(), Hd: Hd1.slice(), a: a1, b: b1, n: n1, K: [0, 0, 0], v: 1, m: n1 / (n1 - 1), t: t1, lnK: LK1 };
      const q = full(v);
      return { C: [q.x, q.y, q.z], T: [q.Tx, q.Ty, q.Tz], Wd: [q.Wx, q.Wy, q.Wz], Hd: [0, q.Hy, q.Hz], a: q.a, b: q.b, n: q.n, K: [q.Kx, q.Ky, q.Kz], v, m: q.m, t: q.t, lnK: q.lnK };
    };
    const at = (u) => { const uc = Math.min(1, Math.max(0, u)), q = atV(vOfU(uc)); q.u = uc; q.s = uc * L; return q; };
    const wall = (u) => at(u).t;
    // N points of a section at phi_k = phase + 2 pi k / N; outer = grown by wall(u) on both semi-axes
    const ring = (u, N, outer, phase = 0) => {
      const q = at(u), g = outer ? q.t : 0, A = q.a + g, B = q.b + g, e = 2 / q.n, pts = [];
      for (let k = 0; k < N; k++) {
        const ph = phase + (2 * Math.PI * k) / N, c = Math.cos(ph), s = Math.sin(ph);
        const X = A * Math.sign(c) * Math.pow(Math.abs(c), e), Y = B * Math.sign(s) * Math.pow(Math.abs(s), e);
        pts.push([q.C[0] + q.Wd[0] * X + q.Hd[0] * Y, q.C[1] + q.Wd[1] * X + q.Hd[1] * Y, q.C[2] + q.Wd[2] * X + q.Hd[2] * Y]);
      }
      return pts;
    };
    // the design walls themselves (closed form, inner and outer), at v
    const wallsV = (v) => { const q = full(v), xo = (q.a + q.t) * q.rho, yo = bs_support(q.a + q.t, q.b + q.t, q.m, q.Wy, q.Hy); return { v, Xb: q.x + q.hx, Xr: q.x - q.hx, Yt: q.y + q.hy, Yf: q.y - q.hy, Xbo: q.x + xo, Xro: q.x - xo, Yto: q.y + yo, Yfo: q.y - yo }; };

    // metrics, 400 stations uniform in u
    const NM = 400, deg = 180 / Math.PI, ds = L / NM, sgnA = Math.sign(A1 - A0), rows = [];
    let minInside = Infinity, minRD = Infinity, minRDmain = Infinity, uMinRD = 0, maxXo = -Infinity, maxTop = -Infinity, maxZo = -Infinity;
    let floorRise = 0, monoA = true, monoB = true, monoN = true, monoArea = true;
    const WL = { Xb: [], Xr: [], Yt: [], Yf: [], Xbo: [], Xro: [], Yto: [], Yfo: [] };
    let zeta = 0, zf = 0, turn = 0, roll = 0, maxRoll = 0, maxTwist = 0, maxCone = -Infinity, minCone = Infinity, maxWallA = 0, maxWallB = 0, maxAspRate = 0, prev = null;
    let minT = Infinity, maxT = -Infinity;
    const badV = [], Ast = new Float64Array(NM + 1), Cst = [];
    for (let i = 0; i <= NM; i++) {
      const u = i / NM, q = at(u), tw = q.t, ao = q.a + tw, bo = q.b + tw, A = Math.exp(q.lnK) * q.a * q.b, wEnd = (i === 0 || i === NM) ? 0.5 : 1;
      minT = Math.min(minT, tw); maxT = Math.max(maxT, tw);
      const kw = q.K[0] * q.Wd[0] + q.K[1] * q.Wd[1] + q.K[2] * q.Wd[2], kh = q.K[0] * q.Hd[0] + q.K[1] * q.Hd[1] + q.K[2] * q.Hd[2], ka = Math.hypot(kw, kh);
      let rd = Infinity;
      if (ka > 1e-9) {
        rd = 1 / (2 * bs_support(q.a, q.b, q.m, kw, kh));
        minInside = Math.min(minInside, (1 - bs_support(ao, bo, q.m, kw, kh)) / ka);
        zeta += 0.9 * 0.21 * ka * bs_bendB(rd) * (A1 / A) ** 2 * ds * wEnd; turn += ka * ds * wEnd;
      }
      if (i % 8 === 0) zf += 0.02 * (bs_perimeter(q.a, q.b, q.n) / (4 * A)) * (A1 / A) ** 2 * 8 * ds * wEnd;
      if (rd < minRD) { minRD = rd; uMinRD = u; }
      if (q.v > 1.5 * phi * lam && rd < minRDmain) minRDmain = rd;   // beyond the 1 deg levelling bend at the joint
      const sup = (AA, BB, k) => bs_support(AA, BB, q.m, q.Wd[k], q.Hd[k]);
      const hxi = sup(q.a, q.b, 0), hyi = sup(q.a, q.b, 1), hxo = sup(ao, bo, 0), hyo = sup(ao, bo, 1);
      const xo = q.C[0] + hxo, top = q.C[1] + hyo, zo = q.C[2] + sup(ao, bo, 2), floor = q.C[1] - hyi;
      maxXo = Math.max(maxXo, xo); maxTop = Math.max(maxTop, top); maxZo = Math.max(maxZo, zo);
      WL.Xb.push(q.C[0] + hxi); WL.Xr.push(q.C[0] - hxi); WL.Yt.push(q.C[1] + hyi); WL.Yf.push(floor);
      WL.Xbo.push(xo); WL.Xro.push(q.C[0] - hxo); WL.Yto.push(top); WL.Yfo.push(q.C[1] - hyo);
      Ast[i] = A; Cst.push(q.C);
      if (prev) {
        if (floor > prev.floor + 1e-12) floorRise = Math.max(floorRise, floor - prev.floor);
        const bad = [(q.a - prev.a) * Math.sign(a1 - r0) < -1e-12, (q.b - prev.b) * Math.sign(b1 - r0) < -1e-12, (q.n - prev.n) * Math.sign(n1 - n0) < -1e-12, (A - prev.A) * sgnA < -1e-12 * A];
        if (bad[0]) monoA = false; if (bad[1]) monoB = false; if (bad[2]) monoN = false; if (bad[3]) monoArea = false;
        if ((bad[0] || bad[1] || bad[2] || bad[3]) && badV.length < 6 && (!badV.length || q.v - badV[badV.length - 1] > 0.01)) badV.push(q.v);
        // roll of the frame about T between stations, relative to parallel transport
        const dphi = Math.asin(Math.max(-1, Math.min(1, q.Wd[0] * prev.Hd[0] + q.Wd[1] * prev.Hd[1] + q.Wd[2] * prev.Hd[2])));
        roll += dphi; maxRoll = Math.max(maxRoll, Math.abs(roll)); maxTwist = Math.max(maxTwist, Math.abs(dphi) / ds);
        const dre = (Math.sqrt(A / Math.PI) - Math.sqrt(prev.A / Math.PI)) / ds;   // equivalent-cone half-angle
        maxCone = Math.max(maxCone, Math.atan(dre) * deg); minCone = Math.min(minCone, Math.atan(dre) * deg);
        maxWallA = Math.max(maxWallA, Math.abs(Math.atan((q.a - prev.a) / ds)) * deg);
        maxWallB = Math.max(maxWallB, Math.abs(Math.atan((q.b - prev.b) / ds)) * deg);
        maxAspRate = Math.max(maxAspRate, Math.abs(Math.log((q.b / q.a) / (prev.b / prev.a))) / ds);
      }
      if (i % 20 === 0) rows.push({ u, s_mm: +(u * L * 1000).toFixed(0), a_mm: +(q.a * 1000).toFixed(1), b_mm: +(q.b * 1000).toFixed(1), n: +q.n.toFixed(2), area_mm2: +(A * 1e6).toFixed(0),
        R_mm: ka > 1e-9 ? +(1000 / ka).toFixed(0) : Infinity, RoverD: +rd.toFixed(2), bendDirDeg: ka > 1e-9 ? +(Math.atan2(kh, kw) * deg).toFixed(0) : null,
        headingDeg: +(Math.atan2(q.T[0], q.T[2]) * deg).toFixed(1), pitchDeg: +(Math.asin(q.T[1]) * deg).toFixed(1), floor_mm: +(floor * 1000).toFixed(1), brickGap_mm: +((brickLim - xo) * 1000).toFixed(1),
        top_mm: +((q.C[1] + hyi) * 1000).toFixed(1), brick_mm: +((q.C[0] + hxi) * 1000).toFixed(1), room_mm: +((q.C[0] - hxi) * 1000).toFixed(1), wall_mm: +(tw * 1000).toFixed(2) });
      prev = { a: q.a, b: q.b, n: q.n, A, floor, Hd: q.Hd };
    }
    // how far each wall ever goes back on itself (0 = monotone): the largest give-back after any extreme, in mm
    const excursion = (w) => { const sg = Math.sign(w[w.length - 1] - w[0]) || 1; let ext = w[0], e = 0; for (const x of w) { if (sg > 0) { ext = Math.max(ext, x); e = Math.max(e, ext - x); } else { ext = Math.min(ext, x); e = Math.max(e, x - ext); } } return e * 1000; };
    // straightness of the design walls: peak rate / mean rate, and the largest departure from the straight chord (% of travel)
    const lin = {};
    { const NS = 200, Wv = [], g = {}; for (let i = 0; i <= NS; i++) { Dz.geo(i / NS, g); Wv.push({ Xb: g.x + g.hx, Xr: g.x - g.hx, Yt: g.y + g.hy, Yf: g.y - g.hy }); }
      for (const k of ['Xb', 'Xr', 'Yt', 'Yf']) {
        const w = Wv.map((x) => x[k]), dw = w[NS] - w[0]; let pk = 0, dev = 0;
        for (let i = 0; i <= NS; i++) { dev = Math.max(dev, Math.abs(w[i] - w[0] - dw * (i / NS))); if (i) pk = Math.max(pk, Math.abs(w[i] - w[i - 1]) * NS); }
        lin[k] = { travel_mm: +(dw * 1000).toFixed(1), peakRate: Math.abs(dw) > 0.002 ? +(pk / Math.abs(dw)).toFixed(2) : null, chordDev_pct: Math.abs(dw) > 0.002 ? +((100 * dev) / Math.abs(dw)).toFixed(1) : null };
      } }
    // diffusion estimate (bs_phiExp): where the area grows, on the largest divergence of any inner wall from the centre line
    // (and, for comparison, on the equivalent cone's half-angle); the walls' divergence angles in slowing flow are reported
    const dfz = { wall: 0, cone: 0, slowFrac: 0, top: null, floor: null, brickSide: null, roomSide: null, cone_deg: null, topAny: -Infinity };
    { let inD = false, Aa = 0, phW = 0, phC = 0;
      const mx = (k, x) => { dfz[k] = dfz[k] === null ? x : Math.max(dfz[k], x); };
      for (let i = 1; i <= NM; i++) {
        const c = Cst[i], cp = Cst[i - 1], dz = c[2] - cp[2], cy = Math.atan2(c[1] - cp[1], dz), cx = Math.atan2(c[0] - cp[0], dz);
        const th = [Math.atan2(WL.Yt[i] - WL.Yt[i - 1], dz) - cy, cy - Math.atan2(WL.Yf[i] - WL.Yf[i - 1], dz), Math.atan2(WL.Xb[i] - WL.Xb[i - 1], dz) - cx, cx - Math.atan2(WL.Xr[i] - WL.Xr[i - 1], dz)];
        const thc = Math.atan((Math.sqrt(Ast[i] / Math.PI) - Math.sqrt(Ast[i - 1] / Math.PI)) / ds), pw = bs_phiExp(Math.max(...th)), pc = bs_phiExp(thc);
        dfz.topAny = Math.max(dfz.topAny, th[0] * deg);
        if (Ast[i] > Ast[i - 1]) {
          if (!inD) { Aa = Ast[i - 1]; inD = true; phW = pw; phC = pc; }
          const dF = ((1 - Aa / Ast[i]) ** 2 - (1 - Aa / Ast[i - 1]) ** 2) * (A1 / Aa) ** 2;
          dfz.wall += 0.5 * (pw + phW) * dF; dfz.cone += 0.5 * (pc + phC) * dF; dfz.slowFrac += 1 / NM;
          mx('top', th[0] * deg); mx('floor', th[1] * deg); mx('brickSide', th[2] * deg); mx('roomSide', th[3] * deg); mx('cone_deg', thc * deg);
        } else inD = false;
        phW = pw; phC = pc;
      } }
    const dipOf = (w) => Math.max(0, Math.min(w[0], w[w.length - 1]) - Math.min(...w)) * 1000;
    const metrics = {
      areaIn: A0 * 1e6, areaOut: A1 * 1e6, minInside_mm: minInside * 1000, minRoverD: minRD, uMinRoverD: uMinRD, minRoverDMainBends: minRDmain,
      floorFalls: floorRise === 0, monotoneA: monoA, monotoneB: monoB, monotoneN: monoN, monotoneArea: monoArea,
      maxXOverBrick_mm: (maxXo - brickLim) * 1000, maxTopAboveLimit_mm: (maxTop - ceilLim) * 1000, maxZBeyondOutlet_mm: (maxZo - zF0) * 1000,
      length_mm: L * 1000, offsetX_mm: (xc1 - xr) * 1000, offsetY_mm: (yc1 - yT) * 1000, floorDrop_mm: (Yf0 - Yf1) * 1000,
      bendLoss: zeta, frictionLoss: zf, turnDeg: turn * deg, maxRollDeg: maxRoll * deg, maxTwistDegPerM: maxTwist * deg,
      maxConeHalfAngleDeg: maxCone, minConeHalfAngleDeg: minCone, maxWallAngleA_deg: maxWallA, maxWallAngleB_deg: maxWallB, maxAspectRatePerM: maxAspRate,
      wallExcursion_mm: { top: excursion(WL.Yt), brickSide: excursion(WL.Xb), roomSide: excursion(WL.Xr), floor: excursion(WL.Yf) },
      outerWallExcursion_mm: { top: excursion(WL.Yto), brickSide: excursion(WL.Xbo), roomSide: excursion(WL.Xro), floor: excursion(WL.Yfo) },
      wallTravel_mm: { top: lin.Yt.travel_mm, brickSide: lin.Xb.travel_mm, roomSide: lin.Xr.travel_mm, floor: lin.Yf.travel_mm },
      wallLinearity: { top: lin.Yt, brickSide: lin.Xb, roomSide: lin.Xr, floor: lin.Yf },
      wallThickness_mm: { min: minT * 1000, max: maxT * 1000, inlet: tStart * 1000, outlet: t1 * 1000 },
      diffusionLoss: dfz.wall, diffusionLossCone: dfz.cone, totalLoss: zeta + zf + dfz.wall, slowingFlowFraction: dfz.slowFrac,
      maxDivergenceSlowingDeg: { top: dfz.top, floor: dfz.floor, brickSide: dfz.brickSide, roomSide: dfz.roomSide, equivalentCone: dfz.cone_deg },
      maxTopDivergenceDeg: dfz.topAny, topDip_mm: { inner: dipOf(WL.Yt), outer: dipOf(WL.Yto) },
      topSingleExcursion_mm: { inner: bs_dipGiveBack(WL.Yt) * 1000, outer: bs_dipGiveBack(WL.Yto) * 1000 }, topFree: !!P.tf,
    };
    // a dense scan of the closed-form derivatives (geometry only, 1200 points): a falls and, for a contraction, a b falls
    // (so n and the area are monotone) everywhere, not just at the metric stations
    { const g = {}, NG = 1200; let bad = false;
      for (let i = 1; i < NG; i++) { const v = i / NG; Dz.geo(v, g);
        const badHere = g.la1 > 1e-12 || (contraction && g.D1 > 1e-12) || (!!P.tf && (g.lb1 < -1e-12 || g.y1 - g.hy1 > 1e-12));
        if (badHere) { bad = true; if (badV.length < 6 && (!badV.length || v - badV[badV.length - 1] > 0.01)) badV.push(v); } }
      if (bad) { if (contraction) { monoN = false; metrics.monotoneN = false; } else { monoA = false; metrics.monotoneA = false; } } }
    // top-free: the top's single dip is checked in place of its monotonicity; the floor's straightness is checked too
    const WE = metrics.wallExcursion_mm, WO = metrics.outerWallExcursion_mm;
    const exc = P.tf ? Math.max(WE.brickSide, WE.roomSide, WE.floor, WO.brickSide, WO.roomSide, WO.floor, metrics.topSingleExcursion_mm.inner, metrics.topSingleExcursion_mm.outer)
      : Math.max(...Object.values(metrics.wallExcursion_mm), ...Object.values(metrics.outerWallExcursion_mm));
    const fails = {
      inside: minInside < insideMin ? insideMin - minInside : 0, brick: Math.max(0, maxXo - brickLim), ceil: Math.max(0, maxTop - ceilLim),
      z: maxZo > zF0 + 1e-12 ? maxZo - zF0 : 0, floor: floorRise, walls: exc > 0.05 ? exc : 0,
      shape: monoA && monoB && monoN && monoArea ? 0 : 1, budget: !contraction && rule.budget > dLK ? rule.budget - dLK : 0,
      straight: P.tf && lin.Yf.peakRate > rhoUsed * 1.01 + 0.005 ? lin.Yf.peakRate - rhoUsed : 0,
    };
    fails.badV = badV; fails.any = !!(fails.inside || fails.brick || fails.ceil || fails.z || fails.floor || fails.walls || fails.shape || fails.budget || fails.straight);
    return { L, at, wall, ring, vOfU, uOfV, wallsV, metrics, rows, fails, P, rho: rhoUsed };
  };

  let Mb, tfInfo = null;
  // top-free at one cap, from that cap's v2 design: search, dense check with the same feedback, and the better of the two
  // by the full loss (penalized bend + diffusion + friction, 40 stations), the v2 design kept unless the free top is lower
  const resetMarg = () => { extraV.length = 0; marg.inside = 0.0002; marg.z = 0; marg.outer = 0.00002; };
  const topFreeAt = (P2) => {
    const J2 = trialTF(seedTF(P2), 40);
    let bt = searchTF(P2, J2), Mt = bt.viol > 0 ? null : build(bt.P);
    for (let attempt = 0; Mt && attempt < 3 && Mt.fails.any; attempt++) {
      const fl2 = Mt.fails;
      extraV.push(...fl2.badV.flatMap((v) => [v - 0.004, v, v + 0.004]));
      if (fl2.inside) marg.inside += 1.5 * fl2.inside + 0.0002;
      if (fl2.z) marg.z += 1.5 * fl2.z + 0.00005;
      if (fl2.walls) marg.outer = Math.max(0, marg.outer - 0.00001);
      const b48 = trialTF(bt.P, 48), s48 = b48.viol > 0 ? trialTF(seedTF(P2), 48) : b48;   // (or again from the v2 design)
      bt = refine(s48.J < b48.J ? s48 : b48, 48, 0.02, 0.005, 3, KEYS_TF, trialTF);
      Mt = bt.viol > 0 ? null : build(bt.P);
    }
    const tOK = !!Mt && !Mt.fails.any, useT = tOK && (J2.viol > 0 || bt.J < J2.J * 0.998);
    const fk = Mt ? Object.keys(Mt.fails).filter((k) => k !== 'badV' && k !== 'any' && Mt.fails[k]) : [];
    tfInfo = { lossV2Design: J2.viol > 0 ? null : J2.J, lossTopFree: tOK ? bt.J : null, topFreeDesignPassed: tOK, used: useT,
      ...(tOK ? {} : { failed: Mt ? fk.join(', ') : 'no feasible top-free design in the search' }) };
    resetMarg();
    return useT ? Mt : null;
  };
  if (fixed) Mb = build(best.P);
  else {
    // straightness first: the walls' peak rate is held to rhoMax; only if no design passes the dense check there is the
    // cap relaxed, in steps (unless the caller fixed rhoMax)
    const caps = [rhoMax, ...(p.rhoMax ? [] : [1.8, 2.0, 2.4].filter((r2) => r2 > rhoMax))];
    let keep = null;
    for (const cap of caps) {
      rhoUsed = cap; extraV.length = 0; marg.inside = 0.0002; marg.z = 0; marg.outer = 0.00002;
      // (top-free: tried first, from this cap's coarse v2 design; the v2 design is finished and built only if the free top
      // is not better)
      best = searchCoarse();
      const Mt = p.topFree ? topFreeAt(best.P) : null;
      if (!Mt) best = searchFine(best);
      Mb = Mt || build(best.P);
      for (let attempt = 0; !Mt && attempt < 3 && Mb.fails.any && best.viol === 0; attempt++) {
        // the trial stations missed something between them: check there too, widen that margin, search again nearby
        const fl2 = Mb.fails;
        extraV.push(...fl2.badV.flatMap((v) => [v - 0.004, v, v + 0.004]));
        if (fl2.inside) marg.inside += 1.5 * fl2.inside + 0.0002;
        if (fl2.z) marg.z += 1.5 * fl2.z + 0.00005;
        if (fl2.walls) marg.outer = Math.max(0, marg.outer - 0.00001);
        best = refine({ ...trial(best.P, 48), P: best.P }, 48, 0.02, 0.005, 3);
        if (best.viol > 0) break;
        Mb = build(best.P);
      }
      if (!keep || !Mb.fails.any || (keep.fails.any && Mb.metrics.minInside_mm > keep.metrics.minInside_mm)) keep = Mb;
      if (!Mb.fails.any) break;
    }
    Mb = keep; rhoUsed = Mb.rho;
  }
  const { L, at, wall, ring, vOfU, uOfV, wallsV, metrics, rows, fails } = Mb;
  const P = Mb.P;

  // ---- verdict ----
  const why = [];
  if (zF0 > zMax + 1e-9) why.push(`outlet plane zF0 = ${zF0.toFixed(4)} is beyond ${zMax} (the flange would reach the steel post at z = 3.094): use zT = ${(zMax - Lb).toFixed(3)} for Lb = ${Lb}`);
  if (fails.inside) why.push(`inside of a bend only ${metrics.minInside_mm.toFixed(1)} mm (need 4): Lb = ${Lb} is too short for this offset with straight walls${p.topFree ? ' (even with the top free)' : ''}`);
  if (fails.brick) why.push(`outer wall ${(fails.brick * 1000).toFixed(1)} mm past the brick limit`);
  if (fails.ceil) why.push(`outer wall ${(fails.ceil * 1000).toFixed(1)} mm above the ceiling limit`);
  if (fails.z) why.push(`body reaches ${(fails.z * 1000).toFixed(2)} mm beyond the outlet plane`);
  if (fails.floor) why.push(`floor rises by ${(fails.floor * 1000).toFixed(3)} mm somewhere (condensate would pool)`);
  if (fails.walls) why.push(`a wall goes back on itself by ${fails.walls.toFixed(3)} mm (limit 0.05${P.tf ? '; beyond the top\'s one dip' : ''})`);
  if (fails.straight) why.push(`the floor runs ${(fails.straight + rhoUsed).toFixed(2)} x its mean rate (cap ${rhoUsed})`);
  if (fails.budget) why.push(`the section's a b falls by more than the corner-squaring can make up, so the area cannot keep growing`);
  if (fails.shape) why.push(`no straight-walled design${p.topFree ? ' (even with the top free)' : ''} keeps a, b, n and the area monotone here (${['a', 'b', 'n', 'area'].filter((k, i) => ![metrics.monotoneA, metrics.monotoneB, metrics.monotoneN, metrics.monotoneArea][i]).join(', ')} not monotone)`);
  const ok = why.length === 0;

  // ---- what the slot costs: areas, velocities, the spigot wall ----
  // the slot section is a spigot with 2 mm walls inside the 49 x 239 outline (the 50 x 240 sleeve less 1 mm fitting clearance)
  const spA = a1 + 0.002, spB = b1 + 0.002, slotArea = (wt) => bs_seK(n1) * (spA - wt) * (spB - wt);
  metrics.spigotWall = [0.003, 0.002, 0.0015, 0.001, 0].map((w) => ({ wall_mm: w * 1000, area_mm2: +(slotArea(w) * 1e6).toFixed(0), exitDynamicPressure: +((A1 / slotArea(w)) ** 2).toFixed(3) }));
  metrics.DhIn_mm = (4000 * A0) / bs_perimeter(r0, r0, n0); metrics.DhOut_mm = (4000 * A1) / bs_perimeter(a1, b1, n1);
  metrics.velocityRatioSlotToPipe = A0 / A1;
  const tEnd = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  if (A1 < A0) notes.push(`the slot (${(A1 * 1e6).toFixed(0)} mm2) is the bottleneck: ${(A0 / A1).toFixed(2)}x the pipe's velocity, ${((A0 / A1) ** 2).toFixed(2)}x its dynamic pressure; the exit loss (1 slot dynamic pressure, more with the cowl) outweighs everything inside this part (bend ${metrics.bendLoss.toFixed(3)}, friction ${metrics.frictionLoss.toFixed(3)})`);
  else notes.push(`the DN100 bore (${(A0 * 1e6).toFixed(0)} mm2) is the bottleneck, not the slot (${(A1 * 1e6).toFixed(0)} mm2): this part is a mild diffuser (equivalent half-angle <= ${metrics.maxConeHalfAngleDeg.toFixed(1)} deg)`);
  notes.push(`2 mm spigot walls leave ${(A1 * 1e6).toFixed(0)} mm2 of the ${(slotArea(0) * 1e6).toFixed(0)} mm2 inside the ${(spA * 2000).toFixed(0)} x ${(spB * 2000).toFixed(0)} spigot outline (3 mm walls left ${(slotArea(0.003) * 1e6).toFixed(0)} mm2)`);
  if (P.tf) notes.push(`walls (top free): room side on a ${P.x0 > 0 ? `[${P.x0.toFixed(3)}, 1] ` : ''}schedule with ramps ${P.r1x.toFixed(3)}/${P.r2x.toFixed(3)}; the centre's vertical move on [${P.c0.toFixed(3)}, ${P.c1.toFixed(3)}] with ramps ${P.r1c.toFixed(3)}/${P.r2c.toFixed(3)}, ahead of the depth, brick side and wall taper on [${P.y0.toFixed(3)}, 1] with ramps ${P.r1y.toFixed(3)}/${P.r2y.toFixed(3)}; so the top dips ${metrics.topDip_mm.inner.toFixed(1)} mm and recovers (one smooth dip), while the floor still falls all the way at <= ${rhoUsed} x its mean rate; ${evals} trial designs`);
  else notes.push(`walls: room side on a ${P.x0 > 0 ? `[${P.x0.toFixed(3)}, 1] ` : ''}schedule with ramps ${P.r1x.toFixed(3)}/${P.r2x.toFixed(3)}; brick side, top, floor and the wall taper ${P.y0 > 0 ? `wait until v = ${P.y0.toFixed(3)} (the room side leads, so the section shrinks before it deepens) and ` : ''}ramp ${P.r1y.toFixed(3)}/${P.r2y.toFixed(3)}; peak wall rate <= ${rhoUsed} x mean${rhoUsed > rhoMax ? ` (relaxed from ${rhoMax}: nothing straighter is feasible here)` : ''}${fixed ? '; fixed by the caller' : `; ${evals} trial designs`}`);
  if (lam > 0 && dTopRaw >= -0.005) notes.push(`the slot top is ${dTopRaw >= 0 ? `${(dTopRaw * 1000).toFixed(1)} mm above` : `only ${(-dTopRaw * 1000).toFixed(1)} mm below`} the pipe's top, so the pipe's 1 deg fall is levelled in the first ${(lf * 1000).toFixed(0)} mm (the top dips ${(Math.max(0, fall * lf / 2 - r0 * (1 - c0)) * 1000).toFixed(3)} mm there, inherited from the pipe)`);
  if (p.topFree && tfInfo) {
    if (P.tf) notes.push(`top free: loss objective (bend with its separation risk, friction, diffusion) ${tfInfo.lossTopFree.toFixed(3)}${tfInfo.lossV2Design === null ? ' (the straight top\'s coarse design does not pass at 40 stations, so no like-for-like figure)' : ` against ${tfInfo.lossV2Design.toFixed(3)} for the straight top`}`);
    else notes.push(`top free asked, top kept straight: ${tfInfo.topFreeDesignPassed ? 'freeing it did not lower the loss here' : `the free-top design failed the dense check (${tfInfo.failed})`}`);
  }
  if (p.topFree && metrics.slowingFlowFraction > 0.01) notes.push(`the flow slows over ${(100 * metrics.slowingFlowFraction).toFixed(0)} % of the run (area ${(A0 * 1e6).toFixed(0)} -> ${(A1 * 1e6).toFixed(0)} mm2); diffusion estimate ${metrics.diffusionLoss.toFixed(4)} (Idelchik, on the widest wall divergence ${Math.max(...Object.values(metrics.maxDivergenceSlowingDeg).filter((x) => x !== null)).toFixed(1)} deg; ${metrics.diffusionLossCone.toFixed(4)} on the equivalent cone, ${metrics.maxDivergenceSlowingDeg.equivalentCone.toFixed(1)} deg)`);
  if (ok && metrics.minRoverD < 1) notes.push(`Lb = ${Lb} is short for this offset: min R/D only ${metrics.minRoverD.toFixed(2)} (bends tighter than their own depth)`);

  return { ok, why: ok ? '' : why.join('; '), L, at, wall, ring, vOfU, uOfV, wallsV, metrics, rows,
    design: { ...P, beta, kappa: kap, outerExactX: muX, lambda: lam, fadeLen: lf, rhoMax, rhoUsed, rdTarget, evals, contraction, shapeC: contraction ? cK : null, Dx: xc1 - xr, Dy: yc1 - yT, C0, C1, T0, T1, zF0, xr, yT, tStart, t1, route, gap, Lb, ...(p.topFree ? { topFreeAsked: true, tfInfo } : {}) },
    notes, buildMs: tEnd - tStart0 };
}
