# The black slot transition, v2: walls first

`model.js` defines `slotTransitionModel(p)`. It is a pure function of `(route, Lb, gap)` plus the fixed room data. It returns
a flow line, superellipse sections on it, a section frame and a wall thickness, with the same API as v1. `test.mjs` checks every case
independently on dense rings (`node test.mjs`; `--compare` adds v1 on the same cases). Units are metres, in world axes
(x towards the brick, y up, z along the run). The previous version is kept as `model.v1.js`, `DESIGN.v1.md` and `test.v1.mjs`.

**This revision** adds `p.topFree` (§6: the top wall may dip once and recover, everything else as v2) and a diffusion
loss estimate for both (§7), and sizes DN100's default slot to the pipe (50 × 200 sleeve). Without `topFree` the walls,
design, notes and every earlier metric are exactly v2's (checked bit for bit on 84 cases with explicit slots); the
metrics gain the diffusion and top-dip fields.

## 0. What changed

* **2 mm spigot walls (decided).** The outlet section defaults to a1 = 22.5, b1 = 117.5, n1 = 10, inside the 49 × 239 spigot
  outline. **The duct wall tapers to 2 mm at u = 1.** At the flange, the duct's outer ring is therefore exactly the spigot outline,
  and the outer surface runs straight through the flange collar into the sleeve.
* **DN100 slot (this revision).** For `route: 'pvc100'` the default slot is now the 50 × 200 sleeve's: a1 = 22.5, b1 = 97.5,
  centre y 2.493 (same top as before), 8,650 mm² against the DN100 bore's 8,430 (+2.6 %, so hardly a diffuser). pvc and
  flex keep the 50 × 240 slot (b1 = 117.5, y 2.473).
