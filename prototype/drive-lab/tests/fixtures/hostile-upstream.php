<?php
// Test only: stands in for the network and for mail(). The caller disables the real functions, which lets PHP 8
// accept these. HOSTILE_UPSTREAM names a JSON file: [{"match","status","headers":{},"chunks":["base64"],"cut":bool}].
declare(strict_types=1);
final class HostileCurl { public array $options = []; public int $status = 0; public int $error = 0; public function __construct(public string $url) {} }
function curl_init(?string $url = null): HostileCurl { return new HostileCurl((string) $url); }
function curl_setopt_array(HostileCurl $curl, array $options): bool { $curl->options = $options + $curl->options; return true; }
function curl_close(HostileCurl $curl): void {}
function curl_errno(HostileCurl $curl): int { return $curl->error; }
function curl_getinfo(HostileCurl $curl, ?int $option = null): mixed { return $curl->status; }
function curl_exec(HostileCurl $curl): string|bool
{
    foreach (json_decode((string) file_get_contents((string) getenv('HOSTILE_UPSTREAM')), true) as $answer) {
        if (!str_contains($curl->url, $answer['match'])) continue;
        $curl->status = $answer['status']; $body = '';
        foreach (array_merge(["HTTP/1.1 {$answer['status']} X"], array_map(static fn($name) => "$name: {$answer['headers'][$name]}", array_keys($answer['headers'] ?? []))) as $line) {
            if (isset($curl->options[CURLOPT_HEADERFUNCTION])) ($curl->options[CURLOPT_HEADERFUNCTION])($curl, $line . "\r\n");
        }
        foreach ($answer['chunks'] ?? [] as $chunk) {
            $bytes = base64_decode($chunk); $body .= $bytes;
            if (isset($curl->options[CURLOPT_WRITEFUNCTION]) && ($curl->options[CURLOPT_WRITEFUNCTION])($curl, $bytes) !== strlen($bytes)) { $curl->error = 23; return false; }
        }
        if ($answer['cut'] ?? false) { $curl->error = 28; return false; }
        return ($curl->options[CURLOPT_RETURNTRANSFER] ?? false) ? $body : true;
    }
    $curl->error = 6; return false;
}
function mail(string $to, string $subject, string $message, array|string $headers = [], string $parameters = ''): bool
{
    file_put_contents((string) getenv('HOSTILE_MAIL'), "called\n", FILE_APPEND); return false;
}
