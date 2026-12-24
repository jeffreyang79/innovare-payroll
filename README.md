# Payroll — Singapore and Philippines

Double-click `index.html` to open it (Edge or Chrome). Nothing is installed and nothing is sent to a server.
Pick the country next to the title. Each country keeps its own employees and months.

## Monthly run

1. **Employees** tab: add new joiners, and set an **End date** for leavers.
2. **Payroll run** tab: pick the month, check the figures and enter each FX rate.
   - Singapore: SGD per 1 USD.
   - Philippines: USD per 1 PHP. Add overtime, claims, bonuses and 13th month under **Pay items**.
3. **Export to Excel**.
4. **Backup**, and keep the file somewhere safe. A backup holds one country, so do it for each.

## Your data

- It is saved inside the browser you use, on this computer. Clearing browsing data deletes it, so keep backups.
- Use the same browser each time.
- Backup files contain personal data (names, dates of birth, pay). Handle them under PDPA and the Philippine Data Privacy Act. A folder synced to OneDrive is stored in the cloud.

## Philippines rules

- A partial month pays monthly rate x 12 / 261 x weekdays employed, capped at the monthly rate. Fixed allowances follow the same rule.
- SSS, PhilHealth and Pag-IBIG are based on basic pay.
- Rice subsidy is non-taxable up to PHP 2,500 a month. 13th month and bonuses are non-taxable up to PHP 90,000 a year.
- The management fee (percentage with minimum and cap, or fixed) excludes employer contributions, expense claims and one-off fees.
- 13th month is suggested from the year's basic pay. For pay made before you started using the app, fill in "Paid earlier this year" in the employee setup.
- Open and save months in order: the 13th month and the PHP 90,000 limit read the earlier saved months.

## Not covered

- Singapore: Additional Wages (bonus, AWS) and the CPF annual ceiling; full-rate CPF applications for first and second year PRs (type over the CPF figures); SDL is shown per employee to 2 decimals.
- Philippines: year-end tax annualisation, loan and absence deductions, overtime or night differential calculated from hours (type the amounts).
- Months before January 2026.

## Updating rates

Rates live in `js/rules-sg.js` and `js/rules-ph.js`. After editing, run `node --test` in this folder.
