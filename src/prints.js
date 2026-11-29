/* ---------------------------------------------------------------------------------------------
   Printable parts for the bathroom exhaust: each one built directly as a single closed, consistently
   wound triangle mesh (no booleans), so the same geometry is drawn in the scene and exported as
   STEP (faceted B-rep) and STL for the slicer. Units inside: metres, world axes. Exports: millimetres.
   --------------------------------------------------------------------------------------------- */

class SolidBuilder {
  constructor() { this.v = []; this.t = []; this.map = new Map(); }
  vert(p) {
    const k = `${Math.round(p[0] * 1e6)},${Math.round(p[1] * 1e6)},${Math.round(p[2] * 1e6)}`;
    let i = this.map.get(k);
    if (i === undefined) { i = this.v.length; this.v.push([p[0], p[1], p[2]]); this.map.set(k, i); }
    return i;
  }
  // add a triangle, wound so its normal points along `dir` (a vector, or a function of the centroid)
  tri(a, b, c, dir) {
    const A = this.v[a], B = this.v[b], C = this.v[c];
    if (a === b || b === c || a === c) return;
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    if (n[0] * n[0] + n[1] * n[1] + n[2] * n[2] < 1e-18) return;
    const ce = [(A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3, (A[2] + B[2] + C[2]) / 3];
    const d = typeof dir === 'function' ? dir(ce) : dir;
    if (n[0] * d[0] + n[1] * d[1] + n[2] * d[2] >= 0) this.t.push(a, b, c); else this.t.push(a, c, b);
  }
  // join two rings (same length) with quads; `side` +1 = normals away from the local axis, -1 = towards it.
  // skip(i) leaves out the quad between point i and i+1
  strip(rA, rB, side, skip) {
    const n = rA.length, ia = rA.map((p) => this.vert(p)), ib = rB.map((p) => this.vert(p));
    const ca = centroid(rA), cb = centroid(rB);
    for (let i = 0; i < n; i++) {
      if (skip && skip(i)) continue;
      const j = (i + 1) % n;
      const ax = [(ca[0] + cb[0]) / 2, (ca[1] + cb[1]) / 2, (ca[2] + cb[2]) / 2];
      const dir = (ce) => { const d = [ce[0] - ax[0], ce[1] - ax[1], ce[2] - ax[2]]; return [d[0] * side, d[1] * side, d[2] * side]; };
      // split each quad along its shorter diagonal
      const d1 = dist(rA[i], rB[j]), d2 = dist(rA[j], rB[i]);
      if (d1 <= d2) { this.tri(ia[i], ib[i], ib[j], dir); this.tri(ia[i], ib[j], ia[j], dir); }
      else { this.tri(ia[i], ib[i], ia[j], dir); this.tri(ia[j], ib[i], ib[j], dir); }
    }
  }
  // a planar face: outer loop + holes (arrays of 3D points), triangulated in the plane with normal `nrm`
  face(outer, holes, nrm) {
    const ax = Math.abs(nrm[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
    const e1 = norm(cross(ax, nrm)), e2 = cross(nrm, e1);
    const to2 = (p) => new THREE.Vector2(p[0] * e1[0] + p[1] * e1[1] + p[2] * e1[2], p[0] * e2[0] + p[1] * e2[1] + p[2] * e2[2]);
    const pts = [...outer, ...holes.flat()];
    const idx = pts.map((p) => this.vert(p));
    const tris = THREE.ShapeUtils.triangulateShape(outer.map(to2), holes.map((h) => h.map(to2)));
    for (const [a, b, c] of tris) this.tri(idx[a], idx[b], idx[c], nrm);
  }
  // ring strip between two loops that lie in one plane (an annulus); n = plane normal
  annulus(rA, rB, nrm) {
    const ia = rA.map((p) => this.vert(p)), ib = rB.map((p) => this.vert(p)), n = rA.length;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.tri(ia[i], ib[i], ib[j], nrm); this.tri(ia[i], ib[j], ia[j], nrm); }
  }
  // check: every edge used exactly twice, once each way
  check() {
    const e = new Map();
    for (let i = 0; i < this.t.length; i += 3) for (let k = 0; k < 3; k++) {
      const a = this.t[i + k], b = this.t[i + (k + 1) % 3], key = `${a},${b}`;
      e.set(key, (e.get(key) || 0) + 1);
    }
    let bad = 0;
    for (const [key, c] of e) { const [a, b] = key.split(','); if (c !== 1 || e.get(`${b},${a}`) !== 1) bad++; }
    let vol = 0;
    for (let i = 0; i < this.t.length; i += 3) { const A = this.v[this.t[i]], B = this.v[this.t[i + 1]], C = this.v[this.t[i + 2]]; vol += (A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0])) / 6; }
    return { badEdges: bad, volume: vol, tris: this.t.length / 3 };
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.v.flat(), 3));
    g.setIndex(this.t.slice());
    return g;
  }
}
function centroid(r) { const c = [0, 0, 0]; for (const p of r) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; } return c.map((v) => v / r.length); }
function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function norm(a) { const l = Math.hypot(...a); return a.map((v) => v / l); }

