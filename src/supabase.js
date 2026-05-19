import { API_BASE_URL } from "./config.js";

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

function getEndpointCandidates(path) {
  const isLiveServer =
    window.location.hostname === "127.0.0.1" && window.location.port === "5500";

  if (API_BASE_URL || isLiveServer) {
    const endpointBase = API_BASE_URL || "http://localhost:5173";
    return [`${endpointBase}${path}`];
  }

  return [path, path.replace("/api/", "/").replace("-result-email", "-result-email.php").replace("save-submission", "save-submission.php")];
}

async function postJsonWithFallback(path, payload, label) {
  const endpoints = getEndpointCandidates(path);
  let lastError = null;

  for (const endpoint of endpoints) {
    try {
      const response = await withTimeout(
        fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(payload)
        }),
        15000,
        label
      );
      const details = await response.json().catch(() => ({}));

      if (response.ok && details.ok) {
        return details;
      }

      lastError = new Error(details.details?.message || details.error || `${label} failed`);

      if (response.ok && !details.ok && endpoint === endpoints[0] && endpoints.length > 1) {
        continue;
      }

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

  throw lastError || new Error(`${label} failed`);
}

async function saveSubmissionToDatabase(submission) {
  return postJsonWithFallback("/api/save-submission", { submission }, "Сохранение результата");
}

async function sendResultEmail(submission) {
  const details = await postJsonWithFallback("/api/send-result-email", { submission }, "Отправка письма");
  return details.result || null;
}

export async function saveSubmission(submission) {
  let databaseError = null;
  let emailError = null;
  let emailResult = null;
  let databaseResult = null;
  let localSubmission = null;

  try {
    databaseResult = await saveSubmissionToDatabase(submission);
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
    throw new Error(`База данных: ${databaseError.message}. Email: ${emailError.message}`);
  }

  const mode = databaseError ? "partial" : "database";
  const message = databaseError
    ? "Результат отправлен на почту, но база данных не ответила. Локальная копия сохранена в этом браузере."
    : emailError
      ? "Результат сохранен в базе данных, но письмо не отправилось."
      : "Результат сохранен в базе данных и продублирован на почту.";

  return {
    mode,
    data: {
      created_at: new Date().toISOString(),
      database_saved: !databaseError,
      database_error: databaseError?.message || null,
      database_id: databaseResult?.result?.id || databaseResult?.id || null,
      local_id: localSubmission?.id || null,
      email_sent: !emailError,
      email_error: emailError?.message || null,
      email_id: emailResult?.id || null
    },
    message
  };
}
