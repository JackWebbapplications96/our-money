# Our Money

A simple household budget you can open on any phone or computer. Pick a month to see money in, money out and what's left over. Edit income, bills, spending money and one-offs (birthdays, Christmas) for the months they happen.

- **Hosting:** GitHub Pages (static files, free)
- **Storage and login:** the same Supabase project as Little Doses, so the same sign-in works

## What it does

- **Totals for the month:** money in, money out and left over.
- **Money in:** each income source. Tap an amount to change it for just that month, from that month on, or every month. Tap *Counted* to leave a source out of the totals (for example, app income you track but don't rely on).
- **Bills:** monthly bills grouped by category, each with a *Counted* switch.
- **Spending money:** your day-to-day allowance, also shown per week.
- **One-offs:** things that only happen in certain months, either every year or just once.
- **Left over each month:** a bar for each of the next 12 months, plus 12-month totals. Tap a bar to jump to that month.
- **Spending tab:** import your bank statements (PDF or CSV) to see what you actually spend. Transactions are sorted into categories automatically, and you can see spending by month against your spending money, by category, and by shop. Change a shop's category once and it's used everywhere. Every transaction is sorted into everyday spending, bills and regular payments, or not spending (transfers between your own accounts, credit card repayments, savings and money in), with the reason shown so you can check it. Transfers are spotted from your name on the statement and by matching money that leaves one imported account and arrives in another. Big one-off purchases over £2,000 are left out unless you include them, and you can leave out any single payment with one tap.
- **My salary:** works out take-home pay from your salary and pension, using 2026/27 tax rates for England, Wales and Northern Ireland.

Each signed-in person has their own private budget. Nobody else can read it, not even other accounts in the same Supabase project.

## One-time setup

1. In Supabase, open **SQL Editor → New query**, paste the contents of [`budget.sql`](budget.sql) and click **Run**.
2. For the Spending tab, run [`transactions.sql`](transactions.sql) the same way.
3. Turn on GitHub Pages for this repo: **Settings → Pages → Deploy from a branch → main / (root)**.
4. Open the site, sign in with your Little Doses email and password, then add it to your home screen. On iPhone use **Share → Add to Home Screen**, and in Chrome on Android use **⋮ → Add to Home screen**.

If there's no budget saved yet, the app offers to start a new one.

## Good to know

- Statements are read in your browser. The PDF itself is never uploaded; only the transactions are saved, and only you can see them.
- Halifax statements (PDF) and CSV exports from most UK banks are supported. Import each month in one format only, as the same transaction from a PDF and a CSV may not be recognised as a duplicate.
- Never commit your actual figures to this repo. It's public, and the code doesn't need them because the data lives in Supabase.
- Supabase pauses free projects after 7 days with no activity. If that happens, press **Restore** in the Supabase dashboard. No data is lost.
- The tax figures are estimates to help with planning. Check your payslip for the exact amounts.
