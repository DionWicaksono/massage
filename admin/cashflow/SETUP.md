# Blissful Senja: cash flow admin setup

Page address: **https://blissfulsenja.com/admin/cashflow/**
It uses the same password as the invoice page and has links to switch between the two.

## 1. Upload (2 min)

Upload the `admin` folder from the zip into `public_html`, replacing the old one. It contains both `invoice` and `cashflow`.

Until Google is connected, the page runs in **test mode**: entries are saved in a private file on your server, not in your sheet.

## 2. Connect your Cash Flow sheet (5 min)

1. Open your **Blissful Senja - Cash Flow** Google Sheet.
2. Go to **Extensions → Apps Script**.
3. Delete what's in the editor. Paste in the whole of `admin/cashflow/google/Code.gs`, then save. No setup run is needed; the script creates nothing.
4. Click **Deploy → New deployment**.
   - Click the gear icon and choose **Web app**.
   - Set **Execute as:** Me.
   - Set **Who has access:** Anyone. The secret key keeps strangers out.
   - Click **Deploy**, allow the permissions, and copy the **Web app URL** (it ends in `/exec`).
5. Open the cash flow page and tap **Connect Google Sheet** in the yellow "Test mode" bar. Paste the URL and tap **Check & connect**. The page tests the connection with your sheet before saving, and tells you what's wrong if it fails, for example when access isn't set to "Anyone".
6. The page reloads. The yellow bar is gone and the **Tab** menu shows your sheet's tabs. To switch to a new deployment later, use **Change Google connection** under the Tab menu.

You don't need to edit `config.php`. If you ever do edit it and make a typo, the page shows which line to fix instead of going blank.

The script finds any tab that has the header row `Date | Order No | Description | Total Guest | Category | Payment method | Debet | Credit | Remarks`.

## One tab per month (automatic)

Your accounting month ends on the **25th**: the "December" month runs **26 Nov – 25 Dec**. Entries go to the tab for their date's accounting month, so 25 Nov → November, and 26 or 27 Nov → December. A tab counts as a month tab when its name contains the month, such as "November", "Desember 2026" or "Nov 26". If the name has no year, the year comes from its entries.

- **First entry of a new month** (for example dated 26 Nov or later): the page creates the new tab, for example **December 2026**. It's a copy of the latest month tab (header, formatting, TOTAL/BALANCE rows and your summary block on the right) with the entries emptied. Its first row, dated the first day of the month (26 Nov), is **"Balance brought forward from November"**, so the balance carries on.
- **Before saving:** the preview always shows which tab the entry goes to, and warns you when a new tab will be created.
- **Late entry for an older month without its own tab:** it goes into the next month's tab, the way your October entries are in the November tab now.
- **Order numbers** continue across tabs (#326, #327…).
- **Summary labels:** in the copied summary block, text you typed yourself (like "November Gross Revenue") is copied as it is, so rename it in the new tab. Formulas there work on the new tab's own figures.

The Overview groups entries the same way, and each month button shows its dates (for example "26 Oct – 25 Nov").

Settings at the top of `Code.gs`: `PERIOD_END_DAY` (25; use 0 for calendar months), `NEW_TAB_NAME` (the new tab name format) and `CARRY_BALANCE` (balance carry-over). After changing `Code.gs`, deploy a new version: Deploy → Manage deployments → Edit → New version.

**If you edit Code.gs later:** use Deploy → Manage deployments → Edit (pencil) → Version: *New version* → Deploy. This keeps the same URL.

## 3. Fix your totals once

Your November TOTAL row only adds up to row 235/236, so the latest orders are missing from TOTAL and BALANCE. Open **Overview** and tap **Fix totals**. It only extends the two SUM formulas on the TOTAL row; nothing else changes. After that, every new entry is included automatically.

## Daily use

- **Order:** pick the description chips (BM 90m, DT 60m, + bed…) or type, add the client name and guests, choose the payment method and enter the amount BS keeps (Debet). "Work it out from the client price" calculates Debet = client paid − therapist fee. By default it also adds the **HR admin fee** row (Rp25,000 × guests). Raise the count if you charge per treatment.
- **Expense:** ads, therapist fees, meetings, refunds… goes in Credit.
- **Other income:** capital, petty cash, collaborations… goes in Debet.
- The order number fills in by itself (the next number after the highest in the sheet). Type one to override it.
- The preview at the bottom shows the exact rows that will be added.
- **Fixing mistakes:** in Overview, tap any entry (use search to find older ones) to open it.
  - **Save changes** corrects any field. The old values are added to Remarks, e.g. "Edited 30 Nov 2026 (was Debet Rp185,000)".
  - **Void** (recommended for entries made by mistake) keeps the row, adds "VOID –" to the description, sets the amounts to 0 and saves the reason in Remarks.
  - **Delete row** removes it from the sheet completely.
  - For an order, Void and Delete can include its HR admin fee row (ticked by default).
  - If the row was changed in the sheet since the page loaded, nothing is touched and the page asks you to reload.
- **Overview:** totals per month (order revenue, HR admin fees, other expenses, other income, net) and the tab's balance, plus a searchable list of entries.
- **From a paid invoice:** on the invoice page, a paid booking has an **Add to cash flow** button. It opens this page filled in with the treatment, client, guests, payment method and amount (client paid − 50% therapist fee). Check it, then tap **Add to sheet**.

## Settings

In `admin/cashflow/config.php`: the HR admin fee per guest, payment methods, and expense or income categories.

## What the page changes in your sheet

- It adds rows under your last entry, in columns A–I, copying the formatting of the row above.
- It keeps the TOTAL row's SUM formulas covering every entry.
- It never changes existing entries or your summary block on the right (columns L–P). Edit or delete entries in the sheet as usual.
