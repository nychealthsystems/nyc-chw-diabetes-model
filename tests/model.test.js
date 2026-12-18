// Run with: node tests/model.test.js
const assert = require('assert');
global.window = {};
require('../data/data.js');
const M = require('../model.js');
const G = window.SCALING_DATA.geographies;
const N = G.uhf34.rows;
const CD = G.cd.rows;

assert.strictEqual(N.length, 34, '34 UHF34 neighborhoods');
assert.strictEqual(CD.length, 59, '59 community districts');
const total = N.reduce((a, n) => a + n.diabetes, 0);
assert(Math.abs(total - 794196) < 5, 'diabetes counts sum to the report total');
const cdTotal = CD.reduce((a, n) => a + n.diabetes, 0);
assert(Math.abs(cdTotal - total) < 60, 'district estimates sum to the same citywide total');
[N, CD].forEach(rows => rows.forEach(r => {
  ['diabetes', 'prevalence', 'uninsuredPct', 'medicaidPct', 'a1cOver9Pct'].forEach(k => assert(isFinite(r[k]) && r[k] >= 0, r.code + ' ' + k));
}));
// Every map shape has a data row.
['uhf34', 'cd'].forEach(g => {
  const codes = new Set(G[g].rows.map(r => r.code));
  G[g].geo.features.forEach(f => assert(codes.has(f.properties.code), g + ' shape ' + f.properties.code));
});
// The district view runs and gives a citywide answer close to the neighborhood view.
const pm = M.defaults('mid');
const a = M.run(N, pm).total.additional, b = M.run(CD, pm).total.additional;
assert(Math.abs(a - b) / a < 0.25, 'district and neighborhood totals within 25%');

const p = M.defaults('mid');
const zero = M.run(N, Object.assign({}, p, { chws: 0 })).total;
assert.strictEqual(zero.additional, 0, 'no CHWs, no added enrollment');

// More CHWs never lowers coverage, and gains shrink (saturation).
let prev = 0, prevGain = Infinity;
for (let c = 250; c <= 5000; c += 250) {
  const cy = M.run(N, Object.assign({}, p, { chws: c })).total.coverageYears;
  assert(cy >= prev, 'coverage-years rise with CHWs');
  assert(cy - prev <= prevGain + 1e-6, 'gains shrink as CHWs are added');
  prevGain = cy - prev; prev = cy;
}

// The gap closed can never exceed engagement x completion x added effect.
const big = M.run(N, Object.assign({}, p, { chws: 10000 })).total;
assert(big.gapClosedShare <= p.engagement * p.completion * p.additional + 1e-9);

// Federal match halves the City's cost when on.
const on = M.run(N, p).total, off = M.run(N, Object.assign({}, p, { claimMatch: 0 })).total;
assert(Math.abs(on.netCityCost - off.netCityCost * (1 - p.matchRate)) < 1e-6);

// City dollars: match, complications as a slice of uncompensated care, benchmark.
['low', 'mid', 'high'].forEach(l => {
  const q = M.defaults(l), tt = M.run(N, q).total;
  assert(Math.abs(tt.federalMatch - tt.grossCost * q.matchRate) < 1e-6, l + ' match');
  assert(tt.compCity <= tt.cityBenefit + 1e-6, l + ' complications are part of uncompensated care avoided');
  assert(Math.abs(tt.benchmarkReturn - tt.grossCost * 2.47) < 1e-6, l + ' benchmark');
  assert(tt.hhMedicaid <= tt.medicaidDollars + 1e-6, l + ' H+H payments are part of new Medicaid dollars');
});
assert.strictEqual(M.defaults('low').usualPlace, 0.13, 'cautious usual place from ActionHealth NYC');
assert.strictEqual(M.fmtRatio(2.47), '2.5');
assert.strictEqual(M.fmtNum(1214000000), '1.2b');
assert.strictEqual(M.fmtMoney(5321), '$5,300');
assert.strictEqual(M.fmtPct(0.236), '24%');
console.log('All model tests passed.');
