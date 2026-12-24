/*
 * One Philippine payroll row. A row holds the inputs:
 *   { employee, fx (USD per 1 PHP), overrides: {}, items: [{type, label, amount, taxable}], other: {label, amount} }
 * `history` is { 'YYYY-MM': { rows: [...] } }, the saved months, used for the
 * 13th month amount and the yearly non-taxable limit.
 */
(function (root) {
  'use strict';

  var Calc = typeof module !== 'undefined' ? require('./calc.js') : root.Calc;
  var round2 = Calc.round2;

  var OVERRIDABLE = ['basic', 'eeSss', 'eePhic', 'eePag', 'tax', 'erSss', 'erPhic', 'erPag', 'mgtFee'];

  // taxable: true, false, or 'limit' (non-taxable up to the yearly limit)
  var ITEM_TYPES = {
    ot: { label: 'Overtime', taxable: true },
    nd: { label: 'Night differential', taxable: true },
    expense: { label: 'Expense claim', taxable: false, noFee: true },
    bonus: { label: 'Bonus', taxable: 'limit' },
    thirteenth: { label: '13th month pay', taxable: 'limit' },
    other: { label: 'Other', taxable: true } // tax treatment chosen per item
  };

  function sum(list, pick) {
    return round2(list.reduce(function (a, x) { return a + (pick(x) || 0); }, 0));
  }

  /** Full month pays the monthly rate. Otherwise rate x 12 / 261 x weekdays employed, capped at the rate. */
  function prorate(rate, employee, month) {
    if (!(rate > 0) || !Calc.isEmployed(employee, month)) return 0;
    var b = Calc.monthBounds(month);
    var full = employee.startDate <= b.first && (!employee.endDate || employee.endDate >= b.last);
    if (full) return round2(rate);
    var w = Calc.workingDays(employee, month);
    if (w.worked === w.total) return round2(rate);
    return round2(Math.min(rate, rate * 12 / 261 * w.worked));
  }

  function savedRow(history, month, id) {
    var stored = history && history[month];
    if (!stored) return null;
    return stored.rows.filter(function (r) { return r.employee.id === id; })[0] || null;
  }

  /** Months up to and including opening.through are covered by the opening figures. */
  function covered(employee, month) {
    var o = employee.opening;
    return !!(o && o.through && month <= o.through);
  }

  function openingFor(employee, month) {
    var o = employee.opening;
    var sameYear = !!(o && o.through && o.through.slice(0, 4) === month.slice(0, 4));
    return {
      basic: sameYear ? o.basic || 0 : 0,
      thirteenth: sameYear ? o.thirteenth || 0 : 0,
      bonus: sameYear ? o.bonus || 0 : 0
    };
  }

  function itemsOfType(row, types) {
    return sum((row && row.items || []).filter(function (i) { return types.indexOf(i.type) !== -1; }),
      function (i) { return i.amount; });
  }

  /**
   * Suggested 13th month pay: the year's basic pay / 12, less any 13th month already paid.
   * Months after the current one are projected at the monthly rate.
   */
  function thirteenthMonth(row, month, history) {
    var employee = row.employee;
    var year = month.slice(0, 4);
    var opening = openingFor(employee, month);
    var basic = opening.basic;
    var paid = opening.thirteenth;
    for (var m = 1; m <= 12; m++) {
      var key = year + '-' + (m < 10 ? '0' : '') + m;
      var other = key === month ? null : savedRow(history, key, employee.id);
      if (covered(employee, key)) continue;
      if (key === month) {
        basic += row.overrides && row.overrides.basic != null ? row.overrides.basic : prorate(employee.payRate, employee, key);
        continue;
      }
      if (other) paid += itemsOfType(other, ['thirteenth']);
      if (other && key < month) {
        basic += other.overrides && other.overrides.basic != null ? other.overrides.basic : prorate(other.employee.payRate, other.employee, key);
      } else {
        basic += prorate(employee.payRate, employee, key);
      }
    }
    return Math.max(0, round2(basic / 12 - paid));
  }

  /** 13th month and bonuses already paid earlier in the same year. */
  function limitUsed(employee, month, history) {
    var opening = openingFor(employee, month);
    var used = opening.thirteenth + opening.bonus;
    Object.keys(history || {}).forEach(function (key) {
      if (key.slice(0, 4) !== month.slice(0, 4) || key >= month || covered(employee, key)) return;
      used += itemsOfType(savedRow(history, key, employee.id), ['thirteenth', 'bonus']);
    });
    return round2(used);
  }

  function mgtFee(employee, base) {
    if (employee.feeType === 'fixed') return round2(employee.feeFixed || 0);
    if (!(base > 0)) return 0;
    var fee = Math.max(base * employee.feePct / 100, employee.feeMin || 0);
    if (employee.feeCap > 0) fee = Math.min(fee, employee.feeCap);
    return round2(fee);
  }

  /** USD figures are null until an FX rate (USD per 1 PHP) is entered. */
  function computeRow(rules, row, month, history) {
    var employee = row.employee;
    var o = row.overrides || {};
    var fx = row.fx > 0 ? row.fx : null;
    function pick(key, calculated) { return o[key] != null ? o[key] : calculated; }

    var basic = pick('basic', prorate(employee.payRate, employee, month));
    var wfh = o.wfh != null ? o.wfh : prorate(employee.wfh, employee, month);
    var rice = o.rice != null ? o.rice : prorate(employee.rice, employee, month);

    var lines = [];
    function line(label, taxable, nonTaxable, fee) {
      var total = round2(taxable + nonTaxable);
      if (!total) return;
      lines.push({ label: label, taxable: round2(taxable), nonTaxable: round2(nonTaxable), total: total,
        fee: fee, usd: fx ? round2(total * fx) : null });
    }

    line('Basic pay', basic, 0, true);
    line('WFH allowance', wfh, 0, true);
    var riceExempt = Math.min(rice, rules.RICE_LIMIT);
    line('Rice subsidy', round2(rice - riceExempt), riceExempt, true);

    var room = Math.max(0, rules.BONUS_LIMIT - limitUsed(employee, month, history));
    // 13th month takes the non-taxable limit before bonuses.
    var items = (row.items || []).slice().sort(function (a, b) {
      return (a.type === 'bonus') - (b.type === 'bonus');
    });
    items.forEach(function (item) {
      var type = ITEM_TYPES[item.type] || ITEM_TYPES.other;
      var amount = item.amount || 0;
      var label = item.label || type.label;
      if (type.taxable === 'limit') {
        var exempt = round2(Math.min(amount, room));
        room = round2(room - exempt);
        line(label, round2(amount - exempt), exempt, true);
      } else {
        var taxableItem = item.type === 'other' ? item.taxable !== false : type.taxable;
        line(label, taxableItem ? amount : 0, taxableItem ? 0 : amount, !type.noFee);
      }
    });

    var addTaxable = round2(sum(lines, function (l) { return l.taxable; }) - basic);
    var addNonTaxable = sum(lines, function (l) { return l.nonTaxable; });
    var gross = sum(lines, function (l) { return l.total; });

    var sss = rules.sss(basic), phic = rules.philHealth(basic), pag = rules.pagIbig(basic);
    var eeSss = pick('eeSss', sss.ee), eePhic = pick('eePhic', phic.ee), eePag = pick('eePag', pag.ee);
    var erSss = pick('erSss', sss.er), erPhic = pick('erPhic', phic.er), erPag = pick('erPag', pag.er);
    var taxableIncome = Math.max(0, round2(basic + addTaxable - eeSss - eePhic - eePag));
    var tax = pick('tax', rules.withholdingTax(taxableIncome));
    var erTotal = round2(erSss + erPhic + erPag);
    var other = row.other && row.other.amount || 0;

    var r = {
      basic: basic, wfh: wfh, rice: rice, lines: lines,
      addTaxable: addTaxable, addNonTaxable: addNonTaxable, gross: gross,
      eeSss: eeSss, eePhic: eePhic, eePag: eePag, taxableIncome: taxableIncome, tax: tax,
      netPay: round2(gross - eeSss - eePhic - eePag - tax),
      erSss: erSss, erPhic: erPhic, erPag: erPag, erTotal: erTotal,
      fx: fx, grossUsd: null, erUsd: null, mgtFee: o.mgtFee != null ? o.mgtFee : null,
      otherFee: round2(other), total: null
    };
    // A fixed fee needs no FX rate; a percentage fee does.
    if (r.mgtFee == null && employee.feeType === 'fixed') r.mgtFee = mgtFee(employee, 0);

    if (fx) {
      r.grossUsd = sum(lines, function (l) { return l.usd; });
      r.erUsd = round2(erTotal * fx);
      if (r.mgtFee == null) r.mgtFee = mgtFee(employee, sum(lines, function (l) { return l.fee ? l.usd : 0; }));
      r.total = round2(r.grossUsd + r.erUsd + r.mgtFee + r.otherFee);
    }
    return r;
  }

  var api = {
    OVERRIDABLE: OVERRIDABLE,
    ITEM_TYPES: ITEM_TYPES,
    prorate: prorate,
    thirteenthMonth: thirteenthMonth,
    limitUsed: limitUsed,
    mgtFee: mgtFee,
    computeRow: computeRow
  };

  if (typeof module !== 'undefined') module.exports = api;
  else root.CalcPH = api;
})(this);
