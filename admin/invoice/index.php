<?php
define('BS_ADMIN', true);
try {
    require __DIR__ . '/lib.php';
} catch (ParseError $e) {
    http_response_code(500);
    $msg = 'There is a typo in admin/invoice/' . basename($e->getFile()) . ' on line ' . $e->getLine()
         . ' (often a missing or extra quote mark). Fix that line, or upload the original file again from the zip.';
    echo '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">'
       . '<body style="font:16px/1.5 system-ui,sans-serif;background:#F2F6EF;color:#213721;padding:24px;max-width:640px;margin:auto">'
       . '<h1 style="font-weight:600;font-size:22px">The invoice page can’t start</h1><p>' . htmlspecialchars($msg) . '</p></body>';
    exit;
}
header('Cache-Control: no-store');

$error = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (isset($_POST['logout'])) {
        log_out();
        header('Location: ./'); exit;
    }
    $pw = (string)($_POST['password'] ?? '');
    if (password_ok($pw)) {
        log_in();
        header('Location: ./'); exit;
    }
    sleep(2); // slow down guessing
    $error = 'That password is not right.';
}

$loggedIn = is_logged_in();
$v = fn(string $f) => $f . '?v=' . @filemtime(__DIR__ . '/' . $f);
$h = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
?><!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow, noarchive">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#213721">
<title>Invoices · Blissful Senja Admin</title>
<link rel="icon" href="/assets/logo/favicon.ico">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500&family=Manrope:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="<?= $v('app.css') ?>">
</head>
<body>
<?php if (!$loggedIn): ?>
  <main class="login">
    <form method="post" class="login-card" autocomplete="on">
      <img src="/assets/logo/logo-mark.webp" alt="" width="64" height="56">
      <h1>Admin</h1>
      <p class="muted">Bookings &amp; invoices</p>
      <label class="field">
        <span>Password</span>
        <input type="password" name="password" required autofocus autocomplete="current-password">
      </label>
      <?php if ($error): ?><p class="form-error"><?= $h($error) ?></p><?php endif; ?>
      <button class="btn btn-primary btn-block" type="submit">Sign in</button>
    </form>
  </main>
