import { createServer } from "node:http";
import { appendFile, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";

const root = resolve(".");
const port = Number(process.env.PORT || 5173);

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon"
};

const apiHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json; charset=utf-8"
};

const sentSubmissionKeys = new Map();
const sentSubmissionTtlMs = 24 * 60 * 60 * 1000;

async function loadEnvFile() {
  const envPath = join(root, ".env.local");

  if (!existsSync(envPath)) return;

  const contents = await readFile(envPath, "utf-8");

  contents
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .forEach((line) => {
      const separatorIndex = line.indexOf("=");
      if (separatorIndex === -1) return;

      const key = line.slice(0, separatorIndex).trim();
      const value = line.slice(separatorIndex + 1).trim().replace(/^["']|["']$/g, "");

      if (key && !process.env[key]) {
        process.env[key] = value;
      }
    });
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatDate(value) {
  if (!value) return "не указано";

  return new Intl.DateTimeFormat("ru-RU", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Moscow"
  }).format(new Date(value));
}

function formatDuration(seconds) {
  if (!seconds && seconds !== 0) return "не указано";

  const minutes = Math.floor(seconds / 60);
  const rest = Math.floor(seconds % 60);

  return `${minutes} мин ${rest} сек`;
}

function parseEmailRecipients(value) {
  return String(value || "")
    .split(",")
    .map((email) => email.trim())
    .filter(Boolean);
}

function getSubmissionDedupeKey(submission) {
  if (submission.attempt_id) {
    return `attempt:${submission.attempt_id}`;
  }

  return [
    "fallback",
    submission.full_name || "",
    submission.nomination || "",
    submission.started_at || "",
    submission.creative_answer || "",
    submission.auto_score ?? ""
  ].join("|");
}

function rememberSubmissionKey(key, emailId) {
  const now = Date.now();

  sentSubmissionKeys.set(key, {
    emailId,
    createdAt: now
  });

  for (const [existingKey, value] of sentSubmissionKeys) {
    if (now - value.createdAt > sentSubmissionTtlMs) {
      sentSubmissionKeys.delete(existingKey);
    }
  }
}

function buildAnswersHtml(answers = {}) {
  const rows = Object.entries(answers).map(([id, answer]) => {
    const correctness = answer.isCorrect ? "верно" : "неверно/не выбрано";
    const comment = answer.comment?.trim()
      ? `<p><strong>Комментарий:</strong> ${escapeHtml(answer.comment)}</p>`
      : "";

    return `
      <article style="padding:14px 0;border-top:1px solid #e7ded1;">
        <p style="margin:0 0 6px;color:#5f6d67;font-size:13px;">${escapeHtml(answer.stageTitle)} · ${escapeHtml(id)}</p>
        <p style="margin:0 0 8px;"><strong>${escapeHtml(answer.question)}</strong></p>
        <p style="margin:0 0 4px;">Ответ: ${escapeHtml(answer.selectedOptionLabel || "-")} ${escapeHtml(answer.selectedOptionText || "")}</p>
        <p style="margin:0;color:${answer.isCorrect ? "#17695f" : "#b4433f"};">${correctness}</p>
        ${comment}
      </article>
    `;
  });

  return rows.length ? rows.join("") : "<p>Ответы не переданы.</p>";
}

function buildEmailHtml(submission) {
  const stageScores = Object.values(submission.computed_breakdown?.stageScores || {});
  const stagesHtml = stageScores
    .map(
      (stage) => `
        <tr>
          <td style="padding:8px 10px;border-bottom:1px solid #eee;">${escapeHtml(stage.title)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #eee;text-align:right;"><strong>${stage.score}/${stage.maxScore}</strong></td>
        </tr>
      `
    )
    .join("");

  return `
    <div style="font-family:Arial,sans-serif;color:#17201d;line-height:1.5;">
      <h1 style="margin:0 0 12px;font-size:28px;">Новый результат викторины</h1>
      <p style="margin:0 0 18px;color:#5f6d67;">Игра «Педагогический лайфхак»</p>

      <table style="width:100%;max-width:680px;border-collapse:collapse;margin-bottom:18px;background:#fffaf1;border:1px solid #ded6c9;">
        <tr><td style="padding:10px;">ФИО</td><td style="padding:10px;"><strong>${escapeHtml(submission.full_name)}</strong></td></tr>
        <tr><td style="padding:10px;">Номинация</td><td style="padding:10px;">${escapeHtml(submission.nomination)}</td></tr>
        <tr><td style="padding:10px;">Завершено</td><td style="padding:10px;">${formatDate(submission.finished_at)}</td></tr>
        <tr><td style="padding:10px;">Время прохождения</td><td style="padding:10px;">${formatDuration(submission.time_spent_seconds)}</td></tr>
        <tr><td style="padding:10px;">Автоматический балл</td><td style="padding:10px;"><strong>${submission.auto_score ?? 0}/${submission.auto_max_score ?? 0}</strong></td></tr>
        <tr><td style="padding:10px;">Творчество</td><td style="padding:10px;">до ${submission.manual_max_score ?? 5} баллов вручную</td></tr>
      </table>

      ${
        stagesHtml
          ? `<h2 style="font-size:20px;margin:20px 0 8px;">Баллы по этапам</h2>
             <table style="width:100%;max-width:680px;border-collapse:collapse;margin-bottom:18px;">${stagesHtml}</table>`
          : ""
      }

      <h2 style="font-size:20px;margin:20px 0 8px;">Творческий ответ</h2>
      <div style="max-width:680px;padding:14px;border:1px solid #ded6c9;background:#fffdf8;white-space:pre-wrap;">${escapeHtml(
        submission.creative_answer || "Ответ не заполнен."
      )}</div>

      <h2 style="font-size:20px;margin:24px 0 8px;">Ответы</h2>
      <div style="max-width:680px;">${buildAnswersHtml(submission.answers)}</div>
    </div>
  `;
}

function getSafePath(urlPath) {
  const cleanPath = decodeURIComponent(urlPath.split("?")[0]);
  const requested = normalize(cleanPath === "/" ? "/index.html" : cleanPath);
  const absolute = resolve(join(root, requested));

  if (!absolute.startsWith(root)) {
    return join(root, "index.html");
  }

  return absolute;
}

async function readJsonBody(request) {
  const chunks = [];

  for await (const chunk of request) {
    chunks.push(chunk);
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf-8") || "{}");
}

async function writeEmailDebugLog(entry) {
  const safeEntry = {
    created_at: new Date().toISOString(),
    ...entry
  };

  await appendFile(join(root, "email-debug.log"), `${JSON.stringify(safeEntry)}\n`, "utf-8").catch(() => {});
}

async function handleEmailRequest(request, response) {
  let dedupeKey = null;

  try {
    const resendApiKey = process.env.RESEND_API_KEY;
    const teacherEmails = parseEmailRecipients(process.env.TEACHER_EMAIL);
    const fromEmail = process.env.RESEND_FROM_EMAIL || "Quiz Game <onboarding@resend.dev>";

    if (!resendApiKey || teacherEmails.length === 0) {
      response.writeHead(500, apiHeaders);
      response.end(JSON.stringify({ error: "Email service is not configured" }));
      return;
    }

    const payload = await readJsonBody(request);
    const submission = payload.submission || payload;
    dedupeKey = getSubmissionDedupeKey(submission);
    const sentSubmission = sentSubmissionKeys.get(dedupeKey);

    if (sentSubmission) {
      response.writeHead(200, apiHeaders);
      response.end(
        JSON.stringify({
          ok: true,
          duplicate: true,
          result: {
            id: sentSubmission.emailId
          }
        })
      );
      return;
    }

    sentSubmissionKeys.set(dedupeKey, {
      emailId: null,
      createdAt: Date.now(),
      pending: true
    });

    const resendResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: fromEmail,
        to: teacherEmails,
        subject: `Викторина: ${submission.full_name || "новый участник"}`,
        html: buildEmailHtml(submission)
      })
    });
    const result = await resendResponse.json().catch(() => ({}));

    if (!resendResponse.ok) {
      sentSubmissionKeys.delete(dedupeKey);

      await writeEmailDebugLog({
        ok: false,
        to: teacherEmails,
        from: fromEmail,
        participant: submission.full_name || null,
        status: resendResponse.status,
        error: result
      });

      response.writeHead(502, apiHeaders);
      response.end(JSON.stringify({ error: "Resend request failed", details: result }));
      return;
    }

    await writeEmailDebugLog({
      ok: true,
      to: teacherEmails,
      from: fromEmail,
      participant: submission.full_name || null,
      email_id: result.id || null
    });
    rememberSubmissionKey(dedupeKey, result.id || null);

    response.writeHead(200, apiHeaders);
    response.end(JSON.stringify({ ok: true, result }));
  } catch (error) {
    if (dedupeKey) {
      sentSubmissionKeys.delete(dedupeKey);
    }

    await writeEmailDebugLog({
      ok: false,
      error: error.message
    });

    response.writeHead(500, apiHeaders);
    response.end(JSON.stringify({ error: error.message }));
  }
}

const server = createServer(async (request, response) => {
  try {
    if (request.method === "OPTIONS" && request.url?.startsWith("/api/send-result-email")) {
      response.writeHead(204, apiHeaders);
      response.end();
      return;
    }

    if (request.method === "POST" && request.url?.startsWith("/api/send-result-email")) {
      await handleEmailRequest(request, response);
      return;
    }

    const filePath = getSafePath(request.url || "/");
    const targetPath = existsSync(filePath) ? filePath : join(root, "index.html");
    const data = await readFile(targetPath);
    const contentType = mimeTypes[extname(targetPath)] || "application/octet-stream";

    response.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": "no-store"
    });
    response.end(data);
  } catch (error) {
    response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    response.end(`Server error: ${error.message}`);
  }
});

await loadEnvFile();

server.listen(port, "0.0.0.0", () => {
  console.log(`Pedagogy quiz is running at http://localhost:${port}`);
});
