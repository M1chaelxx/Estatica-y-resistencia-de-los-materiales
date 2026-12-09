/* Biblioteca de materiales (E y σy en MPa) y perfiles (dimensiones en mm). Valores típicos de catálogo/normas; verifique siempre con su norma o proveedor. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ResLib = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MATERIALS = [
    { id: 'a36', name: 'Acero estructural A36', E: 200000, sy: 250 },
    { id: 's235', name: 'Acero S235', E: 210000, sy: 235 },
    { id: 's275', name: 'Acero S275', E: 210000, sy: 275 },
    { id: 's355', name: 'Acero S355', E: 210000, sy: 355 },
    { id: 'inox304', name: 'Acero inoxidable 304', E: 193000, sy: 215 },
    { id: 'al6061', name: 'Aluminio 6061-T6', E: 68900, sy: 276 },
    { id: 'al6063', name: 'Aluminio 6063-T5', E: 69000, sy: 145 },
    { id: 'ti64', name: 'Titanio Ti-6Al-4V', E: 113800, sy: 880 },
    { id: 'h25', name: 'Hormigón H-25 (σ = f′c)', E: 23500, sy: 25 },
    { id: 'c24', name: 'Madera C24 (σ = flexión)', E: 11000, sy: 24 },
    { id: 'gl24', name: 'Madera laminada GL24h', E: 11500, sy: 24 },
  ];
  const rows = (type, keys, list, label) => list.map((r) => ({ id: label(r), name: label(r), type, dims: Object.fromEntries(keys.map((k, i) => [k, r[i]])) }));
  // ibeam: [bf, tf, tw, h]
  const IPE = [[46, 5.2, 3.8, 80], [55, 5.7, 4.1, 100], [64, 6.3, 4.4, 120], [73, 6.9, 4.7, 140], [82, 7.4, 5, 160], [91, 8, 5.3, 180], [100, 8.5, 5.6, 200], [110, 9.2, 5.9, 220], [120, 9.8, 6.2, 240], [135, 10.2, 6.6, 270], [150, 10.7, 7.1, 300], [160, 11.5, 7.5, 330], [170, 12.7, 8, 360], [180, 13.5, 8.6, 400], [190, 14.6, 9.4, 450], [200, 16, 10.2, 500], [210, 17.2, 11.1, 550], [220, 19, 12, 600]];
  const HEB = [[100, 10, 6, 100], [120, 11, 6.5, 120], [140, 12, 7, 140], [160, 13, 8, 160], [180, 14, 8.5, 180], [200, 15, 9, 200], [220, 16, 9.5, 220], [240, 17, 10, 240], [260, 17.5, 10, 260], [280, 18, 10.5, 280], [300, 19, 11, 300], [300, 20.5, 11.5, 320], [300, 21.5, 12, 340], [300, 22.5, 12.5, 360], [300, 24, 13.5, 400], [300, 26, 14, 450], [300, 28, 14.5, 500]];
  // hrect: [b, h, t]
  const SHS = [[40, 40, 3], [50, 50, 3], [60, 60, 3], [80, 80, 4], [100, 100, 4], [120, 120, 5], [150, 150, 6], [200, 200, 8]];
  const RHS = [[60, 40, 3], [80, 40, 3], [100, 50, 4], [120, 60, 4], [150, 100, 5], [200, 100, 6]];
  // tube: [D, d] a partir de D y espesor
  const CHS = [[33.7, 3.2], [42.4, 3.2], [48.3, 3.2], [60.3, 3.6], [76.1, 3.6], [88.9, 4], [114.3, 4.5], [139.7, 5], [168.3, 6]].map(([D, t]) => [D, +(D - 2 * t).toFixed(1), t]);
  const ROUND = [[10], [12], [16], [20], [25], [30], [40], [50], [60], [80], [100]];
  // rect: [b, h]
  const WOOD = [[50, 100], [50, 150], [50, 200], [75, 150], [75, 200], [100, 200], [100, 300], [150, 300]];
  const PROFILES = [
    { name: 'Perfil IPE', items: rows('ibeam', ['bf', 'tf', 'tw', 'h'], IPE, (r) => `IPE ${r[3]}`) },
    { name: 'Perfil HEB', items: rows('ibeam', ['bf', 'tf', 'tw', 'h'], HEB, (r) => `HEB ${r[3]}`) },
    { name: 'Tubo cuadrado (SHS)', items: rows('hrect', ['b', 'h', 't'], SHS, (r) => `SHS ${r[0]}×${r[1]}×${r[2]}`) },
    { name: 'Tubo rectangular (RHS)', items: rows('hrect', ['b', 'h', 't'], RHS, (r) => `RHS ${r[0]}×${r[1]}×${r[2]}`) },
    { name: 'Tubo circular (CHS)', items: rows('tube', ['D', 'd'], CHS, (r) => `CHS ${r[0]}×${(r[0] - r[1]) / 2}`) },
    { name: 'Barra maciza redonda', items: rows('circle', ['d'], ROUND, (r) => `Ø ${r[0]}`) },
    { name: 'Madera rectangular', items: rows('rect', ['b', 'h'], WOOD, (r) => `Madera ${r[0]}×${r[1]}`) },
  ];
  const find = (list, id) => list.find((x) => x.id === id) || null;
  return { MATERIALS, PROFILES, material: (id) => find(MATERIALS, id), profile: (id) => { for (const g of PROFILES) { const p = find(g.items, id); if (p) return p; } return null; } };
});
