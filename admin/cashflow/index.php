<?php
define('BS_ADMIN', true);
require __DIR__ . '/boot.php';
$scriptUrl = cf_script_url();
header('Cache-Control: no-store');

$error = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (isset($_POST['logout'])) { log_out(); header('Location: ./'); exit; }
    $pw = (string)($_POST['password'] ?? '');
    if (password_ok($pw)) { log_in(); header('Location: ./' . (($_SERVER['QUERY_STRING'] ?? '') !== '' ? '?' . $_SERVER['QUERY_STRING'] : '')); exit; }
    sleep(2);
    $error = 'That password is not right.';
}
$loggedIn = is_logged_in();
$v = fn(string $f) => $f . '?v=' . @filemtime(__DIR__ . '/' . $f);
$vi = fn(string $f) => '../invoice/' . $f . '?v=' . @filemtime(__DIR__ . '/../invoice/' . $f);
$h = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
?><!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow, noarchive">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#213721">
<title>Cash flow · Blissful Senja Admin</title>
<link rel="icon" href="/assets/logo/favicon.ico">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500&family=Manrope:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="<?= $vi('app.css') ?>">
<link rel="stylesheet" href="<?= $v('cashflow.css') ?>">
</head>
<body>
<?php if (!$loggedIn): ?>
  <main class="login">
    <form method="post" class="login-card">
      <img src="/assets/logo/logo-mark.webp" alt="" width="64" height="56">
      <h1>Admin</h1>
      <p class="muted">Cash flow</p>
      <label class="field"><span>Password</span>
        <input type="password" name="password" required autofocus autocomplete="current-password"></label>
      <?php if ($error): ?><p class="form-error"><?= $h($error) ?></p><?php endif; ?>
      <button class="btn btn-primary btn-block" type="submit">Sign in</button>
    </form>
  </main>
