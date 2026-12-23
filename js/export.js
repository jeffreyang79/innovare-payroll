/*
 * Client-facing Excel file. CPF, SHG and SDL are plain values; Net Pay, USD
 * conversions and totals are live formulas. No DOB, nationality or PR date.
 */
(function (root) {
  'use strict';

  var SGD = '#,##0.00';
  var PURPLE = 'FF892B76'; // Innovare brand colours
  var GOLD = 'FFC69230';
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  // [header, width, number format]
  var COLUMNS = [
    ['Name', 28],
    ['Gross Pay (SGD)', 14, SGD],
    ['EE CPF (SGD)', 12, SGD],
    ['SHG (SGD)', 11, SGD],
    ['Net Pay (SGD)', 14, SGD],
    ['ER CPF (SGD)', 12, SGD],
    ['SDL (SGD)', 11, SGD],
    ['FX Rate (SGD per USD)', 13, '0.0000##'],
    ['Gross Pay (USD)', 14, SGD],
    ['ER CPF (USD)', 12, SGD],
    ['SDL (USD)', 11, SGD],
    ['Mgt Fee (USD)', 12, SGD],
    ['WICA (USD)', 11, SGD],
    ['Total Invoice (USD)', 16, SGD]
  ];
  var FIRST_ROW = 4;

  function monthName(month) {
    var p = month.split('-');
    return MONTHS[Number(p[1]) - 1] + ' ' + p[0];
  }

  function build(ExcelJS, month, rows, logo) {
    var book = new ExcelJS.Workbook();
    // Make Excel compute the formulas on opening (ExcelJS does not store zero results).
    book.calcProperties.fullCalcOnLoad = true;
    var sheet = book.addWorksheet(monthName(month), {
      views: [{ state: 'frozen', xSplit: 1, ySplit: FIRST_ROW - 1 }],
      pageSetup: {
        paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
        margins: { left: 0.3, right: 0.3, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }
      }
    });
    var thin = { style: 'thin', color: { argb: 'FFE4D9E2' } };

    COLUMNS.forEach(function (c, i) {
      sheet.getColumn(i + 1).width = c[1];
      if (c[2]) sheet.getColumn(i + 1).numFmt = c[2];
    });

    if (logo) {
      sheet.getRow(1).height = 62;
      sheet.addImage(book.addImage({ base64: logo, extension: 'png' }), { tl: { col: 0, row: 0 }, ext: { width: 112, height: 78 } });
    }
    sheet.getCell('A2').value = 'Singapore Payroll Summary — ' + monthName(month);
    sheet.getCell('A2').font = { bold: true, size: 14, color: { argb: PURPLE } };

    var header = sheet.getRow(FIRST_ROW - 1);
    // A gold rule under the header, as in the logo's tagline.
    header.height = 32;
    COLUMNS.forEach(function (c, i) {
      var cell = header.getCell(i + 1);
      cell.value = c[0];
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PURPLE } };
      cell.border = { bottom: { style: 'medium', color: { argb: GOLD } } };
      cell.alignment = { wrapText: true, vertical: 'middle', horizontal: i ? 'center' : 'left' };
    });

    rows.forEach(function (row, index) {
      var n = FIRST_ROW + index;
      var r = row.result;
      function f(formula, result) { return { formula: formula, result: result }; }
      var values = [
        row.employee.name,
        r.gross, r.eeCpf, r.shg,
        f('ROUND(B' + n + '-C' + n + '-D' + n + ',2)', r.netPay),
        r.erCpf, r.sdl, row.fx,
        f('ROUND(B' + n + '/H' + n + ',2)', r.grossUsd),
        f('ROUND(F' + n + '/H' + n + ',2)', r.erCpfUsd),
        f('ROUND(G' + n + '/H' + n + ',2)', r.sdlUsd),
        r.mgtFee,
        f('ROUND(I' + n + '*' + row.employee.wicaRate + '/100,2)', r.wica),
        f('ROUND(I' + n + '+J' + n + '+K' + n + '+L' + n + '+M' + n + ',2)', r.total)
      ];
      var excelRow = sheet.getRow(n);
      excelRow.height = 18;
      values.forEach(function (value, i) {
        var cell = excelRow.getCell(i + 1);
        cell.value = value;
        cell.border = { bottom: thin };
      });
    });

    var last = FIRST_ROW + rows.length - 1;
    var totals = sheet.getRow(last + 1);
    var keys = [null, 'gross', 'eeCpf', 'shg', 'netPay', 'erCpf', 'sdl', null, 'grossUsd', 'erCpfUsd', 'sdlUsd', 'mgtFee', 'wica', 'total'];
    keys.forEach(function (key, i) {
      var cell = totals.getCell(i + 1);
      if (key) {
        var letter = String.fromCharCode(65 + i);
        var sum = rows.reduce(function (a, row) { return a + row.result[key]; }, 0);
        cell.value = { formula: 'SUM(' + letter + FIRST_ROW + ':' + letter + last + ')', result: Math.round(sum * 100) / 100 };
      } else if (i === 0) {
        cell.value = 'Total';
      }
      cell.font = { bold: true };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5EBF3' } };
      cell.border = { top: { style: 'medium', color: { argb: PURPLE } }, bottom: { style: 'double', color: { argb: PURPLE } } };
    });

    sheet.pageSetup.printTitlesRow = (FIRST_ROW - 1) + ':' + (FIRST_ROW - 1);
    return book;
  }

  function save(blob, filename) {
    var link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
  }

  function download(month, rows) {
    return build(root.ExcelJS, month, rows, root.PayrollLogo).xlsx.writeBuffer().then(function (buffer) {
      save(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
        'Payroll_SG_' + month + '.xlsx');
    });
  }

  var api = { build: build, download: download, save: save };

  if (typeof module !== 'undefined') module.exports = api;
  else root.PayrollExport = api;
})(this);
