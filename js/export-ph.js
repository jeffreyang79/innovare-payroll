/*
 * Client-facing Excel file for the Philippines: a summary sheet and a pay item sheet.
 * Contributions, tax and management fee are plain values; sums and USD conversions are formulas.
 */
(function (root) {
  'use strict';

  var Calc = typeof module !== 'undefined' ? require('./calc.js') : root.Calc;
  var round2 = Calc.round2;

  var MONEY = '#,##0.00';
  var RATE = '0.000000##';
  var PURPLE = 'FF892B76';
  var GOLD = 'FFC69230';
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  // [header, width, number format]
  var SUMMARY = [
    ['Name', 28], ['Basic Pay (PHP)', 14, MONEY], ['Additional Taxable (PHP)', 14, MONEY],
    ['Additional Non-Taxable (PHP)', 14, MONEY], ['Total Gross Pay (PHP)', 15, MONEY], ['EE SSS (PHP)', 11, MONEY],
    ['EE PhilHealth (PHP)', 11, MONEY], ['EE Pag-IBIG (PHP)', 11, MONEY], ['Tax Withheld (PHP)', 13, MONEY],
    ['Net Pay (PHP)', 14, MONEY], ['ER SSS incl. EC (PHP)', 12, MONEY], ['ER PhilHealth (PHP)', 11, MONEY],
    ['ER Pag-IBIG (PHP)', 11, MONEY], ['FX Rate (USD per PHP)', 13, RATE], ['Gross Pay (USD)', 14, MONEY],
    ['ER Share (USD)', 12, MONEY], ['Mgt Fee (USD)', 12, MONEY], ['One-off Fee (USD)', 12, MONEY],
    ['Total Invoice (USD)', 16, MONEY], ['One-off Fee Description', 26]
  ];
  var DETAIL = [
    ['Name', 28], ['Item', 32], ['Taxable (PHP)', 15, MONEY], ['Non-Taxable (PHP)', 17, MONEY],
    ['Total (PHP)', 15, MONEY], ['FX Rate (USD per PHP)', 13, RATE], ['Amount (USD)', 14, MONEY]
  ];
  var FIRST_ROW = 4;
  var thin = { style: 'thin', color: { argb: 'FFE4D9E2' } };

  function monthName(month) {
    var p = month.split('-');
    return MONTHS[Number(p[1]) - 1] + ' ' + p[0];
  }

  function f(formula, result) { return { formula: formula, result: result }; }

  function addSheet(book, name, columns, title, logo) {
    var sheet = book.addWorksheet(name, {
      views: [{ state: 'frozen', xSplit: 1, ySplit: FIRST_ROW - 1 }],
      pageSetup: {
        paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
        margins: { left: 0.3, right: 0.3, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }
      }
    });
    columns.forEach(function (c, i) {
      sheet.getColumn(i + 1).width = c[1];
      if (c[2]) sheet.getColumn(i + 1).numFmt = c[2];
    });
    if (logo != null) {
      sheet.getRow(1).height = 62;
      sheet.addImage(logo, { tl: { col: 0, row: 0 }, ext: { width: 112, height: 78 } });
    }
    sheet.getCell('A2').value = title;
    sheet.getCell('A2').font = { bold: true, size: 14, color: { argb: PURPLE } };
    var header = sheet.getRow(FIRST_ROW - 1);
    header.height = 46;
    columns.forEach(function (c, i) {
      var cell = header.getCell(i + 1);
      cell.value = c[0];
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PURPLE } };
      cell.border = { bottom: { style: 'medium', color: { argb: GOLD } } };
      cell.alignment = { wrapText: true, vertical: 'middle', horizontal: c[2] ? 'center' : 'left' };
    });
    sheet.pageSetup.printTitlesRow = (FIRST_ROW - 1) + ':' + (FIRST_ROW - 1);
    return sheet;
  }

  function putRow(sheet, n, values) {
    var row = sheet.getRow(n);
    row.height = 18;
    values.forEach(function (value, i) {
      var cell = row.getCell(i + 1);
      cell.value = value;
      cell.border = { bottom: thin };
    });
  }

  /** columns: letters to sum, with their expected results. */
  function putTotals(sheet, n, width, columns, last) {
    var row = sheet.getRow(n);
    for (var i = 1; i <= width; i++) {
      var cell = row.getCell(i);
      var letter = String.fromCharCode(64 + i);
      if (i === 1) cell.value = 'Total';
      else if (columns[letter] != null) cell.value = f('SUM(' + letter + FIRST_ROW + ':' + letter + last + ')', round2(columns[letter]));
      cell.font = { bold: true };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5EBF3' } };
      cell.border = { top: { style: 'medium', color: { argb: PURPLE } }, bottom: { style: 'double', color: { argb: PURPLE } } };
    }
  }

  function build(ExcelJS, month, rows, logo) {
    var book = new ExcelJS.Workbook();
    book.calcProperties.fullCalcOnLoad = true;
    var image = logo ? book.addImage({ base64: logo, extension: 'png' }) : null;
    var summary = addSheet(book, monthName(month), SUMMARY, 'Philippines Payroll Summary — ' + monthName(month), image);
    var detail = addSheet(book, 'Pay items', DETAIL, 'Pay Items — ' + monthName(month), image);
    var sums = {}, detailSums = { C: 0, D: 0, E: 0, G: 0 };
    var d = FIRST_ROW; // next pay item row

    function add(letter, value) { sums[letter] = (sums[letter] || 0) + value; }

    rows.forEach(function (row, index) {
      var n = FIRST_ROW + index;
      var r = row.result;
      var first = d, basicCell = null;
      r.lines.forEach(function (line) {
        if (line.label === 'Basic pay' && !basicCell) basicCell = "'Pay items'!C" + d;
        putRow(detail, d, [row.employee.name, line.label, line.taxable, line.nonTaxable,
          f('ROUND(C' + d + '+D' + d + ',2)', line.total), row.fx,
          f('ROUND(E' + d + '*F' + d + ',2)', line.usd)]);
        detailSums.C += line.taxable;
        detailSums.D += line.nonTaxable;
        detailSums.E += line.total;
        detailSums.G += line.usd;
        d++;
      });

      function range(letter) { return "'Pay items'!" + letter + first + ':' + letter + (d - 1); }
      var any = d > first;

      putRow(summary, n, [
        row.employee.name,
        basicCell ? f(basicCell, r.basic) : r.basic,
        any ? f('ROUND(SUM(' + range('C') + ')-B' + n + ',2)', r.addTaxable) : 0,
        any ? f('SUM(' + range('D') + ')', r.addNonTaxable) : 0,
        f('ROUND(B' + n + '+C' + n + '+D' + n + ',2)', r.gross),
        r.eeSss, r.eePhic, r.eePag, r.tax,
        f('ROUND(E' + n + '-F' + n + '-G' + n + '-H' + n + '-I' + n + ',2)', r.netPay),
        r.erSss, r.erPhic, r.erPag, row.fx,
        any ? f('SUM(' + range('G') + ')', r.grossUsd) : 0,
        f('ROUND((K' + n + '+L' + n + '+M' + n + ')*N' + n + ',2)', r.erUsd),
        r.mgtFee, r.otherFee,
        f('ROUND(O' + n + '+P' + n + '+Q' + n + '+R' + n + ',2)', r.total),
        (row.other && row.other.label) || ''
      ]);

      ['basic', 'addTaxable', 'addNonTaxable', 'gross', 'eeSss', 'eePhic', 'eePag', 'tax', 'netPay', 'erSss', 'erPhic', 'erPag']
        .forEach(function (key, i) { add(String.fromCharCode(66 + i), r[key]); });
      ['grossUsd', 'erUsd', 'mgtFee', 'otherFee', 'total']
        .forEach(function (key, i) { add(String.fromCharCode(79 + i), r[key]); });
    });

    putTotals(summary, FIRST_ROW + rows.length, SUMMARY.length, sums, FIRST_ROW + rows.length - 1);
    if (d > FIRST_ROW) putTotals(detail, d, DETAIL.length, detailSums, d - 1);
    return book;
  }

  function download(month, rows) {
    return build(root.ExcelJS, month, rows, root.PayrollLogo).xlsx.writeBuffer().then(function (buffer) {
      root.PayrollExport.save(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
        'Payroll_PH_' + month + '.xlsx');
    });
  }

  var api = { build: build, download: download };

  if (typeof module !== 'undefined') module.exports = api;
  else root.PayrollExportPH = api;
})(this);
