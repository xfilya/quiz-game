import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { API_BASE_URL, SUPABASE_ANON_KEY, SUPABASE_URL } from "./config.js";

const hasSupabaseConfig = Boolean(
  SUPABASE_URL &&
    SUPABASE_ANON_KEY &&
    !SUPABASE_URL.includes("your-project") &&
    !SUPABASE_ANON_KEY.includes("your-anon-key")
);

export const supabase = hasSupabaseConfig
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false
      }
    })
  : null;

function saveLocally(submission) {
  const localKey = "pedagogy-quiz-local-submissions";
  const existing = JSON.parse(localStorage.getItem(localKey) || "[]");
  const localSubmission = {
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    ...submission
  };

  localStorage.setItem(localKey, JSON.stringify([localSubmission, ...existing]));
  return localSubmission;
}

async function withTimeout(promise, timeoutMs, label) {
  let timeoutId;

  const timeout = new Promise((_, reject) => {
    timeoutId = window.setTimeout(() => {
      reject(new Error(`${label} не ответил за ${Math.round(timeoutMs / 1000)} секунд`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeout]);
  } finally {
    window.clearTimeout(timeoutId);
  }
}

async function sendResultEmail(submission) {
  const isLiveServer =
    window.location.hostname === "127.0.0.1" && window.location.port === "5500";
  const endpointBase = API_BASE_URL || (isLiveServer ? "http://localhost:5173" : "");
  const endpoints = API_BASE_URL || isLiveServer
    ? [`${endpointBase}/api/send-result-email`]
    : ["/api/send-result-email", "/send-result-email.php"];
  let lastError = null;

  for (const endpoint of endpoints) {
    try {
      const response = await withTimeout(
        fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ submission })
        }),
        15000,
        "Отправка письма"
      );
      const details = await response.json().catch(() => ({}));

      if (response.ok) {
        return details.result || null;
      }

      lastError = new Error(details.details?.message || details.error || "Email request failed");

      if (![404, 405].includes(response.status)) {
        break;
      }
    } catch (error) {
      lastError = error;

      if (endpoint !== endpoints[0]) {
        break;
      }
    }
  }

  throw lastError || new Error("Email request failed");
}

export async function saveSubmission(submission) {
  if (!supabase) {
    return {
      mode: "local",
      data: saveLocally(submission),
      message: "Supabase пока не подключен, результат сохранен локально в этом браузере."
    };
  }

  let databaseError = null;
  let emailError = null;
  let emailResult = null;
  let localSubmission = null;
  const databaseSubmission = { ...submission };
  delete databaseSubmission.attempt_id;

  try {
    const { error } = await withTimeout(
      supabase.from("quiz_submissions").insert(databaseSubmission),
      10000,
      "Supabase"
    );

    if (error) {
      databaseError = new Error(error.message);
    }
  } catch (error) {
    databaseError = error;
    localSubmission = saveLocally(submission);
  }

  try {
    emailResult = await sendResultEmail(submission);
  } catch (error) {
    emailError = error;
  }

  if (databaseError && emailError) {
    throw new Error(`Supabase: ${databaseError.message}. Email: ${emailError.message}`);
  }

  const mode = databaseError ? "partial" : "supabase";
  const message = databaseError
    ? "Результат отправлен на почту, но Supabase не ответил. Локальная копия сохранена в этом браузере."
    : emailError
      ? "Результат сохранен в Supabase, но письмо не отправилось."
      : "Результат отправлен на проверку и продублирован на почту.";

  return {
    mode,
    data: {
      created_at: new Date().toISOString(),
      database_saved: !databaseError,
      database_error: databaseError?.message || null,
      local_id: localSubmission?.id || null,
      email_sent: !emailError,
      email_error: emailError?.message || null,
      email_id: emailResult?.id || null
    },
    message
  };
}

export function isSupabaseReady() {
  return Boolean(supabase);
}
