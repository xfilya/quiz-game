<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed'], JSON_UNESCAPED_UNICODE);
    exit;
}

function read_config(): array
{
    $config = [];
    $configPath = __DIR__ . '/resend-config.php';

    if (is_file($configPath)) {
        $loaded = include $configPath;
        if (is_array($loaded)) {
            $config = $loaded;
        }
    }

    return [
        'RESEND_API_KEY' => getenv('RESEND_API_KEY') ?: ($config['RESEND_API_KEY'] ?? ''),
        'TEACHER_EMAIL' => getenv('TEACHER_EMAIL') ?: ($config['TEACHER_EMAIL'] ?? ''),
        'RESEND_FROM_EMAIL' => getenv('RESEND_FROM_EMAIL') ?: ($config['RESEND_FROM_EMAIL'] ?? 'Quiz Game <noreply@pedagogika-quiz.ru>'),
    ];
}

function split_recipients(string $value): array
{
    return array_values(array_filter(array_map('trim', explode(',', $value))));
}

function html_escape($value): string
{
    return htmlspecialchars((string)($value ?? ''), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function format_date($value): string
{
    if (!$value) {
        return 'не указано';
    }

    try {
        $date = new DateTime((string)$value);
        $date->setTimezone(new DateTimeZone('Europe/Moscow'));
        return $date->format('d.m.Y H:i');
    } catch (Throwable $error) {
        return html_escape($value);
    }
}

function format_duration($seconds): string
{
    if ($seconds === null || $seconds === '') {
        return 'не указано';
    }

    $seconds = max(0, (int)$seconds);
    $minutes = intdiv($seconds, 60);
    $rest = $seconds % 60;

    return $minutes . ' мин ' . $rest . ' сек';
}

function build_answers_html(array $answers): string
{
    if (count($answers) === 0) {
        return '<p>Ответы не переданы.</p>';
    }

    $html = '';

    foreach ($answers as $id => $answer) {
        $isCorrect = !empty($answer['isCorrect']);
        $correctness = $isCorrect ? 'верно' : 'неверно/не выбрано';
        $color = $isCorrect ? '#17695f' : '#b4433f';
        $comment = trim((string)($answer['comment'] ?? ''));

        $html .= '<article style="padding:14px 0;border-top:1px solid #e7ded1;">';
        $html .= '<p style="margin:0 0 6px;color:#5f6d67;font-size:13px;">' . html_escape($answer['stageTitle'] ?? '') . ' · ' . html_escape($id) . '</p>';
        $html .= '<p style="margin:0 0 8px;"><strong>' . html_escape($answer['question'] ?? '') . '</strong></p>';
        $html .= '<p style="margin:0 0 4px;">Ответ: ' . html_escape($answer['selectedOptionLabel'] ?? '-') . ' ' . html_escape($answer['selectedOptionText'] ?? '') . '</p>';
        $html .= '<p style="margin:0;color:' . $color . ';">' . $correctness . '</p>';

        if ($comment !== '') {
            $html .= '<p><strong>Комментарий:</strong> ' . html_escape($comment) . '</p>';
        }

        $html .= '</article>';
    }

    return $html;
}

function build_email_html(array $submission): string
{
    $stageScores = $submission['computed_breakdown']['stageScores'] ?? [];
    $stagesHtml = '';

    if (is_array($stageScores)) {
        foreach ($stageScores as $stage) {
            $stagesHtml .= '<tr>';
            $stagesHtml .= '<td style="padding:8px 10px;border-bottom:1px solid #eee;">' . html_escape($stage['title'] ?? '') . '</td>';
            $stagesHtml .= '<td style="padding:8px 10px;border-bottom:1px solid #eee;text-align:right;"><strong>' . html_escape($stage['score'] ?? 0) . '/' . html_escape($stage['maxScore'] ?? 0) . '</strong></td>';
            $stagesHtml .= '</tr>';
        }
    }

    $answers = $submission['answers'] ?? [];
    if (!is_array($answers)) {
        $answers = [];
    }

    $html = '<div style="font-family:Arial,sans-serif;color:#17201d;line-height:1.5;">';
    $html .= '<h1 style="margin:0 0 12px;font-size:28px;">Новый результат викторины</h1>';
    $html .= '<p style="margin:0 0 18px;color:#5f6d67;">Игра «Педагогический лайфхак»</p>';
    $html .= '<table style="width:100%;max-width:680px;border-collapse:collapse;margin-bottom:18px;background:#fffaf1;border:1px solid #ded6c9;">';
    $html .= '<tr><td style="padding:10px;">ФИО</td><td style="padding:10px;"><strong>' . html_escape($submission['full_name'] ?? '') . '</strong></td></tr>';
    $html .= '<tr><td style="padding:10px;">Номинация</td><td style="padding:10px;">' . html_escape($submission['nomination'] ?? '') . '</td></tr>';
    $html .= '<tr><td style="padding:10px;">Завершено</td><td style="padding:10px;">' . format_date($submission['finished_at'] ?? null) . '</td></tr>';
    $html .= '<tr><td style="padding:10px;">Время прохождения</td><td style="padding:10px;">' . format_duration($submission['time_spent_seconds'] ?? null) . '</td></tr>';
    $html .= '<tr><td style="padding:10px;">Автоматический балл</td><td style="padding:10px;"><strong>' . html_escape($submission['auto_score'] ?? 0) . '/' . html_escape($submission['auto_max_score'] ?? 0) . '</strong></td></tr>';
    $html .= '<tr><td style="padding:10px;">Творчество</td><td style="padding:10px;">до ' . html_escape($submission['manual_max_score'] ?? 5) . ' баллов вручную</td></tr>';
    $html .= '</table>';

    if ($stagesHtml !== '') {
        $html .= '<h2 style="font-size:20px;margin:20px 0 8px;">Баллы по этапам</h2>';
        $html .= '<table style="width:100%;max-width:680px;border-collapse:collapse;margin-bottom:18px;">' . $stagesHtml . '</table>';
    }

    $html .= '<h2 style="font-size:20px;margin:20px 0 8px;">Творческий ответ</h2>';
    $html .= '<div style="max-width:680px;padding:14px;border:1px solid #ded6c9;background:#fffdf8;white-space:pre-wrap;">' . html_escape($submission['creative_answer'] ?? 'Ответ не заполнен.') . '</div>';
    $html .= '<h2 style="font-size:20px;margin:24px 0 8px;">Ответы</h2>';
    $html .= '<div style="max-width:680px;">' . build_answers_html($answers) . '</div>';
    $html .= '</div>';

    return $html;
}

function dedupe_key(array $submission): string
{
    if (!empty($submission['attempt_id'])) {
        return 'attempt:' . (string)$submission['attempt_id'];
    }

    return 'fallback:' . implode('|', [
        $submission['full_name'] ?? '',
        $submission['nomination'] ?? '',
        $submission['started_at'] ?? '',
        $submission['creative_answer'] ?? '',
        $submission['auto_score'] ?? '',
    ]);
}

function with_dedupe_lock(string $key, callable $callback): array
{
    $path = __DIR__ . '/email-dedupe.json';
    $handle = fopen($path, 'c+');

    if (!$handle) {
        return $callback();
    }

    try {
        flock($handle, LOCK_EX);
        $raw = stream_get_contents($handle);
        $items = $raw ? json_decode($raw, true) : [];
        if (!is_array($items)) {
            $items = [];
        }

        $now = time();
        foreach ($items as $itemKey => $item) {
            if ($now - (int)($item['created_at'] ?? 0) > 86400) {
                unset($items[$itemKey]);
            }
        }

        if (isset($items[$key])) {
            return ['duplicate' => true, 'id' => $items[$key]['email_id'] ?? null];
        }

        $result = $callback();

        if (!empty($result['ok'])) {
            $items[$key] = [
                'created_at' => $now,
                'email_id' => $result['id'] ?? null,
            ];

            ftruncate($handle, 0);
            rewind($handle);
            fwrite($handle, json_encode($items, JSON_UNESCAPED_UNICODE));
        }

        return $result;
    } finally {
        flock($handle, LOCK_UN);
        fclose($handle);
    }
}

function send_resend(array $config, array $submission): array
{
    $apiKey = trim((string)$config['RESEND_API_KEY']);
    $recipients = split_recipients((string)$config['TEACHER_EMAIL']);

    if ($apiKey === '' || count($recipients) === 0) {
        return ['ok' => false, 'status' => 500, 'error' => 'Email service is not configured'];
    }

    $payload = json_encode([
        'from' => $config['RESEND_FROM_EMAIL'],
        'to' => $recipients,
        'subject' => 'Викторина: ' . ($submission['full_name'] ?? 'новый участник'),
        'html' => build_email_html($submission),
    ], JSON_UNESCAPED_UNICODE);

    $headers = [
        'Authorization: Bearer ' . $apiKey,
        'Content-Type: application/json',
    ];

    if (function_exists('curl_init')) {
        $curl = curl_init('https://api.resend.com/emails');
        curl_setopt_array($curl, [
            CURLOPT_POST => true,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 20,
        ]);

        $body = curl_exec($curl);
        $error = curl_error($curl);
        $status = (int)curl_getinfo($curl, CURLINFO_HTTP_CODE);
        curl_close($curl);

        if ($body === false) {
            return ['ok' => false, 'status' => 502, 'error' => $error ?: 'Resend request failed'];
        }
    } else {
        $context = stream_context_create([
            'http' => [
                'method' => 'POST',
                'header' => implode("\r\n", $headers),
                'content' => $payload,
                'timeout' => 20,
                'ignore_errors' => true,
            ],
        ]);
        $body = file_get_contents('https://api.resend.com/emails', false, $context);
        $statusLine = $http_response_header[0] ?? '';
        preg_match('/\s(\d{3})\s/', $statusLine, $matches);
        $status = isset($matches[1]) ? (int)$matches[1] : 0;
    }

    $decoded = json_decode((string)$body, true);
    if (!is_array($decoded)) {
        $decoded = [];
    }

    if ($status < 200 || $status >= 300) {
        return [
            'ok' => false,
            'status' => 502,
            'error' => $decoded['message'] ?? 'Resend request failed',
            'details' => $decoded,
        ];
    }

    return [
        'ok' => true,
        'status' => 200,
        'id' => $decoded['id'] ?? null,
        'result' => $decoded,
    ];
}

$input = json_decode(file_get_contents('php://input') ?: '{}', true);
if (!is_array($input)) {
    $input = [];
}

$submission = $input['submission'] ?? $input;
if (!is_array($submission)) {
    http_response_code(400);
    echo json_encode(['error' => 'Invalid submission'], JSON_UNESCAPED_UNICODE);
    exit;
}

$config = read_config();
$key = dedupe_key($submission);
$result = with_dedupe_lock($key, fn() => send_resend($config, $submission));

if (!empty($result['duplicate'])) {
    echo json_encode([
        'ok' => true,
        'duplicate' => true,
        'result' => ['id' => $result['id'] ?? null],
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

if (empty($result['ok'])) {
    http_response_code((int)($result['status'] ?? 502));
    echo json_encode([
        'error' => $result['error'] ?? 'Resend request failed',
        'details' => $result['details'] ?? null,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

echo json_encode([
    'ok' => true,
    'result' => $result['result'] ?? ['id' => $result['id'] ?? null],
], JSON_UNESCAPED_UNICODE);
