# White ceiling shoe: analytic flow-path model

`model.js` is a pure function of `(route, Lz, gap)` (plus the room constants W, H, xv, zv, fall). It returns a C2 centre line, a rotation-minimising section frame, monotone ellipse semi-axes, the wall law, and checked metrics. `test.mjs` re-verifies every hard constraint independently on 400 stations × 64 points. Run `node test.mjs [--tradeoff]`.

## 1. Flow line

**Tangent chart.** The unit tangent is written in pitch *e* and heading ψ:

    T(s) = [cos e·sin ψ,  sin e,  cos e·cos ψ],     s = arc length ∈ [0, L]

Its curvature is `κ² = e'² + cos²e·ψ'²`. The two pieces are orthogonal: `E = ∂T/∂e` is the pitch normal and `P = ∂T/∂ψ / cos e = [cos ψ, 0, −sin ψ]` is horizontal.

**One rate shape** is used everywhere. It is a "smooth trapezoid" on x ∈ [0, 1]: a smootherstep `S(x/r1)` up, then 1, then `S((1−x)/r2)` down, with `S = 6x⁵−15x⁴+10x³`. Its integral is closed form, using `∫S = x⁶ − 3x⁵ + 2.5x⁴`:

    k(x) = S(x/r1) | 1 | S((1−x)/r2)          J(x) = ∫₀ˣ k  (piecewise polynomial),  J(1) = 1 − (r1+r2)/2

**Pitch law.** The pitch runs in four stages:
- a straight vertical lead-in of length l0 (it ends up 0 at the defaults);
- the turn, of length Lt, with `e = −90° + θ` and `θ(x) = Θ·Jq(x)/Jq(1)`, where `x = (s − l0)/Lt` and Θ = 90° − φf (φf = atan(fall) = 1°);
- a straight of length Ls at `e = −φf` to the outlet;
- so `L = l0 + Lt + Ls`.

The turning rate is `q = k·w`. Here `w = (b0 + c)/(b(x) + c)` with `c = t + 4 mm`, and b is the section's half-depth in the bend plane. For pvc and flex, b is constant through the turn, so w ≡ 1 and θ is a closed-form polynomial. For pvc100, where b shrinks during the turn, w makes the turn tighten exactly as fast as the section shrinks. That keeps the inside clearance `R − (b + t)` uniform instead of being set by the large inlet section. Jq is then tabulated by Gauss quadrature and interpolated with Hermite cubics.

**Heading law, in horizontal arc length** `σ(s) = ∫cos e ds`, with Σ = σ(L):

    ψ = ψ0·(1 − G(σ/Σ)),   G(x) = 0 for x ≤ x0,   G = J(y)/J(1) with y = (x − x0)/(1 − x0) after it

The heading is held at ψ0 for the first x0·Σ, then a plan bend runs with the same smooth-trapezoid rate (ramps p1 = p2 ≥ 0.4) back to ψ = 0. Plan curvature in 3-D is `cos²e·dψ/dσ`. It is zero while the duct is vertical, and zero at the outlet.

**Why this split.** The end conditions decouple completely:
- Plan offset (Δx, Δz) → (ψ0, Σ). By scaling, `Δx = Σ·∫₀¹ sin(ψ0(1−G))`, `Δz = Σ·∫₀¹ cos(ψ0(1−G))`. ψ0 is the 1-D root of the chord angle `atan2(Fs, Fc) = atan2(Δx, Δz)`. It is solved by Newton with the analytic derivative and a bisection safeguard (~5 iterations); then `Σ = |Δ| / |F|`.
- Drop D = (H − 3 mm) − ye → (Lt, Ls). The normalised turn shape (r1, r2, β) does not depend on Lt. Its horizontal and vertical travel per unit turn length are `ct = ∫ sin θ`, `st = ∫ cos θ` (16-point Gauss–Legendre). So the remaining conditions are a **2 × 2 linear system**:

      Lt·ct + Ls·cos φf = Σ          Lt·st + Ls·sin φf = D − l0

  Ls ≥ 0 is the forward-run feasibility condition.

So T(0) = [0, −1, 0] and T(L) = T1 exactly by construction. Position is integrated by RK4 together with σ and the frame angle. The end residual (~1e-12 m) is blended out with `δ·S(s/L)`, so C(1) = C1 exactly. The curve is C4 analytically, so in particular C2. κ = 0 at both ends, and the ramps are never shorter than 0.2 D (28.6 mm).

