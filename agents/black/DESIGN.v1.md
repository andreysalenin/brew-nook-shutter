# The black slot transition: analytic model

`model.js` defines `slotTransitionModel(p)`: a pure function of `(route, Lb, gap)` (plus the fixed room data).
It returns a flow line, normal superellipse sections on it and a section frame. `test.mjs` checks every case
independently on dense rings. Units are metres in world axes (x towards the brick, y up, z along the run).

## 1. Sections: one schedule, geometric blending

All three shape parameters follow the same smootherstep `S(v) = 6v^5 - 15v^4 + 10v^3`, with `v = (z - zT)/Lb`:

    a(v) = a0 (a1/a0)^S        b(v) = b0 (b1/b0)^S        1/n(v) = 1/n0 + (1/n1 - 1/n0) S

* **Monotone by construction.** Each of a, b and 1/n is a monotone function of a monotone S.
* **The area cannot balloon.** ln(ab) is linear in S, so A = K(n)·a·b with K(n) = 4Γ(1+1/n)²/Γ(1+2/n).
  The contractions (pvc, flex) lose more in ln(ab) (0.86 and 0.71 over the run) than ln K gains (0.23,
  never faster than 0.28 per unit S). The DN100 expansion gains more in ln K than ln(ab) loses (0.07). So the area is
  monotone in every case. Blending a and b linearly instead would bulge the area: DN100 would go
  8430 → **11240** → 9876 mm², which is the "balloon and come back" the user rejected.
* **C2 everywhere, with flat ends.** S' = S'' = 0 at both ends, so the shape and the area join the round
  pipe and the straight slot with matched slope and curvature.
* **The 1/n blend.** Blending 1/n rather than n makes the corner fill (2^(-1/n)) progress almost linearly.
* **Wall thickness.** This is the spec's `t(u) = t + (tStart - t)(1 - S(u/0.2))`. The outer section is the inner section
  grown by t on both semi-axes, with the same exponent.

Default rates: the equivalent-cone half-angle runs from −7.2° to 0 (pvc), 0 to +1.7° (pvc100, far below 7°)
and −5.2° to 0 (flex). The largest wall angles against the axis are a: 21/11/19° and b: 14/23/15°.

## 2. Flow line: derived from the end sections, closed form

The line is a graph over the run, with `z = zT + Lb v`:

    x(v) = x0 + Dx · P(xi(v; kx))
    y(v) = y0 − fall·Lb·H(v) + Dy · P(xi(v; ky))
    P  = smootherstep
    H(v) = v − 6v³ + 8v⁴ − 3v⁵                       (H'(0)=1; H(1)=H'(1)=H''(0)=H''(1)=0)
    xi(v; k) = (v + k·I(v)) / (1 + k/2),   I(v) = ∫S = v⁴(v² − 3v + 5/2)

* **H carries the pipe's 1° fall** and fades it to level with zero curvature at both ends.
* **Exact landing for any k.** xi(0) = 0 and xi(1) = 1, P' = P'' = 0 at both ends, and xi' > 0 for k > −1.
  So the line starts at C0 with tangent T0 and lands on C1 with tangent T1 for every choice of
  constants, with zero curvature at both ends. It is C∞ inside, and the offsets are monotone.
* **xi is a depth-weighted run coordinate.** It measures the run with the weight 1 + k·S(v), the same schedule
  as the shape. k < 0 makes that offset happen earlier and k > 0 later; the outlet weight is (1 + k) times the inlet weight.
  The physics is this: bend severity scales with the section depth in the bend direction. The vertical offset is
  cheapest early, while the section is still shallow in y (b is small). The lateral offset is cheapest late, once the section is narrow
  in x (a is small).
* **The only free constants are kx and ky, solved at construction.** They minimise the bend loss
  `ζ = ∫ 0.9·0.21·κ·B(R/D)·(1 + (Rt/(R/D))^8)·(A_slot/A)² ds`. This is Idelchik's smooth-bend loss (A1 ≈ 0.9δ for
  small turns; B = (R/D)^−½ above 1 and (R/D)^−2.5 below 1), weighted by the local dynamic pressure, times a separation-risk
  factor that rises steeply below Rt = 1.25.
  * Hard constraints: the inside of every bend keeps ≥ 4 mm, the brick and ceiling clearances hold, nothing passes zF0, and the floor never rises.
  * Search: a 6×6 grid, then a pattern search (32 trial stations, then 64), then a full-resolution check at 400 stations.
    If that check finds a peak the trial stations missed, the margin is widened and the search repeats.
  * The single integral objective varies smoothly with Lb and gap. A hard R/D floor made the solution hop along
    a flat ridge (kx jumped 1.6 → 0.55 within 10 mm of Lb); now the centreline moves ≤ 1 mm per 2 mm of gap.

