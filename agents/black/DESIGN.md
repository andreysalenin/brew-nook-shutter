# The black slot transition, v2: walls first, round-cornered sections

`model.js` defines `slotTransitionModel(p)`. It is a pure function of `(route, Lb, gap)` plus the fixed room data. It returns
a flow line, rounded-rectangle sections on it (half-sides a, b and circular corners of radius rc), a section frame and a wall
thickness. `test.mjs` checks every case independently on dense rings (`node test.mjs`; `--compare` adds v1 on the same cases).
Units are metres, in world axes (x towards the brick, y up, z along the run). The first version is kept as `model.v1.js`,
`DESIGN.v1.md` and `test.v1.mjs`.

## 0. What changed

* **Round-cornered sections (this revision).** The sections were superellipses (a, b, n), whose corners stretch with the
  aspect ratio (on 45 × 235 an n = 10 long side stays within 1 % of flat only to ~25 mm short of the corner). They are now **rectangles with circular
  corners** (a, b, rc), rc ≤ min(a, b), area `4ab − (4 − π)rc²`: a circle at the pipe (rc = a = b), and at the flange the
  printed spigot's bore, **45 × 235 R1.5** (the spigot is 49 × 239 R3.5 with 2 mm walls, in the 50 × 240 R4 sleeve bore of
  the 54 × 244 R6 sleeve). The wall still tapers to 2 mm at the flange; the outer surface is the bore offset by the wall,
  so its corner radius is rc + wall (3.5 mm at the flange). The corner rule is §1.5.
* **One slot for every route (this revision).** DN100 is back on the 50 × 240 sleeve (it is cheaper overall), centre y 2.473.
  DN100 is therefore a real diffuser again: 8430 → 10573 mm² (+25 %). DN150 and flex contract (18530 / 16061 → 10573).
* **API (this revision).** `at(u)` returns `rc` and no longer `n`, `m` or `lnK`. `ring()` gives the rounded-rectangle ring:
  N points evenly spaced by arc length, starting at the boundary point in the direction `phase` (π/2: the top, +Hd) and
  running towards −Wd. `p.slot` takes `rc` (default 0.0015) in place of `n` (a legacy `n` is ignored).
* **Top free and diffusion (previous revision).** `p.topFree` lets the top wall dip once (§6); a diffusion estimate is
  reported for both (§7).
* **2 mm spigot walls, and the user's rule (v2).** Each of the four wall extremes (top, floor, brick side, room side) never
  gives back an extreme it has reached, for the inner bore and the outer surface, per section and in z-slices; and the
  walls are kept as straight as the ends allow (peak rate ≤ 1.6 × mean, relaxed only where nothing straighter fits).

## 1. Formulation (all closed form but for the DN100 corners' zero-finding; `v = (z − zT)/Lb`)

### 1.1 Schedules: straight in the middle, smooth at the ends
A *smooth trapezoid* `W(v)` on a window `[v0, 1]` with ramps `r1, r2` (fractions of the window) works as follows.
* **Rate.** Its rate W′ rises over r1, holds, and falls over r2. Each ramp is the shape `R(t)`, whose own rate R′ is a smooth
  trapezoid with smootherstep transitions over q = ¼ of the ramp.
* **Acceleration.** So a wall's acceleration (the curvature it puts into the flow line) rises, holds and falls. Its peak is
  4/3 per ramp length, instead of a bare smootherstep's 15/8: the same blend length gives 29 % less peak curvature.
* **Closed form.** W, W′, W″ and ∫W are piecewise polynomials built from `S = 6t⁵−15t⁴+10t³` and its integrals I1, I2, I3.
* **Smoothness.** W is C3, with W′ = W″ = 0 at both window ends.
* **Straightness.** A wall on W moves at a constant rate between its ramps. Its *peak rate / mean rate over the run* is
  `1/((1−v0)(1−(r1+r2)/2))`. **This ratio is held to ρ ≤ 1.6 for every wall** (§2.2).

Two schedules:
* WX, for the room-side wall, runs on `[0, 1]`.
* WY, for the brick side, top, floor and wall taper, runs on `[y0, 1]`.
* For a contraction (pvc, flex), y0 ≥ 0.02: the room side starts first, so the section narrows before it deepens.

### 1.2 Walls → centre line and half-extents
The inner walls are, per section:

    room  Xr = Xr0 + ΔXr·WX           brick  Xb = Xb0 + ΔXb·WB,   WB = β·WX + (1−β)·WY   (β = 0 PVC, 0.15 flex)
    top   Yt = y + hy                  floor  Yf = y − hy

The centre line is their midpoint and the half-extents their half-differences:

    x  = xr + (ΔXb·WB + ΔXr·WX)/2
    y  = yT − fall·Lb·E(v) + (yc1 − yT + fall·Lb·E(1))·WY
    z  = zT + Lb·v
    hx = r0 + (ΔXb·WB − ΔXr·WX)/2
    hy = r0 / √(1 + (fall·Lb·E′)² / (Lb² + x′²))  +  (b1 − r0)·((1−κ)·WY + κ·WX),     κ = 2·10⁻⁴