// a rounded rectangle in a plane z = const (x right, y up), sampled at RR_N points evenly spaced along its outline,
// starting at the middle of the top edge and running anticlockwise. Evenly spaced points pair up with evenly spaced
// points on a circle (circleLike), so the round ends stay truly round and every loft is smooth
const RR_N = 128;
function rrOffsets(w, h, rT, rB) {
  const hw = w / 2, hh = h / 2, dense = [];
  const line = (n, x0, y0, x1, y1) => { for (let i = 0; i < n; i++) dense.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]); };
  const arc = (n, cx, cy, r, a0, a1) => { for (let i = 0; i < n; i++) { const a = a0 + ((a1 - a0) * i) / n; dense.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } };
  line(200, 0, hh, -hw + rT, hh); arc(60, -hw + rT, hh - rT, rT, Math.PI / 2, Math.PI);
  line(400, -hw, hh - rT, -hw, -hh + rB); arc(60, -hw + rB, -hh + rB, rB, Math.PI, 1.5 * Math.PI);
  line(400, -hw + rB, -hh, hw - rB, -hh); arc(60, hw - rB, -hh + rB, rB, 1.5 * Math.PI, 2 * Math.PI);
  line(400, hw, -hh + rB, hw, hh - rT); arc(60, hw - rT, hh - rT, rT, 0, Math.PI / 2);
  line(200, hw - rT, hh, 0, hh);
  dense.push([0, hh]);
  const cum = [0];
  for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const L = cum[cum.length - 1], out = [];
  let j = 0;
  for (let k = 0; k < RR_N; k++) {
    const s = (L * k) / RR_N;
    while (cum[j + 1] < s) j++;
    const f = (s - cum[j]) / (cum[j + 1] - cum[j] || 1);
    out.push([dense[j][0] + (dense[j + 1][0] - dense[j][0]) * f, dense[j][1] + (dense[j + 1][1] - dense[j][1]) * f]);
  }
  return out;
}
// the contiguous run of points on the flat top (by index, running from the right end to the left end)
function topRun(offs) {
  const hh = Math.max(...offs.map((p) => p[1])), on = (i) => Math.abs(offs[i][1] - hh) < 1e-9;
  let a = 0; while (on((a - 1 + RR_N) % RR_N)) a = (a - 1 + RR_N) % RR_N;
  const run = []; for (let i = a; on(i % RR_N) && run.length < RR_N; i++) run.push(i % RR_N);
  return run;
}
// evenly spaced points on a circle of radius r, starting at the top and running anticlockwise
function circleLike(offs, r) { return offs.map((_, k) => { const a = Math.PI / 2 + (2 * Math.PI * k) / RR_N; return [r * Math.cos(a), r * Math.sin(a)]; }); }
function placeRing(offs, cx, cy, z) { return offs.map(([x, y]) => [cx + x, cy + y, z]); }
function lerpOffs(A, B, a) { return A.map((p, i) => [p[0] + (B[i][0] - p[0]) * a, p[1] + (B[i][1] - p[1]) * a]); }
// circle in a horizontal plane y = const, centre (cx, cz)
function hCircle(cx, y, cz, r, n) { return Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI; return [cx + r * Math.cos(a), y, cz + r * Math.sin(a)]; }); }
const smooth01 = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

