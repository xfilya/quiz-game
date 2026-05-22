# Reg.ru MySQL Deployment

## Files to upload into `www/pedagogika-quiz.ru`

- `index.html`
- `assets/`
- `src/app.bundle.js`
- `src/styles.css`
- `save-submission.php`
- `db-config.php`

Do not upload `.git`, `.env.local`, `email-debug.log`, `node_modules/`, `server.mjs`, `package.json`, `package-lock.json`, `mysql/`, or old email files.

Delete these files from hosting if they are still there:

- `send-result-email.php`
- `resend-config.php`
- `email-dedupe.json`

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

## View Results

Open `phpMyAdmin`, select the database, then open `quiz_submissions`.