Properties:
* **Monotone for any design constants.** Every wall is a monotone function of v (both terms of hy rise; E only falls).
* **Exact ends.** The line starts at C0 with the pipe's tangent T0 and lands on C1 with T1 = ẑ, exactly.
* **Smoothness.** C3 inside, with zero curvature at both ends (W′ = W″ = 0, E″ = 0 at the ends).
* **Closed-form derivatives.** T and K are computed from x′, x″, y′, y″.
* **The first term of hy** is the y-half-extent of a disc of radius r0 normal to `T = (x′, −fall·Lb·E′, Lb)`. It holds the bore
  exactly round while the pipe's fall levels and the section starts to turn sideways. Without it, b would shrink by ~10⁻⁴ mm there.
* **κ** opens top and floor symmetrically, by κ·(b1−r0) ≈ 0.01 mm in all, with the room side. b then grows from the very start.
  The centre line is unaffected, so this adds no pitch.

### 1.3 The pipe's 1° fall (E)
The top and floor of the pipe fall at 1°.
* **If the slot top is above the pipe top**, the top wall cannot rise without first finishing that fall. E therefore levels the fall
  within ℓf = 6 mm, over a trapezoid-curvature fade (λ = 1). This is a 1° bend of R ≈ 258 mm, R/D 1.7–2.5.
* **If the top falls by more than 5 mm**, the fall is handed over to WY: `E′ = 1 − WY` (λ = 0, no micro-bend).
* **In between**, the two are blended over 5 mm of top travel.

The unavoidable dip of the top wall is `fall·ℓf/2 − r0(1 − cos 1°)` = 0.041 mm (pvc, flex), 0.044 mm (pvc100). This is the
pipe's own fall continued for 3 mm, not a reversal of the transition. It occurs for every flex gap and for PVC gaps above
~30 mm. A shorter ℓf lowers the dip but tightens the 1° bend (ℓf = 4 mm: 0.023 mm, R ≈ 172 mm). `p.fadeLen` sets it.

### 1.4 Frame (better than v1 for this rule)
`Hd = normalize(0, Tz, −Ty)`, `Wd = Hd × T`, and hence `Hd = T × Wd`.
* **Ends.** Exactly `[1,0,0], [0, cos1°, sin1°]` at u = 0 and `[1,0,0], [0,1,0]` at u = 1, as in v1.
* **Long axis.** The slot's long axis stays parallel to the brick plane (Hd·x̂ = 0).
* **Extents of a rounded rectangle.** A section is a rectangle of half-sides a − rc, b − rc grown by a disc of radius rc, so
  its extent along an in-plane direction (p, q) is `(a − rc)|p| + (b − rc)|q| + rc·√(p² + q²)`, exactly.
* **Exact a.** With Hd·x̂ = 0, the x half-extent is exactly `a·√(1−Tx²)`. So `a = hx/√(1−Tx²)` exactly, and the brick-side face
  of the bore is exactly the designed wall.
* **Exact b.** The y half-extent `hy = (a − rc)|Wd·y| + (b − rc)·Hd·y + rc·√(1 − Ty²)` gives `b = bt + k·rc`, with
  `bt = (hy − a|Wd·y|)/(Hd·y)` and `k = (|Wd·y| + Hd·y − √(1−Ty²))/(Hd·y)`. k is the yaw coupling through the small Wd·y
  (0 without yaw, up to ~0.09 mid-run).
* **Why not v1's frame.** v1's frame (Wd horizontal) put a corner term into the x-extent, up to 16 % of a near the slot. That
  made a derived from the walls wobble.
* **Roll.** The roll against parallel transport is 3.4–4.4° at the defaults with the top straight, 3.1–3.9° with it free
  (v1, in its own comparison: 4.3–6.3°).

### 1.5 Corners: rc(u)
**The stadium.** For given a ≤ b, the roundest section the family allows is the stadium, rc = a (round ends): area
`S = 4a·(bt + k·a) − (4 − π)·a²`, in closed form from the walls. Any other section of the same a and b has more area:
`G = (4 − π)(a² − rc²) ≥ 0` is what the corners add beyond the stadium (A = S + G − 4ak(a − rc), the last term the small yaw
coupling). The corner radius is then

    rc = √(a² − G/(4 − π)),          rc′ = (2a·a′ − G′/(4 − π)) / (2·rc)

so **rc ≤ a always (G ≥ 0), and rc only falls wherever a does (a′ ≤ 0) as long as G′ ≥ 0.** The schedule is G(v) (DN100: E = G − χY, below):

* **Contraction (DN150, flex): the flat's own schedule.** The short side's flat F = a − rc grows from 0 at the pipe to the
  slot's a1 − rc1 = 21 mm on its own smooth trapezoid WF on `[w0, w1]` (ramps 0.45 / 0.45 of the window):
  `rc = a − (a1 − rc1)·WF(v)`, i.e. `G = (4 − π)·F·(2a − F)`. rc ≤ a and rc one-way are structural; the area's fall is
  checked (on its closed-form derivative, with margins, and at the outlet exactly). Squaring a corner adds area, which the
  narrowing must pay for, so the search puts the window late: the corners stay as round as the walls allow (rc = a) for
  the first ~70 % of the run, then square up to R1.5 (w0 = 0.70–0.73, w1 ≈ 1 at the defaults).
