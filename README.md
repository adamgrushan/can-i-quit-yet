# Can I (We) Quit Yet?

A private retirement planner that runs in your web browser. Enter your accounts,
income, home, loans and spending, and see year by year:

- **Where your money comes from**: salary, Social Security, pensions, required
  withdrawals (RMDs) and withdrawals from savings, as stacked bars, with your
  planned spending as a line and taxes below zero.
- **Your net worth**: investments, plus your home and other assets, minus debt,
  on a second chart that lines up year for year with the first.

Everything stays on your computer. Nothing is uploaded or sent anywhere.

## Using it (no setup needed)

1. Download **[Can-I-Quit-Yet.html](Can-I-Quit-Yet.html)** (on GitHub, open the
   file and click the download button).
2. Double-click it. It opens in your web browser.
3. Change any number on the left; the charts update right away.
4. Press **Calculate** for the answer: YES! or NOT YET. Change a number and it
   asks again.

Your numbers are saved in that browser automatically. Use **Save to file** to
keep a copy or move it to another computer, and **Open file** to load it back.

On a phone the page is laid out for a small screen. The numbers and one chart
at a time come first: drag across the chart to pick a year. Your inputs are a
list under it; tap a row (People, Spending, Accounts and so on) to change it.
Save, Open, Load example and Start blank are under **Menu**. Scenarios are on
the larger screen only.

## How the projection works

The projection starts on January 1 of this year if you open it by June 30, or
January 1 of next year if you open it from July 1 on. The balances you enter
are that January 1's starting point. Each year, the plan:

1. Adds up income: salaries (until retirement), Social Security (from the start
   age you choose, rising with inflation), pensions and other income, and RMDs
   from pre-tax accounts (from age 73 or 75, depending on birth year).
2. Pays living expenses, loan payments, account contributions and taxes.
3. Covers any gap by withdrawing from cash, then taxable, then pre-tax, then
   Roth accounts. Taxes are re-solved because withdrawals are taxed too.
4. Reinvests anything left over in a taxable account.
5. Grows each account by its stock/bond mix, and each asset and loan by its rate.

Roth conversions move money from a person's pre-tax accounts to their Roth
after any RMD, and are taxed as income that year. Each one is either a fixed
amount every year or rises with inflation.

Taxes are estimates: 2026 federal brackets and standard deduction (indexed to
inflation), Social Security taxation, long-term capital gains, payroll tax, the
10% early-withdrawal penalty, and a flat state rate. When one spouse passes,
the survivor keeps the larger Social Security benefit and files as single.

**Limits.** Every year earns the average return (no market swings). It doesn't
model Medicare premiums or IRMAA, itemized deductions, or the temporary
2025–2028 senior deduction. It's a planning aid, not financial advice.

## Developing

Requires Node 20+.

```bash
npm install
npm run dev      # local dev server at http://localhost:5173
npm test         # engine unit tests
npm run build    # writes the single-file app to Can-I-Quit-Yet.html
```

The build inlines all code and styles into one HTML file, so it opens from disk
without a server. Commit the rebuilt `Can-I-Quit-Yet.html` after changes so the
download link stays current.

Code layout:

- `src/engine/`: the projection (`project.ts`), taxes (`tax.ts`), RMDs (`rmd.ts`),
  example data and tests. No UI code.
- `src/components/`: the left-rail inputs, summary tiles and table view.
- `src/charts/`: the linked income and net worth charts (SVG, d3-scale/d3-shape).
- `src/mobile/`: the phone layout (900px wide and under), a separate page built
  from the same parts. The desktop page doesn't use it.
