<?php
/* Shared helpers: login cookie, booking validation, storage backends. */
if (!defined('BS_ADMIN')) { http_response_code(403); exit('Forbidden'); }
require __DIR__ . '/config.php';

date_default_timezone_set('Asia/Makassar');
header('X-Robots-Tag: noindex, nofollow, noarchive', true);
header('Referrer-Policy: no-referrer');
header('X-Frame-Options: DENY');
header('X-Content-Type-Options: nosniff');

const AUTH_COOKIE = 'bs_admin';
const STATUSES    = ['pending', 'confirmed', 'paid', 'cancelled'];
const PAY_METHODS = ['Bank transfer', 'QRIS', 'Cash'];

/* ---------------- Settings saved from the page ----------------
 * data/settings.json keeps the Google Web App URL and a changed password,
 * so uploading a new version of the files never resets them.            */

const SETTINGS_FILE = __DIR__ . '/data/settings.json';

function bs_settings(): array {
    $s = @json_decode((string)@file_get_contents(SETTINGS_FILE), true);
    return is_array($s) ? $s : [];
}

function bs_save_settings(array $changes): void {
    $s = array_merge(bs_settings(), $changes, ['savedAt' => date('Y-m-d H:i')]);
    if (@file_put_contents(SETTINGS_FILE, json_encode($s, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES), LOCK_EX) === false)
        throw new RuntimeException('Could not save the setting — check that admin/invoice/data is writable.');
}

/** Google Web App URL: config.php if filled in there, otherwise the one saved from the page. */
function script_url(): string {
    return APPS_SCRIPT_URL !== '' ? trim(APPS_SCRIPT_URL) : trim((string)(bs_settings()['appsScriptUrl'] ?? ''));
}

/** Accepts the URL however it was pasted (spaces, quotes, /dev instead of /exec). */
function clean_script_url(string $url): string {
    $url = trim($url, " \t\n\r\0\x0B'\"<>");
    $url = preg_replace('#/dev(\?.*)?$#', '/exec', $url);
    $url = preg_replace('#/exec\?.*$#', '/exec', $url);
    if (!preg_match('#^https://script\.google\.com/(a/macros/[^/]+|macros)/s/[A-Za-z0-9_-]{20,}/exec$#', $url)) {
        throw new InvalidArgumentException('That doesn’t look like an Apps Script Web App URL. It should start with https://script.google.com/macros/s/ and end with /exec (Deploy → Manage deployments → copy “Web app URL”).');
    }
    return $url;
}

/* ---------------- Login ---------------- */

/** A password changed on the page wins over ADMIN_PASSWORD in config.php. */
function password_ok(string $pw): bool {
    $hash = (string)(bs_settings()['passwordHash'] ?? '');
    if ($hash !== '') return password_verify($pw, $hash);
    return ADMIN_PASSWORD !== '' && hash_equals(ADMIN_PASSWORD, $pw);
}

function auth_key(): string {
    // Password is part of the key, so changing it signs everyone out.
    $pw = (string)(bs_settings()['passwordHash'] ?? '') ?: ADMIN_PASSWORD;
    return hash('sha256', APP_SECRET . '|' . $pw);
}

function is_logged_in(): bool {
    $c = $_COOKIE[AUTH_COOKIE] ?? '';
    if (!preg_match('/^(\d+)\.([a-f0-9]{64})$/', $c, $m)) return false;
    if ((int)$m[1] < time()) return false;
    return hash_equals(hash_hmac('sha256', $m[1], auth_key()), $m[2]);
}

function log_in(): void {
    $exp = time() + LOGIN_DAYS * 86400;
    setcookie(AUTH_COOKIE, $exp . '.' . hash_hmac('sha256', (string)$exp, auth_key()), [
        'expires' => $exp, 'path' => '/admin/', 'secure' => is_https(),
        'httponly' => true, 'samesite' => 'Strict',
    ]);
}

function log_out(): void {
    setcookie(AUTH_COOKIE, '', ['expires' => 1, 'path' => '/admin/', 'secure' => is_https(),
        'httponly' => true, 'samesite' => 'Strict']);
}

function is_https(): bool {
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
}

/* ---------------- Booking data ---------------- */

const TEXT_FIELDS = ['name', 'email', 'whatsapp', 'address', 'mapsLink', 'therapistGender',
    'sessionDate', 'sessionTime', 'discountCode', 'notes', 'extraLabel'];