<?php else: ?>
  <header class="topbar">
    <div class="brand">
      <img src="/assets/logo/logo-mark.webp" alt="" width="36" height="31">
      <span>Invoices</span>
    </div>
    <nav class="admin-nav">
      <a href="./" aria-current="page">Invoices</a>
      <a href="../cashflow/">Cash flow</a>
      <button class="link-btn nav-settings" data-open-settings>Settings</button>
      <form method="post"><button class="link-btn" name="logout" value="1">Sign out</button></form>
    </nav>
  </header>

  <?php if (script_url() === ''): ?>
    <div class="banner">Test mode: bookings are saved on the server only, not in your Google Sheet. <button class="link-btn banner-btn" data-open-settings>Connect Google Sheet</button></div>
  <?php endif; ?>

  <nav class="tabs" role="tablist">
    <button class="tab is-active" data-tab="list" role="tab">Bookings</button>
    <button class="tab" data-tab="form" role="tab" id="tab-form">New booking</button>
  </nav>

  <!-- ============ Bookings list ============ -->
  <section id="view-list" class="view">
    <div class="toolbar">
      <input type="search" id="search" placeholder="Search name, invoice, WhatsApp…" autocomplete="off">
      <div class="chips" id="filters">
        <button class="chip is-active" data-filter="open">Open</button>
        <button class="chip" data-filter="pending">Pending</button>
        <button class="chip" data-filter="confirmed">Confirmed</button>
        <button class="chip" data-filter="paid">Paid</button>
        <button class="chip" data-filter="cancelled">Cancelled</button>
        <button class="chip" data-filter="all">All</button>
      </div>
    </div>
    <div id="list" class="list" aria-live="polite"><p class="empty">Loading…</p></div>
  </section>

  <!-- ============ New / edit booking ============ -->
  <section id="view-form" class="view" hidden>
    <form id="booking-form" novalidate>
      <div class="form-head">
        <h2 id="form-title">New booking</h2>
        <p class="muted" id="form-sub">Booking time is recorded automatically when you save.</p>
      </div>

      <fieldset>
        <legend>Client</legend>
        <label class="field"><span>Full name *</span><input name="name" required autocomplete="off"></label>
        <label class="field"><span>WhatsApp number</span><input name="whatsapp" type="tel" inputmode="tel" placeholder="+62 812 3456 7890" autocomplete="off"></label>
        <label class="field"><span>Email <em>(optional)</em></span><input name="email" type="email" autocomplete="off"></label>
      </fieldset>

      <fieldset>
        <legend>Where they are staying</legend>
        <label class="field"><span>Address</span><textarea name="address" rows="2" placeholder="Villa name, street, area"></textarea></label>
        <label class="field"><span>Google Maps link</span><input name="mapsLink" type="url" inputmode="url" placeholder="https://maps.app.goo.gl/…" autocomplete="off"></label>
      </fieldset>

      <fieldset>
        <legend>Guests &amp; treatments</legend>
        <div class="row-2">
          <div class="field"><span>Persons</span>
            <div class="stepper" data-for="persons"><button type="button" data-step="-1" aria-label="Fewer">−</button><input name="persons" id="persons" inputmode="numeric" value="1"><button type="button" data-step="1" aria-label="More">+</button></div>
          </div>
          <div class="field"><span>Therapists</span>
            <div class="stepper" data-for="therapists"><button type="button" data-step="-1" aria-label="Fewer">−</button><input name="therapists" id="therapists" inputmode="numeric" value="1"><button type="button" data-step="1" aria-label="More">+</button></div>
          </div>
        </div>

        <div id="items" class="items"></div>
        <button type="button" class="btn btn-ghost btn-sm add-item" id="add-item">+ Add another treatment</button>
        <p class="hint">For a group: one line per treatment, with the number of persons or packages.</p>

        <label class="field"><span>Therapist preference</span>
          <select name="therapistGender">
            <option value="">—</option>
            <option>Female therapist</option>
            <option>Male therapist</option>
            <option>No preference</option>
            <option>Mixed (see notes)</option>
          </select>
        </label>
      </fieldset>

      <fieldset>
        <legend>Session</legend>
        <div class="row-2">
          <label class="field"><span>Date</span><input name="sessionDate" id="sessionDate" type="date"></label>
          <label class="field"><span>Time</span><input name="sessionTime" id="sessionTime" type="time"></label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Price</legend>
        <div class="sub-line"><span>Treatments</span><strong id="itemsTotal">IDR 0</strong></div>

        <div class="qty-line">
          <span>Massage table <b id="tableAmt"></b></span>
          <div class="stepper"><button type="button" data-step="-1" aria-label="Fewer">−</button><input name="tableQty" id="tableQty" inputmode="numeric" value="0"><button type="button" data-step="1" aria-label="More">+</button></div>
        </div>
        <div class="qty-line">
          <span>Night surcharge, from 22:00 <b id="nightAmt"></b><small id="night-hint"></small></span>
          <div class="stepper"><button type="button" data-step="-1" aria-label="Fewer">−</button><input name="nightQty" id="nightQty" inputmode="numeric" value="0"><button type="button" data-step="1" aria-label="More">+</button></div>
        </div>

        <details class="more" id="more-price">
          <summary>Extra item or discount</summary>
          <div class="row-2">
            <label class="field"><span>Extra item</span><input name="extraLabel" placeholder="e.g. Extra therapist"></label>
            <label class="field"><span>Amount (IDR)</span><input name="extraAmount" inputmode="numeric" class="money"></label>
          </div>
          <div class="row-2">
            <label class="field"><span>Discount code</span><input name="discountCode" autocomplete="off"></label>
            <label class="field"><span>Discount (IDR)</span><input name="discountAmount" inputmode="numeric" class="money"></label>
          </div>
        </details>

        <div class="total-line"><span>Total</span><strong id="total">IDR 0</strong></div>
      </fieldset>

      <fieldset>
        <legend>Notes</legend>
        <label class="field"><textarea name="notes" rows="3" placeholder="Allergies, focus areas, access instructions…"></textarea></label>
      </fieldset>

      <p class="form-error" id="form-error" hidden></p>
      <div class="form-actions">
        <button type="button" class="btn btn-ghost" id="form-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary" id="form-save">Save booking</button>
      </div>
    </form>
  </section>

  <!-- ============ Dialogs ============ -->
  <dialog id="paid-dialog" class="sheet">
    <form method="dialog" id="paid-form">
      <h3>Mark as paid</h3>
      <p class="muted" id="paid-sub"></p>
      <div class="seg" id="pay-method">
        <label><input type="radio" name="method" value="Cash" checked><span>Cash</span></label>
        <label><input type="radio" name="method" value="Bank transfer"><span>Transfer</span></label>
        <label><input type="radio" name="method" value="QRIS"><span>QRIS</span></label>
      </div>
      <label class="field" id="received-field"><span>Received by (therapist) *</span>
        <input name="receivedBy" list="therapists" autocomplete="off" placeholder="Therapist name">
        <datalist id="therapists"></datalist>
      </label>
      <label class="field"><span>Paid at</span><input name="paidAt" type="datetime-local"></label>
      <p class="form-error" id="paid-error" hidden></p>
      <div class="form-actions">
        <button value="cancel" class="btn btn-ghost" formnovalidate>Cancel</button>
        <button value="ok" class="btn btn-primary" id="paid-save">Mark paid</button>
      </div>
    </form>
  </dialog>

  <dialog id="brief-dialog" class="sheet">
    <div class="inv-head">
      <h3>Therapist info</h3>
      <button class="link-btn" id="brief-close" aria-label="Close">Close</button>
    </div>
    <p class="muted" id="brief-sub"></p>
    <textarea id="brief-text" class="brief-text" rows="9" spellcheck="false"></textarea>
    <div class="inv-actions">
      <button class="btn btn-primary" id="brief-copy">Copy text</button>
      <a class="btn btn-ghost" id="brief-wa" target="_blank" rel="noopener">Send via WhatsApp</a>
    </div>
    <p class="hint center">You can edit the text before copying.</p>
  </dialog>

  <dialog id="invoice-dialog" class="sheet">
    <div class="inv-head">
      <h3 id="inv-title">Invoice</h3>
      <button class="link-btn" id="inv-close" aria-label="Close">Close</button>
    </div>
    <div class="inv-preview" id="inv-preview"><p class="empty">Preparing PDF…</p></div>
    <div class="inv-actions">
      <button class="btn btn-primary" id="inv-share">Share PDF</button>
      <button class="btn btn-ghost" id="inv-download">Download</button>
      <a class="btn btn-ghost" id="inv-wa" target="_blank" rel="noopener">WhatsApp message</a>
    </div>
    <p class="hint center" id="inv-hint"></p>
  </dialog>

  <dialog id="settings-dialog" class="sheet">
    <div class="inv-head">
      <h3>Settings</h3>
      <button class="link-btn" id="settings-close" aria-label="Close">Close</button>
    </div>
    <p class="hint">Saved on your server, so uploading a new version of the page keeps them.</p>

    <form id="connect-form" class="settings-block" novalidate>
      <h4>Bookings Google Sheet</h4>
      <p class="muted"><?= script_url() === '' ? 'Not connected (test mode).' : 'Connected.' ?> To connect or change it, open Apps Script → <b>Deploy → Manage deployments</b>, copy the <b>Web app URL</b> and paste it here.</p>
      <label class="field"><span>Web app URL</span>
        <input name="url" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec"></label>
      <p class="form-error" id="connect-error" hidden></p>
      <button class="btn btn-primary btn-block" id="connect-save">Check &amp; connect</button>
    </form>

    <form id="password-form" class="settings-block" novalidate>
      <h4>Admin password</h4>
      <p class="muted">Used for both the invoice and cash flow pages. Changing it signs out other devices.</p>
      <label class="field"><span>Current password</span><input name="current" type="password" autocomplete="current-password"></label>
      <label class="field"><span>New password <em>(at least 8 characters)</em></span><input name="next" type="password" autocomplete="new-password"></label>
      <p class="form-error" id="password-error" hidden></p>
      <button class="btn btn-primary btn-block" id="password-save">Change password</button>
    </form>
  </dialog>

  <div class="toast" id="toast" role="status" hidden></div>

  <script>
  /* If this browser can't run the page, say so instead of hanging on "Loading…". */
  (function () {
    var shown = false;
    function show(msg) {
      if (shown) return; shown = true;
      var box = document.createElement('div');
      box.setAttribute('style', 'margin:16px;padding:14px 16px;border-radius:12px;background:#F6E9E6;color:#6E2A20;font:14px/1.5 system-ui,sans-serif');
      box.innerHTML = '<b>This page couldn\u2019t start on this browser.</b><br>Please update the browser (or the phone), or open the page in Chrome.' +
        '<br><small style="opacity:.75">Details: ' + String(msg).replace(/</g, '&lt;') + ' \u00b7 ' + navigator.userAgent.replace(/</g, '&lt;') + '</small>';
      document.body.insertBefore(box, document.body.firstChild);
    }
    window.addEventListener('error', function (e) { if (e && e.filename && e.filename.indexOf(location.host) > -1) show(e.message); });
    window.__bsReady = function () { window.__bsOk = true; };
    window.addEventListener('load', function () { setTimeout(function () { if (!window.__bsOk) show('The page script did not run.'); }, 4000); });
  })();
  </script>
  <script>window.BS_SETTINGS = <?= json_encode($INVOICE_SETTINGS, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?>;</script>
  <script src="<?= $v('assets/jspdf.umd.min.js') ?>" defer></script>
  <script src="<?= $v('pricing.js') ?>" defer></script>
  <script src="<?= $v('invoice-pdf.js') ?>" defer></script>
  <script src="<?= $v('app.js') ?>" defer></script>
<?php endif; ?>
</body>
</html>
