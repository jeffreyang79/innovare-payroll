/*
 * Singapore statutory rules: CPF, SHG, SDL.
 * To update rates, edit the tables in this file, then run: node --test
 *
 * Sources (checked Dec 2026):
 *   CPF rate tables: https://www.cpf.gov.sg/employer/employer-obligations/how-much-cpf-contributions-to-pay
 *   SHG funds:       https://cpf.gov.sg/employer/employer-obligations/contributions-to-self-help-groups
 *   SDL:             https://www.cpf.gov.sg/employer/employer-obligations/skills-development-levy
 *
 * Not covered: Additional Wages (bonus etc), full-rate joint applications for new PRs.
 */
(function (root) {
  'use strict';

  var OW_CEILING = 8000;

  // Age bands: [<=55, >55-60, >60-65, >65-70, >70]
  // Each entry: [employer rate, total rate, employee rate, phase-in factor]
  // Rates are in tenths of a percent (370 = 37%); factor is in thousandths (600 = 0.6).
  var FULL_2026 = [
    [170, 370, 200, 600],
    [160, 340, 180, 540],
    [125, 250, 125, 375],
    [90, 165, 75, 225],
    [75, 125, 50, 150]
  ];
  var FULL_2027 = [
    [170, 370, 200, 600],
    [165, 355, 190, 570],
    [130, 260, 130, 390],
    [90, 165, 75, 225],
    [75, 125, 50, 150]
  ];
  // Graduated (G/G) rates for new PRs. Unchanged in 2027.
  var PR_YEAR_1 = [
    [40, 90, 50, 150],
    [40, 90, 50, 150],
    [35, 85, 50, 150],
    [35, 85, 50, 150],
    [35, 85, 50, 150]
  ];
  var PR_YEAR_2 = [
    [90, 240, 150, 450],
    [60, 185, 125, 375],
    [35, 110, 75, 225],
    [35, 85, 50, 150],
    [35, 85, 50, 150]
  ];

  // [upper wage limit (inclusive), monthly contribution]
  var SHG = {
    CDAC: [[2000, 0.5], [3500, 1], [5000, 1.5], [7500, 2], [Infinity, 3]],
    ECF: [[1000, 2], [1500, 4], [2500, 6], [4000, 9], [7000, 12], [10000, 16], [Infinity, 20]],
    MBMF: [[1000, 3], [2000, 4.5], [3000, 6.5], [4000, 15], [6000, 19.5], [8000, 22], [10000, 24], [Infinity, 26]],
    SINDA: [[1000, 1], [1500, 3], [2500, 5], [4500, 7], [7500, 9], [10000, 12], [15000, 18], [Infinity, 30]]
  };
  // CDAC and ECF apply to citizens and PRs only.
  var FOREIGNER_FUNDS = ['MBMF', 'SINDA'];

  // Months are compared as a single number: year * 12 + month (0-11).
  function monthIndex(isoDateOrMonth) {
    var p = isoDateOrMonth.split('-');
    return Number(p[0]) * 12 + Number(p[1]) - 1;
  }

  /** A new age band applies from the month AFTER the 55th/60th/65th/70th birthday. */
  function ageBand(dob, month) {
    var sinceBirth = monthIndex(month) - monthIndex(dob);
    var limits = [55, 60, 65, 70];
    var band = 0;
    while (band < limits.length && sinceBirth > limits[band] * 12) band++;
    return band;
  }

  /** 0 = not yet a PR in this month; 1, 2 or 3 (3 means third year onwards). */
  function prYear(prDate, month) {
    var since = monthIndex(month) - monthIndex(prDate);
    if (since < 0) return 0;
    if (since <= 12) return 1;
    if (since <= 24) return 2;
    return 3;
  }

  function rateTable(employee, month) {
    var year = Number(month.slice(0, 4));
    var full = year >= 2027 ? FULL_2027 : FULL_2026;
    if (employee.nationality === 'SC') return full;
    if (employee.nationality !== 'PR') return null;
    var y = prYear(employee.prDate, month);
    if (y === 0) return null;
    return y === 1 ? PR_YEAR_1 : y === 2 ? PR_YEAR_2 : full;
  }

  /**
   * CPF on ordinary wages. Total is rounded to the nearest dollar, employee share is
   * rounded down, employer share is the difference.
   * Works in whole numbers (cents x 1000) so that exact halves round correctly.
   */
  function cpf(employee, month, gross) {
    var table = rateTable(employee, month);
    var wage = Math.round(gross * 100); // cents
    if (!table || wage <= 5000) return { ee: 0, er: 0 };

    var rates = table[ageBand(employee.dob, month)];
    var employer = rates[0], total = rates[1], employeeRate = rates[2], factor = rates[3];
    var totalRaw, eeRaw;

    if (wage <= 50000) {
      totalRaw = employer * wage;
      eeRaw = 0;
    } else if (wage <= 75000) {
      eeRaw = factor * (wage - 50000);
      totalRaw = employer * wage + eeRaw;
    } else {
      var capped = Math.min(wage, OW_CEILING * 100);
      totalRaw = total * capped;
      eeRaw = employeeRate * capped;
    }

    var totalDollars = Math.floor((totalRaw + 50000) / 100000);
    var eeDollars = Math.floor(eeRaw / 100000);
    return { ee: eeDollars, er: totalDollars - eeDollars };
  }

  function allowedFunds(employee, month) {
    var funds = employee.shg || [];
    var local = employee.nationality === 'SC' ||
      (employee.nationality === 'PR' && prYear(employee.prDate, month) > 0);
    return funds.filter(function (f) {
      return SHG[f] && (local || FOREIGNER_FUNDS.indexOf(f) !== -1);
    });
  }

  function shg(employee, month, gross) {
    if (!(gross > 0)) return 0;
    return allowedFunds(employee, month).reduce(function (sum, fund) {
      var band = SHG[fund].find(function (b) { return gross <= b[0]; });
      return sum + band[1];
    }, 0);
  }

  /** 0.25% of monthly wages, minimum $2, maximum $11.25. */
  function sdl(gross) {
    if (!(gross > 0)) return 0;
    var cents = Math.round(Math.round(gross * 100) * 25 / 10000);
    return Math.min(Math.max(cents, 200), 1125) / 100;
  }

  var api = {
    firstMonth: '2026-01', // earlier months had a different wage ceiling
    funds: Object.keys(SHG),
    foreignerFunds: FOREIGNER_FUNDS,
    ageBand: ageBand,
    prYear: prYear,
    cpf: cpf,
    shg: shg,
    sdl: sdl
  };

  if (typeof module !== 'undefined') module.exports = api;
  else root.RulesSG = api;
})(this);