/* PRINT 1: the ceiling shoe (white).
   A flat-topped plenum under the old grille, with a Ø149 spigot up into the bathroom duct, sweeping smoothly
   forward and across into a round socket (PVC) or spigot (flex) on the axis of the run. */
function shoeSolid(p) {
  const { H, xv, zv, xe, ye, zE, rOut, rIn, t, W0 } = p;
  const D0 = p.D0 ?? Math.max(2 * rOut, 0.11);
  const zBack = zv - (p.back ?? 0.095), zTurn = zv + (p.turn ?? 0.095), zSock = zE - (p.sock ?? 0.05);
  const rT = p.rT ?? 0.02, rB = Math.min(D0 / 2 - 0.002, 0.075);
  const cyA = H - D0 / 2;
  const oA = rrOffsets(W0, D0, rT, rB), iA = rrOffsets(W0 - 2 * t, D0 - 2 * t, rT - t, rB - t);
  const oC = circleLike(oA, rOut), iC = circleLike(iA, rIn);
  const B = new SolidBuilder();
  const M = 28;
  const ringsO = [], ringsI = [];
  for (let j = 0; j <= M; j++) {
    const z = zTurn + ((zSock - zTurn) * j) / M, a = smooth01(j / M);
    const cx = xv + (xe - xv) * a, cy = cyA + (ye - cyA) * a;
    ringsO.push(placeRing(lerpOffs(oA, oC, a), cx, cy, z));
    ringsI.push(placeRing(lerpOffs(iA, iC, a), cx, cy, z));
  }
  ringsO.push(placeRing(oC, xe, ye, zE)); ringsI.push(placeRing(iC, xe, ye, zE));
  const R0 = placeRing(oA, xv, cyA, zBack), R0i = placeRing(iA, xv, cyA, zBack + t);
  const TOP = topRun(oA), TOPi = topRun(iA);
  const top = new Set(TOP.slice(0, -1)), topI = new Set(TOPi.slice(0, -1)); // quads along the flat top are replaced by the lid
  // outer: back cap, hull under the lid, lid with the spigot hole, loft, socket
  B.face(R0, [], [0, 0, -1]);
  B.strip(R0, ringsO[0], 1, (i) => top.has(i));
  const hs = p.hs ?? 0.04, nH = 64, rSo = p.spOut, rSi = p.spIn;
  const lidO = [...TOP.map((i) => R0[i]), ...TOP.slice().reverse().map((i) => ringsO[0][i])];
  const holeO = hCircle(xv, H, zv, rSo, nH);
  B.face(lidO, [holeO], [0, 1, 0]);
  for (let j = 0; j < ringsO.length - 1; j++) B.strip(ringsO[j], ringsO[j + 1], 1);
  // inner (the air side), wound the other way
  B.face(R0i, [], [0, 0, 1]);
  B.strip(R0i, ringsI[0], -1, (i) => topI.has(i));
  const lidI = [...TOPi.map((i) => R0i[i]), ...TOPi.slice().reverse().map((i) => ringsI[0][i])];
  const holeI = hCircle(xv, H - t, zv, rSi, nH);
  B.face(lidI, [holeI], [0, -1, 0]);
  for (let j = 0; j < ringsI.length - 1; j++) B.strip(ringsI[j], ringsI[j + 1], -1);
  // socket mouth
  B.annulus(ringsO[ringsO.length - 1], ringsI[ringsI.length - 1], [0, 0, 1]);
  // spigot up into the bathroom duct
  const spO1 = hCircle(xv, H + hs, zv, rSo, nH), spI1 = hCircle(xv, H + hs, zv, rSi, nH);
  B.strip(holeO, spO1, 1);
  B.strip(holeI, spI1, -1);
  B.annulus(spO1, spI1, [0, 1, 0]);
  return B;
}