* **Expansion (DN100): the corners square up where the area needs it.** The rule sets
  `E(v) = 1.1·D(v) + rest·WX(v)`, where `D(v) = ∫₀ᵛ pos(−S′)` is the stadium's dips so far and rest = A1 − S1 − 1.1·D(1).
  E is the corners' area beyond the stadium less a share χ = 1 − WX of the yaw term Y = 4ak(a − rc), E = G − χY, so rc is the
  smaller root of `E = F·((4 − π)(2a − F) − 4aχk)`, F = a − rc (closed form). Then `A = S + E − (1 − χ)Y` and
  `A′ = S′ + 1.1·pos(−S′) + rest·WX′ − ((1 − χ)Y)′`: the area follows the stadium and grows a little (10 %) where the
  stadium dips. Early on, where the yaw ramps up across the dips' edges, the yaw is made up exactly (χ ≈ 1); towards the
  outlet (χ → 0, where the yaw also dies out) it is the plain G-form, which stays well conditioned where rc is small. The
  remainder `((1 − χ)Y)′` is small and checked, and so is rc's fall. D is exact, not tabulated: S′ is closed form, its zeros
  are found (sampled at the stations, then regula falsi), and over each dip D grows by exactly the stadium's fall. rest ≥ 0
  is the **budget**: the slot's 432 mm² of corner area beyond the stadium must cover the dips.
  (Without the χY share, as first built, the yaw's growth ate the 10 % near the dips' edges, and DN100 with the top straight
  needed ρ 1.8 at the default length (total ζ 0.430); with it, ρ 1.6 holds at 0.387, and DN100's straight-top search runs
  ~4× faster. With χ = 1 throughout, rc would have to absorb the yaw near the outlet too, where ∂A/∂rc ∝ rc is tiny: it
  undershot R1.5 and rose back.)
* **Why not one closed-form schedule for DN100 too.** For a contraction the area can afford late squaring. For DN100 a·b
  barely changes (2683 → 2644 mm², a falls 57 % while b grows 127 %), so the area's 25 % growth comes almost wholly from the
  corners, and the stadium's area dips wherever the room side outpaces the depth. A scan of 23,000 straight-walled DN100
  designs (ρ 1.6) found **none** whose area stays one-way with G tied to WX or WY, and only 23 with G on a window of its own;
  with G following the dips as above, ~2,400 (greedy test). So for DN100 the corners follow the walls.
* **One-way.** In a contraction rc ≤ a and rc′ ≤ 0 are structural, the area's fall is checked. In DN100 the area's growth
  is structural but for the small yaw remainder, rc ≤ a (E ≥ 0) is structural, and rc′ ≤ 0 is checked (at the trial
  stations, and densely on the build).
* **Smoothness.** In a contraction rc = a − F is as smooth as the schedules (C3); in DN100 it is C1 where S′ changes sign
  (D′ = pos(−S′) has a kink there). At both ends rc′ = 0 (rc = r0 at the pipe; rc1 at the flange, approached from above).

### 1.6 Wall thickness
* **Rule.** The outer surface is the bore offset by t(u): half-sides a + t, b + t, corner radius rc + t.
* **Exact extents.** So the outer's x and y half-extents are `hx + t·√(1−Tx²)` and `hy + t·√(1−Ty²)`, exactly.
* **Taper.** τ runs from the socket's outer to 2 mm on WY: the PVC socket's 6.5 mm thins to 2 mm along the run, flex 3 → 2 mm.
* **Exact outer pair.** t is chosen so that one outer pair is exactly inner ± τ: the x pair, `t = τx/√(1−Tx²)`, when the top
  falls more than the brick side moves; otherwise the y pair, `t = τ/√(1−Ty²)` (both closed form now).
* **Ripple.** The other outer pair carries the section-tilt ripple, which is measured (≤ 0.02 mm at Lb ≥ 0.274).

### 1.7 Design search and verification
**Design constants:** `y0`, `r1x`, `r2x`, the split of WY's ramps, and for a contraction the corners' window `[w0, w1]`.
WY's ramps fill their straightness cap.

**Objective:** v1's Idelchik bend loss with the separation-risk factor `1 + (1.25/(R/D))⁸`, weighted by the dynamic pressure.
(Top free: plus friction and the diffusion estimate, §6.)

**Constraints, checked on every trial design:** ≥ 4 mm inside every bend; nothing past zF0; the outer pair that is not exact
gives back ≤ 0.02 mm; on the closed-form derivatives, at the stations and at check-only stations (where the ramps start,
along the run-out, and in DN100 either side of the stadium's dips' edges), with margins that vanish to sixth order at each
schedule's start and at the outlet: a falls, b grows, the area moves one way (DN100: within the budget, and rc falls); the
outlet asymptotics, exactly (`1 − W → c·ε⁵` per schedule): a and (contraction) the area approach the slot from the right
side.

