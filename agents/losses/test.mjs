// node test.mjs [--quiet]
// Verifies agents/losses/model.js and prints the loss budget of the planner's exhaust run for every route.
// The two duct models are loaded live from agents/white and agents/black (as the page inlines them: one shared
// function scope), and are called exactly as src/main.js buildExhaust() calls them.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), AG = path.resolve(HERE, '..');
const QUIET = process.argv.includes('--quiet');
const src = ['white/model.js', 'black/model.js', 'losses/model.js'].map((f) => fs.readFileSync(path.join(AG, f), 'utf8')).join('\n;\n');
const M = new Function(`${src}\n;return { whiteShoeModel, slotTransitionModel, exhaustLossModel, exhaustLossDensity, exhaustLossSegments };`)();
const { whiteShoeModel, slotTransitionModel, exhaustLossModel, exhaustLossDensity, exhaustLossSegments } = M;

let fails = 0, passes = 0;
const check = (ok, what, detail = '') => { if (ok) passes++; else { fails++; console.log(`FAIL  ${what}${detail ? ' — ' + detail : ''}`); } return ok; };
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-300, Math.abs(b));
const out = (...a) => { if (!QUIET) console.log(...a); };

/* ---------------- the planner's run, built as buildExhaust does ---------------- */
// constants copied from src/main.js (EXH, SLOT_H) and the planner's default layout (window.__nook.layout(): the U-beam top
// 2.640, the right-hand post z 3.094–3.144, room W 1.608, H 2.665)
const EXH = { shoeLen: 0.22, slotW: 0.050, wall: 0.002, top: 0.045, xc: 0.037, proud: 0.010, ventX: 0.22, ventZ: 0.42, spigotWall: 0.002, stub: 0.013, fall: Math.tan(Math.PI / 180) };
const SLOT_H = { pvc: 0.240, flex: 0.240, pvc100: 0.200 };
const HOST = { W: 1.608, H: 2.665, beamTop: 2.640, jz0: 3.094, jz1: 3.144 };
const PRINT = 1e-4; // printed-bore roughness used for every printed part (the model's default)
function sleeve(slotH) {
  const sh = slotH + 2 * EXH.wall, xc = HOST.W - EXH.xc, y1 = HOST.beamTop - EXH.top;
  return { y0: y1 - sh, y1, z0: HOST.jz0 - EXH.proud, z1: HOST.jz1 + EXH.proud, xc, yc: y1 - sh / 2 };
}
function buildRoute(route, o = {}) {
  const { W, H } = HOST, fall = EXH.fall, slotH = o.slotH ?? SLOT_H[route];
  const pvc100 = route === 'pvc100', pvc = pvc100 || route === 'pvc';
  const r = pvc100 ? 0.055 : pvc ? 0.080 : 0.100, riPipe = pvc ? r - 0.0032 : 0.0715;
  const S = sleeve(slotH), xv = W - EXH.ventX, zv = EXH.ventZ, zE = zv + (o.shoeLen ?? EXH.shoeLen);
  const ws = whiteShoeModel({ W, H, xv, zv, route, Lz: zE - zv, gap: 'auto', fall });
  const yA = H - ws.gap - r, Lb = o.Lb ?? 0.274, zF = S.z0 - 0.006, zT = zF - Lb;
  const slot = { xc: S.xc, yc: (S.y0 + S.y1) / 2, a: (EXH.slotW - 0.001) / 2 - EXH.spigotWall, b: (slotH - 0.001) / 2 - EXH.spigotWall, n: 10 };
  const topFree = o.topFree ?? true; // buildExhaust: cfg.exhaust.topFree !== false (the planner's default is true)
  const bk = slotTransitionModel({ W, H, zv, zT, route, Lb, gap: H - (yA + r), fall, slot, topFree });
  // the outlet cap as capSolid builds it (cx, cy, zEnd, sa, sb, ia, ib, t; front 3 mm, rebate 1 mm)
  const spA = (EXH.slotW - 0.001) / 2, spB = (slotH - 0.001) / 2, ia = spA - EXH.spigotWall, ib = spB - EXH.spigotWall, zs = S.z1 + EXH.stub;
  const cap = { zs, zr: zs + 0.003 - 0.001, bore: [2 * ia, 2 * ib] };
  // what the host keeps in exhaustPrints (the models ride in shoe/transition.flow.summary.model)
  const prints = { route, geo: { W, H, xv, zv, r, riPipe, yA, zE, zT, fall, S }, shoe: { flow: { summary: { model: ws } } }, transition: { flow: { summary: { model: bk } } }, cowl: { cap } };
  const sg = exhaustLossSegments(prints, { roughPrint: o.printRough, compression: o.compression, flexD: o.flexD, roughFlex: o.flexRough });
  return { route, slotH, topFree, ws, bk, segs: sg.segments, sg, Lpipe: sg.Lpipe, Lspig: sg.Lspigot, gap: ws.gap, slot, prints };
}
// captured from the running planner (window.__nook.prints() at the defaults incl. topFree, page built 2026-11-29 11:37): geometry, cap, model lengths
const HOST_CAPTURE = {
  pvc100: { yA: 2.582, zE: 0.64, zT: 2.804, riPipe: 0.0518, S: { y0: 2.391, y1: 2.595, z0: 3.084, z1: 3.154, yc: 2.493 }, cap: { zr: 3.169, bore: [0.045, 0.195] }, shoeL: 0.33408, trL: 0.28164 },
  pvc: { yA: 2.569, zE: 0.64, zT: 2.804, riPipe: 0.0768, S: { y0: 2.351, y1: 2.595, z0: 3.084, z1: 3.154, yc: 2.473 }, cap: { zr: 3.169, bore: [0.045, 0.235] }, shoeL: 0.32524, trL: 0.28806 },
  flex: { yA: 2.553, zE: 0.64, zT: 2.804, riPipe: 0.0715, S: { y0: 2.351, y1: 2.595, z0: 3.084, z1: 3.154, yc: 2.473 }, cap: { zr: 3.169, bore: [0.045, 0.235] }, shoeL: 0.32133, trL: 0.29023 },
};
const ROUTES = { pvc100: 'DN100 PVC', pvc: 'DN150 PVC', flex: 'Ø150 flex' };

