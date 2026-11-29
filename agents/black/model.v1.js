/* =============================================================================================
   THE BLACK SLOT TRANSITION: analytic geometry (pure function; no imports, no DOM, no THREE).
   Units: metres, world axes (x across towards the brick, y up, z forward along the run).

   slotTransitionModel(p) -> { ok, why, L, at(u), wall(u), ring(u, N, outer, phase), metrics, design, notes }

   u is the ARC-LENGTH fraction of the flow line (s = u L). Internally the flow line is a graph over the
   run, v = (z - zT)/Lb, so every quantity is closed form in v; at(u) maps u -> v by a cubic Hermite
   table of the arc length (error ~1e-12) and evaluates the exact formulas there.

   1. SECTIONS: a pure function of the two end sections, all on the one schedule S(v) = smootherstep(v):
        a(v) = a0 (a1/a0)^S      b(v) = b0 (b1/b0)^S      1/n(v) = 1/n0 + (1/n1 - 1/n0) S
      Geometric blending makes ln(a b) linear in S, so the area K(n) a b cannot bulge and come back
      (a linear blend of a and b bulges, by 33 % for DN100). a, b, n are monotone by construction;
      the area is C2 (flat ends) and monotone (checked).
   2. FLOW LINE: lands exactly on C1 with tangent T1 for ANY design constants; C-infinity; curvature
      zero at both ends:
        x(v) = x0 + Dx P(xi(v; kx))
        y(v) = y0 - fall Lb H(v) + Dy P(xi(v; ky))           z(v) = zT + Lb v
      P = smootherstep; H(v) = v - 6v^3 + 8v^4 - 3v^5 carries the pipe's 1 deg fall and fades it to
      level (H'(0) = 1; H(1) = H'(1) = H''(0) = H''(1) = 0); xi re-measures the run with the weight
      1 + k S(v):   xi(v; k) = (v + k I(v)) / (1 + k/2),   I(v) = v^4 (v^2 - 3v + 5/2) = int_0^v S.
      xi is monotone for k > -1. k < 0 moves an offset earlier, k > 0 later (the weight at the outlet
      is 1 + k times the weight at the inlet). kx, ky are the only free constants: chosen at
      construction to minimise the bend loss (Idelchik's smooth-bend coefficient integrated along the
      line, each element weighted by its local dynamic pressure and by a separation-risk factor
      1 + (Rt/(R/D))^8 that rises steeply below Rt = rdTarget = 1.25), subject to every hard constraint.
      objective 'rd' instead maximises min R/D (kinked: may hop as Lb changes); p.kx / p.ky fix them.
   3. FRAME: Wd = normalize([Tz, 0, -Tx]) (horizontal: the slot's long axis stays in the vertical plane
      of the flow), Hd = cross(T, Wd); exactly [1,0,0] / cross(T0, Wd) at u = 0 and [1,0,0] / [0,1,0]
      at u = 1. Its roll against a rotation-minimising frame is int psi' sin(theta) ds (a few degrees).
   ============================================================================================= */