/* PRINT 2: the slot transition (black). Round socket (PVC) or spigot (flex) on the run's axis, sweeping into
   the 50 × 240 slot, with a flange that stops on the end of the stainless sleeve and a spigot into it. */
function transitionSolid(p) {
  const { xr, yT, zT, rOut, rIn, t, S, slotW, slotH, W } = p;
  const zF0 = S.z0 - 0.002 - 0.004, zF1 = S.z0 - 0.002, zS = zF1 + 0.038;
  const spW = slotW - 0.001, spH = slotH - 0.001;                        // spigot outside: 1 mm clearance in the slot
  const R3 = rrOffsets(spW - 2 * t, spH - 2 * t, 0.002, 0.002);         // air passage, constant through flange + spigot
  const R2 = rrOffsets(spW, spH, 0.003, 0.003);
  const R1 = rrOffsets(spW, spH, 0.004, 0.004);                         // body at the flange
  const fx0 = S.x0 - 0.006, fx1 = Math.min(W - 0.004, S.x1 + 0.006);
  const FO = rrOffsets(fx1 - fx0, (S.y1 - S.y0) + 0.016, 0.006, 0.006);
  const fcx = (fx0 + fx1) / 2, cx = S.xc, cy = (S.y0 + S.y1) / 2;
  const oC = circleLike(R1, rOut), iC = circleLike(R3, rIn);
  const B = new SolidBuilder();
  const M = 32, ringsO = [placeRing(oC, xr, yT, zT - 0.05)], ringsI = [placeRing(iC, xr, yT, zT - 0.05)];
  for (let j = 0; j <= M; j++) {
    const z = zT + ((zF0 - zT) * j) / M, a = smooth01(j / M);
    const x = xr + (cx - xr) * a, y = yT + (cy - yT) * a;
    ringsO.push(placeRing(lerpOffs(oC, R1, a), x, y, z));
    ringsI.push(placeRing(lerpOffs(iC, R3, a), x, y, z));
  }
  for (let j = 0; j < ringsO.length - 1; j++) B.strip(ringsO[j], ringsO[j + 1], 1);
  for (let j = 0; j < ringsI.length - 1; j++) B.strip(ringsI[j], ringsI[j + 1], -1);
  B.annulus(ringsO[0], ringsI[0], [0, 0, -1]);                         // round mouth
  // flange: back face, edge, front face
  const F0 = placeRing(FO, fcx, cy, zF0), F1 = placeRing(FO, fcx, cy, zF1);
  const lastO = ringsO[ringsO.length - 1];
  B.annulus(lastO, F0, [0, 0, -1]);
  B.strip(F0, F1, 1);
  const S0 = placeRing(R2, cx, cy, zF1), S1 = placeRing(R2, cx, cy, zS);
  B.annulus(F1, S0, [0, 0, 1]);
  B.strip(S0, S1, 1);
  const I1 = placeRing(R3, cx, cy, zS);
  B.annulus(S1, I1, [0, 0, 1]);
  B.strip(ringsI[ringsI.length - 1], I1, -1);
  return B;
}

