/*
 * Philippine statutory rates, private sector, from January 2025/2026.
 * SSS: SSS Circular 2024-006. PhilHealth: 5% premium, floor 10,000, ceiling 100,000.
 * Pag-IBIG: HDMF Circular 460. Tax: monthly table from 1 January 2023 (RR 11-2018 Annex E).
 * De minimis rice limit: RR 29-2025. Amounts are PHP.
 */
(function (root) {
  'use strict';

  function round2(n) {
    return Math.round((n + Math.sign(n) * 1e-9) * 100) / 100;
  }

  var RICE_LIMIT = 2500;       // non-taxable rice subsidy per month
  var BONUS_LIMIT = 90000;     // non-taxable 13th month plus bonuses per year

  // [monthly taxable income from, fixed tax, rate on the excess]
  var TAX_TABLE = [
    [666667, 183541.80, 0.35],
    [166667, 33541.80, 0.30],
    [66667, 8541.80, 0.25],
    [33333, 1875, 0.20],
    [20833, 0, 0.15]
  ];

  /** Monthly Salary Credit: steps of 500, from 5,000 to 35,000. */
  function sssCredit(pay) {
    return Math.min(35000, Math.max(5000, Math.floor((pay + 250) / 500) * 500));
  }

  /** ee 5% and er 10% of the credit (regular SS plus MPF); er also pays EC. */
  function sss(pay) {
    if (!(pay > 0)) return { ee: 0, er: 0 };
    var credit = sssCredit(pay);
    var ec = credit < 15000 ? 10 : 30;
    return { ee: round2(credit * 0.05), er: round2(credit * 0.10 + ec) };
  }

  /** 2.5% each of basic pay, within the floor and ceiling. */
  function philHealth(basic) {
    if (!(basic > 0)) return { ee: 0, er: 0 };
    var share = round2(Math.min(100000, Math.max(10000, basic)) * 0.025);
    return { ee: share, er: share };
  }

  /** 2% each on up to 10,000 (the employee pays 1% at 1,500 or less). */
  function pagIbig(basic) {
    if (!(basic > 0)) return { ee: 0, er: 0 };
    var base = Math.min(10000, basic);
    return { ee: round2(base * (basic <= 1500 ? 0.01 : 0.02)), er: round2(base * 0.02) };
  }

  function withholdingTax(taxable) {
    for (var i = 0; i < TAX_TABLE.length; i++) {
      var band = TAX_TABLE[i];
      if (taxable >= band[0]) return round2(band[1] + (taxable - band[0]) * band[2]);
    }
    return 0;
  }

  var api = {
    firstMonth: '2026-01',
    RICE_LIMIT: RICE_LIMIT,
    BONUS_LIMIT: BONUS_LIMIT,
    sssCredit: sssCredit,
    sss: sss,
    philHealth: philHealth,
    pagIbig: pagIbig,
    withholdingTax: withholdingTax
  };

  if (typeof module !== 'undefined') module.exports = api;
  else root.RulesPH = api;
})(this);
