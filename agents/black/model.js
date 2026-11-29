/* =============================================================================================
   THE BLACK SLOT TRANSITION, v2: walls first, round-cornered sections (pure function; no imports, no DOM, no THREE).
   Units: metres, world axes (x across towards the brick, y up, z forward along the run).

   slotTransitionModel(p) -> { ok, why, L, at(u), wall(u), ring(u, N, outer, phase), metrics, rows, design, notes }
   at(u) -> { C, T, Wd, Hd, a, b, rc, K, v, t, u, s }; ring: N points evenly spaced by arc length from +Hd towards -Wd
   (p.topFree: let the top wall dip once, section 6)

   The user's rule: a wall never gives back an extreme it has reached, and walls run as straight as the ends allow.
   So the model is built from the four walls of the bore, and the centre line and the section follow from them.

   1. SCHEDULES. A "smooth trapezoid" W(v) on a window [v0, 1] (v = (z - zT)/Lb): its rate W' ramps up, holds, ramps
      down; each ramp is itself trapezoidal in acceleration (bs_ramp), so W is straight in the middle, C3, with zero
      slope and curvature at both ends. Closed form (piecewise polynomial), with int W too. Its peak rate 1/(L J1) is
      the wall's straightness: every wall's peak rate is held to rhoMax (1.6) x its mean rate over the run.
      WX (room side) runs on [0, 1]; WY (brick side, top, floor, wall taper) on [y0, 1]: for a contraction it waits
      (y0 >= 0.02) so the section narrows before it deepens.
   SECTIONS are rounded rectangles: half-sides a (along Wd) and b (along Hd), circular corners of radius rc <= min(a, b),
   area 4ab - (4 - pi) rc^2: a circle at the pipe (a = b = rc = r0), the slot's 45 x 235 R1.5 at the flange.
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
      A rounded rectangle's extent along an in-plane direction (p, q) is (a - rc)|p| + (b - rc)|q| + rc sqrt(p^2 + q^2), so
      the x half-extent is exactly a sqrt(1 - Tx^2): a = hx / sqrt(1 - Tx^2) exactly; and b = bt + k rc exactly, from hy
      (bt = (hy - a |Wd.y|) / Hd.y; k, the yaw coupling through the small Wd.y, is 0 without yaw).
   4. CORNERS. G = (4 - pi)(a^2 - rc^2) >= 0 is the area the corners add to the stadium (rc = a, the roundest section the
      walls allow); rc = sqrt(a^2 - G / (4 - pi)) falls wherever a does as long as G' >= 0, and never exceeds a.
      contraction (pvc, flex): the short side's flat a - rc grows on its own schedule WF on [w0, w1] (searched), so rc =
      a - (a1 - rc1) WF; the area's fall is checked. (Squaring costs area, which the shrinking a b pays for: it comes late.)
      expansion (pvc100): E = 1.1 x the stadium's dips so far (int pos(-S'), exactly: S' is closed form and its zeros are
      solved) + the rest of the slot's corner area on WX, where E = G - chi Y is the corners' area less the share chi =
      1 - WX of the yaw term Y = 4 a k (a - rc) (b = bt + k rc): rc is the smaller root of the quadratic E = F (CQ (2a - F)
      - 4 a chi k), F = a - rc. Then A = S + E - (1 - chi) Y, A' = S' + 1.1 pos(-S') + rest WX' - ((1 - chi) Y)' >= 0 up
      to the (late, small) yaw remainder, which is checked, as is rc's fall; rest >= 0 is the budget. (No schedule of its
      own can do this: for DN100 no straight-walled design with G on any one schedule keeps its area one-way; the
      corners have to square up exactly where the stadium dips.)
   5. WALL THICKNESS t(u): the outer surface is the bore offset by t (half-sides + t, corner radius + t), so its x and y
      half-extents are hx + t sqrt(1 - Tx^2) and hy + t sqrt(1 - Ty^2), exactly. t makes one outer pair exactly inner +/-
      tau, tau going from the socket's (pipe outside + 3.3 mm) outer to 2 mm at the flange on WY: the x pair when the top falls far,
      else the y pair. The other pair carries the section's tilt ripple (<= ~0.05 mm), which is checked.
   The design constants (y0, r1x, r2x, the split of WY's ramps; for a contraction the corners' window) are searched at
   construction: straightness first, then the Idelchik bend loss, under every hard constraint (inside >= 4 mm, a b rc and
   the area one-way, walls monotone, nothing past zF0). Only if nothing passes at rhoMax is the cap relaxed (1.8, 2.0,
   2.4); else ok:false.
   6. TOP FREE (p.topFree, default false; false gives exactly the walls above). The centre's vertical move gets its own
      schedule WC on [c0, c1]; WY keeps the depth, the brick side and the wall taper, on [h0, 1]. With the centre moving
      ahead of the depth, the vertical S-bend is made while the section is still shallow, and the top dips and recovers
      (one smooth dip, checked inner and outer); the floor still falls all the way at <= rhoMax x its mean rate, and the
      brick and room sides are as above. WC = WY gives the v2 design back, so the search starts there; the free top is
      kept only if it passes the same dense check and lowers the loss (penalized bend + friction + diffusion).
   7. DIFFUSION (metrics, both modes): where the area grows, Idelchik's expansion coefficient 3.2 tan^1.25(theta) on the
      widest local divergence of any wall from the centre line, in his (1 - A_in/A_out)^2 form, applied locally (an
      estimate; bs_phiExp). DN150 and flex contract all the way (zero); DN100 grows 25 % (8430 -> 10573 mm2).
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
// ROUNDED RECTANGLES. A section is the rectangle of half-sides a, b with circular corners of radius rc (0 <= rc <= min(a, b)):
// a rectangle of half-sides a - rc, b - rc grown by a disc of radius rc. Its support function (the farthest extent in the
// in-plane direction (p, q)) is therefore linear in the half-sides: (a - rc)|p| + (b - rc)|q| + rc sqrt(p^2 + q^2), exact.
// Offsetting by a wall t gives half-sides a + t, b + t and corner radius rc + t. Area 4ab - (4 - pi) rc^2.
function bs_rrSup(a, b, rc, p, q) { return (a - rc) * Math.abs(p) + (b - rc) * Math.abs(q) + rc * Math.sqrt(p * p + q * q); }
function bs_rrArea(a, b, rc) { return 4 * a * b - (4 - Math.PI) * rc * rc; }
function bs_rrPerim(a, b, rc) { return 4 * (a + b) - (8 - 2 * Math.PI) * rc; }
// the point at arc length s along the boundary, from the top centre (0, b), running towards -X (counter-clockwise), into o
function bs_rrPoint(a, b, rc, s, o) {
  const fa = a - rc, fb = b - rc, qa = (Math.PI * rc) / 2, P = 4 * fa + 4 * fb + 4 * qa;
  s -= P * Math.floor(s / P);
  const seg = [fa, qa, 2 * fb, qa, 2 * fa, qa, 2 * fb, qa, fa];
  let k = 0; while (k < 8 && s > seg[k]) { s -= seg[k]; k++; }
  const arc = (cx, cy, th0) => { const th = th0 + (rc > 0 ? s / rc : 0); o[0] = cx + rc * Math.cos(th); o[1] = cy + rc * Math.sin(th); };
  if (k === 0) { o[0] = -s; o[1] = b; } else if (k === 1) arc(-fa, fb, Math.PI / 2); else if (k === 2) { o[0] = -a; o[1] = fb - s; }
  else if (k === 3) arc(-fa, -fb, Math.PI); else if (k === 4) { o[0] = -fa + s; o[1] = -b; } else if (k === 5) arc(fa, -fb, 1.5 * Math.PI);
  else if (k === 6) { o[0] = a; o[1] = -fb + s; } else if (k === 7) arc(fa, fb, 0); else { o[0] = fa - s; o[1] = b; }
  return o;
}
// r: pipe outer radius, r0: bore radius at the joint, gap: default pipe top below the ceiling (set by the white piece),
// slot: the default outlet section, the same for every route: the spigot bore 45 x 235 with R1.5 corners (the sleeve's
// 50 x 240 R4 bore less 0.5 mm fitting clearance a side, 49 x 239 R3.5, less 2 mm spigot walls)
function bs_routeSpec(route) {
  const slot240 = { xc: 1.571, yc: 2.473, a: 0.0225, b: 0.1175, rc: 0.0015 };
  if (route === 'pvc') return { r: 0.080, r0: 0.0768, socket: true, gap: 0.016, beta: 0, label: 'DN150 PVC', slot: slot240 };
  if (route === 'pvc100') return { r: 0.055, r0: 0.0518, socket: true, gap: 0.028, beta: 0, label: 'DN100 PVC', slot: slot240 };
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
  // slot section at the outlet: the spigot outline 49 x 239 R3.5 less 2 mm spigot walls (tSp = 0.002): 45 x 235 R1.5
  // (a legacy slot.n is ignored)
  const SD = RS.slot, xc1 = slot.xc ?? SD.xc, yc1 = slot.yc ?? SD.yc, a1 = slot.a ?? SD.a, b1 = slot.b ?? SD.b, rc1 = slot.rc ?? SD.rc;
  const r = RS.r, r0 = RS.r0;
  if (!(rc1 >= 0 && rc1 <= Math.min(a1, b1))) return fail(`slot corner radius rc = ${rc1} must lie in [0, min(a, b)]`);
  if (!(a1 <= r0 && b1 >= r0)) return fail(`the slot must be narrower and deeper than the bore (a ${a1} <= ${r0} <= b ${b1})`);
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
  const CQ = 4 - Math.PI, A0 = Math.PI * r0 * r0, A1 = bs_rrArea(a1, b1, rc1), contraction = A1 < A0, lnAr = Math.abs(Math.log(A1 / A0));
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
    // (contraction) the short side's flat a - rc grows on its own schedule WF on [w0, w1] (ramps 0.45 / 0.45 of the window)
    const FS = contraction ? bs_trap(P.w0, 0.45, 0.45, P.w1) : null, ef = { W: 0, W1: 0 };
    X(1, ex); Y(1, ey); if (tf) CS(1, ec);
    const E1 = lam * (phi / 2) + (1 - lam) * (1 - ec.IW);
    const dcy = yc1 - yT + fl * E1;
    // geometry at v into o (scalars only): schedules, walls, C, C', C'', frame, curvature, hx, hy, hx', hy', tau; the section
    // (a, b, rc, A, wall t) and the v-derivatives of a, b, rc and A
    const geo = (v, o) => {
      X(v, ex); Y(v, ey); if (tf) CS(v, ec); if (FS) FS(v, ef);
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
      o.tau = tau0 + dtau * WYe; o.taux = taux0 + dtaux * WYe; o.WX = ex.W; o.WX1 = ex.W1; o.WYe = WYe; o.WC = WC; o.WF = ef.W; o.WF1 = ef.W1;
      const s2 = o.x1 * o.x1 + o.y1 * o.y1 + Lb * Lb, sp = Math.sqrt(s2), Tx = o.x1 / sp, Ty = o.y1 / sp, Tz = Lb / sp;
      const dd = (o.x2 * Tx + o.y2 * Ty) / s2;
      o.Kx = o.x2 / s2 - dd * Tx; o.Ky = o.y2 / s2 - dd * Ty; o.Kz = -dd * Tz;
      const rho = Math.sqrt(Ty * Ty + Tz * Tz);
      o.sp = sp; o.sp1 = (o.x1 * o.x2 + o.y1 * o.y2) / sp; o.Tx = Tx; o.Ty = Ty; o.Tz = Tz; o.rho = rho;
      o.Wx = rho; o.Wy = (-Tx * Ty) / rho; o.Wz = (-Tx * Tz) / rho; o.Hx = 0; o.Hy = Tz / rho; o.Hz = -Ty / rho;
      // section. a: the x half-extent is exactly a rho (Hd.x = 0), so a = hx / rho. b: the y half-extent is the support
      // (a - rc)|Wy| + (b - rc) Hy + rc sy (sy = sqrt(Wy^2 + Hy^2) = sqrt(1 - Ty^2)), so b = bt + k rc with
      // bt = (hy - a|Wy|) / Hy, k = (|Wy| + Hy - sy) / Hy (0 without yaw). The stadium (rc = a, the roundest section these
      // walls allow) has area S = 4 a (bt + k a) - (4 - pi) a^2; the section's own area A comes from the area rule (sect)
      const Tx1 = sp * o.Kx, Ty1 = sp * o.Ky, Tz1 = sp * o.Kz, rho1 = (-Tx * Tx1) / rho;   // dT/dv = sp K
      const a = o.hx / rho, ad = o.hx1 / rho - (o.hx * rho1) / (rho * rho);
      const Hy = o.Hy, Hyd = Tz1 / rho - (Tz * rho1) / (rho * rho), Wyd = -(Tx1 * Ty + Tx * Ty1) / rho + (Tx * Ty * rho1) / (rho * rho);
      const aw = Math.abs(o.Wy), awd = o.Wy >= 0 ? Wyd : -Wyd, sy = Math.sqrt(1 - Ty * Ty), syd = (-Ty * Ty1) / sy;
      const bt = (o.hy - a * aw) / Hy, btd = (o.hy1 - ad * aw - a * awd) / Hy - (bt * Hyd) / Hy;
      const k = (aw + Hy - sy) / Hy, kd = (awd + Hyd - syd) / Hy - (k * Hyd) / Hy;
      o.a = a; o.ad = ad; o.bt = bt; o.btd = btd; o.k = k; o.kd = kd; o.sy = sy; o.la1 = ad / a;
      o.S = 4 * a * (bt + k * a) - CQ * a * a; o.Sd = 4 * (ad * bt + a * btd) + 4 * (2 * a * ad * k + a * a * kd) - 2 * CQ * a * ad;
      // wall thickness: the outer is the bore offset by t (half-sides + t, corner radius + t), so its x half-extent is
      // hx + t rho and its y half-extent hy + t sy: the x pair is exact with t = tau_x / rho, the y pair with t = tau / sy
      o.t = (1 - muX) * (o.tau / sy) + (muX * o.taux) / rho;
      return o;
    };
    // the section from the geometry and G >= 0, the corners' squaring beyond the stadium (and G' >= 0): (4 - pi)(a^2 - rc^2)
    // = G, so rc <= a, and rc falls wherever a does (exactly: rc' = (2 a a' - G'/(4 - pi)) / (2 rc)). b = bt + k rc, A = 4 a b
    // - (4 - pi) rc^2 = S + G - 4 a k (a - rc): the area rule below sets G for A; the small yaw term is checked with the area
    const sect = contraction ? (o, G, Gd) => {
      const a = o.a, k = o.k, r2 = a * a - G / CQ, rc = Math.sqrt(Math.max(0, r2)), rcd = (2 * a * o.ad - Gd / CQ) / (2 * rc);
      const b = o.bt + k * rc, bd = o.btd + o.kd * rc + k * rcd;
      o.rc = rc; o.rcd = rcd; o.b = b; o.lb1 = bd / b; o.A = 4 * a * b - CQ * rc * rc; o.Ad = 4 * (o.ad * b + a * bd) - 2 * CQ * rc * rcd;
      o.rcBad = r2 <= 0 ? 1 : 0;
      return o;
    } : (o, E, Ed) => {
      // (expansion) E = G - chi Y: the corners also make up the yaw term Y = 4 a k (a - rc) while chi = 1 - WX is near 1,
      // so A = S + E - (1 - chi) Y: early on (where the yaw ramps up across the dips' edges) the area follows the rule
      // exactly; towards the outlet (chi -> 0, yaw -> 0) this is the plain G-form, well conditioned where rc is small.
      // E = F (CQ (2a - F) - 4 a kt), F = a - rc, kt = chi k: the smaller root
      const a = o.a, k = o.k, chi = 1 - o.WX, kt = chi * k, ktd = chi * o.kd - o.WX1 * k, akd = o.ad * kt + a * ktd;
      const c = 2 * CQ * a - 4 * a * kt, disc = c * c - 4 * CQ * E, sq = Math.sqrt(Math.max(1e-30, disc)), F = (2 * E) / (c + sq), rc = a - F;
      const Fd = (Ed - F * (2 * CQ * o.ad - 4 * akd)) / sq, rcd = o.ad - Fd;
      const b = o.bt + k * rc, bd = o.btd + o.kd * rc + k * rcd;
      o.rc = rc; o.rcd = rcd; o.b = b; o.lb1 = bd / b; o.A = 4 * a * b - CQ * rc * rc; o.Ad = 4 * (o.ad * b + a * bd) - 2 * CQ * rc * rcd;
      o.rcBad = disc <= 0 || rc < 0 ? 1 : 0;
      return o;
    };
    return { X, Y, geo, sect, E1, dcy };
  };
  // THE CORNERS. G = (4 - pi)(a^2 - rc^2) >= 0 is the area the corners add beyond the stadium (rc = a, the roundest section
  // the walls allow, of area S = 4 a (bt + k a) - (4 - pi) a^2); rc falls wherever a does as long as G' >= 0.
  // contraction (pvc, flex): the short side's flat F = a - rc grows on its own schedule, F = (a1 - rc1) WF (so G = (4 - pi)
  //   F (2a - F)): rc = a - F only falls and stays <= a; WF's window is searched, and the area's fall is checked. Squaring
  //   costs area, which the shrinking a b pays for, so it comes late.
  // expansion (pvc100): H = (1 + eta) D(v) + rest WX, D(v) = int_0^v pos(-S') the stadium's dips so far: the area rises with
  //   the stadium, keeps rising a little (eta = 10 %) where the stadium dips, and the rest of the slot's area comes with the
  //   room side; H = E = A - S + (1 - chi) Y (sect), so A' = S' + (1 + eta) pos(-S') + rest WX' - ((1 - chi) Y)', the
  //   last term the yaw remainder, chi = 1 - WX: small, late, and checked. D is exact: S' is closed form, its zeros are
  //   found (sampled, then regula falsi), and over each dip D grows by exactly the stadium's fall. rest >= 0 is the
  //   budget (the corners can make up the dips). (No rule tied to one schedule does it: with H on any one of the walls'
  //   schedules, no straight-walled DN100 design keeps its area one-way)
  const S1 = 4 * a1 * b1 - CQ * a1 * a1, ETA = 0.1, fl1 = a1 - rc1;
  const areaRule = (Dz, N, cache, bis = 30) => {
    const out = [0, 0];
    if (contraction) return { H: (o) => { const F = fl1 * o.WF, Fd = fl1 * o.WF1; out[0] = CQ * F * (2 * o.a - F); out[1] = 2 * CQ * (Fd * (o.a - F) + F * o.ad); return out; }, budget: 0 };
    const o = {}, Sd = (v) => { Dz.geo(v, o); return o.Sd; }, Sv = (v) => { Dz.geo(v, o); return o.S; };
    // the dips [p, q] (S' < 0), with S(p) and S(q). (The samples' geometry is kept for the caller's stations, if asked)
    const at = (i) => { if (!cache) return Sd(i / N); const q = cache[i] || (cache[i] = {}); Dz.geo(i / N, q); return q.Sd; };
    const dips = []; let pv = 0, ps = at(0), start = ps < 0 ? 0 : null;
    for (let i = 1; i <= N; i++) {
      const v = i / N, sv = at(i);
      if ((ps < 0) !== (sv < 0)) {   // a zero of S' in (pv, v): regula falsi (Illinois), to 1e-10 in v
        let lo = pv, hi = v, flo = ps, fhi = sv, side = 0, z = (lo + hi) / 2;
        for (let it = 0; it < bis && hi - lo > 1e-10; it++) {
          z = (lo * fhi - hi * flo) / (fhi - flo); if (!(z > lo && z < hi)) z = (lo + hi) / 2;
          const fz = Sd(z);
          if ((fz < 0) === (flo < 0)) { lo = z; flo = fz; if (side === -1) fhi /= 2; side = -1; } else { hi = z; fhi = fz; if (side === 1) flo /= 2; side = 1; }
        }
        if (ps < 0) { dips.push([start, z]); start = null; } else start = z;
      }
      pv = v; ps = sv;
    }
    if (start !== null) dips.push([start, 1]);
    const dd = dips.map(([p0, q0]) => [p0, q0, Sv(p0), Sv(q0)]);
    const Dtot = dd.reduce((t, x) => t + (x[2] - x[3]), 0), rest = A1 - S1 - (1 + ETA) * Dtot;
    // (out of budget, rest < 0: the dips are followed only in part, so the ends still hold, and the design is penalized)
    const scl = rest < 0 ? (A1 - S1) / ((1 + ETA) * Dtot) : 1, rp = Math.max(0, rest), f = (1 + ETA) * scl;
    return { H: (q, v) => {
      let D = 0, Dd = 0;
      for (const [p0, q0, sp0, sq0] of dd) { if (v <= p0) break; if (v >= q0) D += sp0 - sq0; else { D += sp0 - q.S; Dd = -q.Sd; } }
      out[0] = f * D + rp * q.WX; out[1] = f * Dd + rp * q.WX1; return out;
    }, budget: -rest, edges: dd.flatMap((x) => [x[0], x[1]]) };
  };

  // ---- trial evaluation of a design on M stations ----
  // a, b and the area are checked on their closed-form v-derivatives with a small margin, at the stations and at check-only
  // stations where the ramps start; the outlet end is checked exactly (endViol). In a contraction rc only falls by
  // construction (a falls and the flat grows); in an expansion its fall is checked too. Every inner wall and the exact outer pair are monotone by construction; the other outer pair carries
  // the section-tilt ripple, which is measured.
  const marg = { inside: 0.0002, outer: 0.00002, z: 0, eps: 0.01 };
  // the inner walls' divergence from the centre line (world y-z / x-z projections; > 0 diverging): top, floor, brick, room
  const bs_divMax = (o) => { const cy = Math.atan(o.y1 / Lb), cx = Math.atan(o.x1 / Lb);
    return Math.max(Math.atan((o.y1 + o.hy1) / Lb) - cy, cy - Math.atan((o.y1 - o.hy1) / Lb), Math.atan((o.x1 + o.hx1) / Lb) - cx, cx - Math.atan((o.x1 - o.hx1) / Lb)); };
  const extraV = [], CHK = [0.55, 0.62, 0.68, 0.73, 0.77, 0.81, 0.845, 0.875, 0.9, 0.925, 0.945, 0.965, 0.98, 0.99];
  const sgnA = Math.sign(A1 - A0);
  const sg1 = muX < 0.5 ? Math.sign(dXbo) : Math.sign(dYto) || 1, sg2 = muX < 0.5 ? 1 : -1;   // room side always rises, floor always falls
  // margins vanish to 6th order at each schedule's own start and at the outlet (the ramps start quartically)
  const muAt = (v, v0) => { if (v <= v0) return 0; const w = (v - v0) / (1 - v0), q = w * (1 - w), q3 = q * q * q; return marg.eps * 4096 * q3 * q3; };
  const shapeViol = (o, v, P) => {
    let s = 0;
    const ma = muAt(v, P.x0), mb = muAt(v, P.y0);
    if (o.la1 > -ma) s += (o.la1 + ma) * 0.01;                                  // a falls (and with it rc)
    if (o.lb1 < mb) s += (mb - o.lb1) * 0.01;                                   // b grows (or holds before y0)
    const mA = muAt(v, Math.min(P.x0, P.y0)) * lnAr, lA = (sgnA * o.Ad) / o.A;   // the area moves one way (with S, give or take
    if (lA < mA) s += (mA - lA) * 0.01;                                         //  the yaw term)
    if (o.rc > o.a) s += (o.rc - o.a) / o.a;                                    // (G < 0: only out of budget)
    if (!contraction && o.rcd > 0) s += (o.rcd / o.a) * 0.01;                   // (expansion) rc falls: checked
    s += o.rcBad;
    return s;
  };
  // the outlet end, exactly: 1 - W -> cW eps^5 for every schedule ending at the outlet (cW = 0.5/(q^3 J_q) / (J1 L^5 r2^4)),
  // so a reaches a1 from above and, in a contraction, the area keeps falling to the end: A' -> 5 eps^4 [4 (a' b1 + a1 b')
  // - 2 (4 - pi) rc1 rc'] with a' = (dXb WB' - dXr WX')/2, b' = (b1 - r0)((1 - kap) WY' + kap WX'), rc' = a' - (a1 - rc1) WF'
  // (the frame's terms are O(eps^8)). (In an expansion the rule keeps it growing there.)
  const endViol = (P) => {
    const cR = 0.5 / (bs_RQ * bs_RQ * bs_RQ * bs_RJ), AX = cR / ((1 - (P.r1x + P.r2x) / 2) * Math.pow(1 - P.x0, 5) * Math.pow(P.r2x, 4)), AY = cR / ((1 - (P.r1y + P.r2y) / 2) * Math.pow(1 - P.y0, 5) * Math.pow(P.r2y, 4));
    let s = 0;
    const ax = AX * (dXr - beta * dXb), ay = AY * (1 - beta) * Math.max(0, dXb);
    if (ax < 1.3 * ay) s += (1.3 * ay - ax) / (ax + ay);
    if (contraction) {
      const AW = P.w1 < 1 ? 0 : cR / (0.55 * Math.pow(1 - P.w0, 5) * Math.pow(0.45, 4));
      const Pa = (dXb * ((1 - beta) * AY + beta * AX) - dXr * AX) / 2, Pb = (b1 - r0) * ((1 - kap) * AY + kap * AX), Pr = Pa - fl1 * AW;
      let good = 0, bad = 0;
      for (const x of [4 * Pa * b1, 4 * a1 * Pb, -2 * CQ * rc1 * Pr]) { if (x < 0) good -= x; else bad += x; }
      if (good < 1.3 * bad) s += (1.3 * bad - good) / (good + bad);
    }
    return s * 0.01;
  };
  // top-free designs: the floor keeps v2's rule (falls, peak rate <= rhoUsed x its mean, 1 % slack for the fall's fade);
  // the top may make one dip (checked inner and outer), and the objective adds the diffusion estimate and friction
  const dYf = Yf1 - Yf0;
  const evalDesign = (P, M) => {
    const cache = contraction ? null : [], Dz = makeDesign(P), rule = areaRule(Dz, M, cache, 14), tf = !!P.tf;
    let o = {};
    const sec = (v) => { const [H, Hd] = rule.H(o, v); Dz.sect(o, H, Hd); };
    let viol = endViol(P) + (!contraction && rule.budget > -0.02 * (A1 - S1) ? (rule.budget / (A1 - S1) + 0.02) * 0.1 : 0), zeta = 0, minRD = Infinity, pA = 0, xbE = 0, xrE = 0, excB = 0, excR = 0;
    let diff = 0, zfr = 0, Aa = 0, inD = false, phP = 0;
    const topI = tf ? new Float64Array(M + 1) : null, topO = tf ? new Float64Array(M + 1) : null, flO = tf ? new Float64Array(M + 1) : null, fCap = rhoUsed * 1.01 * Math.abs(dYf);
    for (let i = 0; i <= M; i++) {
      const v = i / M; if (cache) o = cache[i]; else Dz.geo(v, o); sec(v);
      const ao = o.a + o.t, bo = o.b + o.t, rco = o.rc + o.t, ka = Math.hypot(o.Kx, o.Ky, o.Kz);
      if (ka > 1e-9) {
        const kw = o.Kx * o.Wx + o.Ky * o.Wy + o.Kz * o.Wz, kh = o.Ky * o.Hy + o.Kz * o.Hz;
        const rd = 1 / (2 * bs_rrSup(o.a, o.b, o.rc, kw, kh)); if (rd < minRD) minRD = rd;
        const need = insideMin + marg.inside, inside = (1 - bs_rrSup(ao, bo, rco, kw, kh)) / ka;
        if (inside < need) viol += need - inside;
        zeta += 0.9 * 0.21 * ka * bs_bendB(rd) * (1 + Math.pow(rdTarget / rd, 8)) * (A1 / o.A) * (A1 / o.A) * (o.sp / M) * ((i === 0 || i === M) ? 0.5 : 1);
      }
      if (i < M) { const zm = o.z + bs_rrSup(ao, bo, rco, o.Wz, o.Hz); if (zm > zF0 - marg.z) viol += zm - zF0 + marg.z; }
      viol += shapeViol(o, v, P);
      if (i && (o.A - pA) * sgnA < 0) viol += (Math.abs(o.A - pA) / A0) * 0.05;
      if (tf) {
        const fr = o.y1 - o.hy1, hyo = o.hy + o.t * o.sy;   // (the outer's y half-extent)
        if (fr > 0) viol += fr * 0.01; else if (-fr > fCap) viol += (-fr - fCap) * 0.01;
        topI[i] = o.y + o.hy; topO[i] = o.y + hyo; flO[i] = o.y - hyo;
        if (!contraction) {   // (a contraction's area only falls: no diffusion)
          const ph = bs_phiExp(bs_divMax(o));
          if (i && o.A > pA) { if (!inD) { Aa = pA; inD = true; } diff += 0.5 * (ph + phP) * ((1 - Aa / o.A) ** 2 - (1 - Aa / pA) ** 2) * (A1 / Aa) ** 2; } else inD = false;
          phP = ph;
        }
        zfr += 0.02 * (bs_rrPerim(o.a, o.b, o.rc) / (4 * o.A)) * (A1 / o.A) * (A1 / o.A) * (o.sp / M) * ((i === 0 || i === M) ? 0.5 : 1);
      }
      pA = o.A;
      if (tf && muX >= 0.5) continue;   // (top and floor outer are measured below)
      // the outer pair that is not exact: measured give-back (x pair: brick | room; y pair: top | floor)
      let w1, w2;
      if (muX < 0.5) { w1 = o.x + ao * o.rho; w2 = o.x - ao * o.rho; }
      else { const hyo = o.hy + o.t * o.sy; w1 = o.y + hyo; w2 = o.y - hyo; }
      if (!i) { xbE = w1; xrE = w2; }
      if (sg1 > 0) { xbE = Math.max(xbE, w1); excB = Math.max(excB, xbE - w1); } else { xbE = Math.min(xbE, w1); excB = Math.max(excB, w1 - xbE); }
      if (sg2 > 0) { xrE = Math.max(xrE, w2); excR = Math.max(excR, xrE - w2); } else { xrE = Math.min(xrE, w2); excR = Math.max(excR, w2 - xrE); }
    }
    o = {};
    // check-only stations: onsets, the run-out, where a build found trouble, and (expansion) either side of the edges of the
    // stadium's dips, where the corners' rule hands over and the yaw term is largest against it
    const edgeV = rule.edges ? rule.edges.flatMap((e) => [e - 0.003, e + 0.003]) : [];
    for (const v of [0.004, 0.01, 0.018, P.y0 + 0.004, P.y0 + 0.01, P.y0 + 0.02, ...(M >= 40 ? CHK : []), ...extraV, ...edgeV]) {
      if (v <= 0 || v >= 1) continue;
      Dz.geo(v, o); sec(v); viol += shapeViol(o, v, P);
    }
    viol += Math.max(0, excB - marg.outer) + Math.max(0, excR - marg.outer);
    if (tf) {
      const gbF = (() => { let ext = flO[0], e = 0; for (const x of flO) { ext = Math.min(ext, x); e = Math.max(e, x - ext); } return e; })();
      viol += Math.max(0, bs_dipGiveBack(topI) - marg.outer) + Math.max(0, bs_dipGiveBack(topO) - marg.outer) + Math.max(0, gbF - marg.outer);
      for (const v of [P.c0 + 0.004, P.c0 + 0.01, P.c0 + 0.02, P.c1 - 0.01, P.c1 - 0.004]) { if (v > 0 && v < 1) { Dz.geo(v, o); sec(v); viol += shapeViol(o, v, P); } }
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
    // (contraction) the flat's window [w0, w1]
    const w0 = Math.min(0.8, Math.max(0, q.w0 ?? 0.3)), w1 = Math.min(1, Math.max(w0 + 0.2, q.w1 ?? 1));
    return { d, x0, y0, r1x, r2x, sy, r1y: sumY * sy, r2y: sumY * (1 - sy), w0, w1, capX, capY };
  };
  let evals = 0;
  const trial = (q, M) => { const P = clampP(q); if (P.capX < 0.1 || P.capY < 0.1) return { J: 1e9, viol: 1, P }; evals++; return { ...evalDesign(P, M), P }; };
  const KEYS = contraction ? ['d', 'r1x', 'r2x', 'sy', 'w0', 'w1'] : ['d', 'r1x', 'r2x', 'sy'], SCALE = { d: 0.6, r1x: 1, r2x: 1, sy: 1.5, w0: 1, w1: 1 };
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
  const searchCoarse = (lastCap) => {
    const grid = contraction
      ? { d: [0.03, 0.08, 0.13], r1x: [0.17, 0.27], r2x: [0.1, 0.24], sy: [0.42, 0.58] }
      : { d: [0, 0.04], r1x: [0.13, 0.22], r2x: [0.35, 0.55], sy: [0.32, 0.45, 0.58] };
    const cand = [];
    for (const d of grid.d) for (const r1x of grid.r1x) for (const r2x of grid.r2x) for (const sy of grid.sy) cand.push(trial({ d, r1x, r2x, sy }, 24));
    cand.sort((x, y) => x.J - y.J);
    // (contraction: the corners' window, from early to late; then the best three are refined)
    if (contraction) { for (const c of cand.slice(0, 3)) for (const [w0, w1] of [[0.15, 1], [0.45, 1], [0.6, 1], [0.75, 1], [0.3, 0.85]]) cand.push(trial({ ...c.P, w0, w1 }, 24)); cand.sort((x, y) => x.J - y.J); }
    let best = null;
    for (const c of cand.slice(0, contraction ? 3 : 2)) { const e = refine(c, 24, 0.05, 0.025, 3); if (!best || e.J < best.J) best = e; }
    if (best.viol > 0 && lastCap) {   // nothing feasible near the grid even at the loosest cap: sample the whole space
      let s = 12345; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
      for (let i = 0; i < (p.thorough || 150); i++) { const w0 = 0.7 * rnd(); const e = trial({ d: dMin + (0.25 - dMin) * rnd(), r1x: 0.05 + 0.45 * rnd(), r2x: 0.05 + 0.65 * rnd(), sy: 0.15 + 0.7 * rnd(), w0, w1: Math.min(1, w0 + 0.2 + rnd()) }, 24); if (e.J < best.J) best = e; }
      best = refine(best, 24, 0.04, 0.02, 3);
    }
    return best;
  };
  const searchFine = (best) => refine({ ...trial(best.P, 40), P: best.P }, 40, 0.012, 0.006, 3);
  // ---- top-free designs (p.topFree): the centre's vertical move WC on [c0, c1] (c0 = y0, ramps cw split sc) and the depth,
  // brick side and wall taper WY on [h0, 1], h0 = c0 + hd (1 - c0), at the straightness cap. hd = 0, c1 = 1, sc = sy,
  // cw = WY's ramps give back the v2 design exactly; the search starts there ----
  const clampTF = (q) => {
    const B = clampP(q), c0 = B.y0, hd = Math.min(0.6, Math.max(0, q.hd ?? 0)), h0 = c0 + hd * (1 - c0);
    const c1 = Math.min(1, Math.max(c0 + 0.25, q.c1 ?? 1)), capY = Math.min(0.96, 2 * (1 - 1 / (rhoUsed * (1 - h0))));
    let sc = Math.min(0.85, Math.max(0.15, q.sc ?? B.sy)), cw = Math.min(0.96, Math.max(0.1, q.cw ?? B.r1y + B.r2y));
    if (p.topFree === 'straight') { sc = B.sy; cw = capY; return { ...B, tf: true, hd: 0, c0, c1: 1, sc, cw, r1c: cw * sc, r2c: cw * (1 - sc), y0: c0, r1y: capY * B.sy, r2y: capY * (1 - B.sy), capY }; }
    return { ...B, tf: true, hd, c0, c1, sc, cw, r1c: cw * sc, r2c: cw * (1 - sc), y0: h0, r1y: capY * B.sy, r2y: capY * (1 - B.sy), capY };
  };
  const tfCache = new Map();
  const trialTF = (q, M) => { const P = clampTF(q); if (P.capX < 0.1 || P.capY < 0.1) return { J: 1e9, viol: 1, P };
    const key = `${M}|${extraV.length}|${marg.inside}|${marg.z}|${marg.outer}|${rhoUsed}|${KEYS_TF.map((k) => P[k]).join('|')}`, c = tfCache.get(key);
    if (c) return c;
    evals++; const e = { ...evalDesign(P, M), P }; tfCache.set(key, e); return e; };
  const KEYS_TF = [...KEYS, 'hd', 'c1', 'sc', 'cw'];
  Object.assign(SCALE, { hd: 1, c1: 1.5, sc: 1.5, cw: 1.5 });
  const seedTF = (P2) => ({ d: P2.d, r1x: P2.r1x, r2x: P2.r2x, sy: P2.sy, w0: P2.w0, w1: P2.w1, hd: 0, c1: 1, sc: P2.sy, cw: P2.r1y + P2.r2y });
  const searchTF = (P2, J2) => {
    const s0 = seedTF(P2), cand = [trialTF(s0, 24)];
    if (p.topFree === 'straight') { const r24 = refine(cand[0], 24, 0.05, 0.025, 3, KEYS, trialTF); return refine({ ...trialTF(r24.P, 40), P: r24.P }, 40, 0.012, 0.006, 3, KEYS, trialTF); }
    // the centre moving ahead of the depth: an earlier centre ramp (sc), a later depth (hd), a centre done before the outlet
    // (c1); wider when the v2 walls found nothing feasible here (the free top may still)
    const wide = cand[0].viol > 0;
    for (const c1 of wide ? [1, 0.75] : [1, 0.85]) for (const hd of wide ? [0, 0.15, 0.3] : [0, 0.15]) for (const sc of [s0.sc, s0.sc - 0.12]) for (const cw of [s0.cw])
      if (c1 < 1 || hd > 0 || sc !== s0.sc || cw !== s0.cw) cand.push(trialTF({ ...s0, c1, hd, sc, cw }, 24));
    cand.sort((x, y) => x.J - y.J);
    let best = null;
    // (more effort where the straight-top design bends tightly: there the free top gains most)
    const EF = J2.minRD < 0.8 ? [0.025, 0.006, 3, 2] : [0.05, 0.012, 2, 2];
    for (const c of cand.slice(0, 1)) { const e = refine(c, 24, 0.05, wide ? 0.025 : EF[0], EF[2], KEYS_TF, trialTF); if (!best || e.J < best.J) best = e; }
    const b40 = trialTF(best.P, 40);
    return refine(b40.J <= J2.J ? b40 : J2, 40, 0.012, wide ? 0.006 : EF[1], wide ? 3 : EF[3], KEYS_TF, trialTF);
  };
  const fixed = ['d', 'r1x', 'r2x', 'r1y', 'r2y'].every((k) => p.design && typeof p.design[k] === 'number');
  if (fixed && !p.rhoMax && typeof p.design.rhoUsed === 'number') rhoUsed = p.design.rhoUsed;   // (a returned design: its own cap)
  let best = fixed ? { P: p.design.tf ? clampTF(p.design) : clampP(p.design), viol: 0 } : null;   // otherwise searched below, together with the dense check

  // ---- a complete model for a design: arc-length table, shape table, public functions, dense metrics ----
  const build = (P) => {
    const Dz = makeDesign(P), NA = 128, rule = areaRule(Dz, NA);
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
    const full = (v) => { const q = {}; Dz.geo(v, q); const [H, Hd] = rule.H(q, v); Dz.sect(q, H, Hd); return q; };
    const atV = (v) => {
      if (v <= 0) return { C: C0.slice(), T: T0.slice(), Wd: Wd0.slice(), Hd: Hd0.slice(), a: r0, b: r0, rc: r0, K: [0, 0, 0], v: 0, t: tStart };
      if (v >= 1) return { C: C1.slice(), T: T1.slice(), Wd: Wd1.slice(), Hd: Hd1.slice(), a: a1, b: b1, rc: rc1, K: [0, 0, 0], v: 1, t: t1 };
      const q = full(v);
      return { C: [q.x, q.y, q.z], T: [q.Tx, q.Ty, q.Tz], Wd: [q.Wx, q.Wy, q.Wz], Hd: [0, q.Hy, q.Hz], a: q.a, b: q.b, rc: q.rc, K: [q.Kx, q.Ky, q.Kz], v, t: q.t };
    };
    const at = (u) => { const uc = Math.min(1, Math.max(0, u)), q = atV(vOfU(uc)); q.u = uc; q.s = uc * L; return q; };
    const wall = (u) => at(u).t;
    // N points of a section, evenly spaced by arc length, starting at the boundary point in the direction `phase` (pi/2:
    // the top, +Hd) and running towards -Wd; outer = the bore offset by wall(u) (half-sides + t, corner radius + t)
    const ring = (u, N, outer, phase = Math.PI / 2) => {
      const q = at(u), g = outer ? q.t : 0, A = q.a + g, B = q.b + g, R = q.rc + g, Pm = bs_rrPerim(A, B, R), xy = [0, 0], pts = [];
      let s0 = 0;
      const tgt = Math.PI / 2 + (((phase - Math.PI / 2) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      if (tgt > Math.PI / 2 + 1e-15) {   // the arc length of the boundary point in that direction (the polar angle only grows)
        let lo = 0, hi = Pm;
        for (let it = 0; it < 60; it++) { const mid = (lo + hi) / 2; bs_rrPoint(A, B, R, mid, xy); let th = Math.atan2(xy[1], xy[0]); if (th < Math.PI / 2) th += 2 * Math.PI; if (th < tgt) lo = mid; else hi = mid; }
        s0 = (lo + hi) / 2;
      }
      for (let k = 0; k < N; k++) {
        bs_rrPoint(A, B, R, s0 + (k * Pm) / N, xy); const X = xy[0], Y = xy[1];
        pts.push([q.C[0] + q.Wd[0] * X + q.Hd[0] * Y, q.C[1] + q.Wd[1] * X + q.Hd[1] * Y, q.C[2] + q.Wd[2] * X + q.Hd[2] * Y]);
      }
      return pts;
    };
    // the design walls themselves (closed form, inner and outer), at v
    const wallsV = (v) => { const q = full(v), xo = q.hx + q.t * q.rho, yo = q.hy + q.t * q.sy; return { v, Xb: q.x + q.hx, Xr: q.x - q.hx, Yt: q.y + q.hy, Yf: q.y - q.hy, Xbo: q.x + xo, Xro: q.x - xo, Yto: q.y + yo, Yfo: q.y - yo }; };

    // metrics, 400 stations uniform in u
    const NM = 400, deg = 180 / Math.PI, ds = L / NM, sgnA = Math.sign(A1 - A0), rows = [];
    let minInside = Infinity, minRD = Infinity, minRDmain = Infinity, uMinRD = 0, maxXo = -Infinity, maxTop = -Infinity, maxZo = -Infinity;
    let floorRise = 0, monoA = true, monoB = true, monoRc = true, monoArea = true;
    const WL = { Xb: [], Xr: [], Yt: [], Yf: [], Xbo: [], Xro: [], Yto: [], Yfo: [] };
    let zeta = 0, zf = 0, turn = 0, roll = 0, maxRoll = 0, maxTwist = 0, maxCone = -Infinity, minCone = Infinity, maxWallA = 0, maxWallB = 0, maxAspRate = 0, prev = null;
    let minT = Infinity, maxT = -Infinity;
    const badV = [], Ast = new Float64Array(NM + 1), Cst = [];
    for (let i = 0; i <= NM; i++) {
      const u = i / NM, q = at(u), tw = q.t, ao = q.a + tw, bo = q.b + tw, rco = q.rc + tw, A = bs_rrArea(q.a, q.b, q.rc), wEnd = (i === 0 || i === NM) ? 0.5 : 1;
      minT = Math.min(minT, tw); maxT = Math.max(maxT, tw);
      const kw = q.K[0] * q.Wd[0] + q.K[1] * q.Wd[1] + q.K[2] * q.Wd[2], kh = q.K[0] * q.Hd[0] + q.K[1] * q.Hd[1] + q.K[2] * q.Hd[2], ka = Math.hypot(kw, kh);
      let rd = Infinity;
      if (ka > 1e-9) {
        rd = 1 / (2 * bs_rrSup(q.a, q.b, q.rc, kw, kh));
        minInside = Math.min(minInside, (1 - bs_rrSup(ao, bo, rco, kw, kh)) / ka);
        zeta += 0.9 * 0.21 * ka * bs_bendB(rd) * (A1 / A) ** 2 * ds * wEnd; turn += ka * ds * wEnd;
      }
      zf += 0.02 * (bs_rrPerim(q.a, q.b, q.rc) / (4 * A)) * (A1 / A) ** 2 * ds * wEnd;
      if (rd < minRD) { minRD = rd; uMinRD = u; }
      if (q.v > 1.5 * phi * lam && rd < minRDmain) minRDmain = rd;   // beyond the 1 deg levelling bend at the joint
      const sup = (AA, BB, RR, k) => bs_rrSup(AA, BB, RR, q.Wd[k], q.Hd[k]);
      const hxi = sup(q.a, q.b, q.rc, 0), hyi = sup(q.a, q.b, q.rc, 1), hxo = sup(ao, bo, rco, 0), hyo = sup(ao, bo, rco, 1);
      const xo = q.C[0] + hxo, top = q.C[1] + hyo, zo = q.C[2] + sup(ao, bo, rco, 2), floor = q.C[1] - hyi;
      maxXo = Math.max(maxXo, xo); maxTop = Math.max(maxTop, top); maxZo = Math.max(maxZo, zo);
      WL.Xb.push(q.C[0] + hxi); WL.Xr.push(q.C[0] - hxi); WL.Yt.push(q.C[1] + hyi); WL.Yf.push(floor);
      WL.Xbo.push(xo); WL.Xro.push(q.C[0] - hxo); WL.Yto.push(top); WL.Yfo.push(q.C[1] - hyo);
      Ast[i] = A; Cst.push(q.C);
      if (prev) {
        if (floor > prev.floor + 1e-12) floorRise = Math.max(floorRise, floor - prev.floor);
        const bad = [q.a > prev.a + 1e-12, q.b < prev.b - 1e-12, q.rc > prev.rc + 1e-12, (A - prev.A) * sgnA < -1e-12 * A];
        if (bad[0]) monoA = false; if (bad[1]) monoB = false; if (bad[2]) monoRc = false; if (bad[3]) monoArea = false;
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
      if (i % 20 === 0) rows.push({ u, s_mm: +(u * L * 1000).toFixed(0), a_mm: +(q.a * 1000).toFixed(1), b_mm: +(q.b * 1000).toFixed(1), rc_mm: +(q.rc * 1000).toFixed(2), area_mm2: +(A * 1e6).toFixed(0),
        R_mm: ka > 1e-9 ? +(1000 / ka).toFixed(0) : Infinity, RoverD: +rd.toFixed(2), bendDirDeg: ka > 1e-9 ? +(Math.atan2(kh, kw) * deg).toFixed(0) : null,
        headingDeg: +(Math.atan2(q.T[0], q.T[2]) * deg).toFixed(1), pitchDeg: +(Math.asin(q.T[1]) * deg).toFixed(1), floor_mm: +(floor * 1000).toFixed(1), brickGap_mm: +((brickLim - xo) * 1000).toFixed(1),
        top_mm: +((q.C[1] + hyi) * 1000).toFixed(1), brick_mm: +((q.C[0] + hxi) * 1000).toFixed(1), room_mm: +((q.C[0] - hxi) * 1000).toFixed(1), wall_mm: +(tw * 1000).toFixed(2) });
      prev = { a: q.a, b: q.b, rc: q.rc, A, floor, Hd: q.Hd };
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
      floorFalls: floorRise === 0, monotoneA: monoA, monotoneB: monoB, monotoneRc: monoRc, monotoneArea: monoArea,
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
    // a dense scan of the closed-form derivatives (geometry only, 1200 points): a and rc fall, b grows, the area moves one way
    // (and, top free, the floor falls) everywhere, not just at the metric stations
    { const g = {};
      for (let i = 1; i < 1200; i++) { const v = i / 1200; Dz.geo(v, g); const [H, Hd] = rule.H(g, v); Dz.sect(g, H, Hd);
        const bA = g.la1 > 1e-12, bB = g.lb1 < -1e-12, bR = g.rcd > 1e-12 || g.rc > g.a * (1 + 1e-12) || g.rcBad > 0, bAr = sgnA * g.Ad < -1e-12 * g.A, bF = !!P.tf && g.y1 - g.hy1 > 1e-12;
        if (bA) monoA = false; if (bB) monoB = false; if (bR) monoRc = false; if (bAr) monoArea = false; if (bF) floorRise = Math.max(floorRise, 1e-9);
        if ((bA || bB || bR || bAr || bF) && badV.length < 6 && (!badV.length || v - badV[badV.length - 1] > 0.01)) badV.push(v); }
      Object.assign(metrics, { monotoneA: monoA, monotoneB: monoB, monotoneRc: monoRc, monotoneArea: monoArea, floorFalls: floorRise === 0 }); }
    // top-free: the top's single dip is checked in place of its monotonicity; the floor's straightness is checked too
    const WE = metrics.wallExcursion_mm, WO = metrics.outerWallExcursion_mm;
    const exc = P.tf ? Math.max(WE.brickSide, WE.roomSide, WE.floor, WO.brickSide, WO.roomSide, WO.floor, metrics.topSingleExcursion_mm.inner, metrics.topSingleExcursion_mm.outer)
      : Math.max(...Object.values(metrics.wallExcursion_mm), ...Object.values(metrics.outerWallExcursion_mm));
    const fails = {
      inside: minInside < insideMin ? insideMin - minInside : 0, brick: Math.max(0, maxXo - brickLim), ceil: Math.max(0, maxTop - ceilLim),
      z: maxZo > zF0 + 1e-12 ? maxZo - zF0 : 0, floor: floorRise, walls: exc > 0.05 ? exc : 0,
      shape: monoA && monoB && monoRc && monoArea ? 0 : 1, budget: !contraction && rule.budget > 0 ? rule.budget : 0,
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
      best = searchCoarse(cap === caps[caps.length - 1]);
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
  if (fails.budget) why.push(`the corners cannot make up the stadium's dips: following it takes ${(fails.budget * 1e6).toFixed(0)} mm2 more area growth than the slot has`);
  if (fails.shape) why.push(`no straight-walled design${p.topFree ? ' (even with the top free)' : ''} keeps a, b, the corner radius and the area one-way here (${['a', 'b', 'rc', 'area'].filter((k, i) => ![metrics.monotoneA, metrics.monotoneB, metrics.monotoneRc, metrics.monotoneArea][i]).join(', ')} not monotone)`);
  const ok = why.length === 0;

  // ---- what the slot costs: areas, velocities, the spigot wall ----
  // the slot section is a spigot with 2 mm walls inside the 49 x 239 R3.5 outline (the 50 x 240 R4 sleeve bore less 0.5 mm a side)
  const spA = a1 + 0.002, spB = b1 + 0.002, spR = rc1 + 0.002, slotArea = (wt) => bs_rrArea(spA - wt, spB - wt, Math.max(0, spR - wt));
  metrics.spigotWall = [0.003, 0.002, 0.0015, 0.001, 0].map((w) => ({ wall_mm: w * 1000, area_mm2: +(slotArea(w) * 1e6).toFixed(0), exitDynamicPressure: +((A1 / slotArea(w)) ** 2).toFixed(3) }));
  metrics.DhIn_mm = 2000 * r0; metrics.DhOut_mm = (4000 * A1) / bs_rrPerim(a1, b1, rc1);
  metrics.velocityRatioSlotToPipe = A0 / A1;
  const tEnd = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  if (A1 < A0) notes.push(`the slot (${(A1 * 1e6).toFixed(0)} mm2) is the bottleneck: ${(A0 / A1).toFixed(2)}x the pipe's velocity, ${((A0 / A1) ** 2).toFixed(2)}x its dynamic pressure; the exit loss (1 slot dynamic pressure, more with the cowl) outweighs everything inside this part (bend ${metrics.bendLoss.toFixed(3)}, friction ${metrics.frictionLoss.toFixed(3)})`);
  else notes.push(`the DN100 bore (${(A0 * 1e6).toFixed(0)} mm2) is the bottleneck, not the slot (${(A1 * 1e6).toFixed(0)} mm2): this part is a diffuser (equivalent half-angle <= ${metrics.maxConeHalfAngleDeg.toFixed(1)} deg; diffusion estimate ${metrics.diffusionLoss.toFixed(3)})`);
  notes.push(`2 mm spigot walls leave ${(A1 * 1e6).toFixed(0)} mm2 of the ${(slotArea(0) * 1e6).toFixed(0)} mm2 inside the ${(spA * 2000).toFixed(0)} x ${(spB * 2000).toFixed(0)} R${(spR * 1000).toFixed(1)} spigot outline (3 mm walls left ${(slotArea(0.003) * 1e6).toFixed(0)} mm2)`);
  if (P.tf) notes.push(`walls (top free): room side on a ${P.x0 > 0 ? `[${P.x0.toFixed(3)}, 1] ` : ''}schedule with ramps ${P.r1x.toFixed(3)}/${P.r2x.toFixed(3)}; the centre's vertical move on [${P.c0.toFixed(3)}, ${P.c1.toFixed(3)}] with ramps ${P.r1c.toFixed(3)}/${P.r2c.toFixed(3)}, ahead of the depth, brick side and wall taper on [${P.y0.toFixed(3)}, 1] with ramps ${P.r1y.toFixed(3)}/${P.r2y.toFixed(3)}; so the top dips ${metrics.topDip_mm.inner.toFixed(1)} mm and recovers (one smooth dip), while the floor still falls all the way at <= ${rhoUsed} x its mean rate; ${evals} trial designs`);
  else notes.push(`walls: room side on a ${P.x0 > 0 ? `[${P.x0.toFixed(3)}, 1] ` : ''}schedule with ramps ${P.r1x.toFixed(3)}/${P.r2x.toFixed(3)}; brick side, top, floor and the wall taper ${P.y0 > 0 ? `wait until v = ${P.y0.toFixed(3)} (the room side leads, so the section shrinks before it deepens) and ` : ''}ramp ${P.r1y.toFixed(3)}/${P.r2y.toFixed(3)}; peak wall rate <= ${rhoUsed} x mean${rhoUsed > rhoMax ? ` (relaxed from ${rhoMax}: nothing straighter is feasible here)` : ''}${fixed ? '; fixed by the caller' : `; ${evals} trial designs`}`);
  notes.push(contraction ? `corners: round at the pipe, kept as round as the walls allow (rc = a) until v = ${P.w0.toFixed(2)}, then squared up to the slot's R${(rc1 * 1000).toFixed(1)} by ${P.w1 >= 1 ? 'the flange' : `v = ${P.w1.toFixed(2)}`} (the short side's flat grows on its own schedule; squaring costs area, which the narrowing pays for)`
    : `corners: round at the pipe; they square up exactly where the roundest section the walls allow would lose area (so the area only grows), and the rest of the way to the slot's R${(rc1 * 1000).toFixed(1)} with the room side`);
  if (lam > 0 && dTopRaw >= -0.005) notes.push(`the slot top is ${dTopRaw >= 0 ? `${(dTopRaw * 1000).toFixed(1)} mm above` : `only ${(-dTopRaw * 1000).toFixed(1)} mm below`} the pipe's top, so the pipe's 1 deg fall is levelled in the first ${(lf * 1000).toFixed(0)} mm (the top dips ${(Math.max(0, fall * lf / 2 - r0 * (1 - c0)) * 1000).toFixed(3)} mm there, inherited from the pipe)`);
  if (p.topFree && tfInfo) {
    if (P.tf) notes.push(`top free: loss objective (bend with its separation risk, friction, diffusion) ${tfInfo.lossTopFree.toFixed(3)}${tfInfo.lossV2Design === null ? ' (the straight top\'s coarse design does not pass at 40 stations, so no like-for-like figure)' : ` against ${tfInfo.lossV2Design.toFixed(3)} for the straight top`}`);
    else notes.push(`top free asked, top kept straight: ${tfInfo.topFreeDesignPassed ? 'freeing it did not lower the loss here' : `the free-top design failed the dense check (${tfInfo.failed})`}`);
  }
  if (p.topFree && metrics.slowingFlowFraction > 0.01) notes.push(`the flow slows over ${(100 * metrics.slowingFlowFraction).toFixed(0)} % of the run (area ${(A0 * 1e6).toFixed(0)} -> ${(A1 * 1e6).toFixed(0)} mm2); diffusion estimate ${metrics.diffusionLoss.toFixed(4)} (Idelchik, on the widest wall divergence ${Math.max(...Object.values(metrics.maxDivergenceSlowingDeg).filter((x) => x !== null)).toFixed(1)} deg; ${metrics.diffusionLossCone.toFixed(4)} on the equivalent cone, ${metrics.maxDivergenceSlowingDeg.equivalentCone.toFixed(1)} deg)`);
  if (ok && metrics.minRoverD < 1) notes.push(`Lb = ${Lb} is short for this offset: min R/D only ${metrics.minRoverD.toFixed(2)} (bends tighter than their own depth)`);

  return { ok, why: ok ? '' : why.join('; '), L, at, wall, ring, vOfU, uOfV, wallsV, metrics, rows,
    design: { ...P, beta, kappa: kap, outerExactX: muX, lambda: lam, fadeLen: lf, rhoMax, rhoUsed, rdTarget, evals, contraction, cornerRadiusOut: rc1, Dx: xc1 - xr, Dy: yc1 - yT, C0, C1, T0, T1, zF0, xr, yT, tStart, t1, route, gap, Lb, ...(p.topFree ? { topFreeAsked: true, tfInfo } : {}) },
    notes, buildMs: tEnd - tStart0 };
}