**R/D definition.** R = 1/|κ| of the centreline. D = 2·h(N), where h is the inner section's support function in the bend
direction N, exact for a superellipse by Hölder: `h = ((a|N·Wd|)^m + (b|N·Hd|)^m)^(1/m)` with m = n/(n−1).
The same support function gives the exact inside-of-bend margin (R − h_out(N)), the brick and ceiling extremes,
the extent past zF0 and the floor (`C.y − b|Hd.y|`, exact because Wd is horizontal).

## 3. Frame

`Wd = normalize([Tz, 0, −Tx])` and `Hd = T × Wd`. Wd stays horizontal, so the slot's long axis stays in the vertical plane of
the flow and the floor stays the b-end of the section. The frame is exactly `[1,0,0], cross(T0,Wd)` at u = 0 and `[1,0,0], [0,1,0]` at
u = 1, closed form, and as smooth as the line. Its roll against a rotation-minimising frame is ∫ψ' sin θ ds (heading rate × pitch).
That roll peaks at 4.8 / 3.3 / 5.3° (pvc / pvc100 / flex) and is back to 0 at the outlet.

## 4. Results (`node test.mjs --rd`; outlet kept at the post, zT = 3.078 − Lb)

Defaults (Lb = 0.274, zT = 2.804):

| route (gap) | offsets x / y | floor drop | L | area in → out | min R/D (at u) | inside | bend ζ | friction ζ | turning | kx, ky | brick / ceiling clearance |
|---|---|---|---|---|---|---|---|---|---|---|---|
| pvc (24) | 56.0 / −46.4 | 86.1 | 287.4 | 18530 → 9876 | **1.22** (0.16) | 109 | 0.082 | 0.035 | 57.5° | 0.28, −0.32 | 7.7 / 60.3 |
| pvc100 (34) | 31.0 / −61.4 | 126.1 | 286.1 | 8430 → 9876 | **1.28** (0.75) | 106 | 0.150 | 0.072 | 53.2° | 0.09, −0.33 | 7.7 / 70.3 |
| flex (12) | 76.0 / −38.4 | 83.4 | 292.2 | 16061 → 9876 | **1.30** (0.17) | 98 | 0.102 | 0.039 | 65.5° | 0.33, −0.34 | 10.5 / 70.5 |

Lengths are in mm and areas in mm². ζ is in slot dynamic pressures. The 7.7 / 10.5 mm brick clearance is set by the inlet socket itself.
a, b, n and the area are monotone, the floor falls everywhere, and nothing passes zF0.

Worst min R/D over gap ∈ {12, 24, 40, 60} mm, and at the default gap:

| Lb | 0.180 | 0.220 | 0.274 | 0.320 | 0.400 |
|---|---|---|---|---|---|
| pvc, worst / default gap | 0.55 / 0.62 | 0.75 / 0.89 | 1.08 / 1.22 | 1.34 / 1.47 | 1.81 / 2.02 |
| pvc100, worst / default gap | 0.54 / 0.69 | 0.76 / 0.96 | 1.06 / 1.28 | 1.30 / 1.52 | 1.65 / 2.01 |
| flex, worst / default gap | 0.70 / 0.70 | 0.98 / 0.98 | 1.30 / 1.30 | 1.52 / 1.52 | 2.07 / 2.07 |

64 of the 65 swept cases are feasible. The one failure returns `ok: false`: pvc100 at Lb = 0.18 and gap 12 has its inside of
bend at −0.7 mm, because an 83 mm drop plus a 31 mm side-step does not fit in 180 mm. The pipe sitting highest (small gap)
is the hard case, because the outlet centre is fixed. Below Lb ≈ 0.25 the bends are tighter than their own depth (R/D < 1).
Model ok/false agrees with the dense check (400 stations × 128 points) in every case.

Objective comparison at the defaults:

| | pvc R/D / ζ / turning | pvc100 | flex |
|---|---|---|---|
| planar S (kx = ky = 0) | 1.15 / 0.081 / 52° | 0.96 / 0.138 / 49° | 1.21 / 0.098 / 60° |
| **loss (default)** | **1.22 / 0.082 / 58°** | **1.28 / 0.150 / 53°** | **1.30 / 0.102 / 66°** |
| rd (max min R/D) | 1.43 / 0.105 / 67° | 1.44 / 0.170 / 61° | 1.58 / 0.124 / 75° |

**Why the default does not simply maximise min R/D.** Buying R/D means separating the vertical and lateral offsets in
time, which adds total turning and makes the bend plane rotate. Idelchik's loss scales roughly as turning × (R/D)^−½, so
past R/D ≈ 1.3 the extra turning costs more than the gentler radius saves: ζ rises 13–28% for 'rd'.

