<?php
/* JSON endpoint for the cash flow page. Login shared with the invoice admin. */
define('BS_ADMIN', true);
define('CF_JSON', true);
require __DIR__ . '/boot.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function reply(array $d, int $code = 200): void { http_response_code($code); echo json_encode($d, JSON_UNESCAPED_UNICODE); exit; }

if ($_SERVER['REQUEST_METHOD'] !== 'POST') reply(['ok' => false, 'error' => 'POST only'], 405);
if (($_SERVER['HTTP_X_BS_ADMIN'] ?? '') !== '1') reply(['ok' => false, 'error' => 'Forbidden'], 403);
if (!is_logged_in()) reply(['ok' => false, 'error' => 'Signed out — please reload and sign in.', 'signedOut' => true], 401);

$in = json_decode(file_get_contents('php://input'), true);
if (!is_array($in)) reply(['ok' => false, 'error' => 'Bad request'], 400);
$tab = clean_text($in['tab'] ?? '', 100);

try {
    switch ($in['action'] ?? '') {
        case 'load':      $res = cf_call('load', ['tab' => $tab]); break;
        case 'connect':
            $url = cf_clean_url((string)($in['url'] ?? ''));
            $res = cf_call('load', [], $url);          // must answer correctly before we save it
            cf_save_url($url);
            break;
        case 'fixTotals': $res = cf_call('fixTotals', ['tab' => $tab]); break;

        case 'update':
            $row = cf_row($in['row'] ?? 0);
            $expect = cf_expect($in['expect'] ?? []);
            $values = cf_values($in['values'] ?? []);
            $note = cf_change_note($expect, $values);
            if ($note !== '') $values['remarks'] = trim($values['remarks'] . ($values['remarks'] !== '' ? ' · ' : '') . $note);
            $res = cf_call('update', ['tab' => $tab, 'row' => $row, 'expect' => $expect, 'values' => $values]);
            break;

        case 'void':
        case 'delete':
            $rows = [];
            foreach (array_slice((array)($in['rows'] ?? []), 0, 5) as $r) {
                $rows[] = ['row' => cf_row($r['row'] ?? 0), 'expect' => cf_expect($r['expect'] ?? [])];
            }
            if (!$rows) throw new InvalidArgumentException('Nothing selected.');
            $res = $in['action'] === 'void'
                ? cf_call('void', ['tab' => $tab, 'rows' => $rows, 'reason' => clean_text($in['reason'] ?? '', 150), 'stamp' => date('j M Y')])
                : cf_call('delete', ['tab' => $tab, 'rows' => $rows]);
            break;
        case 'add':
            if ($tab === '') throw new InvalidArgumentException('Choose a tab.');
            $res = cf_call('append', ['tab' => $tab, 'autoMonth' => true, 'rows' => build_rows($in['entry'] ?? [])]);
            break;
        default: reply(['ok' => false, 'error' => 'Unknown action'], 400);
    }
    reply($res);
} catch (InvalidArgumentException $e) {
    reply(['ok' => false, 'error' => $e->getMessage()], 422);
} catch (Throwable $e) {
    reply(['ok' => false, 'error' => $e->getMessage()], 502);
}

/** Turns one form entry into the sheet rows (same layout as the existing sheet). */
function build_rows(array $e): array {
    global $CASHFLOW_SETTINGS;
    $type = $e['type'] ?? '';
    $date = (string)($e['date'] ?? '');
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) throw new InvalidArgumentException('Choose a date.');
    $desc = clean_text($e['desc'] ?? '', 200);
    if ($desc === '') throw new InvalidArgumentException('Enter a description.');
    $method = clean_text($e['method'] ?? '', 40);
    $remarks = clean_text($e['remarks'] ?? '', 300);
    $amount = max(0, (int)round((float)($e['amount'] ?? 0)));
    $row = fn(array $r) => array_merge(['date' => $date, 'order' => '', 'desc' => '', 'guests' => '', 'category' => '',
        'method' => '', 'debet' => '', 'credit' => '', 'remarks' => ''], $r);

    if ($type === 'order') {
        $order = clean_text($e['order'] ?? '', 30);
        if ($order === '') $order = '{NEXT}';
        elseif (preg_match('/^\d+$/', $order)) $order = 'Order #' . $order;
        $client = clean_text($e['client'] ?? '', 80);
        $guests = clamp_int($e['guests'] ?? 1, 1, 100);
        $rows = [$row(['order' => $order, 'desc' => $desc . ($client !== '' ? ' - ' . $client : ''), 'category' => 'Revenue',
            'method' => $method, 'debet' => $amount, 'remarks' => $remarks])];
        if (!empty($e['withFee'])) {
            $count = clamp_int($e['feeCount'] ?? $guests, 0, 100);
            $rate = max(0, (int)($e['feeRate'] ?? $CASHFLOW_SETTINGS['adminFeePerGuest']));
            $label = 'HR admin fee ' . $guests . ' guest' . ($count !== $guests ? ' - ' . $count . ' treatment' : '');
            $rows[] = $row(['desc' => $label, 'guests' => $guests, 'category' => 'HR Admin', 'credit' => $count * $rate]);
        }
        return $rows;
    }
    if ($type === 'expense' || $type === 'income') {
        if ($amount <= 0) throw new InvalidArgumentException('Enter the amount.');
        $guests = clamp_int($e['guests'] ?? 0, 0, 100);
        return [$row(['desc' => $desc, 'guests' => $guests ?: '', 'category' => clean_text($e['category'] ?? '', 40),
            'method' => $method, $type === 'expense' ? 'credit' : 'debet' => $amount, 'remarks' => $remarks])];
    }
    throw new InvalidArgumentException('Unknown entry type.');
}

