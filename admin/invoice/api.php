<?php
/* JSON endpoint used by the admin page. Login required for everything. */
define('BS_ADMIN', true);
try {
    require __DIR__ . '/lib.php';
} catch (ParseError $e) {
    http_response_code(500);
    $msg = 'There is a typo in admin/invoice/' . basename($e->getFile()) . ' on line ' . $e->getLine()
         . ' (often a missing or extra quote mark). Fix that line, or upload the original file again from the zip.';
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['ok' => false, 'error' => $msg]);
    exit;
}

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function reply(array $data, int $code = 200): void {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') reply(['ok' => false, 'error' => 'POST only'], 405);
// Only our own page sends this header; blocks cross-site form posts.
if (($_SERVER['HTTP_X_BS_ADMIN'] ?? '') !== '1') reply(['ok' => false, 'error' => 'Forbidden'], 403);
if (!is_logged_in()) reply(['ok' => false, 'error' => 'Signed out — please reload and sign in.', 'signedOut' => true], 401);

$in = json_decode(file_get_contents('php://input'), true);
if (!is_array($in)) reply(['ok' => false, 'error' => 'Bad request'], 400);
$action = (string)($in['action'] ?? '');

try {
    switch ($action) {
        case 'list':
            $res = store_call('list', []);
            break;

        case 'create':
            $res = store_call('create', ['booking' => clean_booking($in['booking'] ?? [])]);
            break;

        case 'update':
            $inv = (string)($in['invoice'] ?? '');
            if (!preg_match('/^BS-[A-Z0-9]{5}$/', $inv)) throw new InvalidArgumentException('Bad invoice number.');
            $res = store_call('update', ['invoice' => $inv, 'booking' => clean_booking($in['booking'] ?? [])]);
            break;

        case 'setStatus':
            $inv = (string)($in['invoice'] ?? '');
            $status = (string)($in['status'] ?? '');
            if (!preg_match('/^BS-[A-Z0-9]{5}$/', $inv)) throw new InvalidArgumentException('Bad invoice number.');
            if (!in_array($status, STATUSES, true)) throw new InvalidArgumentException('Bad status.');
            $p = ['invoice' => $inv, 'status' => $status, 'paymentMethod' => '', 'receivedBy' => '', 'paidAt' => ''];
            if ($status === 'paid') {
                $p['paymentMethod'] = (string)($in['paymentMethod'] ?? '');
                if (!in_array($p['paymentMethod'], PAY_METHODS, true)) throw new InvalidArgumentException('Choose how it was paid.');
                $p['receivedBy'] = mb_substr(trim((string)($in['receivedBy'] ?? '')), 0, 80);
                if ($p['paymentMethod'] === 'Cash' && $p['receivedBy'] === '')
                    throw new InvalidArgumentException('Enter the name of the therapist who received the cash.');
                $paidAt = (string)($in['paidAt'] ?? '');
                $p['paidAt'] = preg_match('/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}$/', $paidAt) ? str_replace('T', ' ', $paidAt) : now_str();
            }
            $res = store_call('setStatus', $p);
            break;

        case 'connect':
            $url = clean_script_url((string)($in['url'] ?? ''));
            google_call('list', [], $url);            // must answer correctly before we save it
            bs_save_settings(['appsScriptUrl' => $url]);
            $res = ['ok' => true];
            break;

        case 'changePassword':
            if (!password_ok((string)($in['current'] ?? ''))) { sleep(2); throw new InvalidArgumentException('The current password is not right.'); }
            $new = (string)($in['next'] ?? '');
            if (mb_strlen($new) < 8) throw new InvalidArgumentException('Use at least 8 characters for the new password.');
            bs_save_settings(['passwordHash' => password_hash($new, PASSWORD_DEFAULT)]);
            log_in();                                   // keep this device signed in
            $res = ['ok' => true];
            break;

        default:
            reply(['ok' => false, 'error' => 'Unknown action'], 400);
    }
    reply($res);
} catch (InvalidArgumentException $e) {
    reply(['ok' => false, 'error' => $e->getMessage()], 422);
} catch (Throwable $e) {
    reply(['ok' => false, 'error' => $e->getMessage()], 502);
}
