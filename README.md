# Payroll — Singapore

Double-click `index.html` to open it (Edge or Chrome). Nothing is installed and nothing is sent to a server.

## Monthly run

1. **Employees** tab: add new joiners, and set an **End date** for leavers.
2. **Payroll run** tab: pick the month, check Gross, enter each FX rate (SGD per 1 USD).
3. **Export to Excel**.
4. **Backup**, and keep the file somewhere safe.

## Your data

- It is saved inside the browser you use, on this computer. Clearing browsing data deletes it, so keep backups.
- Use the same browser each time.
- Backup files contain personal data (names, dates of birth, pay). Handle them under PDPA. A folder synced to OneDrive is stored in the cloud.

## Not covered

- Additional Wages (bonus, AWS) and the CPF annual ceiling.
- Full-rate CPF applications for first and second year PRs (type over the CPF figures).
- SDL is shown per employee to 2 decimals. CPF Board rounds the company total down to the dollar.
- Months before January 2026.

## Updating rates

Rates live in `js/rules-sg.js`. After editing, run `node --test` in this folder.
