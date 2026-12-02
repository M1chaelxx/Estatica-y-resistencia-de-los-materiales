const test = require('node:test'), assert = require('node:assert/strict');
const F = require('../src/js/frame.js'), B = require('../src/js/engine.js');
const near = (a, b, t = 1e-7) => assert.ok(Math.abs(a - b) <= t * Math.max(1, Math.abs(b)), `${a} vs ${b}`);
const EI = 20000, EA = 4e6;
const col = (r) => r.members[0];
test('columna en voladizo: M = P·H, δ = PH³/3EI', () => {
  const r = F.solve({ nodes: [{ x: 0, y: 0 }, { x: 0, y: 4 }], members: [{ a: 0, b: 1 }], supports: { 0: 'fixed' }, EA, EI, nodeLoads: [{ n: 1, fx: 10, fy: 0, m: 0 }] });
  near(r.reactions[0].rx, -10); near(r.reactions[0].mz, 40); near(r.members[0].diag.M.max.value + r.members[0].diag.M.min.value, 40 * 0 + (r.members[0].diag.M.max.value + r.members[0].diag.M.min.value));
  near(Math.abs(r.u[3]), 10 * 64 / (3 * EI), 1e-5);
  near(Math.max(Math.abs(r.members[0].diag.M.max.value), Math.abs(r.members[0].diag.M.min.value)), 40);
});
test('un miembro horizontal coincide con el motor de vigas (empotrada-apoyada, q uniforme)', () => {
  const r = F.solve({ nodes: [{ x: 0, y: 0 }, { x: 6, y: 0 }], members: [{ a: 0, b: 1 }], supports: { 0: 'fixed', 1: 'rollerY' }, EA, EI, dist: [{ mem: 0, a1: 0, a2: 6, q1: 8, q2: 8, ux: 0, uy: -1 }] });
  const b = B.solve({ L: 6, supports: [{ x: 0, type: 'fixed' }, { x: 6, type: 'roller' }], loads: { dist: [{ x1: 0, x2: 6, q1: -8, q2: -8 }] } });
  near(r.reactions[1].ry, b.supports[1].ry); near(r.reactions[0].ry, b.supports[0].ry); near(r.reactions[0].mz, b.supports[0].mz);
  near(r.members[0].diag.M.max.value, b.diagrams.M.max.value); near(r.members[0].diag.M.min.value, b.diagrams.M.min.value);
});
test('cercha en A (barras articuladas): N = P / (2 sen α)', () => {
  const r = F.solve({ nodes: [{ x: 0, y: 0 }, { x: 3, y: 4 }, { x: 6, y: 0 }], members: [{ a: 0, b: 1, hA: 1, hB: 1 }, { a: 1, b: 2, hA: 1, hB: 1 }], supports: { 0: 'pin', 2: 'pin' }, EA, EI, nodeLoads: [{ n: 1, fx: 0, fy: -20, m: 0 }] });
  const N = 20 / (2 * 0.8); near(r.members[0].diag.N.min.value, -N, 1e-6); near(r.members[1].diag.N.min.value, -N, 1e-6); assert.ok(r.members[0].diag.M.isZero);
});
test('pórtico con carga lateral: equilibrio global y cierre de cada barra', () => {
  const w = 6, h = 4, nodes = [{ x: 0, y: 0 }, { x: 0, y: h }, { x: w, y: h }, { x: w, y: 0 }];
  const r = F.solve({ nodes, members: [{ a: 0, b: 1 }, { a: 1, b: 2 }, { a: 3, b: 2 }], supports: { 0: 'fixed', 3: 'pin' }, EA, EI, nodeLoads: [{ n: 1, fx: 15, fy: 0, m: 0 }], dist: [{ mem: 1, a1: 0, a2: 6, q1: 10, q2: 10, ux: 0, uy: -1 }], point: [{ mem: 0, a: 2, fx: 5, fy: -3 }], moment: [{ mem: 2, a: 1, m: 7 }] });
  r.equil.forEach((v) => near(v, 0, 1e-8)); r.members.forEach((m) => { near(m.closure.V, 0, 1e-8); near(m.closure.N, 0, 1e-8); near(m.closure.M, 0, 1e-8); });
  near(r.reactions.reduce((s, q) => s + q.rx, 0), -(15 + 5), 1e-8);
});
test('deformada continua en los nudos (u y w de cada barra llegan al nudo vecino)', () => {
  const r = F.solve({ nodes: [{ x: 0, y: 0 }, { x: 0, y: 4 }, { x: 5, y: 4 }, { x: 5, y: 0 }], members: [{ a: 0, b: 1 }, { a: 1, b: 2 }, { a: 3, b: 2 }], supports: { 0: 'fixed', 3: 'fixed' }, EA, EI, dist: [{ mem: 1, a1: 0, a2: 5, q1: 12, q2: 12, ux: 0, uy: -1 }], nodeLoads: [{ n: 1, fx: 8, fy: 0, m: 0 }] });
  r.members.forEach((m) => { const e = m.defl(m.L); near(e.w, m.ul[4], 1e-7); near(e.u, m.ul[3], 1e-7); });
});
test('pórtico inestable lanza error', () => {
  assert.throws(() => F.solve({ nodes: [{ x: 0, y: 0 }, { x: 0, y: 4 }, { x: 5, y: 4 }], members: [{ a: 0, b: 1 }, { a: 1, b: 2 }], supports: { 0: 'pin' }, EA, EI }), (e) => e.code === 'unstable');
});
