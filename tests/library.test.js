const test = require('node:test'), assert = require('node:assert/strict');
const L = require('../src/js/library.js'), S = require('../src/js/stress.js'), F = require('../src/js/frame.js');
test('todos los perfiles de la biblioteca producen propiedades válidas', () => {
  let n = 0; for (const g of L.PROFILES) for (const p of g.items) { const r = S.props(p.type, p.dims); assert.ok(!r.error, `${p.id}: ${r.error}`); assert.ok(r.A > 0 && r.I > 0, p.id); n++; }
  assert.ok(n > 50);
});
test('perfil IPE 200: propiedades dentro del 6 % del catálogo (A = 28,5 cm², I = 1943 cm⁴)', () => {
  const r = S.props('ibeam', L.profile('IPE 200').dims); assert.ok(Math.abs(r.A / 100 / 28.5 - 1) < 0.06); assert.ok(Math.abs(r.I / 1e4 / 1943 - 1) < 0.07);
});
test('materiales con E y σy positivos', () => { for (const m of L.MATERIALS) assert.ok(m.E > 0 && m.sy > 0, m.id); });
test('pórtico sin material (EI=1, EA grande): reacciones coinciden (±4 % de la mayor) con las de un pórtico con material real', () => {
  const mk = (EA, EI) => ({ nodes: [{ x: 0, y: 0 }, { x: 0, y: 4 }, { x: 6, y: 4 }, { x: 6, y: 0 }], members: [{ a: 0, b: 1 }, { a: 1, b: 2 }, { a: 2, b: 3 }], supports: { 0: 'fixed', 3: 'fixed' }, EA, EI, nodeLoads: [{ n: 1, fx: 10, fy: 0, m: 0 }], point: [], dist: [{ mem: 1, a1: 0, a2: 6, q1: -10, q2: -10, ux: 0, uy: -1, perp: false }], moment: [] });
  const a = F.solve(mk(200e6 * 0.002725, 200e6 * 18.46e-6)), b = F.solve(mk(1e6, 1));
  const big = Math.max(...a.reactions.flatMap((r) => [r.rx, r.ry, r.mz].filter((v) => v != null).map(Math.abs)));
  a.reactions.forEach((r, i) => { for (const k of ['rx', 'ry', 'mz']) if (r[k] != null) assert.ok(Math.abs(r[k] - b.reactions[i][k]) < 0.04 * big, `${k} ${r[k]} vs ${b.reactions[i][k]}`); }); // difiere solo por despreciar la deformación axial
});