/* ---------------- independent hand calculations ---------------- */
function colebrookBisect(Re, rr) { // solve 1/√f + 2 log10(rr/3.7 + 2.51/(Re√f)) = 0 by bisection on x = 1/√f
  let lo = 1, hi = 30;
  const g = (x) => x + 2 * Math.log10(rr / 3.7 + (2.51 * x) / Re);
  for (let i = 0; i < 200; i++) { const m = 0.5 * (lo + hi); if (g(m) > 0) hi = m; else lo = m; }
  const x = 0.5 * (lo + hi); return 1 / (x * x);
}
const haaland = (Re, rr) => 1 / (-1.8 * Math.log10((rr / 3.7) ** 1.11 + 6.9 / Re)) ** 2;
const idelchikScreen = (f, ReW) => { // Diagram 8-6: 1.3(1−f) + (1/f − 1)², × k_Re (log-interpolated table)
  const X = [50, 100, 150, 200, 300, 400, 500, 1000], Y = [1.44, 1.24, 1.13, 1.08, 1.03, 1.01, 1.01, 1.00];
  let k = 1;
  if (ReW < 1000) for (let i = 1; i < X.length; i++) if (ReW <= X[i]) { const w = Math.log(ReW / X[i - 1]) / Math.log(X[i] / X[i - 1]); k = Y[i - 1] + (Y[i] - Y[i - 1]) * w; break; }
  return k * (1.3 * (1 - f) + (1 / f - 1) ** 2);
};
const kRe3 = (Re) => Math.max(1, 11.5 / Re ** 0.19); // Idelchik bend Re factor for R/D 0.70–3 (Modelica fit)
// synthetic ducts with the at(u) contract
function arcDuct(R, deg, a, b, n) { // planar arc in x–z, turning from +z towards +x; a across (y), b in the bend plane
  const th = (deg * Math.PI) / 180, L = R * th;
  return { L, at: (u) => { const p = u * th, s = Math.sin(p), c = Math.cos(p); return { C: [R * (1 - c), 0, R * s], T: [s, 0, c], Wd: [0, 1, 0], Hd: [-c, 0, s], a, b, n, K: [c / R, 0, -s / R], s: u * L }; } };
}
function coneDuct(r1, r2, L) {
  return { L, at: (u) => { const r = r1 + (r2 - r1) * u; return { C: [0, 0, u * L], T: [0, 0, 1], Wd: [1, 0, 0], Hd: [0, 1, 0], a: r, b: r, n: 2, K: [0, 0, 0], s: u * L }; } };
}
const q = (V, rho = 1.2) => 0.5 * rho * V * V;

/* ================= 1. the planner's designs ================= */
const runs = {};
for (const route of ['pvc100', 'pvc', 'flex']) runs[route] = buildRoute(route);
runs.pvc100_240 = buildRoute('pvc100', { slotH: 0.240 });
for (const [k, R] of Object.entries(runs)) {
  check(R.ws.ok, `${k}: white model ok`, R.ws.why);
  check(R.bk.ok, `${k}: black model ok`, R.bk.why);
  check(R.sg.ok, `${k}: exhaustLossSegments ok`, R.sg.why);
}
for (const [k, h] of Object.entries(HOST_CAPTURE)) { // the run is built as the planner builds it
  const g = runs[k].prints.geo, c = runs[k].prints.cowl.cap, d = [];
  for (const f of ['yA', 'zE', 'zT', 'riPipe']) if (Math.abs(g[f] - h[f]) > 1e-6) d.push(`${f} ${g[f]} vs ${h[f]}`);
  for (const f of Object.keys(h.S)) if (Math.abs(g.S[f] - h.S[f]) > 1e-6) d.push(`S.${f} ${g.S[f]} vs ${h.S[f]}`);
  if (Math.abs(c.zr - h.cap.zr) > 1e-6 || Math.abs(c.bore[0] - h.cap.bore[0]) > 1e-6 || Math.abs(c.bore[1] - h.cap.bore[1]) > 1e-6) d.push('cap');
  check(!d.length, `${k}: geometry matches the planner's (exhaustPrints)`, d.join('; '));
  check(Math.abs(runs[k].ws.L - h.shoeL) < 2e-4 && Math.abs(runs[k].bk.L - h.trL) < 2e-4, `${k}: model lengths match the planner's flow paths`, `${runs[k].ws.L} / ${runs[k].bk.L}`);
}
check(!exhaustLossSegments({ route: 'pvc', geo: runs.pvc.prints.geo, white: runs.pvc.ws, black: null, cap: runs.pvc.prints.cowl.cap }).ok, 'exhaustLossSegments: no black model → ok:false');
const res = {};
for (const [k, R] of Object.entries(runs)) res[k] = exhaustLossModel({ segments: R.segs });