## 2. Frame and section

**Frame.** The frame is rotation-minimising in closed form: `Wd = cos χ·P + sin χ·E`, `Hd = T × Wd = −sin χ·P + cos χ·E`, with `χ' = −ψ'(s)·sin e`. This is exactly the condition `dWd/ds · Hd = 0`, verified numerically to < 1e-5 rad/m. The constant χ(0) is the κ⁴-weighted 4θ-mean that lines the ellipse axes up with the bend directions. In practice χ ≈ 0, because the optimum bends are nearly planar (|χ| < 1° along the whole duct).

**Axis convention.**
- **a = across (along Wd), b = in the plane of the down→forward bend (along Hd).**
- At u = 0: Wd = [cos ψ0, 0, −sin ψ0], horizontal and perpendicular to the initial heading. Hd = [sin ψ0, 0, cos ψ0], horizontal along the initial heading (forward and towards the brick).
- At u = 1: Wd ≈ +x (towards the brick), rotated about T by χ_end ≈ −0.7°, and Hd ≈ up.
- Both ends are circles (a = b), so the mapping is only a phase.

**Section shape.** The inner section is the ellipse (n = 2) `C + Wd·a·sgn(cos φ)|cos φ|^(2/n) + Hd·b·sgn(sin φ)|sin φ|^(2/n)`. The outer section uses a + t(u) and b + t(u), with `t(u) = t + (tEnd − t)·S((u − 0.8)/0.2)` as specified.

**Monotone rule.** Each axis is `a0 + (a1 − a0)·S((u − u0)/(u1 − u0))`: a single smootherstep window. It is therefore monotone and C2 by construction, and so is the area πab, which is a product of two same-direction monotone C2 functions. Windows by route:

| route | a (across) | b (bend plane) | effect |
|---|---|---|---|
| pvc 143→153.6 | grows over the whole length | holds 71.5 until the turn rate eases, then grows to the end | mild flattening in the bend (max aspect 1.033), no reversal; equivalent cone ≤ 2.1° |
| pvc100 143→103.6 | holds, then shrinks after b (u ≈ 0.19 → 1) | shrinks first, over ≥ 1.875·Δb/tan 30° = 64 mm, with the turn rate scaled to it (w) | max aspect 1.38; each axis wall ≤ 30° (a smooth 60°-included nozzle) |
| flex 143→143 | 71.5 | 71.5 | circle all the way |

## 3. Constraints (all exact for ellipses; re-checked on points in test.mjs)

- **No folding.** `1/κ − ρn ≥ 4 mm`, where `ρn = √((a+t)²(N·Wd)² + (b+t)²(N·Hd)²)` is the outer half-extent along the principal normal. This is exactly the condition that the swept section planes do not fold: `T·∂X/∂s = 1 − κ·(X − C)·N > 0`. The test also checks that every point of ring i+1 lies downstream of plane i, and vice versa.
- **Ceiling.** Top = `y_C + cos e·√((a+t)² sin²χ + (b+t)² cos²χ) ≤ H − 3 − 0.8 mm`.
  - The duct leaves the flange vertically, so a strict 0.8 mm margin is impossible on the first 0.8 mm of path.
  - The margin is therefore phased in: the limit is `H − 3 mm − min(0.8 mm, drop/2)`, i.e. the wall leaves the flange line at half the rate the duct descends.
  - `maxTopAboveLimit_mm` reports the margin where the full limit applies.
- **Brick.** `x_C + √((a+t)²Wd_x² + (b+t)²Hd_x²) ≤ W − 2 mm`.
- **Drainage.** The floor `y_C − cos e·√(a² sin²χ + b² cos²χ)` must never rise between stations once |e| ≤ 45°. This is why the pvc100 b-reduction must finish inside the turn.
- **Design rules** (`p.rules` can override any of them):
  - curvature ramps ≥ 0.2 D = 28.6 mm ("no sudden changes");
  - growth ≤ 7° per axis and for the equivalent cone;
  - reduction ≤ 30° per axis;
  - plan-bend ramps ≥ 40 % of the bend.

## 4. Choosing the free constants

The constants are v = [l1 (onset length), r2, lb (b-reduction length), x0, pp, l0]; r1 = l1/Lt and β = lb/Lt are found by fixed point.

