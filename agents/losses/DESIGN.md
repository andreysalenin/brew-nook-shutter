# Exhaust loss budget: where the pressure goes

`model.js` defines `exhaustLossModel(p)`, `exhaustLossDensity(result, seg, u)` and `exhaustLossSegments(prints)`. It is plain
JavaScript with every helper prefixed `xl_`: no imports or exports, no DOM, no THREE.

It applies **one set of standard correlations to every part of the run**, mostly Idelchik's, so the parts can be compared
fairly:
* **Distributed along each printed piece's own flow line:** friction, bends and shape change. The duct models' `at(u)` gives the geometry.
* **Concentrated items, as lumps:** the mesh, the exit, and any area step.

`test.mjs` (`node test.mjs`, exit code 0 only if all 184 checks pass) does three things:
* rebuilds the planner's three routes exactly as `buildExhaust` does, and pins them against geometry captured from the running page;
* checks the model against hand calculations;
* prints every table below.

Units are SI throughout. The flow rate is Q = 25 L/s, with ρ = 1.2 kg/m³ and ν = 1.5·10⁻⁵ m²/s.

## 1. API

```js
exhaustLossModel({ Q, rho, nu, meshOpen, meshWire, exitAlpha, reCorr, ductSteps, refSeg, segments: [
  { kind: 'duct',  name, L, at, rough, group },            // a printed duct: a model's L and at(u)
  { kind: 'pipe',  name, L, D, rough, flex, compression },  // straight round pipe; flex: corrugated insulated flex
  { kind: 'prism', name, L, a, b, n, rough },               // straight constant superellipse (half-axes a, b)
  { kind: 'screen', name, a, b, n, open, wire },            // insect mesh across that section
  { kind: 'exit',  name, a, b, n, alpha },                  // free discharge
]})
→ { ok, why, Q, qRef: { seg, V, Pa }, total: { Pa, K, by },
    parts:  [{ name, kind, group, Pa, K, by: { friction, bend, shape, screen, exit }, …details }],   // one per segment
    groups: [{ name, Pa, K, by, segs }],          // parts merged by `group` (default: name), in flow order
    stations: [{ seg, u, s, sCum, v, PaPerM, by: { friction, bend, shape }, cumPa, cumPaAll, Re, Dh, A, f, RD, kRe, q }],
    lumps:  [{ seg, name, kind, sCum, Pa, K, … }],
    bends:  [{ seg, name, uStart, uEnd, deg, A1, scale, minRD, uMinRD, Pa, K }],
    segRange, segByName, notes, assumptions, buildMs }
```

**Totals and K.**
* `K` everywhere is referred to the dynamic pressure in the pipe segment (the longest `pipe`, or `refSeg`), so every K adds to
  `total.K`.
* `cumPa` is the distributed loss so far. The last station's `cumPa` plus all the lumps equals the total, exactly.
* `cumPaAll` also counts the lumps upstream of the station.

**Stations.**
* A printed duct gets 257 stations by default: every node of 128 Simpson intervals, at u = j/256.
* A pipe or prism gets 5.

**Defaults.** Unspecified `rough` falls back by kind:
* printed duct or prism: 0.10 mm;
* pipe: 0.0015 mm;
* flex pipe: 1.0 mm.

**Helpers.**
* `exhaustLossDensity(result, seg, u)` linearly interpolates `PaPerM`, its `by` split, `v` and `cumPa` at any u of a segment.
  It returns null for a lump segment.
* `exhaustLossSegments(exhaustPrints)` builds the planner's run (§4) from what `buildExhaust` already keeps:
  * the two models in `shoe.flow.summary.model` and `transition.flow.summary.model`;
  * `geo`;
  * the cap in `cowl.cap`.

  It returns `ok:false` if the black piece fell back to the built-in sweep (no `at(u)`).

**Invalid input.** It returns `ok:false` with a reason: no segments, unknown kind, missing geometry, `meshOpen` outside 0.05–1, or
non-positive Q, ρ or ν.

