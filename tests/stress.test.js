const test = require('node:test'), assert = require('node:assert/strict');
const E = require('../src/js/engine.js'), S = require('../src/js/stress.js');
const near = (a, b, t = 1e-6) => assert.ok(Math.abs(a - b) <= t * Math.max(1, Math.abs(b)), `${a} vs ${b}`);
test('propiedades de sección', () => {
  const r = S.props('rect', { b: 100, h: 200 }); near(r.A, 20000); near(r.I, 100 * 200 ** 3 / 12); near(r.S, r.I / 100);
  const c = S.props('circle', { d: 100 }); near(c.J, Math.PI * 1e8 / 32); near(c.Q * 1e3 / (c.I * c.bw) , 4 / (3 * c.A) * 1e3, 1e-9);
  near(S.props('rect', { b: 100, h: 200 }).Q / (r.I * r.bw) * 1e0, 1.5 / r.A);
  assert.ok(S.props('tube', { D: 50, d: 60 }).error);
});
test('Mohr, principales, von Mises', () => {
  const p = S.plane(100, 50); near(p.R, Math.hypot(50, 50)); near(p.s1 + p.s2, 100); near(p.s1 * p.s2, -2500, 1e-9);
  near(p.vm, Math.sqrt(100 ** 2 + 3 * 50 ** 2)); near(S.plane(0, 40).s1, 40); near(S.plane(0, 40).thetaP, 45);
});
test('viga bi-apoyada: σ = M/S y τ = 1.5V/A', () => {
  const r = E.solve({ L: 6, supports: [{ x: 0, type: 'pin' }, { x: 6, type: 'roller' }], loads: { point: [{ x: 3, fy: -20 }] } });
  const p = S.props('rect', { b: 100, h: 200 }), e = S.envelope(p, r, 250);
  near(e.sB.v, 30e6 / p.S, 1e-9); near(e.tV.v, 1.5 * 10e3 / p.A, 1e-9); near(e.sT.v, 30e6 / p.S, 1e-9);
});
test('deflexión: δ = PL³/48EI y voladizo PL³/3EI', () => {
  const sup = [{ x: 0, type: 'pin' }, { x: 6, type: 'roller' }];
  const r = E.solve({ L: 6, supports: sup, loads: { point: [{ x: 3, fy: -20 }] } }); const EI = 5000;
  near(E.deflection(r, sup, EI).min[1], -20 * 216 / (48 * EI), 1e-6);
  const c = [{ x: 0, type: 'fixed' }], r2 = E.solve({ L: 4, supports: c, loads: { point: [{ x: 4, fy: -10 }] } });
  near(E.deflection(r2, c, EI).min[1], -10 * 64 / (3 * EI), 1e-6);
});
test('equilibrio en hiperestática y torsión', () => {
  const r = E.solve({ L: 6, supports: [{ x: 0, type: 'fixed' }, { x: 6, type: 'fixed' }], loads: { dist: [{ x1: 0, x2: 6, q1: -10, q2: -10 }] } });
  near(r.supports[0].ry, 30); near(r.diagrams.M.min.value, -30); near(r.diagrams.M.max.value, 15);
  const t = E.solve({ L: 3, supports: [{ x: 0, type: 'fixed' }], loads: { torque: [{ x: 3, t: 10 }] } });
  const p = S.props('circle', { d: 100 }); near(S.envelope(p, t, 250).tT.v, 10e6 * 50 / p.J, 1e-9);
});