The unconstrained max-min optimum (degree-11 offsets, or an "equal severity" curvature program) reaches R/D ≈ 1.7–1.85.
But it is a corkscrew: the bend plane turns through about 250° and total turning rises about 40%. I explored and rejected it.
Shortening the offsets into sub-windows also scored worse.

## 5. Where the loss is

* **The slot is the bottleneck for DN150 and flex, and the exit loss outweighs everything inside this part.**
  * DN150: slot velocity is 1.88× the pipe's, so its dynamic pressure is 3.52×.
  * Flex: 1.63×, so 2.64×.
  * Exit loss is 1 slot dynamic pressure, more with the cowl. Inside this part, bends cost 0.08–0.15 and friction 0.035–0.07.
  * Example at 25 L/s: 2.53 m/s in the slot gives q = 3.8 Pa, so about 3.8 Pa at the exit against about 0.3 Pa for the bends.
* **The spigot wall is the cheapest lever.** The given 43 × 233 slot is the 49 × 239 spigot outline less 3 mm walls:

  | spigot wall | 3 mm | 2 mm | 1.5 mm | 1 mm | 0 |
  |---|---|---|---|---|---|
  | open area (mm²) | 9876 | 10424 | 10701 | 10980 | 11544 |
  | exit dynamic pressure | 1.00 | 0.90 | 0.85 | 0.81 | 0.73 |

* **For DN100 the bore (8430 mm²) is the bottleneck, not the slot.** This part is a mild diffuser at ≤ 1.7°. Its bends sit at the
  higher velocity, so it has the largest bend ζ (0.15), and the long DN100 run itself costs more than anything here.
* **Walls in world space.** The floor and the room-side wall are monotone. The top and brick-side walls dip and recover by
  up to 8.5 / 12.5 mm (pvc), 18.9 / 3.3 (pvc100) and 8.3 / 6.5 (flex). The early vertical move and late lateral move
  cause this, and it is what buys the R/D. Holding those two walls straight would put the vertical bend in the deepest
  sections and the lateral bend in the widest ones, the worst case for R/D. These dips are reported in `metrics.wallExcursion_mm`.

## 6. Integration notes

* Concatenate `model.js`. It defines only `bs_*` helpers and `slotTransitionModel`, and needs nothing but the language
  built-ins (checked in a bare vm context).
* Call `slotTransitionModel({ W, H, zv, zT, route, Lb, gap, fall, slot })`. Optional parameters:
  * `objective`: 'loss' or 'rd'.
  * `rdTarget`: default 1.25.
  * `kx`, `ky`: fix the constants and skip the search (about 1.5 ms).
  * `t`: default 0.003.
  * `zMax`: default 3.078.
* zF0 = zT + Lb must be ≤ 3.078, otherwise `ok:false` with the zT to use. With zT fixed at 2.804, only Lb ≤ 0.274 fits.
* **u is the arc-length fraction** (s = u·L; checked to 1e-4 per step). `at(u)` returns
  `{C, T, Wd, Hd, a, b, n}` plus `K` (curvature vector), `v`, `m`, `u` and `s`. `wall(u)` gives the wall thickness.
  `ring(u, N, outer, phase)` returns N points `C + Wd·A·sgn(c)|c|^(2/n) + Hd·B·sgn(s)|s|^(2/n)`. The phase convention
  matches `seRing`; use `Math.PI/2` to start at the top.
* **Ends are exact.**
  * At u = 1: C1 = [xc, yc, zF0], T = [0,0,1], Wd = [1,0,0], Hd = [0,1,0]. The outer half-extents are a1 + t and b1 + t
    (24.5 × 119.5), which is the spigot outline, so the straight spigot continues flush.
  * At u = 0: the outer radius is r0 + tStart = r + 3.3 mm (PVC), so continue the socket at that radius.
* **Performance (Node 22):** construction takes 4–6 ms warm, 25–38 ms for the first call in a fresh page while V8 warms up,
  and up to ~40 ms for the shortest, highest-pipe cases. `at(u)` takes 0.3 µs and a 128-point ring about 10 µs.
* `metrics` has every requested field plus:
  * lengths and offsets: `uMinRoverD`, `length_mm`, `offsetX_mm`, `offsetY_mm`, `floorDrop_mm`, `maxZBeyondOutlet_mm`;
  * losses: `bendLoss`, `frictionLoss`, `turnDeg`;
  * frame: `maxRollDeg`, `maxTwistDegPerM`;
  * section rates: `max/minConeHalfAngleDeg`, `maxWallAngleA/B_deg`, `maxAspectRatePerM`, `wallExcursion_mm`;
  * flow: `DhIn/Out_mm`, `velocityRatioSlotToPipe`, `spigotWall[]`.

  `rows` is a 21-row summary for display, and `notes` holds plain-language findings.
* `views/` re-plots plan and side views and profiles: `node views/dump.mjs && python3 views/plot.py`.
