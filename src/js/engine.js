/* Motor de vigas: rigidez directa (Euler-Bernoulli, cargas consistentes) + diagramas V,M,N,T exactos por tramos.
 * Convenciones: fy + arriba, fx + derecha, q + arriba, m + antihorario, t + vector hacia +x.
 * V+ = fuerzas hacia arriba a la izquierda; M+ = tracciona fibra inferior; N+ = tracción. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.BeamEngine = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  class BeamError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
  const uniq = (v, tol) => { const a = v.filter(Number.isFinite).sort((x, y) => x - y), o = []; for (const x of a) if (!o.length || x - o[o.length - 1] > tol) o.push(x); return o; };
  function solveLinear(A, b) {
    const n = b.length, sc = new Float64Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s = Math.max(s, Math.abs(A[i][j])); sc[i] = s || 1; }
    for (let k = 0; k < n; k++) {
      let p = k, best = Math.abs(A[k][k]) / sc[k];
      for (let i = k + 1; i < n; i++) { const v = Math.abs(A[i][k]) / sc[i]; if (v > best) { best = v; p = i; } }
      if (best < 1e-11) throw new BeamError('unstable');
      if (p !== k) { [A[p], A[k]] = [A[k], A[p]]; [b[p], b[k]] = [b[k], b[p]]; [sc[p], sc[k]] = [sc[k], sc[p]]; }
      for (let i = k + 1; i < n; i++) { const f = A[i][k] / A[k][k]; if (!f) continue; for (let j = k; j < n; j++) A[i][j] -= f * A[k][j]; b[i] -= f * b[k]; }
    }
    const x = new Float64Array(n);
    for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let j = i + 1; j < n; j++) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; }
    return x;
  }
  const GL3 = [[-Math.sqrt(0.6), 5 / 9], [0, 8 / 9], [Math.sqrt(0.6), 5 / 9]];
  const shapeN = (xi, l) => { const a = xi * xi, b = a * xi; return [1 - 3 * a + 2 * b, l * (xi - 2 * a + b), 3 * a - 2 * b, l * (-a + b)]; };
  const shapeD = (xi, l) => { const a = xi * xi; return [(-6 * xi + 6 * a) / l, 1 - 4 * xi + 3 * a, (6 * xi - 6 * a) / l, -2 * xi + 3 * a]; };
  const ev = (c, t) => c[0] + t * (c[1] + t * (c[2] + t * c[3]));
  function crit(c, len) {
    const a = 3 * c[3], b = 2 * c[2], d = c[1], out = [], mag = Math.max(Math.abs(d), Math.abs(b) * len, Math.abs(a) * len * len);
    if (!mag) return out; const eps = 1e-12 * mag, push = (t) => { if (t > 0 && t < len) out.push(t); };
    if (Math.abs(a) * len * len <= eps) { if (Math.abs(b) * len > eps) push(-d / b); }
    else { const disc = b * b - 4 * a * d; if (disc >= 0) { const s = Math.sqrt(disc), q = -0.5 * (b + (b >= 0 ? s : -s)); if (q) { push(q / a); push(d / q); } } }
    return out;
  }
  function diagram(key, segs, L, tolV, closure) {
    for (const s of segs) { const len = s.x1 - s.x0; for (let k = 0; k < 4; k++) if (Math.abs(s.c[k]) <= tolV / Math.pow(len, k)) s.c[k] = 0; }
    const d = { key, segments: segs, L, closure, tol: tolV };
    d.at = (x, side = 1) => {
      const tol = 1e-9 * L; if (side < 0 && x <= tol) return 0; if (side > 0 && x >= L - tol) return 0;
      let sg = segs[segs.length - 1];
      for (const s of segs) if (side > 0 ? x < s.x1 - tol : x <= s.x1 + tol) { sg = s; break; }
      return ev(sg.c, Math.min(Math.max(x - sg.x0, 0), sg.x1 - sg.x0));
    };
    d.polyline = (n = 28) => {
      const pts = [[0, 0]], push = (x, y) => { const l = pts[pts.length - 1]; if (l[0] !== x || l[1] !== y) pts.push([x, y]); };
      for (const s of segs) { const len = s.x1 - s.x0; push(s.x0, s.c[0]); if (Math.abs(s.c[2]) + Math.abs(s.c[3]) * len > 0) for (let i = 1; i < n; i++) push(s.x0 + len * i / n, ev(s.c, len * i / n)); push(s.x1, ev(s.c, len)); }
      push(L, 0); return pts;
    };
    const cand = [];
    for (const s of segs) { const len = s.x1 - s.x0; cand.push({ x: s.x0, v: s.c[0] }, { x: s.x1, v: ev(s.c, len) }); for (const t of crit(s.c, len)) cand.push({ x: s.x0 + t, v: ev(s.c, t) }); }
    let mx = -Infinity, mn = Infinity; for (const p of cand) { mx = Math.max(mx, p.v); mn = Math.min(mn, p.v); }
    d.scale = Math.max(Math.abs(mx), Math.abs(mn)); d.isZero = d.scale <= tolV;
    const eq = Math.max(tolV, d.scale * 1e-9), cl = (v) => (Math.abs(v) <= tolV ? 0 : v);
    const loc = (t) => {
      const hits = cand.filter((p) => Math.abs(p.v - t) <= eq).sort((a, b) => a.x - b.x), gs = [];
      for (const p of hits) { const g = gs[gs.length - 1]; if (g && p.x - g.b > 1e-12 * L && [.25, .5, .75].every((f) => Math.abs(d.at(g.b + (p.x - g.b) * f, 1) - t) <= eq)) g.b = p.x; else if (g && p.x - g.b <= 1e-12 * L) g.b = Math.max(g.b, p.x); else gs.push({ a: p.x, b: p.x }); }
      return gs;
    };
    d.max = { value: cl(mx), at: loc(mx) }; d.min = { value: cl(mn), at: loc(mn) };
    const ab = Math.abs(mx) >= Math.abs(mn) ? mx : mn; d.absMax = { value: cl(ab), at: loc(ab) };
    return d;
  }
  function solve(input) {
    const L = Number(input.L); if (!(L > 0) || !isFinite(L)) throw new BeamError('length', 'La longitud debe ser mayor que cero.');
    const tol = 1e-9 * L;
    const sup = (input.supports || []).map((s) => ({ x: +s.x, type: s.type, tors: s.tors !== false }));
    const hinges = (input.hinges || []).map(Number), ld = input.loads || {};
    const loads = { point: (ld.point || []).map((p) => ({ x: +p.x, fx: +p.fx || 0, fy: +p.fy || 0 })), dist: (ld.dist || []).map((d) => ({ x1: +d.x1, x2: +d.x2, q1: +d.q1 || 0, q2: +d.q2 || 0 })), moment: (ld.moment || []).map((m) => ({ x: +m.x, m: +m.m || 0 })), torque: (ld.torque || []).map((t) => ({ x: +t.x, t: +t.t || 0 })) };
    if (!sup.length) throw new BeamError('no-supports', 'La viga no tiene apoyos.');
    const inr = (x) => x >= -tol && x <= L + tol;
    if (!sup.every((s) => inr(s.x)) || !loads.point.every((p) => inr(p.x)) || !loads.moment.every((p) => inr(p.x)) || !loads.torque.every((p) => inr(p.x)) || !loads.dist.every((d) => inr(d.x1) && inr(d.x2) && d.x2 - d.x1 > tol)) throw new BeamError('range', 'Hay datos fuera de la viga.');
    if (!hinges.every((h) => h > tol && h < L - tol)) throw new BeamError('hinge', 'Una rótula debe estar dentro de la viga.');
    const all = [0, L, ...sup.map((s) => s.x), ...hinges, ...loads.point.map((p) => p.x), ...loads.moment.map((p) => p.x), ...loads.torque.map((p) => p.x), ...loads.dist.flatMap((d) => [d.x1, d.x2])];
    const keys = uniq(all.map((x) => Math.min(Math.max(x, 0), L)), tol);
    const snap = (x) => { x = Math.min(Math.max(x, 0), L); let b = keys[0]; for (const k of keys) if (Math.abs(k - x) < Math.abs(b - x)) b = k; return Math.abs(b - x) <= tol ? b : x; };
    sup.forEach((s) => { s.x = snap(s.x); }); for (let i = 0; i < hinges.length; i++) hinges[i] = snap(hinges[i]);
    loads.point.forEach((p) => { p.x = snap(p.x); }); loads.moment.forEach((p) => { p.x = snap(p.x); }); loads.torque.forEach((p) => { p.x = snap(p.x); }); loads.dist.forEach((d) => { d.x1 = snap(d.x1); d.x2 = snap(d.x2); });
    const nodes = uniq([0, L, ...sup.map((s) => s.x), ...hinges], tol).map((x) => ({ x, hinge: false, sup: null }));
    const at = (x) => nodes.findIndex((n) => Math.abs(n.x - x) <= tol);
    sup.forEach((s) => { const n = nodes[at(s.x)]; if (n.sup) throw new BeamError('dup', 'Hay dos apoyos en la misma posición.'); n.sup = s; s.node = at(s.x); });
    hinges.forEach((h) => { nodes[at(h)].hinge = true; });
    let nd = 0; nodes.forEach((n) => { n.u = nd++; n.w = nd++; n.tl = nd++; n.tr = n.hinge ? nd++ : n.tl; n.ph = nd++; });
    const R = new Array(nd).fill(false);
    nodes.forEach((n) => { const s = n.sup; if (!s) return;
      if (s.type === 'fixed') R[n.u] = R[n.w] = R[n.tl] = R[n.tr] = R[n.ph] = true;
      else if (s.type === 'pin') { R[n.u] = R[n.w] = true; if (s.tors) R[n.ph] = true; }
      else if (s.type === 'roller') { R[n.w] = true; if (s.tors) R[n.ph] = true; }
      else if (s.type === 'guided') { R[n.tl] = R[n.tr] = true; if (s.tors) R[n.ph] = true; } });
    const K = Array.from({ length: nd }, () => new Float64Array(nd)), xn = nodes.map((n) => n.x / L);
    for (let e = 0; e < nodes.length - 1; e++) {
      const a = nodes[e], b = nodes[e + 1], l = xn[e + 1] - xn[e], k = 1 / l;
      for (const [i, j] of [[a.u, b.u], [a.ph, b.ph]]) { K[i][i] += k; K[j][j] += k; K[i][j] -= k; K[j][i] -= k; }
      const c = 1 / (l * l * l), ke = [[12, 6 * l, -12, 6 * l], [6 * l, 4 * l * l, -6 * l, 2 * l * l], [-12, -6 * l, 12, -6 * l], [6 * l, 2 * l * l, -6 * l, 4 * l * l]], ix = [a.w, a.tr, b.w, b.tl];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) K[ix[i]][ix[j]] += c * ke[i][j];
    }
    const F = new Float64Array(nd);
    const locate = (x) => { const xx = x / L; for (let e = 0; e < nodes.length - 1; e++) { if (Math.abs(xx - xn[e]) <= 1e-9) return { node: e }; if (Math.abs(xx - xn[e + 1]) <= 1e-9) return { node: e + 1 }; if (xx > xn[e] && xx < xn[e + 1]) return { e, xi: (xx - xn[e]) / (xn[e + 1] - xn[e]), l: xn[e + 1] - xn[e] }; } return { node: nodes.length - 1 }; };
    const addB = (loc, v, N) => { const a = nodes[loc.e], b = nodes[loc.e + 1]; F[a.w] += v * N[0]; F[a.tr] += v * N[1]; F[b.w] += v * N[2]; F[b.tl] += v * N[3]; };
    for (const p of loads.point) { const lc = locate(p.x); if (lc.node != null) { F[nodes[lc.node].u] += p.fx; F[nodes[lc.node].w] += p.fy; } else { addB(lc, p.fy, shapeN(lc.xi, lc.l)); F[nodes[lc.e].u] += p.fx * (1 - lc.xi); F[nodes[lc.e + 1].u] += p.fx * lc.xi; } }
    for (const m of loads.moment) { const lc = locate(m.x), mh = m.m / L; if (lc.node != null) F[nodes[lc.node].tr] += mh; else addB(lc, mh, shapeD(lc.xi, lc.l)); }
    for (const t of loads.torque) { const lc = locate(t.x), th = t.t / L; if (lc.node != null) F[nodes[lc.node].ph] += th; else { F[nodes[lc.e].ph] += th * (1 - lc.xi); F[nodes[lc.e + 1].ph] += th * lc.xi; } }
    for (const d of loads.dist) { const a0 = d.x1 / L, b0 = d.x2 / L, q1 = d.q1 * L, q2 = d.q2 * L;
      for (let e = 0; e < nodes.length - 1; e++) { const a = Math.max(a0, xn[e]), b = Math.min(b0, xn[e + 1]); if (b - a <= 1e-12) continue; const l = xn[e + 1] - xn[e];
        for (const [g, wg] of GL3) { const xg = (a + b) / 2 + (b - a) / 2 * g, qg = q1 + (q2 - q1) * (xg - a0) / (b0 - a0); addB({ e }, 0.5 * (b - a) * wg * qg, shapeN((xg - xn[e]) / l, l)); } } }
    let fRef = 0; loads.point.forEach((p) => { fRef += Math.abs(p.fx) + Math.abs(p.fy); }); loads.dist.forEach((d) => { fRef += 0.5 * (Math.abs(d.q1) + Math.abs(d.q2)) * (d.x2 - d.x1); }); loads.moment.forEach((m) => { fRef += Math.abs(m.m) / L; }); loads.torque.forEach((t) => { fRef += Math.abs(t.t) / L; });
    const fTol = 1e-10 * Math.max(fRef, 1e-300), virtual = new Set();
    const netFx = loads.point.reduce((s, p) => s + p.fx, 0), absFx = loads.point.reduce((s, p) => s + Math.abs(p.fx), 0);
    if (!nodes.some((n) => R[n.u])) { if (Math.abs(netFx) > 1e-9 * Math.max(absFx, 1e-300)) throw new BeamError('axial', 'Hay cargas axiales pero ningún apoyo restringe el desplazamiento horizontal (use un apoyo articulado o un empotramiento).'); R[nodes[0].u] = true; virtual.add(nodes[0].u); }
    const netT = loads.torque.reduce((s, p) => s + p.t, 0), absT = loads.torque.reduce((s, p) => s + Math.abs(p.t), 0);
    if (!nodes.some((n) => R[n.ph])) { if (Math.abs(netT) > 1e-9 * Math.max(absT, 1e-300)) throw new BeamError('torsion', 'Hay torsión pero ningún apoyo impide el giro axial.'); R[nodes[0].ph] = true; virtual.add(nodes[0].ph); }
    const free = []; for (let i = 0; i < nd; i++) if (!R[i]) free.push(i);
    const u = new Float64Array(nd);
    if (free.length) { let uf; try { uf = solveLinear(free.map((i) => Float64Array.from(free, (j) => K[i][j])), Float64Array.from(free, (i) => F[i])); } catch (e) { if (e instanceof BeamError) throw new BeamError('unstable', 'La estructura es inestable (mecanismo): agregue o modifique apoyos.'); throw e; } free.forEach((g, k) => { u[g] = uf[k]; }); }
    const Rx = new Float64Array(nd); for (let i = 0; i < nd; i++) if (R[i]) { let s = -F[i]; for (let j = 0; j < nd; j++) s += K[i][j] * u[j]; Rx[i] = s; }
    const cF = (v) => (Math.abs(v) <= fTol ? 0 : v), cM = (v) => (Math.abs(v) <= fTol * L ? 0 : v);
    const reactions = sup.map((s) => { const n = nodes[s.node], r = { x: n.x, type: s.type, rx: null, ry: null, mz: null, rt: null };
      if (R[n.u] && !virtual.has(n.u)) r.rx = cF(Rx[n.u]); if (R[n.w]) r.ry = cF(Rx[n.w]); if (R[n.tl]) r.mz = cM((Rx[n.tl] + (n.hinge ? Rx[n.tr] : 0)) * L); if (R[n.ph] && !virtual.has(n.ph)) r.rt = cM(Rx[n.ph] * L); return r; }).sort((a, b) => a.x - b.x);
    let cW = 0, cT = 0; nodes.forEach((n) => { if (R[n.w]) cW++; if (R[n.tl]) cT++; if (n.hinge && R[n.tr]) cT++; });
    const jumps = new Map(), jump = (x, a, b, c, d) => { const k = snap(x); let j = jumps.get(k); if (!j) { j = [0, 0, 0, 0]; jumps.set(k, j); } j[0] += a; j[1] += b; j[2] += c; j[3] += d; };
    loads.point.forEach((p) => jump(p.x, p.fy, 0, -p.fx, 0)); loads.moment.forEach((m) => jump(m.x, 0, -m.m, 0, 0)); loads.torque.forEach((t) => jump(t.x, 0, 0, 0, -t.t));
    reactions.forEach((r) => jump(r.x, r.ry || 0, -(r.mz || 0), -(r.rx || 0), -(r.rt || 0)));
    const bp = uniq([0, L, ...jumps.keys(), ...hinges, ...loads.dist.flatMap((d) => [d.x1, d.x2])], tol);
    const jAt = (x) => { for (const [k, j] of jumps) if (Math.abs(k - x) <= tol) return j; return null; };
    const sV = [], sM = [], sN = [], sT = []; let V = 0, M = 0, N = 0, T = 0;
    for (let k = 0; k < bp.length - 1; k++) {
      const j = jAt(bp[k]); if (j) { V += j[0]; M += j[1]; N += j[2]; T += j[3]; }
      const x0 = bp[k], x1 = bp[k + 1], len = x1 - x0; let q0 = 0, qs = 0;
      for (const d of loads.dist) if (d.x1 <= x0 + tol && d.x2 >= x1 - tol) { const sl = (d.q2 - d.q1) / (d.x2 - d.x1); q0 += d.q1 + sl * (x0 - d.x1); qs += sl; }
      const cV = [V, q0, qs / 2, 0], cM = [M, V, q0 / 2, qs / 6];
      sV.push({ x0, x1, c: cV }); sM.push({ x0, x1, c: cM }); sN.push({ x0, x1, c: [N, 0, 0, 0] }); sT.push({ x0, x1, c: [T, 0, 0, 0] }); V = ev(cV, len); M = ev(cM, len);
    }
    const jl = jAt(L); if (jl) { V += jl[0]; M += jl[1]; N += jl[2]; T += jl[3]; }
    let rRef = fRef, tRef = absT, mRef = 0; reactions.forEach((r) => { rRef = Math.max(rRef, Math.abs(r.ry || 0), Math.abs(r.rx || 0)); tRef = Math.max(tRef, Math.abs(r.rt || 0)); mRef = Math.max(mRef, Math.abs(r.mz || 0)); }); mRef = Math.max(mRef, rRef * L);
    const tf = 1e-10 * Math.max(rRef, 1e-300);
    return { ok: true, L, supports: reactions, hinges, breakpoints: bp, closure: { V, M, N, T }, degree: Math.max(0, cW + cT - 2 - hinges.length), loads,
      diagrams: { V: diagram('V', sV, L, tf, V), M: diagram('M', sM, L, 1e-10 * Math.max(mRef, 1e-300), M), N: diagram('N', sN, L, tf, N), T: diagram('T', sT, L, 1e-10 * Math.max(tRef, 1e-300), T) } };
  }
  /** Deflexión w(x) (+ arriba) por doble integración exacta de M/EI. EI en kN·m². Sin rótulas. */
  function deflection(res, supports, EI, n = 24) {
    if (res.hinges.length) return null;
    const segs = res.diagrams.M.segments, th = [0], w = [0];
    const P = (c, t) => ({ th: c[0] * t + c[1] * t * t / 2 + c[2] * t ** 3 / 3 + c[3] * t ** 4 / 4, w: c[0] * t * t / 2 + c[1] * t ** 3 / 6 + c[2] * t ** 4 / 12 + c[3] * t ** 5 / 20 });
    segs.forEach((s, i) => { const len = s.x1 - s.x0, p = P(s.c, len); w.push(w[i] + th[i] * len + p.w); th.push(th[i] + p.th); });
    const part = (x) => { let i = segs.findIndex((s) => x <= s.x1 + 1e-12); if (i < 0) i = segs.length - 1; const t = x - segs[i].x0, p = P(segs[i].c, t); return { th: th[i] + p.th, w: w[i] + th[i] * t + p.w }; };
    let s11 = 0, s12 = 0, s22 = 0, r1 = 0, r2 = 0; const row = (a, b, rhs) => { s11 += a * a; s12 += a * b; s22 += b * b; r1 += a * rhs; r2 += b * rhs; };
    for (const s of supports) { const pp = part(s.x); if (s.type !== 'guided') row(1, s.x, -pp.w); if (s.type === 'fixed' || s.type === 'guided') row(0, 1, -pp.th); }
    const det = s11 * s22 - s12 * s12; let w0, t0;
    if (Math.abs(det) > 1e-12 * (s11 * s22 + 1e-300)) { w0 = (r1 * s22 - r2 * s12) / det; t0 = (s11 * r2 - s12 * r1) / det; } else if (s11 > 0) { w0 = r1 / s11; t0 = 0; } else return null;
    const f = (x) => (w0 + t0 * x + part(x).w) / EI, pts = [];
    for (const s of segs) for (let i = 0; i <= n; i++) { const x = s.x0 + (s.x1 - s.x0) * i / n; pts.push([x, f(x)]); }
    let mx = pts[0], mn = pts[0]; for (const p of pts) { if (p[1] > mx[1]) mx = p; if (p[1] < mn[1]) mn = p; }
    return { at: f, points: pts, max: mx, min: mn, absMax: Math.abs(mx[1]) >= Math.abs(mn[1]) ? mx : mn };
  }
  return { solve, deflection, BeamError, solveLinear, makeDiagram: diagram, shapeN, shapeD, ev };
});