/* PRINT 3: the outlet cowl (black). Slides 8 mm over the outside end of the sleeve and turns the air down. */
function cowlSolid(p) {
  const { S, zLeg, t } = p;
  const x0 = S.x0 - 0.001 - t, x1 = S.x1 + 0.001 + t, yt = S.y1 + 0.001 + t, yb = S.y0 - 0.07, zb = S.z1 - 0.008, zf = zLeg + 0.075;
  const xi0 = x0 + t, xi1 = x1 - t, yti = yt - t, zfi = zf - t;
  const B = new SolidBuilder();
  const P = (x, y, z) => [x, y, z];
  B.face([P(x0, yt, zb), P(x1, yt, zb), P(x1, yt, zf), P(x0, yt, zf)], [], [0, 1, 0]);              // top
  B.face([P(x0, yb, zf), P(x1, yb, zf), P(x1, yt, zf), P(x0, yt, zf)], [], [0, 0, 1]);              // front
  B.face([P(x0, yb, zb), P(x0, yt, zb), P(x0, yt, zf), P(x0, yb, zf)], [], [-1, 0, 0]);             // left
  B.face([P(x1, yb, zb), P(x1, yb, zf), P(x1, yt, zf), P(x1, yt, zb)], [], [1, 0, 0]);              // right
  B.face([P(x0, yb, zb), P(xi0, yb, zb), P(xi0, yti, zb), P(xi1, yti, zb), P(xi1, yb, zb), P(x1, yb, zb), P(x1, yt, zb), P(x0, yt, zb)], [], [0, 0, -1]); // back rim
  B.face([P(x0, yb, zb), P(x0, yb, zf), P(x1, yb, zf), P(x1, yb, zb), P(xi1, yb, zb), P(xi1, yb, zfi), P(xi0, yb, zfi), P(xi0, yb, zb)], [], [0, -1, 0]); // bottom rim
  B.face([P(xi0, yti, zb), P(xi0, yti, zfi), P(xi1, yti, zfi), P(xi1, yti, zb)], [], [0, -1, 0]);   // inside top
  B.face([P(xi0, yb, zfi), P(xi0, yti, zfi), P(xi1, yti, zfi), P(xi1, yb, zfi)], [], [0, 0, -1]);   // inside front
  B.face([P(xi0, yb, zb), P(xi0, yb, zfi), P(xi0, yti, zfi), P(xi0, yti, zb)], [], [1, 0, 0]);      // inside left
  B.face([P(xi1, yb, zb), P(xi1, yti, zb), P(xi1, yti, zfi), P(xi1, yb, zfi)], [], [-1, 0, 0]);     // inside right
  return B;
}