const MONEY_FIELDS = ['tablePrice', 'nightPrice', 'extraAmount', 'discountAmount'];

function clean_text($v, int $max = 300): string {
    $v = trim((string)$v);
    return mb_substr(preg_replace('/[\x00-\x09\x0B-\x1F\x7F]/u', '', $v), 0, $max);
}
function clamp_int($v, int $min, int $max): int { return max($min, min($max, (int)$v)); }

/**
 * Whitelist + clean what the page sends; recompute totals on the server.
 * A booking has one or more treatment lines: {treatment, duration, qty, unitPrice}.
 */
function clean_booking(array $in): array {
    $b = [];
    foreach (TEXT_FIELDS as $f) $b[$f] = clean_text($in[$f] ?? '', $f === 'notes' ? 2000 : 300);
    foreach (MONEY_FIELDS as $f) $b[$f] = max(0, (int)round((float)($in[$f] ?? 0)));

    // Treatment lines (older single-treatment bookings are converted)
    $raw = $in['items'] ?? null;
    if (!is_array($raw) || !$raw) {
        $raw = [['treatment' => $in['treatment'] ?? '', 'duration' => $in['duration'] ?? '',
                 'qty' => 1, 'unitPrice' => $in['basePrice'] ?? 0]];
    }
    $items = [];
    foreach (array_slice(array_values($raw), 0, 20) as $it) {
        if (!is_array($it)) continue;
        $t = clean_text($it['treatment'] ?? '', 150);
        if ($t === '') continue;
        $items[] = [
            'treatment' => $t,
            'duration'  => clean_text($it['duration'] ?? '', 60),
            'qty'       => clamp_int($it['qty'] ?? 1, 1, 50),
            'unitPrice' => max(0, (int)round((float)($it['unitPrice'] ?? 0))),
        ];
    }
    if (!$items) throw new InvalidArgumentException('Add at least one treatment.');
    $b['items'] = $items;
    $b['basePrice'] = array_sum(array_map(fn($i) => $i['qty'] * $i['unitPrice'], $items));
    // Readable summary for the Sheet and list view
    $b['treatment'] = implode('; ', array_map(fn($i) => ($i['qty'] > 1 ? $i['qty'] . ' × ' : '') . $i['treatment'], $items));
    $b['duration'] = count($items) === 1 ? $items[0]['duration'] : implode('; ', array_filter(array_column($items, 'duration')));

    $b['persons']    = clamp_int($in['persons'] ?? 1, 1, 50);
    $b['therapists'] = clamp_int($in['therapists'] ?? 1, 1, 50);
    $b['tableQty']   = clamp_int($in['tableQty'] ?? (!empty($in['tableAddon']) ? 1 : 0), 0, 50);
    $b['nightQty']   = clamp_int($in['nightQty'] ?? (!empty($in['nightSurcharge']) ? 1 : 0), 0, 50);
    $b['tableAddon'] = $b['tableQty'] > 0;
    $b['nightSurcharge'] = $b['nightQty'] > 0;
    if (!$b['tableAddon']) $b['tablePrice'] = 0;
    if (!$b['nightSurcharge']) $b['nightPrice'] = 0;
    $b['total'] = max(0, $b['basePrice'] + $b['tablePrice'] + $b['nightPrice'] + $b['extraAmount'] - $b['discountAmount']);

    if ($b['name'] === '') throw new InvalidArgumentException('Client name is required.');
    if ($b['mapsLink'] !== '' && !preg_match('#^https?://#i', $b['mapsLink']))
        throw new InvalidArgumentException('Google Maps link must start with https://');
    if ($b['sessionDate'] !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $b['sessionDate']))
        throw new InvalidArgumentException('Session date is not valid.');
    if ($b['sessionTime'] !== '' && !preg_match('/^\d{2}:\d{2}$/', $b['sessionTime']))
        throw new InvalidArgumentException('Session time is not valid.');
    return $b;
}

function now_str(): string { return date('Y-m-d H:i'); }

/* ---------------- Storage ---------------- */

function store_call(string $action, array $payload): array {
    return script_url() !== '' ? google_call($action, $payload) : local_call($action, $payload);
}