**Search:** a 24-point grid of the walls' constants (contraction: × 5 corner windows for the best three); pattern search from
the best three (two) at 24 stations, then 40; a 150-point random sample only at the loosest cap if nothing was feasible.

**Verification:** the chosen design is built and checked densely: 400 stations, plus a 1200-point scan of the derivatives of
a, b, rc and the area. A failure feeds its locations back as check stations, and the search repeats. Only if nothing passes
is the cap relaxed (1.8, 2.0, 2.4). If nothing passes at any cap, the model returns `ok:false` with the reasons.

## 2. The rule as implemented

### 2.1 Monotone walls
* **Inner bore.** All four walls are monotone functions of v by construction, for any design.
* **Outer surface.** The exact pair is monotone by construction; the other pair is checked.
* **What the test measures.** test.mjs computes the give-back, in world coordinates, as the largest return after any extreme
  reached, in the direction the ends set. It does so for the inner and the outer surface:
  * per section, exactly (the section's extent along each world axis, from its frame, a, b and rc), on 601 stations;
  * in true z-slices of the swept surfaces (601 slices, through 256-point rings evenly spaced by arc length, each slice's
    extreme refined on the rings).
* **Results.**
  * Every ok:true case: ≤ 0.044 mm; apart from the levelling dip, ≤ 0.021 mm (≤ 0.016 mm at Lb ≥ 0.274).
  * The 0.041–0.044 mm levelling dip when the slot top is above the pipe top (every flex gap, PVC gaps 40 and 60).
  * The floor never rises (per section exactly; in z-slices to 1 µm).

### 2.2 "As straight as possible"
**Measure.** Peak rate / mean rate of each wall over the run (1 = a straight wall), capped at ρ = 1.6 (the knee of the
trade-off found for v2; `p.rhoMax` fixes it). The cap binds on the floor (and the top and brick side where they travel); the
room side, which travels furthest (60–125 mm), settles at 1.3–1.4 for DN150 and flex and at the cap for DN100.

**Relaxations.** Circular corners need it more often than the superellipses did, because the stadium is the roundest
section the walls can carry (§1.5): early on, while the corners are still fully round, the depth may grow only about 0.6×
as fast (in mm) as the width shrinks, or the area would rise in a contraction; DN100 needs a·b to hold nearly still. At the
default length flex needs ρ 1.8 with either top; DN150 and DN100 hold 1.6.

### 2.3 Refinements to the brief
1. **Inherited dip.** The 0.041–0.044 mm top-wall dip at the joint (§1.3) is the pipe's own fall.
2. **Section-tilt ripple.** Only one outer pair can be exact; the other carries a ripple of a few 0.01 mm, checked ≤ 0.05.
3. **rc's own schedule.** For DN150 and flex, rc has its own one-way schedule (the flat's). For DN100 no schedule of its own
   keeps the area one-way with straight walls (§1.5), so the corners square up where the walls need them to; rc is still
   one-way (checked), ≤ min(a, b), closed form but for the zeros of S′.

## 3. Results (`node test.mjs`; outlet at the post, zT = 3.078 − Lb; slot 45 × 235 R1.5 on every route)

### 3.1 Defaults (Lb = 0.274; gaps 16 / 28 / 12 mm)
| route | L mm | area mm² | min R/D | inside mm | bend ζ | friction ζ | diffusion ζ | total ζ | top dip mm | top div. (slowing) | ρ | warm ms |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| pvc | 287.7 | 18530 → 10573 | **0.71** | 41.8 | 0.141 | 0.028 | 0 | **0.168** | 0 | – | 1.6 | 7 |
| pvc, top free | 287.8 | | **0.77** | 52.0 | 0.122 | 0.028 | 0 | **0.150** | 0 | – | 1.6 | 14 |
| pvc100 | 287.1 | 8430 → 10573 | **0.66** | 36.4 | 0.260 | 0.074 | 0.054 | **0.387** | 0 | 20.9° | 1.6 | 10 |
| pvc100, top free | 287.2 | | **0.86** | 80.5 | 0.188 | 0.073 | 0.044 | **0.305** | 7.0 | 21.6° | 1.6 | 13 |
| flex | 290.5 | 16061 → 10573 | **0.82** | 52.7 | 0.127 | 0.034 | 0 | **0.161** | 0 | – | 1.8 | 16 |
| flex, top free | 290.4 | | **1.00** | 68.3 | 0.102 | 0.033 | 0 | **0.135** | 3.6 | – | 1.8 | 33 |

ζ in slot dynamic pressures. Give-back (dense, per section and in z-slices, inner and outer) is 0.000–0.016 mm, except the
flex levelling dip (0.041). Wall 6.5 → 2 mm (PVC), 3 → 2 mm (flex). The host's `transitionSolid` (its own rounded-rectangle
rings) is watertight for all six (0 bad edges); volumes 840 / 842 (pvc), 683 / 696 (pvc100), 521 / 522 cm³ (flex).