function bs_sm5(x) { if (x <= 0) return 0; if (x >= 1) return 1; return x * x * x * (x * (6 * x - 15) + 10); }
function bs_sm5d(x) { if (x <= 0 || x >= 1) return 0; const w = x * (1 - x); return 30 * w * w; }
function bs_sm5dd(x) { if (x <= 0 || x >= 1) return 0; return 60 * x * (1 - x) * (1 - 2 * x); }
function bs_gamma(z) { // Lanczos (g = 7)
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * bs_gamma(1 - z));
  z -= 1; let x = c[0]; for (let i = 1; i < 9; i++) x += c[i] / (z + i);
  const t = z + 7.5; return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
}
// area of |x/a|^n + |y/b|^n <= 1 is bs_seK(n) a b  (pi at n = 2, 3.9429 at n = 10)
function bs_seK(n) { const g = bs_gamma(1 + 1 / n); return (4 * g * g) / bs_gamma(1 + 2 / n); }
// support function of the superellipse (semi-axes A, B, exponent n, m = n/(n-1)) in the in-plane direction (p, q):
// max over the section of (p X + q Y) = ((A|p|)^m + (B|q|)^m)^(1/m)  (Hoelder; exact for every n > 1)
function bs_support(A, B, m, p, q) {
  const s = Math.pow(A * Math.abs(p), m) + Math.pow(B * Math.abs(q), m);
  return s > 0 ? Math.pow(s, 1 / m) : 0;
}
// perimeter of the superellipse (for the hydraulic diameter), 24 chords per quadrant (~0.1 %)
function bs_perimeter(a, b, n) {
  let P = 0, px = a, py = 0;
  for (let k = 1; k <= 24; k++) {
    const f = (k / 24) * (Math.PI / 2), x = a * Math.pow(Math.cos(f), 2 / n), y = b * Math.pow(Math.sin(f), 2 / n);
    P += Math.hypot(x - px, y - py); px = x; py = y;
  }
  return 4 * P;
}
function bs_routeSpec(route) {
  if (route === 'pvc') return { r: 0.080, r0: 0.0768, socket: true, gap: 0.024, label: 'DN150 PVC' };
  if (route === 'pvc100') return { r: 0.055, r0: 0.0518, socket: true, gap: 0.034, label: 'DN100 PVC' };
  if (route === 'flex') return { r: 0.100, r0: 0.0715, socket: false, gap: 0.012, label: '150 flex on a spigot' };
  return null;
}
// Idelchik's R/D factor for a smooth bend (his B1 / 0.21): (R/D)^-0.5 above R/D = 1, (R/D)^-2.5 below
function bs_bendB(rd) { return rd >= 1 ? 1 / Math.sqrt(rd) : Math.pow(rd, -2.5); }