function cf_call(string $action, array $payload, ?string $url = null): array {
    $url = $url ?? cf_script_url();
    if ($url === '') return cf_local($action, $payload);
    if (!function_exists('curl_init')) throw new RuntimeException('Your hosting has the PHP "curl" extension switched off. Turn it on in the hosting panel (PHP extensions).');
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode(['secret' => CASHFLOW_SECRET, 'action' => $action, 'payload' => $payload]),
        CURLOPT_HTTPHEADER => ['Content-Type: text/plain;charset=utf-8'],
        CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => true, CURLOPT_POSTREDIR => 0, CURLOPT_TIMEOUT => 60,
    ]);
    $raw = curl_exec($ch); $err = curl_error($ch);
    if ($raw === false) throw new RuntimeException('Could not reach Google: ' . $err);
    $res = json_decode($raw, true);
    if (!is_array($res)) {
        $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        if (stripos((string)$raw, 'accounts.google.com') !== false || stripos((string)$raw, 'Sign in') !== false)
            throw new RuntimeException('Google asked for a sign-in. In Apps Script, deploy the Web app with “Who has access: Anyone” (not “Anyone with Google account”).');
        throw new RuntimeException('Google returned an unexpected answer' . ($code ? ' (HTTP ' . $code . ')' : '') . '. Check the Web app URL, and that it is deployed with access “Anyone”.');
    }
    curl_close($ch);
    if (empty($res['ok'])) throw new RuntimeException($res['error'] ?? 'Google Sheet error.');
    return $res;
}

/* ---------- edit helpers ---------- */

function cf_row($r): int {
    $r = (int)$r;
    if ($r < 2) throw new InvalidArgumentException('Bad row.');
    return $r;
}

/** What the page saw in the row; the sheet must still match it. */
function cf_expect($e): array {
    $e = is_array($e) ? $e : [];
    return ['date' => (string)($e['date'] ?? ''), 'order' => (string)($e['order'] ?? ''), 'desc' => (string)($e['desc'] ?? ''),
        'debet' => (int)($e['debet'] ?? 0), 'credit' => (int)($e['credit'] ?? 0)];
}

function cf_values($v): array {
    $v = is_array($v) ? $v : [];
    $date = (string)($v['date'] ?? '');
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) throw new InvalidArgumentException('Choose a date.');
    $desc = clean_text($v['desc'] ?? '', 200);
    if ($desc === '') throw new InvalidArgumentException('Enter a description.');
    $order = clean_text($v['order'] ?? '', 30);
    if (preg_match('/^\d+$/', $order)) $order = 'Order #' . $order;
    return ['date' => $date, 'order' => $order, 'desc' => $desc, 'guests' => clamp_int($v['guests'] ?? 0, 0, 100),
        'category' => clean_text($v['category'] ?? '', 40), 'method' => clean_text($v['method'] ?? '', 40),
        'debet' => max(0, (int)round((float)($v['debet'] ?? 0))), 'credit' => max(0, (int)round((float)($v['credit'] ?? 0))),
        'remarks' => clean_text($v['remarks'] ?? '', 300)];
}

