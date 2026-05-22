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

function getSaveEndpoint() {
  return "/save-submission.php";
}

async function saveSubmissionToDatabase(submission) {
  const response = await withTimeout(
    fetch(getSaveEndpoint(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ submission })
    }),
    15000,
    "Сохранение результата"
  );
  const details = await response.json().catch(() => ({}));

  if (!response.ok || !details.ok) {
    throw new Error(details.error || "Не получилось сохранить результат");
  }

  return details;
}

export async function saveSubmission(submission) {
  let databaseResult = null;

  try {
    databaseResult = await saveSubmissionToDatabase(submission);
  } catch (error) {
    return {
      mode: "local",
      data: {
        created_at: new Date().toISOString(),
        database_saved: false,
        database_error: error.message,
        local_id: saveLocally(submission).id
      },
      message: "База данных не ответила. Локальная копия сохранена в этом браузере."
    };
  }

  return {
    mode: "database",
    data: {
      created_at: new Date().toISOString(),
      database_saved: true,
      database_error: null,
      database_id: databaseResult?.result?.id || databaseResult?.id || null,
      email_sent: false,
      email_error: null,
      email_id: null
    },
    message: "Результат сохранен в базе данных."
  };
}