function slotTransitionModel(p) {
  const notes = [];
  const W = p.W ?? 1.608, H = p.H ?? 2.665, zv = p.zv ?? 0.42, zT = p.zT ?? 2.804, Lb = p.Lb ?? 0.274;
  const fall = p.fall ?? Math.tan(Math.PI / 180), route = p.route || 'pvc', slot = p.slot || {};
  const RS = bs_routeSpec(route);
  const fail = (why) => ({ ok: false, why, L: 0, at: null, wall: null, ring: null, metrics: null, design: null, notes: [why] });
  if (!RS) return fail(`unknown route '${route}' (use 'pvc', 'pvc100' or 'flex')`);
  if (!(Lb > 0.05)) return fail(`Lb = ${Lb} is too short to model`);
  const gap = p.gap ?? RS.gap;
  const xc1 = slot.xc ?? 1.571, yc1 = slot.yc ?? 2.473, a1 = slot.a ?? 0.0215, b1 = slot.b ?? 0.1165, n1 = slot.n ?? 10;
  const r = RS.r, a0 = RS.r0, b0 = RS.r0, n0 = 2;
  const t = p.t ?? 0.003, tStart = RS.socket ? (r + 0.0003) + 0.003 - RS.r0 : 0.003;
  const xr = W - r - 0.013, yT = H - gap - r - (zT - zv) * fall, zF0 = zT + Lb;
  const zMax = p.zMax ?? 3.078, brickLim = W - 0.002, ceilLim = H - 0.002, insideMin = 0.004;
  const objective = p.objective === 'rd' ? 'rd' : 'loss', rdTarget = p.rdTarget ?? 1.25;
  if (Lb < 0.18 - 1e-9 || Lb > 0.40 + 1e-9) notes.push(`Lb = ${Lb} is outside the allowed 0.18-0.40`);
  if (gap < 0.012 - 1e-9 || gap > 0.060 + 1e-9) notes.push(`gap = ${gap} is outside the allowed 0.012-0.060`);
  const Dx = xc1 - xr, Dy = yc1 - yT;
  const C0 = [xr, yT, zT], C1 = [xc1, yc1, zF0];
  const nT0 = Math.hypot(fall, 1), T0 = [0, -fall / nT0, 1 / nT0], T1 = [0, 0, 1];
  const Wd0 = [1, 0, 0], Hd0 = [0, T0[2], -T0[1]], Wd1 = [1, 0, 0], Hd1 = [0, 1, 0];   // Hd0 = cross(T0, Wd0)
  const A0 = bs_seK(n0) * a0 * b0, A1 = bs_seK(n1) * a1 * b1;
  const la = Math.log(a1 / a0), lb = Math.log(b1 / b0), in0 = 1 / n0, din = 1 / n1 - 1 / n0;

  // ---- sections: a, b, n on the schedule S(v) ----
  const shapeAt = (v) => {
    const S = bs_sm5(v), S1 = bs_sm5d(v), n = 1 / (in0 + din * S);
    return { S, S1, a: a0 * Math.exp(la * S), b: b0 * Math.exp(lb * S), n, m: n / (n - 1) };
  };
  const wallAt = (u) => t + (tStart - t) * (1 - bs_sm5(u / 0.2));
  // depth-weighted run coordinate xi(v; k) and its first two derivatives
  const xiAt = (v, k, S, S1, out) => {
    const Z = 1 + 0.5 * k, I = v * v * v * v * (v * v - 3 * v + 2.5);
    out[0] = (v + k * I) / Z; out[1] = (1 + k * S) / Z; out[2] = (k * S1) / Z;
  };
  // the flow line at v for design constants (kx, ky): position and v-derivatives, written into o
  const XI = [0, 0, 0], YI = [0, 0, 0];
  const pathAt = (v, kx, ky, S, S1, o) => {
    xiAt(v, kx, S, S1, XI); xiAt(v, ky, S, S1, YI);
    const px = bs_sm5(XI[0]), px1 = bs_sm5d(XI[0]), px2 = bs_sm5dd(XI[0]);
    const py = bs_sm5(YI[0]), py1 = bs_sm5d(YI[0]), py2 = bs_sm5dd(YI[0]);
    const v2 = v * v, v3 = v2 * v;
    const Hh = v - 6 * v3 + 8 * v3 * v - 3 * v3 * v2, H1 = 1 - 18 * v2 + 32 * v3 - 15 * v3 * v, H2 = -36 * v + 96 * v2 - 60 * v3;
    o.x = xr + Dx * px; o.y = yT - fall * Lb * Hh + Dy * py; o.z = zT + Lb * v;
    o.xv = Dx * px1 * XI[1]; o.yv = -fall * Lb * H1 + Dy * py1 * YI[1];
    o.xvv = Dx * (px2 * XI[1] * XI[1] + px1 * XI[2]); o.yvv = -fall * Lb * H2 + Dy * (py2 * YI[1] * YI[1] + py1 * YI[2]);
  };
  // tangent, curvature vector and the horizontal section frame (scalars, no allocation)
  const frameOf = (o, f) => {
    const s2 = o.xv * o.xv + o.yv * o.yv + Lb * Lb, sp = Math.sqrt(s2), Tx = o.xv / sp, Ty = o.yv / sp, Tz = Lb / sp;
    const dd = (o.xvv * Tx + o.yvv * Ty) / s2;
    const Kx = o.xvv / s2 - dd * Tx, Ky = o.yvv / s2 - dd * Ty, Kz = -dd * Tz;
    const hw = Math.sqrt(Tz * Tz + Tx * Tx), Wx = Tz / hw, Wz = -Tx / hw;  // Wd = [Wx, 0, Wz]
    const Hx = Ty * Wz, Hy = Tz * Wx - Tx * Wz, Hz = -Ty * Wx;           // Hd = T x Wd
    f.sp = sp; f.Tx = Tx; f.Ty = Ty; f.Tz = Tz; f.Kx = Kx; f.Ky = Ky; f.Kz = Kz; f.Wx = Wx; f.Wz = Wz; f.Hx = Hx; f.Hy = Hy; f.Hz = Hz;
    f.kw = Kx * Wx + Kz * Wz; f.kh = Kx * Hx + Ky * Hy + Kz * Hz;
  };

  // ---- design: trial evaluation of (kx, ky) on MO stations (32 for the coarse search, 64 for the fine one) ----
  // (the trial stations use v for the wall schedule's u; the two differ by < 1 % of the run and the final checks use u)
  const stations = (M) => { const st = []; for (let i = 0; i <= M; i++) { const v = i / M, s = shapeAt(v); s.v = v; s.A = bs_seK(s.n) * s.a * s.b; s.q = (A1 / s.A) * (A1 / s.A); s.tw = wallAt(v); st.push(s); } return st; };
  const STc = stations(32), STf = stations(64);
  let ST = STc, MO = 32;
  const O = {}, F = {};
  const marg = { inside: 0.0002, brick: 0.0001, ceil: 0.0001, z: 0, floor: 0 };
  const evalDesign = (kx, ky) => {
    let viol = 0, zeta = 0, minRD = Infinity, prevFloor = Infinity;
    for (let i = 0; i <= MO; i++) {
      const s = ST[i];
      pathAt(s.v, kx, ky, s.S, s.S1, O); frameOf(O, F);
      const ao = s.a + s.tw, bo = s.b + s.tw, ka = Math.sqrt(F.kw * F.kw + F.kh * F.kh);
      // clearances are screened with the L1 bound (the m-norm never exceeds it) before the exact support
      if (ka > 1e-9) {
        const rd = 1 / (2 * bs_support(s.a, s.b, s.m, F.kw, F.kh));
        if (rd < minRD) minRD = rd;
        const need = insideMin + marg.inside;
        if ((1 - (ao * Math.abs(F.kw) + bo * Math.abs(F.kh))) / ka < need) {
          const inside = (1 - bs_support(ao, bo, s.m, F.kw, F.kh)) / ka;
          if (inside < need) viol += need - inside;
        }
        // Idelchik smooth-bend loss with the separation-risk factor 1 + (Rt/(R/D))^8 (steep below Rt = rdTarget)
        zeta += 0.9 * 0.21 * ka * bs_bendB(rd) * (1 + Math.pow(rdTarget / rd, 8)) * s.q * (Lb * F.sp / MO) * ((i === 0 || i === MO) ? 0.5 : 1);
      }
      const xl = brickLim - marg.brick;
      if (O.x + ao * Math.abs(F.Wx) + bo * Math.abs(F.Hx) > xl) { const xm = O.x + bs_support(ao, bo, s.m, F.Wx, F.Hx); if (xm > xl) viol += xm - xl; }
      const yt = O.y + bo * Math.abs(F.Hy), yl = ceilLim - marg.ceil;
      if (yt > yl) viol += yt - yl;
      const zl = zF0 - marg.z;
      if (i < MO && O.z + ao * Math.abs(F.Wz) + bo * Math.abs(F.Hz) > zl) { const zm = O.z + bs_support(ao, bo, s.m, F.Wz, F.Hz); if (zm > zl) viol += zm - zl; }
      const fl = O.y - s.b * Math.abs(F.Hy);
      if (fl > prevFloor - marg.floor * (1 - s.v)) viol += fl - prevFloor + marg.floor * (1 - s.v);
      prevFloor = fl;
    }
    let J;
    if (viol > 0) J = 100 + 1000 * viol;
    else if (objective === 'rd') J = -minRD + 0.01 * zeta;
    else J = zeta + 1e-4 * (kx * kx + ky * ky);   // tiny tie-break: deterministic when an offset vanishes
    return { J, viol, zeta, minRD };
  };
  const KMIN = -0.75, KMAX = 3.0;
  let evals = 0;
  // pattern search along the axes and diagonals
  // the line is far more sensitive to the vertical timing than to the lateral one: ky moves are a quarter of kx moves
  const DIRS = [[1, 0], [-1, 0], [0, 0.25], [0, -0.25], [1, 0.25], [-1, -0.25], [1, -0.25], [-1, 0.25]];
  const refine = (start, step0, stepMin) => {
    let best = start;
    for (let step = step0; step > stepMin; step *= 0.5) {
      let moved = true;
      while (moved) {
        moved = false;
        for (const [dx, dy] of DIRS) {
          const nx = Math.min(KMAX, Math.max(KMIN, best.kx + dx * step)), ny = Math.min(KMAX, Math.max(KMIN, best.ky + dy * step));
          if (nx === best.kx && ny === best.ky) continue;
          const e = evalDesign(nx, ny); evals++;
          if (e.J < best.J - 1e-12) { best = { ...e, kx: nx, ky: ny }; moved = true; }
        }
      }
    }
    return best;
  };

  // ---- a complete model for (kx, ky): arc-length table, public functions, metrics on 400 stations ----
  const build = (kx, ky) => {
    const NA = 128, sv = new Float64Array(NA + 1), dsv = new Float64Array(NA + 1), o = {};
    const speed = (v) => { const s = shapeAt(v); pathAt(v, kx, ky, s.S, s.S1, o); return Math.sqrt(o.xv * o.xv + o.yv * o.yv + Lb * Lb); };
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
    const atV = (v) => {
      if (v <= 0) return { C: C0.slice(), T: T0.slice(), Wd: Wd0.slice(), Hd: Hd0.slice(), a: a0, b: b0, n: n0, K: [0, 0, 0], v: 0, m: n0 / (n0 - 1) };
      if (v >= 1) return { C: C1.slice(), T: T1.slice(), Wd: Wd1.slice(), Hd: Hd1.slice(), a: a1, b: b1, n: n1, K: [0, 0, 0], v: 1, m: n1 / (n1 - 1) };
      const s = shapeAt(v), q = {}, f = {};
      pathAt(v, kx, ky, s.S, s.S1, q); frameOf(q, f);
      return { C: [q.x, q.y, q.z], T: [f.Tx, f.Ty, f.Tz], Wd: [f.Wx, 0, f.Wz], Hd: [f.Hx, f.Hy, f.Hz], a: s.a, b: s.b, n: s.n, K: [f.Kx, f.Ky, f.Kz], v, m: s.m };
    };
    const at = (u) => { const uc = Math.min(1, Math.max(0, u)), q = atV(vOfU(uc)); q.u = uc; q.s = uc * L; return q; };
    const wall = (u) => wallAt(Math.min(1, Math.max(0, u)));
    // N points of a section at phi_k = phase + 2 pi k / N; outer = grown by wall(u) on both semi-axes
    const ring = (u, N, outer, phase = 0) => {
      const q = at(u), g = outer ? wall(u) : 0, A = q.a + g, B = q.b + g, e = 2 / q.n, pts = [];
      for (let k = 0; k < N; k++) {
        const ph = phase + (2 * Math.PI * k) / N, c = Math.cos(ph), s = Math.sin(ph);
        const X = A * Math.sign(c) * Math.pow(Math.abs(c), e), Y = B * Math.sign(s) * Math.pow(Math.abs(s), e);
        pts.push([q.C[0] + q.Wd[0] * X + q.Hd[0] * Y, q.C[1] + q.Wd[1] * X + q.Hd[1] * Y, q.C[2] + q.Wd[2] * X + q.Hd[2] * Y]);
      }
      return pts;
    };
    // metrics, 400 stations uniform in u
    const NM = 400, deg = 180 / Math.PI, ds = L / NM, sgnA = Math.sign(A1 - A0), rows = [];
    let minInside = Infinity, minRD = Infinity, uMinRD = 0, maxXo = -Infinity, maxTop = -Infinity, maxZo = -Infinity;
    let floorRise = 0, monoA = true, monoB = true, monoN = true, monoArea = true;
    const wTop = [], wBrick = [], wRoom = [], wFloor = [];   // inner walls in world space, for the excursion report
    let zeta = 0, zf = 0, turn = 0, roll = 0, maxRoll = 0, maxTwist = 0, maxCone = -Infinity, minCone = Infinity, maxWallA = 0, maxWallB = 0, maxAspRate = 0, prev = null;
    for (let i = 0; i <= NM; i++) {
      const u = i / NM, q = at(u), tw = wall(u), ao = q.a + tw, bo = q.b + tw, A = bs_seK(q.n) * q.a * q.b, wEnd = (i === 0 || i === NM) ? 0.5 : 1;
      const kw = q.K[0] * q.Wd[0] + q.K[1] * q.Wd[1] + q.K[2] * q.Wd[2], kh = q.K[0] * q.Hd[0] + q.K[1] * q.Hd[1] + q.K[2] * q.Hd[2], ka = Math.hypot(kw, kh);
      let rd = Infinity;
      if (ka > 1e-9) {
        rd = 1 / (2 * bs_support(q.a, q.b, q.m, kw, kh));
        minInside = Math.min(minInside, (1 - bs_support(ao, bo, q.m, kw, kh)) / ka);
        zeta += 0.9 * 0.21 * ka * bs_bendB(rd) * (A1 / A) ** 2 * ds * wEnd; turn += ka * ds * wEnd;
      }
      if (i % 4 === 0) zf += 0.02 * (bs_perimeter(q.a, q.b, q.n) / (4 * A)) * (A1 / A) ** 2 * 4 * ds * wEnd;
      if (rd < minRD) { minRD = rd; uMinRD = u; }
      const xo = q.C[0] + bs_support(ao, bo, q.m, q.Wd[0], q.Hd[0]), top = q.C[1] + bs_support(ao, bo, q.m, q.Wd[1], q.Hd[1]);
      const zo = q.C[2] + bs_support(ao, bo, q.m, q.Wd[2], q.Hd[2]), floor = q.C[1] - bs_support(q.a, q.b, q.m, q.Wd[1], q.Hd[1]);
      maxXo = Math.max(maxXo, xo); maxTop = Math.max(maxTop, top); maxZo = Math.max(maxZo, zo);
      const hx = bs_support(q.a, q.b, q.m, q.Wd[0], q.Hd[0]);
      wTop.push(q.C[1] + bs_support(q.a, q.b, q.m, q.Wd[1], q.Hd[1])); wFloor.push(floor); wBrick.push(q.C[0] + hx); wRoom.push(q.C[0] - hx);
      if (prev) {
        if (floor > prev.floor + 1e-9) floorRise = Math.max(floorRise, floor - prev.floor);
        if ((q.a - prev.a) * Math.sign(a1 - a0) < -1e-12) monoA = false;
        if ((q.b - prev.b) * Math.sign(b1 - b0) < -1e-12) monoB = false;
        if ((q.n - prev.n) * Math.sign(n1 - n0) < -1e-12) monoN = false;
        if ((A - prev.A) * sgnA < -1e-12 * A) monoArea = false;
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
        headingDeg: +(Math.atan2(q.T[0], q.T[2]) * deg).toFixed(1), pitchDeg: +(Math.asin(q.T[1]) * deg).toFixed(1), floor_mm: +(floor * 1000).toFixed(1), brickGap_mm: +((brickLim - xo) * 1000).toFixed(1) });
      prev = { a: q.a, b: q.b, n: q.n, A, floor, Hd: q.Hd };
    }
    // how far each inner wall strays outside the range spanned by its two ends (0 = monotone in world space)
    const excursion = (w) => { const lo = Math.min(w[0], w[w.length - 1]), hi = Math.max(w[0], w[w.length - 1]); let e = 0; for (const x of w) e = Math.max(e, lo - x, x - hi); return e * 1000; };
    const metrics = {
      areaIn: A0 * 1e6, areaOut: A1 * 1e6, minInside_mm: minInside * 1000, minRoverD: minRD, uMinRoverD: uMinRD,
      floorFalls: floorRise === 0, monotoneA: monoA, monotoneB: monoB, monotoneN: monoN, monotoneArea: monoArea,
      maxXOverBrick_mm: (maxXo - brickLim) * 1000, maxTopAboveLimit_mm: (maxTop - ceilLim) * 1000, maxZBeyondOutlet_mm: (maxZo - zF0) * 1000,
      length_mm: L * 1000, offsetX_mm: Dx * 1000, offsetY_mm: Dy * 1000, floorDrop_mm: ((yT - b0 * Hd0[1]) - (yc1 - b1)) * 1000,
      bendLoss: zeta, frictionLoss: zf, turnDeg: turn * deg, maxRollDeg: maxRoll * deg, maxTwistDegPerM: maxTwist * deg,
      maxConeHalfAngleDeg: maxCone, minConeHalfAngleDeg: minCone, maxWallAngleA_deg: maxWallA, maxWallAngleB_deg: maxWallB, maxAspectRatePerM: maxAspRate,
      wallExcursion_mm: { top: excursion(wTop), brickSide: excursion(wBrick), roomSide: excursion(wRoom), floor: excursion(wFloor) },
    };
    const fails = {
      inside: minInside < insideMin ? insideMin - minInside : 0, brick: Math.max(0, maxXo - brickLim), ceil: Math.max(0, maxTop - ceilLim),
      z: maxZo > zF0 + 1e-12 ? maxZo - zF0 : 0, floor: floorRise,
    };
    return { L, at, wall, ring, vOfU, uOfV, metrics, rows, fails, kx, ky };
  };

  // ---- choose (kx, ky), then make sure the full-resolution checks agree with the trial stations ----
  let Mb;
  if (p.kx !== undefined && p.ky !== undefined) Mb = build(p.kx, p.ky);
  else {
    const gridX = [-0.6, -0.3, 0, 0.4, 1.0, 2.0], gridY = [-0.6, -0.45, -0.3, -0.15, 0, 0.4];
    let best = null;
    for (const gx of gridX) for (const gy of gridY) { const e = evalDesign(gx, gy); evals++; if (!best || e.J < best.J) best = { ...e, kx: gx, ky: gy }; }
    best = refine(best, 0.16, 0.015);                                       // coarse: 32 stations
    ST = STf; MO = 64;
    best = refine({ ...evalDesign(best.kx, best.ky), kx: best.kx, ky: best.ky }, 0.02, 0.004); evals++;   // fine: 64 stations
    Mb = build(best.kx, best.ky);
    for (let attempt = 0; attempt < 3; attempt++) {
      const fl = Mb.fails;
      if (!(fl.inside || fl.brick || fl.ceil || fl.z || fl.floor) || best.viol > 0) break;
      // the trial stations missed a peak between them: widen that margin by what they missed and search again
      if (fl.inside) marg.inside += 1.5 * fl.inside + 0.0002;
      if (fl.brick) marg.brick += 1.5 * fl.brick + 0.0001;
      if (fl.ceil) marg.ceil += 1.5 * fl.ceil + 0.0001;
      if (fl.z) marg.z += 1.5 * fl.z + 0.00005;
      if (fl.floor) marg.floor += 3 * fl.floor * 64;
      const e = evalDesign(best.kx, best.ky); evals++;
      best = refine({ ...e, kx: best.kx, ky: best.ky }, 0.02, 0.004);
      Mb = build(best.kx, best.ky);
    }
  }
  const { L, at, wall, ring, vOfU, uOfV, metrics, rows, fails, kx, ky } = Mb;

  // ---- verdict ----
  const why = [];
  if (zF0 > zMax + 1e-9) why.push(`outlet plane zF0 = ${zF0.toFixed(4)} is beyond ${zMax} (the flange would reach the steel post at z = 3.094): use zT = ${(zMax - Lb).toFixed(3)} for Lb = ${Lb}`);
  if (fails.inside) why.push(`inside of a bend only ${metrics.minInside_mm.toFixed(1)} mm (need 4): Lb = ${Lb} is too short for this drop`);
  if (fails.brick) why.push(`outer wall ${(fails.brick * 1000).toFixed(1)} mm past the brick limit`);
  if (fails.ceil) why.push(`outer wall ${(fails.ceil * 1000).toFixed(1)} mm above the ceiling limit`);
  if (fails.z) why.push(`body reaches ${(fails.z * 1000).toFixed(2)} mm beyond the outlet plane`);
  if (fails.floor) why.push(`floor rises by ${(fails.floor * 1000).toFixed(2)} mm somewhere (condensate would pool)`);
  if (!(metrics.monotoneA && metrics.monotoneB && metrics.monotoneN && metrics.monotoneArea)) why.push('section schedule not monotone');
  const ok = why.length === 0;

  // ---- what the slot costs: areas, velocities, the spigot wall ----
  // the given slot section is a spigot with 3 mm walls inside a (2a1 + 6) x (2b1 + 6) outline (49 x 239 = the 50 x 240
  // sleeve less 1 mm fitting clearance); thinner walls leave more of that outline open
  const slotArea = (wt) => bs_seK(n1) * (a1 + 0.003 - wt) * (b1 + 0.003 - wt);
  metrics.spigotWall = [0.003, 0.002, 0.0015, 0.001, 0].map((w) => ({ wall_mm: w * 1000, area_mm2: +(slotArea(w) * 1e6).toFixed(0), exitDynamicPressure: +((A1 / slotArea(w)) ** 2).toFixed(3) }));
  metrics.DhIn_mm = (4000 * A0) / bs_perimeter(a0, b0, n0); metrics.DhOut_mm = (4000 * A1) / bs_perimeter(a1, b1, n1);
  metrics.velocityRatioSlotToPipe = A0 / A1;
  if (A1 < A0) notes.push(`the slot (${(A1 * 1e6).toFixed(0)} mm2) is the bottleneck: ${(A0 / A1).toFixed(2)}x the pipe's velocity, ${((A0 / A1) ** 2).toFixed(2)}x its dynamic pressure; the exit loss (1 slot dynamic pressure, more with the cowl) outweighs everything inside this part (bend ${metrics.bendLoss.toFixed(3)}, friction ${metrics.frictionLoss.toFixed(3)})`);
  else notes.push(`the DN100 bore (${(A0 * 1e6).toFixed(0)} mm2) is the bottleneck, not the slot (${(A1 * 1e6).toFixed(0)} mm2): this part is a mild diffuser (equivalent half-angle <= ${metrics.maxConeHalfAngleDeg.toFixed(1)} deg)`);
  notes.push(`3 mm spigot walls leave ${(A1 * 1e6).toFixed(0)} mm2 of the ${(slotArea(0) * 1e6).toFixed(0)} mm2 inside the ${((a1 + 0.003) * 2000).toFixed(0)} x ${((b1 + 0.003) * 2000).toFixed(0)} spigot outline: 2 mm walls give ${(slotArea(0.002) * 1e6).toFixed(0)} mm2 (exit dynamic pressure x${((A1 / slotArea(0.002)) ** 2).toFixed(2)}), 1.5 mm ${(slotArea(0.0015) * 1e6).toFixed(0)} mm2 (x${((A1 / slotArea(0.0015)) ** 2).toFixed(2)})`);
  notes.push(`design constants kx = ${kx.toFixed(3)}, ky = ${ky.toFixed(3)} (objective '${objective}'${objective === 'loss' ? `, R/D target ${rdTarget}` : ''}${evals ? `; ${evals} trial paths` : '; fixed by the caller'})`);
  if (ok && metrics.minRoverD < 1) notes.push(`Lb = ${Lb} is short for this offset: min R/D only ${metrics.minRoverD.toFixed(2)} (bends tighter than their own depth)`);

  return { ok, why: ok ? '' : why.join('; '), L, at, wall, ring, vOfU, uOfV, metrics, rows,
    design: { kx, ky, objective, rdTarget, evals, Dx, Dy, C0, C1, T0, T1, zF0, xr, yT, tStart, route, gap, Lb }, notes };
}
