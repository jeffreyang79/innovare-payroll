const test = require('node:test');
const assert = require('node:assert');
const Calc = require('../js/calc-ph.js');
const rules = require('../js/rules-ph.js');

// Made-up figures only: this repository is public.
function employee(extra) {
  return Object.assign({
    id: 'a', name: 'Test', payRate: 200000, wfh: 0, rice: 0, startDate: '2026-01-01', endDate: '',
    feeType: 'percent', feePct: 8, feeMin: 150, feeCap: 0, feeFixed: 0
  }, extra);
}
function row(e, extra) {
  return Object.assign({ employee: e, fx: 0.016, overrides: {}, items: [] }, extra);
}
const run = (r, month = '2026-03', history = {}) => Calc.computeRow(rules, r, month, history);

test('SSS credit bands and EC', () => {
  assert.strictEqual(rules.sssCredit(3000), 5000);
  assert.strictEqual(rules.sssCredit(5249.99), 5000);
  assert.strictEqual(rules.sssCredit(5250), 5500);
  assert.strictEqual(rules.sssCredit(500000), 35000);
  assert.deepStrictEqual(rules.sss(14000), { ee: 700, er: 1410 });
  assert.deepStrictEqual(rules.sss(200000), { ee: 1750, er: 3530 });
});

test('PhilHealth floor and ceiling, Pag-IBIG cap', () => {
  assert.deepStrictEqual(rules.philHealth(8000), { ee: 250, er: 250 });
  assert.deepStrictEqual(rules.philHealth(200000), { ee: 2500, er: 2500 });
  assert.deepStrictEqual(rules.pagIbig(200000), { ee: 200, er: 200 });
  assert.deepStrictEqual(rules.pagIbig(1500), { ee: 15, er: 30 });
});

test('monthly withholding tax bands', () => {
  assert.strictEqual(rules.withholdingTax(20000), 0);
  assert.strictEqual(rules.withholdingTax(33333), 1875);
  assert.strictEqual(rules.withholdingTax(66667), 8541.8);
  assert.strictEqual(rules.withholdingTax(200000), 43541.7);
  assert.strictEqual(rules.withholdingTax(1000000), 300208.35);
});

test('full month: contributions, tax, net and USD', () => {
  const r = run(row(employee()));
  assert.strictEqual(r.gross, 200000);
  assert.strictEqual(r.eeSss + r.eePhic + r.eePag, 4450);
  assert.strictEqual(r.tax, rules.withholdingTax(195550));
  assert.strictEqual(r.netPay, Calc.computeRow(rules, row(employee()), '2026-03', {}).netPay);
  assert.strictEqual(r.erTotal, 6230);
  assert.strictEqual(r.grossUsd, 3200);
  assert.strictEqual(r.erUsd, 99.68);
  assert.strictEqual(r.mgtFee, 256);
  assert.strictEqual(r.total, 3555.68);
});

test('partial month uses rate x 12 / 261 x weekdays, capped at the rate', () => {
  // 10 to 30 November 2026 has 15 weekdays.
  assert.strictEqual(Calc.prorate(87000, employee({ startDate: '2026-11-10' }), '2026-11'), 60000);
  // July 2026 has 23 weekdays; missing one would otherwise pay more than a month.
  assert.strictEqual(Calc.prorate(87000, employee({ startDate: '2026-07-02' }), '2026-07'), 87000);
});

test('rice above the monthly limit is taxable', () => {
  const r = run(row(employee({ rice: 3000 })));
  assert.strictEqual(r.addNonTaxable, 2500);
  assert.strictEqual(r.addTaxable, 500);
});

test('13th month and bonus share the yearly non-taxable limit', () => {
  const e = employee({ payRate: 120000 });
  const r = run(row(e, { items: [{ type: 'bonus', amount: 50000 }, { type: 'thirteenth', amount: 70000 }] }));
  assert.strictEqual(r.addNonTaxable, 90000);
  assert.strictEqual(r.addTaxable, 30000);
  const history = { '2026-02': { rows: [row(e, { items: [{ type: 'bonus', amount: 80000 }] })] } };
  const later = run(row(e, { items: [{ type: 'bonus', amount: 25000 }] }), '2026-03', history);
  assert.strictEqual(later.addNonTaxable, 10000);
  assert.strictEqual(later.addTaxable, 15000);
});

test('13th month projects the rest of the year and respects opening figures', () => {
  assert.strictEqual(Calc.thirteenthMonth(row(employee({ startDate: '2026-11-01' })), '2026-11', {}), 33333.33);
  assert.strictEqual(Calc.thirteenthMonth(row(employee({ payRate: 120000 })), '2026-11', {}), 120000);
  const opening = { through: '2026-10', basic: 600000, thirteenth: 10000, bonus: 0 };
  assert.strictEqual(Calc.thirteenthMonth(row(employee({ payRate: 120000, opening })), '2026-11', {}), 60000);
});

test('expense claims are non-taxable and carry no management fee', () => {
  const r = run(row(employee(), { items: [{ type: 'expense', amount: 10000 }] }));
  assert.strictEqual(r.addNonTaxable, 10000);
  assert.strictEqual(r.grossUsd, 3360);
  assert.strictEqual(r.mgtFee, 256);
});

test('management fee: minimum, cap, fixed, one-off fee', () => {
  assert.strictEqual(run(row(employee({ payRate: 50000 }))).mgtFee, 150);
  assert.strictEqual(run(row(employee({ feeCap: 250 }))).mgtFee, 250);
  const fixed = run(row(employee({ feeType: 'fixed', feeFixed: 300 }), { fx: null }));
  assert.strictEqual(fixed.mgtFee, 300);
  assert.strictEqual(fixed.total, null);
  const r = run(row(employee(), { other: { label: 'Start up', amount: 100 } }));
  assert.strictEqual(r.total, 3655.68);
});

test('overrides flow through to tax and net pay', () => {
  const r = run(row(employee(), { overrides: { eeSss: 0, tax: 1000 } }));
  assert.strictEqual(r.tax, 1000);
  assert.strictEqual(r.netPay, 196300);
  assert.strictEqual(Calc.computeRow(rules, row(employee()), '2026-03', {}).eeSss, 1750);
});