- **Search.** A small grid (8 points, 16 for pvc100), then a pattern search from the two best (steps halving), on a coarse 40-step tabulation with 0.15 mm of inside clearance kept in hand. The winner is rebuilt on 400 steps and checked exactly.
- **Score.** `min R/D − 0.0004·(max axis wall angle, °) − 0.05·K_est`:
  - **min R/D** is the primary criterion, as briefed. D is the inner depth in the bend plane, `2√(a²(N·Wd)² + b²(N·Hd)²)`.
  - **K_est** is a loss estimate (heuristic, no CFD): Idelchik's 90° bend factor `B1 = 0.21 (R/D)^-2.5` (R/D < 1), or `0.21 (R/D)^-0.5`, applied per radian of turn. It is weighted by `(A_in/A)²` so it refers to the inlet velocity, and wall friction is added at λ = 0.02. It only breaks near-ties, but it is what makes the duct **hold a diagonal heading through the down→forward turn and do the sideways offset as a separate plan bend afterwards**.
  - Spreading the plan curvature over the whole duct instead (the obvious alternative) made the initial heading 75–109° and the total turning about 160°. With the hold, the total turning is 107–149° and the pvc minimum gap dropped from 22 to 16 mm.
- **`whiteShoeMinGap`.** One full search at 24 mm gives the inside-clearance margin. That margin moves about 1 mm per mm of gap, which predicts the threshold. Warm-started searches then step down while feasible and up while not; any infeasible warm result is re-checked with a full search. The confirmed build is memoised, so `whiteShoeModel({gap:'auto'})` reuses it. A brute-force scan of all 25 gaps at 7 values of Lz gives identical answers for all three routes.

## 5. What limits feasibility

- **Inside radius versus drop.**
  - The tightest pitch radius must be ≥ ρ + 4 mm: about 79 mm for pvc, 61 mm for pvc100 after its b-reduction, 79 mm for flex.
  - The turn needs roughly a drop of R + l1/2 + small terms, and the available drop is `gap + r − 3 mm + (Lz − Ls)·fall`.
  - So for pvc and pvc100 the minimum gap is set by the 4 mm rule together with the 28.6 mm onset ramp. Flex is not: at 12 mm its R = 96 mm is set by the drop alone (inside 21 mm).
  - Sensitivity at Lz = 0.22: pvc minimum gap is 12 / 16 / 24 mm for onset ramps of 0.1 / 0.2 (default) / 0.3 D. The 0.1 D ramp is close to a step onset of curvature.
  - The ceiling never binds away from the inlet: the top is 12 mm or more below the limit there.
- **pvc100.** This route is additionally limited by how fast b may shrink. At Lz = 0.22: cap 20° → minimum gap 32 mm; 30° → 28 mm (default); 45° → 24 mm; a 0.1 D ramp at 30° → 22 mm. Drainage forbids finishing the reduction after the duct is within 45° of level.
- **Small Lz with a large gap.** The forward run, not the drop, limits here: the pitch radius and the 45–55° plan bend share Σ. R/D saturates at about 0.73 (pvc) and 0.78 (flex) at Lz = 0.18 for gaps of 28–40 mm and above. The search is a local one; in this corner it can be about 0.02–0.03 R/D below the best found by a more exhaustive search.
- **Lz < about 0.15** (pvc at Lz = 0.12: no feasible gap ≤ 60 mm) and inlets beyond the brick return ok:false with the binding reason. `at`/`wall` are still returned whenever a centre line exists.

## 6. Results

**Minimum gap (mm)** at Lz = 0.16 / 0.18 / 0.22 / 0.30 / 0.40:
- pvc: 16 / 16 / 16 / 16 / 16 (old round design: 24 at Lz 0.22)
- pvc100: 28 / 28 / 28 / 26 / 26 (old design: 34)
- flex: 12 everywhere.

**Defaults** (Lz = 0.22, gap auto):

| route | gap | L | worst R/D (pitch / plan) | inside | ψ0 | turn R min | area mm² | growth ∠ | axis walls | aspect | K_est | total turn |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| pvc | 16 | 325 | 0.553 (0.553 / 0.877) | 4.6 mm | 44.6° | 79 mm | 16061→18530 | 2.1° | +2.8° | 1.033 | 0.96 | 134° |
| pvc100 | 28 | 334 | 0.571 (0.571 / 0.995) | 5.7 mm | 48.0° | 61 mm | 16061→8430 | – | −30° | 1.380 | 1.75 | 137° |
| flex | 12 | 321 | 0.669 (0.669 / 0.997) | 21.1 mm | 37.6° | 96 mm | 16061 | – | – | 1.000 | 0.66 | 127° |

