/* Screens and storage. All data stays in this browser (localStorage). */
(function () {
  'use strict';

  var KEY = 'payroll-sg-v1';
  var NATIONALITY = { SC: 'Singapore Citizen', PR: 'Singapore PR', OTHER: 'Others' };
  var MONEY_COLUMNS = ['gross', 'eeCpf', 'shg', 'netPay', 'erCpf', 'sdl', 'grossUsd', 'erCpfUsd', 'sdlUsd', 'mgtFee', 'wica', 'total'];
  var COLUMNS = ['gross', 'eeCpf', 'shg', 'netPay', 'erCpf', 'sdl', 'fx', 'grossUsd', 'erCpfUsd', 'sdlUsd', 'mgtFee', 'wica', 'total'];

  var $ = function (sel) { return document.querySelector(sel); };
  var data = load();
  var editingId = null;
  var current = null; // the month on screen: { month, saved, rows }

  /* ---------- storage ---------- */

  function load() {
    var raw = localStorage.getItem(KEY);
    if (!raw) return { employees: [], months: {} };
    try {
      return JSON.parse(raw);
    } catch (e) {
      alert('Saved data could not be read. Restore from a backup file.');
      return { employees: [], months: {} };
    }
  }

  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch (e) {
      alert('Could not save: ' + e.message + '\nUse Backup now so nothing is lost.');
    }
  }

  /* ---------- helpers ---------- */

  function money(n) {
    return n == null ? '' : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') node.textContent = attrs[k];
      else node.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { node.appendChild(c); });
    return node;
  }

  function todayIso() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function byName(a, b) { return a.employee.name.localeCompare(b.employee.name); }

  /* ---------- payroll run ---------- */

  function newRow(employee) {
    var row = { employee: JSON.parse(JSON.stringify(employee)), fx: null, overrides: {} };
    return row;
  }

  function calculate(row) {
    row.result = Calc.computeRow(RulesSG, row.employee, current.month, row);
  }

  function activeEmployees(month) {
    return data.employees.filter(function (e) { return Calc.isEmployed(e, month); });
  }

  /* A month is only saved once something in it is edited or exported,
     so browsing ahead does not freeze today's pay rates. */
  function openMonth(month) {
    var stored = data.months[month];
    current = { month: month, saved: !!stored };
    if (stored) {
      current.rows = stored.rows;
    } else {
      current.rows = activeEmployees(month).map(newRow);
      current.rows.forEach(calculate);
    }
    current.rows.sort(byName);
    renderPayroll();
  }

  function saveMonth() {
    data.months[current.month] = { rows: current.rows };
    current.saved = true;
    persist();
    renderStatus();
  }

  function recalculate() {
    if (!confirm('Refresh ' + current.month + ' from the latest employee details?\n\nFX rates and your overrides are kept. Employees no longer employed in this month are removed.')) return;
    var previous = {};
    current.rows.forEach(function (r) { previous[r.employee.id] = r; });
    current.rows = activeEmployees(current.month).map(function (e) {
      var row = newRow(e);
      if (previous[e.id]) {
        row.fx = previous[e.id].fx;
        row.overrides = previous[e.id].overrides;
      }
      return row;
    });
    current.rows.forEach(calculate);
    current.rows.sort(byName);
    saveMonth();
    renderPayroll();
  }

  function rowNotes(row) {
    var e = row.employee, notes = [];
    var bounds = Calc.monthBounds(current.month);
    var days = Calc.workingDays(e, current.month);
    if (days.worked < days.total) notes.push('Pro-rated: ' + days.worked + ' of ' + days.total + ' working days');
    if (e.nationality === 'PR') {
      if (e.prDate > bounds.last) notes.push('Not yet PR: no CPF');
      else if (e.prDate > bounds.first) notes.push('PR from ' + e.prDate + ': check CPF');
      else if (RulesSG.prYear(e.prDate, current.month) < 3) notes.push('PR year ' + RulesSG.prYear(e.prDate, current.month));
    }
    return notes;
  }

  function inputCell(row, key) {
    var isFx = key === 'fx';
    var input = el('input', {
      type: 'number', step: 'any', 'data-key': key,
      'aria-label': key + ' for ' + row.employee.name
    });
    if (isFx) input.className = 'short';
    else input.min = 0;
    var wrap = el('span', { class: 'cell' }, [input]);
    if (!isFx) {
      wrap.appendChild(el('button', { type: 'button', 'data-reset': key, title: 'Use calculated figure', text: '↺' }));
    }
    return el('td', { 'data-col': key }, [wrap]);
  }

  function fillRow(tr, row) {
    COLUMNS.forEach(function (key) {
      var td = tr.querySelector('[data-col="' + key + '"]');
      var input = td.querySelector('input');
      if (!input) {
        td.textContent = money(row.result[key]);
      } else if (key === 'fx') {
        input.value = row.fx == null ? '' : row.fx;
        input.classList.toggle('missing', !(row.fx > 0));
      } else {
        input.value = row.result[key].toFixed(2);
        input.classList.toggle('overridden', row.overrides[key] != null);
      }
    });
  }

  function renderTotals() {
    var foot = $('#payrollTable tfoot');
    foot.textContent = '';
    if (!current.rows.length) return;
    var tr = el('tr', {}, [el('td', { text: 'Total (' + current.rows.length + ')' })]);
    COLUMNS.forEach(function (key) {
      var value = '';
      if (MONEY_COLUMNS.indexOf(key) !== -1) {
        var values = current.rows.map(function (r) { return r.result[key]; });
        // A partial USD total would mislead, so leave it blank until every FX rate is in.
        if (values.every(function (v) { return v != null; })) {
          value = money(Calc.round2(values.reduce(function (a, b) { return a + b; }, 0)));
        }
      }
      tr.appendChild(el('td', { text: value }));
    });
    foot.appendChild(tr);
  }

  function renderStatus() {
    var missing = current.saved ? activeEmployees(current.month).filter(function (e) {
      return !current.rows.some(function (r) { return r.employee.id === e.id; });
    }) : [];
    $('#status').textContent = current.saved ? 'Saved month' : 'Not saved yet (saves on your first edit)';
    $('#recalc').hidden = !current.saved;
    var notice = $('#notice');
    notice.hidden = !missing.length;
    notice.textContent = missing.length ?
      'Not in this saved month: ' + missing.map(function (e) { return e.name; }).join(', ') + '. Press Recalculate to add.' : '';
  }

  function renderPayroll() {
    var body = $('#payrollTable tbody');
    body.textContent = '';
    current.rows.forEach(function (row, index) {
      var nameCell = el('td', { text: row.employee.name });
      rowNotes(row).forEach(function (n) { nameCell.appendChild(el('small', { text: n })); });
      var tr = el('tr', { 'data-index': index }, [nameCell]);
      COLUMNS.forEach(function (key) {
        var editable = key === 'fx' || Calc.OVERRIDABLE.indexOf(key) !== -1;
        tr.appendChild(editable ? inputCell(row, key) : el('td', { 'data-col': key }));
      });
      fillRow(tr, row);
      body.appendChild(tr);
    });
    if (!current.rows.length) {
      body.appendChild(el('tr', {}, [el('td', { class: 'empty', colspan: 14, text: 'No employees in this month. Add them on the Employees tab.' })]));
    }
    renderTotals();
    renderStatus();
  }

  function updateRow(tr) {
    var row = current.rows[tr.dataset.index];
    calculate(row);
    fillRow(tr, row);
    renderTotals();
    saveMonth();
  }

  $('#payrollTable').addEventListener('change', function (ev) {
    var key = ev.target.dataset.key;
    if (!key) return;
    var tr = ev.target.closest('tr');
    var row = current.rows[tr.dataset.index];
    var text = ev.target.value.trim();
    var value = text === '' ? null : Number(text);
    if (value != null && (!isFinite(value) || value < 0)) value = null;

    if (key === 'fx') row.fx = value > 0 ? value : null;
    else if (value == null) delete row.overrides[key];
    else row.overrides[key] = Calc.round2(value);
    updateRow(tr);
  });

  $('#payrollTable').addEventListener('click', function (ev) {
    var key = ev.target.dataset.reset;
    if (!key) return;
    var tr = ev.target.closest('tr');
    delete current.rows[tr.dataset.index].overrides[key];
    updateRow(tr);
  });

  // Enter moves down the same column, like a spreadsheet.
  $('#payrollTable').addEventListener('keydown', function (ev) {
    var key = ev.target.dataset.key;
    if (ev.key !== 'Enter' || !key) return;
    ev.preventDefault();
    var next = ev.target.closest('tr').nextElementSibling;
    if (next) next.querySelector('[data-key="' + key + '"]').select();
    else ev.target.blur();
  });

  $('#month').addEventListener('change', function (ev) {
    var month = ev.target.value;
    if (!month || month < RulesSG.firstMonth) {
      ev.target.value = current.month;
      return;
    }
    openMonth(month);
  });

  $('#recalc').addEventListener('click', recalculate);

  $('#export').addEventListener('click', function () {
    if (!current.rows.length) return alert('There is nothing to export for this month.');
    var noFx = current.rows.filter(function (r) { return !(r.fx > 0); });
    if (noFx.length) {
      return alert('Enter an FX rate for: ' + noFx.map(function (r) { return r.employee.name; }).join(', '));
    }
    saveMonth();
    PayrollExport.download(current.month, current.rows).catch(function (e) {
      alert('Export failed: ' + e.message);
    });
  });

  /* ---------- employees ---------- */

  var form = $('#employeeForm');

  function syncForm() {
    var nationality = form.elements.nationality.value;
    $('#prDateField').hidden = nationality !== 'PR';
    form.elements.prDate.required = nationality === 'PR';
    form.querySelectorAll('[name="shg"]').forEach(function (box) {
      var blocked = nationality === 'OTHER' && RulesSG.foreignerFunds.indexOf(box.value) === -1;
      box.disabled = blocked;
      if (blocked) box.checked = false;
    });
  }

  function resetForm() {
    editingId = null;
    form.reset();
    $('#formTitle').textContent = 'Add employee';
    $('#cancelEdit').textContent = 'Clear';
    syncForm();
  }

  function editEmployee(employee) {
    resetForm();
    editingId = employee.id;
    ['name', 'nationality', 'prDate', 'dob', 'payRate', 'mgtFee', 'wicaRate', 'startDate', 'endDate'].forEach(function (k) {
      form.elements[k].value = employee[k];
    });
    form.querySelectorAll('[name="shg"]').forEach(function (box) {
      box.checked = employee.shg.indexOf(box.value) !== -1;
    });
    $('#formTitle').textContent = 'Edit ' + employee.name;
    $('#cancelEdit').textContent = 'Cancel';
    syncForm();
    form.scrollIntoView();
    form.elements.name.focus();
  }

  form.elements.nationality.addEventListener('change', syncForm);
  $('#cancelEdit').addEventListener('click', resetForm);

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = form.elements;
    var employee = {
      id: editingId || Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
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
    if (!employee.name) return alert('Enter a name.');
    if (employee.endDate && employee.endDate < employee.startDate) return alert('End date is before start date.');

    var index = data.employees.findIndex(function (e) { return e.id === employee.id; });
    if (index === -1) data.employees.push(employee);
    else data.employees[index] = employee;
    persist();
    resetForm();
    renderEmployees();
  });

  function renderEmployees() {
    var body = $('#employeeTable tbody');
    body.textContent = '';
    var month = todayIso().slice(0, 7);
    data.employees.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).forEach(function (e) {
      var age = Math.floor((Number(todayIso().replace(/-/g, '')) - Number(e.dob.replace(/-/g, ''))) / 10000);
      var nationality = NATIONALITY[e.nationality] + (e.nationality === 'PR' ? ' (' + e.prDate + ')' : '');
      var edit = el('button', { type: 'button', text: 'Edit' });
      var remove = el('button', { type: 'button', text: 'Delete' });
      edit.addEventListener('click', function () { editEmployee(e); });
      remove.addEventListener('click', function () {
        if (!confirm('Delete ' + e.name + '?\n\nFor a leaver, set an End date instead. Saved months keep their rows until you Recalculate them.')) return;
        data.employees = data.employees.filter(function (x) { return x.id !== e.id; });
        persist();
        resetForm();
        renderEmployees();
      });
      var ended = e.endDate && e.endDate < month + '-01';
      body.appendChild(el('tr', {}, [
        el('td', { text: e.name + (ended ? ' (left)' : '') }),
        el('td', { text: nationality }),
        el('td', { text: String(age) }),
        el('td', { text: e.shg.join(', ') || '—' }),
        el('td', { text: money(e.payRate) }),
        el('td', { text: money(e.mgtFee) }),
        el('td', { text: String(e.wicaRate) }),
        el('td', { text: e.startDate }),
        el('td', { text: e.endDate || '—' }),
        el('td', {}, [edit, document.createTextNode(' '), remove])
      ]));
    });
    if (!data.employees.length) {
      body.appendChild(el('tr', {}, [el('td', { class: 'empty', colspan: 10, text: 'No employees yet.' })]));
    }
  }

  /* ---------- views, backup, restore ---------- */

  function show(view) {
    document.querySelectorAll('nav button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.view === view);
    });
    $('#view-payroll').hidden = view !== 'payroll';
    $('#view-employees').hidden = view !== 'employees';
    if (view === 'payroll') openMonth(current.month);
    else renderEmployees();
  }

  document.querySelectorAll('nav button').forEach(function (b) {
    b.addEventListener('click', function () { show(b.dataset.view); });
  });

  $('#backup').addEventListener('click', function () {
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    PayrollExport.save(blob, 'payroll-backup-' + todayIso() + '.json');
  });

  $('#restore').addEventListener('click', function () { $('#restoreFile').click(); });

  $('#restoreFile').addEventListener('change', function (ev) {
    var file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    file.text().then(function (text) {
      var restored = JSON.parse(text);
      if (!Array.isArray(restored.employees) || typeof restored.months !== 'object') {
        throw new Error('This is not a payroll backup file.');
      }
      if (!confirm('Replace everything in the app with the contents of ' + file.name + '?')) return;
      data = restored;
      persist();
      resetForm();
      renderEmployees();
      openMonth(current.month);
    }).catch(function (e) { alert('Could not restore: ' + e.message); });
  });

  /* ---------- start ---------- */

  var month = todayIso().slice(0, 7);
  if (month < RulesSG.firstMonth) month = RulesSG.firstMonth;
  $('#month').value = month;
  current = { month: month };
  syncForm();
  show(data.employees.length ? 'payroll' : 'employees');
})();
