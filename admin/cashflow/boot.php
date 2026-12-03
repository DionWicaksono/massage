<?php
/* Loads settings safely: a typo in a settings file shows a clear message instead of a blank page. */
if (!defined('BS_ADMIN')) { http_response_code(403); exit('Forbidden'); }

function cf_fatal(string $msg, bool $json): void {
    http_response_code(500);
    if ($json) {
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['ok' => false, 'error' => $msg]);
    } else {
        header('Content-Type: text/html; charset=utf-8');
        echo '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">'
           . '<title>Settings error</title><body style="font:16px/1.5 system-ui,sans-serif;background:#F2F6EF;color:#213721;padding:24px;max-width:640px;margin:auto">'
           . '<h1 style="font-weight:600;font-size:22px">The cash flow page can’t start</h1><p>' . htmlspecialchars($msg) . '</p></body>';
    }
    exit;
}

try {
    require __DIR__ . '/../invoice/lib.php';
    require __DIR__ . '/config.php';
} catch (ParseError $e) {
    $file = str_replace(dirname(__DIR__) . DIRECTORY_SEPARATOR, '', $e->getFile());
    cf_fatal('There is a typo in admin/' . $file . ' on line ' . $e->getLine() . ' (often a missing or extra quote mark). '
        . 'Fix that line, or upload the original file again from the zip.', defined('CF_JSON'));
}

const CF_SETTINGS_FILE = __DIR__ . '/data/settings.json';

/** Web App URL: from config.php if filled in there, otherwise saved from the page. */
function cf_script_url(): string {
    if (CASHFLOW_SCRIPT_URL !== '') return trim(CASHFLOW_SCRIPT_URL);
    $s = @json_decode((string)@file_get_contents(CF_SETTINGS_FILE), true);
    return is_array($s) ? trim((string)($s['scriptUrl'] ?? '')) : '';
}

function cf_save_url(string $url): void {
    $ok = @file_put_contents(CF_SETTINGS_FILE, json_encode(['scriptUrl' => $url, 'savedAt' => date('Y-m-d H:i')], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES), LOCK_EX);
    if ($ok === false) throw new RuntimeException('Could not save the setting — check that admin/cashflow/data is writable.');
}

/** Accepts the URL however it was pasted (spaces, quotes, /dev instead of /exec). */
function cf_clean_url(string $url): string {
    $url = trim($url, " \t\n\r\0\x0B'\"<>");
    $url = preg_replace('#/dev(\?.*)?$#', '/exec', $url);
    $url = preg_replace('#/exec\?.*$#', '/exec', $url);
    if (!preg_match('#^https://script\.google\.com/(a/macros/[^/]+|macros)/s/[A-Za-z0-9_-]{20,}/exec$#', $url)) {
        throw new InvalidArgumentException('That doesn’t look like an Apps Script Web App URL. It should start with https://script.google.com/macros/s/ and end with /exec (Deploy → Manage deployments → copy “Web app URL”).');
    }
    return $url;
}
