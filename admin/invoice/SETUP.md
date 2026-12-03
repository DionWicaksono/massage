# Blissful Senja: invoice admin setup

Page address: **https://blissfulsenja.com/admin/invoice/**

## 1. Upload (5 min)

1. In your hosting File Manager, open `public_html`.
2. Upload the `admin` folder from the zip, so you end up with `public_html/admin/invoice/index.php`.
3. Open https://blissfulsenja.com/admin/invoice/ and sign in with the temporary password **senja-mhjk-3583**.

The page now works in **test mode**: bookings are saved in a private file on your server. You can try everything before Google is connected.

## 2. Your details

Bank details (BCA, Amelia Christanti, 8035049572, SWIFT CENAIDJA) and your QRIS code are already in. The only thing left is your own password: tap **Settings** in the top bar and use **Change password**. It works for both the invoice and cash flow pages, and uploading a new version of the files keeps it. If you ever forget it, delete `admin/invoice/data/settings.json` in File Manager; the temporary password works again, and you'll need to reconnect Google.

To replace the QRIS code later, upload the new image as `admin/invoice/assets/qris.png`. Crop it to just the square code with a little white border.

**Prices** are in `admin/invoice/pricing.js`. They are copied from your Price List page. Update that file whenever your prices change.

## 3. Connect the Google Sheet (10 min)

1. Go to sheets.google.com and create a blank spreadsheet called **Blissful Senja Bookings**.
2. Open **Extensions → Apps Script**.
3. Delete what's in the editor. Paste in the whole of `admin/invoice/google/Code.gs` from the zip, then save.
4. In the function dropdown at the top, choose **setup** and click **Run**.
   - Allow the permissions it asks for: Advanced → Go to project → Allow.
   - This creates the **Bookings** tab and the backup **Google Form**, which saves its responses into a new tab in the same sheet.
5. Click **Deploy → New deployment**.
   - Click the gear icon and choose **Web app**.
   - Set **Execute as:** Me.
   - Set **Who has access:** Anyone. The secret key keeps strangers out.
   - Click **Deploy** and copy the **Web app URL**. It ends in `/exec`.
6. On the invoice page, tap **Settings** (or **Connect Google Sheet** in the yellow bar), paste the URL and tap **Check & connect**. The page tests the connection before saving, and the setting survives future uploads.
7. Reload the admin page. The yellow "Test mode" bar disappears, and new bookings now go to the Sheet.

Bookings created in test mode stay in the test file. Re-enter any you want to keep.

**If you edit Code.gs later:** use Deploy → Manage deployments → Edit (pencil) → Version: *New version* → Deploy. This keeps the same URL.

## Daily use

- **New booking:** fill in the form. The price fills in automatically, and the night surcharge fills in by itself for massages starting at 22:00 or later. The booking time is recorded when you save.
- **Groups and families:** set the number of persons and therapists. Add one treatment line per treatment, each with a quantity (for example 3 × Balinese 90 min plus 1 × Family Ritual). Massage tables and the night surcharge have their own quantities. The night surcharge (IDR 50.000) fills in automatically for massages starting at 22:00 or later, 1 per person having a massage. Nails, braiding and facials don't get it. You can change the number if needed.
- **Therapist info:** tap it on any booking to get a short text for the freelancer: treatment, location and map link, time, number of therapists and gender, and "Client pay …, Therapist's Fee …". Tap **Copy text** or **Send via WhatsApp**. The fee is 50% of the treatment price; change `therapistFeePercent` in `pricing.js` if that changes.
- **Confirm:** once confirmed, the **Invoice** button appears.
- **Invoice:** on a phone, **Share PDF** opens the share menu, so you can pick WhatsApp and then the client. **WhatsApp message** opens a chat with the client, pre-filled with the payment details.
- **Mark paid:** choose Cash, Transfer or QRIS. For cash, type the name of the therapist who received it. The invoice then shows a PAID stamp with the method, the name and the time.
- Every change is saved to the **Bookings** tab and also copied to the backup Form.

## Security notes

- `config.php`, `lib.php`, `google/` and `data/` are blocked from the web by `.htaccess`.
- The page tells search engines not to index it. Don't add it to robots.txt or the sitemap, because those files are public.
- Changing `ADMIN_PASSWORD` signs out every device.
