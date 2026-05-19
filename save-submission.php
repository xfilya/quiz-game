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

function read_db_config(): array
{
    $configPath = __DIR__ . '/db-config.php';

    if (!is_file($configPath)) {
        throw new RuntimeException('Database config is not configured');
    }

    $config = include $configPath;
    if (!is_array($config)) {
        throw new RuntimeException('Database config is invalid');
    }

    return [
        'DB_HOST' => $config['DB_HOST'] ?? 'localhost',
        'DB_NAME' => $config['DB_NAME'] ?? '',
        'DB_USER' => $config['DB_USER'] ?? '',
        'DB_PASSWORD' => $config['DB_PASSWORD'] ?? '',
    ];
}

function normalize_datetime($value): ?string
{
    if (!$value) {
        return null;
    }

    try {
        $date = new DateTime((string)$value);
        $date->setTimezone(new DateTimeZone('Europe/Moscow'));
        return $date->format('Y-m-d H:i:s');
    } catch (Throwable $error) {
        return null;
    }
}

function require_string(array $source, string $key): string
{
    $value = trim((string)($source[$key] ?? ''));

    if ($value === '') {
        throw new InvalidArgumentException("Field {$key} is required");
    }

    return $value;
}

function json_field($value): string
{
    return json_encode($value ?? new stdClass(), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}

function connect_db(array $config): PDO
{
    $dsn = sprintf(
        'mysql:host=%s;dbname=%s;charset=utf8mb4',
        $config['DB_HOST'],
        $config['DB_NAME']
    );

    return new PDO($dsn, $config['DB_USER'], $config['DB_PASSWORD'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
}

try {
    $input = json_decode(file_get_contents('php://input') ?: '{}', true);
    if (!is_array($input)) {
        throw new InvalidArgumentException('Invalid JSON body');
    }

    $submission = $input['submission'] ?? $input;
    if (!is_array($submission)) {
        throw new InvalidArgumentException('Invalid submission');
    }

    $attemptId = trim((string)($submission['attempt_id'] ?? ''));
    $config = read_db_config();
    $pdo = connect_db($config);

    if ($attemptId !== '') {
        $existing = $pdo->prepare('select id from quiz_submissions where attempt_id = :attempt_id limit 1');
        $existing->execute(['attempt_id' => $attemptId]);
        $row = $existing->fetch();

        if ($row) {
            echo json_encode([
                'ok' => true,
                'duplicate' => true,
                'result' => ['id' => (int)$row['id']],
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }
    }

    $statement = $pdo->prepare(
        'insert into quiz_submissions (
            attempt_id,
            full_name,
            nomination,
            started_at,
            finished_at,
            time_spent_seconds,
            answers,
            creative_answer,
            auto_score,
            auto_max_score,
            manual_max_score,
            practice_comment_score,
            computed_breakdown,
            status
        ) values (
            :attempt_id,
            :full_name,
            :nomination,
            :started_at,
            :finished_at,
            :time_spent_seconds,
            :answers,
            :creative_answer,
            :auto_score,
            :auto_max_score,
            :manual_max_score,
            :practice_comment_score,
            :computed_breakdown,
            :status
        )'
    );

    $statement->execute([
        'attempt_id' => $attemptId !== '' ? $attemptId : null,
        'full_name' => require_string($submission, 'full_name'),
        'nomination' => require_string($submission, 'nomination'),
        'started_at' => normalize_datetime($submission['started_at'] ?? null),
        'finished_at' => normalize_datetime($submission['finished_at'] ?? null),
        'time_spent_seconds' => isset($submission['time_spent_seconds']) ? (int)$submission['time_spent_seconds'] : null,
        'answers' => json_field($submission['answers'] ?? []),
        'creative_answer' => (string)($submission['creative_answer'] ?? ''),
        'auto_score' => (int)($submission['auto_score'] ?? 0),
        'auto_max_score' => (int)($submission['auto_max_score'] ?? 0),
        'manual_max_score' => (int)($submission['manual_max_score'] ?? 5),
        'practice_comment_score' => (int)($submission['practice_comment_score'] ?? 0),
        'computed_breakdown' => json_field($submission['computed_breakdown'] ?? []),
        'status' => in_array(($submission['status'] ?? 'needs_review'), ['needs_review', 'reviewed', 'disqualified'], true)
            ? $submission['status']
            : 'needs_review',
    ]);

    echo json_encode([
        'ok' => true,
        'result' => ['id' => (int)$pdo->lastInsertId()],
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $error) {
    http_response_code($error instanceof InvalidArgumentException ? 400 : 500);
    echo json_encode(['error' => $error->getMessage()], JSON_UNESCAPED_UNICODE);
}
