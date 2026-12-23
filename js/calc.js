/*
 * Country-independent payroll logic: who is employed, pro-rating, USD conversion,
 * and one payroll row. Country rules are passed in (see rules-sg.js).
 */
(function (root) {
  'use strict';

  var OVERRIDABLE = ['gross', 'eeCpf', 'erCpf', 'shg', 'sdl', 'mgtFee'];

  function round2(n) {
    return Math.round((n + Math.sign(n) * 1e-9) * 100) / 100;
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function monthBounds(month) {
    var p = month.split('-');
    var days = new Date(Date.UTC(Number(p[0]), Number(p[1]), 0)).getUTCDate();
    return { first: month + '-01', last: month + '-' + pad(days), days: days };
  }

  /** Employed for at least one day of the month. Dates are YYYY-MM-DD strings. */
  function isEmployed(employee, month) {
    var b = monthBounds(month);
    return employee.startDate <= b.last && (!employee.endDate || employee.endDate >= b.first);
  }

  /**
   * MOM incomplete-month method, Monday to Friday week. Public holidays on weekdays
   * count as paid working days, so they need no special handling.
   */
  function workingDays(employee, month) {
    var b = monthBounds(month);
    var total = 0, worked = 0;
    for (var d = 1; d <= b.days; d++) {
      var iso = month + '-' + pad(d);
      var weekday = new Date(iso + 'T00:00:00Z').getUTCDay();
      if (weekday === 0 || weekday === 6) continue;
      total++;
      if (iso >= employee.startDate && (!employee.endDate || iso <= employee.endDate)) worked++;
    }
    return { worked: worked, total: total };
  }

  function proratedGross(employee, month) {
    var b = monthBounds(month);
    var fullMonth = employee.startDate <= b.first && (!employee.endDate || employee.endDate >= b.last);
    if (fullMonth) return round2(employee.payRate);
    var w = workingDays(employee, month);
    // Joining on the first working day (e.g. the 3rd) or leaving on the last is a full month.
    return round2(employee.payRate * w.worked / w.total);
  }

  /**
   * input: { fx: number|null, overrides: { gross?, eeCpf?, erCpf?, shg?, sdl?, mgtFee? } }
   * USD figures are null until an FX rate (SGD per 1 USD) is entered.
   */
  function computeRow(rules, employee, month, input) {
    var o = (input && input.overrides) || {};
    var fx = input && input.fx > 0 ? input.fx : null;
    function pick(key, calculated) { return o[key] != null ? o[key] : calculated; }

    var gross = pick('gross', proratedGross(employee, month));
    var cpf = rules.cpf(employee, month, gross);
    var r = {
      gross: gross,
      eeCpf: pick('eeCpf', cpf.ee),
      erCpf: pick('erCpf', cpf.er),
      shg: pick('shg', rules.shg(employee, month, gross)),
      sdl: pick('sdl', rules.sdl(gross)),
      mgtFee: pick('mgtFee', employee.mgtFee),
      fx: fx,
      grossUsd: null, erCpfUsd: null, sdlUsd: null, wica: null, total: null
    };
    r.netPay = round2(r.gross - r.eeCpf - r.shg);

    if (fx) {
      r.grossUsd = round2(r.gross / fx);
      r.erCpfUsd = round2(r.erCpf / fx);
      r.sdlUsd = round2(r.sdl / fx);
      r.wica = round2(r.grossUsd * employee.wicaRate / 100);
      r.total = round2(r.grossUsd + r.erCpfUsd + r.sdlUsd + r.mgtFee + r.wica);
    }
    return r;
  }

  var api = {
    OVERRIDABLE: OVERRIDABLE,
    round2: round2,
    monthBounds: monthBounds,
    isEmployed: isEmployed,
    workingDays: workingDays,
    proratedGross: proratedGross,
    computeRow: computeRow
  };

  if (typeof module !== 'undefined') module.exports = api;
  else root.Calc = api;
})(this);
