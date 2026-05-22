# Pedagogy Quiz Game

Игра-викторина «Педагогический лайфхак» для статического размещения на Reg.ru.

## Что используется в рабочей версии

- Страница: `index.html`
- Клиентское приложение: `src/app.bundle.js`
- Стили: `src/styles.css`
- Картинки: `assets/`
- Сохранение результатов: `save-submission.php`
- База данных: MySQL/MariaDB на хостинге Reg.ru

В рабочей версии нет отправки писем и нет runtime-запросов к внешним сервисам.

## Локальная сборка

```bash
npm install
npm run build
```

Для локального просмотра:

```bash
npm run dev
```

Откройте `http://localhost:5173`.

## Что загружать на хостинг

В папку сайта `www/pedagogika-quiz.ru` нужны только:

- `index.html`
- `assets/`
- `src/app.bundle.js`
- `src/styles.css`
- `save-submission.php`
- `db-config.php`

`db-config.php` создается на хостинге по примеру `db-config.example.php` и содержит доступы к MySQL.

## Что не загружать

- `.git/`
- `.env.local`
- `node_modules/`
- `package.json`
- `package-lock.json`
- `server.mjs`
- `mysql/`
- `db-config.example.php`
- старые файлы отправки писем

## Где смотреть результаты

Откройте ISPmanager -> `phpMyAdmin`, выберите базу данных и таблицу `quiz_submissions`.