<?php else: ?>
  <header class="topbar">
    <div class="brand">
      <img src="/assets/logo/logo-mark.webp" alt="" width="36" height="31">
      <span>Cash flow</span>
    </div>
    <nav class="admin-nav">
      <a href="../invoice/">Invoices</a>
      <a href="./" aria-current="page">Cash flow</a>
      <form method="post"><button class="link-btn" name="logout" value="1">Sign out</button></form>
    </nav>
  </header>

  <?php if ($scriptUrl === ''): ?>
    <div class="banner">Test mode: entries are saved on the server only, not in your Google Sheet. <button class="link-btn banner-btn" id="open-connect">Connect Google Sheet</button></div>
  <?php endif; ?>

  <div class="sheetbar">
    <span class="muted" id="sheet-name">Loading…</span>
    <label class="tab-pick"><span>Tab</span><select id="tab-select" disabled></select></label>
  </div>
  <?php if ($scriptUrl !== '' && CASHFLOW_SCRIPT_URL === ''): ?>
    <p class="sheetbar-link"><button class="link-btn" id="open-connect">Change Google connection</button></p>
  <?php endif; ?>

  <nav class="tabs" role="tablist">
    <button class="tab is-active" data-tab="add" role="tab">Add entry</button>
    <button class="tab" data-tab="overview" role="tab">Overview</button>
  </nav>

  <!-- ============ Add entry ============ -->
  <section id="view-add" class="view">
    <form id="entry-form" novalidate>
      <div class="seg seg-type" id="type-seg">
        <label><input type="radio" name="type" value="order" checked><span>Order</span></label>
        <label><input type="radio" name="type" value="expense"><span>Expense</span></label>
        <label><input type="radio" name="type" value="income"><span>Other income</span></label>
      </div>
      <p class="hint" id="from-invoice" hidden></p>

      <fieldset>
        <div class="row-2">
          <label class="field"><span>Date</span><input type="date" name="date" required></label>
          <label class="field only-order"><span>Order No</span><input name="order" id="order-no" inputmode="numeric" placeholder="Auto" autocomplete="off"></label>
          <label class="field only-other"><span>Category</span><select name="category" id="category"></select></label>
        </div>

        <label class="field"><span>Description *</span><input name="desc" id="desc" autocomplete="off" placeholder="e.g. BM 90m + bed"></label>
        <div class="chips quick only-order" id="quick">
          <?php foreach (['BM 60m', 'BM 90m', 'BM 2 jam', 'DT 60m', 'DT 90m', 'SRR 90m', 'SBR 90m', 'Lymphatic 60m', 'Foot massage 60m', 'Couple massage 60m', '+ bed'] as $q): ?>
            <button type="button" class="chip" data-q="<?= $h($q) ?>"><?= $h($q) ?></button>
          <?php endforeach; ?>
        </div>

        <div class="row-2 only-order">
          <label class="field"><span>Client name</span><input name="client" autocomplete="off" placeholder="Optional"></label>
          <div class="field"><span>Guests</span>
            <div class="stepper"><button type="button" data-step="-1" aria-label="Fewer">−</button><input name="guests" id="guests" inputmode="numeric" value="1"><button type="button" data-step="1" aria-label="More">+</button></div>
          </div>
        </div>
        <div class="field only-expense"><span>Guests <em>(optional, e.g. for a therapist fee)</em></span>
          <div class="stepper"><button type="button" data-step="-1" aria-label="Fewer">−</button><input name="guestsOther" id="guests-other" inputmode="numeric" value="0"><button type="button" data-step="1" aria-label="More">+</button></div>
        </div>
      </fieldset>

      <fieldset>
        <div class="field"><span>Payment method</span>
          <div class="seg seg-wrap" id="method-seg"></div>
        </div>
        <label class="field"><span id="amount-label">Amount to BS (Debet) *</span><input name="amount" id="amount" inputmode="numeric" class="money" placeholder="0"></label>

        <details class="more only-order" id="calc">
          <summary>Work it out from the client price</summary>
          <div class="row-2">
            <label class="field"><span>Client paid (IDR)</span><input id="calc-paid" inputmode="numeric" class="money"></label>
            <label class="field"><span>Therapist fee (IDR)</span><input id="calc-fee" inputmode="numeric" class="money"></label>
          </div>
          <p class="hint" id="calc-hint">Debet = client paid − therapist fee.</p>
        </details>

        <div class="fee-box only-order">
          <label class="check"><input type="checkbox" name="withFee" id="with-fee" checked> <span>Add the <b>HR admin fee</b> row</span></label>
          <div class="qty-line" id="fee-line">
            <span>Fee for <b id="fee-rate"></b> each<small>Count guests, or treatments if more</small></span>
            <div class="stepper"><button type="button" data-step="-1" aria-label="Fewer">−</button><input name="feeCount" id="fee-count" inputmode="numeric" value="1"><button type="button" data-step="1" aria-label="More">+</button></div>
          </div>
        </div>

        <label class="field"><span>Remarks</span><input name="remarks" autocomplete="off" placeholder="Optional"></label>
      </fieldset>

      <div class="preview">
        <p class="preview-title">Adds to <b id="preview-tab">—</b></p>
        <p class="hint new-month" id="preview-new" hidden></p>
        <div class="sheet-table-wrap">
          <table class="sheet-table" id="preview">
            <thead><tr><th>Date</th><th>Order No</th><th>Description</th><th>Total Guest</th><th>Category</th><th>Payment method</th><th>Debet</th><th>Credit</th><th>Remarks</th></tr></thead>
            <tbody></tbody>
          </table>
        </div>
      </div>

      <p class="form-error" id="form-error" hidden></p>
      <div class="form-actions">
        <button type="button" class="btn btn-ghost" id="form-clear">Clear</button>
        <button type="submit" class="btn btn-primary" id="form-save">Add to sheet</button>
      </div>
    </form>
  </section>

  <!-- ============ Overview ============ -->
  <section id="view-overview" class="view" hidden>
    <div class="totals-warn" id="totals-warn" hidden></div>

    <div class="toolbar">
      <div class="chips" id="months"></div>
    </div>
    <div class="stats" id="stats"></div>

    <div class="toolbar">
      <input type="search" id="search" placeholder="Search description, order, method…" autocomplete="off">
    </div>
    <div class="list" id="entries"><p class="empty">Loading…</p></div>
  </section>

  <dialog id="entry-dialog" class="sheet">
    <form id="edit-form" novalidate>
      <div class="inv-head">
        <h3 id="edit-title">Entry</h3>
        <button type="button" class="link-btn" id="edit-close">Close</button>
      </div>
      <p class="muted" id="edit-sub"></p>
      <div class="row-2">
        <label class="field"><span>Date</span><input type="date" name="date"></label>
        <label class="field"><span>Order No</span><input name="order" autocomplete="off"></label>
      </div>
      <label class="field"><span>Description</span><input name="desc" autocomplete="off"></label>
      <div class="row-2">
        <label class="field"><span>Total Guest</span><input name="guests" inputmode="numeric"></label>
        <label class="field"><span>Category</span><input name="category" list="cat-list" autocomplete="off"></label>
      </div>
      <datalist id="cat-list"></datalist>
      <label class="field"><span>Payment method</span><input name="method" list="method-list" autocomplete="off"></label>
      <datalist id="method-list"></datalist>
      <div class="row-2">
        <label class="field"><span>Debet (in)</span><input name="debet" inputmode="numeric" class="money"></label>
        <label class="field"><span>Credit (out)</span><input name="credit" inputmode="numeric" class="money"></label>
      </div>
      <label class="field"><span>Remarks</span><input name="remarks" autocomplete="off"></label>
      <p class="hint">Saving adds a note to Remarks with the old values, e.g. “Edited 30 Nov 2026 (was Debet Rp185,000)”.</p>
      <p class="form-error" id="edit-error" hidden></p>
      <button class="btn btn-primary btn-block" id="edit-save">Save changes</button>

      <div class="remove-box">
        <h4>Entered by mistake?</h4>
        <label class="check" id="with-fee-row" hidden><input type="checkbox" id="fee-too" checked> <span id="fee-too-label">Also the HR admin fee row</span></label>
        <label class="field"><span>Reason <em>(saved in Remarks when voiding)</em></span><input id="void-reason" autocomplete="off" placeholder="e.g. entered twice"></label>
        <div class="remove-actions">
          <button type="button" class="btn btn-ghost" id="void-btn">Void</button>
          <button type="button" class="btn btn-danger" id="delete-btn">Delete row</button>
        </div>
        <p class="hint"><b>Void</b> (recommended) keeps the row, marks it “VOID –” and sets the amounts to 0, so order numbers and history stay. <b>Delete</b> removes the row from the sheet completely.</p>
      </div>
    </form>
  </dialog>

  <dialog id="connect-dialog" class="sheet">
    <form id="connect-form" method="dialog">
      <h3>Connect Google Sheet</h3>
      <p class="muted">In Apps Script: <b>Deploy → Manage deployments</b>, then copy the <b>Web app URL</b> and paste it here.</p>
      <label class="field"><span>Web app URL</span>
        <input name="url" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec" required></label>
      <p class="form-error" id="connect-error" hidden></p>
      <p class="hint">The page checks the connection with your sheet before saving.</p>
      <div class="form-actions">
        <button value="cancel" class="btn btn-ghost" formnovalidate>Cancel</button>
        <button value="ok" class="btn btn-primary" id="connect-save">Check &amp; connect</button>
      </div>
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
  <script>window.CF_SETTINGS = <?= json_encode($CASHFLOW_SETTINGS, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?>;</script>
  <script src="<?= $v('cashflow.js') ?>" defer></script>
<?php endif; ?>
</body>
</html>
