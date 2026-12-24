/* Philippines screen definitions: columns, employee form and the pay items window. */
(function (root) {
  'use strict';

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') node.textContent = attrs[k];
      else node.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { node.appendChild(c); });
    return node;
  }

  function numberInput(value, label, onChange) {
    var input = el('input', { type: 'number', step: '0.01', 'aria-label': label });
    input.value = value == null ? '' : value;
    input.addEventListener('change', function () {
      var text = input.value.trim();
      onChange(text === '' || !isFinite(Number(text)) ? null : Calc.round2(Number(text)));
    });
    return input;
  }

  function textInput(value, placeholder, onChange) {
    var input = el('input', { type: 'text', placeholder: placeholder, 'aria-label': placeholder });
    input.value = value || '';
    input.addEventListener('change', function () { onChange(input.value.trim()); });
    return input;
  }

  /** The window listing one employee's pay items. `changed` recalculates and saves the row. */
  function openItems(row, month, history, changed) {
    var dialog = document.querySelector('#itemsDialog');
    var body = dialog.querySelector('.dialog-body');
    row.items = row.items || [];
    row.other = row.other || { label: '', amount: null };
    dialog.querySelector('h2').textContent = 'Pay items: ' + row.employee.name + ' (' + month + ')';

    function draw() {
      body.textContent = '';

      body.appendChild(el('h3', { text: 'Fixed allowances (PHP)' }));
      [['wfh', 'WFH allowance'], ['rice', 'Rice subsidy']].forEach(function (a) {
        var input = numberInput(row.result[a[0]], a[1], function (value) {
          if (value == null || value < 0) delete row.overrides[a[0]];
          else row.overrides[a[0]] = value;
          changed();
          draw();
        });
        if (row.overrides[a[0]] != null) input.className = 'overridden';
        body.appendChild(el('div', { class: 'item' }, [el('span', { text: a[1] }), input]));
      });
      body.appendChild(el('p', { class: 'hint', text: 'Clear a box to go back to the amount in the employee setup.' }));

      body.appendChild(el('h3', { text: 'This month (PHP)' }));
      row.items.forEach(function (item, index) {
        var type = CalcPH.ITEM_TYPES[item.type];
        var children = [
          textInput(item.label, type.label, function (v) { item.label = v; changed(); }),
          numberInput(item.amount, type.label + ' amount', function (v) { item.amount = v || 0; changed(); })
        ];
        if (item.type === 'other') {
          var box = el('input', { type: 'checkbox' });
          box.checked = item.taxable !== false;
          box.addEventListener('change', function () { item.taxable = box.checked; changed(); });
          children.push(el('label', {}, [box, document.createTextNode(' Taxable')]));
        }
        var remove = el('button', { type: 'button', text: 'Remove' });
        remove.addEventListener('click', function () { row.items.splice(index, 1); changed(); draw(); });
        children.push(remove);
        body.appendChild(el('div', { class: 'item' }, children));
      });

      var select = el('select', { 'aria-label': 'Item type' }, Object.keys(CalcPH.ITEM_TYPES).map(function (key) {
        return el('option', { value: key, text: CalcPH.ITEM_TYPES[key].label });
      }));
      var add = el('button', { type: 'button', text: 'Add item' });
      add.addEventListener('click', function () {
        var item = { type: select.value, label: '', amount: 0 };
        if (item.type === 'thirteenth') item.amount = CalcPH.thirteenthMonth(row, month, history);
        if (item.type === 'other') item.taxable = true;
        row.items.push(item);
        changed();
        draw();
      });
      body.appendChild(el('div', { class: 'item' }, [select, add]));
      body.appendChild(el('p', { class: 'hint', text: 'Expense claims are non-taxable and carry no management fee. 13th month is filled in from the year’s basic pay; type over it if needed.' }));

      body.appendChild(el('h3', { text: 'One-off fee on the invoice (USD)' }));
      body.appendChild(el('div', { class: 'item' }, [
        textInput(row.other.label, 'Description', function (v) { row.other.label = v; changed(); }),
        numberInput(row.other.amount, 'One-off fee amount', function (v) { row.other.amount = v; changed(); })
      ]));
    }

    draw();
    dialog.showModal();
  }

  function syncForm(form) {
    var fixed = form.elements.feeType.value === 'fixed';
    form.querySelectorAll('.fee-pct').forEach(function (n) { n.hidden = fixed; });
    form.querySelectorAll('.fee-fixed').forEach(function (n) { n.hidden = !fixed; });
    form.elements.feePct.required = !fixed;
    form.elements.feeFixed.required = fixed;
  }

  var NUMBERS = ['payRate', 'wfh', 'rice', 'feePct', 'feeMin', 'feeCap', 'feeFixed'];
  var OPENING = { openingThrough: 'through', openingBasic: 'basic', openingThirteenth: 'thirteenth', openingBonus: 'bonus' };

  root.CountryPH = {
    code: 'PH',
    name: 'Philippines',
    key: 'payroll-ph-v1',
    firstMonth: RulesPH.firstMonth,
    overridable: CalcPH.OVERRIDABLE,
    columns: [
      ['basic', 'Basic Pay\n(PHP)'], ['addTaxable', 'Additional\nTaxable'], ['addNonTaxable', 'Additional\nNon-Taxable'],
      ['gross', 'Total Gross\n(PHP)'], ['eeSss', 'EE SSS'], ['eePhic', 'EE Phil-\nHealth'], ['eePag', 'EE Pag-\nIBIG'],
      ['tax', 'Tax\nWithheld'], ['netPay', 'Net Pay\n(PHP)'], ['erSss', 'ER SSS\n(incl. EC)'], ['erPhic', 'ER Phil-\nHealth'],
      ['erPag', 'ER Pag-\nIBIG'], ['fx', 'FX Rate\n(USD per PHP)'], ['grossUsd', 'Gross Pay\n(USD)'], ['erUsd', 'ER Share\n(USD)'],
      ['mgtFee', 'Mgt Fee\n(USD)'], ['otherFee', 'One-off Fee\n(USD)'], ['total', 'Total Invoice\n(USD)']
    ],
    form: '#formPh',
    // Recalculated on opening, because earlier months change the yearly non-taxable limit.
    recomputeSaved: true,

    compute: function (row, month, history) {
      return CalcPH.computeRow(RulesPH, row, month, history);
    },

    notes: function (row, month) {
      var days = Calc.workingDays(row.employee, month);
      return days.worked < days.total ? ['Pro-rated: ' + days.worked + ' weekdays × 12 ÷ 261'] : [];
    },

    rowButton: function (row, month, history, changed) {
      var count = (row.items || []).length;
      var button = el('button', { type: 'button', class: 'items', text: 'Pay items' + (count ? ' (' + count + ')' : '') });
      button.addEventListener('click', function () { openItems(row, month, history, changed); });
      return button;
    },

    syncForm: syncForm,

    readForm: function (form) {
      var f = form.elements;
      var employee = {
        name: f.name.value.trim(),
        feeType: f.feeType.value,
        startDate: f.startDate.value,
        endDate: f.endDate.value,
        opening: {}
      };
      NUMBERS.forEach(function (k) { employee[k] = Number(f[k].value) || 0; });
      Object.keys(OPENING).forEach(function (k) {
        employee.opening[OPENING[k]] = k === 'openingThrough' ? f[k].value : Number(f[k].value) || 0;
      });
      return employee;
    },

    fillForm: function (form, employee) {
      ['name', 'feeType', 'startDate', 'endDate'].concat(NUMBERS).forEach(function (k) {
        form.elements[k].value = employee[k];
      });
      Object.keys(OPENING).forEach(function (k) {
        var value = (employee.opening || {})[OPENING[k]];
        form.elements[k].value = value || '';
      });
    },

    employeeColumns: [
      ['Basic (PHP)', function (e, ui) { return ui.money(e.payRate); }],
      ['WFH (PHP)', function (e, ui) { return ui.money(e.wfh); }],
      ['Rice (PHP)', function (e, ui) { return ui.money(e.rice); }],
      ['Management fee', function (e, ui) {
        if (e.feeType === 'fixed') return 'USD ' + ui.money(e.feeFixed) + ' a month';
        return e.feePct + '%' + (e.feeMin ? ', min USD ' + ui.money(e.feeMin) : '') + (e.feeCap ? ', cap USD ' + ui.money(e.feeCap) : '');
      }]
    ],

    exportFile: function (month, rows) { return PayrollExportPH.download(month, rows); }
  };
})(this);