For all three defaults: floor falls ✓, monotone a/b/area ✓, brick margin 7.7 mm (pvc, pvc100) and 36.5 mm (flex), ends exact to 1e-16, frame orthonormal to 1e-16, twist < 1e-5 rad/m.

**Shape of the default pvc design:**
- a 29 mm curvature onset, a planar 90° pitch bend at constant heading 44.6° (R 79 mm), and a 30 mm ease-off (turn length 152 mm);
- a short straight;
- a 45° plan bend (R ≈ 135 mm) back onto the run axis;
- b grows from 122 mm onwards, and the wall thickens over the last 65 mm.

**Trade-off: worst R/D | K_est by gap (mm); x = infeasible**

| route | Lz | 12 | 16 | 20 | 24 | 28 | 32 | 36 | 40 | 48 | 60 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| pvc | 0.18 | x | .551/1.06 | .580/.96 | .609/.89 | .637/.82 | .666/.77 | .692/.70 | .717/.66 | .729/.64 | .727/.63 |
| pvc | 0.22 | x | .553/.96 | .581/.87 | .610/.79 | .638/.72 | .667/.66 | .695/.61 | .724/.56 | .781/.50 | .864/.42 |
| pvc | 0.30 | x | .555/.92 | .583/.82 | .612/.74 | .640/.68 | .669/.62 | .697/.57 | .726/.52 | .783/.45 | .868/.37 |
| pvc100 | 0.18 | x | x | x | x | .568/1.91 | .606/1.73 | .644/1.58 | .683/1.46 | .760/1.28 | .875/1.10 |
| pvc100 | 0.22 | x | x | x | x | .571/1.75 | .609/1.57 | .648/1.43 | .686/1.31 | .763/1.14 | .879/.97 |
| pvc100 | 0.30 | x | x | x | x | .574/1.65 | .612/1.48 | .650/1.33 | .689/1.22 | .766/1.04 | .881/.86 |
| flex | 0.18 | .668/.74 | .695/.68 | .723/.64 | .751/.61 | .776/.57 | .777/.57 | .776/.56 | .776/.56 | .776/.56 | .775/.57 |
| flex | 0.22 | .669/.66 | .697/.61 | .726/.56 | .754/.52 | .783/.49 | .811/.46 | .840/.44 | .867/.41 | .923/.37 | .990/.33 |
| flex | 0.30 | .670/.63 | .699/.58 | .727/.54 | .756/.50 | .784/.47 | .813/.44 | .841/.41 | .870/.39 | .927/.35 | 1.012/.31 |

R/D rises by about 0.007 per mm of gap. Away from the minimum, the bend-loss estimate falls by about 3 % per mm. pvc100's K is high because, by construction, the bend runs at (A_in/A)² ≈ 1.9 times the inlet dynamic pressure.

## 7. Integration notes

- **Call.** `whiteShoeModel({ W, H, xv, zv, route, Lz, gap, fall })`, with `gap` in metres or `'auto'`. Optional `rules: {...}` overrides the design rules in §3 (e.g. `{ contractDeg: 45 }`, or `{ rampMin: 0.0143 }` for a 0.1 D onset).
- **Result.** `ok`, `why`, `gap`, `L`, `at(u)`, `wall(u)`, `metrics`, `design` (all constants), `notes`, and `buildMs`.
  - `at(u)` returns `{ C, T, Wd, Hd, a, b, n: 2, K (curvature vector), kappa, s }`.
  - Both `at(u)` and `wall(u)` take u = s/L, the arc-length fraction (≈ 0.5 µs per `at` call).
  - Areas are in mm², and `*_mm` fields are in mm.
  - Results are memoised by input, so treat them as read-only.
- **Ring phase.** At u = 0, Wd is horizontal at heading ψ0 + 90°, so a phase-0 point sits on the brick-and-back side. Build the flange/spigot and the outlet socket from `at(0)` and `at(1)` frames to keep the ring points in phase.
- **Timing (Node 22).**
  - Warm JIT: fixed gap 3–9 ms, `'auto'` 4–30 ms, a memo hit 0.01 ms, 100 × `at(u)` < 0.1 ms.
  - The very first call after load pays V8 warm-up: about 40–120 ms, depending on route. One idle-time call at start-up (e.g. the default route) warms both the JIT and the memo.
