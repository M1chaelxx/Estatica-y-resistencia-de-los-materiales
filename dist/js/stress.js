/* Esfuerzos: propiedades de sección y esfuerzos normales, cortantes, de torsión, combinados, principales, von Mises y Tresca.
 * Unidades: dimensiones en mm; V, N en kN; M, T en kN·m; esfuerzos en MPa (N/mm²); E, σy en MPa. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.BeamStress = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const PI = Math.PI;
  const SECTIONS = {
    rect: { name: 'Rectangular', dims: [['b', 'Ancho b', 100], ['h', 'Altura h', 200]] },
    circle: { name: 'Circular maciza', dims: [['d', 'Diámetro d', 100]] },
    tube: { name: 'Tubo circular', dims: [['D', 'Diámetro ext. D', 120], ['d', 'Diámetro int. d', 100]] },
    hrect: { name: 'Rectangular hueca', dims: [['b', 'Ancho b', 100], ['h', 'Altura h', 150], ['t', 'Espesor t', 8]] },
    ibeam: { name: 'Perfil I / doble T', dims: [['bf', 'Ancho de ala bf', 100], ['tf', 'Espesor de ala tf', 8], ['tw', 'Espesor de alma tw', 5], ['h', 'Altura total h', 200]] },
  };
  /** @returns propiedades o {error} */
  function props(type, d) {
    const bad = (m) => ({ error: m });
    for (const [k] of SECTIONS[type].dims) if (!(d[k] > 0)) return bad('Todas las dimensiones deben ser mayores que 0.');
    let p;
    if (type === 'rect') {
      const { b, h } = d, a = Math.max(b, h), s = Math.min(b, h);
      p = { A: b * h, I: b * h ** 3 / 12, c: h / 2, Q: b * h * h / 8, bw: b, J: a * s ** 3 * (1 / 3 - 0.21 * (s / a) * (1 - s ** 4 / (12 * a ** 4))), tauT: (T) => T * (3 * a + 1.8 * s) / (a * a * s * s) };
    } else if (type === 'circle') {
      const { d: dd } = d, J = PI * dd ** 4 / 32;
      p = { A: PI * dd * dd / 4, I: PI * dd ** 4 / 64, c: dd / 2, Q: dd ** 3 / 12, bw: dd, J, tauT: (T) => T * (dd / 2) / J };
    } else if (type === 'tube') {
      const { D, d: di } = d; if (di >= D) return bad('El diámetro interior debe ser menor que el exterior.');
      const J = PI * (D ** 4 - di ** 4) / 32;
      p = { A: PI * (D * D - di * di) / 4, I: PI * (D ** 4 - di ** 4) / 64, c: D / 2, Q: (D ** 3 - di ** 3) / 12, bw: D - di, J, tauT: (T) => T * (D / 2) / J };
    } else if (type === 'hrect') {
      const { b, h, t } = d; if (2 * t >= Math.min(b, h)) return bad('El espesor es demasiado grande para la sección.');
      const bi = b - 2 * t, hi = h - 2 * t, Am = (b - t) * (h - t);
      p = { A: b * h - bi * hi, I: (b * h ** 3 - bi * hi ** 3) / 12, c: h / 2, Q: (b * h * h - bi * hi * hi) / 8, bw: 2 * t, J: 4 * Am * Am * t / (2 * ((b - t) + (h - t))), tauT: (T) => T / (2 * t * Am) };
    } else {
      const { bf, tf, tw, h } = d; if (2 * tf >= h || tw > bf) return bad('Dimensiones del perfil no válidas.');
      const hw = h - 2 * tf, J = (2 * bf * tf ** 3 + hw * tw ** 3) / 3;
      p = { A: 2 * bf * tf + tw * hw, I: (bf * h ** 3 - (bf - tw) * hw ** 3) / 12, c: h / 2, Q: bf * tf * (h - tf) / 2 + tw * hw * hw / 8, bw: tw, J, tauT: (T) => T * Math.max(tf, tw) / J };
    }
    p.S = p.I / p.c; return p;
  }
  /** Estado plano de esfuerzos (σx, σy=0, τ) */
  function plane(sx, tau, sy = 0) {
    const c = (sx + sy) / 2, R = Math.hypot((sx - sy) / 2, tau), s1 = c + R, s2 = c - R;
    return { sx, sy, tau, center: c, R, s1, s2, tmax: R, thetaP: 0.5 * Math.atan2(2 * tau, sx - sy) * 180 / PI, vm: Math.sqrt(sx * sx - sx * sy + sy * sy + 3 * tau * tau), tresca: Math.max(Math.abs(s1), Math.abs(s2), Math.abs(s1 - s2)) };
  }
  /** Esfuerzos en la sección con solicitaciones (V,N kN; M,T kN·m). Puntos: superior, eje neutro, inferior. */
  function atSection(p, V, M, N, T) {
    const sN = N * 1e3 / p.A, sB = M * 1e6 / p.S, tV = Math.abs(V * 1e3 * p.Q / (p.I * p.bw)), tT = p.tauT(T * 1e6), sgn = Math.sign(T) || 1;
    // signo de τ de torsión y de cortante: se suman en valor absoluto (caso desfavorable)
    return { sN, sB, tV, tT: Math.abs(tT), points: {
      top: plane(sN - sB, Math.abs(tT)), na: plane(sN, tV + Math.abs(tT)), bottom: plane(sN + sB, Math.abs(tT)) }, sgn };
  }
  function envelope(p, res, sy) {
    const L = res.L, xs = [];
    for (let i = 0; i <= 400; i++) xs.push(L * i / 400);
    res.breakpoints.forEach((b) => { xs.push(b); });
    const best = { sT: { v: -Infinity }, sC: { v: Infinity }, tV: { v: 0 }, tT: { v: 0 }, vm: { v: 0 }, tresca: { v: 0 }, sB: { v: 0 } };
    const D = res.diagrams, upd = (k, v, x, pt) => { if (k === 'sT' ? v > best[k].v : k === 'sC' ? v < best[k].v : Math.abs(v) > Math.abs(best[k].v)) best[k] = { v, x, pt }; };
    for (const x of xs) for (const side of x >= L - 1e-9 * L ? [-1] : x <= 1e-9 * L ? [1] : [-1, 1]) {
      const r = atSection(p, D.V.at(x, side), D.M.at(x, side), D.N.at(x, side), D.T.at(x, side));
      upd('tV', r.tV, x, 'na'); upd('tT', r.tT, x, 'surf'); upd('sB', r.sB, x, 'top/bottom');
      for (const [k, pl] of Object.entries(r.points)) { upd('sT', pl.sx, x, k); upd('sC', pl.sx, x, k); upd('vm', pl.vm, x, k); upd('tresca', pl.tresca, x, k); }
    }
    best.n = sy > 0 && best.vm.v > 0 ? sy / best.vm.v : Infinity; best.nTresca = sy > 0 && best.tresca.v > 0 ? sy / best.tresca.v : Infinity;
    return best;
  }
  return { SECTIONS, props, plane, atSection, envelope };
});
