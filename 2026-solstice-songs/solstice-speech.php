<?php
declare(strict_types=1);

// Show-only readings live outside the web root. Retire them by unpublishing
// the single file in private/, without changing the permanent program.
header('Cache-Control: private, no-store, max-age=0');
header('X-Robots-Tag: noindex, noarchive, nosnippet');
header('X-Content-Type-Options: nosniff');
header('Content-Type: application/json; charset=utf-8');
header('X-Solstice-Reader: '.hash_file('sha256', __FILE__));
if ($_SERVER['REQUEST_METHOD'] === 'HEAD') { exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET, HEAD');
    http_response_code(405);
    exit;
}

$id = $_GET['item'] ?? '';
if (!in_array($id, ['managed-decline', 'daughter', 'mother', 'rise'], true)) {
    http_response_code(404);
    exit;
}
$file = dirname(__DIR__, 2).'/private/solstice-2026-onstage.json';
$data = is_readable($file) ? json_decode(file_get_contents($file), true) : null;
if (!isset($data[$id]) || !is_array($data[$id])) {
    http_response_code(404);
    exit;
}
echo json_encode($data[$id], JSON_UNESCAPED_UNICODE);
