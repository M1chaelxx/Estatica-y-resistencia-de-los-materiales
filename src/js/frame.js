/* Motor de pórticos planos (rigidez directa, Euler-Bernoulli + axial). Sistema global: x derecha, y arriba.
 * Cada barra va de un nudo a otro; su eje local x apunta de inicio a fin y local y = giro antihorario de x.
 * En local, cada barra se trata como una viga: V+ , M+ (tracciona la fibra -y local), N+ tracción. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js')); else root.FrameEngine = factory(root.BeamEngine); })(typeof self !== 'undefined' ? self : this, function (B) {
  'use strict';
  const GL3 = [[-Math.sqrt(0.6), 5 / 9], [0, 8 / 9], [Math.sqrt(0.6), 5 / 9]];
  class FrameError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
  /**
   * model: { nodes:[{x,y}], members:[{a,b,hA,hB}], supports:{ [nodo]: 'fixed'|'pin'|'rollerY'|'rollerX' }, EA, EI,
   *   nodeLoads:[{n,fx,fy,m}], point:[{mem,a,fx,fy}], dist:[{mem,a1,a2,q1,q2,ux,uy,perp}], moment:[{mem,a,m}] }
   */
  function solve(model) {
    const nodes = model.nodes, mem = model.members, EA = model.EA, EI = model.EI;
    if (!(EA > 0 && EI > 0)) throw new FrameError('section', 'Defina una sección y un material válidos (se necesitan E, A e I).');
    if (nodes.length < 2 || !mem.length) throw new FrameError('empty', 'Agregue al menos dos nudos y una barra.');
    let nd = nodes.length * 3; const dofOf = []; // por barra: índices globales [u1,v1,t1,u2,v2,t2]
    const M = mem.map((m, i) => {
      const A = nodes[m.a], Bn = nodes[m.b]; if (!A || !Bn || m.a === m.b) throw new FrameError('member', `La barra ${i + 1} no es válida.`);
      const dx = Bn.x - A.x, dy = Bn.y - A.y, L = Math.hypot(dx, dy); if (!(L > 1e-12)) throw new FrameError('member', `La barra ${i + 1} tiene longitud cero.`);
      const c = dx / L, s = dy / L, d = [m.a * 3, m.a * 3 + 1, m.a * 3 + 2, m.b * 3, m.b * 3 + 1, m.b * 3 + 2];
      if (m.hA) d[2] = nd++; if (m.hB) d[5] = nd++; dofOf.push(d);
      return { a: m.a, b: m.b, L, c, s, ex: [c, s], ey: [-s, c], d, hA: !!m.hA, hB: !!m.hB };
    });
    const K = Array.from({ length: nd }, () => new Float64Array(nd)), F = new Float64Array(nd), kl = (L) => { const a = EA / L, b = 12 * EI / L ** 3, c = 6 * EI / L ** 2, d = 4 * EI / L, e = 2 * EI / L; return [[a, 0, 0, -a, 0, 0], [0, b, c, 0, -b, c], [0, c, d, 0, -c, e], [-a, 0, 0, a, 0, 0], [0, -b, -c, 0, b, -c], [0, c, e, 0, -c, d]]; };
    const Tm = (m) => [[m.c, m.s, 0, 0, 0, 0], [-m.s, m.c, 0, 0, 0, 0], [0, 0, 1, 0, 0, 0], [0, 0, 0, m.c, m.s, 0], [0, 0, 0, -m.s, m.c, 0], [0, 0, 0, 0, 0, 1]];
    const mul = (A, Bm) => A.map((r) => Bm[0].map((_, j) => r.reduce((s, v, k) => s + v * Bm[k][j], 0)));
    const tr = (A) => A[0].map((_, j) => A.map((r) => r[j]));
    M.forEach((m) => { m.T = Tm(m); m.kl = kl(m.L); const kg = mul(tr(m.T), mul(m.kl, m.T)); for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) K[m.d[i]][m.d[j]] += kg[i][j]; });
    // ── cargas en barras → fuerzas nodales equivalentes (en local) y lista local para los diagramas ──
    M.forEach((m) => { m.feq = new Array(6).fill(0); m.pt = []; m.ds = []; m.mo = []; });
    const addTr = (m, xi, l, fy, mm = 0) => { const N = B.shapeN(xi, l), D = B.shapeD(xi, l); for (let k = 0; k < 4; k++) m.feq[[1, 2, 4, 5][k]] += fy * N[k] + mm * D[k]; };
    for (const p of model.point || []) { const m = M[p.mem]; if (!m) continue; const a = Math.min(Math.max(p.a, 0), m.L), fxl = p.fx * m.c + p.fy * m.s, fyl = -p.fx * m.s + p.fy * m.c, xi = a / m.L; m.feq[0] += fxl * (1 - xi); m.feq[3] += fxl * xi; addTr(m, xi, m.L, fyl); m.pt.push({ x: a, fx: fxl, fy: fyl }); }
    for (const p of model.moment || []) { const m = M[p.mem]; if (!m) continue; const a = Math.min(Math.max(p.a, 0), m.L); addTr(m, a / m.L, m.L, 0, p.m); m.mo.push({ x: a, m: p.m }); }
    for (const d of model.dist || []) { const m = M[d.mem]; if (!m) continue; const a1 = Math.max(0, Math.min(d.a1, d.a2)), a2 = Math.min(m.L, Math.max(d.a1, d.a2)); if (a2 - a1 < 1e-12) continue;
      const ux = d.perp ? -m.s : d.ux, uy = d.perp ? m.c : d.uy, ke = ux * m.c + uy * m.s, kp = -ux * m.s + uy * m.c, q = (x) => d.q1 + (d.q2 - d.q1) * (x - d.a1) / (d.a2 - d.a1);
      for (const [g, w] of GL3) { const x = (a1 + a2) / 2 + (a2 - a1) / 2 * g, wq = (a2 - a1) / 2 * w * q(x), xi = x / m.L; m.feq[0] += wq * ke * (1 - xi); m.feq[3] += wq * ke * xi; addTr(m, xi, m.L, wq * kp); }
      m.ds.push({ x1: a1, x2: a2, q1: q(a1) * kp, q2: q(a2) * kp, n1: q(a1) * ke, n2: q(a2) * ke }); }
    M.forEach((m) => { const fg = tr(m.T).map((r) => r.reduce((s, v, k) => s + v * m.feq[k], 0)); for (let i = 0; i < 6; i++) F[m.d[i]] += fg[i]; });
    for (const l of model.nodeLoads || []) { F[l.n * 3] += l.fx || 0; F[l.n * 3 + 1] += l.fy || 0; F[l.n * 3 + 2] += l.m || 0; }
    // ── apoyos ──
    const R = new Array(nd).fill(false), virtual = new Set();
    for (const [n, t] of Object.entries(model.supports || {})) { const i = +n * 3; if (t === 'fixed') R[i] = R[i + 1] = R[i + 2] = true; else if (t === 'pin') R[i] = R[i + 1] = true; else if (t === 'rollerY') R[i + 1] = true; else if (t === 'rollerX') R[i] = true; }
    let dmax = 0; for (let i = 0; i < nd; i++) dmax = Math.max(dmax, K[i][i]);
    for (let i = 0; i < nd; i++) if (!R[i] && K[i][i] <= 1e-9 * dmax) { if (Math.abs(F[i]) > 1e-9 * (1 + dmax)) throw new FrameError('unstable', 'Hay un nudo articulado sin rigidez al giro donde se aplica un momento.'); R[i] = true; virtual.add(i); }
    const free = []; for (let i = 0; i < nd; i++) if (!R[i]) free.push(i);
    const u = new Float64Array(nd);
    if (free.length) { let uf; try { uf = B.solveLinear(free.map((i) => Float64Array.from(free, (j) => K[i][j])), Float64Array.from(free, (i) => F[i])); } catch (e) { throw new FrameError('unstable', 'El pórtico es inestable (mecanismo): agregue apoyos, barras o arriostramientos.'); } free.forEach((g, k) => { u[g] = uf[k]; }); }
    for (const v of u) if (!Number.isFinite(v)) throw new FrameError('unstable', 'El pórtico es inestable (mecanismo).');
    const reac = []; let eq = [0, 0, 0], fref = 0;
    for (const [n] of Object.entries(model.supports || {})) { const i = +n * 3, r = [0, 1, 2].map((k) => { if (!R[i + k] || virtual.has(i + k)) return null; let s = -F[i + k]; for (let j = 0; j < nd; j++) s += K[i + k][j] * u[j]; return s; }); reac.push({ n: +n, type: model.supports[n], rx: r[0], ry: r[1], mz: r[2] }); }
    reac.sort((a, b) => a.n - b.n);
    for (const f of F) fref = Math.max(fref, Math.abs(f));
    // ── fuerzas y diagramas por barra ──
    let rmax = 0; reac.forEach((r) => { rmax = Math.max(rmax, Math.abs(r.rx || 0), Math.abs(r.ry || 0)); });
    const refF = Math.max(rmax, fref, 1e-300), tolF = 1e-10 * refF;
    M.forEach((m, mi) => {
      const ug = m.d.map((g) => u[g]), ul = m.T.map((r) => r.reduce((s, v, k) => s + v * ug[k], 0)); m.ul = ul;
      const p = m.kl.map((r, i) => r.reduce((s, v, k) => s + v * ul[k], 0) - m.feq[i]); m.p = p;
      const pts = [0, m.L], add = (x) => pts.push(Math.min(Math.max(x, 0), m.L)); m.pt.forEach((q) => add(q.x)); m.mo.forEach((q) => add(q.x)); m.ds.forEach((q) => { add(q.x1); add(q.x2); });
      const bp = pts.sort((a, b) => a - b).filter((x, i, a) => !i || x - a[i - 1] > 1e-9 * m.L);
      const jumps = (x) => { let v = 0, mm = 0, n = 0; for (const q of m.pt) if (Math.abs(q.x - x) <= 1e-9 * m.L) { v += q.fy; n -= q.fx; } for (const q of m.mo) if (Math.abs(q.x - x) <= 1e-9 * m.L) mm -= q.m; return [v, mm, n]; };
      let V = p[1], Mo = -p[2], N = -p[0]; const sV = [], sM = [], sN = [];
      for (let k = 0; k < bp.length - 1; k++) {
        const x0 = bp[k], x1 = bp[k + 1], len = x1 - x0; if (k > 0 || true) { const j = jumps(x0); V += j[0]; Mo += j[1]; N += j[2]; }
        let q0 = 0, qs = 0, n0 = 0, ns = 0;
        for (const d of m.ds) if (d.x1 <= x0 + 1e-9 * m.L && d.x2 >= x1 - 1e-9 * m.L) { const sl = (d.q2 - d.q1) / (d.x2 - d.x1), sn = (d.n2 - d.n1) / (d.x2 - d.x1); q0 += d.q1 + sl * (x0 - d.x1); qs += sl; n0 += d.n1 + sn * (x0 - d.x1); ns += sn; }
        const cV = [V, q0, qs / 2, 0], cM = [Mo, V, q0 / 2, qs / 6], cN = [N, -n0, -ns / 2, 0];
        sV.push({ x0, x1, c: cV }); sM.push({ x0, x1, c: cM }); sN.push({ x0, x1, c: cN }); V = B.ev(cV, len); Mo = B.ev(cM, len); N = B.ev(cN, len);
      }
      const jl = jumps(m.L); V += jl[0]; Mo += jl[1]; N += jl[2];
      m.closure = { V: V + p[4], M: Mo - p[5] * 1 + 0, N: N - p[3] };
      m.diag = { N: B.makeDiagram('N', sN, m.L, tolF, N), V: B.makeDiagram('V', sV, m.L, tolF, V), M: B.makeDiagram('M', sM, m.L, tolF * m.L, Mo) };
      // deformada local por doble integración de M/EI y N/EA
      const th0 = ul[2], v0 = ul[1], u0 = ul[0], segM = sM, segN = sN; m.defl = (x) => {
        let i = segM.findIndex((s) => x <= s.x1 + 1e-12); if (i < 0) i = segM.length - 1; let th = th0, w = v0, uu = u0;
        for (let k = 0; k <= i; k++) { const s = segM[k], t = k < i ? s.x1 - s.x0 : x - s.x0, c = s.c, cn = segN[k].c;
          const dth = (c[0] * t + c[1] * t * t / 2 + c[2] * t ** 3 / 3 + c[3] * t ** 4 / 4) / EI, dw = (c[0] * t * t / 2 + c[1] * t ** 3 / 6 + c[2] * t ** 4 / 12 + c[3] * t ** 5 / 20) / EI, du = (cn[0] * t + cn[1] * t * t / 2 + cn[2] * t ** 3 / 3) / EA;
          w += th * t + dw; th += dth; uu += du; }
        return { u: uu, w };
      };
    });
    const equil = [0, 0, 0]; const allF = (model.nodeLoads || []);
    // equilibrio global: cargas aplicadas + reacciones
    let sx = 0, sy = 0, sm = 0; const addF = (x, y, fx, fy, mz) => { sx += fx; sy += fy; sm += mz + x * fy - y * fx; };
    allF.forEach((l) => addF(nodes[l.n].x, nodes[l.n].y, l.fx || 0, l.fy || 0, l.m || 0));
    M.forEach((m) => { const A = nodes[m.a]; const pl = (xl, fxl, fyl) => addF(A.x + m.c * xl, A.y + m.s * xl, fxl * m.c - fyl * m.s, fxl * m.s + fyl * m.c, 0); m.pt.forEach((q) => pl(q.x, q.fx, q.fy)); m.mo.forEach((q) => { sm += q.m; });
      m.ds.forEach((d) => { for (const [g, w] of GL3) { const x = (d.x1 + d.x2) / 2 + (d.x2 - d.x1) / 2 * g, f = (d.x2 - d.x1) / 2 * w, t = (x - d.x1) / (d.x2 - d.x1); pl(x, f * (d.n1 + (d.n2 - d.n1) * t), f * (d.q1 + (d.q2 - d.q1) * t)); } }); });
    reac.forEach((r) => addF(nodes[r.n].x, nodes[r.n].y, r.rx || 0, r.ry || 0, r.mz || 0));
    equil[0] = sx; equil[1] = sy; equil[2] = sm;
    // extremos globales por diagrama
    const ext = {}; for (const k of ['N', 'V', 'M']) { let mx = { v: -Infinity }, mn = { v: Infinity }; M.forEach((m, i) => { const d = m.diag[k]; if (d.max.value > mx.v) mx = { v: d.max.value, mem: i, at: d.max.at[0] }; if (d.min.value < mn.v) mn = { v: d.min.value, mem: i, at: d.min.at[0] }; }); ext[k] = { max: mx, min: mn, zero: M.every((m) => m.diag[k].isZero) }; }
    return { nodes, members: M, reactions: reac, u, equil, ext, refF, dofs: nd };
  }
  return { solve, FrameError };
});
