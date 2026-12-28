<?php
declare(strict_types=1);

// Website adapter only. Standalone Melete and its privileged Google checks
// retain their own sessions. Never trust a principal from a URL or JS.
function dzcBackupAccount(): ?array {
    $directory = getenv('DZC_ACCOUNT_PRIVATE') ?: dirname(__DIR__, 2) . '/.site-account';
    if (empty($_COOKIE['__Host-dzc_account']) && !getenv('DZC_ACCOUNT_PRIVATE')) return null;
    require_once $directory . '/app/runtime.php';
    $cfg = \DiegoZC\settings($directory);
    try {
        $login = \DiegoZC\readSession($cfg);
    } finally {
        // Start Melete with its own session file, cookie, lifetime and CSRF.
        if (session_status() === PHP_SESSION_ACTIVE) session_write_close();
        unset($_SESSION);
        // PHP does not reread a second cookie after session_id('').
        // Restore only Melete's cookie; its strict-mode session_start
        // validates it against Melete's own private session directory.
        $cookie = $_COOKIE['melete_session'] ?? '';
        session_id(is_string($cookie) && preg_match('/^[a-zA-Z0-9,-]{16,256}$/D', $cookie) ? $cookie : '');
    }
    if (empty($login['owner']) || empty($login['login_at'])) return null;
    return [
        'id' => $login['melete_owner'] ?? null,
        'owner' => $login['owner'],
        'binding' => hash_hmac('sha256', 'melete-login:' . $login['owner'] . ':' . $login['login_at'], $cfg['identity_key']),
    ];
}

function dzcCheckChoirAccount(?array $site, string $subject): void {
    if (!$site) return;
    $cfg = \DiegoZC\settings(getenv('DZC_ACCOUNT_PRIVATE') ?: dirname(__DIR__, 2) . '/.site-account');
    if (!hash_equals($site['owner'], \DiegoZC\identity($subject, $cfg['identity_key']))) {
        throw new MeleteHttpError(403, 'Choose the same Google account as your site sign-in.');
    }
}

function dzcUseBackupAccount(?array $site): void {
    $previous = $_SESSION['site_binding'] ?? null;
    $current = $site['binding'] ?? null;
    if ($previous !== $current) {
        // Drop linked privileges on logout or switch. An independent choir
        // login can survive a first link only for the same verified owner.
        if ($previous !== null || (!empty($_SESSION['owner']) && $_SESSION['owner'] !== ($site['id'] ?? null))) {
            $_SESSION = [];
        }
        unset($_SESSION['csrf'], $_SESSION['nonce']);
        session_regenerate_id(true);
    }
    if (!$site) return;
    $_SESSION['site_binding'] = $current;
    if (empty($site['id']) || isset($_SESSION['owner']) || !empty($_SESSION['site_paused'])) return;
    $_SESSION['owner'] = $site['id'];
    $_SESSION['user'] = ['id' => $site['id'], 'name' => 'Private backup',
        'email' => '', 'email_verified' => false, 'backupOnly' => true];
}