**Against the superellipse sections** (n → 10 corners, same walls rule; pvc and flex with the same 45 × 235 slot, DN100 with
50 × 240): min R/D was 0.84 / 1.01 / 0.92 and bend ζ 0.092 / 0.164 / 0.105 with the top straight. Circular corners cost
0.10–0.35 in min R/D and 0.02–0.10 in bend ζ, most for DN100. The reason is §2.2: a superellipse could stay elliptical
(area π·a·b) at any aspect, while a round-cornered section is at least a stadium, whose area grows as it elongates; so the
walls must coordinate more tightly, and the bends get shorter.

### 3.2 Straight top against top free, default gaps
L mm / min R/D / bend / friction / diffusion / **total** (ρ); ✗ = ok:false (its min R/D).

| route (gap) | Lb | straight top | top free | dip mm | top div. slowing | change |
|---|---|---|---|---|---|---|
| pvc (16) | 0.20 | ✗ (0.52) | ✗ (0.52) | – | – | both ✗ |
| pvc (16) | 0.22 | ✗ (0.53) | ✗ (0.53) | – | – | both ✗ |
| pvc (16) | 0.25 | 265 / 0.63 / 0.214 / 0.027 / 0 / **0.241** (1.8) | 265 / 0.57 / 0.256 / 0.026 / 0 / **0.282** (1.6) | 0 | – | +17 % (stricter cap) |
| pvc (16) | 0.274 | 288 / 0.71 / 0.141 / 0.028 / 0 / **0.168** (1.6) | 288 / 0.77 / 0.122 / 0.028 / 0 / **0.150** (1.6) | 0 | – | −11 % |
| pvc (16) | 0.30 | 313 / 0.99 / 0.078 / 0.033 / 0 / **0.111** (1.6) | 313 / 0.99 / 0.077 / 0.033 / 0 / **0.110** (1.6) | 0 | – | −1 % |
| pvc (16) | 0.40 | 410 / 1.56 / 0.046 / 0.039 / 0 / **0.085** (1.6) | 410 / 1.64 / 0.044 / 0.037 / 0 / **0.081** (1.6) | 0 | – | −5 % |
| pvc100 (28) | 0.20 | ✗ (0.48) | ✗ (0.48) | – | – | both ✗ |
| pvc100 (28) | 0.22 | ✗ (0.52) | ✗ (0.52) | – | – | both ✗ |
| pvc100 (28) | 0.25 | ✗ (0.53) | 264 / 0.67 / 0.285 / 0.067 / 0.053 / **0.405** (1.6) | 4.6 | 23.4° | now feasible |
| pvc100 (28) | 0.274 | 287 / 0.66 / 0.260 / 0.074 / 0.054 / **0.387** (1.6) | 287 / 0.86 / 0.188 / 0.073 / 0.044 / **0.305** (1.6) | 7.0 | 20.9 / 21.6° | −21 % |
| pvc100 (28) | 0.30 | 312 / 0.90 / 0.161 / 0.079 / 0.048 / **0.288** (1.6) | 312 / 1.13 / 0.150 / 0.078 / 0.042 / **0.270** (1.6) | 6.0 | 19.3 / 19.7° | −6 % |
| pvc100 (28) | 0.40 | 409 / 1.46 / 0.082 / 0.101 / 0.032 / **0.215** (1.6) | 409 / 1.82 / 0.078 / 0.100 / 0.030 / **0.208** (1.6) | 5.8 | 14.7 / 14.8° | −3 % |
| flex (12) | 0.20 | ✗ (0.53) | 223 / 0.59 / 0.331 / 0.024 / 0 / **0.355** (2.4) | 8.1 | – | now feasible |
| flex (12) | 0.22 | ✗ (0.59) | 240 / 0.56 / 0.287 / 0.026 / 0 / **0.314** (1.8) | 3.3 | – | now feasible |
| flex (12) | 0.25 | 268 / 0.71 / 0.185 / 0.030 / 0 / **0.214** (2.0) | 268 / 0.88 / 0.125 / 0.029 / 0 / **0.154** (1.8) | 5.9 | – | −28 % |
| flex (12) | 0.274 | 290 / 0.82 / 0.127 / 0.034 / 0 / **0.161** (1.8) | 290 / 1.00 / 0.102 / 0.033 / 0 / **0.135** (1.8) | 3.6 | – | −16 % |
| flex (12) | 0.30 | 315 / 1.03 / 0.091 / 0.035 / 0 / **0.126** (1.8) | 315 / 1.16 / 0.082 / 0.034 / 0 / **0.116** (1.6) | 5.8 | – | −8 % |
| flex (12) | 0.40 | 412 / 1.69 / 0.054 / 0.046 / 0 / **0.100** (1.6) | 412 / 1.80 / 0.051 / 0.045 / 0 / **0.097** (1.6) | 0.8 | – | −4 % |

* **DN100:** the straight top fits from Lb 0.274 at ρ 1.6 (total 0.387); the free top fits from 0.25 and costs 21 % less at
  the default (R/D 0.66 → 0.86, a 7 mm dip). In both the top wall diverges from the centre line by 21–23° where the flow
  slows.
* **flex:** −16 to −28 % at 0.25–0.274, and 0.20–0.22 become feasible.
* **DN150:** −11 % at the default; at 0.25 the free top holds ρ 1.6 where the straight top needs 1.8, at a higher loss
  (straightness first). The DN150 top-free designs do not dip at all at the default: the centre's early move only bends the
  top, which falls 14 mm anyway.