/* ================= 2. checks on the real runs ================= */
for (const [k, r] of Object.entries(res)) {
  check(r.ok, `${k}: ok`, r.why);
  check(r.total.Pa > 0 && isFinite(r.total.Pa), `${k}: total positive`);
  let sumParts = 0, okNonNeg = true, okMech = true;
  for (const p of r.parts) {
    sumParts += p.Pa;
    const mech = p.by.friction + p.by.bend + p.by.shape + p.by.screen + p.by.exit;
    if (rel(mech, p.Pa) > 1e-12 && Math.abs(mech - p.Pa) > 1e-14) okMech = false;
    for (const m in p.by) if (!(p.by[m] >= 0)) okNonNeg = false;
  }
  check(okNonNeg, `${k}: every part and mechanism ≥ 0`);
  check(okMech, `${k}: mechanisms add up to each part`);
  check(rel(sumParts, r.total.Pa) < 1e-12, `${k}: parts add up to the total`, `${sumParts} vs ${r.total.Pa}`);
  check(rel(r.groups.reduce((a, g) => a + g.Pa, 0), r.total.Pa) < 1e-12, `${k}: groups add up to the total`);
  const tb = r.total.by; check(rel(tb.friction + tb.bend + tb.shape + tb.screen + tb.exit, r.total.Pa) < 1e-12, `${k}: total.by adds up`);
  const last = r.stations[r.stations.length - 1], lumps = r.lumps.reduce((a, l) => a + l.Pa, 0);
  check(rel(last.cumPa + lumps, r.total.Pa) < 1e-12, `${k}: last station cumPa + lumps = total`, `${last.cumPa + lumps} vs ${r.total.Pa}`);
  const after = r.lumps.filter((l) => l.seg > last.seg).reduce((a, l) => a + l.Pa, 0);
  check(rel(last.cumPaAll + after, r.total.Pa) < 1e-12, `${k}: last cumPaAll + the lumps after it = total`);
  let mono = true, dens = true, segIdx = true;
  for (let i = 0; i < r.stations.length; i++) {
    const s = r.stations[i];
    if (i && s.cumPa < r.stations[i - 1].cumPa - 1e-15) mono = false;
    if (!(s.PaPerM >= 0 && s.by.friction >= 0 && s.by.bend >= 0 && s.by.shape >= 0)) dens = false;
    if (Math.abs(s.by.friction + s.by.bend + s.by.shape - s.PaPerM) > 1e-12 * Math.max(1, s.PaPerM)) dens = false;
    if (i && s.sCum < r.stations[i - 1].sCum - 1e-12) segIdx = false;
  }
  check(mono, `${k}: cumPa never decreases`); check(dens, `${k}: station densities ≥ 0 and add up`); check(segIdx, `${k}: sCum increases`);
  // ≥ 200 stations per duct, a few per pipe/prism
  for (let sgi = 0; sgi < r.parts.length; sgi++) {
    const [i0, i1] = r.segRange[sgi], n = i1 - i0 + 1, kind = r.parts[sgi].kind;
    if (kind === 'duct') check(n >= 200, `${k}: ≥ 200 stations on '${r.parts[sgi].name}'`, `${n}`);
    if (kind === 'pipe' || kind === 'prism') check(n >= 3, `${k}: a few stations on '${r.parts[sgi].name}'`, `${n}`);
  }
  // density integral (trapezoid over the stations) agrees with the exact distributed sum
  let integ = 0;
  for (let i = 1; i < r.stations.length; i++) { const A = r.stations[i - 1], B = r.stations[i]; if (A.seg === B.seg) integ += 0.5 * (A.PaPerM + B.PaPerM) * (B.sCum - A.sCum); }
  check(rel(integ, last.cumPa) < 0.01, `${k}: ∫PaPerM ds within 1 % of the distributed total`, `${integ.toFixed(4)} vs ${last.cumPa.toFixed(4)}`);
  // exhaustLossDensity: exact at stations, linear between, null for lumps
  const dSeg = r.parts.findIndex((p) => p.kind === 'duct'), [j0] = r.segRange[dSeg], sA = r.stations[j0 + 37], sB = r.stations[j0 + 38];
  const dA = exhaustLossDensity(r, dSeg, sA.u), dM = exhaustLossDensity(r, dSeg, 0.5 * (sA.u + sB.u));
  check(Math.abs(dA.PaPerM - sA.PaPerM) < 1e-12 && Math.abs(dM.PaPerM - 0.5 * (sA.PaPerM + sB.PaPerM)) < 1e-9 && Math.abs(dM.by.bend - 0.5 * (sA.by.bend + sB.by.bend)) < 1e-9, `${k}: exhaustLossDensity interpolates the stations`);
  check(exhaustLossDensity(r, r.parts.findIndex((p) => p.kind === 'screen'), 0.5) === null, `${k}: exhaustLossDensity is null on a lump`);
  check(r.segByName['White piece'] === 1 && r.parts[r.segByName['Black piece']].kind === 'duct', `${k}: segByName finds the printed pieces`);
  // resolution: the duct integration has converged
  const fine = exhaustLossModel({ segments: runs[k].segs, ductSteps: 512 });
  check(rel(fine.total.Pa, r.total.Pa) < 1e-3, `${k}: converged in ductSteps (128 vs 512)`, `${r.total.Pa} vs ${fine.total.Pa}`);
  // no steps in the flush design
  check(!r.lumps.some((l) => l.kind === 'step'), `${k}: no area steps between segments (flush joints)`);
  // timing: construction only (the duct models are already built)
  const ts = [];
  for (let i = 0; i < 12; i++) { const t = performance.now(); exhaustLossModel({ segments: runs[k].segs }); ts.push(performance.now() - t); }
  ts.sort((a, b) => a - b);
  check(ts[6] <= 10, `${k}: construction ≤ 10 ms`, `median ${ts[6].toFixed(2)} ms`);
  r.timing = ts[6];
}