/* ---- export ---- */
function solidMM(B) { // vertices in mm, shifted so the part sits at the origin
  const mn = [Infinity, Infinity, Infinity];
  for (const v of B.v) for (let k = 0; k < 3; k++) mn[k] = Math.min(mn[k], v[k]);
  return { v: B.v.map((v) => v.map((c, k) => (c - mn[k]) * 1000)), t: B.t };
}
function toSTL(B, name) {
  const { v, t } = solidMM(B), n = t.length / 3;
  const buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
  const head = `${name} (millimetres) from the Brew Nook planner`.slice(0, 79);
  for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i) & 127);
  dv.setUint32(80, n, true);
  let o = 84;
  for (let i = 0; i < t.length; i += 3) {
    const A = v[t[i]], Bv = v[t[i + 1]], C = v[t[i + 2]];
    const nn = norm(cross([Bv[0] - A[0], Bv[1] - A[1], Bv[2] - A[2]], [C[0] - A[0], C[1] - A[1], C[2] - A[2]]));
    for (const q of [nn, A, Bv, C]) for (let k = 0; k < 3; k++) { dv.setFloat32(o, q[k], true); o += 4; }
    dv.setUint16(o, 0, true); o += 2;
  }
  return new Uint8Array(buf);
}
function toSTEP(B, name, fileName) {
  const { v, t } = solidMM(B);
  const L = [];
  let id = 0;
  const e = (s) => { id++; L.push(`#${id}=${s};`); return id; };
  const f = (x) => { const s = (Math.abs(x) < 5e-7 ? 0 : x).toFixed(4); return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '.') : `${s}.`; };
  const ctx = e("APPLICATION_CONTEXT('core data for automotive mechanical design processes')");
  e(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#${ctx})`);
  const pctx = e(`PRODUCT_CONTEXT('',#${ctx},'mechanical')`);
  const prod = e(`PRODUCT('${name}','${name}','',(#${pctx}))`);
  e(`PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(#${prod}))`);
  const pdf = e(`PRODUCT_DEFINITION_FORMATION('','',#${prod})`);
  const pdc = e(`PRODUCT_DEFINITION_CONTEXT('part definition',#${ctx},'design')`);
  const pd = e(`PRODUCT_DEFINITION('design','',#${pdf},#${pdc})`);
  const pds = e(`PRODUCT_DEFINITION_SHAPE('','',#${pd})`);
  const mm = e('( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) )');
  const rad = e('( NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.) )');
  const sr = e('( NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT() )');
  const unc = e(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-03),#${mm},'distance_accuracy_value','confusion accuracy')`);
  const gctx = e(`( GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#${unc})) GLOBAL_UNIT_ASSIGNED_CONTEXT((#${mm},#${rad},#${sr})) REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY') )`);
  const o0 = e('CARTESIAN_POINT(\'\',(0.,0.,0.))'), dz = e("DIRECTION('',(0.,0.,1.))"), dx = e("DIRECTION('',(1.,0.,0.))");
  const ax0 = e(`AXIS2_PLACEMENT_3D('',#${o0},#${dz},#${dx})`);
  const pts = v.map((p) => e(`CARTESIAN_POINT('',(${f(p[0])},${f(p[1])},${f(p[2])}))`));
  const faces = [];
  for (let i = 0; i < t.length; i += 3) {
    const A = v[t[i]], Bv = v[t[i + 1]], C = v[t[i + 2]];
    const n = norm(cross([Bv[0] - A[0], Bv[1] - A[1], Bv[2] - A[2]], [C[0] - A[0], C[1] - A[1], C[2] - A[2]]));
    const ref = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const xd = norm(cross(cross(n, ref), n)).map((c) => -c);
    const loop = e(`POLY_LOOP('',(#${pts[t[i]]},#${pts[t[i + 1]]},#${pts[t[i + 2]]}))`);
    const bnd = e(`FACE_OUTER_BOUND('',#${loop},.T.)`);
    const nd = e(`DIRECTION('',(${f(n[0])},${f(n[1])},${f(n[2])}))`), xdd = e(`DIRECTION('',(${f(xd[0])},${f(xd[1])},${f(xd[2])}))`);
    const pl = e(`PLANE('',#${e(`AXIS2_PLACEMENT_3D('',#${pts[t[i]]},#${nd},#${xdd})`)})`);
    faces.push(e(`FACE_SURFACE('',(#${bnd}),#${pl},.T.)`));
  }
  const shell = e(`CLOSED_SHELL('',(${faces.map((x) => `#${x}`).join(',')}))`);
  const brep = e(`FACETED_BREP('${name}',#${shell})`);
  const rep = e(`FACETED_BREP_SHAPE_REPRESENTATION('${name}',(#${ax0},#${brep}),#${gctx})`);
  e(`SHAPE_DEFINITION_REPRESENTATION(#${pds},#${rep})`);
  const now = new Date().toISOString().slice(0, 19);
  return ['ISO-10303-21;', 'HEADER;', `FILE_DESCRIPTION(('${name}'),'2;1');`,
    `FILE_NAME('${fileName}','${now}',('Brew Nook planner'),(''),'Brew Nook planner','Brew Nook planner','');`,
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));", 'ENDSEC;', 'DATA;', ...L, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
}
// a plain (stored, uncompressed) zip
function makeZip(files) {
  const crcT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc = (d) => { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = crcT[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const enc = new TextEncoder(), parts = [], cent = [];
  let off = 0;
  for (const { name, data } of files) {
    const d = typeof data === 'string' ? enc.encode(data) : data, nm = enc.encode(name), c = crc(d);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint32(14, c, true); lh.setUint32(18, d.length, true); lh.setUint32(22, d.length, true); lh.setUint16(26, nm.length, true);
    parts.push(new Uint8Array(lh.buffer), nm, d);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint32(16, c, true); ch.setUint32(20, d.length, true); ch.setUint32(24, d.length, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
    cent.push(new Uint8Array(ch.buffer), nm);
    off += 30 + nm.length + d.length;
  }
  const cs = cent.reduce((a, b) => a + b.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cs, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...cent, new Uint8Array(end.buffer)], { type: 'application/zip' });
}