## 2. Correlations

Each mechanism is evaluated on the local hydraulic diameter Dh = 4A/P and the local mean velocity V = Q/A, at q = ½ρV²:
* A = K(n)·a·b, with K(n) = 4Γ(1+1/n)²/Γ(1+2/n);
* P is from Ramanujan's formula for ellipses, or from 16 chords per quadrant for n ≠ 2 (< 0.05 % error; it only enters Dh).

### 2.1 Friction: Darcy–Weisbach with Colebrook–White
* **Law.** `dp/ds = f/Dh · q`, with `1/√f = −2 log₁₀(ε/3.7Dh + 2.51/(Re√f))`. It is solved by Newton from the Swamee–Jain
  value, to 1e-12.
* **Laminar.** 64/Re below Re 2300, blended to Colebrook by Re 4000.
* **Valid:** turbulent flow, Re > 4000, any ε/D.
* **Here:** Re = 1.2–2.0·10⁴ everywhere at 25 L/s.
* **Non-circular sections.** These are used on Dh, with no shape factor. For the 45 × 195 slot, Jones' laminar-equivalent
  diameter (White, *Fluid Mechanics*, §6.8) would raise f by about 4 %, on 0.13–0.19 Pa. This is not applied.
* **Roughness:**
  * **Smooth PVC: ε = 0.0015 mm.** This is Moody's drawn-tubing / plastic value. At ε/D ≈ 10⁻⁵ the pipe is hydraulically
    smooth. ASHRAE's 0.01–0.05 mm for PVC would add ≤ 4 % to the pipe.
  * **FDM-printed ASA/PETG: ε = 0.10 mm.** This is an engineering estimate for 0.2 mm layer lines, rougher where the bore
    overhangs. No standard value exists. 0.03 / 0.3 mm moves the total by −0.05 / +0.11 Pa (table 6), so it does not matter.
  * **Insulated flex, fully extended: ε = 1.0 mm.** See §2.6.

### 2.2 Bends: Idelchik, smooth bends (Handbook of Hydraulic Resistance, Diagram 6-1)
**Idelchik's form.** `ζ = k_Re·A1·B1·C1` (local loss, friction excluded and counted in §2.1), with:
* B1 = 0.21 (R/D)^−2.5 for R/D < 1, and 0.21 (R/D)^−0.5 for R/D ≥ 1;
* A1 = 0.9 sin δ for δ ≤ 70°, 1.0 at 90°, and 0.7 + 0.35 δ/90 for δ ≥ 100° (linear between);
* C1(a0/b0) is the aspect factor: 1.30, 1.17, 1.09, **1.00**, 0.90, 0.85, 0.85, 0.90, 0.95, 0.98, 1.00, 1.00 at a0/b0 = 0.25,
  0.5, 0.75, **1**, 1.5, 2, 3, 4, 5, 6, 7, 8. Here a0 is the width across and b0 the depth in the bend plane; C1 = 1 for a
  circle.

