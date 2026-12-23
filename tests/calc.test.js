// Run from the project folder:  node --test
const test = require('node:test');
const assert = require('node:assert');
const SG = require('../js/rules-sg.js');
const Calc = require('../js/calc.js');

const sc = (extra) => Object.assign({
  nationality: 'SC', dob: '1990-06-15', shg: [], wicaRate: 0.3,
  payRate: 5000, mgtFee: 300, startDate: '2020-01-01', endDate: ''
}, extra);
const pr = (prDate, extra) => sc(Object.assign({ nationality: 'PR', prDate }, extra));

test('full-rate CPF, age 55 and below', () => {
  assert.deepStrictEqual(SG.cpf(sc(), '2026-12', 5000), { ee: 1000, er: 850 });
});

test('OW ceiling of $8,000', () => {
  assert.deepStrictEqual(SG.cpf(sc(), '2026-12', 12000), { ee: 1600, er: 1360 });
});

test('total rounds to nearest dollar, employee share rounds down', () => {
  // 37% of 2,350 = 869.50 -> 870 total; 20% = 470
  assert.deepStrictEqual(SG.cpf(sc(), '2026-12', 2350), { ee: 470, er: 400 });
  // 37% of 3,333 = 1233.21 -> 1233; 20% = 666.60 -> 666
  assert.deepStrictEqual(SG.cpf(sc(), '2026-12', 3333), { ee: 666, er: 567 });
});

test('low wage tiers', () => {
  assert.deepStrictEqual(SG.cpf(sc(), '2026-12', 50), { ee: 0, er: 0 });
  assert.deepStrictEqual(SG.cpf(sc(), '2026-12', 500), { ee: 0, er: 85 });
  // 17% x 600 + 0.6 x 100 = 162; employee 60
  assert.deepStrictEqual(SG.cpf(sc(), '2026-12', 600), { ee: 60, er: 102 });
  assert.deepStrictEqual(SG.cpf(sc(), '2026-12', 750), { ee: 150, er: 128 });
});

test('age band changes the month after the birthday', () => {
  const emp = sc({ dob: '1971-12-01' }); // turns 55 on 1 Dec 2026
  assert.strictEqual(SG.ageBand(emp.dob, '2026-12'), 0);
  assert.strictEqual(SG.ageBand(emp.dob, '2027-01'), 1);
});

test('senior rates differ between 2026 and 2027', () => {
  const at58 = sc({ dob: '1968-03-10' });
  assert.deepStrictEqual(SG.cpf(at58, '2026-12', 5000), { ee: 900, er: 800 });
  assert.deepStrictEqual(SG.cpf(at58, '2027-01', 5000), { ee: 950, er: 825 });
  const at62 = sc({ dob: '1964-03-10' });
  assert.deepStrictEqual(SG.cpf(at62, '2026-12', 5000), { ee: 625, er: 625 });
  assert.deepStrictEqual(SG.cpf(at62, '2027-01', 5000), { ee: 650, er: 650 });
});

test('PR year boundaries', () => {
  assert.strictEqual(SG.prYear('2025-03-15', '2025-02'), 0);
  assert.strictEqual(SG.prYear('2025-03-15', '2025-03'), 1);
  assert.strictEqual(SG.prYear('2025-03-15', '2026-03'), 1);
  assert.strictEqual(SG.prYear('2025-03-15', '2026-04'), 2);
  assert.strictEqual(SG.prYear('2025-03-15', '2027-03'), 2);
  assert.strictEqual(SG.prYear('2025-03-15', '2027-04'), 3);
});

test('PR graduated rates', () => {
  assert.deepStrictEqual(SG.cpf(pr('2026-06-01'), '2026-12', 5000), { ee: 250, er: 200 });
  assert.deepStrictEqual(SG.cpf(pr('2025-06-01'), '2026-12', 5000), { ee: 750, er: 450 });
  assert.deepStrictEqual(SG.cpf(pr('2020-06-01'), '2026-12', 5000), { ee: 1000, er: 850 });
});

test('foreigners have no CPF', () => {
  assert.deepStrictEqual(SG.cpf(sc({ nationality: 'OTHER' }), '2026-12', 5000), { ee: 0, er: 0 });
});

test('SHG bands, multiple funds, foreigner restrictions', () => {
  assert.strictEqual(SG.shg(sc({ shg: ['CDAC'] }), '2026-12', 2000), 0.5);
  assert.strictEqual(SG.shg(sc({ shg: ['CDAC'] }), '2026-12', 2000.01), 1);
  assert.strictEqual(SG.shg(sc({ shg: ['MBMF', 'SINDA'] }), '2026-12', 5000), 28.5);
  assert.strictEqual(SG.shg(sc({ shg: ['ECF'] }), '2026-12', 12000), 20);
  const foreigner = sc({ nationality: 'OTHER', shg: ['CDAC', 'SINDA'] });
  assert.strictEqual(SG.shg(foreigner, '2026-12', 5000), 9);
});

test('SDL minimum, rate and maximum', () => {
  assert.strictEqual(SG.sdl(0), 0);
  assert.strictEqual(SG.sdl(500), 2);
  assert.strictEqual(SG.sdl(1234), 3.09);
  assert.strictEqual(SG.sdl(9000), 11.25);
});

test('pro-rating by working days', () => {
  // Dec 2026 has 23 weekdays; 15-31 Dec has 13
  const joiner = sc({ payRate: 4600, startDate: '2026-12-15' });
  assert.deepStrictEqual(Calc.workingDays(joiner, '2026-12'), { worked: 13, total: 23 });
  assert.strictEqual(Calc.proratedGross(joiner, '2026-12'), 2600);
  const leaver = sc({ payRate: 4600, endDate: '2026-12-14' });
  assert.strictEqual(Calc.proratedGross(leaver, '2026-12'), 2000);
  // 1-2 Aug 2026 is a weekend, so starting on the 3rd is a full month
  assert.strictEqual(Calc.proratedGross(sc({ startDate: '2026-08-03' }), '2026-08'), 5000);
});

test('who is employed in a month', () => {
  const emp = sc({ startDate: '2026-03-10', endDate: '2026-05-01' });
  assert.deepStrictEqual(
    ['2026-02', '2026-03', '2026-05', '2026-06'].map((m) => Calc.isEmployed(emp, m)),
    [false, true, true, false]);
});

test('payroll row: net pay, USD conversion and invoice total', () => {
  const r = Calc.computeRow(SG, sc({ shg: ['CDAC'] }), '2026-12', { fx: 1.29, overrides: {} });
  assert.strictEqual(r.netPay, 3998.5);
  assert.strictEqual(r.grossUsd, 3875.97);
  assert.strictEqual(r.erCpfUsd, 658.91);
  assert.strictEqual(r.sdlUsd, 8.72);
  assert.strictEqual(r.wica, 11.63);
  assert.strictEqual(r.total, 4855.23);
});

test('payroll row: USD blank without FX; overrides flow through', () => {
  const blank = Calc.computeRow(SG, sc(), '2026-12', { fx: null, overrides: {} });
  assert.strictEqual(blank.total, null);
  const o = Calc.computeRow(SG, sc(), '2026-12', { fx: null, overrides: { gross: 3000, shg: 0 } });
  assert.strictEqual(o.eeCpf, 600);
  assert.strictEqual(o.netPay, 2400);
});