/* ================= 3. Q² scaling ================= */
for (const k of ['pvc100', 'pvc', 'flex']) {
  const base = res[k], segs = runs[k].segs;
  const frozen = exhaustLossModel({ segments: segs, Q: 0.050, nu: 3.0e-5 });   // 2Q at 2ν: every Re unchanged
  check(rel(frozen.total.Pa, 4 * base.total.Pa) < 1e-9, `${k}: exact Q² scaling at fixed Re (2Q, 2ν)`, `${frozen.total.Pa} vs ${4 * base.total.Pa}`);
  const fz = frozen.stations.every((s, i) => Math.abs(s.PaPerM - 4 * base.stations[i].PaPerM) <= 1e-9 * Math.max(1, s.PaPerM));
  check(fz, `${k}: station densities scale as Q² at fixed Re`);
  const dbl = exhaustLossModel({ segments: segs, Q: 0.050 }), ratio = dbl.total.Pa / base.total.Pa;
  check(ratio > 3.3 && ratio < 4, `${k}: at fixed ν, doubling Q multiplies the loss by 3.3–4 (Reynolds effect only)`, `${ratio.toFixed(3)}`);
  // and the departure from 4 is the Reynolds effect: switching the Re corrections off leaves only friction's
  const noRe = exhaustLossModel({ segments: segs, reCorr: false }), noRe2 = exhaustLossModel({ segments: segs, Q: 0.050, reCorr: false });
  const nf = (noRe2.total.Pa - noRe2.total.by.friction) / (noRe.total.Pa - noRe.total.by.friction);
  check(rel(nf, 4) < 1e-9, `${k}: with the Re corrections off, all but friction scale exactly as Q²`, `${nf}`);
}