**Reynolds factor.** k_Re uses the Modelica.Fluid.Dissipation fits of Idelchik's table
([Modelica bend documentation](https://doc.modelica.org/Modelica%204.1.0/Resources/helpDymola/Modelica_Fluid_Dissipation_Utilities_SharedDocumentation_PressureLoss_Bend.html)):
* 1 + 4400/Re for R/D 0.50–0.55;
* 5.45/Re^0.118 for R/D 0.55–0.70;
* 11.5/Re^0.19 for R/D 0.70–3.

Each fit is never below 1. They are blended with a smoothstep over R/D 0.525–0.575 and 0.675–0.725, so the density has no
jumps.

**Applied locally.**
`dp/ds = q(s) · k_Re(Re, R/D) · B1(R/D) · C1(AR) · κ/(π/2) · S_bend`, where:
* κ = |K| is the model's curvature vector;
* R/D = (1/κ)/(2h_N);
* h_N is the section's half-depth along the curvature direction (superellipse support function), which is the "section
  depth in the bend plane";
* AR = h_across/h_N.

**Bends are identified, so A1 is honoured.** A bend is a run of intervals whose curvature exceeds 3 % of the piece's peak.
A run is split where the bend plane (binormal) turns more than 50° from the run's curvature-weighted mean. Each interval then
belongs to the nearest bend. Each bend is scaled by S = A1(δ)/(δ/90°), δ = ∫κ ds, so a whole bend of any angle integrates to
Idelchik's A1·B1·C1·k_Re, while the density still shows where the turning costs.

**What it finds.**
* **The white piece** is a 89° down-to-forward pitch bend, then a 38–48° plan bend.
* **The black piece** is two to four bends of 6–26° in different planes. Its curvature sits only where the wall schedules
  ramp.
* For small angles S ≈ 1.41 (A1 → 0.9δ), so the black piece's split hardly matters.

**Validity.**
* **R/D range.** Idelchik's diagram covers R/D ≥ 0.5. Here the minimum R/D is 0.55 (white, DN150). A note is raised if
  R/D < 0.5.
* **Long outlet tangent.** The diagram assumes one. The white piece has the 2.16 m pipe after it. The black piece has only
  91 mm, so part of its bend loss shows up as a distorted outlet profile. That excess kinetic energy is lost at the free exit
  anyway (see exit α, table 6).
* **Close-coupled bends.** These are charged independently: there is no interaction factor.
* **Reynolds factor out of its range.** At this run's Re (1.2–2·10⁴) the factor is 1.6–1.9. Modelica applies the fits only
  from Re 4·10⁴. They are extrapolated here, so the bend loss is the least certain line in the budget. Switching all Re
  factors off (`reCorr: false`) lowers the totals by 17–19 % (table 6).

### 2.3 Diffusion (area growing): Idelchik, conical diffusers
**Coefficient.** `φ(θ) = 3.2 tan^1.25 θ`, with θ the half-angle, stated for total angles below 40°. It is capped at 1.2, Idelchik's
wide-angle values. This is the same form the black model uses, after OpenModelica ThermofluidStream.

**Angle.** θ is the local **equivalent-cone** half-angle, tan θ = |dR_eq/ds| with R_eq = √(A/π). This is Idelchik's own
treatment of round-to-rectangle transitions. So a wall that diverges while the area contracts is not counted as diffusion.

**Applied locally.** Over each monotone stretch of growing area (anchored at its start, A_a and V_a):
`dp = φ(θ(s)) · d[ρ/2 (V_a − V(s))²]`. This integrates to Idelchik's `φ·q_a·(1 − A_a/A)²` for a constant angle (checked to
1e-6). An infinitesimal Borda–Carnot step is second order, so a non-anchored sum would wrongly vanish.

### 2.4 Contraction: Idelchik, conical confusers (Diagram 3-7)
**Law.** `ζ = P(n0)·(α³ − 2πα² − 10α)` on the outlet velocity, where:
* `P(n) = −0.0125n⁴ + 0.0224n³ − 0.00723n² + 0.00444n − 0.00745`;
* n0 = A_out/A_in;
* α is the total angle in radians, α = 2θ_eq.

**Offset.** P is shifted by P(1) = −0.00034, so the loss vanishes at n0 = 1. This is 7 % below the raw fit at n0 = 0.5.

**Applied locally.** Anchored the same way: `dp = g(α(s))·d[(P(1) − P(A/A_a))·q(s)]`.

**Cross-check.** It agrees with Rennels & Hudson's conical contraction (*Pipe Flow*, 2012; see the
[fluids documentation](https://fluids.readthedocs.io/fluids.fittings.html)): 0.105 vs 0.108 at 60° / n0 = 0.25, and 0.025
vs 0.022 at 24° / n0 = 0.525. The test checks both the exact value and the 25 % band.

**Result.** Shape change is ≤ 0.06 Pa on every route, which is negligible: all the area changes here are gentle.

### 2.5 Insect mesh: Idelchik, woven wire screens (Diagram 8-6)
**Coefficient.** `ζ = k_Re · [1.3(1 − f) + (1/f − 1)²]` on the approach velocity (the cap's bore). The quadratic law is valid
for Re ≥ 10³ ([Idel'chik & Fried 1989, p. 260, as quoted](https://www.engineersedge.com/fluid_flow/head_loss_fluid_across_screen_13944.htm)).

**Reynolds factor.** The factor is k_Re = 1.44, 1.24, 1.13, 1.08, 1.03, 1.01, 1.01, 1.00 at Re_w = 50, 100, 150, 200, 300, 400,
500, 1000, log-interpolated. Re_w = (V/f)·d_wire/ν, the velocity in the openings and the wire diameter.
* **Where the values come from.** I recalled the table from Idelchik. A secondary source gives ≈ 1.40 / 1.23 at 50 / 100
  ([summary of Diagram 8-6](https://industrialmonitordirect.com/blogs/knowledgebase/calculating-inlet-screen-pressure-drop-with-idelchik-equations)),
  which agrees where it matters. It is higher, 1.10–1.15, at 300–500, which this run never reaches.
* **Here:** Re_w = 75–90, so k_Re = 1.27–1.32.

**Cross-checks at f = 0.6, Re_w 90 / 75:**
* Blevins (*Applied Fluid Dynamics Handbook*, 1984), K = β(Re)(1 − f²)/f², with the β table as coded in the
  [fluids library](https://raw.githubusercontent.com/CalebBell/fluids/master/fluids/filters.py): 1.29 / 1.37 against this
  model's 1.23 / 1.28.
* Wieghardt's wind-tunnel law, 6.5 (1 − f)/f² (Re_d/f)^−1/3: 1.61 / 1.71.

So the mesh line carries roughly −0 / +30 % uncertainty from the correlation alone, on top of the open fraction.

**Mesh at a free outlet.** Idelchik's coefficient includes the jets' re-mixing pressure recovery inside a duct. A fine mesh's
jets (≈ 1 mm) merge within a few mm, which is small against the 45 mm bore, so in-duct ζ plus one exit dynamic pressure
applies. A coarse grille whose jets are as large as the outlet would lose up to 2(1/f − 1)·q more (+1.33 q at f = 0.6),
because nothing recovers at ambient pressure. This is not charged.

### 2.6 Corrugated insulated flex
**Roughness.** Colebrook with **ε = 1.0 mm**, the "fully extended" lower bound of ASHRAE Fundamentals' 1.0–4.6 mm for flexible
duct, fabric and wire (quoted in
[Abushakra, Walker & Sherman, LBNL, *Compression effects on pressure loss in flexible HVAC ducts*](https://www.osti.gov/servlets/purl/836654)).

**Check against measurement.** It reproduces LBNL's measured fully stretched Ø150 data within about 5 %. Those data run
0.7–16.2 Pa/m over 41–202 L/s, i.e. f ≈ 0.033–0.035 at Re 2.3·10⁴ and 0.033 at 1.1·10⁵; Colebrook at 1.0 mm gives 0.036
and 0.034. LBNL's lowest flow (41 L/s) is above this run's 25 L/s (Re 1.5·10⁴), so it is a modest extrapolation.

**Compression.** A segment may give `compression` rc. Friction is then multiplied by LBNL's measured
**PDCF = 1 + 25.35·rc** for 6" (150 mm) duct. The default is 0 ("pulled taut" in the host). This is the flex route's largest
uncertainty:
* 4 % compression doubles the flex friction;
* LBNL's "normal stretch" (13.8 %) multiplies it by 4.5.

### 2.7 Exit, steps
* **Exit:** `exitAlpha · q_out`, where q_out is at the cap's bore. The default is one dynamic pressure, which nothing
  recovers. A turbulent profile has α ≈ 1.04–1.10 (Rennels & Hudson): `exitAlpha: 1.08` adds 0.3–0.4 Pa.
* **Steps:** an area mismatch above 0.5 % between consecutive segments is charged at the joint as a lump. Expansion uses
  Borda–Carnot (V1 − V2)²ρ/2. Contraction uses Idelchik's sharp sudden contraction 0.5(1 − A2/A1)^0.75 on q2. The planner's
  joints are all flush, so the test checks there are none.

## 3. Assumptions

**Geometry is the host's own.** The test checks every input against `window.__nook.prints()` captured from the running page
(defaults, `topFree` on, page built 11:37).
* **The planner's settings:** white Lz 0.22, gap auto (28 / 16 / 12 mm), black Lb 0.274, `topFree: true` (the planner's
  default: `cfg.exhaust.topFree !== false`), with the slot passed as `buildExhaust` does.
* **The pipe** runs zE = 0.640 to zT = 2.804 along the 1° fall: **2.164 m**, not the "about 2.3 m" in the brief. The pipe's
  ends sit inside the sockets, so the physical tube is about 2.25 m, but only 2.164 m of it carries air.
* **The flex** route has 2.064 m of flex, since each end is slid 50 mm over a printed Ø143 spigot. Those spigots are separate
  printed-roughness segments, grouped with their pieces.
* **The spigot prism** is 91 mm long, 45 × 195 or 45 × 235, n = 10: from the flange face (S.z0 − 6 mm) through the post to
  the 13 mm stub end, plus the cap's 2 mm of flush bore to the mesh.
* **The shoe's inlet spigot** (30 mm plus the 3 mm flange, Ø143) is included in the white piece: 0.01 Pa.

**Mesh.** Stainless insect mesh, **60 % open**, 0.28 mm wire (`meshOpen`, `meshWire`; a segment may give `open` and `wire`).
Clean 18 × 16 or 20 × 20 per-inch mesh in 0.25–0.30 mm wire is 61–69 % open. 0.60 sits at the low end, which allows for the
glue line and some lint.

**Bore.** The flex bore is 143 mm, as briefed. A real Ø150 flex over the Ø149 spigot is nearer Ø150. That saves 0.16 Pa of
friction but costs 0.13 Pa in the two steps the model then finds itself, so the net is −0.04 Pa.

**Joints and bends.** All joints are flush. Bends are independent. The exit has α = 1. The upstream fan and the bathroom duct
are excluded (the run starts at the shoe's inlet).

## 4. Results at 25 L/s (`node test.mjs`)

**Per route.** "Part" groups the small spigots with their printed piece, and percentages are of the route total.

#### DN100 PVC (gap 28 mm, 50 × 200 slot): **19.92 Pa** (K 3.77 on the pipe's 5.28 Pa)
| part | Pa | % | friction | bend | shape | mesh | exit |
|---|---|---|---|---|---|---|---|
| White piece | 4.44 | 22 % | 0.31 | 4.08 | 0.06 | – | – |
| DN100 PVC | 2.84 | 14 % | 2.84 | – | – | – | – |
| Black piece | 1.29 | 6 % | 0.46 | 0.83 | 0.00 | – | – |
| Spigot through the post | 0.19 | 1 % | 0.19 | – | – | – | – |
| Insect mesh | 6.14 | 31 % | – | – | – | 6.14 | – |
| Outlet | 5.01 | 25 % | – | – | – | – | 5.01 |
| **total** | **19.92** | 100 % | 3.79 (19 %) | 4.91 (25 %) | 0.06 (0 %) | 6.14 (31 %) | 5.01 (25 %) |

#### DN150 PVC (gap 16 mm, 50 × 240 slot): **11.46 Pa** (K 10.50 on the pipe's 1.09 Pa)
| part | Pa | % | friction | bend | shape | mesh | exit |
|---|---|---|---|---|---|---|---|
| White piece | 2.34 | 20 % | 0.09 | 2.24 | 0.00 | – | – |
| DN150 PVC | 0.44 | 4 % | 0.44 | – | – | – | – |
| Black piece | 0.70 | 6 % | 0.15 | 0.51 | 0.04 | – | – |
| Spigot through the post | 0.13 | 1 % | 0.13 | – | – | – | – |
| Insect mesh | 4.41 | 38 % | – | – | – | 4.41 | – |
| Outlet | 3.45 | 30 % | – | – | – | – | 3.45 |
| **total** | **11.46** | 100 % | 0.81 (7 %) | 2.76 (24 %) | 0.04 (0 %) | 4.41 (38 %) | 3.45 (30 %) |

#### Ø150 insulated flex (gap 12 mm, 50 × 240 slot): **11.33 Pa** (K 7.79 on the flex's 1.45 Pa)
| part | Pa | % | friction | bend | shape | mesh | exit |
|---|---|---|---|---|---|---|---|
| White piece | 1.77 | 16 % | 0.12 | 1.65 | – | – | – |
| Ø150 insulated flex | 0.80 | 7 % | 0.80 | – | – | – | – |
| Black piece | 0.77 | 7 % | 0.18 | 0.56 | 0.02 | – | – |
| Spigot through the post | 0.13 | 1 % | 0.13 | – | – | – | – |
| Insect mesh | 4.41 | 39 % | – | – | – | 4.41 | – |
| Outlet | 3.45 | 30 % | – | – | – | – | 3.45 |
| **total** | **11.33** | 100 % | 1.23 (11 %) | 2.21 (20 %) | 0.02 (0 %) | 4.41 (39 %) | 3.45 (30 %) |

#### DN100: the new 50 × 200 slot against the old 50 × 240 (b 0.1175, yc 2.473)
| part | 50 × 200 | 50 × 240 | change |
|---|---|---|---|
| White piece | 4.44 | 4.44 | 0 |
| DN100 PVC | 2.84 | 2.84 | 0 |
| Black piece | 1.29 | 1.43 | +0.13 |
| Spigot through the post | 0.19 | 0.13 | −0.06 |
| Insect mesh | 6.14 | 4.41 | −1.73 |
| Outlet | 5.01 | 3.45 | −1.56 |
| **total** | **19.92** | **16.70** | **−3.22 (−16 %)** |

**Why the old slot wins.** Its outlet velocity is 2.40 m/s, against 2.89. The mesh and the exit both scale with the outlet's
dynamic pressure, together about 2.2 q_out, and q_out is 45 % higher with the smaller slot.

**What the new slot buys.** Its black piece turns less (37° vs 48°) at a larger R/D (1.61 vs 1.01), and it does not diffuse
(+2.6 % area, against +24 %). That is worth only 0.13 Pa of bend and 0.02 Pa of diffusion.

#### The bends
| route | piece | u | turning | A1 | min R/D | Pa |
|---|---|---|---|---|---|---|
| DN100 | White | 0.00–0.47 | 89° | 0.99 | 0.57 | 3.03 |
| DN100 | White | 0.47–1.00 | 48° | 0.67 | 0.99 | 1.05 |
| DN100 | Black | 0.02–0.39 | 18° | 0.28 | 1.61 | 0.40 |
| DN100 | Black | 0.39–1.00 | 19° | 0.29 | 1.61 | 0.42 |
| DN150 | White | 0.00–0.48 | 89° | 0.99 | 0.55 | 1.91 |
| DN150 | White | 0.48–1.00 | 45° | 0.63 | 0.88 | 0.34 |
| DN150 | Black | 0.00–0.30 | 23° | 0.35 | 0.97 | 0.14 |
| DN150 | Black | 0.45–1.00 | 26° | 0.39 | 1.04 | 0.37 |
| flex | White | 0.00–0.54 | 89° | 0.99 | 0.67 | 1.37 |
| flex | White | 0.54–1.00 | 38° | 0.55 | 1.00 | 0.28 |
| flex | Black | 0.02–0.51 | 25° | 0.38 | 1.01 | 0.19 |
| flex | Black | 0.51–0.78 | 6° | 0.09 | 1.73 | 0.06 |
| flex | Black | 0.78–1.00 | 22° | 0.33 | 1.18 | 0.30 |
| DN100, 240 slot | Black | 0.02–0.41 | 23° | 0.36 | 1.31 | 0.54 |
| DN100, 240 slot | Black | 0.41–1.00 | 24° | 0.36 | 1.01 | 0.51 |

#### Where the heatmap peaks (the largest loss density on each printed piece)
| route | piece | u | s mm | Pa/m | of which bend | R/D | V m/s |
|---|---|---|---|---|---|---|---|
| DN100 | White | 0.297 | 99 | 38.6 | 37.9 | 0.58 | 2.16 |
| DN100 | Black | 0.066 | 19 | 9.5 | 8.1 | 1.61 | 2.97 |
| DN150 | White | 0.078 | 25 | 17.5 | 17.2 | 0.56 | 1.56 |
| DN150 | Black | 0.906 | 261 | 7.8 | 6.4 | 1.04 | 2.35 |
| flex | White | 0.098 | 31 | 10.1 | 9.8 | 0.67 | 1.56 |
| flex | Black | 0.914 | 265 | 8.5 | 7.0 | 1.19 | 2.36 |

For comparison, the straight runs carry 1.3 Pa/m (DN100 pipe), 0.20 (DN150), 0.39 (flex) and 1.4–2.0 (slot spigot).

#### Sensitivity (total Pa)
| case | DN100 (200) | DN100 (240) | DN150 PVC | Ø150 flex |
|---|---|---|---|---|
| **base (mesh 60 % open, 25 L/s)** | **19.92** | **16.70** | **11.46** | **11.33** |
| mesh 40 % open (lint) | 31.37 | 24.94 | 19.70 | 19.57 |
| mesh 50 % open | 23.86 | 19.53 | 14.30 | 14.16 |
| mesh 70 % open | 17.55 | 15.00 | 9.77 | 9.63 |
| no mesh | 13.77 | 12.29 | 7.06 | 6.92 |
| Q = 15 L/s | 7.74 | 6.51 | 4.44 | 4.35 |
| Q = 20 L/s | 13.18 | 11.06 | 7.57 | 7.46 |
| Q = 30 L/s | 27.91 | 23.38 | 16.09 | 15.93 |
| Q = 40 L/s | 47.57 | 39.79 | 27.51 | 27.30 |
| exponent n, Δp ∝ Qⁿ (15–40 L/s) | 1.85 | 1.85 | 1.86 | 1.87 |
| Re corrections off | 16.51 | 13.41 | 9.28 | 9.26 |
| printed walls ε 0.03 mm | 19.87 | 16.66 | 11.45 | 11.31 |
| printed walls ε 0.3 mm | 20.03 | 16.79 | 11.50 | 11.37 |
| exit α 1.08 | 20.32 | 16.97 | 11.74 | 11.60 |
| black top kept straight (`topFree: false`) | 19.98 | 16.72 | 11.54 | 11.40 |

| flex variant | flex Pa | total Pa |
|---|---|---|
| fully extended, ε 1.0 mm, bore 143 (base) | 0.80 | 11.33 |
| ε 4.6 mm (ASHRAE upper bound) | 1.28 | 11.80 |
| 4 % compressed (LBNL: × 2.0) | 1.61 | 12.14 |
| 13.8 % compressed (LBNL "normal stretch") | 3.60 | 14.13 |
| bore 150 (with the two steps it creates) | 0.64 | 11.29 |

## 5. What it says
1. **The outlet costs most.** The mesh plus the exit kinetic energy make up 56 % of the DN100 total and 68–69 % of DN150 and
   flex. The slot is the fastest section of the run (2.4–2.9 m/s), and the air pays about 2.2 dynamic pressures there:
   * about 1.2–1.3 q for a 60 %-open mesh at its low wire Reynolds number;
   * 1 q of kinetic energy that leaves with the air.

   Anything that lowers the outlet velocity pays twice. This is why the old 50 × 240 slot beats 50 × 200 on DN100 by
   3.2 Pa (16 %).
2. **The white piece's down-to-forward turn comes next.** It costs 1.4–3.0 Pa: an 89° bend at R/D 0.55–0.67, where
   B1 ∝ (R/D)^−2.5 makes it 2.7–4.5 times as costly as a bend at R/D 1, times 1.6–1.9 for the Reynolds number. On DN100 it is also done
   while the section is already narrowing, at up to twice the inlet dynamic pressure. It is the heatmap's hot spot: 38.6 Pa/m
   at u ≈ 0.3 on DN100, 17.5 at u ≈ 0.08 on DN150.
3. **DN100 pipe friction is third on that route.** It costs 2.84 Pa (14 %). On DN150 and flex the pipe costs only
   0.44 / 0.80 Pa: friction falls roughly as D^−4.8.
4. **The black piece is cheap:** 0.7–1.4 Pa, mostly the two to four gentle bends. **Shape change is negligible everywhere**
   (≤ 0.06 Pa). Freeing the black top saves only 0.02–0.08 Pa here.

## 6. Integration notes for the planner
* **Inline it.** Add `agents/losses/model.js` to `build.py`'s list of inlined agent models, beside white and black. Its names
  start with `exhaustLoss` or `xl_` and collide with nothing in `src/` or the other models. Everything is function
  declarations plus three `xl_` constants, so the order among the models does not matter. Call it after `buildExhaust` has
  run.
* **Build and run.**

  ```js
  const sg = exhaustLossSegments(exhaustPrints);
  if (sg.ok) {
    const L = exhaustLossModel({ segments: sg.segments });
    // ...
  }
  ```

  * **Heatmap:** `exhaustLossDensity(L, L.segByName['White piece'], u)` at each ring's u. The black piece's index is
    `L.segByName['Black piece']`.
  * **Chart:** use `L.groups` (six bars, `by` stacked) or `L.parts`.
  * **Pressure line:** `stations[].cumPaAll` against `sCum`.
* **Time.** Construction is 1.7–2.7 ms median in Chrome. The worst single call seen was 10.2 ms, on the cold first call. In
  Node it is 3.7–5.6 ms. The two duct models must already be built. Re-run it whenever Q, the mesh or the designs change; it
  keeps no memo.
* **When the black piece falls back.** If it uses the built-in sweep (`blackShort`), `exhaustLossSegments` returns
  `ok:false`: there is no `at(u)` to integrate.

## 7. Not modelled, and what I could not resolve
* **Wind on the outlet** is not a duct loss, but it is the same size as the whole budget: ½ρU² is 2.4 Pa at 2 m/s and 15 Pa
  at 5 m/s, times the face's Cp. Stack effect is negligible: about 0.07 Pa for 10 K over the 0.17 m fall to the outlet.
* **Lint on the mesh.** Going from 60 % to 40 % open adds 8–11 Pa. Cleaning it matters more than any duct detail.
* **Bend interaction and inlet swirl.** There is no interaction factor for close-coupled bends. The bathroom fan's swirling,
  uneven discharge into the shoe is ignored.
* **Source certainty.** I worked from Idelchik's coefficients as reproduced in the sources linked above, not from the
  handbook itself:
  * the C1 aspect table and the mesh's k_Re table are from memory;
  * the mesh's k_Re table agrees with a secondary source at Re 50–100, the range that matters;
  * the confuser polynomial was confirmed against Rennels & Hudson.

  The weakest line is the bend Reynolds factor below Re 4·10⁴. The "Re corrections off" row bounds it.