/** "Edited 30 Nov 2026 (was Debet Rp185,000)" — only for the fields that changed. */
function cf_change_note(array $old, array $new): string {
    $rp = fn($n) => 'Rp' . number_format((int)$n, 0, '.', ',');
    $was = [];
    if ($old['debet'] !== $new['debet']) $was[] = 'Debet ' . $rp($old['debet']);
    if ($old['credit'] !== $new['credit']) $was[] = 'Credit ' . $rp($old['credit']);
    if ($old['date'] !== $new['date']) $was[] = 'date ' . $old['date'];
    if ($old['order'] !== $new['order']) $was[] = 'order ' . ($old['order'] ?: '—');
    if ($old['desc'] !== $new['desc']) $was[] = '“' . $old['desc'] . '”';
    return $was ? 'Edited ' . date('j M Y') . ' (was ' . implode(', ', $was) . ')' : '';
}

/** TEST MODE: private JSON file, one test tab. */
function cf_local(string $action, array $p): array {
    $file = __DIR__ . '/data/cashflow.json';
    $fh = fopen($file, 'c+');
    if (!$fh) throw new RuntimeException('Cannot write data/cashflow.json — check folder permissions.');
    flock($fh, LOCK_EX);
    $db = json_decode(stream_get_contents($fh) ?: '', true) ?: ['entries' => [], 'lastOrder' => 325];
    $next = fn() => $db['lastOrder'] + 1;
    $added = null;
    if ($action === 'append') {
        foreach ($p['rows'] as $r) {
            if ($r['order'] === '{NEXT}') { $r['order'] = 'Order #' . $next(); }
            if (preg_match('/#\s*(\d+)/', $r['order'], $m)) $db['lastOrder'] = max($db['lastOrder'], (int)$m[1]);
            $r['row'] = count($db['entries']) + 5;
            foreach (['debet', 'credit', 'guests'] as $k) $r[$k] = (int)($r[$k] ?: 0);
            $db['entries'][] = $r; $added[] = $r;
        }
        ftruncate($fh, 0); rewind($fh); fwrite($fh, json_encode($db, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
    }
    if (in_array($action, ['update', 'void', 'delete'], true)) {
        $idx = function (int $row, array $exp) use (&$db) {
            foreach ($db['entries'] as $i => $e) {
                if ((int)$e['row'] !== $row) continue;
                foreach (['date', 'order', 'desc', 'debet', 'credit'] as $k)
                    if ((string)$e[$k] !== (string)$exp[$k]) throw new RuntimeException('Row ' . $row . ' was changed since the page loaded. Reload the page and try again.');
                return $i;
            }
            throw new RuntimeException('Row ' . $row . ' is not an entry any more. Reload the page.');
        };
        if ($action === 'update') {
            $i = $idx($p['row'], $p['expect']);
            $db['entries'][$i] = array_merge($db['entries'][$i], $p['values']);
        } elseif ($action === 'void') {
            foreach ($p['rows'] as $r) {
                $i = $idx($r['row'], $r['expect']); $e = &$db['entries'][$i];
                $was = trim(($e['debet'] ? 'Debet Rp' . number_format($e['debet']) : '') . ' ' . ($e['credit'] ? 'Credit Rp' . number_format($e['credit']) : ''));
                $e['remarks'] = trim(($e['remarks'] ?? '') . ' · Voided ' . $p['stamp'] . ($p['reason'] ? ': ' . $p['reason'] : '') . ($was ? ' (was ' . $was . ')' : ''), ' ·');
                if (!preg_match('/^VOID\b/i', $e['desc'])) $e['desc'] = 'VOID – ' . $e['desc'];
                $e['debet'] = 0; $e['credit'] = 0; unset($e);
            }
        } else {
            $del = array_map(fn($r) => $idx($r['row'], $r['expect']), $p['rows']);
            foreach ($del as $i) unset($db['entries'][$i]);
            $db['entries'] = array_values($db['entries']);
            foreach ($db['entries'] as $i => &$e) $e['row'] = $i + 5; unset($e);
        }
        ftruncate($fh, 0); rewind($fh); fwrite($fh, json_encode($db, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
    }
    flock($fh, LOCK_UN); fclose($fh);
    $out = ['ok' => true, 'tabs' => ['Test tab'], 'tab' => 'Test tab', 'entries' => $db['entries'],
        'totals' => ['found' => false], 'nextOrder' => $next(), 'spreadsheet' => 'Test mode (not your Google Sheet)'];
    if ($added) $out['added'] = $added;
    if ($action === 'fixTotals') $out['fixed'] = 0;
    return $out;
}
