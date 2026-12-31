<?php
declare(strict_types=1);
function database(): PDO {
    $dsn = getenv('DB_DSN');
    if (!$dsn || !getenv('DB_USER')) throw new RuntimeException('Database configuration missing');
    return new PDO($dsn,getenv('DB_USER'),getenv('DB_PASSWORD') ?: '',[
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
}