/** Google Sheet via Apps Script web app. */
function google_call(string $action, array $payload, ?string $url = null): array {
    if (!function_exists('curl_init')) throw new RuntimeException('Your hosting has the PHP "curl" extension switched off. Turn it on in the hosting panel (PHP extensions).');
    $ch = curl_init($url ?? script_url());
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode(['secret' => APPS_SCRIPT_SECRET, 'action' => $action, 'payload' => $payload]),
        CURLOPT_HTTPHEADER => ['Content-Type: text/plain;charset=utf-8'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,   // Apps Script answers with a redirect
        CURLOPT_POSTREDIR => 0,           // …which must be followed with GET
        CURLOPT_TIMEOUT => 45,
    ]);
    $raw = curl_exec($ch);
    $err = curl_error($ch);
    curl_close($ch);
    if ($raw === false) throw new RuntimeException('Could not reach Google: ' . $err);
    $res = json_decode($raw, true);
    if (!is_array($res)) {
        if (stripos((string)$raw, 'accounts.google.com') !== false || stripos((string)$raw, 'Sign in') !== false)
            throw new RuntimeException('Google asked for a sign-in. In Apps Script, deploy the Web app with “Who has access: Anyone” (not “Anyone with Google account”).');
        throw new RuntimeException('Google returned an unexpected answer. Check the Web app URL, and that it is deployed with access “Anyone”.');
    }
    if (empty($res['ok'])) throw new RuntimeException($res['error'] ?? 'Google Sheet error.');
    return $res;
}

/** TEST MODE: private JSON file on the server (blocked from the web by .htaccess). */
function local_call(string $action, array $payload): array {
    $file = __DIR__ . '/data/bookings.json';
    $fh = fopen($file, 'c+');
    if (!$fh) throw new RuntimeException('Cannot write data/bookings.json — check folder permissions.');
    flock($fh, LOCK_EX);
    $rows = json_decode(stream_get_contents($fh) ?: '[]', true) ?: [];
    $changed = false;

    $find = function (string $inv) use (&$rows): int {
        foreach ($rows as $i => $r) if ($r['invoice'] === $inv) return $i;
        throw new RuntimeException('Invoice ' . $inv . ' not found.');
    };

    switch ($action) {
        case 'list':
            $out = ['ok' => true, 'bookings' => array_values($rows)];
            break;
        case 'create':
            $existing = array_column($rows, 'invoice');
            do { $inv = new_invoice_no(); } while (in_array($inv, $existing, true));
            $row = array_merge($payload['booking'], [
                'invoice' => $inv, 'createdAt' => now_str(), 'status' => 'pending',
                'confirmedAt' => '', 'paidAt' => '', 'paymentMethod' => '', 'receivedBy' => '', 'updatedAt' => now_str(),
            ]);
            $rows[] = $row; $changed = true;
            $out = ['ok' => true, 'booking' => $row];
            break;
        case 'update':
            $i = $find($payload['invoice']);
            $rows[$i] = array_merge($rows[$i], $payload['booking'], ['updatedAt' => now_str()]);
            $changed = true; $out = ['ok' => true, 'booking' => $rows[$i]];
            break;
        case 'setStatus':
            $i = $find($payload['invoice']);
            $rows[$i] = apply_status($rows[$i], $payload);
            $changed = true; $out = ['ok' => true, 'booking' => $rows[$i]];
            break;
        default:
            throw new RuntimeException('Unknown action.');
    }
    if ($changed) { ftruncate($fh, 0); rewind($fh); fwrite($fh, json_encode($rows, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE)); }
    flock($fh, LOCK_UN); fclose($fh);
    return $out;
}

/** Same status rules as google/Code.gs. */
function apply_status(array $r, array $p): array {
    $s = $p['status'];
    $r['status'] = $s;
    $r['updatedAt'] = now_str();
    if ($s === 'confirmed' && $r['confirmedAt'] === '') $r['confirmedAt'] = now_str();
    if ($s === 'paid') {
        if ($r['confirmedAt'] === '') $r['confirmedAt'] = now_str();
        $r['paidAt'] = $p['paidAt'] ?: now_str();
        $r['paymentMethod'] = $p['paymentMethod'];
        $r['receivedBy'] = $p['receivedBy'];
    } else {
        $r['paidAt'] = ''; $r['paymentMethod'] = ''; $r['receivedBy'] = '';
    }
    if ($s === 'pending') $r['confirmedAt'] = '';
    return $r;
}

/** BS- plus 5 characters, skipping look-alikes (0/O, 1/I/L). */
function new_invoice_no(): string {
    $chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    $s = 'BS-';
    for ($i = 0; $i < 5; $i++) $s .= $chars[random_int(0, strlen($chars) - 1)];
    return $s;
}