### 3.3 Feasible region (ok:true out of 42 per route: 7 lengths × 6 gaps)
| | DN150 | DN100 | flex |
|---|---|---|---|
| straight top | 31 | 19 | 35 |
| top free | 33 | 30 | 37 |

* **Straight top:** DN150 from Lb 0.25 at every gap (0.22 from gap 24, 0.20 from 40, 0.18 at 60); DN100 needs Lb 0.40 at
  gaps 12–16, 0.274 at 24–28, 0.25 at 40, and only gap 60 goes below 0.25; flex from 0.25 (0.22 from gap 16, 0.20
  from 24, 0.18 from 40).
* **Top free:** DN150 from 0.25 (0.22 from gap 24, 0.20 from 28, 0.18 from 40); DN100 from 0.25 at every gap (0.22 at 12, 16,
  40, 60; 0.20 and 0.18 at 60); flex from 0.22 (0.20 at every gap but 16; 0.18 from 40).
* Making up the yaw term in DN100's corner rule (§1.5, χ) moved one case each way: straight top 0.274/24 became feasible,
  top free 0.20/40 (found at ρ 1.8 before) is no longer found.
* (Superellipse sections, previous revision, with DN100 then on a 50 × 200 slot: straight top 107 of 126, top free 117.)
* ok:false comes with a reason in every case, and the dense test agrees with each verdict.

### 3.4 Gaps other than the defaults
Total ζ, straight → free (from `node test.mjs`):
* **The pattern.** The free top gains most on short runs: −25 to −33 % for DN150 at Lb 0.22–0.25 (gaps 12 and 24–40, except
  0.25/40: −10 %), −25 to −46 % for flex at 0.20–0.22 (gaps 16–28), −9 to −22 % for DN150 and DN100 at 0.18–0.20 / gap 60.
  At Lb ≥ 0.30 it gains ≤ 8 % (DN100 0.30/24: −12 %); at gap 60 and Lb ≥ 0.25, ≤ 5 %.
* **Stricter cap.** Where the straight top needed ρ 1.8 and the free one holds 1.6, the free one costs more: DN150 0.25/16
  (0.241 → 0.282) and 0.274/12 (0.149 → 0.187), flex 0.25/24–28 (+7 %, +25 %) and 0.274/16 (+8 %).
* **DN100:** at Lb 0.274, −38 % at gap 24, −21 % at 28, −7 % at 40, −3 % at 60; at gaps 12–16 only the free top fits below
  Lb 0.40; at 0.25 it fits at every gap (total 0.22–0.41).
* **Never lost.** No case that was feasible with the straight top becomes infeasible with the free one.

