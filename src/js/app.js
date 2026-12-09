(function () {
  'use strict';
  const E = window.BeamEngine, S = window.BeamStress;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  let SEP = '.'; try { SEP = (1.1).toLocaleString(navigator.language || 'es').includes(',') ? ',' : '.'; } catch (e) { /* noop */ }
  const fmt = (v, d = 2) => { if (!Number.isFinite(v)) return '—'; if (Math.abs(v) < 0.5 * 10 ** -d) v = 0; let s = Math.abs(v) >= 1e7 ? v.toExponential(2) : v.toFixed(d); if (s.includes('.') && !s.includes('e')) s = s.replace(/0+$/, '').replace(/\.$/, ''); return s.replace('.', SEP); };
  const fx = (v, d = 2) => (Number.isFinite(v) ? (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d).replace('.', SEP) : '—');
  const sig = (v) => { if (!Number.isFinite(v)) return '—'; const a = Math.abs(v); return fmt(v, a >= 100 ? 1 : a >= 10 ? 2 : 3); };

  /* ── expresiones seguras: 3, 1,5, L/2, 2L/3 ── */
  function expr(src, L) {
    if (typeof src === 'number') return src;
    let s = String(src == null ? '' : src).trim(); if (!s) return NaN;
    s = s.replace(/−/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/\s+/g, ''); s = s.includes(',') && s.includes('.') ? s.replace(/,/g, '') : s.replace(/,/g, '.');
    const tk = [], re = /(\d+\.?\d*|\.\d+)|([Ll])|([+\-*/()])/y; let pos = 0;
    while (pos < s.length) { re.lastIndex = pos; const m = re.exec(s); if (!m) return NaN; tk.push(m[1] !== undefined ? { n: parseFloat(m[1]) } : m[2] !== undefined ? { L: 1 } : { o: m[3] }); pos = re.lastIndex; }
    let i = 0; const isF = (t) => t && (t.L || t.o === '(');
    const prim = () => { const t = tk[i++]; if (!t) throw 0; if (t.n !== undefined) return t.n; if (t.L) return L; if (t.o === '(') { const v = add(); if (!tk[i] || tk[i].o !== ')') throw 0; i++; return v; } throw 0; };
    const un = () => { const t = tk[i]; if (t && (t.o === '-' || t.o === '+')) { i++; const v = un(); return t.o === '-' ? -v : v; } return prim(); };
    const mul = () => { let v = un(); for (;;) { const t = tk[i]; if (!t) break; if (t.o === '*') { i++; v *= un(); } else if (t.o === '/') { i++; v /= un(); } else if (isF(t)) v *= prim(); else break; } return v; };
    const add = () => { let v = mul(); for (;;) { const t = tk[i]; if (t && t.o === '+') { i++; v += mul(); } else if (t && t.o === '-') { i++; v -= mul(); } else break; } return v; };
    try { const v = add(); return i === tk.length && Number.isFinite(v) ? v : NaN; } catch (e) { return NaN; }
  }

  /* ── tipos de viga y ejemplos ── */
  const P = (id, name, sup) => ({ id, name, sup });
  const PRESETS = [
    P('simple', 'Bi-apoyada', [['pin', '0'], ['roller', 'L']]), P('cant', 'Empotrada-libre', [['fixed', '0']]),
    P('ff', 'Empotrada-empotrada', [['fixed', '0'], ['fixed', 'L']]), P('fr', 'Empotrada-apoyada', [['fixed', '0'], ['roller', 'L']]),
    P('rf', 'Apoyada-empotrada', [['roller', '0'], ['fixed', 'L']]), P('cantr', 'Libre-empotrada', [['fixed', 'L']]),
    P('ovr', 'Voladizo a la derecha', [['pin', '0'], ['roller', '3L/4']]), P('ovl', 'Voladizo a la izquierda', [['pin', 'L/4'], ['roller', 'L']]),
    P('ov2', 'Dos voladizos', [['pin', 'L/5'], ['roller', '4L/5']]), P('c2', 'Continua 2 tramos', [['pin', '0'], ['roller', 'L/2'], ['roller', 'L']]),
    P('c3', 'Continua 3 tramos', [['pin', '0'], ['roller', 'L/3'], ['roller', '2L/3'], ['roller', 'L']]), P('fg', 'Empotrada-deslizante', [['fixed', '0'], ['guided', 'L']]),
    P('ger', 'Viga Gerber (rótula)', [['pin', '0'], ['roller', '0.6L'], ['roller', 'L'], ['hinge', '0.8L']]),
  ];
  const UF = { N: 1e-3, kN: 1, kgf: 9.80665e-3, tonf: 9.80665, lbf: 4.4482216e-3, kip: 4.4482216 }, UL = { m: 1, cm: 0.01, mm: 0.001, ft: 0.3048, in: 0.0254 }, USL = { mm: 1, cm: 10, m: 1000, in: 25.4 }, US = { MPa: 1, kPa: 1e3, GPa: 1e-3, psi: 145.0377377, ksi: 0.1450377377, 'kgf/cm²': 10.19716213 };
  const dunits = () => ({ F: 'kN', L: 'm', sl: 'mm', S: 'MPa' });
  let U = {}, DF = 1000;
  const uid = () => Math.random().toString(36).slice(2, 8);
  function setU() { const u = st.units; U = { F: u.F, L: u.L, sl: u.sl, S: u.S, M: u.F + '·' + u.L, Q: u.F + '/' + u.L, d: u.L === 'ft' || u.L === 'in' ? 'in' : 'mm', fF: UF[u.F], fL: UL[u.L], fS: US[u.S], fsl: USL[u.sl] }; DF = U.fL * (U.d === 'in' ? 1 / 0.0254 : 1000); }
  const isNum = (v) => /^\s*-?(\d+[.,]?\d*|[.,]\d+)\s*$/.test(String(v));
  const cv = (v, k) => (isNum(v) && Number.isFinite(k) ? String(+(parseFloat(String(v).replace(',', '.')) * k).toPrecision(8)) : v);
  /** convierte los valores numéricos ya escritos al cambiar de unidades (las expresiones con L se respetan) */
  function convert(o, n) {
    const fF = UF[o.F] / UF[n.F], fL = UL[o.L] / UL[n.L], fsl = USL[o.sl] / USL[n.sl], fS = US[n.S] / US[o.S];
    st.L = cv(st.L, fL); st.sup.forEach((q) => { q.x = cv(q.x, fL); });
    st.loads.forEach((l) => { for (const k of ['x', 'x1', 'x2']) if (k in l) l[k] = cv(l[k], fL); for (const k of ['P', 'F']) if (k in l) l[k] = cv(l[k], fF); for (const k of ['q1', 'q2']) if (k in l) l[k] = cv(l[k], fF / fL); for (const k of ['M', 'T']) if (k in l) l[k] = cv(l[k], fF * fL); });
    for (const k of Object.keys(st.sec.d)) st.sec.d[k] = cv(st.sec.d[k], fsl); st.E = cv(st.E, fS); st.sy = cv(st.sy, fS);
    if (st.fr) FrameUI.convert(o, n, fF, fL);
  }
  const pre = (id) => PRESETS.find((p) => p.id === id) || PRESETS[0];
  const NEW = { point: () => ({ k: 'point', x: 'L/2', P: '10', dir: 'down' }), dist: () => ({ k: 'dist', x1: '0', x2: 'L', q1: '5', q2: '5', lin: false, dir: 'down' }), ang: () => ({ k: 'ang', x: 'L/2', F: '10', a: '30', quad: 'dr' }), mom: () => ({ k: 'mom', x: 'L/2', M: '10', s: 'cw' }), tor: () => ({ k: 'tor', x: 'L/2', T: '10', s: '+' }) };
  const presetSup = (id) => pre(id).sup.map(([type, x]) => ({ id: uid(), type, x }));
  const base = () => ({ mode: 'beam', pre: 'simple', sup: presetSup('simple'), units: dunits(), L: '6', tors: true, loads: [], sec: { type: 'rect', d: { b: '100', h: '200' } }, E: '200000', sy: '250', prof: 'custom', matId: 'a36' });
  const mkLoads = (a) => a.map((l) => Object.assign(NEW[l.k](), l));
  const EXAMPLES = [
    ['Bi-apoyada con carga puntual central', 'P = 20 kN en el centro, sección 100×200 mm', () => Object.assign(base(), { loads: mkLoads([{ k: 'point', P: '20' }]) })],
    ['Bi-apoyada con carga uniforme', 'q = 10 kN/m, perfil I', () => Object.assign(base(), { loads: mkLoads([{ k: 'dist', q1: '10', q2: '10' }]), sec: { type: 'ibeam', d: { bf: '100', tf: '8', tw: '5', h: '200' } } })],
    ['Voladizo con carga puntual y uniforme', 'Máximo en el empotramiento', () => Object.assign(base(), { pre: 'cant', L: '4', loads: mkLoads([{ k: 'dist', q1: '6', q2: '6' }, { k: 'point', x: 'L', P: '10' }]) })],
    ['Empotrada-empotrada con carga uniforme', 'Hiperestática', () => Object.assign(base(), { pre: 'ff', loads: mkLoads([{ k: 'dist', q1: '10', q2: '10' }]) })],
    ['Viga continua de dos tramos', 'Reacción central = 5qL/4', () => Object.assign(base(), { pre: 'c2', L: '8', loads: mkLoads([{ k: 'dist', q1: '10', q2: '10' }]) })],
    ['Carga inclinada (genera fuerza normal)', 'F = 20 kN a 30°: σ axial + flexión', () => Object.assign(base(), { loads: mkLoads([{ k: 'ang', F: '20', a: '30' }]) })],
    ['Eje con torsión y flexión (tubo)', 'Esfuerzo combinado: σ, τ, Mohr y von Mises', () => Object.assign(base(), { pre: 'cant', L: '1.5', loads: mkLoads([{ k: 'point', x: 'L', P: '3' }, { k: 'tor', x: 'L', T: '2' }]), sec: { type: 'tube', d: { D: '80', d: '60' } } })],
    ['Viga Gerber', 'Isostática con rótula', () => Object.assign(base(), { pre: 'ger', L: '10', loads: mkLoads([{ k: 'dist', q1: '10', q2: '10' }]) })],
  ];

  /* ── estado ── */
  const KEY = 'resmat2.state';
  let st; try { st = JSON.parse(localStorage.getItem(KEY)); } catch (e) { st = null; }
  if (!st || !st.sec || !Array.isArray(st.loads)) { st = base(); st.loads = mkLoads([{ k: 'point' }]); }
  if (!st.flip) st.flip = {};
  let D = null; const cur = { x: null, user: false, pt: 'top' };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* noop */ } };
  if (!st.mode) st.mode = 'beam'; if (!st.units) st.units = dunits(); if (!st.sup) st.sup = presetSup(st.pre); st.sup.forEach((q) => { if (!q.id) q.id = uid(); });
  st.loads.forEach((l) => { if (!l.id) l.id = uid(); }); setU();
  let toastT = 0;
  function toast(msg, act) { const t = $('#toast'); t.innerHTML = `<span>${esc(msg)}</span>` + (act ? `<button>${act.l}</button>` : ''); t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 6000); const b = $('button', t); if (b) b.onclick = () => { t.hidden = true; act.f(); }; }

  /* ── modelo ── */
  function build() {
    const issues = {}, flag = (id, k, m) => { (issues[id] = issues[id] || {})[k] = m; };
    const L = expr(st.L, NaN); const ok = L > 0; if (!ok) flag('L', 'L', 'Ingrese una longitud mayor que 0.');
    const num = (id, k, v) => { const r = expr(v, L); if (!Number.isFinite(r)) flag(id, k, String(v).trim() ? 'Valor no válido.' : 'Requerido.'); return r; };
    const pos = (id, k, v) => { const r = num(id, k, v); if (Number.isFinite(r) && ok && (r < -1e-9 * L || r > L * (1 + 1e-9))) flag(id, k, 'Debe estar entre 0 y L.'); return r; };
    const model = { L, supports: [], hinges: [], loads: { point: [], dist: [], moment: [], torque: [] } }, draw = [], sups = [];
    for (const q of st.sup) { const x = pos(q.id, 'x', q.x); if (!ok || !Number.isFinite(x) || issues[q.id]) continue; if (q.type === 'hinge') { if (x <= 1e-9 * L || x >= L * (1 - 1e-9)) { flag(q.id, 'x', 'La rótula debe estar dentro de la viga.'); continue; } model.hinges.push(x); } else model.supports.push({ x, type: q.type, tors: !!st.tors }); sups.push({ type: q.type, x }); }
    for (const l of st.loads) {
      const e0 = Object.keys(issues).length;
      if (l.k === 'point') { const x = pos(l.id, 'x', l.x), p = num(l.id, 'P', l.P); if (!issues[l.id]) { const fy = (l.dir === 'up' ? 1 : -1) * p; model.loads.point.push({ x, fx: 0, fy }); draw.push({ k: 'point', x, fy }); } }
      else if (l.k === 'ang') { const x = pos(l.id, 'x', l.x), F = num(l.id, 'F', l.F), a = num(l.id, 'a', l.a); if (a < 0 || a > 90) flag(l.id, 'a', 'Use 0° a 90°.'); if (!issues[l.id]) { const q = { dr: [1, -1], dl: [-1, -1], ur: [1, 1], ul: [-1, 1] }[l.quad], r = a * Math.PI / 180, fxx = q[0] * F * Math.cos(r), fyy = q[1] * F * Math.sin(r); model.loads.point.push({ x, fx: fxx, fy: fyy }); draw.push({ k: 'ang', x, fx: fxx, fy: fyy, F, a }); } }
      else if (l.k === 'dist') { const x1 = pos(l.id, 'x1', l.x1), x2 = pos(l.id, 'x2', l.x2), q1 = num(l.id, 'q1', l.q1), q2 = l.lin ? num(l.id, 'q2', l.q2) : q1; if (x2 - x1 <= 1e-9 * (L || 1)) flag(l.id, 'x2', 'Debe ser mayor que el inicio.'); if (!issues[l.id]) { const s = l.dir === 'up' ? 1 : -1; model.loads.dist.push({ x1, x2, q1: s * q1, q2: s * q2 }); draw.push({ k: 'dist', x1, x2, q1: s * q1, q2: s * q2 }); } }
      else if (l.k === 'mom') { const x = pos(l.id, 'x', l.x), m = num(l.id, 'M', l.M); if (!issues[l.id]) { const v = (l.s === 'ccw' ? 1 : -1) * m; model.loads.moment.push({ x, m: v }); draw.push({ k: 'mom', x, m: v }); } }
      else if (l.k === 'tor') { const x = pos(l.id, 'x', l.x), t = num(l.id, 'T', l.T); if (!issues[l.id]) { const v = (l.s === '-' ? -1 : 1) * t; model.loads.torque.push({ x, t: v }); draw.push({ k: 'tor', x, t: v }); } }
      void e0;
    }
    // sección y material
    const dims = {}; let sp = null; const T = S.SECTIONS[st.sec.type], blank = (v) => !String(v == null ? '' : v).trim();
    if (!T.dims.every(([k]) => blank(st.sec.d[k]))) {
      T.dims.forEach(([k]) => { dims[k] = expr(st.sec.d[k], L) * U.fsl; if (!(dims[k] > 0)) flag('sec', k, 'Valor > 0.'); });
      if (!issues.sec) { sp = S.props(st.sec.type, dims); if (sp.error) { flag('sec', T.dims[0][0], sp.error); sp = null; } }
    }
    const Em = blank(st.E) ? NaN : expr(st.E, L), sy = blank(st.sy) ? 0 : expr(st.sy, L); if (!blank(st.E) && !(Em > 0)) flag('mat', 'E', 'E > 0'); if (!(sy >= 0)) flag('mat', 'sy', 'Valor ≥ 0');
    return { ok, L, model, draw, sups, issues, sp, E: Em / U.fS, sy: sy / U.fS, syU: sy };
  }
  function compute() {
    if (st.mode === 'frame') { FrameUI.compute(); return; }
    const b = build(); let res = null, err = null, defl = null, env = null, sres = null;
    if (b.ok) { try { res = E.solve(b.model); } catch (e) { err = e instanceof E.BeamError ? e : new Error('Error inesperado al calcular.'); if (!(e instanceof E.BeamError)) console.error(e); } }
    if (res && b.sp && b.E > 0) defl = E.deflection(res, b.model.supports, b.E * b.sp.I * 1e-9 / (U.fF * U.fL * U.fL));
    if (res && b.sp) {
      const sc = (d, k) => ({ at: (x, sd) => d.at(x, sd) * k }), kF = U.fF, kM = U.fF * U.fL; sres = { L: res.L, breakpoints: res.breakpoints, diagrams: { V: sc(res.diagrams.V, kF), M: sc(res.diagrams.M, kM), N: sc(res.diagrams.N, kF), T: sc(res.diagrams.T, kM) } };
      env = S.envelope(b.sp, sres, b.sy > 0 ? b.sy : 0); for (const k of ['sT', 'sC', 'tV', 'tT', 'vm', 'tresca', 'sB']) env[k] = Object.assign({}, env[k], { v: env[k].v * U.fS }); }
    D = { b, res, err, defl, env, sres };
    if (res && !cur.user) { const g = (res.diagrams.M.isZero ? res.diagrams.V : res.diagrams.M).absMax.at[0]; cur.x = g ? (g.a + g.b) / 2 : res.L / 2; }
    if (cur.x != null && res) cur.x = clamp(cur.x, 0, res.L);
    save(); renderAll();
  }

  /* ── dibujo ── */
  const ML = 46, MR = 30, SV = (inner, W, H, extra = '') => `<svg class="sv" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" ${extra}>${inner}</svg>`;
  const r1 = (v) => Math.round(v * 10) / 10, tw = (s, f) => String(s).length * f * 0.6 + 4;
  const sty = { ld: 'fill:none;stroke:var(--load);stroke-width:2;stroke-linecap:round', lh: 'fill:var(--load)', tx: 'font:600 11.5px system-ui,sans-serif;fill:var(--load);paint-order:stroke;stroke:var(--sf);stroke-width:3px', gr: 'stroke:var(--edge);stroke-width:1.5;fill:none;stroke-linecap:round', sf: 'fill:var(--sf);stroke:var(--edge);stroke-width:1.6;stroke-linejoin:round', rc: 'fill:none;stroke:var(--react);stroke-width:2;stroke-linecap:round', rt: 'font:600 11px system-ui,sans-serif;fill:var(--react);paint-order:stroke;stroke:var(--sf);stroke-width:3px' };
  const arrow = (x1, y1, x2, y2, c1 = sty.ld, c2 = sty.lh, hl = 9) => { const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, bx = x2 - ux * hl, by = y2 - uy * hl; return `<line style="${c1}" x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(bx)}" y2="${r1(by)}"/><path style="${c2}" d="M${r1(x2)},${r1(y2)}L${r1(bx - uy * 4)},${r1(by + ux * 4)}L${r1(bx + uy * 4)},${r1(by - ux * 4)}Z"/>`; };
  function support(t, x, side) {
    const g = sty.gr, f = sty.sf;
    const hat = (x0, y0, n, dx, dy, s) => Array.from({ length: n }, (_, i) => `<line style="${g}" x1="${r1(x0 + i * s)}" y1="${y0}" x2="${r1(x0 + i * s + dx)}" y2="${y0 + dy}"/>`).join('');
    const vh = (xx, d) => Array.from({ length: 7 }, (_, i) => `<line style="${g}" x1="${r1(xx)}" y1="${-19 + i * 6.4}" x2="${r1(xx + d * 7)}" y2="${-13 + i * 6.4}"/>`).join('');
    if (t === 'pin') return `<path style="${f}" d="M${r1(x)},6L${r1(x - 10)},22L${r1(x + 10)},22Z"/><line style="${g}" x1="${r1(x - 16)}" y1="22" x2="${r1(x + 16)}" y2="22"/>${hat(x - 14, 22, 5, -4.5, 6.5, 7)}`;
    if (t === 'roller') return `<path style="${f}" d="M${r1(x)},6L${r1(x - 9)},18L${r1(x + 9)},18Z"/><circle style="${f}" cx="${r1(x - 4.6)}" cy="21.2" r="3.2"/><circle style="${f}" cx="${r1(x + 4.6)}" cy="21.2" r="3.2"/><line style="${g}" x1="${r1(x - 16)}" y1="24.6" x2="${r1(x + 16)}" y2="24.6"/>${hat(x - 14, 24.6, 5, -4.5, 6.5, 7)}`;
    if (t === 'fixed') { if (side) return `<line style="${g};stroke-width:3" x1="${r1(x)}" y1="-21" x2="${r1(x)}" y2="21"/>${vh(x, side === 'l' ? -1 : 1)}`; return `<rect style="${f}" x="${r1(x - 10)}" y="6" width="20" height="15"/>${hat(x - 8, 21, 4, -4, 5, 5.5)}`; }
    if (t === 'guided') { const d = side === 'l' ? -1 : 1, wx = x + d * 9; return `<line style="${g};stroke-width:3" x1="${r1(wx)}" y1="-21" x2="${r1(wx)}" y2="21"/>${vh(wx, d)}<circle style="${f}" cx="${r1(x + d * 4.5)}" cy="-9" r="3.3"/><circle style="${f}" cx="${r1(x + d * 4.5)}" cy="9" r="3.3"/><line style="${g};stroke-width:2.4" x1="${r1(x)}" y1="-16" x2="${r1(x)}" y2="16"/>`; }
    return `<circle style="fill:var(--sf);stroke:var(--edge);stroke-width:1.8" cx="${r1(x)}" cy="0" r="5"/>`;
  }
  function sketch(W, withReact) {
    const { b, res } = D, L = b.L, pw = W - ML - MR, X = (x) => ML + x / L * pw, f = (v) => fmt(v, 2);
    const items = []; const bodies = []; let up = 0;
    const lvl = (cx, w) => { for (let l = 0; l < 12; l++) { if (!items.some((o) => o.l === l && cx - w / 2 - 3 < o.b && cx + w / 2 + 3 > o.a)) { items.push({ l, a: cx - w / 2 - 3, b: cx + w / 2 + 3 }); return l; } } return 0; };
    const qm = Math.max(1e-300, ...b.draw.filter((l) => l.k === 'dist').map((l) => Math.max(Math.abs(l.q1), Math.abs(l.q2))));
    const labels = [], below = [];
    const cl = (cx, w) => clamp(cx, w / 2 + 3, W - w / 2 - 5);
    for (const l of b.draw) {
      if (l.k === 'point' || (l.k === 'ang' && Math.abs(l.fy) > 0.12 * Math.hypot(l.fx, l.fy))) {
        const isAng = l.k === 'ang', F = isAng ? Math.hypot(l.fx, l.fy) : Math.abs(l.fy), txt = isAng ? `${f(l.F)} ${U.F} ∠${f(l.a)}°` : `${f(F)} ${U.F}`, w = tw(txt, 11.5), cx = X(l.x);
        const ux = isAng ? l.fx / F : 0, uy = isAng ? -l.fy / F : (l.fy < 0 ? 1 : -1), sg = uy > 0 ? 1 : -1;
        const len0 = isAng ? 42 : 34, lx = cl(cx - ux * len0, w), L0 = lvl(lx, w), len = len0 + L0 * 14, tx = cx - ux * len, ty = sg * (-(6.5) - Math.abs(uy) * len) * -1;
        const tipY = sg > 0 ? -6.5 : 6.5, tailY = tipY - uy * len;
        bodies.push(arrow(tx, tailY, cx, tipY)); (sg > 0 ? labels : below).push({ x: cl(tx, w), y: sg > 0 ? tailY - 5 : tailY + 14, t: txt }); void ty;
        up = Math.max(up, sg > 0 ? -tailY + 18 : 0);
      } else if (l.k === 'ang') { const cx = X(l.x), ux = Math.sign(l.fx), txt = `${f(l.F)} ${U.F} ∠${f(l.a)}°`, w = tw(txt, 11.5), L0 = lvl(cl(cx, w), w); bodies.push(arrow(cx - ux * 40, -16 - L0 * 14, cx, -16 - L0 * 14)); labels.push({ x: cl(cx - ux * 20, w), y: -22 - L0 * 14, t: txt }); up = Math.max(up, 30 + L0 * 14); }
      else if (l.k === 'dist') {
        const upw = l.q1 + l.q2 > 0, h = (q) => (Math.abs(q) < 1e-12 ? 0 : Math.max(8, 28 * Math.abs(q) / qm)), h1 = h(l.q1), h2 = h(l.q2), x1 = X(l.x1), x2 = X(l.x2), s = upw ? 1 : -1, y0 = s * 6;
        let ar = ''; const n = Math.max(2, Math.min(40, Math.round((x2 - x1) / 17) + 1)); for (let i = 0; i < n; i++) { const t = i / (n - 1), hh = h1 + (h2 - h1) * t; if (hh >= 7) ar += arrow(x1 + (x2 - x1) * t, y0 + s * hh, x1 + (x2 - x1) * t, y0 + s * 0.5, sty.ld, sty.lh, 6.5); }
        bodies.push(`<path style="fill:var(--load);fill-opacity:.12;stroke:var(--load);stroke-width:1.5" d="M${r1(x1)},${y0}L${r1(x1)},${r1(y0 + s * h1)}L${r1(x2)},${r1(y0 + s * h2)}L${r1(x2)},${y0}Z"/>${ar}`);
        const txt = Math.abs(l.q1 - l.q2) < 1e-12 ? `${f(Math.abs(l.q1))} ${U.Q}` : `${f(Math.abs(l.q1))}→${f(Math.abs(l.q2))} ${U.Q}`, w = tw(txt, 11.5), cx = cl((x1 + x2) / 2, w), L0 = lvl(cx, w), hy = Math.max(h1, h2) + 8 + L0 * 14;
        (upw ? below : labels).push({ x: cx, y: upw ? hy + 8 : -hy, t: txt }); if (!upw) up = Math.max(up, hy + 12);
      } else if (l.k === 'mom') {
        const cx = X(l.x), ccw = l.m > 0, r = 16, a0 = -48, a1 = 228, Pp = (a) => [cx + r * Math.cos(a * Math.PI / 180), -r * Math.sin(a * Math.PI / 180)], [sx, sy] = ccw ? Pp(a0) : Pp(a1), [ex, ey] = ccw ? Pp(a1) : Pp(a0), s = ccw ? 1 : -1, ea = (ccw ? a1 : a0) * Math.PI / 180, ux = -s * Math.sin(ea), uy = -s * Math.cos(ea);
        bodies.push(`<path style="${sty.ld}" d="M${r1(sx)},${r1(sy)}A${r},${r} 0 1 ${ccw ? 0 : 1} ${r1(ex)},${r1(ey)}"/>` + `<path style="${sty.lh}" d="M${r1(ex + ux)},${r1(ey + uy)}L${r1(ex - ux * 8 - uy * 4)},${r1(ey - uy * 8 + ux * 4)}L${r1(ex - ux * 8 + uy * 4)},${r1(ey - uy * 8 - ux * 4)}Z"/>`);
        const txt = `${f(Math.abs(l.m))} ${U.M}`, w = tw(txt, 11.5), L0 = lvl(cl(cx, w), w); labels.push({ x: cl(cx, w), y: -26 - L0 * 14, t: txt }); up = Math.max(up, 34 + L0 * 14);
      } else if (l.k === 'tor') {
        const cx = X(l.x), d = l.t >= 0 ? 1 : -1, tip = cx + d * 21, txt = `T=${f(Math.abs(l.t))} ${U.M}`, w = tw(txt, 11.5), L0 = lvl(cl(cx, w), w), y = -17;
        bodies.push(`<line style="${sty.ld}" x1="${r1(cx - d * 21)}" y1="${y}" x2="${r1(tip - d * 6)}" y2="${y}"/>` + [0, 8].map((o) => `<path style="${sty.lh}" d="M${r1(tip - d * o)},${y}L${r1(tip - d * (o + 8))},${y - 4}L${r1(tip - d * (o + 8))},${y + 4}Z"/>`).join(''));
        labels.push({ x: cl(cx, w), y: -25 - L0 * 14, t: txt }); up = Math.max(up, 34 + L0 * 14);
      }
    }
    const sup = b.sups.map((s) => support(s.type, X(s.x), s.type === 'hinge' ? 0 : Math.abs(s.x) < 1e-9 * L ? 'l' : Math.abs(s.x - L) < 1e-9 * L ? 'r' : 0)).join('');
    let react = '', rh = 0;
    if (withReact && res) res.supports.forEach((r) => { const cx = X(r.x), ln = []; if (r.ry != null) ln.push(`Ry=${f(Math.abs(r.ry))} ${U.F} ${r.ry >= 0 ? '↑' : '↓'}`); if (r.rx != null && Math.abs(r.rx) > 1e-9) ln.push(`Rx=${f(Math.abs(r.rx))} ${U.F} ${r.rx >= 0 ? '→' : '←'}`); if (r.mz != null && Math.abs(r.mz) > 1e-9) ln.push(`M=${f(Math.abs(r.mz))} ${U.M} ${r.mz >= 0 ? '↺' : '↻'}`); if (r.rt != null && Math.abs(r.rt) > 1e-9) ln.push(`Rt=${f(Math.abs(r.rt))} ${U.M}`);
      if (r.ry != null && Math.abs(r.ry) > 0) react += r.ry > 0 ? arrow(cx, 66, cx, 36, sty.rc, 'fill:var(--react)') : arrow(cx, 36, cx, 66, sty.rc, 'fill:var(--react)'); const w = Math.max(...ln.map((t) => tw(t, 11)), 10);
      ln.forEach((t, i) => { react += `<text style="${sty.rt}" x="${r1(cl(cx, w))}" y="${78 + i * 13}" text-anchor="middle">${esc(t)}</text>`; }); rh = Math.max(rh, 78 + ln.length * 13 + 4); });
    const top = Math.max(up, 28) + 8, H = Math.ceil(top + Math.max(34, rh) + 8), g = (a) => a.map((t) => `<text style="${sty.tx}" x="${r1(t.x)}" y="${r1(t.y)}" text-anchor="middle">${esc(t.t)}</text>`).join('');
    const inner = `<g transform="translate(0,${top})"><rect style="fill:var(--beam);stroke:var(--edge);stroke-width:1.2" x="${r1(X(0))}" y="-6" width="${r1(pw)}" height="12" rx="2.5"/>${sup}${bodies.join('')}${g(labels)}${g(below.map((t) => ({ x: t.x, y: t.y + 28, t: t.t })))}${react}<g class="xh" visibility="hidden"><line style="stroke:var(--ink);stroke-dasharray:3 3;opacity:.6" y1="${-top}" y2="${H - top}" x1="-50" x2="-50"/></g></g>`;
    return SV(inner, W, H, `data-ml="${ML}" data-mr="${MR}" data-w="${W}"`);
  }
  function niceTicks(min, max, n) { const span = max - min; if (!(span > 0)) return []; const e = Math.pow(10, Math.floor(Math.log10(span / n))), fr = span / n / e, st2 = (fr < 1.4 ? 1 : fr < 3 ? 2 : fr < 7 ? 5 : 10) * e, o = []; for (let k = Math.ceil(min / st2 - 1e-9); k * st2 <= max + 1e-9 * st2; k++) o.push(+(k * st2).toFixed(12)); return { t: o, dec: Math.min(4, Math.max(0, -Math.floor(Math.log10(st2) + 1e-9))) }; }
  /** Diagrama genérico. pts: polilínea [x,y]. marks: [{x, v, txt}]. */
  function chart(key, color, name, unit, pts, marks, W, kind, H0 = Math.round(Math.min(Math.max(W * 0.2, 170), 340))) {
    const L = D.b.L, pw = W - ML - MR, X = (x) => ML + x / L * pw, vs = pts.map((p) => p[1]), mx = Math.max(0, ...vs), mn = Math.min(0, ...vs), zero = Math.max(Math.abs(mx), Math.abs(mn)) < 1e-12, H = zero ? 80 : H0, top = 28, bot = 22, ph = H - top - bot;
    const lo = zero ? -1 : mn, hi = zero ? 1 : mx, rp = !zero && hi > 0 ? 24 : 8, rn = !zero && lo < 0 ? 26 : 8, inv = !!(st.flip && st.flip[key]), rt = inv ? rn : rp, rb = inv ? rp : rn, ys = (ph - rt - rb) / (hi - lo), Y = (v) => (inv ? top + rt + (v - lo) * ys : top + rt + (hi - v) * ys), y0 = Y(0);
    let o = `<circle cx="14" cy="15" r="4.5" style="fill:${color}"/><text x="24" y="19" style="font:700 12.5px system-ui;fill:var(--ink)">${esc(key)} · ${esc(name)} <tspan style="font-weight:500;fill:var(--ink2)" dx="5">[${esc(unit)}]${inv ? ' · + hacia abajo' : ''}</tspan></text>`;
    if (!zero) { const tk = niceTicks(lo - rn / ys, hi + rp / ys, 4); if (tk.t) tk.t.forEach((v) => { const y = Y(v); if (y < top || y > top + ph) return; o += `<line x1="${ML}" y1="${r1(y)}" x2="${W - MR}" y2="${r1(y)}" style="stroke:var(--grid)"/><text x="${ML - 6}" y="${r1(y + 3.5)}" text-anchor="end" style="font:10px system-ui;fill:var(--ink2)">${Math.abs(v) >= 1e4 ? fmt(v / 1e3, 1) + 'k' : fmt(v, tk.dec)}</text>`; }); D.res.breakpoints.forEach((x) => { if (x > 1e-9 * L && x < L * (1 - 1e-9)) o += `<line x1="${r1(X(x))}" y1="${top}" x2="${r1(X(x))}" y2="${top + ph}" style="stroke:var(--axis);opacity:.35;stroke-dasharray:2 4"/>`; }); }
    const tx = niceTicks(0, L, Math.max(3, Math.min(8, Math.round(pw / 70)))); (tx.t || []).forEach((v, i) => { const lst = i === tx.t.length - 1 && Math.abs(v - L) < 1e-9 * L; o += `<text x="${r1(Math.min(X(v), W - 14))}" y="${H - 6}" text-anchor="middle" style="font:10px system-ui;fill:var(--ink2)">${fmt(v, tx.dec)}${lst ? ' ' + U.L : ''}</text><line x1="${r1(X(v))}" x2="${r1(X(v))}" y1="${r1(y0 - 3)}" y2="${r1(y0 + 3)}" style="stroke:var(--axis)"/>`; });
    o += `<line x1="${ML}" y1="${r1(y0)}" x2="${W - MR}" y2="${r1(y0)}" style="stroke:var(--axis);stroke-width:1.3"/>`;
    if (zero) o += `<text x="${r1(ML + pw / 2)}" y="${r1(y0 - 9)}" text-anchor="middle" style="font:11.5px system-ui;fill:var(--ink2)">${kind} = 0 en toda la viga</text>`;
    else { const d = pts.map((p, i) => `${i ? 'L' : 'M'}${r1(X(p[0]))},${r1(Y(p[1]))}`).join(''); o += `<path d="${d}L${r1(X(L))},${r1(y0)}L${r1(X(0))},${r1(y0)}Z" style="fill:${color};fill-opacity:.15"/><path d="${d}" style="fill:none;stroke:${color};stroke-width:2.1;stroke-linejoin:round"/>`;
      const used = []; marks.forEach((m) => { const cx = X(m.x), cy = Y(m.v), t1 = fmt(m.v, 2), t2 = ` (${m.txt})`, w = tw(t1, 11.5) * 1.07 + tw(t2, 10); let lx = cx, an = 'middle'; if (cx - w / 2 < ML + 2) { an = 'start'; lx = Math.max(cx - 5, ML + 2); } else if (cx + w / 2 > W - 4) { an = 'end'; lx = Math.min(cx + 5, W - 4); } const yt = (inv ? m.v < 0 : m.v > 0) ? cy - 11 : cy + 19, x1 = an === 'middle' ? lx - w / 2 : an === 'start' ? lx : lx - w;
        o += `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="5" style="fill:${color};stroke:var(--sf);stroke-width:2"/>`; if (used.some((u) => x1 < u[1] && x1 + w > u[0] && Math.abs(yt - u[2]) < 13)) return; used.push([x1, x1 + w, yt]); o += `<text x="${r1(lx)}" y="${r1(yt)}" text-anchor="${an}" style="font:700 11.5px system-ui;fill:${color};paint-order:stroke;stroke:var(--sf);stroke-width:3px">${esc(t1)}<tspan style="font:500 10px system-ui;fill:var(--ink2)">${esc(t2)}</tspan></text>`; }); }
    o += `<g class="xh" visibility="hidden"><line class="xl" x1="-50" x2="-50" y1="${top - 2}" y2="${top + ph}" style="stroke:var(--ink);stroke-dasharray:3 3;opacity:.65"/><circle class="xd" cx="-50" cy="${r1(y0)}" r="4.5" style="fill:var(--sf);stroke:${color};stroke-width:2.2"/></g>`;
    return SV(o, W, H, `data-ml="${ML}" data-mr="${MR}" data-w="${W}" data-y0="${r1(y0)}" data-ys="${ys}" data-inv="${inv ? 1 : 0}" data-k="${key}" role="img" aria-label="${esc(name)}"`);
  }
  const posTxt = (g) => (g.b - g.a < 1e-9 * D.b.L ? `x=${fmt(g.a, 2)}` : `x=${fmt(g.a, 2)}–${fmt(g.b, 2)}`);
  const dgMarks = (d) => { const o = [], s = d.scale * 1e-9; if (d.max.value > s) d.max.at.slice(0, 3).forEach((g) => o.push({ x: (g.a + g.b) / 2, v: d.max.value, txt: posTxt(g) })); if (d.min.value < -s) d.min.at.slice(0, 3).forEach((g) => o.push({ x: (g.a + g.b) / 2, v: d.min.value, txt: posTxt(g) })); return o; };

  /* ── formularios ── */
  const STYPES = { pin: 'Articulado (apoyo fijo)', roller: 'Rodillo (apoyo móvil)', fixed: 'Empotramiento', guided: 'Empotr. deslizante', hinge: 'Rótula interna' };
  const LT = { point: 'Carga puntual', dist: 'Carga distribuida', ang: 'Carga con ángulo', mom: 'Momento aplicado', tor: 'Torsión' };
  const fld = (id, k, lab, v, unit) => `<label class="f">${lab}${unit ? `<span class="u">${unit}</span>` : ''}<input data-id="${id}" data-k="${k}" inputmode="decimal" autocomplete="off" spellcheck="false" value="${esc(v)}"><span class="err" data-e="${id}:${k}"></span></label>`;
  const seg = (id, k, v, opts) => `<div class="seg">${opts.map(([a, t]) => `<button type="button" role="radio" data-id="${id}" data-k="${k}" data-v="${a}" aria-checked="${String(v) === String(a)}">${t}</button>`).join('')}</div>`;
  function loadCard(l, i) {
    let b = '';
    if (l.k === 'point') b = `<div class="grid2">${fld(l.id, 'x', 'Posición x', l.x, U.L)}${fld(l.id, 'P', 'Magnitud P', l.P, U.F)}</div>` + seg(l.id, 'dir', l.dir, [['down', '↓ Hacia abajo'], ['up', '↑ Hacia arriba']]);
    if (l.k === 'dist') b = seg(l.id, 'lin', l.lin, [[false, 'Uniforme'], [true, 'Variable (lineal)']]) + `<div class="grid2">${fld(l.id, 'x1', 'Inicio', l.x1, U.L)}${fld(l.id, 'x2', 'Fin', l.x2, U.L)}</div><div class="grid2">${fld(l.id, 'q1', l.lin ? 'q inicial' : 'Intensidad q', l.q1, U.Q)}${l.lin ? fld(l.id, 'q2', 'q final', l.q2, U.Q) : ''}</div>` + seg(l.id, 'dir', l.dir, [['down', '↓ Hacia abajo'], ['up', '↑ Hacia arriba']]);
    if (l.k === 'ang') b = `<div class="grid2">${fld(l.id, 'x', 'Posición x', l.x, U.L)}${fld(l.id, 'F', 'Magnitud F', l.F, U.F)}</div><div class="grid2">${fld(l.id, 'a', 'Ángulo (0–90°) desde la viga', l.a, '°')}<div class="f">Dirección${seg(l.id, 'quad', l.quad, [['ul', '↖'], ['ur', '↗'], ['dl', '↙'], ['dr', '↘']])}</div></div>`;
    if (l.k === 'mom') b = `<div class="grid2">${fld(l.id, 'x', 'Posición x', l.x, U.L)}${fld(l.id, 'M', 'Magnitud M', l.M, U.M)}</div>` + seg(l.id, 's', l.s, [['cw', '↻ Horario'], ['ccw', '↺ Antihorario']]);
    if (l.k === 'tor') b = `<div class="grid2">${fld(l.id, 'x', 'Posición x', l.x, U.L)}${fld(l.id, 'T', 'Magnitud T', l.T, U.M)}</div>` + seg(l.id, 's', l.s, [['+', '+ Vector hacia →'], ['-', '− Vector hacia ←']]);
    return `<div class="load"><header><span>${LT[l.k]} ${i + 1}</span><button data-del="${l.id}" aria-label="Eliminar">×</button></header>${b}</div>`;
  }
  const miniIcon = (p) => { const W = 100, X = (e) => 12 + clamp(expr(e, 1), 0, 1) * (W - 24); return `<svg viewBox="0 0 100 46" aria-hidden="true"><g transform="translate(0,14)"><rect x="12" y="-4" width="${W - 24}" height="8" rx="2" style="fill:var(--beam);stroke:var(--edge)"/>${p.sup.map(([t, x]) => support(t, X(x), t === 'hinge' ? 0 : expr(x, 1) <= 0 ? 'l' : expr(x, 1) >= 1 ? 'r' : 0)).join('')}</g></svg>`; };
  function renderForms() {
    $('#presets').innerHTML = PRESETS.map((p) => `<button data-pre="${p.id}" role="radio" aria-checked="${st.pre === p.id}">${miniIcon(p)}${p.name}</button>`).join('');
    $('#sups').innerHTML = st.sup.map((q, i) => `<div class="srow"><label class="f">${q.type === 'hinge' ? 'Rótula' : 'Apoyo'} ${i + 1}<select data-sid="${q.id}">${Object.entries(STYPES).map(([k, v]) => `<option value="${k}"${q.type === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>${fld(q.id, 'x', 'Posición x', q.x, U.L)}<button data-delsup="${q.id}" aria-label="Eliminar apoyo">×</button></div>`).join('');
    [['F', UF], ['L', UL], ['sl', USL], ['S', US]].forEach(([k, o]) => { $('#u-' + k).innerHTML = Object.keys(o).map((u) => `<option${st.units[k] === u ? ' selected' : ''}>${u}</option>`).join(''); });
    $('#t-L').textContent = U.L; $('#t-E').textContent = U.S; $('#t-sy').textContent = U.S;
    $('#in-L').value = st.L; $('#tors').checked = !!st.tors;
    $('#loads').innerHTML = st.loads.map(loadCard).join(''); $('#noload').hidden = st.loads.length > 0;
    renderBeamTools();
    $('#sec-type').innerHTML = Object.entries(S.SECTIONS).map(([k, v]) => `<option value="${k}"${st.sec.type === k ? ' selected' : ''}>${v.name}</option>`).join('');
    $('#sec-dims').innerHTML = S.SECTIONS[st.sec.type].dims.map(([k, lab]) => fld('sec', k, lab, st.sec.d[k] != null ? st.sec.d[k] : '', U.sl)).join('');
    $('#in-E').value = st.E; $('#in-sy').value = st.sy;
    $('#sec-prof').innerHTML = '<option value="custom">Personalizado (escribir dimensiones)</option><option value="none">Sin definir</option>' + ResLib.PROFILES.map((g) => `<optgroup label="${g.name}">${g.items.map((p) => `<option value="${p.id}">${p.name}</option>`).join('')}</optgroup>`).join(''); $('#sec-prof').value = st.prof || 'custom';
    $('#mat-sel').innerHTML = '<option value="custom">Personalizado (escribir E y σy)</option><option value="none">Sin definir (solo reacciones y diagramas)</option>' + ResLib.MATERIALS.map((m) => `<option value="${m.id}">${m.name}</option>`).join(''); $('#mat-sel').value = st.matId || 'custom';
    if (st.mode === 'frame') FrameUI.forms();
  }
  function marks() {
    $$('[data-id]').forEach((i) => { if (i.tagName !== 'INPUT') return; const m = (D.b.issues[i.dataset.id] || {})[i.dataset.k] || ''; i.classList.toggle('bad', !!m); const e = $(`[data-e="${i.dataset.id}:${i.dataset.k}"]`); if (e) e.textContent = m; });
    ['L', 'in-E', 'in-sy'].forEach(() => 0);
    const mk = (el, msg) => { el.classList.toggle('bad', !!msg); }; mk($('#in-L'), (D.b.issues.L || {}).L); mk($('#in-E'), (D.b.issues.mat || {}).E); mk($('#in-sy'), (D.b.issues.mat || {}).sy);
  }

  /* ── resultados ── */
  const unitOf = (k) => (k === 'V' || k === 'N' ? U.F : U.M), NAMES = { V: ['Fuerza cortante', 'var(--cv)'], M: ['Momento flector', 'var(--cm)'], N: ['Fuerza normal', 'var(--cn)'], T: ['Momento torsor', 'var(--ct)'] };
  const vis = (el) => el.clientWidth > 0;
  /* ── colocar cargas tocando la viga ── */
  const BD = { type: 'p', dir: 'down', mag: '10', step: '' }, BKIND = { p: 'point', d: 'dist', m: 'mom', t: 'tor' }, BNAME = { p: 'Carga puntual', d: 'Carga distribuida', m: 'Momento', t: 'Torsión' };
  const BSTEPS = { m: ['0', '0.1', '0.25', '0.5', '1'], cm: ['0', '5', '10', '25', '50', '100'], mm: ['0', '50', '100', '250', '500'], ft: ['0', '0.5', '1', '2'], in: ['0', '2', '6', '12'] }, BSTEP0 = { m: '0.5', cm: '50', mm: '250', ft: '1', in: '6' };
  const bdDirs = () => (BD.type === 'm' ? [['cw', '↻ Horario'], ['ccw', '↺ Antihorario']] : BD.type === 't' ? [['+', 'Torsión +'], ['-', 'Torsión −']] : [['down', '↓ Hacia abajo'], ['up', '↑ Hacia arriba']]);
  function renderBeamTools() {
    const el = $('#bd-tools'); if (!el) return; const dirs = bdDirs(); if (!dirs.some((q) => q[0] === BD.dir)) BD.dir = dirs[0][0];
    const list = BSTEPS[U.L] || BSTEPS.m; if (!list.includes(BD.step)) BD.step = BSTEP0[U.L] || '0.5';
    const sg = (att, l, c0) => `<div class="seg">${l.map(([v, t]) => `<button type="button" role="radio" ${att}="${v}" aria-checked="${c0 === v}">${t}</button>`).join('')}</div>`, un = BD.type === 'p' ? U.F : BD.type === 'd' ? U.Q : U.M;
    el.innerHTML = `${sg('data-bt', [['p', 'Puntual'], ['d', 'Distribuida'], ['m', 'Momento'], ['t', 'Torsión']], BD.type)}${sg('data-bd', dirs, BD.dir)}<div class="grid2"><label class="f">Magnitud<span class="u">${un}</span><input id="bd-mag" inputmode="decimal" autocomplete="off" value="${esc(BD.mag)}"></label><label class="f">Ajuste a la cuadrícula<select id="bd-step">${list.map((v) => `<option value="${v}"${v === BD.step ? ' selected' : ''}>${v === '0' ? 'Sin ajuste' : v.replace('.', ',') + ' ' + U.L}</option>`).join('')}</select></label></div>`;
  }
  function renderBeamDraw() {
    const box = $('#bd-sk'); if (!box || st.mode !== 'beam') return; const W = Math.floor(box.clientWidth); if (W < 120) return;
    if (!D.b.ok || !D.b.sups.length) { box.innerHTML = '<p class="hint" style="padding:10px">Ingrese una longitud válida para dibujar la viga.</p>'; return; }
    const s = sketch(Math.max(W, 280), false), H = +/viewBox="0 0 \d+ (\d+)"/.exec(s)[1];
    box.innerHTML = s.replace('</svg>', `<g id="bd-ov" visibility="hidden" pointer-events="none"><rect id="bd-r" y="0" height="${H}" style="fill:var(--brand);fill-opacity:.12"/><line id="bd-l" y1="0" y2="${H}" style="stroke:var(--brand);stroke-width:1.6;stroke-dasharray:4 3"/><text id="bd-t" y="12" style="font:700 11px system-ui;fill:var(--brand);paint-order:stroke;stroke:var(--sf);stroke-width:3px"></text></g></svg>`);
  }
  function bdX(e) {
    const s = $('#bd-sk svg'); if (!s || !D.b.ok) return null; const r = s.getBoundingClientRect(), W = +s.dataset.w, L = D.b.L, px = (e.clientX - r.left) * (W / (r.width || W)), x0 = clamp((px - ML) / (W - ML - MR) * L, 0, L), step = +BD.step;
    let x = step > 0 ? Math.round(x0 / step) * step : Math.round(x0 * 1000) / 1000; if (step > 0) { if (L - x0 < step / 2) x = L; if (x0 < step / 2) x = 0; } x = clamp(x, 0, L);
    return { x, px: ML + x / L * (W - ML - MR), W, ML, pw: W - ML - MR };
  }
  function bdShow(q, a) {
    const ov = $('#bd-ov'); if (!ov) return; ov.setAttribute('visibility', 'visible'); const l = $('#bd-l', ov), r = $('#bd-r', ov), t = $('#bd-t', ov), x1 = a ? q.ML + a.x1 / D.b.L * q.pw : q.px, x2 = q.px;
    l.setAttribute('x1', q.px); l.setAttribute('x2', q.px); if (a && BD.type === 'd') { r.setAttribute('x', Math.min(x1, x2)); r.setAttribute('width', Math.abs(x2 - x1)); r.setAttribute('visibility', 'visible'); } else r.setAttribute('visibility', 'hidden');
    t.textContent = a && BD.type === 'd' ? `${fmt(Math.min(a.x1, q.x), 3)} → ${fmt(Math.max(a.x1, q.x), 3)} ${U.L}` : `x = ${fmt(q.x, 3)} ${U.L}`; t.setAttribute('x', Math.min(q.px + 6, q.W - 130));
  }
  function bdPlace(a, b) {
    const L = D.b.L, ex = (v) => (Math.abs(v - L) < 1e-9 * L ? 'L' : String(+v.toPrecision(10))), mag = String(BD.mag || '10'), snap = JSON.stringify(st); let l;
    if (BD.type === 'p') l = { k: 'point', x: ex(a), P: mag, dir: BD.dir };
    else if (BD.type === 'm') l = { k: 'mom', x: ex(a), M: mag, s: BD.dir };
    else if (BD.type === 't') l = { k: 'tor', x: ex(a), T: mag, s: BD.dir };
    else { let x1 = Math.min(a, b), x2 = Math.max(a, b); if (x2 - x1 < 1e-9 * L) { x1 = 0; x2 = L; } l = { k: 'dist', x1: ex(x1), x2: ex(x2), q1: mag, q2: mag, lin: false, dir: BD.dir }; }
    l.id = uid(); st.loads.push(l); renderForms(); compute();
    toast(`${BNAME[BD.type]} agregada${l.k === 'dist' ? ` de ${l.x1} a ${l.x2}` : ` en x = ${l.x}`}`, { l: 'Deshacer', f: () => { st = JSON.parse(snap); renderForms(); compute(); } });
  }
  function initBeamDraw() {
    const box = $('#bd-sk'); let drag = null;
    box.addEventListener('pointerdown', (e) => { const q = bdX(e); if (!q) return; try { box.setPointerCapture(e.pointerId); } catch (er) { /* noop */ } drag = { x1: q.x }; bdShow(q, drag); });
    box.addEventListener('pointermove', (e) => { const q = bdX(e); if (q) bdShow(q, drag); });
    box.addEventListener('pointerup', (e) => { if (!drag) return; const q = bdX(e), a = drag.x1; drag = null; if (q) bdPlace(a, q.x); const ov = $('#bd-ov'); if (ov) ov.setAttribute('visibility', 'hidden'); });
    const off = () => { drag = null; const ov = $('#bd-ov'); if (ov) ov.setAttribute('visibility', 'hidden'); }; box.addEventListener('pointercancel', off); box.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !drag) off(); });
    $('#bd-tools').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.bt) { BD.type = b.dataset.bt; renderBeamTools(); } else if (b.dataset.bd) { BD.dir = b.dataset.bd; renderBeamTools(); } });
    $('#bd-tools').addEventListener('input', (e) => { if (e.target.id === 'bd-mag') BD.mag = e.target.value; });
    $('#bd-tools').addEventListener('change', (e) => { if (e.target.id === 'bd-step') BD.step = e.target.value; });
  }
  /* ── informe completo (PDF / imprimir) ── */
  const rtab = (head, rows) => `<table class="rt"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  function loadText(l) {
    const q = { dr: '↘', dl: '↙', ur: '↗', ul: '↖' }, e = esc, d = l.dir === 'up' ? '↑ hacia arriba' : '↓ hacia abajo';
    if (l.k === 'point') return `Puntual · x = ${e(l.x)} ${U.L} · P = ${e(l.P)} ${U.F} · ${d}`;
    if (l.k === 'ang') return `Con ángulo · x = ${e(l.x)} ${U.L} · F = ${e(l.F)} ${U.F} · ${e(l.a)}° ${q[l.quad] || ''}`;
    if (l.k === 'dist') return `Distribuida · de ${e(l.x1)} a ${e(l.x2)} ${U.L} · q = ${e(l.q1)}${l.lin ? ' → ' + e(l.q2) : ''} ${U.Q} · ${d}`;
    if (l.k === 'mom') return `Momento · x = ${e(l.x)} ${U.L} · M = ${e(l.M)} ${U.M} · ${l.s === 'ccw' ? '↺ antihorario' : '↻ horario'}`;
    return `Torsión · x = ${e(l.x)} ${U.L} · T = ${e(l.T)} ${U.M} · ${l.s === '-' ? 'sentido −' : 'sentido +'}`;
  }
  function reportHead() {
    const isF = st.mode === 'frame', FR = isF ? FrameUI.report() : null, date = new Date().toLocaleString('es', { dateStyle: 'long', timeStyle: 'short' });
    let h = `<h1>ResMat · Informe de cálculo</h1><p class="rmeta">${isF ? 'Pórtico plano' : 'Viga'} · ${esc(date)}<br>Unidades — fuerza: ${U.F} · longitud: ${U.L} · dimensiones de sección: ${U.sl} · esfuerzos: ${U.S}</p><h2>1. Datos</h2>`;
    if (!isF) h += `<p><b>Longitud total L</b> = ${esc(st.L)} ${U.L}</p><h3>Apoyos</h3>${rtab(['#', 'Tipo', 'Posición x'], st.sup.map((q, i) => [i + 1, STYPES[q.type] || q.type, `${esc(q.x)} ${U.L}`]))}<h3>Cargas</h3>${st.loads.length ? rtab(['#', 'Carga'], st.loads.map((l, i) => [i + 1, loadText(l)])) : '<p>Sin cargas.</p>'}`;
    else h += `<h3>Nudos y apoyos</h3>${rtab(['Nudo', `x [${U.L}]`, `y [${U.L}]`, 'Apoyo'], FR.nodes)}<h3>Barras</h3>${rtab(['Barra', 'Nudos', 'Longitud', 'Rótulas'], FR.members)}<h3>Cargas</h3>${FR.loads.length ? rtab(['Carga', 'Detalle'], FR.loads) : '<p>Sin cargas.</p>'}`;
    const sp = isF ? FrameUI.result.b.sp : D.b.sp, prof = st.prof && st.prof !== 'custom' && st.prof !== 'none' ? st.prof : '', mat = ResLib.material(st.matId);
    h += '<h3>Sección y material</h3>';
    if (!sp) h += '<p>Sección sin definir: se calculan reacciones y diagramas (sin deformada ni esfuerzos).</p>';
    else h += `<p><b>${esc(prof || S.SECTIONS[st.sec.type].name)}</b> — ${S.SECTIONS[st.sec.type].dims.map(([k, lab]) => `${lab} = ${esc(st.sec.d[k])} ${U.sl}`).join(' · ')}</p><div class="props">${$('#secprops').innerHTML}</div>`;
    h += String(st.E).trim() ? `<p><b>Material:</b> ${esc(mat ? mat.name : 'Personalizado')} · E = ${esc(st.E)} ${U.S}${String(st.sy).trim() ? ` · σy = ${esc(st.sy)} ${U.S}` : ''}</p>` : '<p><b>Material:</b> sin definir.</p>';
    return h + '<h2>2. Resultados</h2>';
  }
  let printing = false;
  window.addEventListener('beforeprint', () => { if (printing) return; printing = true; $('#report-head').innerHTML = reportHead(); document.body.classList.add('printing'); renderViews(); });
  window.addEventListener('afterprint', () => { printing = false; document.body.classList.remove('printing'); $('#report-head').innerHTML = ''; renderViews(); });
  function renderViews() { if (st.mode === 'frame') FrameUI.views(); else { renderPrev(); renderBeamDraw(); renderDiag(); renderStress(); } }
  function renderAll() { marks(); props(); renderPrev(); renderBeamDraw(); renderDiag(); renderStress(); }
  function props(sp) {
    const p = sp !== undefined ? sp : D.b.sp, el = $('#secprops'); if (!p) { el.innerHTML = '<p class="hint">Complete las dimensiones para ver las propiedades.</p>'; return; }
    const it = (n, v, u) => `<div>${n}<b>${v} <small>${u}</small></b></div>`;
    el.innerHTML = it('Área A', sig(p.A), 'mm²') + it('Inercia I', sig(p.I / 1e6), '×10⁶ mm⁴') + it('Módulo resistente S = I/c', sig(p.S / 1e3), '×10³ mm³') + it('Distancia al borde c', sig(p.c), 'mm') + it('Q en el eje neutro', sig(p.Q / 1e3), '×10³ mm³') + it('Constante torsional J', sig(p.J / 1e6), '×10⁶ mm⁴');
  }
  function renderPrev() { const el = $('#prev'), W = el.clientWidth; if (!W) return; if (!D.b.ok || !D.b.sups.length) { el.innerHTML = '<p class="hint">Ingrese una longitud válida.</p>'; return; } el.innerHTML = sketch(Math.max(W, 280), false); }
  function renderDiag() {
    const { b, res, err } = D, host = $('#sk'), W = host.clientWidth; if (!W) return;
    let m = ''; if (!b.ok) m += '<div class="banner e">Ingrese una longitud mayor que 0 en «Datos».</div>'; if (err) m += `<div class="banner e"><b>No se puede calcular.</b> ${esc(err.message)}</div>`;
    const n = Object.keys(b.issues).length; if (n) m += `<div class="banner">${n} dato(s) por corregir en «Datos»; no se consideran en el cálculo.</div>`;
    $('#msg').innerHTML = m; $('#msg2').innerHTML = m;
    ['#readout', '#g-V', '#g-M', '#g-N', '#g-T', '#g-W', '#tbl'].forEach((s) => { $(s).hidden = !res; });
    host.innerHTML = b.ok && b.sups.length ? sketch(W, true) : ''; if (!res) return;
    for (const k of ['V', 'M', 'N', 'T']) { const d = res.diagrams[k]; $('#g-' + k).innerHTML = chart(k, NAMES[k][1], NAMES[k][0], unitOf(k), d.polyline(), dgMarks(d), W, k) + flipBtn(k); }
    const gw = $('#g-W');
    if (D.defl) { const pts = D.defl.points.map((p) => [p[0], p[1] * DF]), dm = D.defl, mk = []; const a = dm.max, c = dm.min; if (a[1] > 1e-9) mk.push({ x: a[0], v: a[1] * DF, txt: `x=${fmt(a[0], 2)}` }); if (c[1] < -1e-9) mk.push({ x: c[0], v: c[1] * DF, txt: `x=${fmt(c[0], 2)}` }); gw.innerHTML = chart('δ', 'var(--cw)', 'Deflexión (+ hacia arriba)', U.d, pts, mk, W, 'δ') + flipBtn('δ'); gw.hidden = false; }
    else { gw.innerHTML = D.b.sp ? '<p class="hint" style="padding:12px">La deflexión no se calcula en vigas con rótulas.</p>' : '<p class="hint" style="padding:12px">Defina una sección y material válidos para ver la deflexión.</p>'; }
    $('#tbl').innerHTML = tables(); applyCursor();
  }
  const flipBtn = (k) => `<button class="flip" data-flip="${k}" title="Invertir el sentido positivo de este gráfico" aria-label="Invertir sentido del gráfico ${k}">⇅ Invertir</button>`;
  function tables() {
    const r = D.res, nm = { pin: 'Articulado', roller: 'Rodillo', fixed: 'Empotrado', guided: 'Deslizante' }, v = (x) => (x == null ? '<span style="color:var(--ink2)">—</span>' : fx(x));
    const rows = r.supports.map((s) => `<tr><td><b>${nm[s.type]}</b></td><td>${fx(s.x)}</td><td>${v(s.ry)}</td><td>${v(s.rx)}</td><td>${v(s.mz)}</td><td>${v(s.rt)}</td></tr>`).join('');
    const er = ['V', 'M', 'N', 'T'].map((k) => { const d = r.diagrams[k], p = (g) => g.slice(0, 3).map((q) => (q.b - q.a < 1e-9 * r.L ? fmt(q.a) : `${fmt(q.a)}–${fmt(q.b)}`)).join(' · '); return d.isZero ? `<tr><td><b style="color:${NAMES[k][1]}">${k}</b> <small>${unitOf(k)}</small></td><td colspan="4" style="text-align:center;color:var(--ink2)">Nula</td></tr>` : `<tr><td><b style="color:${NAMES[k][1]}">${k}</b> <small>${unitOf(k)}</small></td><td><b>${fx(d.max.value)}</b></td><td>${p(d.max.at)}</td><td><b>${fx(d.min.value)}</b></td><td>${p(d.min.at)}</td></tr>`; }).join('');
    const df = D.defl ? `<tr><td><b style="color:var(--cw)">δ</b> <small>${U.d}</small></td><td><b>${fx(D.defl.max[1] * DF, 3)}</b></td><td>${fmt(D.defl.max[0])}</td><td><b>${fx(D.defl.min[1] * DF, 3)}</b></td><td>${fmt(D.defl.min[0])}</td></tr>` : '';
    return `<div class="tw"><table><caption>Reacciones en los apoyos</caption><thead><tr><th>Apoyo</th><th>x [${U.L}]</th><th>Ry [${U.F}]</th><th>Rx [${U.F}]</th><th>M [${U.M}]</th><th>T [${U.M}]</th></tr></thead><tbody>${rows}</tbody></table><p class="hint">Ry (+) ↑ · Rx (+) → · M (+) antihorario · ${r.degree > 0 ? `viga hiperestática de grado ${r.degree}` : 'viga isostática'}</p></div>
    <div class="tw"><table><caption>Máximos y mínimos de los diagramas</caption><thead><tr><th>Diagrama</th><th>Máx</th><th>en x [${U.L}]</th><th>Mín</th><th>en x [${U.L}]</th></tr></thead><tbody>${er}${df}</tbody></table></div>`;
  }
  /* ── esfuerzos ── */
  const PN = { top: 'Fibra superior', na: 'Eje neutro', bottom: 'Fibra inferior' };
  function renderStress() {
    const { res, b } = D, sel = $('#st-sel'); if (!res) { ['#st-sel', '#st-tbl', '#st-mohr', '#st-env'].forEach((s) => { $(s).hidden = !!$(s) && s !== '#st-sel'; }); $('#st-sel').innerHTML = '<p class="hint">Corrija los datos para calcular esfuerzos.</p>'; return; }
    ['#st-tbl', '#st-mohr', '#st-env'].forEach((s) => { $(s).hidden = false; });
    if (!b.sp) { sel.innerHTML = '<p class="hint">Defina una sección transversal válida en «Datos» (forma y dimensiones) para calcular esfuerzos.</p>'; ['#st-tbl', '#st-mohr', '#st-env'].forEach((s) => { $(s).hidden = true; }); return; }
    const L = res.L, x = clamp(cur.x == null ? L / 2 : cur.x, 0, L), eps = 1e-9 * L, atB = res.breakpoints.some((q) => Math.abs(q - x) <= eps), side = x >= L - eps ? -1 : 1;
    const sr = D.sres.diagrams, V = res.diagrams.V.at(x, side), M = res.diagrams.M.at(x, side), N = res.diagrams.N.at(x, side), T = res.diagrams.T.at(x, side), r = S.atSection(b.sp, sr.V.at(x, side), sr.M.at(x, side), sr.N.at(x, side), sr.T.at(x, side)), sy = b.syU, kk = U.fS;
    for (const q of ['sN', 'sB', 'tV', 'tT']) r[q] *= kk; for (const pp of Object.values(r.points)) for (const q of ['sx', 'sy', 'tau', 'center', 'R', 's1', 's2', 'tmax', 'vm', 'tresca']) pp[q] *= kk; const pl = r.points[cur.pt];
    sel.innerHTML = `<h2>Sección de análisis</h2><label class="f">Posición x <span class="u">${U.L}</span><input id="st-x" inputmode="decimal" value="${fmt(x, 3)}"></label><input type="range" id="st-r" min="0" max="${L}" step="${L / 400}" value="${x}" aria-label="Posición de la sección"><p class="hint">${atB ? 'Está sobre una carga o apoyo: se usan los valores justo a la derecha. ' : ''}Solicitaciones: V = ${fx(V)} ${U.F} · M = ${fx(M)} ${U.M} · N = ${fx(N)} ${U.F} · T = ${fx(T)} ${U.M}</p>`;
    const row = (k, p) => `<tr><td><b>${PN[k]}</b></td><td>${fx(p.sx)}</td><td>${fx(p.tau)}</td><td>${fx(p.s1)}</td><td>${fx(p.s2)}</td><td>${fx(p.tmax)}</td><td>${fx(p.vm)}</td><td>${sy > 0 ? fx(sy / Math.max(p.vm, 1e-12), 2) : '—'}</td></tr>`;
    $('#st-tbl').innerHTML = `<h2>Esfuerzos en la sección (${U.S})</h2><div class="kv"><span>Axial σ = N/A</span><b>${fx(r.sN)} ${U.S}</b><span>Flexión σ = M·c/I (borde)</span><b>±${fx(Math.abs(r.sB))} ${U.S}</b><span>Cortante τ = V·Q/(I·b) (eje neutro)</span><b>${fx(r.tV)} ${U.S}</b><span>Torsión τ = T·r/J (superficie)</span><b>${fx(r.tT)} ${U.S}</b></div>
      <div class="tw" style="margin-top:12px"><table><thead><tr><th>Punto</th><th>σ</th><th>τ</th><th>σ₁</th><th>σ₂</th><th>τmáx</th><th>σ von Mises</th><th>n</th></tr></thead><tbody>${Object.entries(r.points).map(([k, p]) => row(k, p)).join('')}</tbody></table></div><p class="hint">σ: normal total (axial + flexión; + tracción). τ: cortante + torsión (suma en valor absoluto, caso desfavorable). n = σy / σ von Mises.</p>`;
    $('#st-mohr').innerHTML = `<h2>Círculo de Mohr</h2><div class="sel">${Object.keys(PN).map((k) => `<button data-pt="${k}" role="radio" aria-checked="${cur.pt === k}">${PN[k]}</button>`).join('')}</div>${mohr(pl, Math.min(560, $('#st-mohr').clientWidth || 340))}
      <div class="kv"><span>Esfuerzo principal σ₁</span><b>${fx(pl.s1)} ${U.S}</b><span>Esfuerzo principal σ₂</span><b>${fx(pl.s2)} ${U.S}</b><span>Cortante máximo τmáx = R</span><b>${fx(pl.tmax)} ${U.S}</b><span>Ángulo de planos principales θp</span><b>${fx(pl.thetaP, 1)}°</b><span>von Mises</span><b>${fx(pl.vm)} ${U.S}</b><span>Tresca (2τmáx)</span><b>${fx(pl.tresca)} ${U.S}</b></div>`;
    const e = D.env, xs = (o) => `x=${fmt(o.x, 2)} · ${o.pt === 'surf' ? 'superf.' : o.pt === 'na' ? 'E.N.' : o.pt === 'top' ? 'sup.' : o.pt === 'bottom' ? 'inf.' : 'borde'}`;
    const ns = (n) => (!isFinite(n) ? '—' : `<b class="${n >= 1 ? 'ok' : 'no'}">${fmt(n, 2)}${n >= 1 ? ' ✓' : ' ✗'}</b>`);
    $('#st-env').innerHTML = `<h2>Esfuerzos críticos en toda la viga</h2><div class="tw"><table><thead><tr><th>Esfuerzo</th><th>${U.S}</th><th>Dónde [${U.L}]</th></tr></thead><tbody>
      <tr><td>Tracción máxima σ</td><td><b>${fx(e.sT.v)}</b></td><td>${xs(e.sT)}</td></tr><tr><td>Compresión máxima σ</td><td><b>${fx(e.sC.v)}</b></td><td>${xs(e.sC)}</td></tr>
      <tr><td>Flexión máx |σ| = |M|máx/S</td><td><b>${fx(Math.abs(e.sB.v))}</b></td><td>${xs(e.sB)}</td></tr><tr><td>Cortante por fuerza τ = VQ/Ib</td><td><b>${fx(e.tV.v)}</b></td><td>${xs(e.tV)}</td></tr>
      <tr><td>Cortante por torsión τ</td><td><b>${fx(e.tT.v)}</b></td><td>${xs(e.tT)}</td></tr><tr><td>von Mises máx</td><td><b>${fx(e.vm.v)}</b></td><td>${xs(e.vm)}</td></tr><tr><td>Tresca máx</td><td><b>${fx(e.tresca.v)}</b></td><td>${xs(e.tresca)}</td></tr></tbody></table></div>
      <div class="kv"><span>Factor de seguridad (von Mises), σy = ${fmt(sy)} ${U.S}</span>${ns(e.n)}<span>Factor de seguridad (Tresca)</span>${ns(e.nTresca)}${D.defl ? `<span>Deflexión máxima |δ|</span><b>${fx(Math.abs(D.defl.absMax[1]) * DF, 3)} ${U.d} (L/${fmt(D.b.L / Math.max(Math.abs(D.defl.absMax[1]), 1e-300), 0)})</b>` : ''}</div>`;
  }
  function mohr(p, W) {
    const H = 250, pad = 38, c = p.center, R = Math.max(p.R, 1e-9), lo = Math.min(p.s2, 0, p.sx) - 0.15 * R, hi = Math.max(p.s1, 0, p.sx) + 0.15 * R, sc = Math.min((W - 2 * pad) / (hi - lo), (H - 2 * 44) / (2 * R * 1.15)), X = (s) => pad + (s - lo) * sc, cy = H / 2, Yy = (t) => cy + t * sc;
    const dot = (s, t, lab, col, dx = 6, dy = -6) => `<circle cx="${r1(X(s))}" cy="${r1(Yy(t))}" r="4.5" style="fill:${col};stroke:var(--sf);stroke-width:1.5"/><text x="${r1(X(s) + dx)}" y="${r1(Yy(t) + dy)}" style="font:700 11px system-ui;fill:${col};paint-order:stroke;stroke:var(--sf);stroke-width:3px">${esc(lab)}</text>`;
    return SV(`<line x1="${pad - 10}" y1="${cy}" x2="${W - 8}" y2="${cy}" style="stroke:var(--axis)"/><line x1="${r1(X(0))}" y1="14" x2="${r1(X(0))}" y2="${H - 12}" style="stroke:var(--axis)"/><text x="${W - 10}" y="${cy - 6}" text-anchor="end" style="font:11px system-ui;fill:var(--ink2)">σ</text><text x="${r1(X(0) + 6)}" y="24" style="font:11px system-ui;fill:var(--ink2)">τ (+ abajo)</text>
      <circle cx="${r1(X(c))}" cy="${cy}" r="${r1(R * sc)}" style="fill:var(--cm);fill-opacity:.07;stroke:var(--cm);stroke-width:2"/><line x1="${r1(X(p.sx))}" y1="${r1(Yy(p.tau))}" x2="${r1(X(p.sy))}" y2="${r1(Yy(-p.tau))}" style="stroke:var(--ink2);stroke-dasharray:4 3"/>
      ${dot(p.s1, 0, 'σ₁ ' + fx(p.s1, 1), 'var(--cv)', 4, -8)}${dot(p.s2, 0, 'σ₂ ' + fx(p.s2, 1), 'var(--cv)', -4, -8).replace('<text ', '<text text-anchor="end" ')}${dot(c, -R, 'τmáx ' + fx(R, 1), 'var(--cn)', 6, 4)}${dot(p.sx, p.tau, 'A', 'var(--cm)', 7, 4)}${dot(p.sy, -p.tau, 'B', 'var(--cm)', -14, -6)}${dot(c, 0, '', 'var(--ink2)')}`, W, H, 'role="img" aria-label="Círculo de Mohr"');
  }
  /* ── cursor ── */
  function applyCursor() {
    const r = D && D.res; if (!r) return; const L = r.L, x = clamp(cur.x == null ? L / 2 : cur.x, 0, L);
    $$('#p-diag svg[data-w]').forEach((s) => { const w = +s.dataset.w, px = +s.dataset.ml + x / L * (w - s.dataset.ml - s.dataset.mr), g = $('.xh', s); if (!g) return; g.setAttribute('visibility', 'visible'); const ln = $('line', g); ln.setAttribute('x1', px); ln.setAttribute('x2', px); const dot = $('.xd', g); if (dot) { const k = s.dataset.k, v = k === 'δ' ? (D.defl ? D.defl.at(x) * DF : 0) : r.diagrams[k].at(x, x >= L * (1 - 1e-9) ? -1 : 1); dot.setAttribute('cx', px); dot.setAttribute('cy', s.dataset.inv === '1' ? +s.dataset.y0 + v * s.dataset.ys : +s.dataset.y0 - v * s.dataset.ys); } });
    const tol = 1e-9 * L, atB = r.breakpoints.some((q) => Math.abs(q - x) <= tol), cell = (k, c, u) => { const d = r.diagrams[k]; let t; if (atB) { const a = d.at(x, -1), b2 = d.at(x, 1); t = Math.abs(a - b2) > Math.max(d.tol * 10, 1e-12) ? `${fmt(a)}→${fmt(b2)}` : fmt(b2); } else t = fmt(d.at(x, 1)); return `<div style="--c:${c}"><small>${k}</small>${t}</div>`; };
    $('#readout').innerHTML = `<div><small>x</small>${fmt(x, 3)} ${U.L}</div>${cell('V', 'var(--cv)')}${cell('M', 'var(--cm)')}${cell('N', 'var(--cn)')}${cell('T', 'var(--ct)')}<div style="--c:var(--cw)"><small>δ ${U.d}</small>${D.defl ? fmt(D.defl.at(x) * DF, 3) : '—'}</div>`;
  }
  /* ── exportación ── */
  const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  function dl(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
  function exportPng() {
    const svgs = st.mode === 'frame' ? $$('#fr-sk svg, #fr-N svg, #fr-V svg, #fr-M svg, #fr-D svg') : $$('#sk svg, #g-V svg, #g-M svg, #g-N svg, #g-T svg, #g-W svg'), cs = getComputedStyle(document.documentElement), W = 900, light = { '--ink': '#0f172a', '--ink2': '#475569', '--sf': '#ffffff', '--beam': '#cbd5e1', '--edge': '#334155', '--grid': '#e8edf3', '--axis': '#64748b', '--cv': '#2563eb', '--cm': '#dc2626', '--cn': '#059669', '--ct': '#9333ea', '--cw': '#0891b2', '--load': '#d9480f', '--react': '#0b7285' };
    void cs; let y = 56, out = ''; const b = D.b;
    for (const s of svgs) { const w = +s.getAttribute('width'), h = +s.getAttribute('height'), sc = (W - 20) / w; let inner = s.innerHTML.replace(/var\((--[a-z0-9]+)\)/g, (m, v) => light[v] || '#000'); inner = inner.replace(/visibility="hidden"/g, 'visibility="hidden"').replace(/<g class="xh"[^]*?<\/g>/g, ''); out += `<g transform="translate(10,${y}) scale(${sc})">${inner}</g>`; y += h * sc + 6; }
    const H = Math.ceil(y + 10), svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff"/><text x="12" y="26" style="font:700 18px system-ui;fill:#0f172a">ResMat · ${st.mode === 'frame' ? 'Pórtico plano' : esc(pre(st.pre).name) + ' · L = ' + fmt(b.L) + ' ' + U.L}</text><text x="12" y="46" style="font:12px system-ui;fill:#475569">Sección: ${esc(S.SECTIONS[st.sec.type].name)} · E = ${esc(st.E)} ${U.S} · σy = ${esc(st.sy)} ${U.S}</text>${out}</svg>`;
    const img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    img.onload = () => { const c = document.createElement('canvas'); c.width = W * 2; c.height = H * 2; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); c.toBlob((bl) => dl(bl, `resmat-${stamp()}.png`)); };
    img.src = url;
  }
  function exportCsv() {
    if (st.mode === 'frame') { const d = SEP === ',' ? ';' : ',', f = (v) => (v == null || v === '' ? '' : typeof v === 'number' ? String(+v.toPrecision(10)).replace('.', SEP) : v); dl(new Blob(['\uFEFF' + FrameUI.csvRows().map((r2) => r2.map(f).join(d)).join('\r\n')], { type: 'text/csv;charset=utf-8' }), `resmat-${stamp()}.csv`); return; }
    const r = D.res, rows = [['ResMat'], ['Apoyo', `x [${U.L}]`, `Ry [${U.F}]`, `Rx [${U.F}]`, `M [${U.M}]`, `T [${U.M}]`]]; r.supports.forEach((s) => rows.push([s.type, s.x, s.ry, s.rx, s.mz, s.rt])); rows.push([], [`x [${U.L}]`, `V [${U.F}]`, `M [${U.M}]`, `N [${U.F}]`, `T [${U.M}]`, `δ [${U.d}]`]);
    const xs = new Set(); for (let i = 0; i <= 100; i++) xs.add(r.L * i / 100); r.breakpoints.forEach((q) => xs.add(q));
    Array.from(xs).sort((a, c) => a - c).forEach((x) => { const sd = x >= r.L ? -1 : 1; rows.push([x, ...['V', 'M', 'N', 'T'].map((k) => r.diagrams[k].at(x, sd)), D.defl ? D.defl.at(x) * U.fL * U.df : '']); });
    if (D.env) { rows.push([], ['Esfuerzo crítico', U.S, `x [${U.L}]`], ['σ tracción máx', D.env.sT.v, D.env.sT.x], ['σ compresión máx', D.env.sC.v, D.env.sC.x], ['τ por cortante máx', D.env.tV.v, D.env.tV.x], ['τ por torsión máx', D.env.tT.v, D.env.tT.x], ['von Mises máx', D.env.vm.v, D.env.vm.x], ['Factor de seguridad', D.env.n]); }
    const d = SEP === ',' ? ';' : ',', f = (v) => (v == null || v === '' ? '' : typeof v === 'number' ? String(+v.toPrecision(10)).replace('.', SEP) : /[;,"]/.test(v) ? `"${v}"` : v);
    dl(new Blob(['﻿' + rows.map((r2) => r2.map(f).join(d)).join('\r\n')], { type: 'text/csv;charset=utf-8' }), `resmat-${stamp()}.csv`);
  }
  /* ── eventos ── */
  const setTab = (t) => { $$('.panel').forEach((p) => p.classList.toggle('on', p.id === 'p-' + t)); $$('.tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === t))); window.scrollTo(0, 0); renderViews(); };
  let raf = 0; const later = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; compute(); }); };
  function init() {
    const style = $('meta[name=theme-color]'); void style;
    $$('.tabs button').forEach((b) => { b.onclick = () => setTab(b.dataset.tab); });
    $('#presets').onclick = (e) => { const b = e.target.closest('[data-pre]'); if (!b) return; st.pre = b.dataset.pre; st.sup = presetSup(b.dataset.pre); cur.user = false; renderForms(); compute(); };
    $('#sups').onclick = (e) => { const d = e.target.closest('[data-delsup]'); if (!d) return; const snap = JSON.stringify(st); st.sup = st.sup.filter((q) => q.id !== d.dataset.delsup); st.pre = 'custom'; renderForms(); compute(); toast('Apoyo eliminado', { l: 'Deshacer', f: () => { st = JSON.parse(snap); setU(); renderForms(); compute(); } }); };
    $('#add-sup').onclick = () => { st.sup.push({ id: uid(), type: 'roller', x: 'L/2' }); st.pre = 'custom'; renderForms(); compute(); };
    $('#adds').onclick = (e) => { const b = e.target.closest('[data-add]'); if (!b) return; const l = NEW[b.dataset.add](); l.id = uid(); st.loads.push(l); renderForms(); compute(); };
    $('#loads').onclick = (e) => { const d = e.target.closest('[data-del]'); if (d) { const snap = JSON.stringify(st); st.loads = st.loads.filter((l) => l.id !== d.dataset.del); renderForms(); compute(); toast('Carga eliminada', { l: 'Deshacer', f: () => { st = JSON.parse(snap); renderForms(); compute(); } }); return; } const s = e.target.closest('.seg button'); if (!s) return; const l = st.loads.find((q) => q.id === s.dataset.id); if (!l) return; l[s.dataset.k] = s.dataset.v === 'true' ? true : s.dataset.v === 'false' ? false : s.dataset.v; renderForms(); compute(); };
    document.addEventListener('input', (e) => { const t = e.target; if (t.id === 'in-L') { st.L = t.value; later(); } else if (t.id === 'in-E') { st.E = t.value; st.matId = 'custom'; later(); } else if (t.id === 'in-sy') { st.sy = t.value; st.matId = 'custom'; later(); } else if (t.id === 'st-r') { cur.x = +t.value; cur.user = true; applyCursor(); renderStress(); } else if (t.id === 'st-x') { const v = expr(t.value, D.b.L); if (Number.isFinite(v)) { cur.x = clamp(v, 0, D.b.L); cur.user = true; applyCursor(); const r = $('#st-r'); if (r) r.value = cur.x; } } else if (t.dataset && t.dataset.id) { if (t.dataset.id === 'sec') { st.sec.d[t.dataset.k] = t.value; st.prof = 'custom'; } else { const l = st.loads.find((q) => q.id === t.dataset.id) || st.sup.find((q) => q.id === t.dataset.id); if (l) { l[t.dataset.k] = t.value; if (st.sup.includes(l)) st.pre = 'custom'; } } later(); } });
    document.addEventListener('change', (e) => { const t = e.target; if (t.id.startsWith('u-')) { const o = Object.assign({}, st.units); st.units[t.id.slice(2)] = t.value; convert(o, st.units); setU(); renderForms(); compute(); } else if (t.dataset.sid) { const q = st.sup.find((z) => z.id === t.dataset.sid); if (q) { q.type = t.value; st.pre = 'custom'; renderForms(); compute(); } } else if (t.id === 'tors') { st.tors = t.checked; compute(); } else if (t.id === 'sec-prof') { const v = t.value; st.prof = v; if (v === 'none') { Object.keys(st.sec.d).forEach((k) => { st.sec.d[k] = ''; }); } else if (v !== 'custom') { const p = ResLib.profile(v); if (p) st.sec = { type: p.type, d: Object.fromEntries(Object.entries(p.dims).map(([k, mm]) => [k, String(+(mm / USL[st.units.sl]).toPrecision(6))])) }; } renderForms(); compute(); } else if (t.id === 'mat-sel') { const v = t.value; st.matId = v; if (v === 'none') { st.E = ''; st.sy = ''; } else if (v !== 'custom') { const m = ResLib.material(v); if (m) { st.E = String(+(m.E * US[st.units.S]).toPrecision(8)); st.sy = String(+(m.sy * US[st.units.S]).toPrecision(8)); } } renderForms(); compute(); } else if (t.id === 'sec-type') { st.prof = 'custom'; st.sec.type = t.value; const d = {}; S.SECTIONS[t.value].dims.forEach(([k, , v]) => { d[k] = String(v); }); st.sec.d = d; renderForms(); compute(); } else if (t.id === 'st-x') { renderStress(); } });
    $('#p-stress').onclick = (e) => { const b = e.target.closest('[data-pt]'); if (b) { cur.pt = b.dataset.pt; renderStress(); } };
    document.addEventListener('focusin', (e) => { if (e.target.matches('input[data-id],#in-L,#in-E,#in-sy')) setTimeout(() => { try { e.target.select(); } catch (er) { /* noop */ } }, 0); });
    let drag = null; const mv = (s, e) => { if (!D.res) return; const r = s.getBoundingClientRect(), k = +s.dataset.w / r.width, w = +s.dataset.w, ml = +s.dataset.ml, pw = w - ml - s.dataset.mr; let x = clamp(((e.clientX - r.left) * k - ml) / pw * D.res.L, 0, D.res.L); for (const q of D.res.breakpoints) if (Math.abs((q - x) / D.res.L * pw) <= 7) { x = q; break; } cur.x = x; cur.user = true; applyCursor(); };
    const dp = $('#p-diag'); dp.addEventListener('click', (e) => { const f = e.target.closest('[data-flip]'); if (!f) return; st.flip[f.dataset.flip] = !st.flip[f.dataset.flip]; save(); renderDiag(); });
     dp.addEventListener('pointerdown', (e) => { const s = e.target.closest('svg[data-w]'); if (!s) return; drag = s; try { s.setPointerCapture(e.pointerId); } catch (er) { /* noop */ } mv(s, e); });
    dp.addEventListener('pointermove', (e) => { if (drag) mv(drag, e); else if (e.pointerType === 'mouse') { const s = e.target.closest('svg[data-w]'); if (s) mv(s, e); } }); dp.addEventListener('pointerup', () => { drag = null; }); dp.addEventListener('pointercancel', () => { drag = null; });
    $('#b-guide').onclick = () => $('#d-guide').showModal(); $('#b-ex').onclick = () => $('#d-ex').showModal(); $('#b-dl').onclick = () => { if (st.mode === 'frame' ? !(FrameUI.result && FrameUI.result.res) : !D.res) { toast('Corrija los datos para descargar.'); return; } $('#d-dl').showModal(); };
    const ALL = EXAMPLES.concat(FrameUI.examples());
    $('#ex-list').innerHTML = ALL.map((x, i) => `<button class="ex" data-i="${i}"><b>${esc(x[0])}</b><span>${esc(x[1])}</span></button>`).join('');
    $('#ex-list').onclick = (e) => { const b = e.target.closest('[data-i]'); if (!b) return; const o = ALL[+b.dataset.i][2](); if (o.mode === 'frame') { st = Object.assign(base(), o); } else { st = o; st.sup = presetSup(st.pre); st.loads.forEach((l) => { l.id = uid(); }); } if (!st.flip) st.flip = {}; setU(); cur.user = false; $('#d-ex').close(); FrameUI.setMode(st.mode); setTab('diag'); };
    $('#d-dl').onclick = (e) => { const b = e.target.closest('[data-x]'); if (!b) return; $('#d-dl').close(); if (b.dataset.x === 'png') exportPng(); else if (b.dataset.x === 'csv') exportCsv(); else setTimeout(() => window.print(), 80); };
    $$('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) d.close(); else { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); } }));
    $('#b-reset').onclick = () => { const snap = JSON.stringify(st), un = st.units, fl = st.flip, md = st.mode; st = base(); st.units = un; st.flip = fl; st.mode = md; st.fr = FrameUI.defaults(); if (md === 'frame') st.fr.loads = []; cur.user = false; renderForms(); compute(); toast('Datos limpiados', { l: 'Deshacer', f: () => { st = JSON.parse(snap); st.loads.forEach((l) => { if (!l.id) l.id = uid(); }); renderForms(); compute(); } }); };
    if ('ResizeObserver' in window) { let lw = 0; new ResizeObserver(() => { const w = $('#sk').clientWidth + $('#prev').clientWidth + (($('#fr-sk') || {}).clientWidth || 0); if (w && w !== lw) { lw = w; renderViews(); } }).observe(document.body); }
    initBeamDraw();
    FrameUI.init({ $, $$, esc, fmt, fx, uid, expr, cv, support, mohr, props, build, save, toast, U: () => U, st: () => st, setState: (o) => { st = o; if (!st.flip) st.flip = {}; setU(); }, renderForms, compute });
    if (!st.fr) st.fr = FrameUI.defaults();
    renderForms(); FrameUI.setMode(st.mode);
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      let want = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (want) location.reload(); });
      window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').then((reg) => { const ask = (w) => toast('Hay una nueva versión.', { l: 'Actualizar', f: () => { want = true; w.postMessage({ type: 'SKIP_WAITING' }); } }); if (reg.waiting && navigator.serviceWorker.controller) ask(reg.waiting); reg.addEventListener('updatefound', () => { const n = reg.installing; if (n) n.addEventListener('statechange', () => { if (n.state === 'installed' && navigator.serviceWorker.controller) ask(n); }); }); }).catch(() => {}));
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
