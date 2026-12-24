/*
 * Screens and storage shared by all countries. Each country (country-*.js) supplies its
 * columns, employee form and calculation. All data stays in this browser (localStorage).
 */
(function () {
  'use strict';

  var COUNTRIES = { SG: CountrySG, PH: CountryPH };
  var COUNTRY_KEY = 'payroll-country';

  var $ = function (sel) { return document.querySelector(sel); };
  var country = COUNTRIES[localStorage.getItem(COUNTRY_KEY)] || CountrySG;
  var data = null;
  var form = null;
  var editingId = null;
  var current = null; // the month on screen: { month, saved, rows }

  /* ---------- storage ---------- */

  function load() {
    var empty = { employees: [], months: {} };
    var raw = localStorage.getItem(country.key);
    if (!raw) return empty;
    try {
      return JSON.parse(raw);
    } catch (e) {
      alert('Saved data could not be read. Restore from a backup file.');
      return empty;
    }
  }

  function persist() {
    try {
      localStorage.setItem(country.key, JSON.stringify(data));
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
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function keys() { return country.columns.map(function (c) { return c[0]; }); }

  /* ---------- payroll run ---------- */

  function newRow(employee) {
    return { employee: clone(employee), fx: null, overrides: {} };
  }

  function calculate(row) {
    row.result = country.compute(row, current.month, data.months);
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
      if (country.recomputeSaved) current.rows.forEach(calculate);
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
    if (!confirm('Refresh ' + current.month + ' from the latest employee details?\n\nFX rates, pay items and your overrides are kept. Employees no longer employed in this month are removed.')) return;
    var previous = {};
    current.rows.forEach(function (r) { previous[r.employee.id] = r; });
    current.rows = activeEmployees(current.month).map(function (e) {
      return Object.assign(newRow(e), previous[e.id], { employee: clone(e) });
    });
    current.rows.forEach(calculate);
    current.rows.sort(byName);
    saveMonth();
    renderPayroll();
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
    keys().forEach(function (key) {
      var td = tr.querySelector('[data-col="' + key + '"]');
      var input = td.querySelector('input');
      if (!input) {
        td.textContent = money(row.result[key]);
      } else if (key === 'fx') {
        input.value = row.fx == null ? '' : row.fx;
        input.classList.toggle('missing', !(row.fx > 0));
      } else {
        input.value = row.result[key] == null ? '' : row.result[key].toFixed(2);
        input.classList.toggle('overridden', row.overrides[key] != null);
      }
    });
  }

  function renderTotals() {
    var foot = $('#payrollTable tfoot');
    foot.textContent = '';
    if (!current.rows.length) return;
    var tr = el('tr', {}, [el('td', { text: 'Total (' + current.rows.length + ')' })]);
    keys().forEach(function (key) {
      var value = '';
      if (key !== 'fx') {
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

  function nameCell(row, index) {
    var cell = el('td', { text: row.employee.name });
    country.notes(row, current.month).forEach(function (n) { cell.appendChild(el('small', { text: n })); });
    if (country.rowButton) {
      cell.appendChild(country.rowButton(row, current.month, data.months, function () {
        updateRow($('#payrollTable tbody tr[data-index="' + index + '"]'));
      }));
    }
    return cell;
  }

  function renderPayroll() {
    var head = $('#payrollTable thead tr');
    head.textContent = '';
    head.appendChild(el('th', { text: 'Name' }));
    country.columns.forEach(function (c) { head.appendChild(el('th', { text: c[1] })); });

    var body = $('#payrollTable tbody');
    body.textContent = '';
    current.rows.forEach(function (row, index) {
      var tr = el('tr', { 'data-index': index }, [nameCell(row, index)]);
      keys().forEach(function (key) {
        var editable = key === 'fx' || country.overridable.indexOf(key) !== -1;
        tr.appendChild(editable ? inputCell(row, key) : el('td', { 'data-col': key }));
      });
      fillRow(tr, row);
      body.appendChild(tr);
    });
    if (!current.rows.length) {
      body.appendChild(el('tr', {}, [el('td', { class: 'empty', colspan: country.columns.length + 1, text: 'No employees in this month. Add them on the Employees tab.' })]));
    }
    renderTotals();
    renderStatus();
  }

  function updateRow(tr) {
    var index = tr.dataset.index;
    var row = current.rows[index];
    calculate(row);
    tr.replaceChild(nameCell(row, index), tr.firstChild);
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
    if (!month || month < country.firstMonth) {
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
    country.exportFile(current.month, current.rows).catch(function (e) {
      alert('Export failed: ' + e.message);
    });
  });

  /* ---------- employees ---------- */

  function resetForm() {
    editingId = null;
    form.reset();
    form.querySelector('h2').textContent = 'Add employee';
    form.querySelector('.cancel').textContent = 'Clear';
    country.syncForm(form);
  }

  function editEmployee(employee) {
    resetForm();
    editingId = employee.id;
    country.fillForm(form, employee);
    form.querySelector('h2').textContent = 'Edit ' + employee.name;
    form.querySelector('.cancel').textContent = 'Cancel';
    country.syncForm(form);
    form.scrollIntoView();
    form.elements.name.focus();
  }

  document.querySelectorAll('#view-employees form').forEach(function (f) {
    f.addEventListener('change', function () { country.syncForm(f); });
    f.querySelector('.cancel').addEventListener('click', resetForm);
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var employee = country.readForm(f);
      employee.id = editingId || Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      if (!employee.name) return alert('Enter a name.');
      if (employee.endDate && employee.endDate < employee.startDate) return alert('End date is before start date.');

      var index = data.employees.findIndex(function (e) { return e.id === employee.id; });
      if (index === -1) data.employees.push(employee);
      else data.employees[index] = employee;
      persist();
      resetForm();
      renderEmployees();
    });
  });

  function renderEmployees() {
    var head = $('#employeeTable thead tr');
    head.textContent = '';
    var labels = ['Name'].concat(country.employeeColumns.map(function (c) { return c[0]; }), ['Start', 'End', '']);
    labels.forEach(function (label) { head.appendChild(el('th', { text: label })); });

    var body = $('#employeeTable tbody');
    body.textContent = '';
    var ui = { money: money, today: todayIso() };
    var month = ui.today.slice(0, 7);
    data.employees.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).forEach(function (e) {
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
      var cells = [el('td', { text: e.name + (ended ? ' (left)' : '') })];
      country.employeeColumns.forEach(function (c) { cells.push(el('td', { text: c[1](e, ui) })); });
      cells.push(el('td', { text: e.startDate }), el('td', { text: e.endDate || '—' }),
        el('td', {}, [edit, document.createTextNode(' '), remove]));
      body.appendChild(el('tr', {}, cells));
    });
    if (!data.employees.length) {
      body.appendChild(el('tr', {}, [el('td', { class: 'empty', colspan: labels.length, text: 'No employees yet.' })]));
    }
  }

  /* ---------- views, country, backup, restore ---------- */

  function show(view) {
    document.querySelectorAll('nav button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.view === view);
    });
    $('#view-payroll').hidden = view !== 'payroll';
    $('#view-employees').hidden = view !== 'employees';
    if (view === 'payroll') openMonth(current.month);
    else renderEmployees();
  }

  function useCountry(code) {
    country = COUNTRIES[code];
    localStorage.setItem(COUNTRY_KEY, code);
    data = load();
    $('#country').value = code;
    document.title = 'Innovare Payroll — ' + country.name;
    document.querySelectorAll('#view-employees form').forEach(function (f) { f.hidden = true; });
    form = $(country.form);
    form.hidden = false;
    resetForm();

    var month = current ? current.month : todayIso().slice(0, 7);
    if (month < country.firstMonth) month = country.firstMonth;
    $('#month').min = country.firstMonth;
    $('#month').value = month;
    current = { month: month };
    show(data.employees.length ? 'payroll' : 'employees');
  }

  document.querySelectorAll('nav button').forEach(function (b) {
    b.addEventListener('click', function () { show(b.dataset.view); });
  });

  $('#country').addEventListener('change', function (ev) { useCountry(ev.target.value); });

  $('#backup').addEventListener('click', function () {
    var copy = Object.assign({ country: country.code }, data);
    var blob = new Blob([JSON.stringify(copy, null, 2)], { type: 'application/json' });
    PayrollExport.save(blob, 'payroll-backup-' + country.code.toLowerCase() + '-' + todayIso() + '.json');
  });

  $('#restore').addEventListener('click', function () { $('#restoreFile').click(); });

  $('#restoreFile').addEventListener('change', function (ev) {
    var file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    file.text().then(function (text) {
      var restored = JSON.parse(text);
      // Backups made before there was a country selector are Singapore ones.
      var code = restored.country || 'SG';
      if (!COUNTRIES[code] || !Array.isArray(restored.employees) || typeof restored.months !== 'object') {
        throw new Error('This is not a payroll backup file.');
      }
      if (!confirm('Replace all ' + COUNTRIES[code].name + ' data with the contents of ' + file.name + '?')) return;
      delete restored.country;
      localStorage.setItem(COUNTRIES[code].key, JSON.stringify(restored));
      useCountry(code);
    }).catch(function (e) { alert('Could not restore: ' + e.message); });
  });

  /* ---------- start ---------- */

  useCountry(country.code);
})();
