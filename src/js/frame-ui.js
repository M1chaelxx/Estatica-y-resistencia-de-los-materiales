/* Interfaz del modo Pórtico: datos (nudos, barras, cargas), esquema, diagramas N, V, M, deformada y esfuerzos. */
(function () {
  'use strict';
  const FE = window.FrameEngine, S = window.BeamStress;
  let A, F = null; // A = api de app.js; F = último resultado {b, res, err}
  const cur = { mem: 0, x: 0, user: false, pt: 'top' }, curves = {};
  let lockMem = -1;
  const KIND = { N: ['Fuerza normal', 'var(--cn)'], V: ['Fuerza cortante', 'var(--cv)'], M: ['Momento flector', 'var(--cm)'], D: ['Deformada', 'var(--cw)'] };
  const SUP = { '': 'Libre', fixed: 'Empotrado', pin: 'Articulado', rollerY: 'Rodillo (vertical)', rollerX: 'Rodillo (horizontal)' };
  const QUAD = { dr: [1, -1], dl: [-1, -1], ur: [1, 1], ul: [-1, 1] };
  const LT = { nf: 'Fuerza en nudo', nm: 'Momento en nudo', mp: 'Carga puntual en barra', md: 'Carga distribuida en barra', mm: 'Momento en barra' };
  const flipOf = (k) => !!(A.st().fr.flip && A.st().fr.flip[k]);

  /* ── generador y estado por defecto ── */
  const list = (txt, n, def) => { const v = String(txt == null ? '' : txt).split(/[;\s]+/).filter(Boolean).map((t) => A.expr(t, NaN)).filter((x) => Number.isFinite(x) && x > 0); if (!v.length) return Array(n).fill(def); return v.length === 1 ? Array(n).fill(v[0]) : v; };
  function gen(g) {
    const nb0 = Math.max(1, Math.min(10, Math.round(+g.bays) || 1)), ns0 = Math.max(1, Math.min(15, Math.round(+g.stories) || 1)), ws = list(g.w, nb0, 6), hs = list(g.h, ns0, 4), nb = ws.length, ns = hs.length;
    const xs = [0], ys = [0]; ws.forEach((w) => xs.push(+(xs[xs.length - 1] + w).toPrecision(10))); hs.forEach((h) => ys.push(+(ys[ys.length - 1] + h).toPrecision(10)));
    const nodes = [], members = [], id = (i, j) => nodes.find((n) => n.key === `${i},${j}`);
    for (let j = 0; j <= ns; j++) for (let i = 0; i <= nb; i++) nodes.push({ id: A.uid(), key: `${i},${j}`, x: String(xs[i]), y: String(ys[j]), sup: j === 0 ? g.base : '' });
    for (let j = 0; j < ns; j++) for (let i = 0; i <= nb; i++) members.push({ id: A.uid(), a: id(i, j).id, b: id(i, j + 1).id, hA: false, hB: false });
    for (let j = 1; j <= ns; j++) for (let i = 0; i < nb; i++) members.push({ id: A.uid(), a: id(i, j).id, b: id(i + 1, j).id, hA: false, hB: false });
    nodes.forEach((n) => { delete n.key; });
    return { nodes, members, nb, ns };
  }
  const defGen = () => ({ bays: '1', stories: '1', w: '6', h: '4', base: 'fixed' });
  function defaults() {
    const g = defGen(), m = gen(g), beam = m.members[m.members.length - 1].id;
    return Object.assign(m, { gen: g, flip: {}, loads: [{ id: A.uid(), k: 'nf', node: m.nodes[2 * 1 + 0].id, F: '10', a: '0', quad: 'dr' }, { id: A.uid(), k: 'md', mem: beam, x1: '0', x2: 'L', q1: '10', q2: '10', lin: false, dir: 'down' }] });
  }
  const newLoad = (k, fr) => {
    const n0 = fr.nodes[fr.nodes.length - 1], m0 = fr.members[fr.members.length - 1], id = A.uid();
    if (k === 'nf') return { id, k, node: n0 && n0.id, F: '10', a: '0', quad: 'dr' };
    if (k === 'nm') return { id, k, node: n0 && n0.id, M: '10', s: 'cw' };
    if (k === 'mp') return { id, k, mem: m0 && m0.id, x: 'L/2', F: '10', a: '90', quad: 'dr' };
    if (k === 'md') return { id, k, mem: m0 && m0.id, x1: '0', x2: 'L', q1: '10', q2: '10', lin: false, dir: 'down' };
    return { id, k: 'mm', mem: m0 && m0.id, x: 'L/2', M: '10', s: 'cw' };
  };

  /* ── modelo ── */
  function build() {
    const st = A.st(), fr = st.fr, U = A.U(), expr = A.expr, issues = {}, flag = (id, k, m) => { (issues[id] = issues[id] || {})[k] = m; };
    const nIdx = {}, nodes = fr.nodes.map((n, i) => { nIdx[n.id] = i; const x = expr(n.x, NaN), y = expr(n.y, NaN); if (!Number.isFinite(x)) flag(n.id, 'x', 'Valor no válido.'); if (!Number.isFinite(y)) flag(n.id, 'y', 'Valor no válido.'); return { x, y }; });
    const mem = [], mIdx = {};
    fr.members.forEach((m, k) => {
      const a = nIdx[m.a], b = nIdx[m.b]; if (a == null || b == null) { flag(m.id, 'a', 'Elija los nudos.'); return; } if (a === b) { flag(m.id, 'b', 'Debe ser otro nudo.'); return; }
      const A0 = nodes[a], B0 = nodes[b]; if (![A0.x, A0.y, B0.x, B0.y].every(Number.isFinite)) return;
      const dx = B0.x - A0.x, dy = B0.y - A0.y, L = Math.hypot(dx, dy); if (L < 1e-9) { flag(m.id, 'b', 'Los nudos coinciden.'); return; }
      const sw = dx < -1e-9 * L || (Math.abs(dx) <= 1e-9 * L && dy < 0), r = sw ? { a: b, b: a, hA: !!m.hB, hB: !!m.hA } : { a, b, hA: !!m.hA, hB: !!m.hB };
      mIdx[m.id] = mem.length; mem.push(Object.assign(r, { id: m.id, k, L: L, c: (sw ? -dx : dx) / L, s: (sw ? -dy : dy) / L }));
    });
    const sup = {}; fr.nodes.forEach((n) => { if (n.sup && nIdx[n.id] != null) sup[nIdx[n.id]] = n.sup; });
    const model = { nodes, members: mem.map((m) => ({ a: m.a, b: m.b, hA: m.hA, hB: m.hB })), supports: sup, EA: 0, EI: 0, nodeLoads: [], point: [], dist: [], moment: [] }, draw = [];
    const num = (id, k, v, L) => { const r = expr(v, L); if (!Number.isFinite(r)) flag(id, k, String(v).trim() ? 'Valor no válido.' : 'Requerido.'); return r; };
    const pos = (id, k, v, L) => { const r = num(id, k, v, L); if (Number.isFinite(r) && (r < -1e-9 * L || r > L * (1 + 1e-9))) flag(id, k, 'Debe estar entre 0 y la longitud de la barra.'); return r; };
    for (const l of fr.loads) {
      const e0 = JSON.stringify(issues[l.id] || {});
      if (l.k === 'nf' || l.k === 'nm') {
        const n = nIdx[l.node]; if (n == null) { flag(l.id, 'node', 'Elija un nudo.'); continue; }
        if (l.k === 'nf') { const Fv = num(l.id, 'F', l.F), a = num(l.id, 'a', l.a); if (a < 0 || a > 90) flag(l.id, 'a', 'Use 0° a 90°.'); if (!issues[l.id]) { const q = QUAD[l.quad], r = a * Math.PI / 180, fx = q[0] * Fv * Math.cos(r), fy = q[1] * Fv * Math.sin(r); model.nodeLoads.push({ n, fx, fy, m: 0 }); draw.push({ k: 'nf', n, fx, fy, F: Fv, a }); } }
        else { const Mv = num(l.id, 'M', l.M); if (!issues[l.id]) { const m = (l.s === 'ccw' ? 1 : -1) * Mv; model.nodeLoads.push({ n, fx: 0, fy: 0, m }); draw.push({ k: 'nm', n, m }); } }
      } else {
        const mi = mIdx[l.mem]; if (mi == null) { flag(l.id, 'mem', 'Elija una barra válida.'); continue; } const Lm = mem[mi].L;
        if (l.k === 'mp') { const a0 = pos(l.id, 'x', l.x, Lm), Fv = num(l.id, 'F', l.F), a = num(l.id, 'a', l.a); if (a < 0 || a > 90) flag(l.id, 'a', 'Use 0° a 90°.'); if (!issues[l.id]) { const q = QUAD[l.quad], r = a * Math.PI / 180, fx = q[0] * Fv * Math.cos(r), fy = q[1] * Fv * Math.sin(r); model.point.push({ mem: mi, a: a0, fx, fy }); draw.push({ k: 'mp', mem: mi, a: a0, fx, fy, F: Fv, ang: a }); } }
        if (l.k === 'mm') { const a0 = pos(l.id, 'x', l.x, Lm), Mv = num(l.id, 'M', l.M); if (!issues[l.id]) { const m = (l.s === 'ccw' ? 1 : -1) * Mv; model.moment.push({ mem: mi, a: a0, m }); draw.push({ k: 'mm', mem: mi, a: a0, m }); } }
        if (l.k === 'md') { const a1 = pos(l.id, 'x1', l.x1, Lm), a2 = pos(l.id, 'x2', l.x2, Lm), q1 = num(l.id, 'q1', l.q1, Lm), q2 = l.lin ? num(l.id, 'q2', l.q2, Lm) : q1; if (Number.isFinite(a1) && Number.isFinite(a2) && a2 - a1 <= 1e-9 * Lm) flag(l.id, 'x2', 'Debe ser mayor que el inicio.');
          if (!issues[l.id]) { const d = { down: [0, -1], up: [0, 1], right: [1, 0], left: [-1, 0] }[l.dir], perp = l.dir === 'pp' || l.dir === 'pn', sg = l.dir === 'pn' ? -1 : 1; model.dist.push({ mem: mi, a1, a2, q1: sg * q1, q2: sg * q2, ux: d ? d[0] : 0, uy: d ? d[1] : 0, perp }); draw.push({ k: 'md', mem: mi, a1, a2, q1: sg * q1, q2: sg * q2, ux: d ? d[0] : 0, uy: d ? d[1] : 0, perp }); } }
      }
      void e0;
    }
    const sb = A.build(); for (const k of ['sec', 'mat']) if (sb.issues[k]) issues[k] = sb.issues[k];
    let sp = sb.sp; const noMat = !(sp && sb.E > 0); if (!noMat) { model.EA = sb.E * sp.A * 1e-3 / U.fF; model.EI = sb.E * sp.I * 1e-9 / (U.fF * U.fL * U.fL); } else { model.EA = 1e6; model.EI = 1; }
    return { model, mem, nodes, nIdx, mIdx, draw, issues, sp, noMat, E: sb.E, sy: sb.sy, syU: sb.syU, ok: nodes.length > 0 && mem.length > 0 };
  }
  function compute() {
    const b = build(); let res = null, err = null;
    if (b.ok) { try { res = FE.solve(b.model); } catch (e) { err = e instanceof FE.FrameError ? e : new Error('Error inesperado al calcular.'); if (!(e instanceof FE.FrameError)) console.error(e); } }
    F = { b, res, err };
    if (res && (!cur.user || cur.mem >= res.members.length)) { const g = res.ext.M.zero ? res.ext.V : res.ext.M, e = Math.abs(g.max.v) >= Math.abs(g.min.v) ? g.max : g.min; cur.mem = e.mem || 0; cur.x = e.at ? (e.at.a + e.at.b) / 2 : 0; }
    A.save(); marks(); props(); views();
  }
  const csvRows = () => { const U = A.U(), r = F.res, dm = U.fL * (U.d === 'in' ? 1 / 0.0254 : 1000), rows = [['ResMat - Pórtico'], ['Nudo', `Rx [${U.F}]`, `Ry [${U.F}]`, `M [${U.M}]`]]; r.reactions.forEach((q) => rows.push([`N${q.n + 1}`, q.rx, q.ry, q.mz])); rows.push([], ['Barra', `N ini [${U.F}]`, `V ini [${U.F}]`, `M ini [${U.M}]`, `N fin [${U.F}]`, `V fin [${U.F}]`, `M fin [${U.M}]`]); r.members.forEach((m, i) => rows.push([`B${F.b.mem[i].k + 1}`, -m.p[0], m.p[1], -m.p[2], m.p[3], -m.p[4], m.p[5]])); if (!F.b.noMat) { rows.push([], ['Nudo', `ux [${U.d}]`, `uy [${U.d}]`, 'giro [rad]']); r.nodes.forEach((n, i) => rows.push([`N${i + 1}`, r.u[i * 3] * dm, r.u[i * 3 + 1] * dm, r.u[i * 3 + 2]])); } return rows; };

  /* ── formularios ── */
  const ff = (id, k, lab, v, unit) => `<label class="f">${lab}${unit ? `<span class="u">${unit}</span>` : ''}<input data-fid="${id}" data-k="${k}" inputmode="decimal" autocomplete="off" spellcheck="false" value="${A.esc(v)}"><span class="err" data-fe="${id}:${k}"></span></label>`;
  const fseg = (id, k, v, opts) => `<div class="seg">${opts.map(([a, t]) => `<button type="button" role="radio" data-fid="${id}" data-k="${k}" data-v="${a}" aria-checked="${String(v) === String(a)}">${t}</button>`).join('')}</div>`;
  const sel = (id, k, v, opts, lab) => `<label class="f">${lab}<select data-fid="${id}" data-k="${k}">${opts.map(([a, t]) => `<option value="${a}"${String(v) === String(a) ? ' selected' : ''}>${A.esc(t)}</option>`).join('')}</select></label>`;
  function forms() {
    const st = A.st(), fr = st.fr, U = A.U(), nOpts = fr.nodes.map((n, i) => [n.id, `N${i + 1}`]), mOpts = fr.members.map((m, i) => [m.id, `B${i + 1}`]);
    const g = fr.gen;
    A.$('#fr-gen').innerHTML = `<div class="grid2">${ff('gen', 'bays', 'Crujías (vanos)', g.bays)}${ff('gen', 'stories', 'Pisos', g.stories)}</div>${ff('gen', 'w', 'Luz de cada crujía (una o varias)', g.w, U.L)}${ff('gen', 'h', 'Altura de cada piso (una o varias)', g.h, U.L)}<p class="hint">Escriba un valor para todas, o uno por crujía/piso separados por espacio o «;», por ejemplo <code>5 6 4,5</code>. El número de crujías o pisos se ajusta a la lista.</p>${sel('gen', 'base', g.base, [['fixed', 'Empotrado'], ['pin', 'Articulado']], 'Apoyos en la base')}<button class="btn" id="fr-gen-go">Generar pórtico</button>`;
    A.$('#fr-nodes').innerHTML = fr.nodes.map((n, i) => `<div class="frow"><b>N${i + 1}</b>${ff(n.id, 'x', 'x', n.x, U.L)}${ff(n.id, 'y', 'y', n.y, U.L)}<button data-fdel="n:${n.id}" aria-label="Eliminar nudo">×</button><div class="span2">${sel(n.id, 'sup', n.sup, Object.entries(SUP), 'Apoyo')}</div></div>`).join('') || '<p class="hint">Sin nudos.</p>';
    A.$('#fr-members').innerHTML = fr.members.map((m, i) => `<div class="frow"><b>B${i + 1}</b>${sel(m.id, 'a', m.a, [['', '—'], ...nOpts], 'Desde')}${sel(m.id, 'b', m.b, [['', '—'], ...nOpts], 'Hasta')}<button data-fdel="m:${m.id}" aria-label="Eliminar barra">×</button><div class="chks"><label class="chk"><input type="checkbox" data-fid="${m.id}" data-k="hA"${m.hA ? ' checked' : ''}> Rótula al inicio</label><label class="chk"><input type="checkbox" data-fid="${m.id}" data-k="hB"${m.hB ? ' checked' : ''}> Rótula al final</label></div><span class="err" data-fe="${m.id}:a"></span><span class="err" data-fe="${m.id}:b"></span></div>`).join('') || '<p class="hint">Sin barras.</p>';
    A.$('#fr-loads').innerHTML = fr.loads.map((l) => `<div class="load"><header><span>${loadName(l)}</span><button data-fdel="l:${l.id}" aria-label="Eliminar carga">×</button></header>${loadBody(l)}</div>`).join('');
    A.$('#fr-noload').hidden = fr.loads.length > 0;
    stepOpts(); editCard();
  }
  function loadName(l) { const fr = A.st().fr; return `${LT[l.k]} ${fr.loads.filter((q) => q.k === l.k).indexOf(l) + 1}`; }
  function loadBody(l) {
    const fr = A.st().fr, U = A.U(), nOpts = fr.nodes.map((n, i) => [n.id, `N${i + 1}`]), mOpts = fr.members.map((m, i) => [m.id, `B${i + 1}`]); let b = '';
      const quad = `<div class="f">Dirección${fseg(l.id, 'quad', l.quad, [['ul', '↖'], ['ur', '↗'], ['dl', '↙'], ['dr', '↘']])}</div>`;
      if (l.k === 'nf') b = sel(l.id, 'node', l.node, nOpts, 'Nudo') + `<div class="grid2">${ff(l.id, 'F', 'Magnitud F', l.F, U.F)}${ff(l.id, 'a', 'Ángulo (0–90°) con la horizontal', l.a, '°')}</div>${quad}`;
      if (l.k === 'nm') b = sel(l.id, 'node', l.node, nOpts, 'Nudo') + ff(l.id, 'M', 'Magnitud M', l.M, U.M) + fseg(l.id, 's', l.s, [['cw', '↻ Horario'], ['ccw', '↺ Antihorario']]);
      if (l.k === 'mp') b = sel(l.id, 'mem', l.mem, mOpts, 'Barra') + `<div class="grid2">${ff(l.id, 'x', 'Distancia desde el inicio', l.x, U.L)}${ff(l.id, 'F', 'Magnitud F', l.F, U.F)}</div><div class="grid2">${ff(l.id, 'a', 'Ángulo (0–90°) con la horizontal', l.a, '°')}${quad}</div>`;
      if (l.k === 'md') b = sel(l.id, 'mem', l.mem, mOpts, 'Barra') + fseg(l.id, 'lin', l.lin, [[false, 'Uniforme'], [true, 'Variable']]) + `<div class="grid2">${ff(l.id, 'x1', 'Desde', l.x1, U.L)}${ff(l.id, 'x2', 'Hasta', l.x2, U.L)}</div><div class="grid2">${ff(l.id, 'q1', l.lin ? 'q inicial' : 'Intensidad q', l.q1, U.Q)}${l.lin ? ff(l.id, 'q2', 'q final', l.q2, U.Q) : ''}</div><div class="f">Dirección de la carga${fseg(l.id, 'dir', l.dir, [['down', '↓'], ['up', '↑'], ['right', '→'], ['left', '←'], ['pp', '⟂+'], ['pn', '⟂−']])}</div>`;
      if (l.k === 'mm') b = sel(l.id, 'mem', l.mem, mOpts, 'Barra') + `<div class="grid2">${ff(l.id, 'x', 'Distancia desde el inicio', l.x, U.L)}${ff(l.id, 'M', 'Magnitud M', l.M, U.M)}</div>` + fseg(l.id, 's', l.s, [['cw', '↻ Horario'], ['ccw', '↺ Antihorario']]);
    return b;
  }
  function marks() {
    if (!F) return; const is = F.b.issues;
    A.$$('[data-fid]').forEach((i) => { if (i.tagName !== 'INPUT' || i.type === 'checkbox') return; const m = (is[i.dataset.fid] || {})[i.dataset.k] || ''; i.classList.toggle('bad', !!m); const e = A.$(`[data-fe="${i.dataset.fid}:${i.dataset.k}"]`); if (e) e.textContent = m; });
    A.$$('#sec-dims [data-id]').forEach((i) => { const m = (is.sec || {})[i.dataset.k] || ''; i.classList.toggle('bad', !!m); const e = A.$(`[data-e="sec:${i.dataset.k}"]`); if (e) e.textContent = m; });
    A.$$('[data-fe]').forEach((e) => { const [id, k] = e.dataset.fe.split(':'); if (!e.parentElement.querySelector(`input[data-k="${k}"]`)) e.textContent = (is[id] || {})[k] || ''; });
    ['in-E', 'in-sy'].forEach((id) => A.$('#' + id).classList.toggle('bad', !!(F.b.issues.mat || {})[id === 'in-E' ? 'E' : 'sy']));
  }
  function props() { A.props(F.b.sp); }

  /* ── geometría y dibujo ── */
  function geo(W, maxH, compact) {
    const ns = F.b.nodes.filter((n) => Number.isFinite(n.x) && Number.isFinite(n.y)); const xs = ns.map((n) => n.x), ys = ns.map((n) => n.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), Wm = Math.max(x1 - x0, 1e-9), Hm = Math.max(y1 - y0, 1e-9), mx = compact ? 56 : 86, mt = compact ? 46 : 74, mb = compact ? 48 : 88;
    let s = (W - 2 * mx) / Wm; if (Hm > 1e-8) s = Math.min(s, (maxH || (document.body.classList.contains('printing') ? 340 : window.innerWidth >= 900 ? Math.round(Math.min(Math.max(window.innerHeight - 420, 400), 800)) : 520)) / Hm); s = Math.min(s, 1e9);
    const Hpx = Math.max(Hm * s, 1) + mt + mb;
    return { W, s, mx, mt, mb, x0, y0, Hpx, Wm, Hm, P: (x, y) => [mx + (x - x0) * s + (W - 2 * mx - Wm * s) / 2, mt + (Hm * s) - (y - y0) * s] };
  }
  const r1 = (v) => Math.round(v * 10) / 10;
  function wrap(g, inner, extra = '') { const H = Math.ceil(g.Hpx); return `<svg class="sv fr" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${g.W} ${H}" width="${g.W}" height="${H}" data-fr="1" data-geo="${g.s},${g.mx},${g.mt},${g.x0},${g.y0},${g.Hm},${g.W},${g.Wm}" ${extra}>${inner}</svg>`; }
  function frameLines(g, dash) {
    let o = '';
    F.b.mem.forEach((m) => { const a = g.P(F.b.nodes[m.a].x, F.b.nodes[m.a].y), b = g.P(F.b.nodes[m.b].x, F.b.nodes[m.b].y); o += `<line x1="${r1(a[0])}" y1="${r1(a[1])}" x2="${r1(b[0])}" y2="${r1(b[1])}" style="stroke:${dash ? 'var(--axis)' : 'var(--edge)'};stroke-width:${dash ? 1.2 : 5};stroke-linecap:round;${dash ? 'stroke-dasharray:4 4;opacity:.7' : 'opacity:.9'}"/>`; });
    return o;
  }
  const arrow = (x1, y1, x2, y2, col, w = 2) => { const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, bx = x2 - ux * 9, by = y2 - uy * 9; return `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(bx + ux)}" y2="${r1(by + uy)}" style="stroke:${col};stroke-width:${w};stroke-linecap:round"/><path d="M${r1(x2)},${r1(y2)}L${r1(bx - uy * 4)},${r1(by + ux * 4)}L${r1(bx + uy * 4)},${r1(by - ux * 4)}Z" style="fill:${col}"/>`; };
  const txt = (x, y, t, col, an = 'middle', sz = 11.5) => `<text x="${r1(x)}" y="${r1(y)}" text-anchor="${an}" style="font:600 ${sz}px system-ui,sans-serif;fill:${col};paint-order:stroke;stroke:var(--sf);stroke-width:3px">${A.esc(t)}</text>`;
  function arc(cx, cy, ccw, col) { const r = 15, P = (a) => [cx + r * Math.cos(a * Math.PI / 180), cy - r * Math.sin(a * Math.PI / 180)], [sx, sy] = ccw ? P(-48) : P(228), [ex, ey] = ccw ? P(228) : P(-48), s = ccw ? 1 : -1, ea = (ccw ? 228 : -48) * Math.PI / 180, ux = -s * Math.sin(ea), uy = -s * Math.cos(ea); return `<path d="M${r1(sx)},${r1(sy)}A${r},${r} 0 1 ${ccw ? 0 : 1} ${r1(ex)},${r1(ey)}" style="fill:none;stroke:${col};stroke-width:2"/><path d="M${r1(ex + ux)},${r1(ey + uy)}L${r1(ex - ux * 8 - uy * 4)},${r1(ey - uy * 8 + ux * 4)}L${r1(ex - ux * 8 + uy * 4)},${r1(ey - uy * 8 - ux * 4)}Z" style="fill:${col}"/>`; }
  function supports(g) {
    let o = ''; const A_ = A; const Pn = F.b.nodes;
    F.b.nIdxList = null;
    Object.entries(F.b.model.supports).forEach(([n, t]) => { const p = g.P(Pn[+n].x, Pn[+n].y); const sup = A_.support(t === 'fixed' ? 'fixed' : t === 'pin' ? 'pin' : 'roller', 0, 0); o += t === 'rollerX' ? `<g transform="translate(${r1(p[0])},${r1(p[1])}) rotate(90) translate(0,-6)">${sup}</g>` : `<g transform="translate(${r1(p[0])},${r1(p[1] - 6)})">${sup}</g>`; });
    F.b.mem.forEach((m) => { [[m.hA, m.a, 1], [m.hB, m.b, -1]].forEach(([h, ni, sg]) => { if (!h) return; const a = g.P(Pn[ni].x, Pn[ni].y), o2 = g.P(Pn[sg > 0 ? m.b : m.a].x, Pn[sg > 0 ? m.b : m.a].y), dx = o2[0] - a[0], dy = o2[1] - a[1], l = Math.hypot(dx, dy) || 1; o += `<circle cx="${r1(a[0] + dx / l * 9)}" cy="${r1(a[1] + dy / l * 9)}" r="4.5" style="fill:var(--sf);stroke:var(--edge);stroke-width:1.8"/>`; }); });
    return o;
  }
  function loadsSvg(g) {
    const col = 'var(--load)', Pn = F.b.nodes, out = [], f = (v) => A.fmt(v, 2), U = A.U(); const labs = [];
    const lab = (x, y, t) => { const hw = t.length * 3.3 + 3; if (g.W) x = Math.max(hw, Math.min(g.W - hw, x)); let yy = y; for (let k = 0; k < 8 && labs.some((l) => Math.abs(l[0] - x) < 60 && Math.abs(l[1] - yy) < 12); k++) yy -= 12; labs.push([x, yy]); out.push(txt(x, yy, t, col)); };
    const memPt = (mi, a) => { const m = F.b.mem[mi], A0 = Pn[m.a]; return g.P(A0.x + m.c * a, A0.y + m.s * a); };
    for (const l of F.b.draw) {
      if (l.k === 'nf' || l.k === 'mp') {
        const p = l.k === 'nf' ? g.P(Pn[l.n].x, Pn[l.n].y) : memPt(l.mem, l.a), Fv = Math.hypot(l.fx, l.fy) || 1, dx = l.fx / Fv, dy = -l.fy / Fv; out.push(arrow(p[0] - dx * 40, p[1] - dy * 40, p[0], p[1], col)); lab(p[0] - dx * 40, p[1] - dy * 40 - (dy > 0.3 ? 5 : -14), `${f(l.F)} ${U.F}${l.a != null || l.ang != null ? ' ∠' + f(l.a != null && l.k === 'nf' ? l.a : l.ang) + '°' : ''}`);
      } else if (l.k === 'nm' || l.k === 'mm') { const p = l.k === 'nm' ? g.P(Pn[l.n].x, Pn[l.n].y) : memPt(l.mem, l.a); out.push(arc(p[0], p[1], l.m > 0, col)); lab(p[0], p[1] - 22, `${f(Math.abs(l.m))} ${U.M}`); }
      else if (l.k === 'md') {
        const m = F.b.mem[l.mem], ux = l.perp ? -m.s : l.ux, uy = l.perp ? m.c : l.uy, qm = Math.max(Math.abs(l.q1), Math.abs(l.q2), 1e-300), n = Math.max(2, Math.min(12, Math.round((l.a2 - l.a1) * g.s / 22) + 1)); let tail = '';
        const mx = Math.max(...F.b.draw.filter((d) => d.k === 'md').map((d) => Math.max(Math.abs(d.q1), Math.abs(d.q2))), 1e-300);
        for (let i = 0; i < n; i++) { const t = i / (n - 1), a = l.a1 + (l.a2 - l.a1) * t, q = l.q1 + (l.q2 - l.q1) * t, p = memPt(l.mem, a), h = 10 + 24 * Math.abs(q) / mx, s = Math.sign(q) || 1, dx = ux * s, dy = -uy * s; if (Math.abs(q) / qm < 0.02) continue; out.push(arrow(p[0] - dx * h, p[1] - dy * h, p[0], p[1], col, 1.6)); tail += `${i ? 'L' : 'M'}${r1(p[0] - dx * h)},${r1(p[1] - dy * h)}`; }
        if (tail) out.push(`<path d="${tail}" style="fill:none;stroke:${col};stroke-width:1.4"/>`); const pm = memPt(l.mem, (l.a1 + l.a2) / 2), s2 = Math.sign(l.q1 + l.q2) || 1;
        lab(pm[0] - ux * s2 * 44, pm[1] + uy * s2 * 44 - 4, Math.abs(l.q1 - l.q2) < 1e-12 * Math.abs(l.q1 + 1e-300) ? `${f(Math.abs(l.q1))} ${U.Q}` : `${f(Math.abs(l.q1))}→${f(Math.abs(l.q2))} ${U.Q}`);
      }
    }
    return out.join('');
  }
  function nodesSvg(g) { return F.b.nodes.map((n, i) => { if (!Number.isFinite(n.x)) return ''; const p = g.P(n.x, n.y); return `<circle cx="${r1(p[0])}" cy="${r1(p[1])}" r="3.5" style="fill:var(--sf);stroke:var(--edge);stroke-width:1.6"/><text x="${r1(p[0] + 7)}" y="${r1(p[1] - 7)}" style="font:600 10px system-ui;fill:var(--ink2)">${i + 1}</text>`; }).join(''); }
  function memLabels(g, compact) { const mc = compact ? centroid(F.b.nodes, g.P) : null; return F.b.mem.map((m) => { const a = g.P(F.b.nodes[m.a].x, F.b.nodes[m.a].y), b = g.P(F.b.nodes[m.b].x, F.b.nodes[m.b].y); if (compact) { const sd = sideOf(a, b, mc); return `<text x="${r1((a[0] + b[0]) / 2 - sd[0] * 11)}" y="${r1((a[1] + b[1]) / 2 - sd[1] * 11 + 3)}" text-anchor="middle" style="font:700 10px system-ui;fill:var(--ink2);opacity:.8">B${m.k + 1}</text>`; } const nx = (b[1] - a[1]), ny = -(b[0] - a[0]), l = Math.hypot(nx, ny) || 1; return `<text x="${r1((a[0] + b[0]) / 2 + nx / l * -12)}" y="${r1((a[1] + b[1]) / 2 + ny / l * -12 + 3)}" text-anchor="middle" style="font:700 10px system-ui;fill:var(--ink2);opacity:.8">B${m.k + 1}</text>`; }).join(''); }
  function reactions(g) {
    if (!F.res) return ''; const U = A.U(), f = (v) => A.fmt(v, 2); let o = '';
    F.res.reactions.forEach((r) => { const p = g.P(F.b.nodes[r.n].x, F.b.nodes[r.n].y), ln = []; if (r.rx != null && Math.abs(r.rx) > 1e-9) ln.push(`Rx=${f(Math.abs(r.rx))} ${U.F} ${r.rx >= 0 ? '→' : '←'}`); if (r.ry != null) ln.push(`Ry=${f(Math.abs(r.ry))} ${U.F} ${r.ry >= 0 ? '↑' : '↓'}`); if (r.mz != null && Math.abs(r.mz) > 1e-9) ln.push(`M=${f(Math.abs(r.mz))} ${U.M} ${r.mz >= 0 ? '↺' : '↻'}`);
      ln.forEach((t, i) => { o += txt(Math.min(Math.max(p[0], 60), g.W - 60), p[1] + 40 + i * 13, t, 'var(--react)', 'middle', 11); }); });
    return o;
  }
  function sketch(W, maxH, compact) { const g = geo(W, maxH, compact); return wrap(g, frameLines(g) + supports(g) + loadsSvg(g) + nodesSvg(g) + memLabels(g, compact) + (compact ? dims(F.b.nodes, g.P, 17, 9.5, 30) : reactions(g)) + cursorG(), 'role="img" aria-label="Esquema del pórtico con cargas y reacciones"'); }
  const cursorG = () => '<g class="fcur" visibility="hidden"><circle r="7" style="fill:none;stroke:var(--ink);stroke-width:2"/><circle r="2" style="fill:var(--ink)"/></g>';
  function diagramSvg(W, k) {
    const g = geo(W), res = F.res, flip = flipOf(k), sign = (k === 'M' ? -1 : 1) * (flip ? -1 : 1), col = KIND[k][1]; let mx = 0;
    res.members.forEach((m) => { const d = m.diag[k]; mx = Math.max(mx, Math.abs(d.max.value), Math.abs(d.min.value)); });
    const kk = mx > 0 ? Math.min(38, 0.18 * Math.max(g.Hm, g.Wm) * g.s) / mx : 0; let o = frameLines(g, true) + supports(g), used = []; const store = []; curves[k] = store;
    F.b.mem.forEach((m, mi) => { const d = res.members[mi].diag[k], pts = d.polyline(24), a = g.P(F.b.nodes[m.a].x, F.b.nodes[m.a].y), ex = [m.c, -m.s], ny = [-m.s * -1 * -1, 0]; const ly = [-m.s, -m.c]; void ny;
      const at = (x, v) => [a[0] + ex[0] * x * g.s + ly[0] * v * kk * sign, a[1] + ex[1] * x * g.s + ly[1] * v * kk * sign], base = (x) => at(x, 0);
      const line = pts.map((p) => at(p[0], p[1])); store.push({ i: mi, pts: pts.map((p, j) => [p[0], line[j][0], line[j][1]]) }); const poly = line.map((p, i) => `${i ? 'L' : 'M'}${r1(p[0])},${r1(p[1])}`).join('');
      o += `<path d="${poly}L${r1(base(m.L)[0])},${r1(base(m.L)[1])}L${r1(base(0)[0])},${r1(base(0)[1])}Z" style="fill:${col};fill-opacity:.16"/><path d="${poly}" style="fill:none;stroke:${col};stroke-width:2;stroke-linejoin:round"/>`;
      const cand = [[0, d.at(0, 1)], [m.L, d.at(m.L, -1)]]; const am = d.absMax.at[0]; if (am && !d.isZero) cand.push([(am.a + am.b) / 2, d.absMax.value]);
      cand.forEach(([x, v]) => { if (Math.abs(v) < 0.04 * mx || !(mx > 0)) return; const p = at(x, v), off = [ly[0] * sign * Math.sign(v) * 12, ly[1] * sign * Math.sign(v) * 12 + 4]; const q = [p[0] + off[0], p[1] + off[1]]; if (used.some((u) => Math.hypot(u[0] - q[0], u[1] - q[1]) < 24)) return; used.push(q); o += `<circle cx="${r1(p[0])}" cy="${r1(p[1])}" r="2.6" style="fill:${col}"/>` + txt(q[0], q[1], A.fmt(v, 2), col, 'middle', 11); }); });
    const mark = (e, lbl) => { if (!e || !Number.isFinite(e.v) || Math.abs(e.v) < 1e-12) return ''; const m = F.b.mem[e.mem], a = g.P(F.b.nodes[m.a].x, F.b.nodes[m.a].y), x = e.at ? (e.at.a + e.at.b) / 2 : 0, p = [a[0] + m.c * x * g.s + (-m.s) * e.v * kk * sign, a[1] - m.s * x * g.s + (-m.c) * e.v * kk * sign]; return `<circle cx="${r1(p[0])}" cy="${r1(p[1])}" r="5.5" style="fill:${col};stroke:var(--sf);stroke-width:2"/>`; };
    const ex = res.ext[k]; if (!ex.zero) o += mark(ex.max) + mark(ex.min);
    const head = `<text x="12" y="20" style="font:700 12.5px system-ui;fill:var(--ink)">${k} · ${KIND[k][0]} <tspan style="font-weight:500;fill:var(--ink2)">[${k === 'M' ? A.U().M : A.U().F}]${flip ? ' · invertido' : ''}</tspan></text>`;
    const note = ex.zero ? txt(g.W / 2, 40, `${k} = 0 en todo el pórtico`, 'var(--ink2)') : txt(g.W / 2, g.Hpx - 8, `Máx ${A.fmt(ex.max.v, 2)} (B${ex.max.mem + 1}) · Mín ${A.fmt(ex.min.v, 2)} (B${ex.min.mem + 1})`, col, 'middle', 11.5);
    return wrap(g, head + o + nodesSvg(g) + memLabels(g) + note + cursorG(), `role="img" data-k="${k}" aria-label="${KIND[k][0]}"`);
  }
  function deformedSvg(W) {
    const g = geo(W), res = F.res; let mxd = 0; const samples = res.members.map((m) => { const arr = []; for (let i = 0; i <= 24; i++) { const x = m.L * i / 24, d = m.defl(x), wx = d.u * m.ex[0] + d.w * m.ey[0], wy = d.u * m.ex[1] + d.w * m.ey[1]; arr.push([x, wx, wy]); mxd = Math.max(mxd, Math.hypot(wx, wy)); } return arr; });
    const kd = mxd > 0 ? 0.08 * Math.max(g.Hm, g.Wm) / mxd : 0; let o = frameLines(g, true) + supports(g);
    samples.forEach((arr, mi) => { const m = F.b.mem[mi], A0 = F.b.nodes[m.a]; const d = arr.map(([x, wx, wy], i) => { const p = g.P(A0.x + m.c * x + kd * wx, A0.y + m.s * x + kd * wy); return `${i ? 'L' : 'M'}${r1(p[0])},${r1(p[1])}`; }).join(''); o += `<path d="${d}" style="fill:none;stroke:var(--cw);stroke-width:3;stroke-linejoin:round"/>`; });
    const U = A.U(), head = `<text x="12" y="20" style="font:700 12.5px system-ui;fill:var(--ink)">Deformada <tspan style="font-weight:500;fill:var(--ink2)">(escala ×${A.fmt(kd, 1)})</tspan></text>`;
    const note = txt(g.W / 2, g.Hpx - 8, `Desplazamiento máximo = ${A.fmt(mxd * U.fL * (U.d === 'in' ? 1 / 0.0254 : 1000), 3)} ${U.d}`, 'var(--cw)', 'middle', 11.5);
    return wrap(g, head + o + nodesSvg(g) + note + cursorG(), 'role="img" aria-label="Deformada del pórtico"');
  }

  /* ── cursor y lectura ── */
  const flipBtn = (k) => `<button class="flip" data-fflip="${k}" title="Invertir el lado positivo de este gráfico">⇅ Invertir</button>`;
  function values(mi, x) { const m = F.res.members[mi], L = m.L, side = x >= L * (1 - 1e-9) ? -1 : 1; const d = m.defl(x); return { N: m.diag.N.at(x, side), V: m.diag.V.at(x, side), M: m.diag.M.at(x, side), disp: Math.hypot(d.u * m.ex[0] + d.w * m.ey[0], d.u * m.ex[1] + d.w * m.ey[1]) }; }
  function applyCursor() {
    if (!F || !F.res) return; const m = F.b.mem[cur.mem]; if (!m) return; const x = Math.min(Math.max(cur.x, 0), m.L);
    A.$$('#frame-diag svg[data-fr]').forEach((s) => { const [sc, mx, mt, x0, y0, Hm, W, Wm] = s.dataset.geo.split(',').map(Number), ox = (W - 2 * mx - Wm * sc) / 2, A0 = F.b.nodes[m.a], px = mx + ox + (A0.x + m.c * x - x0) * sc, py = mt + Hm * sc - (A0.y + m.s * x - y0) * sc, g = s.querySelector('.fcur'); if (!g) return; g.setAttribute('visibility', 'visible'); g.setAttribute('transform', `translate(${px.toFixed(1)},${py.toFixed(1)})`); });
    const v = values(cur.mem, x), U = A.U(), c = (k, col, t) => `<div style="--c:${col}"><small>${k}</small>${t}</div>`, dd = v.disp * U.fL * (U.d === 'in' ? 1 / 0.0254 : 1000);
    A.$('#readout').innerHTML = `<div><small>Barra</small>B${m.k + 1}</div><div><small>x</small>${A.fmt(x, 3)} ${U.L}</div>${c('N', 'var(--cn)', A.fmt(v.N))}${c('V', 'var(--cv)', A.fmt(v.V))}${c('M', 'var(--cm)', A.fmt(v.M))}${c('δ ' + U.d, 'var(--cw)', F.b.noMat ? '—' : A.fmt(dd, 3))}`;
  }
  function pick(s, e, mode) {
    const [sc, mx, mt, x0, y0, Hm, W, Wm] = s.dataset.geo.split(',').map(Number), r = s.getBoundingClientRect(), k = W / r.width, px = (e.clientX - r.left) * k, py = (e.clientY - r.top) * k, ox = (W - 2 * mx - Wm * sc) / 2, per = {};
    const cand = (i, d, x) => { if (lockMem >= 0 && i !== lockMem) return; if (!per[i] || d < per[i].d) per[i] = { d, i, x }; };
    const seg = (i, ax, ay, bx, by, xa, xb) => { const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy; let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0; t = Math.min(Math.max(t, 0), 1); cand(i, Math.hypot(px - (ax + dx * t), py - (ay + dy * t)), xa + (xb - xa) * t); };
    F.b.mem.forEach((m, i) => { const A0 = F.b.nodes[m.a], ax = mx + ox + (A0.x - x0) * sc, ay = mt + Hm * sc - (A0.y - y0) * sc; seg(i, ax, ay, ax + m.c * sc * m.L, ay - m.s * sc * m.L, 0, m.L); });
    ((curves[s.dataset.k] || [])).forEach((c) => { for (let j = 0; j < c.pts.length - 1; j++) seg(c.i, c.pts[j][1], c.pts[j][2], c.pts[j + 1][1], c.pts[j + 1][2], c.pts[j][0], c.pts[j + 1][0]); });
    let best = null; Object.values(per).forEach((q) => { if (!best || q.d < best.d) best = q; });
    if (best && mode === 'free' && best.i !== cur.mem && per[cur.mem] && per[cur.mem].d <= best.d + 6) best = per[cur.mem];
    if (best) { cur.mem = best.i; cur.x = best.x; cur.user = true; applyCursor(); }
  }

  /* ── vistas ── */
  function views() { if (!F) return; preview(); diag(); stress(); canvas(); }
  function preview() { const el = A.$('#prev'), W = el.clientWidth; if (!W) return; if (!F.b.ok) { el.innerHTML = '<p class="hint">Agregue nudos y barras.</p>'; return; } try { el.innerHTML = sketch(Math.max(W, 240), window.innerWidth >= 900 ? Math.round(Math.min(Math.max(window.innerHeight * 0.5, 300), 520)) : 120, true); } catch (e) { el.innerHTML = ''; } }
  function diag() {
    const host = A.$('#fr-sk'), W = host.clientWidth; if (!W) return; let m = '';
    if (F.err) m += `<div class="banner e"><b>No se puede calcular.</b> ${A.esc(F.err.message)} ${A.esc(diagText())}</div>`;
    if (F.b.noMat && F.res) m += `<div class="banner"><b>Sin sección o material.</b> Se muestran reacciones y diagramas N, V, M (se desprecia la deformación axial). Para ver la deformada y los esfuerzos elija una sección y un material en «Datos».</div>`;
    const n = Object.keys(F.b.issues).length; if (n) m += `<div class="banner">${n} dato(s) por corregir; no se consideran en el cálculo.</div>`;
    A.$('#msg').innerHTML = m; A.$('#msg2').innerHTML = m;
    const ok = !!F.res; ['#readout', '#fr-N', '#fr-V', '#fr-M', '#fr-D', '#fr-tbl'].forEach((s) => { A.$(s).hidden = !ok; });
    host.innerHTML = F.b.ok ? sketch(W) : ''; if (!ok) return;
    for (const k of ['N', 'V', 'M']) A.$('#fr-' + k).innerHTML = diagramSvg(W, k) + flipBtn(k);
    A.$('#fr-D').hidden = !!F.b.noMat; if (!F.b.noMat) A.$('#fr-D').innerHTML = deformedSvg(W);
    A.$('#fr-tbl').innerHTML = tables(); applyCursor();
  }
  function tables() {
    const U = A.U(), r = F.res, f = (v) => (v == null ? '<span style="color:var(--ink2)">—</span>' : A.fx(v)), dm = U.fL * (U.d === 'in' ? 1 / 0.0254 : 1000);
    const rr = r.reactions.map((q) => `<tr><td><b>N${q.n + 1}</b> <small>${SUP[q.type]}</small></td><td>${f(q.rx)}</td><td>${f(q.ry)}</td><td>${f(q.mz)}</td></tr>`).join('');
    const nd = r.nodes.map((n, i) => `<tr><td><b>N${i + 1}</b></td><td>${A.fx(r.u[i * 3] * dm, 3)}</td><td>${A.fx(r.u[i * 3 + 1] * dm, 3)}</td><td>${A.fx(r.u[i * 3 + 2], 5)}</td></tr>`).join('');
    const ef = r.members.map((m, i) => { const p = m.p; return `<tr><td><b>B${F.b.mem[i].k + 1}</b></td><td>${A.fx(-p[0])}</td><td>${A.fx(p[1])}</td><td>${A.fx(-p[2])}</td><td>${A.fx(p[3])}</td><td>${A.fx(-p[4])}</td><td>${A.fx(p[5])}</td></tr>`; }).join('');
    const ex = ['N', 'V', 'M'].map((k) => { const e = r.ext[k], u = k === 'M' ? U.M : U.F; return e.zero ? `<tr><td><b>${k}</b></td><td colspan="4" style="text-align:center;color:var(--ink2)">Nulo</td></tr>` : `<tr><td><b style="color:${KIND[k][1]}">${k}</b> <small>${u}</small></td><td><b>${A.fx(e.max.v)}</b></td><td>B${e.max.mem + 1}</td><td><b>${A.fx(e.min.v)}</b></td><td>B${e.min.mem + 1}</td></tr>`; }).join('');
    const eq = Math.max(Math.abs(r.equil[0]), Math.abs(r.equil[1]), Math.abs(r.equil[2])) / (r.refF || 1);
    return `<div class="tw"><table><caption>Reacciones</caption><thead><tr><th>Nudo</th><th>Rx [${U.F}]</th><th>Ry [${U.F}]</th><th>M [${U.M}]</th></tr></thead><tbody>${rr}</tbody></table><p class="hint">Rx (+) → · Ry (+) ↑ · M (+) antihorario · equilibrio global: ${eq < 1e-8 ? 'verificado ✓' : 'residual ' + eq.toExponential(1)}</p></div>
    <div class="tw"><table><caption>Máximos y mínimos de los diagramas</caption><thead><tr><th>Diagrama</th><th>Máx</th><th>en</th><th>Mín</th><th>en</th></tr></thead><tbody>${ex}</tbody></table></div>
    <div class="tw"><table><caption>Esfuerzos en los extremos de cada barra</caption><thead><tr><th>Barra</th><th>N ini</th><th>V ini</th><th>M ini</th><th>N fin</th><th>V fin</th><th>M fin</th></tr></thead><tbody>${ef}</tbody></table><p class="hint">N en [${U.F}] (+ tracción), V en [${U.F}], M en [${U.M}] (+ tracciona la fibra −y local). Barras orientadas de izquierda a derecha y de abajo hacia arriba.</p></div>
    ${F.b.noMat ? '' : `<div class="tw"><table><caption>Desplazamientos de los nudos</caption><thead><tr><th>Nudo</th><th>ux [${U.d}]</th><th>uy [${U.d}]</th><th>θ [rad]</th></tr></thead><tbody>${nd}</tbody></table></div>`}`;
  }

  /* ── esfuerzos (reutiliza las rutinas de sección de la app) ── */
  function stress() {
    const sel = A.$('#st-sel'), b = F.b, res = F.res, ids = ['#st-tbl', '#st-mohr', '#st-env'];
    if (!res) { ids.forEach((s) => { A.$(s).hidden = true; }); sel.innerHTML = '<p class="hint">Corrija los datos para calcular esfuerzos.</p>'; return; }
    if (!b.sp) { ids.forEach((s) => { A.$(s).hidden = true; }); sel.innerHTML = '<p class="hint">Defina una sección válida en «Datos» para calcular esfuerzos.</p>'; return; }
    ids.forEach((s) => { A.$(s).hidden = false; }); const U = A.U(), m = F.b.mem[cur.mem], x = Math.min(Math.max(cur.x, 0), m.L), v = values(cur.mem, x), kk = U.fS, fF = U.fF, fM = U.fF * U.fL;
    const r = S.atSection(b.sp, v.V * fF, v.M * fM, v.N * fF, 0); for (const q of ['sN', 'sB', 'tV', 'tT']) r[q] *= kk; for (const pp of Object.values(r.points)) for (const q of ['sx', 'sy', 'tau', 'center', 'R', 's1', 's2', 'tmax', 'vm', 'tresca']) pp[q] *= kk;
    const pl = r.points[cur.pt], sy = b.syU, fx = A.fx, PN = { top: 'Fibra +y local', na: 'Eje neutro', bottom: 'Fibra −y local' };
    sel.innerHTML = `<h2>Sección de análisis</h2><div class="grid2"><label class="f">Barra<select id="fs-m">${F.b.mem.map((q, i) => `<option value="${i}"${i === cur.mem ? ' selected' : ''}>B${q.k + 1}</option>`).join('')}</select></label><label class="f">Distancia desde el inicio <span class="u">${U.L}</span><input id="fs-x" inputmode="decimal" value="${A.fmt(x, 3)}"></label></div><input type="range" id="fs-r" min="0" max="${m.L}" step="${m.L / 400}" value="${x}" aria-label="Posición de la sección"><p class="hint">Solicitaciones: N = ${fx(v.N)} ${U.F} · V = ${fx(v.V)} ${U.F} · M = ${fx(v.M)} ${U.M}. También puede tocar una barra en «Diagramas».</p>`;
    const row = (k, p) => `<tr><td><b>${PN[k]}</b></td><td>${fx(p.sx)}</td><td>${fx(p.tau)}</td><td>${fx(p.s1)}</td><td>${fx(p.s2)}</td><td>${fx(p.tmax)}</td><td>${fx(p.vm)}</td><td>${sy > 0 ? fx(sy / Math.max(p.vm, 1e-12), 2) : '—'}</td></tr>`;
    A.$('#st-tbl').innerHTML = `<h2>Esfuerzos en la sección (${U.S})</h2><div class="kv"><span>Axial σ = N/A</span><b>${fx(r.sN)} ${U.S}</b><span>Flexión σ = M·c/I (borde)</span><b>±${fx(Math.abs(r.sB))} ${U.S}</b><span>Cortante τ = V·Q/(I·b) (eje neutro)</span><b>${fx(r.tV)} ${U.S}</b></div><div class="tw" style="margin-top:12px"><table><thead><tr><th>Punto</th><th>σ</th><th>τ</th><th>σ₁</th><th>σ₂</th><th>τmáx</th><th>σ von Mises</th><th>n</th></tr></thead><tbody>${Object.entries(r.points).map(([k, p]) => row(k, p)).join('')}</tbody></table></div><p class="hint">σ: normal total (axial + flexión; + tracción). n = σy / σ von Mises.</p>`;
    A.$('#st-mohr').innerHTML = `<h2>Círculo de Mohr</h2><div class="sel">${Object.keys(PN).map((k) => `<button data-fpt="${k}" role="radio" aria-checked="${cur.pt === k}">${PN[k]}</button>`).join('')}</div>${A.mohr(pl, Math.min(560, A.$('#st-mohr').clientWidth || 340))}<div class="kv"><span>σ₁</span><b>${fx(pl.s1)} ${U.S}</b><span>σ₂</span><b>${fx(pl.s2)} ${U.S}</b><span>τmáx = R</span><b>${fx(pl.tmax)} ${U.S}</b><span>θp</span><b>${fx(pl.thetaP, 1)}°</b><span>von Mises</span><b>${fx(pl.vm)} ${U.S}</b><span>Tresca</span><b>${fx(pl.tresca)} ${U.S}</b></div>`;
    // envolvente de todo el pórtico
    const best = {}; let nmin = Infinity;
    res.members.forEach((mm, i) => { const sc = (d, k) => ({ at: (xx, sd) => d.at(xx, sd) * k }), sres = { L: mm.L, breakpoints: [0, mm.L], diagrams: { V: sc(mm.diag.V, fF), M: sc(mm.diag.M, fM), N: sc(mm.diag.N, fF), T: { at: () => 0 } } }, e = S.envelope(b.sp, sres, b.sy > 0 ? b.sy : 0);
      for (const k of ['sT', 'sC', 'tV', 'vm', 'tresca', 'sB']) { const val = e[k].v * kk; const cmp = k === 'sC' ? val < (best[k] ? best[k].v : Infinity) : Math.abs(val) > Math.abs(best[k] ? best[k].v : 0) || (k === 'sT' && val > (best[k] ? best[k].v : -Infinity)); if (!best[k] || (k === 'sT' ? val > best[k].v : cmp)) best[k] = { v: val, x: e[k].x, mem: i, pt: e[k].pt }; } nmin = Math.min(nmin, e.n); });
    const w = (o) => `B${F.b.mem[o.mem].k + 1} · x=${A.fmt(o.x, 2)} · ${o.pt === 'na' ? 'E.N.' : 'borde'}`, nsf = (n) => (!isFinite(n) ? '—' : `<b class="${n >= 1 ? 'ok' : 'no'}">${A.fmt(n, 2)}${n >= 1 ? ' ✓' : ' ✗'}</b>`);
    A.$('#st-env').innerHTML = `<h2>Esfuerzos críticos en todo el pórtico</h2><div class="tw"><table><thead><tr><th>Esfuerzo</th><th>${U.S}</th><th>Dónde</th></tr></thead><tbody><tr><td>Tracción máxima σ</td><td><b>${fx(best.sT.v)}</b></td><td>${w(best.sT)}</td></tr><tr><td>Compresión máxima σ</td><td><b>${fx(best.sC.v)}</b></td><td>${w(best.sC)}</td></tr><tr><td>Cortante τ = VQ/Ib</td><td><b>${fx(best.tV.v)}</b></td><td>${w(best.tV)}</td></tr><tr><td>von Mises máx</td><td><b>${fx(best.vm.v)}</b></td><td>${w(best.vm)}</td></tr><tr><td>Tresca máx</td><td><b>${fx(best.tresca.v)}</b></td><td>${w(best.tresca)}</td></tr></tbody></table></div><div class="kv"><span>Factor de seguridad (von Mises), σy = ${A.fmt(sy)} ${U.S}</span>${nsf(best.vm.v > 0 ? sy / best.vm.v : Infinity)}<span>Factor de seguridad (Tresca)</span>${nsf(best.tresca.v > 0 ? sy / best.tresca.v : Infinity)}</div>`;
  }

  /* ── eventos ── */
  function setMode(mode) {
    const st = A.st(); st.mode = mode; if (!st.fr) st.fr = defaults(); const fm = mode === 'frame'; A.$('#p-data').classList.toggle('fw', fm);
    A.$$('[data-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === mode)));
    ['#beam-data'].forEach((s) => { A.$(s).hidden = fm; }); A.$('#frame-data').hidden = !fm; A.$('#beam-diag').hidden = fm; A.$('#frame-diag').hidden = !fm;
    A.$('#b-reset').title = 'Limpiar todo'; A.save(); if (fm) { forms(); compute(); } else { A.renderForms(); A.compute(); }
  }
  function init(api) {
    A = api; const $ = A.$;
    initCanvas();
    $('#modes').onclick = (e) => { const b = e.target.closest('[data-mode]'); if (b && b.dataset.mode !== A.st().mode) setMode(b.dataset.mode); };
    document.addEventListener('input', (e) => { const t = e.target; if (!t.dataset || !t.dataset.fid || t.type === 'checkbox' || t.tagName === 'SELECT') return; const fr = A.st().fr, id = t.dataset.fid;
      if (id === 'gen') { fr.gen[t.dataset.k] = t.value; return; } const it = fr.nodes.find((q) => q.id === id) || fr.members.find((q) => q.id === id) || fr.loads.find((q) => q.id === id); if (it) { it[t.dataset.k] = t.value; later(); } });
    document.addEventListener('change', (e) => { const t = e.target; if (!t.dataset || !t.dataset.fid) return; const fr = A.st().fr, id = t.dataset.fid;
      if (id === 'gen') { fr.gen[t.dataset.k] = t.value; return; } const it = fr.nodes.find((q) => q.id === id) || fr.members.find((q) => q.id === id) || fr.loads.find((q) => q.id === id); if (!it) return; it[t.dataset.k] = t.type === 'checkbox' ? t.checked : t.value; if (t.tagName === 'INPUT' && t.type !== 'checkbox') { if ((t.dataset.k === 'x' || t.dataset.k === 'y') && fr.nodes.includes(it) && autoSplit(it.id)) { forms(); compute(); } else { compute(); sync(); } } else { forms(); compute(); } });
    let raf = 0; const later = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; compute(); }); };
    $('#frame-data').addEventListener('click', (e) => {
      const st = A.st(), fr = st.fr, b = e.target.closest('button'); if (!b) return;
      if (b.id === 'fr-gen-go') { const snap = JSON.stringify(st); const m = gen(fr.gen); fr.gen.bays = String(m.nb); fr.gen.stories = String(m.ns); fr.nodes = m.nodes; fr.members = m.members; fr.loads = []; forms(); compute(); A.toast('Pórtico generado (se quitaron las cargas)', { l: 'Deshacer', f: () => { A.setState(JSON.parse(snap)); forms(); compute(); } }); return; }
      if (b.id === 'fr-add-n') { const l = fr.nodes[fr.nodes.length - 1]; fr.nodes.push({ id: A.uid(), x: l ? String(+(+l.x + 1).toPrecision(8) || 0) : '0', y: l ? l.y : '0', sup: '' }); forms(); compute(); return; }
      if (b.id === 'fr-add-m') { fr.members.push({ id: A.uid(), a: fr.nodes[0] ? fr.nodes[0].id : '', b: fr.nodes[1] ? fr.nodes[1].id : '', hA: false, hB: false }); forms(); compute(); return; }
      if (b.dataset.fadd) { fr.loads.push(newLoad(b.dataset.fadd, fr)); forms(); compute(); return; }
      if (b.dataset.fdel) { const [t, id] = b.dataset.fdel.split(':'); removeItem(t, id); return; }
      if (b.matches('.seg button') && b.dataset.fid) { const it = fr.loads.find((q) => q.id === b.dataset.fid); if (!it) return; it[b.dataset.k] = b.dataset.v === 'true' ? true : b.dataset.v === 'false' ? false : b.dataset.v; forms(); compute(); }
    });
    $('#frame-diag').addEventListener('click', (e) => { const f = e.target.closest('[data-fflip]'); if (!f) return; const fr = A.st().fr; fr.flip = fr.flip || {}; fr.flip[f.dataset.fflip] = !fr.flip[f.dataset.fflip]; A.save(); diag(); });
    let drag = null; const fd = $('#frame-diag');
    fd.addEventListener('pointerdown', (e) => { const s = e.target.closest('svg[data-fr]'); if (!s || !F || !F.res) return; drag = s; lockMem = -1; try { s.setPointerCapture(e.pointerId); } catch (er) { /* noop */ } pick(s, e, 'down'); lockMem = cur.mem; });
    fd.addEventListener('pointermove', (e) => { if (!F || !F.res) return; if (drag) pick(drag, e, 'drag'); else if (e.pointerType === 'mouse') { const s = e.target.closest('svg[data-fr]'); if (s) pick(s, e, 'free'); } });
    fd.addEventListener('pointerup', () => { drag = null; lockMem = -1; }); fd.addEventListener('pointercancel', () => { drag = null; lockMem = -1; });
    $('#p-stress').addEventListener('click', (e) => { if (A.st().mode !== 'frame') return; const b = e.target.closest('[data-fpt]'); if (b) { cur.pt = b.dataset.fpt; stress(); } });
    document.addEventListener('input', (e) => { const t = e.target; if (A.st().mode !== 'frame' || !F || !F.res) return; if (t.id === 'fs-r') { cur.x = +t.value; cur.user = true; applyCursor(); stress(); } else if (t.id === 'fs-x') { const m = F.b.mem[cur.mem], v = A.expr(t.value, m.L); if (Number.isFinite(v)) { cur.x = Math.min(Math.max(v, 0), m.L); cur.user = true; applyCursor(); } } });
    document.addEventListener('change', (e) => { if (e.target.id === 'fs-m' && A.st().mode === 'frame') { cur.mem = +e.target.value; cur.x = 0; cur.user = true; applyCursor(); stress(); } });
  }
  /* ── lienzo de dibujo: nudos y barras ── */
  const cv = { s: 40, ox: 40, oy: 300, W: 0, H: 0, step: '', tool: 'node', stype: 'pin', auto: true, ltype: 'p', ldir: 'down', lmag: '10', start: null, sel: null, refs: {}, ids: [], hist: [], init: false };
  const STEPS = { m: ['0.1', '0.25', '0.5', '1', '2', '5'], cm: ['5', '10', '25', '50', '100', '200'], mm: ['50', '100', '250', '500', '1000'], ft: ['0.5', '1', '2', '5', '10'], in: ['2', '6', '12', '24', '48'] };
  const STEP0 = { m: '0.5', cm: '50', mm: '500', ft: '1', in: '12' };
  const HINT = {
    node: 'Toque el lienzo para colocar un nudo (se ajusta a la cuadrícula). Si toca sobre una barra, la divide en ese punto. Para editar un nudo o una barra, use «Mover» y tóquelo.',
    bar: 'Toque un nudo, un punto libre o un punto de otra barra (la divide) y luego otro punto para crear la barra entre ambos.',
    move: 'Arrastre un nudo para moverlo. Arrastre el fondo para desplazar la vista; pellizque o use la rueda para acercar.',
    del: 'Toque un nudo, una barra o una carga para eliminarla (se puede deshacer).',
    sup: 'Elija el tipo de apoyo y toque un nudo para colocarlo (o «Quitar» para dejarlo libre). Los apoyos se dibujan en el lienzo y en la vista previa.',
    load: 'Elija el tipo, la dirección y la magnitud; luego toque un nudo o cualquier punto de una barra para colocar la carga. Después ajuste sus valores en la tarjeta.',
  };
  const num = (v) => String(+(+v).toPrecision(10));
  const px = (x, y) => [cv.ox + x * cv.s, cv.oy - y * cv.s];
  const toX = (p) => (p[0] - cv.ox) / cv.s, toY = (p) => (cv.oy - p[1]) / cv.s;
  function stepNow() { const st = +cv.step; if (!(st > 0)) return 0; let k = 1, i = 0; const f = [2, 2.5, 2]; while (st * k * cv.s < 14 && i < 40) { k *= f[i % 3]; i++; } return st * k; }
  const snapV = (v) => { const s = stepNow(); return s ? num(Math.round(v / s) * s) : num(v); };
  const rec = () => { cv.hist.push(JSON.stringify(A.st().fr)); if (cv.hist.length > 40) cv.hist.shift(); };
  const nodeById = (id) => A.st().fr.nodes.find((q) => q.id === id);
  function fit() {
    const pts = F && F.b ? F.b.nodes.filter((n) => Number.isFinite(n.x) && Number.isFinite(n.y)) : [], m = 66; let x0 = 0, x1 = 8, y0 = -0.5, y1 = 5;
    if (pts.length > 1) { const a = Math.min(...pts.map((q) => q.x)), b = Math.max(...pts.map((q) => q.x)), c = Math.min(...pts.map((q) => q.y)), d = Math.max(...pts.map((q) => q.y)); if (Math.max(b - a, d - c) > 1e-9) { x0 = a; x1 = b; y0 = c; y1 = d; } }
    const Wm = Math.max(x1 - x0, 1e-9), Hm = Math.max(y1 - y0, 1e-9); let s = Math.min((cv.W - 2 * 96) / Wm, (cv.H - 2 * m) / Hm); if (!Number.isFinite(s) || s <= 0) s = 40;
    cv.s = s; cv.ox = (cv.W - Wm * s) / 2 - x0 * s; cv.oy = (cv.H + Hm * s) / 2 + y0 * s;
  }
  function canvas() {
    const box = A.$('#fr-cv'); if (!box || !F || A.st().mode !== 'frame') return; const W = Math.floor(box.clientWidth); if (W < 50) return;
    const H = window.innerWidth >= 900 ? Math.round(Math.min(Math.max(window.innerHeight - 400, 380), 800)) : 320, svg = A.$('#fr-svg');
    if (W !== cv.W || H !== cv.H) { cv.W = W; cv.H = H; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H); cv.init = false; }
    const fr = A.st().fr, ids = fr.nodes.map((n) => n.id), had = ids.some((id) => cv.ids.includes(id));
    if (!cv.init || (ids.length && !had) || (!ids.length && cv.ids.length)) { fit(); cv.init = true; } cv.ids = ids;
    const N = F.b.nodes, idx = F.b.nIdx, g = { P: px, s: cv.s, W: cv.W }, sp = stepNow() * cv.s, dg = diagnose().float, flM = new Set(dg.flatMap((c) => c.mems)), flN = new Set(dg.flatMap((c) => [...c.nodes])); let o = '';
    const wn = A.$('#fr-warn'); if (F.err) { wn.hidden = false; wn.innerHTML = `<b>⚠ ${A.esc(F.err.message)}</b> ${A.esc(diagText())}`; } else wn.hidden = true;
    if (sp > 0) o += `<defs><pattern id="frg" x="${r1(cv.ox - sp / 2)}" y="${r1(cv.oy - sp / 2)}" width="${r1(sp)}" height="${r1(sp)}" patternUnits="userSpaceOnUse"><circle cx="${r1(sp / 2)}" cy="${r1(sp / 2)}" r="1.4" style="fill:var(--ln2)"/></pattern></defs><rect width="${cv.W}" height="${cv.H}" style="fill:url(#frg)"/>`;
    o += `<path d="M0,${r1(cv.oy)}H${cv.W}M${r1(cv.ox)},0V${cv.H}" style="stroke:var(--axis);stroke-width:1;stroke-dasharray:3 5;opacity:.55;fill:none"/>`;
    fr.members.forEach((m, k) => {
      const a = idx[m.a], b = idx[m.b]; if (a == null || b == null || a === b) return; const A0 = N[a], B0 = N[b]; if (![A0.x, A0.y, B0.x, B0.y].every(Number.isFinite)) return;
      const p = px(A0.x, A0.y), q = px(B0.x, B0.y), on = cv.sel && cv.sel.t === 'm' && cv.sel.id === m.id, mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, sd = sideOf(p, q, centroid(N));
      o += `<line x1="${r1(p[0])}" y1="${r1(p[1])}" x2="${r1(q[0])}" y2="${r1(q[1])}" style="stroke:${flM.has(m.id) ? 'var(--danger)' : on ? 'var(--brand)' : 'var(--edge)'};stroke-width:${on ? 6 : 5};stroke-linecap:round;opacity:.92"/>${txt(mx - sd[0] * 13, my - sd[1] * 13 + 4, 'B' + (k + 1), 'var(--ink2)', 'middle', 10.5)}`;
    });
    o += dims(N); try { o += supports(g) + loadsSvg(g); } catch (e) { /* datos incompletos */ }
    fr.nodes.forEach((n, i) => {
      const q = N[i]; if (!q || !Number.isFinite(q.x) || !Number.isFinite(q.y)) return; const p = px(q.x, q.y), on = cv.sel && cv.sel.t === 'n' && cv.sel.id === n.id;
      if (cv.start === n.id) o += `<circle cx="${r1(p[0])}" cy="${r1(p[1])}" r="14" style="fill:none;stroke:var(--load);stroke-width:2.5;stroke-dasharray:4 3"/>`;
      o += `<circle cx="${r1(p[0])}" cy="${r1(p[1])}" r="7" style="fill:var(--sf);stroke:${flN.has(n.id) ? 'var(--danger)' : on ? 'var(--brand)' : 'var(--edge)'};stroke-width:${on ? 3.4 : 2.4}"/>${txt(p[0] + 12, p[1] - 10, 'N' + (i + 1), 'var(--ink)', 'start', 11)}`;
    });
    A.$('#fr-layer').innerHTML = o;
  }
  function sideOf(p, q, mc) {
    const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1; let nx = dy / l, ny = -dx / l;
    if (Math.abs(dx) >= Math.abs(dy)) { if (ny < 0) { nx = -nx; ny = -ny; } } else if (nx * ((p[0] + q[0]) / 2 - mc[0]) < -1) { nx = -nx; ny = -ny; } else if (Math.abs((p[0] + q[0]) / 2 - mc[0]) <= 1 && nx < 0) { nx = -nx; ny = -ny; }
    return [nx, ny];
  }
  const centroid = (N, P = px) => { const ns = N.filter((q) => Number.isFinite(q.x) && Number.isFinite(q.y)); return ns.length ? P(ns.reduce((a, q) => a + q.x, 0) / ns.length, ns.reduce((a, q) => a + q.y, 0) / ns.length) : [0, 0]; };
  function dims(N, P = px, d = 26, fs = 11, minL = 46) {
    const mc = centroid(N, P); let o = '';
    F.b.mem.forEach((m) => {
      const A0 = N[m.a], B0 = N[m.b], p = P(A0.x, A0.y), q = P(B0.x, B0.y), dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy); if (l < minL) return;
      const [nx, ny] = sideOf(p, q, mc), a = [p[0] + nx * d, p[1] + ny * d], b = [q[0] + nx * d, q[1] + ny * d], tx = dx / l * 5, ty = dy / l * 5, col = 'var(--ink2)';
      o += `<path d="M${r1(p[0] + nx * 9)},${r1(p[1] + ny * 9)}L${r1(a[0] + nx * 4)},${r1(a[1] + ny * 4)}M${r1(q[0] + nx * 9)},${r1(q[1] + ny * 9)}L${r1(b[0] + nx * 4)},${r1(b[1] + ny * 4)}M${r1(a[0])},${r1(a[1])}L${r1(b[0])},${r1(b[1])}M${r1(a[0] - tx + nx * 4)},${r1(a[1] - ty + ny * 4)}L${r1(a[0] + tx - nx * 4)},${r1(a[1] + ty - ny * 4)}M${r1(b[0] - tx + nx * 4)},${r1(b[1] - ty + ny * 4)}L${r1(b[0] + tx - nx * 4)},${r1(b[1] + ty - ny * 4)}" style="fill:none;stroke:${col};stroke-width:1;opacity:.8"/>`;
      let ang = Math.atan2(dy, dx) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
      const tn = ny * Math.cos(ang * Math.PI / 180) - nx * Math.sin(ang * Math.PI / 180) > 0 ? 1 : -1, c = [(a[0] + b[0]) / 2 + nx * 7, (a[1] + b[1]) / 2 + ny * 7];
      o += `<g transform="rotate(${r1(ang)} ${r1(c[0])} ${r1(c[1])})">${txt(c[0], c[1] + 4 - 0 * tn, `${A.fmt(m.L, 3)} ${A.U().L}`, col, 'middle', fs)}</g>`;
    });
    return o;
  }
  function segDist(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0; return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy)); }
  function hitAt(p, touch) {
    const fr = A.st().fr, N = F.b.nodes, idx = F.b.nIdx, rn = touch ? 20 : 13; let best = null, bd = 1e9;
    fr.nodes.forEach((n, i) => { const q = N[i]; if (!q || !Number.isFinite(q.x) || !Number.isFinite(q.y)) return; const c = px(q.x, q.y), d = Math.hypot(c[0] - p[0], c[1] - p[1]); if (d < rn && d < bd) { bd = d; best = { t: 'n', id: n.id }; } });
    if (best) return best;
    if (cv.tool !== 'load' && cv.tool !== 'bar' && cv.tool !== 'sup') { const rl = touch ? 18 : 12; loadAnchors().forEach((q) => { const d = Math.hypot(q.pt[0] - p[0], q.pt[1] - p[1]); if (d < rl && d < bd) { bd = d; best = { t: 'l', id: q.id }; } }); if (best) return best; }
    const rb = touch ? 14 : 9;
    fr.members.forEach((m) => { const a = idx[m.a], b = idx[m.b]; if (a == null || b == null || a === b) return; const A0 = N[a], B0 = N[b]; if (![A0.x, A0.y, B0.x, B0.y].every(Number.isFinite)) return; const d = segDist(p, px(A0.x, A0.y), px(B0.x, B0.y)); if (d < rb && d < bd) { bd = d; best = { t: 'm', id: m.id }; } });
    return best;
  }
  function addNodeAt(p) {
    const fr = A.st().fr, x = snapV(toX(p)), y = snapV(toY(p)), ex = fr.nodes.find((n) => Math.abs(A.expr(n.x, NaN) - +x) < 1e-9 && Math.abs(A.expr(n.y, NaN) - +y) < 1e-9); if (ex) return ex.id;
    rec(); const id = A.uid(); fr.nodes.push({ id, x, y, sup: '' }); autoSplit(id); return id;
  }
  const coord = (n) => [A.expr(n.x, NaN), A.expr(n.y, NaN)];
  function barsUnder(nid) {
    const fr = A.st().fr, n = nodeById(nid); if (!n) return []; const [x, y] = coord(n); if (!Number.isFinite(x + y)) return [];
    return fr.members.filter((m) => {
      if (m.a === nid || m.b === nid) return false; const a = nodeById(m.a), b = nodeById(m.b); if (!a || !b) return false;
      const [ax, ay] = coord(a), [bx, by] = coord(b), dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy); if (!(L > 1e-9)) return false;
      const t = ((x - ax) * dx + (y - ay) * dy) / (L * L), d = Math.abs((x - ax) * dy - (y - ay) * dx) / L; return d <= 1e-6 * Math.max(L, 1) && t > 1e-6 && t < 1 - 1e-6;
    });
  }
  function splitMember(m, nid) {
    const fr = A.st().fr, expr = A.expr, a = nodeById(m.a), b = nodeById(m.b), nn = nodeById(nid); let [ax, ay] = coord(a); const [bx, by] = coord(b), dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
    if (dx < -1e-9 * L || (Math.abs(dx) <= 1e-9 * L && dy < 0)) { [m.a, m.b] = [m.b, m.a]; [m.hA, m.hB] = [!!m.hB, !!m.hA]; ax = bx; ay = by; }
    const [nx, ny] = coord(nn), pos = Math.hypot(nx - ax, ny - ay), m2 = { id: A.uid(), a: nid, b: m.b, hA: false, hB: !!m.hB }; m.b = nid; m.hB = false; fr.members.splice(fr.members.indexOf(m) + 1, 0, m2);
    const out = [];
    for (const l of fr.loads) {
      if (l.mem !== m.id) { out.push(l); continue; }
      if (l.k === 'mp' || l.k === 'mm') { const x = expr(l.x, L); if (x <= pos) out.push(Object.assign(l, { x: num(x) })); else out.push(Object.assign(l, { mem: m2.id, x: num(x - pos) })); }
      else if (l.k === 'md') {
        const x1 = expr(l.x1, L), x2 = expr(l.x2, L), q1 = expr(l.q1, L), q2 = l.lin ? expr(l.q2, L) : q1, q = (x) => q1 + (q2 - q1) * (x - x1) / (x2 - x1);
        if (x2 <= pos) out.push(Object.assign(l, { x1: num(x1), x2: num(x2) }));
        else if (x1 >= pos) out.push(Object.assign(l, { mem: m2.id, x1: num(x1 - pos), x2: num(x2 - pos) }));
        else { out.push(Object.assign({}, l, { x1: num(x1), x2: num(pos), q1: num(q1), q2: num(q(pos)), lin: l.lin })); out.push(Object.assign({}, l, { id: A.uid(), mem: m2.id, x1: '0', x2: num(x2 - pos), q1: num(q(pos)), q2: num(q2), lin: l.lin })); }
      } else out.push(l);
    }
    fr.loads = out;
  }
  function autoSplit(nid) { if (!cv.auto) return false; const bs = barsUnder(nid); bs.forEach((m) => splitMember(m, nid)); return bs.length > 0; }
  function pointOnBar(p, barId) {
    const fr = A.st().fr, m = fr.members.find((q) => q.id === barId), a = m && nodeById(m.a), b = m && nodeById(m.b); if (!a || !b) return null;
    const [ax, ay] = coord(a), [bx, by] = coord(b), dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy); if (!(L > 1e-9)) return null;
    const t0 = ((toX(p) - ax) * dx + (toY(p) - ay) * dy) / L, st = stepNow(); let d = st ? Math.round(t0 / st) * st : t0; if (d <= 1e-9 || d >= L - 1e-9) d = t0; d = Math.min(Math.max(d, 1e-5 * L), L - 1e-5 * L);
    rec(); const id = A.uid(); fr.nodes.push({ id, x: num(ax + dx / L * d), y: num(ay + dy / L * d), sup: '' }); autoSplit(id); return id;
  }
  function linkBars(a, b) {
    const fr = A.st().fr, na = nodeById(a), nb = nodeById(b); let chain = [a, b];
    if (cv.auto) {
      const [ax, ay] = coord(na), [bx, by] = coord(nb), dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1;
      const mids = fr.nodes.filter((n) => n.id !== a && n.id !== b).map((n) => { const [x, y] = coord(n); return { id: n.id, t: ((x - ax) * dx + (y - ay) * dy) / (L * L), d: Math.abs((x - ax) * dy - (y - ay) * dx) / L }; }).filter((q) => Number.isFinite(q.t) && q.d <= 1e-6 * Math.max(L, 1) && q.t > 1e-6 && q.t < 1 - 1e-6).sort((u, v) => u.t - v.t);
      chain = [a, ...mids.map((q) => q.id), b];
    }
    let last = null;
    for (let i = 0; i < chain.length - 1; i++) { const u = chain[i], v = chain[i + 1]; if (!fr.members.some((m) => (m.a === u && m.b === v) || (m.a === v && m.b === u))) { last = A.uid(); fr.members.push({ id: last, a: u, b: v, hA: false, hB: false }); } }
    return last;
  }
  function diagnose() {
    if (!F || !F.b) return { float: [] }; const fr = A.st().fr, par = {}, f = (x) => (par[x] === x ? x : (par[x] = f(par[x])));
    fr.nodes.forEach((n) => { par[n.id] = n.id; }); const mem = fr.members.filter((m) => par[m.a] !== undefined && par[m.b] !== undefined && m.a !== m.b); mem.forEach((m) => { par[f(m.a)] = f(m.b); });
    const comps = {}; mem.forEach((m) => { const r = f(m.a); const c = comps[r] = comps[r] || { nodes: new Set(), mems: [] }; c.nodes.add(m.a); c.nodes.add(m.b); c.mems.push(m.id); });
    return { float: Object.values(comps).filter((c) => ![...c.nodes].some((id) => (nodeById(id) || {}).sup)) };
  }
  function diagText() {
    const d = diagnose(); if (!d.float.length) return ''; const fr = A.st().fr, nn = (id) => 'N' + (fr.nodes.findIndex((q) => q.id === id) + 1), bb = (id) => 'B' + (fr.members.findIndex((q) => q.id === id) + 1);
    return d.float.map((c) => `Pieza sin apoyos: barras ${c.mems.map(bb).join(', ')} (nudos ${[...c.nodes].map(nn).join(', ')}). Está desconectada del resto: únala con una barra o agregue apoyos.`).join(' ');
  }
  const DIR = { down: ['90', 'dr'], up: ['90', 'ur'], right: ['0', 'dr'], left: ['0', 'dl'] };
  function orient(m) {
    const a = nodeById(m.a), b = nodeById(m.b); if (!a || !b) return null; let [ax, ay] = coord(a), [bx, by] = coord(b); const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy); if (!(L > 1e-9)) return null;
    if (dx < -1e-9 * L || (Math.abs(dx) <= 1e-9 * L && dy < 0)) { [ax, ay, bx, by] = [bx, by, ax, ay]; } return { ax, ay, ux: (bx - ax) / L, uy: (by - ay) / L, L };
  }
  function barPos(o, p) { const t0 = (toX(p) - o.ax) * o.ux + (toY(p) - o.ay) * o.uy, st = stepNow(); let d = st ? Math.round(t0 / st) * st : t0; if (d < 1e-9 || d > o.L - 1e-9) d = t0; return Math.min(Math.max(d, 0), o.L); }
  function placeLoad(p, hit) {
    if (!hit) return false; const fr = A.st().fr, t = cv.ltype, mag = String(cv.lmag || '10'), id = A.uid(), d = DIR[cv.ldir] || DIR.down, sn = cv.ldir === 'ccw' ? 'ccw' : 'cw'; let l = null;
    if (hit.t === 'n') {
      if (t === 'p') l = { id, k: 'nf', node: hit.id, F: mag, a: d[0], quad: d[1] }; else if (t === 'm') l = { id, k: 'nm', node: hit.id, M: mag, s: sn };
      else { A.toast('La carga distribuida se coloca sobre una barra.'); return false; }
    } else if (hit.t === 'm') {
      const m = fr.members.find((q) => q.id === hit.id), o = m && orient(m); if (!o) return false;
      if (t === 'd') l = { id, k: 'md', mem: m.id, x1: '0', x2: 'L', q1: mag, q2: mag, lin: false, dir: cv.ldir };
      else { const x = num(barPos(o, p)); l = t === 'p' ? { id, k: 'mp', mem: m.id, x, F: mag, a: d[0], quad: d[1] } : { id, k: 'mm', mem: m.id, x, M: mag, s: sn }; }
    } else return false;
    rec(); fr.loads.push(l); cv.sel = { t: 'l', id }; return true;
  }
  function loadAnchors() {
    const fr = A.st().fr, out = [], N = F && F.b ? F.b.nodes : [], idx = F && F.b ? F.b.nIdx : {};
    fr.loads.forEach((l) => {
      if (l.k === 'nf' || l.k === 'mp') {
        let p0; if (l.k === 'nf') { const i = idx[l.node]; if (i == null || !Number.isFinite(N[i].x)) return; p0 = px(N[i].x, N[i].y); } else { const m = fr.members.find((q) => q.id === l.mem), o = m && orient(m), x = A.expr(l.x, o ? o.L : NaN); if (!o || !Number.isFinite(x)) return; p0 = px(o.ax + o.ux * x, o.ay + o.uy * x); }
        const q = QUAD[l.quad] || [1, -1], a = A.expr(l.a, NaN) * Math.PI / 180, F0 = A.expr(l.F, NaN); if (!Number.isFinite(a + F0)) return; const ux = q[0] * Math.cos(a), uy = -q[1] * Math.sin(a), sg = F0 < 0 ? -1 : 1;
        out.push({ id: l.id, pt: [p0[0] - ux * 40 * sg, p0[1] - uy * 40 * sg] });
      } else if (l.k === 'mm') { const m = fr.members.find((q) => q.id === l.mem), o = m && orient(m), x = A.expr(l.x, o ? o.L : NaN); if (o && Number.isFinite(x)) out.push({ id: l.id, pt: px(o.ax + o.ux * x, o.ay + o.uy * x) }); }
    });
    return out;
  }
  function stools() {
    const el = A.$('#fr-stools'); if (!el) return; el.hidden = cv.tool !== 'sup'; if (el.hidden) return;
    const opts = [['fixed', 'Empotrado'], ['pin', 'Articulado'], ['rollerY', 'Rodillo ↔'], ['rollerX', 'Rodillo ↕'], ['', 'Quitar']];
    el.innerHTML = `<div class="seg">${opts.map(([v, t]) => `<button type="button" role="radio" data-stype="${v}" aria-checked="${cv.stype === v}">${t}</button>`).join('')}</div><p class="hint" style="margin:6px 0 0"><b>Rodillo ↔:</b> impide el movimiento vertical (se desliza en horizontal). <b>Rodillo ↕:</b> impide el horizontal (se desliza en vertical).</p>`;
  }
  function ltools() {
    const el = A.$('#fr-ltools'); if (!el) return; el.hidden = cv.tool !== 'load'; if (el.hidden) return; const U = A.U(), t = cv.ltype;
    const dirs = t === 'm' ? [['cw', '↻ Horario'], ['ccw', '↺ Antihorario']] : t === 'd' ? [['down', '↓'], ['up', '↑'], ['right', '→'], ['left', '←'], ['pp', '⟂+'], ['pn', '⟂−']] : [['down', '↓'], ['up', '↑'], ['right', '→'], ['left', '←']];
    if (!dirs.some((q) => q[0] === cv.ldir)) cv.ldir = t === 'm' ? 'cw' : 'down';
    const sg = (att, list, cur0) => `<div class="seg">${list.map(([v, tx]) => `<button type="button" role="radio" ${att}="${v}" aria-checked="${cur0 === v}">${tx}</button>`).join('')}</div>`;
    el.innerHTML = `${sg('data-ltype', [['p', 'Puntual'], ['d', 'Distribuida'], ['m', 'Momento']], t)}${sg('data-ldir', dirs, cv.ldir)}<label class="f">Magnitud<span class="u">${t === 'p' ? U.F : t === 'd' ? U.Q : U.M}</span><input id="fr-lmag" inputmode="decimal" autocomplete="off" value="${A.esc(cv.lmag)}"></label>`;
  }
  function commit() { forms(); compute(); }
  function removeItem(t, id) {
    const st = A.st(), fr = st.fr, snap = JSON.stringify(st);
    if (t === 'n') { fr.nodes = fr.nodes.filter((q) => q.id !== id); fr.members = fr.members.filter((q) => q.a !== id && q.b !== id); fr.loads = fr.loads.filter((q) => q.node !== id); }
    else if (t === 'm') { fr.members = fr.members.filter((q) => q.id !== id); fr.loads = fr.loads.filter((q) => q.mem !== id); } else fr.loads = fr.loads.filter((q) => q.id !== id);
    if (cv.sel && cv.sel.id === id) cv.sel = null; if (cv.start === id) cv.start = null; commit();
    A.toast('Eliminado', { l: 'Deshacer', f: () => { A.setState(JSON.parse(snap)); commit(); } });
  }
  function tapAt(p, hit) {
    const fr = A.st().fr, tool = cv.tool;
    if (tool === 'del') { if (hit) removeItem(hit.t, hit.id); return; }
    if (tool === 'load') { if (placeLoad(p, hit)) commit(); return; }
    if (tool === 'sup') { if (hit && hit.t === 'n') { const n = nodeById(hit.id); if (n) { rec(); n.sup = cv.stype; cv.sel = hit; commit(); } } return; }
    if (tool === 'bar') {
      let id;
      if (hit && hit.t === 'm') { if (!cv.auto) { cv.sel = hit; commit(); return; } id = pointOnBar(p, hit.id); if (!id) return; } else id = hit ? hit.id : addNodeAt(p);
      if (!cv.start) { cv.start = id; cv.sel = { t: 'n', id }; commit(); return; }
      if (cv.start === id) { cv.start = null; commit(); return; }
      rec(); const mid = linkBars(cv.start, id); cv.sel = mid ? { t: 'm', id: mid } : null; cv.start = null; commit(); return;
    }
    if (tool === 'node' && hit && hit.t === 'm' && cv.auto) { const id = pointOnBar(p, hit.id); if (id) { cv.sel = { t: 'n', id }; commit(); } return; }
    if (hit) { cv.sel = hit; commit(); return; }
    if (tool === 'node') { const id = addNodeAt(p); cv.sel = { t: 'n', id }; commit(); return; }
    cv.sel = null; commit();
  }
  function showPos(p) { const el = A.$('#fr-pos'); if (!el) return; if (!p) { el.textContent = ''; return; } const U = A.U(); el.textContent = `x = ${snapV(toX(p))}  y = ${snapV(toY(p))} ${U.L}`; }
  function rubber(p) {
    const rb = A.$('#fr-rb'); if (!rb) return; const n = cv.tool === 'bar' && cv.start && F ? nodeById(cv.start) : null, i = n ? F.b.nIdx[n.id] : null;
    if (!p || i == null || !Number.isFinite(F.b.nodes[i].x)) { rb.setAttribute('visibility', 'hidden'); return; }
    const a = px(F.b.nodes[i].x, F.b.nodes[i].y), q = px(+snapV(toX(p)), +snapV(toY(p))); rb.setAttribute('x1', a[0]); rb.setAttribute('y1', a[1]); rb.setAttribute('x2', q[0]); rb.setAttribute('y2', q[1]); rb.setAttribute('visibility', 'visible');
  }
  function setTool(t) {
    cv.tool = t; cv.start = null; A.$$('#fr-tools [data-ftool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ftool === t))); A.$('#fr-hint').textContent = HINT[t]; ltools(); stools(); rubber(null); canvas();
  }
  function zoomAt(c, f) { const s = Math.min(Math.max(cv.s * f, 2), 600), k = s / cv.s; cv.ox = c[0] - (c[0] - cv.ox) * k; cv.oy = c[1] - (c[1] - cv.oy) * k; cv.s = s; canvas(); }
  function initCanvas() {
    const $ = A.$, box = $('#fr-cv');
    box.innerHTML = '<svg id="fr-svg" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Lienzo para dibujar el pórtico"><g id="fr-layer"></g><line id="fr-rb" visibility="hidden" style="stroke:var(--load);stroke-width:2.5;stroke-dasharray:6 5;pointer-events:none"/><text id="fr-pos" x="8" y="16" style="font:600 11px system-ui;fill:var(--ink2);pointer-events:none"></text></svg>';
    const svg = $('#fr-svg'), ptrs = new Map(); let g = null;
    const pt = (e) => { const r = svg.getBoundingClientRect(); return [(e.clientX - r.left) * (cv.W / (r.width || cv.W)), (e.clientY - r.top) * (cv.H / (r.height || cv.H))]; };
    const pair = () => { const a = [...ptrs.values()]; return { d: Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]) || 1, c: [(a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2] }; };
    svg.addEventListener('pointerdown', (e) => {
      if (!F) return; try { svg.setPointerCapture(e.pointerId); } catch (er) { /* noop */ } const p = pt(e); ptrs.set(e.pointerId, p);
      if (ptrs.size === 2) { const q = pair(); g = { k: 'pinch', d0: q.d, s0: cv.s, ox0: cv.ox, oy0: cv.oy, c0: q.c }; rubber(null); return; }
      if (ptrs.size > 2) return;
      const touch = e.pointerType !== 'mouse', hit = hitAt(p, touch); g = { k: cv.tool === 'move' && hit && hit.t === 'n' ? 'node' : 'tap', p0: p, hit, moved: false, ox0: cv.ox, oy0: cv.oy, touch };
    });
    svg.addEventListener('pointermove', (e) => {
      if (!F) return; const p = pt(e); if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, p);
      if (g && g.k === 'pinch' && ptrs.size === 2) { const q = pair(), s = Math.min(Math.max(g.s0 * q.d / g.d0, 2), 600), wx = (g.c0[0] - g.ox0) / g.s0, wy = (g.oy0 - g.c0[1]) / g.s0; cv.s = s; cv.ox = q.c[0] - wx * s; cv.oy = q.c[1] + wy * s; canvas(); return; }
      if (e.pointerType === 'mouse' || g) showPos(p); if (!g || e.pointerId !== undefined && !ptrs.has(e.pointerId)) { rubber(p); return; }
      const dx = p[0] - g.p0[0], dy = p[1] - g.p0[1]; if (!g.moved && Math.hypot(dx, dy) < (g.touch ? 8 : 5)) { rubber(p); return; }
      if (!g.moved) { g.moved = true; if (g.k === 'node') rec(); }
      if (g.k === 'node') { const n = nodeById(g.hit.id); if (n) { n.x = snapV(toX(p)); n.y = snapV(toY(p)); cv.sel = g.hit; later2(); } }
      else { cv.ox = g.ox0 + dx; cv.oy = g.oy0 + dy; canvas(); }
      rubber(null);
    });
    const end = (e, cancel) => {
      const was = g; ptrs.delete(e.pointerId); if (ptrs.size) { if (was && was.k === 'pinch') g = null; return; }
      g = null; if (!was || cancel) return;
      if (was.k === 'tap' && !was.moved) tapAt(was.p0, was.hit); else if (was.k === 'node') { if (was.moved) { autoSplit(was.hit.id); commit(); } else { cv.sel = was.hit; commit(); } }
    };
    svg.addEventListener('pointerup', (e) => end(e, false)); svg.addEventListener('pointercancel', (e) => end(e, true));
    svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { showPos(null); rubber(null); } });
    svg.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(pt(e), Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
    $('#fr-tools').addEventListener('click', (e) => { const b = e.target.closest('[data-ftool]'); if (b) setTool(b.dataset.ftool); });
    $('#fr-cvbar').addEventListener('click', (e) => {
      const b = e.target.closest('[data-fz]'); if (!b) return; const c = [cv.W / 2, cv.H / 2];
      if (b.dataset.fz === 'in') zoomAt(c, 1.4); else if (b.dataset.fz === 'out') zoomAt(c, 1 / 1.4); else if (b.dataset.fz === 'fit') { fit(); canvas(); }
      else if (b.dataset.fz === 'undo') { if (!cv.hist.length) { A.toast('Nada que deshacer.'); return; } A.st().fr = JSON.parse(cv.hist.pop()); cv.sel = null; cv.start = null; commit(); }
    });
    $('#fr-step').addEventListener('change', (e) => { cv.step = e.target.value; canvas(); });
    $('#fr-stools').addEventListener('click', (e) => { const b = e.target.closest('[data-stype]'); if (b) { cv.stype = b.dataset.stype; stools(); } });
    $('#fr-ltools').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.ltype) { cv.ltype = b.dataset.ltype; ltools(); } else if (b.dataset.ldir) { cv.ldir = b.dataset.ldir; ltools(); } });
    $('#fr-ltools').addEventListener('input', (e) => { if (e.target.id === 'fr-lmag') cv.lmag = e.target.value; });
    $('#fr-edit').addEventListener('click', (e) => { const b = e.target.closest('[data-fsel]'); if (!b) return; cv.sel = { t: 'l', id: b.dataset.fsel }; editCard(); canvas(); });
    $('#fr-auto').addEventListener('change', (e) => { cv.auto = e.target.checked; });
    document.addEventListener('input', (e) => { const t = e.target; if (!t.dataset || !t.dataset.rel) return; const d = A.expr(t.value, NaN); t.classList.toggle('bad', !Number.isFinite(d)); relSet(t.dataset.rel, t.value); later2(); });
    document.addEventListener('change', (e) => { const t = e.target; if (t.dataset && t.dataset.refsel != null && cv.sel) { cv.refs[cv.sel.id] = t.value; editCard(); } else if (t.dataset && t.dataset.rel) { const c = relCtx(); if (c && autoSplit(c.tgt.id)) commit(); else { compute(); sync(); } } });
    window.addEventListener('resize', () => { if (F && A.st().mode === 'frame') { canvas(); preview(); } });
    setTool('node');
  }
  let raf2 = 0; const later2 = () => { if (!raf2) raf2 = requestAnimationFrame(() => { raf2 = 0; compute(); sync(); }); };
  function refFor(n) { if (cv.refs[n.id] !== undefined) return cv.refs[n.id]; const m = A.st().fr.members.find((q) => q.b === n.id); return m ? m.a : ''; }
  function relCtx() {
    const fr = A.st().fr, s = cv.sel; if (!s) return null;
    if (s.t === 'n') { const n = fr.nodes.find((q) => q.id === s.id); return n ? { tgt: n, ref: fr.nodes.find((q) => q.id === refFor(n)) || null } : null; }
    const m = fr.members.find((q) => q.id === s.id), a = m && fr.nodes.find((q) => q.id === m.a), b = m && fr.nodes.find((q) => q.id === m.b); return a && b ? { tgt: b, ref: a } : null;
  }
  function relVal(key) { const c = relCtx(); if (!c) return null; const k = key.slice(-1), t = A.expr(c.tgt[k], NaN), r = c.ref ? A.expr(c.ref[k], NaN) : 0; return Number.isFinite(t) && Number.isFinite(r) ? num(t - r) : null; }
  function relSet(key, txt) { const c = relCtx(); if (!c) return; const k = key.slice(-1), d = A.expr(txt, NaN), r = c.ref ? A.expr(c.ref[k], NaN) : 0; if (Number.isFinite(d) && Number.isFinite(r)) c.tgt[k] = num(r + d); }
  function sync() {
    const fr = A.st().fr, act = document.activeElement;
    A.$$('#frame-data input[data-fid]').forEach((i) => { if (i === act || i.type === 'checkbox') return; const it = fr.nodes.find((q) => q.id === i.dataset.fid) || fr.members.find((q) => q.id === i.dataset.fid); if (it && it[i.dataset.k] != null && String(it[i.dataset.k]) !== i.value) i.value = it[i.dataset.k]; });
    A.$$('#fr-edit [data-rel]').forEach((i) => { if (i === act) return; const v = relVal(i.dataset.rel); if (v != null) i.value = v; });
    const el = A.$('#fr-edit [data-len]'); if (el) { const dx = relVal('m:dx'), dy = relVal('m:dy'); el.textContent = dx != null && dy != null ? A.fmt(Math.hypot(+dx, +dy), 3) : '—'; }
  }
  function stepOpts() {
    const U = A.U(), list = STEPS[U.L] || STEPS.m; if (!list.includes(cv.step)) cv.step = STEP0[U.L] || '0.5';
    A.$('#fr-step').innerHTML = list.map((v) => `<option value="${v}"${v === cv.step ? ' selected' : ''}>${v.replace('.', ',')} ${U.L}</option>`).join('');
  }
  function editCard() {
    const el = A.$('#fr-edit'); if (!el) return; const fr = A.st().fr, U = A.U(), s = cv.sel, ri = (id) => 'N' + (fr.nodes.findIndex((q) => q.id === id) + 1);
    const rel = (k, lab) => `<label class="f">${lab}<span class="u">${U.L}</span><input data-rel="${k}" inputmode="decimal" autocomplete="off" spellcheck="false" value="${A.esc(relVal(k) == null ? '' : relVal(k))}"></label>`;
    if (!s) { el.innerHTML = ''; return; }
    const lst = (test) => { const ls = fr.loads.filter(test); return ls.length ? `<p class="hint" style="margin-bottom:2px">Cargas aquí:</p><div class="chips">${ls.map((l) => `<button type="button" class="mini" data-fsel="${l.id}">${loadName(l)}</button>`).join('')}</div>` : ''; };
    if (s.t === 'l') { const l = fr.loads.find((q) => q.id === s.id); if (!l) { cv.sel = null; el.innerHTML = ''; return; } el.innerHTML = `<div class="ec"><header><b>${loadName(l)}</b><button class="mini" data-fdel="l:${l.id}">🗑 Eliminar</button></header>${loadBody(l)}</div>`; return; }
    if (s.t === 'n') {
      const n = fr.nodes.find((q) => q.id === s.id); if (!n) { cv.sel = null; el.innerHTML = ''; return; }
      const r = refFor(n), nb = [...new Set(fr.members.filter((m) => m.a === n.id || m.b === n.id).map((m) => (m.a === n.id ? m.b : m.a)))];
      if (r && !nb.includes(r) && fr.nodes.some((q) => q.id === r)) nb.push(r);
      el.innerHTML = `<div class="ec"><header><b>Nudo ${ri(n.id)}</b><button class="mini" data-fdel="n:${n.id}">🗑 Eliminar</button></header><label class="f">Medir respecto a<select data-refsel><option value=""${r ? '' : ' selected'}>Origen (0, 0)</option>${nb.map((id) => `<option value="${id}"${id === r ? ' selected' : ''}>Nudo ${ri(id)}</option>`).join('')}</select></label>${sel(n.id, 'sup', n.sup, Object.entries(SUP), 'Apoyo')}<div class="grid2">${rel('n:x', r ? `Distancia horizontal desde ${ri(r)}` : 'x')}${rel('n:y', r ? `Altura desde ${ri(r)}` : 'y (altura)')}</div><p class="hint">Al cambiar un valor se mueve este nudo y las barras unidas a él. También puede arrastrarlo con «Mover».</p>${lst((q) => q.node === n.id)}</div>`;
    } else {
      const m = fr.members.find((q) => q.id === s.id); if (!m) { cv.sel = null; el.innerHTML = ''; return; }
      el.innerHTML = `<div class="ec"><header><b>Barra B${fr.members.indexOf(m) + 1}</b><span class="hint" style="margin:0 auto 0 10px">${ri(m.a)} → ${ri(m.b)} · longitud <b data-len>—</b> ${U.L}</span><button class="mini" data-fdel="m:${m.id}">🗑 Eliminar</button></header><div class="grid2">${rel('m:dx', `Δx de ${ri(m.a)} a ${ri(m.b)}`)}${rel('m:dy', `Δy (altura) de ${ri(m.a)} a ${ri(m.b)}`)}</div><div class="chks"><label class="chk"><input type="checkbox" data-fid="${m.id}" data-k="hA"${m.hA ? ' checked' : ''}> Rótula al inicio</label><label class="chk"><input type="checkbox" data-fid="${m.id}" data-k="hB"${m.hB ? ' checked' : ''}> Rótula al final</label></div><p class="hint">Cambiar Δx o Δy mueve el nudo final (${ri(m.b)}) y las barras unidas a él.</p>${lst((q) => q.mem === m.id)}</div>`;
    }
    sync();
  }
  function report() {
    const fr = A.st().fr, U = A.U(), e = A.esc, nn = (id) => 'N' + (fr.nodes.findIndex((q) => q.id === id) + 1), bb = (id) => 'B' + (fr.members.findIndex((q) => q.id === id) + 1), q4 = { dr: '↘', dl: '↙', ur: '↗', ul: '↖' }, dr = { down: '↓', up: '↑', right: '→', left: '←', pp: '⟂+', pn: '⟂−' };
    const nodes = fr.nodes.map((n, i) => [`N${i + 1}`, e(n.x), e(n.y), SUP[n.sup || '']]);
    const members = fr.members.map((m, i) => { const mm = F && F.b.mem.find((z) => z.id === m.id); return [`B${i + 1}`, `${nn(m.a)} → ${nn(m.b)}`, mm ? `${A.fmt(mm.L, 3)} ${U.L}` : '—', [m.hA ? 'inicio' : '', m.hB ? 'final' : ''].filter(Boolean).join(' y ') || '—']; });
    const loads = fr.loads.map((l) => {
      let t = '';
      if (l.k === 'nf') t = `en ${nn(l.node)} · F = ${e(l.F)} ${U.F} · ${e(l.a)}° ${q4[l.quad] || ''}`;
      else if (l.k === 'nm') t = `en ${nn(l.node)} · M = ${e(l.M)} ${U.M} · ${l.s === 'ccw' ? '↺ antihorario' : '↻ horario'}`;
      else if (l.k === 'mp') t = `en ${bb(l.mem)} a ${e(l.x)} ${U.L} del inicio · F = ${e(l.F)} ${U.F} · ${e(l.a)}° ${q4[l.quad] || ''}`;
      else if (l.k === 'md') t = `en ${bb(l.mem)} de ${e(l.x1)} a ${e(l.x2)} ${U.L} · q = ${e(l.q1)}${l.lin ? ' → ' + e(l.q2) : ''} ${U.Q} · ${dr[l.dir] || ''}`;
      else t = `en ${bb(l.mem)} a ${e(l.x)} ${U.L} del inicio · M = ${e(l.M)} ${U.M} · ${l.s === 'ccw' ? '↺ antihorario' : '↻ horario'}`;
      return [loadName(l), t];
    });
    return { nodes, members, loads };
  }
  /* ── conversión de unidades y ejemplos ── */
  function convert(o, n, fF, fL) { const fr = A.st().fr, cvf = A.cv; if (!fr) return; cv.init = false; cv.step = ''; fr.nodes.forEach((q) => { q.x = cvf(q.x, fL); q.y = cvf(q.y, fL); }); const g = fr.gen; g.w = cvf(g.w, fL); g.h = cvf(g.h, fL);
    fr.loads.forEach((l) => { for (const k of ['x', 'x1', 'x2']) if (k in l) l[k] = cvf(l[k], fL); for (const k of ['F']) if (k in l) l[k] = cvf(l[k], fF); for (const k of ['q1', 'q2']) if (k in l) l[k] = cvf(l[k], fF / fL); if ('M' in l) l.M = cvf(l.M, fF * fL); }); }
  function examples() {
    const mk = (g, loadsFn) => () => { const fr = gen(Object.assign(defGen(), g)); fr.gen = Object.assign(defGen(), g); fr.flip = {}; fr.loads = loadsFn(fr); return { mode: 'frame', fr }; };
    const top = (fr, nb, j) => fr.nodes[j * (nb + 1)], beam = (fr, i) => fr.members[fr.members.length - 1 - i];
    return [
      ['Pórtico simple con carga lateral y gravedad', '1 crujía, 1 piso: viento 10 kN y q = 10 kN/m en la viga', mk({}, (fr) => [{ id: A.uid(), k: 'nf', node: fr.nodes[2].id, F: '10', a: '0', quad: 'dr' }, { id: A.uid(), k: 'md', mem: beam(fr, 0).id, x1: '0', x2: 'L', q1: '10', q2: '10', lin: false, dir: 'down' }])],
      ['Pórtico de 2 pisos y 2 crujías', 'Cargas laterales por piso y gravedad en las vigas', mk({ bays: '2', stories: '2', w: '5', h: '3.5' }, (fr) => [{ id: A.uid(), k: 'nf', node: top(fr, 2, 1).id, F: '8', a: '0', quad: 'dr' }, { id: A.uid(), k: 'nf', node: top(fr, 2, 2).id, F: '15', a: '0', quad: 'dr' }, ...[0, 1, 2, 3].map((i) => ({ id: A.uid(), k: 'md', mem: beam(fr, i).id, x1: '0', x2: 'L', q1: '12', q2: '12', lin: false, dir: 'down' }))])],
      ['Pórtico articulado en la base', 'Bases articuladas: mayor momento en la viga', mk({ base: 'pin' }, (fr) => [{ id: A.uid(), k: 'md', mem: beam(fr, 0).id, x1: '0', x2: 'L', q1: '15', q2: '15', lin: false, dir: 'down' }])],
    ];
  }
  window.FrameUI = { csvRows, report, init, compute, forms, views, applyCursor, defaults, examples, convert, setMode, get result() { return F; }, KIND };
})();