### 3.5 Recommendation
Turn `topFree` on for every route. For DN100 it cuts the default's loss by 21 % and makes Lb 0.25 work at every gap; for
flex 16 %, for DN150 11 %. Where it holds a stricter straightness cap than the straight top
could, it trades some loss for straighter walls (the user's rule), which a caller can undo by fixing `p.rhoMax`.

## 4. Integration notes
* **Calling.** Concatenate `model.js`. It defines only `bs_*` helpers and `slotTransitionModel`, and runs in a bare vm
  context. `slotTransitionModel({ W, H, zv, zT, route, Lb, gap, fall, slot, topFree })`.
* **Defaults.** With p.slot absent: `{ xc 1.571, yc 2.473, a 0.0225, b 0.1175, rc 0.0015 }` for every route. Missing fields
  of a partial p.slot come from it; `slot.n` is ignored. Route gaps: 16 / 28 / 12 mm.
* **Optional parameters:** `rhoMax` (default 1.6; when given, not relaxed), `t` (wall at the flange, 0.002), `fadeLen`
  (0.006), `rdTarget`, `zMax`, `outerExact` (`'x'` / `'y'`), `design` (fix the constants: `{d, r1x, r2x, r1y, r2y}` plus
  `w0, w1` for a contraction; a returned `design`, top-free or not, can be passed back as is and rebuilds the same piece at
  its own cap `rhoUsed`), `thorough` (random-sample count, 150),
  `topFree` (§6; `'straight'` is a diagnostic).
* **Return shape:** `{ ok, why, L, at, wall, ring, vOfU, uOfV, wallsV, metrics, rows, design, notes, buildMs }`.
  * `at(u)` returns `{C, T, Wd, Hd, a, b, rc, K, v, t, u, s}` (no `n`, `m`, `lnK`).
  * `ring(u, N, outer, phase = π/2)`: N points evenly spaced by arc length on the boundary (outer: the bore offset by
    wall(u)), from the boundary point in direction `phase` (π/2: +Hd, the top) running towards −Wd. The host's own rings
    (same start and direction) give a watertight solid.
  * u is the arc-length fraction.
* **Ends are exact.** At u = 1: a1 × b1 with rc1, on [1,0,0]/[0,1,0], and wall(1) = 2 mm, so the outer ring is the
  49 × 239 R3.5 spigot outline inside the 66 × 260 flange. At u = 0: a = b = rc = r0, and the wall is 6.5 mm (PVC: the
  pipe's outside + 3.3 mm, the socket) or 3 mm (flex).
* **Metrics** as before, with `monotoneRc` in place of `monotoneN`; `rows` carry `rc_mm` in place of `n`; `design` carries
  `w0, w1` (contraction) and `cornerRadiusOut` (the bore's rc at the flange). Diffusion, top-dip and top-free fields as in the previous revision (§6, §7).
* **Host notes.** The host (`src/main.js`, `src/prints.js`) already passes `slot.rc` = 0.0015 with 240 mm on every route,
  turns `topFree` on unless configured off, and builds its rings with its own `rrRing` from (C, Wd, Hd, a, b, rc) when `rc`
  is present; its "Tightest bend" takes `metrics.minRoverD`. The loss line can show `metrics.totalLoss` (bend + friction +
  diffusion; DN100's diffusion is 0.03–0.05 at gap 28 now). With the top free, DN100 at gap 28 fits from Lb 0.25 (straight: 0.274),
  so the host's minimum-length scan reports shorter runs. Its tooltip still says "3 mm walls tapering to 2 mm"; the PVC
  socket's wall is 6.5 mm (flex 3 mm).
* **Performance (Node 22, warm, 2-core VM; ±30 % run to run):** ok:true median 10 ms (top free 15), 90 % ≤ 32 ms (39),
  worst 47 ms (133); defaults 7 / 10 / 16 ms straight, 14 / 13 / 33 ms free (pvc / pvc100 / flex: flex fails ρ 1.6 in the
  dense check and is searched again at 1.8, with the free top tried at both); ok:false median 44 ms (67), worst 60 ms
  (146); first call ~55–70 ms; `at(u)` ≈ 1 µs, a 128-point `ring` ≈ 20 µs.
* **Views.** `node views/dump.mjs && python3 views/plot.py` writes `views.png` and `views_topfree.png`.

## 5. Tests (`node test.mjs [--compare] [--quick] [--random N] [--case route,Lb,gap[,free]]`)
The test covers 252 models: 3 routes × Lb {0.18, 0.20, 0.22, 0.25, 0.274, 0.30, 0.40} × gaps {12, 16, 24, 28, 40, 60}, each
with the top straight and free, all on the 45 × 235 R1.5 slot. The test has its own rounded-rectangle geometry (support
function, boundary pieces, arc length), written independently of the model. Every ok:true design is checked:
* exact ends (C, T, frame, a, b, rc, socket radius, 2 mm at the flange, outer ring inside the flange outline); no `n`;
* the API's rings: on the section's boundary (to 1e-12), evenly spaced by arc length (to 1e-9), from +Hd towards −Wd;
* closed form against numeric derivatives (T to 1e-7, K to 1e-4 relative), zero end curvature, curvature continuity;
* orthonormal frame with Hd = T × Wd and Hd·x̂ = 0; u = arc length; consecutive sections never cross;
* polygon area within 1 % of `4ab − (4 − π)rc²`;
* (defaults) the returned `design`, passed back as `p.design`, rebuilds the same sections;
* a falls, b grows, rc falls, rc ≤ min(a, b), the area one-way;
* the floor never rises (per section exactly; in z-slices to 1 µm); floor and side walls within the straightness cap;
* clearances: brick, ceiling, zF0; ≥ 4 mm inside every bend (from the exact extents);
* the give-back of all eight walls ≤ 0.05 mm, per section (exact extents) and in z-slices (256-point arc-length rings; every
  crossing of every index line; each slice's extreme refined on the rings by golden-section search in the continuous index,
  following folds); a top-free top may make one dip instead.

Every ok:false verdict must also fail the dense check. Result: **185 of 252 ok:true, all pass; all 67 ok:false confirmed;
`--random 30`: 27 ok:true, all pass, 0 disagreements.** The full run takes ~2.5 min. `--case` prints one case in detail
(`--wall top,i|o` the worst z-slice give-back of a wall).

## 6. Top free (`p.topFree`)

### 6.1 Why the top, and only the top
In v2 the top and the floor are both straight, so their midpoint (the centre's height) and their half-difference (the
section's depth) move on one schedule. The centre must drop 54 / 67 / 38 mm (pvc / pvc100 / flex) while the depth grows from
the bore's radius to the slot's half-height (77 → 117.5, 52 → 117.5, 72 → 117.5 mm). So the vertical S-bend's second bend
lands where the section is deepest, and that is where the bend's R/D is lowest. v1's top dipped because it did the vertical
offset early, while the section was still shallow in y. That is the one curve with an aerodynamic reason.
* **The top** may therefore dip and recover: the centre moves down ahead of the depth.
* **The floor** stays straight and falling (drainage, and it is the wall the depth and the drop add up on).
* **The brick and room sides** stay as v2. They carry the sideways offset and the narrowing. v1's wandering brick side
  bought nothing, and it gave the walls back.

### 6.2 Formulation
* **Schedules.** The centre's vertical move gets its own smooth trapezoid WC on [c0, c1] (ramps r1c, r2c). WY keeps the
  depth, the brick side and the wall taper, now on [h0, 1]. The pipe-fall fade E rides WC.
  `y = yT − fall·Lb·E + Δy·WC`, `hy` as before on WY. WC = WY is v2 exactly, and the search starts there.
* **Floor.** `Yf = y − hy` falls wherever the centre falls and the depth grows. Its peak rate is held to ρ × its mean rate
  (1 % slack for the fall's fade), checked on the closed-form derivative and densely.
* **Top.** `Yt = y + hy` may fall to one lowest point and rise from there. It may give back ≤ 0.05 mm on either side, inner
  and outer, per section and in z-slices. It never goes above its higher end, so the ceiling clearance is that of the ends.
* **Unchanged.** C3, closed form, the same frame, corner rule and wall thickness, and the same constraints: a, b, rc and
  the area one-way, ≥ 4 mm inside, nothing past zF0, the exact outlet asymptotics.
* **b and the pitch.** One more thing matters: b ≈ hy/(Hd·y) grows with the pitch and shrinks when the centre levels out
  again. So the depth must still be growing while the centre's move ramps down, or b would dip. The shape checks (b grows,
  6th-order margins from h0) and a 1200-point scan of b′ and the floor's slope enforce it.
* **Search.** It starts from this cap's v2 design. The grid varies the centre's window end c1, the depth's delay hd and the
  centre's ramp split sc. Pattern search then runs over all the constants (d, r1x, r2x, sy, the corners' window for a
  contraction, hd, c1, sc, cw), at 24 and then 40 stations, with more effort where the v2 design's R/D < 0.8 or nothing straight-topped is feasible.
* **Objective.** The full loss: Idelchik bend with the separation-risk factor, friction, and the diffusion estimate (§7).
* **When the free top is used.** Only if it passes the same dense check and lowers that objective by ≥ 0.2 %. Otherwise
  the v2 design is built as without `topFree`, and a note says why.
* **Straightness first.** At each cap the free top is tried first. So where v2 had to relax ρ, the free top may meet the
  stricter cap instead, at a higher loss: pvc 0.25/16 (0.282 at ρ 1.6 against v2's 0.241 at 1.8), pvc 0.274/12, flex
  0.25/24–28 and 0.274/16.
* **Control.** `p.topFree = 'straight'` runs the same objective with the top held straight (a diagnostic).

### 6.3 Results
§3.2–§3.5. With circular corners the free top matters more than it did with superellipses: the corners' area rule ties the
depth (b) to the width (a), so with a straight top the centre's vertical move is tied to them too; freeing the top unties the
centre.

## 7. Diffusion estimate (both modes; an estimate)
* **Correlation.** Idelchik's diffuser expansion loss, `ζ_exp = φ(θ)·(1 − A_in/A_out)²` with
  `φ = 3.2·tan^1.25(θ)` (θ the half-angle; circular section, stated for total angles below 40°). The form is as implemented
  in [OpenModelica ThermofluidStream's conical diffuser](https://build.openmodelica.org/Documentation/ThermofluidStream.Processes.Pipes.BaseClasses.PressureLoss.Diffuser.dp_conicalDiffuserOverall_DP.html),
  after Idelchik's *Handbook of Hydraulic Resistance*. Friction is counted separately, as Idelchik does
  ([an Idelchik-based diffuser decomposition, AIDIC CET 74](https://www.aidic.it/cet/19/74/168.pdf)).
  * φ is capped at 1.2, Idelchik's wide-angle values a little above a sudden expansion.
  * The ~7° separation figure is a rule of thumb, and a recent study puts laminar onset nearer 5°
    ([St Thomas, flow separation in a diverging conical duct](https://researchonline.stthomas.edu/esploro/outputs/journalArticle/Flow-separation-in-a-diverging-conical/991015150934603691)).
    It is reported against, not built in.
* **Applied locally.** Over each stretch where the area grows (A_a its start),
  `dζ = φ(θ(s))·d[(1 − A_a/A(s))²]·(A1/A_a)²` slot dynamic pressures. It integrates to Idelchik's whole-diffuser value when θ
  is constant.
* **Which angle.** `diffusionLoss` uses the widest divergence of any inner wall from the centre-line tangent (the
  conservative reading). `diffusionLossCone` uses the equivalent cone's half-angle from dA/ds.
* **Results.**
  * DN150 and flex contract all the way: zero.
  * DN100 (8430 → 10573 mm², +25 %): 0.054 (wall reading) / 0.005 (cone reading) at the default 0.274 with the top straight,
    0.044 / 0.004 with it free; 0.03–0.05 over Lb 0.25–0.40 at gap 28, 13–17 % of DN100's total (whole grid: 0.03–0.07,
    4–26 %). The top and floor diverge from the centre line by up to 21–23° where the flow slows; the equivalent cone's
    half-angle is 4.6–4.9°.
* **Caveat.** The wall reading is the conservative one: in DN100 the top and floor diverge at 15–23°, well past 7°, while the
  brick and room sides converge, so the mean flow slows only as fast as the area grows (the cone reading). The truth is
  likely between the two. Any loss from the round-to-5:1 reshaping (secondary flows) is not in this estimate.