* **The user's rule.** Each of the four wall extremes (top, floor, brick side, room side) never gives back an extreme it has
  reached. This holds for the inner bore and the outer surface, per section and in z-slices. The walls are also kept as straight
  as the ends allow. v1 gave back 1–30 mm (v1's own excursion measure, below). v2 gives back 0 except the levelling dip of
  ≤ 0.044 mm (§2.3).

## 1. Formulation (all closed form; `v = (z − zT)/Lb`)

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
* **Exact a.** A section's x half-extent is then exactly `a·√(1−Tx²)`. So `a = hx/√(1−Tx²)` exactly, and the brick-side face of
  the bore is exactly the designed wall.
* **Coupling moves to b.** `b = (hy^m − (a|Wd·y|)^m)^{1/m} / (Hd·y)`, with m = n/(n−1). The coupling through the small Wd·y is
  0.1–0.6 %.
* **Why not v1's frame.** v1's frame (Wd horizontal) put a corner term `b|sinθ sinψ|` into the x-extent, up to 16 % of a near the
  slot. That made a derived from the walls wobble.
* **Roll.** The roll against parallel transport is 2.3–3.6° at the defaults (v1, same slot and gaps: 4.3–6.3°).

### 1.5 Shape: the corners square up with the section
The area factor `K(n)` runs from π at n = 2 to 3.943 at n = 10. Let `D = ln(hx·hy/Tz)`, which equals ln(a·b) less the small coupling.
* **Contraction** (pvc, flex): `ln K = ln π + c·(D0 − D)`, with `c = ΔlnK/(D0 − D1)` = 0.28 (pvc) or 0.35 (flex).
  * n follows the section's shrinking. The area `ln A = ln K + D` is monotone exactly when a·b is.
  * n stays near 2 for most of the run and squares up in the last third.
* **Expansion** (pvc100): `ln K = ln π + ∫₀ᵛ pos(−D′) dv + (ΔlnK − ∫₀¹ pos(−D′))·WX`.
  * K grows wherever a·b falls, so the area can only grow. This needs ∫pos(−D′) ≤ ΔlnK; otherwise ok:false.
  * pos is a C1 smooth positive part. The integral is a 128-cell Simpson table with Hermite interpolation; everything else is closed form.
* **Inversion.** n = K⁻¹ comes from a 160-node Hermite table of `q = 1/n` against ln K, plus one Newton step with the digamma function.

### 1.6 Wall thickness
* **Rule.** `outer = inner grown by t(u) on both semi-axes`, as the host expects.
* **Taper.** τ runs from the socket's outer to 2 mm on WY: the PVC socket's 6.5 mm thins to 2 mm along the run, flex 3 → 2 mm.
* **Exact outer pair.** t is chosen so that one outer pair is exactly inner ± τ:
  * the x pair, `t = τ/√(1−Tx²)`, when the top falls more than the brick side moves;
  * otherwise the y pair, t by Newton on the support function.
* **Ripple.** The other outer pair carries the section-tilt ripple, ≤ 0.02 mm at Lb ≥ 0.274, which is measured.
* **Why it must ride WY.** The taper must follow the brick/top schedule. The PVC outer brick wall falls 2.8 mm while the bore's
  brick wall rises 1.7 mm, so a faster taper would make one of them give back.
* **Cost.** PVC prints are heavier than v1 (host solid: DN150 784 cm³ vs 647, DN100 628 vs 533; flex 499 vs 576).

### 1.7 Design search and verification
**Design constants:** `y0`, `r1x`, `r2x` and the split of WY's ramps. WY's ramps fill their straightness cap.

**Objective:** v1's Idelchik bend loss with the separation-risk factor `1 + (1.25/(R/D))⁸`, weighted by the dynamic pressure.

**Constraints, checked on every trial design:**
* ≥ 4 mm inside every bend;
* nothing past zF0;
* the outer pair that is not exact gives back ≤ 0.02 mm;
* on the closed-form derivatives, at the stations and at check-only stations where the ramps start, with margins that vanish to
  sixth order at each schedule's start and at the outlet: a falls, b grows, and, for a contraction, a·b falls;
* the outlet asymptotics, exactly: `1 − W → c·ε⁵` per schedule, so a and a·b approach the slot from the right side.

**Search:**
1. a 24-point grid;
2. pattern search from the best two points at 24 stations, then 40 stations;
3. a 300-point random sample if nothing feasible was found.

**Verification:** the chosen design is built and checked densely. That means 400 stations, plus a 1200-point scan of the
derivatives. A failure feeds its locations back as check stations, and the search repeats. Only if nothing passes is the cap
relaxed (1.8, 2.0, 2.4). If nothing passes at any cap, the model returns `ok:false` with the reasons.

## 2. The rule as implemented

### 2.1 Monotone walls
* **Inner bore.** All four walls are monotone functions of v by construction, for any design.
* **Outer surface.** The exact pair is monotone by construction; the other pair is checked.
* **What the test measures.** test.mjs computes the give-back, in world coordinates, as the largest return after any extreme
  reached, in the direction the ends set. It does so for the inner and the outer surface:
  * per section, on 601 stations × 192-point rings;
  * in true z-slices of the swept surfaces (601 slices, phi-lines interpolated at each slice plane).
* **Results.**
  * Every ok:true case: ≤ 0.044 mm.
  * Lb ≥ 0.274: 0.000–0.010 mm, except the 0.041–0.044 mm levelling dip when the slot top is above the pipe top.
  * The floor never rises.

### 2.2 "As straight as possible"
**Measure.** Peak rate / mean rate of each wall over the run (1 = a perfectly straight wall), with a cap of ρ = 1.6. The cap is
binding on the floor, top and brick side, so their ramps fill 75 % of the run. The room side, which travels furthest
(60–125 mm), settles at 1.2–1.4 for the contractions, with a chord deviation of 8–12 % of its travel. For DN100 it
reaches the cap (1.6, 19 %): it must finish its narrowing early so the section's area can keep growing.

**Why 1.6.** It is the knee of the trade-off. The defaults (Lb 0.274; 50 × 240 slot on every route) give, as min R/D / bend ζ:

| route | ρ 1.4 | ρ 1.5 | **ρ 1.6** | ρ 1.8 | ρ 2.0 |
|---|---|---|---|---|---|
| pvc | 0.70 / 0.143 | 0.84 / 0.107 | **0.84 / 0.092** | 0.92 / 0.089 | 0.96 / 0.091 |
| pvc100 | 0.88 / 0.165 | 0.95 / 0.161 | **1.01 / 0.164** | 1.00 / 0.172 | 0.95 / 0.182 |
| flex | 0.73 / 0.158 | 0.85 / 0.121 | **0.92 / 0.105** | 1.02 / 0.105 | 1.06 / 0.100 |

* A tighter cap costs 20–50 % in bend loss.
* A looser one gains almost nothing, and the floor's chord deviation grows.
* `p.rhoMax` fixes the cap; with it set, no relaxation happens.
* The cap is relaxed automatically (1.8, then 2.0, then 2.4) only where nothing straighter is feasible:
  * flex at Lb 0.18 (gaps 40, 60) and 0.22 (gaps 12, 16);
  * pvc at 0.18/40 (to 2.0) and 0.22/16;
  * pvc100 at 0.18/40.

### 2.3 Refinements to the brief
1. **Inherited dip.** The 0.041–0.044 mm top-wall dip at the joint (§1.3) is the pipe's own fall. Any C1 joint to a falling pipe
   whose top must rise makes one; 6 mm of levelling is the compromise with the 1° bend.
2. **Section-tilt ripple.** Only one outer pair can be exact, because one wall thickness grows both semi-axes. The other pair
   carries a ripple of a few 0.01 mm, checked ≤ 0.05.
3. **Where the area constraint bites.** For a contraction, tilting the flow makes the normal section larger than the walls'
   world extents, by up to 1/cos 16° ≈ 4 %. So the room side must lead the floor (y0 > 0), or the area would rise for a moment.
   For the DN100 expansion, n must square up late (§1.5).
4. **Frame change.** The frame changed (§1.4). It is orthonormal, Hd = T × Wd and the ends are exact as before. The slot's long
   axis is parallel to the brick plane instead of in the flow's vertical plane, a roll of a few degrees.

## 3. Results (`node test.mjs --compare`; outlet at the post, zT = 3.078 − Lb)

### 3.1 Defaults (Lb = 0.274; gaps 16 / 28 / 12 mm)
| route (gap) | L | area in → out | min R/D (main bends) | inside | bend ζ | friction ζ | turning | inner give-back top/brick/room/floor | outer | wall travel top/brick/room/floor | peak rate room/floor | y0, ramps x / y | ms (warm) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| pvc (16) | 287.4 | 18530 → 10424 | **0.84** (0.84) | 44.9 | **0.092** | 0.025 | 51° | 0 / 0 / 0 / 0 | 0 | −13.7 / +1.7 / +110.3 / −95.1 | 1.22 / 1.60 | 0.023, 0.18/0.17, 0.32/0.40 | 15 |
| pvc100 (28), 50 × 200 slot | 281.7 | 8430 → 8650 | **1.33** (1.33) | 137.3 | **0.094** | 0.064 | 40° | 0 / 0 / 0 / 0 | 0 | −1.7 / +1.7 / +60.3 / −93.1 | 1.60 / 1.60 | 0.004, 0.23/0.52, 0.38/0.37 | 12 |
| flex (12) | 290.2 | 16061 → 10424 | **0.92** (0.92) | 56.1 | **0.105** | 0.033 | 52° | 0.041 / 0 / 0 / 0 | 0.041 | +7.6 / +27.0 / +125.0 / −84.4 | 1.37 / 1.60 | 0.020, 0.23/0.31, 0.42/0.30 | 7 |

Lengths are in mm and ζ in slot dynamic pressures. Give-back is measured densely, per section and in z-slices, inner and outer.
The flex 0.041 is the levelling dip. (With the old 50 × 240 slot DN100 was 8430 → 10424 mm², min R/D 1.01, bend ζ 0.164.)

### 3.2 Cost of the rule against v1 (same cases, same 2 mm-wall slot; ✗ = ok:false)
These tables were made before DN100's slot was sized to the pipe: every route here has the 50 × 240 slot. The current DN100
v2 figures (50 × 200 slot) are in `node test.mjs` and, at the default gap, in §6.2.

**min R/D, v1 → v2**

| route | Lb | gap 12 | gap 16 | gap 24 | gap 28 | gap 40 | gap 60 |
|---|---|---|---|---|---|---|---|
| pvc | 0.18 | ✗ (0.55) → ✗ | 0.55 → ✗ | 0.62 → ✗ | 0.66 → ✗ | 0.82 → 0.57 | 1.10 → 0.70 |
| pvc | 0.22 | 0.74 → ✗ | 0.78 → 0.57 | 0.89 → 0.57 | 0.94 → 0.58 | 1.12 → 0.79 | 1.34 → 1.01 |
| pvc | 0.274 | 1.07 → 0.87 | 1.13 → 0.84 | 1.23 → 0.92 | 1.28 → 0.95 | 1.41 → 1.30 | 1.59 → 1.36 |
| pvc | 0.3 | 1.23 → 1.05 | 1.28 → 1.00 | 1.37 → 1.16 | 1.42 → 1.16 | 1.55 → 1.37 | 1.77 → 1.67 |
| pvc | 0.4 | 1.85 → 1.88 | 1.92 → 2.00 | 2.07 → 2.22 | 2.15 → 2.28 | 2.43 → 1.68* | 2.98 → 1.68* |
| pvc100 | 0.18 | ✗ (0.53) → ✗ | ✗ (0.55) → ✗ | 0.60 → ✗ | 0.63 → ✗ | 0.74 → 0.54 | 1.06 → 0.77 |
| pvc100 | 0.22 | 0.75 → ✗ | 0.78 → ✗ | 0.84 → 0.64 | 0.88 → 0.59 | 1.02 → 0.79 | 1.35 → 1.12 |
| pvc100 | 0.274 | 1.05 → 0.84 | 1.09 → 0.88 | 1.17 → 0.94 | 1.21 → 1.01 | 1.34 → 1.20 | 1.67 → 1.73 |
| pvc100 | 0.3 | 1.19 → 1.00 | 1.22 → 1.05 | 1.30 → 1.13 | 1.34 → 1.17 | 1.47 → 1.38 | 1.87 → 2.02 |
| pvc100 | 0.4 | 1.62 → 1.69 | 1.66 → 1.77 | 1.77 → 1.78 | 1.83 → 1.87 | 2.12 → 2.15 | 3.07 → 2.49 |
| flex | 0.18 | 0.69 → ✗ | 0.73 → ✗ | 0.83 → ✗ | 0.89 → ✗ | 0.94 → 0.62 | 0.95 → 0.58 |
| flex | 0.22 | 0.97 → 0.58 | 1.02 → 0.61 | 1.14 → 0.64 | 1.19 → 0.68 | 1.26 → 0.81 | 1.25 → 0.80 |
| flex | 0.274 | 1.31 → 0.92 | 1.35 → 1.00 | 1.41 → 1.06 | 1.43 → 1.09 | 1.50 → 1.26 | 1.47 → 1.27 |
| flex | 0.3 | 1.43 → 1.13 | 1.46 → 1.23 | 1.52 → 1.35 | 1.55 → 1.38 | 1.63 → 1.47 | 1.59 → 1.52 |
| flex | 0.4 | 2.11 → 1.77 | 2.17 → 1.80* | 2.30 → 1.80* | 2.36 → 1.80* | 2.56 → 1.80* | 2.51 → 1.80* |

\* The 1° levelling bend at the joint sets these. The main bends there are 1.9–2.6 (pvc 2.14 / 2.56; flex 1.91 / 1.90 / 1.96 / 2.06 / 2.08).

**bend loss ζ, v1 → v2**

| route | Lb | gap 12 | gap 16 | gap 24 | gap 28 | gap 40 | gap 60 |
|---|---|---|---|---|---|---|---|
| pvc | 0.18 | ✗ (0.490) → ✗ | 0.423 → ✗ | 0.311 → ✗ | 0.266 → ✗ | 0.172 → 0.313 | 0.114 → 0.132 |
| pvc | 0.22 | 0.202 → ✗ | 0.181 → 0.306 | 0.150 → 0.257 | 0.139 → 0.255 | 0.109 → 0.123 | 0.072 → 0.066 |
| pvc | 0.274 | 0.110 → 0.108 | 0.102 → 0.092 | 0.086 → 0.080 | 0.079 → 0.073 | 0.064 → 0.061 | 0.045 → 0.043 |
| pvc | 0.3 | 0.085 → 0.075 | 0.079 → 0.070 | 0.069 → 0.065 | 0.065 → 0.060 | 0.053 → 0.050 | 0.038 → 0.035 |
| pvc | 0.4 | 0.048 → 0.044 | 0.045 → 0.041 | 0.040 → 0.036 | 0.038 → 0.034 | 0.031 → 0.029 | 0.022 → 0.020 |
| pvc100 | 0.18 | ✗ (1.234) → ✗ | ✗ (1.090) → ✗ | 0.839 → ✗ | 0.732 → ✗ | 0.464 → 0.634 | 0.211 → 0.211 |
| pvc100 | 0.22 | 0.485 → ✗ | 0.436 → ✗ | 0.348 → 0.428 | 0.311 → 0.391 | 0.230 → 0.232 | 0.133 → 0.123 |
| pvc100 | 0.274 | 0.242 → 0.220 | 0.228 → 0.201 | 0.200 → 0.170 | 0.184 → 0.164 | 0.139 → 0.132 | 0.083 → 0.083 |
| pvc100 | 0.3 | 0.200 → 0.173 | 0.186 → 0.163 | 0.160 → 0.140 | 0.147 → 0.136 | 0.114 → 0.112 | 0.070 → 0.071 |
| pvc100 | 0.4 | 0.107 → 0.100 | 0.101 → 0.094 | 0.088 → 0.082 | 0.082 → 0.076 | 0.065 → 0.067 | 0.041 → 0.043 |
| flex | 0.18 | 0.311 → ✗ | 0.275 → ✗ | 0.221 → ✗ | 0.203 → ✗ | 0.174 → 0.252 | 0.185 → 0.302 |
| flex | 0.22 | 0.174 → 0.333 | 0.164 → 0.285 | 0.147 → 0.222 | 0.139 → 0.182 | 0.118 → 0.117 | 0.125 → 0.121 |
| flex | 0.274 | 0.107 → 0.105 | 0.101 → 0.098 | 0.090 → 0.086 | 0.086 → 0.082 | 0.073 → 0.071 | 0.076 → 0.071 |
| flex | 0.3 | 0.087 → 0.087 | 0.083 → 0.083 | 0.075 → 0.073 | 0.071 → 0.069 | 0.061 → 0.059 | 0.062 → 0.058 |
| flex | 0.4 | 0.051 → 0.047 | 0.049 → 0.044 | 0.044 → 0.040 | 0.042 → 0.038 | 0.037 → 0.033 | 0.036 → 0.031 |

**friction loss ζ, v1 → v2**

| route | Lb | gap 12 | gap 16 | gap 24 | gap 28 | gap 40 | gap 60 |
|---|---|---|---|---|---|---|---|
| pvc | 0.18 | ✗ (0.025) → ✗ | 0.025 → ✗ | 0.025 → ✗ | 0.025 → ✗ | 0.024 → 0.019 | 0.024 → 0.017 |
| pvc | 0.22 | 0.030 → ✗ | 0.029 → 0.024 | 0.029 → 0.024 | 0.029 → 0.023 | 0.029 → 0.024 | 0.028 → 0.020 |
| pvc | 0.274 | 0.036 → 0.031 | 0.035 → 0.025 | 0.035 → 0.023 | 0.035 → 0.026 | 0.035 → 0.028 | 0.035 → 0.025 |
| pvc | 0.3 | 0.038 → 0.030 | 0.038 → 0.027 | 0.038 → 0.025 | 0.038 → 0.027 | 0.038 → 0.028 | 0.038 → 0.029 |
| pvc | 0.4 | 0.050 → 0.038 | 0.050 → 0.039 | 0.050 → 0.039 | 0.050 → 0.039 | 0.050 → 0.040 | 0.050 → 0.040 |
| pvc100 | 0.18 | ✗ (0.054) → ✗ | ✗ (0.054) → ✗ | 0.053 → ✗ | 0.052 → ✗ | 0.051 → 0.047 | 0.049 → 0.044 |
| pvc100 | 0.22 | 0.064 → ✗ | 0.063 → ✗ | 0.062 → 0.057 | 0.062 → 0.057 | 0.061 → 0.055 | 0.059 → 0.053 |
| pvc100 | 0.274 | 0.077 → 0.070 | 0.076 → 0.069 | 0.075 → 0.069 | 0.075 → 0.068 | 0.074 → 0.067 | 0.073 → 0.066 |
| pvc100 | 0.3 | 0.083 → 0.075 | 0.083 → 0.075 | 0.082 → 0.074 | 0.082 → 0.074 | 0.081 → 0.073 | 0.080 → 0.072 |
| pvc100 | 0.4 | 0.108 → 0.098 | 0.108 → 0.098 | 0.107 → 0.098 | 0.107 → 0.098 | 0.106 → 0.097 | 0.105 → 0.096 |
| flex | 0.18 | 0.028 → ✗ | 0.028 → ✗ | 0.028 → ✗ | 0.028 → ✗ | 0.028 → 0.020 | 0.028 → 0.020 |
| flex | 0.22 | 0.033 → 0.028 | 0.033 → 0.027 | 0.033 → 0.026 | 0.033 → 0.026 | 0.033 → 0.025 | 0.033 → 0.025 |
| flex | 0.274 | 0.040 → 0.033 | 0.039 → 0.033 | 0.039 → 0.031 | 0.039 → 0.031 | 0.039 → 0.030 | 0.039 → 0.030 |
| flex | 0.3 | 0.043 → 0.037 | 0.043 → 0.036 | 0.043 → 0.034 | 0.043 → 0.033 | 0.042 → 0.030 | 0.042 → 0.032 |
| flex | 0.4 | 0.056 → 0.043 | 0.056 → 0.042 | 0.056 → 0.042 | 0.056 → 0.042 | 0.056 → 0.042 | 0.056 → 0.042 |

**Averages over the cases both versions solve**

| Lb | n | min R/D v1 → v2 | bend ζ v1 → v2 | friction v1 → v2 |
|---|---|---|---|---|
| 0.18 | 6 | 0.93 → 0.63 | 0.220 → 0.307 | 0.034 → 0.028 |
| 0.22 | 15 | 1.07 → 0.72 | 0.169 → 0.229 | 0.039 → 0.033 |
| 0.274 | 18 | 1.32 → 1.08 | 0.116 → **0.108** | 0.050 → 0.042 |
| 0.30 | 18 | 1.46 → 1.29 | 0.095 → **0.088** | 0.054 → 0.045 |
| 0.40 | 18 | 2.19 → 1.90 | 0.054 → **0.050** | 0.071 → 0.060 |

**What the rule costs**

* **Feasibility.** 75 of 90 cases are feasible (v1: 87 with the same slot).
* **Bend radius.** min R/D is lower by 0.2–0.35 almost everywhere (≥ 1.2 at Lb ≥ 0.3 for flex, ≥ 1.0 for PVC).
  The bends now sit at the ends of straight walls instead of being spread along a wandering line.
* **Bend loss at Lb ≥ 0.274.** It is *lower* than v1's in almost every case. Turning is less and the
  Idelchik loss scales as turning × (R/D)^−½. Total turning at the defaults is 51 / 48 / 52° against v1's 65 / 59 / 66°.
* **Bend loss at Lb ≤ 0.22.** It is 20–90 % higher.
* **Friction.** It is 10–30 % lower everywhere: the section stays large for longer.
* **Wall give-back.** v1's own measure (excursion beyond the range of the ends) was up to 30 mm (top) and 21 mm (brick side).
  v2's is 0 (§2.1).
* **Print volume.** PVC prints are ~20 % heavier (§1.6).

### 3.3 Where the feasible region ends
Everything at Lb ≥ 0.274 is feasible. Beyond that, `ok:false` comes with a reason in every case, and the dense test agrees with
each verdict.
* **Lb = 0.18 at gaps ≤ 28 mm.** The inside of a bend goes to −2 … −23 mm (sections would fold). Even at ρ = 3 with 2000 random
  designs there is none: an 85–135 mm floor drop plus a 30–125 mm side-step does not fit in 180 mm with walls that never turn back.
* **Lb = 0.22 at gap 12 (pvc, pvc100) and gap 16 (pvc100).** The walls fit, but n or b cannot stay monotone: the floor's drop has
  to be too steep at both ends.

In short: monotone straight-walled designs need **Lb ≥ 0.22** for flex and for PVC at gaps ≥ 16 mm (pvc100 ≥ 24), and
**Lb ≥ 0.274** for everything. **Gaps ≥ 40 mm work down to Lb = 0.18** on all routes. With zT fixed at 2.804, only Lb ≤ 0.274 fits
(zF0 ≤ 3.078), as in v1.

## 4. Integration notes
* **Calling.** Concatenate `model.js`. It defines only `bs_*` helpers (functions and five `const` tables) and
  `slotTransitionModel`. It runs in a bare vm context and alongside `agents/white/model.js`, and the host's own
  `prints.js → transitionSolid` sweeps it into a watertight solid (0 bad edges). The call is unchanged:
  `slotTransitionModel({ W, H, zv, zT, route, Lb, gap, fall, slot })`.
* **Defaults.** With p.slot absent: a 0.0225, n 10, and b 0.1175 at y 2.473 (pvc, flex) or b 0.0975 at y 2.493 (pvc100).
  Missing fields of a partial p.slot come from the route's default. Route gaps: 16 / 28 / 12 mm.
* **Optional parameters:**
  * `rhoMax` (straightness cap, default 1.6; when given, it is not relaxed);
  * `t` (wall at the flange, default 0.002);
  * `fadeLen` (default 0.006);
  * `rdTarget`;
  * `zMax`;
  * `outerExact` (`'x'` / `'y'`);
  * `design: {d, r1x, r2x, r1y, r2y}` (fix the constants and skip the search; a returned top-free design, with `tf`, `sy`,
    `hd`, `c1`, `sc`, `rc`, can be passed back the same way);
  * `thorough` (random-sample count for the fallback);
  * `topFree` (§6; `'straight'` is a diagnostic: the top-free search with the top held straight).
* **Return shape** is as v1: `{ ok, why, L, at, wall, ring, vOfU, uOfV, metrics, rows, design, notes }`, plus `wallsV(v)` and `buildMs`.
  * `at(u)` returns `{C, T, Wd, Hd, a, b, n, K, v, m, t, lnK, u, s}`.
  * `ring(u, N, outer, phase)` uses v1's phase convention: `Math.PI/2` starts at the top.
  * u is the arc-length fraction.
* **Ends are exact.** At u = 1 the inner section is a1 × b1, n1 on [1,0,0]/[0,1,0], and wall(1) = 2 mm, so the outer ring is the
  49 × 239 spigot outline, inside the 66 × 260 flange. At u = 0 the outer radius is r + 3.3 mm (PVC; flex r0 + 3 mm).
* **New metrics:**
  * `outerWallExcursion_mm`, `wallTravel_mm`, `wallLinearity` (travel, peak rate, chord deviation per wall);
  * `wallThickness_mm`;
  * `minRoverDMainBends`;
  * `design.rhoUsed`, `design.outerExactX`, `design.lambda`.
  * `wallExcursion_mm` is now the give-back (stricter than v1's out-of-range excursion). For a top-free design its `top`
    is the dip (the host's "Walls that dip then recover: top N mm" line shows it when > 1 mm).
  * This revision, both modes: `diffusionLoss` (§7, wall angle), `diffusionLossCone` (equivalent cone), `totalLoss`
    (bend + friction + diffusion), `slowingFlowFraction`, `maxDivergenceSlowingDeg {top, floor, brickSide, roomSide,
    equivalentCone}` (null where the flow never slows), `maxTopDivergenceDeg`, `topDip_mm {inner, outer}`,
    `topSingleExcursion_mm` (give-back beyond one dip), `topFree` (whether the returned design has a free top).
  * With `topFree`: `design.tf` and its constants (`c0, c1, r1c, r2c, hd`), `design.topFreeAsked`, and `design.tfInfo
    {lossV2Design, lossTopFree, topFreeDesignPassed, used, failed}`.
* **Host loss line.** It shows bend + friction. `metrics.totalLoss` adds the diffusion estimate (0 for DN150 and flex,
  ~0.0003 for DN100). The host's "Tightest bend" measures the section depth as an ellipse (√(w²+h²) in the bend plane), so
  for squared-up sections it reads higher than `minRoverD`, which uses the superellipse's true extent (DN100 default: 1.42
  against 1.33).
* **Host minimum-length scan** (when ok:false): each ok:false call costs 80–210 ms, or up to ~350 ms with `topFree`, since
  every straightness cap is tried. With `topFree` the scan finds shorter lengths (pvc 0.20 at gap 16, flex 0.18 at gap 12).
* **Host tooltip.** The text says "3 mm walls". The duct wall now tapers 6.5 → 2 mm (PVC) or 3 → 2 mm (flex) and is flush with the
  spigot at the flange. The host needs no code change.
* **Performance (Node 22):**
  * warm: median 10 ms, 90 % ≤ 18 ms over the feasible cases;
  * defaults: 15 / 10 / 7 ms;
  * hard short-run cases with retries: up to 50 ms; ok:false cases 80–210 ms, since every cap is tried;
  * first call in a fresh page: ~70–100 ms (JIT);
  * `topFree` (§6.5): warm median 14 ms, Lb ≥ 0.25 median 12 ms, defaults ≤ 15 ms; short runs up to ~150 ms; ok:false up to ~350 ms;
  * `at(u)` ≈ 2.3 µs, a 128-point ring ≈ 40 µs.
* **Views.** `views/` re-plots plan and side views and profiles: `node views/dump.mjs && python3 views/plot.py`. It writes
  `views.png` (v2) and `views_topfree.png` (side views and b, R/D profiles, v2 against top-free, at the defaults).

## 5. Tests (`node test.mjs [--compare] [--quick] [--random N] [--case route,Lb,gap[,free]]`)
The test covers 252 models: 3 routes × Lb {0.18, 0.20, 0.22, 0.25, 0.274, 0.30, 0.40} × gaps {12, 16, 24, 28, 40, 60}, each
as v2 and with `topFree`. Slots: 50 × 240 for pvc and flex, 50 × 200 for pvc100. Every ok:true design is checked
independently:
* exact ends (C, T, frame, a, b, n, socket radius, 2 mm at the flange, outer ring inside the route's flange outline);
* closed form against numeric derivatives (T to 1e-7, K to 1e-4 relative; Richardson central differences, normalised by the numeric speed);
* zero end curvature, and curvature continuity by refinement;
* orthonormal frame with Hd = T × Wd and Hd·x̂ = 0;
* u = arc length;
* consecutive sections never cross;
* polygon area within 1 % of K·a·b;
* a, b, n and the area monotone;
* the floor never rises; the floor, brick and room sides within the straightness cap (2 % for sampling, rates over 12 stations);
* clearances: brick, ceiling, zF0;
* ≥ 4 mm inside every bend from the rings;
* the give-back of all eight walls ≤ 0.05 mm, per section and in z-slices; for a top-free design the top (inner and outer) is
  allowed one dip instead: ≤ 0.05 mm back on either side of its lowest point. A straight-top design must not dip > 0.05 mm.
* z-slices take every crossing of every phi-line. (Where n squares up in a strongly yawed section a phi-line, a parameter
  line, can step back in z; there a slice's extreme can sit between two phi-lines, so it is found by a local search on the
  model's surface. Without this, flex 0.18 read a false 0.9 mm give-back.)

Every ok:false verdict must also fail the dense check. `--random N` runs N off-grid cases (random route, Lb in [0.18, 0.40],
gap in [12, 60] mm; every other one top-free) through the same checks: 30 gave 29 ok:true, all passing, and 1 ok:false
confirmed. The exit code is 0 only if all of this holds and the defaults are feasible. Result: 224 of 252 ok:true, all pass;
all 28 ok:false confirmed. The full run takes about 2.7 min. `--case` prints one case's dense check in detail.


## 6. Top free (`p.topFree`)

### 6.1 Why the top, and only the top
In v2 the top and the floor are both straight, so their midpoint (the centre's height) and their half-difference (the
section's depth) move on one schedule. The centre must drop 54 / 47 / 38 mm (pvc / pvc100 / flex) while the depth grows from
the bore's radius to the slot's half-height (77 → 117.5, 52 → 97.5, 72 → 117.5 mm). So the vertical S-bend's second bend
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
* **Unchanged.** C3, closed form, the same frame, shape rule and wall thickness, and the same constraints: a, b, n and area
  monotone, ≥ 4 mm inside, nothing past zF0, the exact outlet asymptotics.
* **b and the pitch.** One more thing matters: b = hy/(Hd·y) grows with the pitch and shrinks when the centre levels out
  again. So the depth must still be growing while the centre's move ramps down, or b would dip. The shape checks (b grows,
  6th-order margins from h0) and a 1200-point scan of b′ and the floor's slope enforce it.
* **Search.** It starts from this cap's v2 design. The grid varies the centre's window end c1, the depth's delay hd and the
  centre's ramp split sc. Pattern search then runs over all eight constants (d, r1x, r2x, sy, hd, c1, sc, rc), at 24 and
  then 40 stations, with more effort where the v2 design's R/D < 0.8 or nothing straight-topped is feasible.
* **Objective.** The full loss: Idelchik bend with the separation-risk factor, friction, and the diffusion estimate (§7).
* **When the free top is used.** Only if it passes the same dense check and lowers that objective by ≥ 0.2 %. Otherwise
  the v2 design is built as without `topFree`, and a note says why.
* **Straightness first.** At each cap the free top is tried first. So where v2 had to relax ρ, the free top may meet the
  stricter cap instead (e.g. pvc 0.20 / gap 40: ρ 1.6 at total 0.268, where v2 needs ρ 1.8 for 0.200).
* **Control.** `p.topFree = 'straight'` runs the same objective with the top held straight. At the defaults it
  reproduces v2 within 1 %, so the gains below come from the free top, not from the changed objective.

### 6.3 v2 against top-free at the default gaps
ζ in slot dynamic pressures. Bend is Idelchik's, friction 0.02·P/4A, diffusion is §7, total is their sum. "dip" is how far
the inner top goes below the lower of its two ends. "div." is the top wall's largest divergence from the centre-line
tangent where the flow slows (dA/ds > 0); "–" means the flow never slows. ✗ = ok:false.

| route (gap) | Lb | v2: R/D / bend / fric / diff / **total** | top-free: R/D / bend / fric / diff / **total** | dip mm | div. v2 / free | change |
|---|---|---|---|---|---|---|
| pvc (16) | 0.18 | ✗ | ✗ (top kept straight) | – | – | both ✗ |
| pvc (16) | 0.20 | ✗ (0.53) | 0.59 / 0.259 / 0.018 / 0 / **0.277** | 12.4 | – | now feasible |
| pvc (16) | 0.22 | 0.57 / 0.306 / 0.024 / 0 / **0.330** | 0.65 / 0.189 / 0.023 / 0 / **0.212** | 7.4 | – / – | −36 % |
| pvc (16) | 0.25 | 0.69 / 0.172 / 0.028 / 0 / **0.201** | 0.78 / 0.141 / 0.028 / 0 / **0.169** | 0.1 | – / – | −16 % |
| pvc (16) | 0.274 | 0.84 / 0.092 / 0.025 / 0 / **0.118** | 0.97 / 0.082 / 0.028 / 0 / **0.110** | 5.0 | – / – | −6 % |
| pvc (16) | 0.30 | 1.00 / 0.070 / 0.027 / 0 / **0.098** | 1.15 / 0.072 / 0.025 / 0 / **0.097** | 2.2 | – / – | −1 % |
| pvc (16) | 0.40 | 2.00 / 0.041 / 0.039 / 0 / **0.080** | 1.95 / 0.041 / 0.036 / 0 / **0.077** | 0.0 | – / – | −4 % |
| pvc100 (28) | 0.18 | ✗ | ✗ (top kept straight) | – | – | both ✗ |
| pvc100 (28) | 0.20 | 0.67 / 0.246 / 0.048 / 0.0005 / **0.294** | 0.82 / 0.179 / 0.048 / 0.0003 / **0.228** | 6.9 | 20.1 / 20.7° | −23 % |
| pvc100 (28) | 0.22 | 0.86 / 0.156 / 0.052 / 0.0005 / **0.209** | 1.07 / 0.134 / 0.052 / 0.0003 / **0.186** | 8.4 | 18.4 / 18.9° | −11 % |
| pvc100 (28) | 0.25 | 1.13 / 0.112 / 0.059 / 0.0004 / **0.171** | 1.31 / 0.108 / 0.058 / 0.0003 / **0.167** | 3.0 | 16.3 / 16.4° | −3 % |
| pvc100 (28) | 0.274 | 1.33 / 0.094 / 0.064 / 0.0003 / **0.158** | 1.60 / 0.089 / 0.063 / 0.0003 / **0.153** | 2.5 | 14.9 / 15.0° | −3 % |
| pvc100 (28) | 0.30 | 1.70 / 0.080 / 0.070 / 0.0003 / **0.150** | 1.80 / 0.073 / 0.069 / 0.0003 / **0.143** | 2.8 | 13.7 / 13.7° | −5 % |
| pvc100 (28) | 0.40 | 2.41 / 0.043 / 0.090 / 0.0002 / **0.133** | 2.67 / 0.040 / 0.090 / 0.0002 / **0.130** | 2.5 | 10.3 / 10.4° | −3 % |
| flex (12) | 0.18 | ✗ (0.37) | 0.60 / 0.365 / 0.019 / 0 / **0.384** | 9.7 | – | now feasible |
| flex (12) | 0.20 | ✗ (0.54) | 0.58 / 0.346 / 0.023 / 0 / **0.368** | 5.5 | – | now feasible |
| flex (12) | 0.22 | 0.58 / 0.333 / 0.028 / 0 / **0.360** | 0.64 / 0.236 / 0.026 / 0 / **0.262** | 3.4 | – / – | −27 % |
| flex (12) | 0.25 | 0.73 / 0.177 / 0.031 / 0 / **0.207** | 0.95 / 0.114 / 0.028 / 0 / **0.141** | 7.9 | – / – | −32 % |
| flex (12) | 0.274 | 0.92 / 0.105 / 0.033 / 0 / **0.138** | 1.01 / 0.095 / 0.032 / 0 / **0.127** | 4.4 | – / – | −8 % |
| flex (12) | 0.30 | 1.13 / 0.087 / 0.037 / 0 / **0.123** | 1.21 / 0.085 / 0.036 / 0 / **0.122** | 0.0 | – / – | −1 % |
| flex (12) | 0.40 | 1.77 / 0.047 / 0.043 / 0 / **0.090** | 1.73 / 0.046 / 0.043 / 0 / **0.088** | 0.1 | – / – | −2 % |

* **Divergence anywhere.** The top's largest divergence anywhere along the run is the same for both, to within 2°: at
  0.274, 13.1 / 13.5° (pvc), 14.9 / 15.0° (pvc100), 15.2 / 15.3° (flex).
* **What the dip is.** At pvc 0.25 and flex 0.30 the dip is ~0: there the top is curved but monotone. It falls early and
  then holds; "free" need not mean "dips".
* **The dip is weakly determined.** Dips of 2–8 mm give losses within ~1 % of each other, so the dip depth varies from case
  to case. The loss does not.

### 6.4 Recommendation
* **pvc (DN150, gap 16).**
  * **Free the top for Lb ≤ 0.274.** It costs −36 % at 0.22 and −16 % at 0.25, and makes 0.20 feasible. At the default 0.274
    it gains −6 %, with min R/D 0.84 → 0.97 and a 5 mm dip.
  * **At Lb ≥ 0.30 it is a wash** (−1 to −4 %).
* **pvc100 (DN100, gap 28, now the default route).**
  * **A small, steady gain:** −3 to −5 % at Lb ≥ 0.25, −11 % at 0.22, −23 % at 0.20. The R/D rises markedly (1.33 → 1.60
    at 0.274) for a 2–3 mm dip.
  * **Diffusion does not decide it.** It is ~0.0003 either way: the area grows only 2.6 %, and freeing the top does not
    steepen the walls' divergence.
  * **Worth having,** but no longer for loss: it buys bend radius.
* **flex (gap 12).**
  * **The largest gains:** −27 to −32 % at 0.22–0.25, −8 % at 0.274. It makes 0.18 and 0.20 feasible.
  * **At Lb ≥ 0.30, −1 to −2 %.**
* **Overall.** Over the 107 grid cases both solve, the total loss changes by −6 % on average. None is worse by more than
  0.5 %, except pvc 0.20 / 40, where the free top meets the stricter straightness cap (§6.2). Ten more cases become feasible
  (pvc 0.18–0.22 at small gaps, flex 0.18–0.20), and none is lost. It helps most where the run is short: below ~0.28 m on
  DN150 and flex. If the user likes the curve, there is a real reason to keep it on the top and nowhere else.

### 6.5 Other gaps, cost
* **Other gaps** (`node test.mjs`, "total loss, v2 > top-free" table). The answer holds for gaps 12–28 on every route.
  * At gaps 40–60 the slot top sits above the pipe top, so the top has to rise anyway, and the free top gains ≤ ~5 % (often
    0–2 %). At pvc 0.20 / 40, the stricter cap it meets costs 34 % (§6.2).
  * pvc100 keeps the top straight at 0.20 / 24 and 0.22 / 16–24: nothing better passed there.
* **Time.** The free top is searched after a coarse v2 search, and the v2 design is finished only if the free top loses.
  * Warm, Node 22: median 14 ms (v2 12); Lb ≥ 0.25 median 12 ms (v2 10); defaults 9–15 ms (v2 9–17).
  * Short runs, where the search widens, take up to ~150 ms; ok:false takes up to ~350 ms, since both searches run at every
    cap.
* **Host solid.** The host's `transitionSolid` is watertight for all six defaults (0 bad edges). Volumes, v2 → top-free:
  pvc 801 → 862 cm³ (the thick socket wall tapers on the later depth schedule), pvc100 592 → 593, flex 515 → 519.
* **Views.** `views/views_topfree.png`.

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
  * DN100 with its 50 × 200 slot: 0.0002–0.0005, and the cone reading ~0. That is < 0.5 % of the total, for v2 and top-free
    alike.
  * The old 50 × 240 DN100 slot (8430 → 10424 mm²) would have given 0.045 (wall) / 0.006 (cone) at 0.274, ~16 % of its total.
    So the diffusion term did matter before the slot was sized to the pipe. Even then the free top lowered it (0.041).
* **Caveat.** In DN100 the top and floor diverge from the centre line by 14–21°, well past 7°, but the brick and room sides
  converge at a similar rate. The mean flow hardly slows, so a 1-D correlation charges almost nothing. Any loss from the
  round-to-4.3:1 reshaping (secondary flows) is not in this estimate; it is the same for v2 and top-free (same divergence,
  §6.3).
