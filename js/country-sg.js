/* Singapore screen definitions: columns, employee form and row notes. */
(function (root) {
  'use strict';

  var NATIONALITY = { SC: 'Singapore Citizen', PR: 'Singapore PR', OTHER: 'Others' };

  function syncForm(form) {
    var nationality = form.elements.nationality.value;
    form.querySelector('#prDateField').hidden = nationality !== 'PR';
    form.elements.prDate.required = nationality === 'PR';
    form.querySelectorAll('[name="shg"]').forEach(function (box) {
      var blocked = nationality === 'OTHER' && RulesSG.foreignerFunds.indexOf(box.value) === -1;
      box.disabled = blocked;
      if (blocked) box.checked = false;
    });
  }

  root.CountrySG = {
    code: 'SG',
    name: 'Singapore',
    key: 'payroll-sg-v1',
    firstMonth: RulesSG.firstMonth,
    overridable: Calc.OVERRIDABLE,
    columns: [
      ['gross', 'Gross Pay\n(SGD)'], ['eeCpf', 'EE CPF\n(SGD)'], ['shg', 'SHG\n(SGD)'], ['netPay', 'Net Pay\n(SGD)'],
      ['erCpf', 'ER CPF\n(SGD)'], ['sdl', 'SDL\n(SGD)'], ['fx', 'FX Rate\n(SGD per USD)'], ['grossUsd', 'Gross Pay\n(USD)'],
      ['erCpfUsd', 'ER CPF\n(USD)'], ['sdlUsd', 'SDL\n(USD)'], ['mgtFee', 'Mgt Fee\n(USD)'], ['wica', 'WICA\n(USD)'],
      ['total', 'Total Invoice\n(USD)']
    ],
    form: '#formSg',
    // A saved month keeps the figures it was saved with.
    recomputeSaved: false,

    compute: function (row, month) {
      return Calc.computeRow(RulesSG, row.employee, month, row);
    },

    notes: function (row, month) {
      var e = row.employee, notes = [];
      var bounds = Calc.monthBounds(month);
      var days = Calc.workingDays(e, month);
      if (days.worked < days.total) notes.push('Pro-rated: ' + days.worked + ' of ' + days.total + ' working days');
      if (e.nationality === 'PR') {
        if (e.prDate > bounds.last) notes.push('Not yet PR: no CPF');
        else if (e.prDate > bounds.first) notes.push('PR from ' + e.prDate + ': check CPF');
        else if (RulesSG.prYear(e.prDate, month) < 3) notes.push('PR year ' + RulesSG.prYear(e.prDate, month));
      }
      return notes;
    },

    syncForm: syncForm,

    readForm: function (form) {
      var f = form.elements;
      return {
        name: f.name.value.trim(),
        nationality: f.nationality.value,
        prDate: f.nationality.value === 'PR' ? f.prDate.value : '',
        dob: f.dob.value,
        shg: Array.from(form.querySelectorAll('[name="shg"]:checked')).map(function (b) { return b.value; }),
        payRate: Number(f.payRate.value),
        mgtFee: Number(f.mgtFee.value),
        wicaRate: Number(f.wicaRate.value),
        startDate: f.startDate.value,
        endDate: f.endDate.value
      };
    },

    fillForm: function (form, employee) {
      ['name', 'nationality', 'prDate', 'dob', 'payRate', 'mgtFee', 'wicaRate', 'startDate', 'endDate'].forEach(function (k) {
        form.elements[k].value = employee[k];
      });
      form.querySelectorAll('[name="shg"]').forEach(function (box) {
        box.checked = employee.shg.indexOf(box.value) !== -1;
      });
    },

    employeeColumns: [
      ['Nationality', function (e) { return NATIONALITY[e.nationality] + (e.nationality === 'PR' ? ' (' + e.prDate + ')' : ''); }],
      ['Age', function (e, ui) {
        return String(Math.floor((Number(ui.today.replace(/-/g, '')) - Number(e.dob.replace(/-/g, ''))) / 10000));
      }],
      ['SHG', function (e) { return e.shg.join(', ') || '—'; }],
      ['Pay rate (SGD)', function (e, ui) { return ui.money(e.payRate); }],
      ['Mgt fee (USD)', function (e, ui) { return ui.money(e.mgtFee); }],
      ['WICA %', function (e) { return String(e.wicaRate); }]
    ],

    exportFile: function (month, rows) { return PayrollExport.download(month, rows); }
  };
})(this);