/* ================= 4. hand calculations ================= */
{ // straight pipe: Darcy–Weisbach with an independent Colebrook (bisection), and Haaland as a sanity check
  for (const [D, L, rough, Q] of [[0.1036, 2.1643, 1.5e-6, 0.025], [0.1536, 2.1643, 1.5e-6, 0.025], [0.143, 2.0, 1e-3, 0.025], [0.1, 3, 5e-5, 0.08]]) {
    const r = exhaustLossModel({ Q, segments: [{ kind: 'pipe', name: 'p', L, D, rough }] });
    const A = Math.PI * D * D / 4, V = Q / A, Re = V * D / 1.5e-5, f = colebrookBisect(Re, rough / D), hand = f * L / D * q(V);
    check(rel(r.total.Pa, hand) < 1e-9, `pipe D ${D} L ${L} ε ${rough}: Darcy–Weisbach + Colebrook by hand`, `${r.total.Pa} vs ${hand}`);
    check(rel(r.total.Pa, haaland(Re, rough / D) * L / D * q(V)) < 0.03, `pipe D ${D}: within 3 % of Haaland`);
    check(rel(r.total.K, f * L / D) < 1e-9, `pipe D ${D}: K = fL/D on its own dynamic pressure`);
  }
  // laminar
  const rl = exhaustLossModel({ Q: 0.0001, segments: [{ kind: 'pipe', name: 'p', L: 1, D: 0.1 }] }), Vl = 0.0001 / (Math.PI * 0.0025), Rel = Vl * 0.1 / 1.5e-5;
  check(rel(rl.total.Pa, 64 / Rel * 10 * q(Vl)) < 1e-12, `laminar pipe (Re ${Rel.toFixed(0)}): 64/Re`);
  // flex compression: LBNL PDCF = 1 + 25.35 rc
  const f0 = exhaustLossModel({ segments: [{ kind: 'pipe', name: 'f', L: 2, D: 0.143, flex: true }] }), f4 = exhaustLossModel({ segments: [{ kind: 'pipe', name: 'f', L: 2, D: 0.143, flex: true, compression: 0.04 }] });
  check(rel(f4.total.Pa / f0.total.Pa, 1 + 25.35 * 0.04) < 1e-12, 'flex: 4 % compression multiplies friction by 1 + 25.35·0.04');
  const fl = f0.parts[0]; check(Math.abs(fl.rough - 1e-3) < 1e-15, 'flex: default roughness 1.0 mm');
}
{ // bends: planar arcs of known R/D (circular section unless stated); friction is checked separately
  const cases = [
    { R: 0.3, deg: 90, a: 0.1, b: 0.1, n: 2, Q: 1.2, note: 'R/D 1.5, high Re (k_Re = 1)', zeta: () => 0.21 / Math.sqrt(1.5) },
    { R: 0.15, deg: 90, a: 0.1, b: 0.1, n: 2, Q: 0.3, note: 'R/D 0.75, Re 2.5e5', zeta: (Re) => kRe3(Re) * 0.21 * 0.75 ** -2.5 },
    { R: 0.1036, deg: 90, a: 0.0518, b: 0.0518, n: 2, Q: 0.025, note: 'DN100, R/D 1.0, Re 2e4', zeta: (Re) => kRe3(Re) * 0.21 },
    { R: 0.2, deg: 45, a: 0.05, b: 0.05, n: 2, Q: 0.025, note: '45°, R/D 2', zeta: (Re) => kRe3(Re) * 0.9 * Math.sin(Math.PI / 4) * 0.21 / Math.sqrt(2) },
    { R: 0.2, deg: 180, a: 0.05, b: 0.05, n: 2, Q: 0.025, note: '180°, R/D 2', zeta: (Re) => kRe3(Re) * (0.7 + 0.35 * 2) * 0.21 / Math.sqrt(2) },
    { R: 0.3, deg: 90, a: 0.1, b: 0.05, n: 10, Q: 2.0, note: 'near-rectangular a0/b0 = 2 (C1 = 0.85), R/b0 3, high Re', zeta: () => 0.85 * 0.21 / Math.sqrt(3) },
    { R: 0.3, deg: 90, a: 0.025, b: 0.1, n: 10, Q: 2.0, note: 'near-rectangular a0/b0 = 0.25 (C1 = 1.30), R/b0 1.5', zeta: () => 1.30 * 0.21 / Math.sqrt(1.5) },
  ];
  for (const c of cases) {
    const d = arcDuct(c.R, c.deg, c.a, c.b, c.n), r = exhaustLossModel({ Q: c.Q, segments: [{ kind: 'duct', name: 'bend', L: d.L, at: d.at, rough: 1e-5 }] });
    const st = r.stations[0], V = st.v, Re = st.Re, zHand = c.zeta(Re), zMod = r.parts[0].by.bend / q(V);
    check(rel(zMod, zHand) < 2e-3, `bend ${c.deg}° ${c.note}: Idelchik ζ`, `model ${zMod.toFixed(5)} hand ${zHand.toFixed(5)} (Re ${Re.toFixed(0)})`);
    const fH = colebrookBisect(Re, 1e-5 / st.Dh) * d.L / st.Dh * q(V);
    check(rel(r.parts[0].by.friction, fH) < 1e-6, `bend ${c.deg}° ${c.note}: friction along the arc = f·L/Dh`);
    check(r.bends.length === 1 && Math.abs(r.bends[0].deg - c.deg) < 1e-6, `bend ${c.deg}°: found as one bend of the right angle`, `${r.bends.map((b) => b.deg.toFixed(3)).join(',')}`);
  }
  // an S (two opposite 45° arcs): two bends, each charged with A1(45°)
  const Rs = 0.2, a1 = arcDuct(Rs, 45, 0.05, 0.05, 2), L1 = a1.L, e1 = a1.at(1), c45 = Math.SQRT1_2;
  const c2 = [e1.C[0] - Rs * c45, 0, e1.C[2] + Rs * c45]; // centre of the return arc, on the other side
  const S = { L: 2 * L1, at: (u) => {
    const s = u * 2 * L1;
    if (s <= L1) return { ...a1.at(s / L1), s };
    const ps = Math.PI / 4 - (s - L1) / Rs, sp = Math.sin(ps), cp = Math.cos(ps); // heading eases back from 45° to 0
    return { C: [c2[0] + Rs * cp, 0, c2[2] - Rs * sp], T: [sp, 0, cp], Wd: [0, 1, 0], Hd: [-cp, 0, sp], a: 0.05, b: 0.05, n: 2, K: [-cp / Rs, 0, sp / Rs], s };
  } };
  const rs = exhaustLossModel({ segments: [{ kind: 'duct', name: 'S', L: S.L, at: S.at, rough: 1e-5 }] });
  const zS = rs.parts[0].by.bend / q(rs.stations[0].v), zOne = kRe3(rs.stations[0].Re) * 0.9 * Math.sin(Math.PI / 4) * 0.21 / Math.sqrt(2);
  check(rs.bends.length === 2 && rel(zS, 2 * zOne) < 3e-3, 'S-bend 45° + 45°: two bends, each A1(45°)', `${rs.bends.length} bends, ζ ${zS.toFixed(5)} vs ${(2 * zOne).toFixed(5)}`);
}
{ // shape change: a conical diffuser and a conical confuser against the whole-fitting correlations
  const th = (5 * Math.PI) / 180, r1 = 0.05, r2 = 0.075, Ld = (r2 - r1) / Math.tan(th), dd = coneDuct(r1, r2, Ld);
  const r = exhaustLossModel({ segments: [{ kind: 'duct', name: 'diffuser', L: Ld, at: dd.at }] }), V1 = 0.025 / (Math.PI * r1 * r1);
  const hand = Math.min(1.2, 3.2 * Math.tan(th) ** 1.25) * (1 - (r1 / r2) ** 2) ** 2 * q(V1);
  check(rel(r.parts[0].by.shape, hand) < 1e-6, 'conical diffuser 2θ = 10°, area ratio 2.25: Idelchik φ(1 − A1/A2)²', `${r.parts[0].by.shape} vs ${hand}`);
  check(r.parts[0].by.bend === 0, 'straight diffuser: no bend loss');
  const al = (30 * Math.PI) / 180, R1 = 0.06, R2 = 0.06 * Math.SQRT1_2, Lc = (R1 - R2) / Math.tan(al / 2), cd = coneDuct(R1, R2, Lc);
  const rc = exhaustLossModel({ segments: [{ kind: 'duct', name: 'confuser', L: Lc, at: cd.at }] }), V2 = 0.025 / (Math.PI * R2 * R2), n0 = 0.5;
  const P = (n) => -0.0125 * n ** 4 + 0.0224 * n ** 3 - 0.00723 * n ** 2 + 0.00444 * n - 0.00745;
  const handC = (P(1) - P(n0)) * (10 * al + 2 * Math.PI * al * al - al ** 3) * q(V2);
  check(rel(rc.parts[0].by.shape, handC) < 1e-6, 'conical confuser 30°, n0 = 0.5: Idelchik diagram 3-7', `${rc.parts[0].by.shape} vs ${handC}`);
  const beta = Math.SQRT1_2, lam = 1 + 0.622 * (30 / 180) ** 0.8 * (1 - 0.215 * beta ** 2 - 0.785 * beta ** 5), Kren = 0.0696 * Math.sin(al / 2) * (1 - beta ** 5) * lam * lam + (lam - 1) ** 2;
  check(Math.abs(rc.parts[0].by.shape / q(V2) - Kren) / Kren < 0.25, 'conical confuser: within 25 % of Rennels & Hudson', `${(rc.parts[0].by.shape / q(V2)).toFixed(4)} vs ${Kren.toFixed(4)}`);
}
{ // screen and exit
  for (const [a, b, open, Q] of [[0.0225, 0.0975, 0.6, 0.025], [0.0225, 0.1175, 0.6, 0.025], [0.0225, 0.0975, 0.5, 0.04], [0.05, 0.05, 0.7, 0.2]]) {
    const r = exhaustLossModel({ Q, meshOpen: open, segments: [{ kind: 'screen', name: 'm', a, b, n: 10 }, { kind: 'exit', name: 'o', a, b, n: 10 }] });
    const K10 = 4 * Math.exp(2 * lnG(1.1) - lnG(1.2)), A = K10 * a * b, V = Q / A, ReW = V / open * 0.00028 / 1.5e-5;
    check(rel(r.parts[0].Pa, idelchikScreen(open, ReW) * q(V)) < 1e-9, `mesh ${(open * 100).toFixed(0)} % open, Re_w ${ReW.toFixed(0)}: Idelchik by hand`, `${r.parts[0].Pa} vs ${idelchikScreen(open, ReW) * q(V)}`);
    check(rel(r.parts[1].Pa, q(V)) < 1e-9, `exit: one dynamic pressure at ${V.toFixed(2)} m/s`);
  }
  const re = exhaustLossModel({ exitAlpha: 1.08, segments: [{ kind: 'exit', name: 'o', a: 0.05, b: 0.05, n: 2 }] });
  check(rel(re.total.Pa, 1.08 * q(0.025 / (Math.PI * 0.0025))) < 1e-12, 'exit: exitAlpha scales it');
}
function lnG(z) { // independent lnΓ (Stirling with 8 terms after shifting z up by 8)
  let s = 0; while (z < 8) { s -= Math.log(z); z += 1; }
  const z2 = 1 / (z * z);
  return s + (z - 0.5) * Math.log(z) - z + 0.5 * Math.log(2 * Math.PI) + (1 / z) * (1 / 12 - z2 * (1 / 360 - z2 * (1 / 1260 - z2 / 1680)));
}
{ // steps: a mismatched joint is charged as a lump (Borda–Carnot / Idelchik sudden contraction)
  const r = exhaustLossModel({ segments: [{ kind: 'pipe', name: 'a', L: 0.1, D: 0.1 }, { kind: 'pipe', name: 'b', L: 0.1, D: 0.15 }, { kind: 'pipe', name: 'c', L: 0.1, D: 0.1 }] });
  const A1 = Math.PI * 0.0025, A2 = Math.PI * 0.075 ** 2, V1 = 0.025 / A1, V2 = 0.025 / A2;
  const st = r.lumps.filter((l) => l.kind === 'step');
  check(st.length === 2 && rel(st[0].Pa, 0.6 * (V1 - V2) ** 2) < 1e-12 && rel(st[1].Pa, 0.5 * (1 - A1 / A2) ** 0.75 * q(V1)) < 1e-12, 'steps: Borda–Carnot expansion and sudden contraction', st.map((l) => l.Pa.toFixed(4)).join(', '));
  check(rel(r.stations[r.stations.length - 1].cumPa + r.lumps.reduce((a, l) => a + l.Pa, 0), r.total.Pa) < 1e-12, 'steps: cumPa + lumps = total');
}
{ // bad input
  check(!exhaustLossModel({ segments: [] }).ok, 'no segments → ok:false');
  check(!exhaustLossModel({ segments: [{ kind: 'nozzle' }] }).ok, 'unknown kind → ok:false');
  check(!exhaustLossModel({ meshOpen: 1.2, segments: [{ kind: 'pipe', L: 1, D: 0.1 }] }).ok, 'meshOpen > 1 → ok:false');
}

