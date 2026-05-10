# Игра-викторина «Педагогический лайфхак»

React + Supabase приложение для конкурса «Педагог года „Царицыно“-2026».

## Запуск

```bash
node server.mjs
```

Откройте `http://localhost:5173`.

## Supabase

Проект уже подключен к Supabase:

```txt
https://xrxzmncszlnapzoumtoy.supabase.co
```

Клиент использует публичный `anon` ключ из `src/config.js`.

## Подключение Supabase заново

1. Создайте проект в Supabase.
2. Откройте `SQL Editor`.
3. Выполните файл `supabase/schema.sql`.
4. Откройте `Project Settings` -> `API`.
5. Скопируйте `Project URL` и `anon public key`.
6. Вставьте их в `src/config.js`:

```js
export const SUPABASE_URL = "https://your-project.supabase.co";
export const SUPABASE_ANON_KEY = "your-anon-key";
```

После этого попытки участников будут сохраняться в таблицу `quiz_submissions`.

## Проверка ответов

Автоматически считаются этапы «История», «Теория» и «Практика».
Комментарии к практике и творческий ответ сохраняются в Supabase для проверки преподавателем.
В таблице можно заполнить поля `manual_score`, `teacher_comment` и поменять `status` на `reviewed`.

## Баллы

- История: 5 вопросов, максимум 5 баллов.
- Теория: 5 вопросов, максимум 5 баллов.
- Практика: 3 ситуации, максимум 6 баллов по фактическому списку заданий из ТЗ.
- Творчество: проверяется вручную, максимум 5 баллов.

В файле `Описание.docx` для практики указан максимум 4 балла, но в основном ТЗ есть 3 ситуации по 2 балла. Сейчас приложение считает максимум 6 баллов.

## Email через Resend

Приложение сохраняет результат в Supabase, затем вызывает серверный endpoint
`/api/send-result-email`. Он отправляет письмо через Resend.

Настройки лежат в `.env.local`:

```txt
RESEND_API_KEY=...
TEACHER_EMAIL=...
RESEND_FROM_EMAIL=...
```

`.env.local` добавлен в `.gitignore`, потому что там хранится секретный ключ.

Если Resend возвращает ошибку вида `You can only send testing emails to your own email address`,
нужно подтвердить домен в Resend и поменять `RESEND_FROM_EMAIL` на адрес этого домена.
Без подтвержденного домена Resend отправляет тестовые письма только на email владельца аккаунта.
