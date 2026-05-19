# Reg.ru MySQL Deployment

## Files to upload into `www/pedagogika-quiz.ru`

- `index.html`
- `assets/`
- `src/`
- `send-result-email.php`
- `save-submission.php`
- `resend-config.php`
- `db-config.php`

Do not upload `.git`, `.env.local`, `email-debug.log`, `server.mjs`, `package.json`, or `supabase/`.

## Create MySQL Database

1. Open ISPmanager.
2. Go to `Базы данных`.
3. Create a MySQL/MariaDB database and user.
4. Open `phpMyAdmin`.
5. Select the new database.
6. Open `SQL`.
7. Run `mysql/schema.sql`.

## Create `db-config.php`

Copy `db-config.example.php` to `db-config.php` on the hosting and fill in the real database values:

```php
<?php
return [
    'DB_HOST' => 'localhost',
    'DB_NAME' => 'database_name',
    'DB_USER' => 'database_user',
    'DB_PASSWORD' => 'database_password',
];
```

## Create `resend-config.php`

Copy `resend-config.example.php` to `resend-config.php` on the hosting and fill in the real Resend key.

If email delivery is disabled or unreliable, the quiz still saves results to MySQL.

## View Results

Open `phpMyAdmin`, select the database, then open `quiz_submissions`.