/* ================= 5. tables ================= */
const pc = (x, t) => `${((100 * x) / t).toFixed(0)} %`, f2 = (x) => x.toFixed(2), MECH = ['friction', 'bend', 'shape', 'screen', 'exit'];
function table(k, title) {
  const r = res[k];
  out(`\n### ${title}: ${f2(r.total.Pa)} Pa at ${(r.Q * 1000).toFixed(0)} L/s (K ${r.total.K.toFixed(2)} on the pipe's ${r.qRef.Pa.toFixed(2)} Pa)\n`);
  out('| part | Pa | % | friction | bend | shape | mesh | exit |');
  out('|---|---|---|---|---|---|---|---|');
  for (const g of r.groups) out(`| ${g.name} | ${f2(g.Pa)} | ${pc(g.Pa, r.total.Pa)} | ${MECH.map((m) => (g.by[m] ? f2(g.by[m]) : '–')).join(' | ')} |`);
  const tb = r.total.by;
  out(`| **total** | **${f2(r.total.Pa)}** | 100 % | ${MECH.map((m) => `${f2(tb[m])} (${pc(tb[m], r.total.Pa)})`).join(' | ')} |`);
}
out('\n## Loss budget at 25 L/s (planner defaults: white Lz 0.22, gap auto; black Lb 0.274)');
for (const k of ['pvc100', 'pvc', 'flex']) table(k, `${ROUTES[k]} (gap ${Math.round(runs[k].gap * 1000)} mm, slot 50 × ${Math.round(runs[k].slotH * 1000)})`);
table('pvc100_240', 'DN100 PVC with the old 50 × 240 slot');
{
  const a = res.pvc100, b = res.pvc100_240;
  out('\n### DN100: 50 × 200 slot (new) against 50 × 240 (old)\n');
  out('| part | 50 × 200 | 50 × 240 | change |');
  out('|---|---|---|---|');
  for (let i = 0; i < a.groups.length; i++) out(`| ${a.groups[i].name} | ${f2(a.groups[i].Pa)} | ${f2(b.groups[i].Pa)} | ${(b.groups[i].Pa - a.groups[i].Pa >= 0 ? '+' : '')}${f2(b.groups[i].Pa - a.groups[i].Pa)} |`);
  out(`| **total** | **${f2(a.total.Pa)}** | **${f2(b.total.Pa)}** | **${f2(b.total.Pa - a.total.Pa)} (${pc(b.total.Pa - a.total.Pa, a.total.Pa)})** |`);
  const v = (r) => r.parts.find((p) => p.kind === 'exit').V;
  out(`\noutlet velocity ${v(a).toFixed(2)} → ${v(b).toFixed(2)} m/s; black piece turning ${a.parts.find((p) => p.name === 'Black piece').turnDeg.toFixed(0)}° → ${b.parts.find((p) => p.name === 'Black piece').turnDeg.toFixed(0)}°, min R/D ${a.parts.find((p) => p.name === 'Black piece').minRD.toFixed(2)} → ${b.parts.find((p) => p.name === 'Black piece').minRD.toFixed(2)}`);
}
out('\n### The bends (Idelchik ζ = kRe·A1·B1·C1, charged at the local dynamic pressure)\n');
out('| route | piece | u | turning | A1 | min R/D | Pa |');
out('|---|---|---|---|---|---|---|');
for (const k of ['pvc100', 'pvc', 'flex', 'pvc100_240']) for (const b of res[k].bends) if (b.deg > 2) out(`| ${k === 'pvc100_240' ? 'DN100, 240 slot' : ROUTES[k]} | ${b.name} | ${b.uStart.toFixed(2)}–${b.uEnd.toFixed(2)} | ${b.deg.toFixed(0)}° | ${b.A1.toFixed(2)} | ${b.minRD.toFixed(2)} | ${f2(b.Pa)} |`);
out('\n### Where the heatmap peaks (largest loss density on each printed piece)\n');
out('| route | piece | u | s mm | Pa/m | friction | bend | shape | R/D | V m/s |');
out('|---|---|---|---|---|---|---|---|---|---|');
for (const k of ['pvc100', 'pvc', 'flex']) {
  const r = res[k];
  r.parts.forEach((p, sgi) => {
    if (p.kind !== 'duct') return;
    const [i0, i1] = r.segRange[sgi];
    let m = i0; for (let i = i0; i <= i1; i++) if (r.stations[i].PaPerM > r.stations[m].PaPerM) m = i;
    const s = r.stations[m];
    out(`| ${ROUTES[k]} | ${p.name} | ${s.u.toFixed(3)} | ${(s.s * 1000).toFixed(0)} | ${s.PaPerM.toFixed(1)} | ${s.by.friction.toFixed(1)} | ${s.by.bend.toFixed(1)} | ${s.by.shape.toFixed(2)} | ${isFinite(s.RD) ? s.RD.toFixed(2) : '–'} | ${s.v.toFixed(2)} |`);
  });
}
out('\n### Sensitivity\n');
{
  out('| case | DN100 (200) | DN100 (240) | DN150 PVC | Ø150 flex |');
  out('|---|---|---|---|---|');
  const keys = ['pvc100', 'pvc100_240', 'pvc', 'flex'];
  const row = (label, fn) => out(`| ${label} | ${keys.map((k) => f2(fn(k))).join(' | ')} |`);
  row('**base (mesh 60 % open)**', (k) => res[k].total.Pa);
  for (const mo of [0.40, 0.50, 0.70]) row(`mesh ${(mo * 100).toFixed(0)} % open`, (k) => exhaustLossModel({ segments: runs[k].segs, meshOpen: mo }).total.Pa);
  row('no mesh', (k) => exhaustLossModel({ segments: runs[k].segs.filter((s) => s.kind !== 'screen') }).total.Pa);
  for (const Q of [0.015, 0.020, 0.030, 0.040]) row(`Q = ${(Q * 1000).toFixed(0)} L/s`, (k) => exhaustLossModel({ segments: runs[k].segs, Q }).total.Pa);
  row('exponent n in Δp ∝ Qⁿ (15–40 L/s)', (k) => Math.log(exhaustLossModel({ segments: runs[k].segs, Q: 0.04 }).total.Pa / exhaustLossModel({ segments: runs[k].segs, Q: 0.015 }).total.Pa) / Math.log(40 / 15));
  row('Re corrections off (Idelchik at Re ≥ 2e5)', (k) => exhaustLossModel({ segments: runs[k].segs, reCorr: false }).total.Pa);
  row('printed walls ε 0.03 mm', (k) => exhaustLossModel({ segments: buildRoute(runs[k].route, { slotH: runs[k].slotH, printRough: 3e-5 }).segs }).total.Pa);
  row('printed walls ε 0.3 mm', (k) => exhaustLossModel({ segments: buildRoute(runs[k].route, { slotH: runs[k].slotH, printRough: 3e-4 }).segs }).total.Pa);
  row('exit α 1.08 (turbulent profile)', (k) => exhaustLossModel({ segments: runs[k].segs, exitAlpha: 1.08 }).total.Pa);
  row('black top kept straight (topFree off)', (k) => exhaustLossModel({ segments: buildRoute(runs[k].route, { slotH: runs[k].slotH, topFree: false }).segs }).total.Pa);
  out('');
  const fx = (o) => exhaustLossModel({ segments: buildRoute('flex', o).segs }), fb = res.flex.total.Pa, flexPart = (r) => r.groups.find((g) => g.name === 'Ø150 insulated flex').Pa;
  out('| flex variant | flex Pa | total Pa |');
  out('|---|---|---|');
  out(`| fully extended, ε 1.0 mm, bore 143 (base) | ${f2(flexPart(res.flex))} | ${f2(fb)} |`);
  for (const [lab, o] of [['ε 4.6 mm (ASHRAE upper bound)', { flexRough: 4.6e-3 }], ['4 % compressed (LBNL: ×2.0)', { compression: 0.04 }], ['13.8 % compressed (LBNL "normal stretch")', { compression: 0.138 }], ['bore 150 instead of 143', { flexD: 0.150 }]]) { const r = fx(o); out(`| ${lab} | ${f2(flexPart(r))} | ${f2(r.total.Pa)} |`); }
}
out(`\nconstruction (warm, median of 12): ${Object.entries(res).map(([k, r]) => `${k} ${r.timing.toFixed(2)} ms`).join(', ')}; stations: ${Object.entries(res).map(([k, r]) => `${k} ${r.stations.length}`).join(', ')}`);
out(`white gaps: ${['pvc100', 'pvc', 'flex'].map((k) => `${k} ${Math.round(runs[k].gap * 1000)} mm`).join(', ')}; pipe ${runs.pvc.Lpipe.toFixed(4)} m, spigot+cap bore ${runs.pvc.Lspig.toFixed(3)} m`);

console.log(`\n${passes} checks passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
