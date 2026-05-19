import React, { useEffect, useMemo, useRef, useState } from "https://esm.sh/react@18.2.0";
import { createRoot } from "https://esm.sh/react-dom@18.2.0/client";
import htm from "https://esm.sh/htm@3.1.1";
import {
  AlertCircle,
  Award,
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  RotateCcw,
  Send,
  Sparkles,
  Trophy,
  UserRound
} from "https://esm.sh/lucide-react@0.468.0?deps=react@18.2.0";
import { APP_SETTINGS } from "./config.js";
import { getAutoMaxScore, getManualMaxScore, quizStages } from "./quizData.js";
import { saveSubmission } from "./supabase.js";

const html = htm.bind(React.createElement);
const STORAGE_KEY = "pedagogy-quiz-active-attempt";
const SUBMITTED_ATTEMPT_PREFIX = "pedagogy-quiz-submitted-attempt:";
const choiceStages = quizStages.filter((stage) => stage.questions);
const creativeStage = quizStages.find((stage) => stage.id === "creativity");
const autoMaxScore = getAutoMaxScore();
const manualMaxScore = getManualMaxScore();

const stageIcons = {
  history: BookOpen,
  theory: Brain,
  practice: ClipboardCheck,
  creativity: Sparkles
};

function cx(...classes) {
  return classes.filter(Boolean).join(" ");
}

function formatTime(seconds) {
  const safeSeconds = Math.max(0, seconds);
  const minutes = Math.floor(safeSeconds / 60)
    .toString()
    .padStart(2, "0");
  const rest = Math.floor(safeSeconds % 60)
    .toString()
    .padStart(2, "0");

  return `${minutes}:${rest}`;
}

function createInitialAnswers() {
  const answers = {};

  choiceStages.forEach((stage) => {
    stage.questions.forEach((question) => {
      answers[question.id] = {
        selectedOptionId: "",
        comment: ""
      };
    });
  });

  return answers;
}

function calculateScore(answers) {
  const stageScores = {};
  let autoScore = 0;
  let practiceCommentScore = 0;

  choiceStages.forEach((stage) => {
    let score = 0;
    let maxScore = 0;
    let answered = 0;

    stage.questions.forEach((question) => {
      const answer = answers[question.id] || {};
      const isCorrect = answer.selectedOptionId === question.correctOptionId;
      const hasComment = Boolean((answer.comment || "").trim());
      const questionMax = stage.id === "practice" ? 2 : 1;
      let questionScore = 0;

      if (isCorrect) {
        questionScore = stage.id === "practice" ? (hasComment ? 2 : 1) : 1;
      }

      if (stage.id === "practice" && isCorrect && hasComment) {
        practiceCommentScore += 1;
      }

      if (answer.selectedOptionId) {
        answered += 1;
      }

      score += questionScore;
      maxScore += questionMax;
    });

    stageScores[stage.id] = {
      title: stage.title,
      score,
      maxScore,
      answered,
      total: stage.questions.length
    };
    autoScore += score;
  });

  return {
    autoScore,
    autoMaxScore,
    manualMaxScore,
    practiceCommentScore,
    totalWithManualMax: autoMaxScore + manualMaxScore,
    stageScores
  };
}

function buildSubmission({ attemptId, participant, answers, creativeAnswer, startedAt, finishedAt, timeSpentSeconds }) {
  const score = calculateScore(answers);
  const normalizedAnswers = {};

  choiceStages.forEach((stage) => {
    stage.questions.forEach((question) => {
      const answer = answers[question.id] || {};
      const selectedOption = question.options.find((option) => option.id === answer.selectedOptionId);

      normalizedAnswers[question.id] = {
        stageId: stage.id,
        stageTitle: stage.title,
        question: question.prompt,
        selectedOptionId: answer.selectedOptionId || null,
        selectedOptionLabel: selectedOption?.label || null,
        selectedOptionText: selectedOption?.text || null,
        correctOptionId: question.correctOptionId,
        isCorrect: answer.selectedOptionId === question.correctOptionId,
        comment: answer.comment || ""
      };
    });
  });

  return {
    attempt_id: attemptId,
    full_name: participant.fullName.trim(),
    nomination: participant.nomination,
    started_at: startedAt,
    finished_at: finishedAt,
    time_spent_seconds: timeSpentSeconds,
    answers: normalizedAnswers,
    creative_answer: creativeAnswer.trim(),
    auto_score: score.autoScore,
    auto_max_score: score.autoMaxScore,
    manual_max_score: score.manualMaxScore,
    practice_comment_score: score.practiceCommentScore,
    computed_breakdown: score,
    status: "needs_review"
  };
}

function readStoredAttempt() {
  try {
    const rawAttempt = localStorage.getItem(STORAGE_KEY);
    return rawAttempt ? JSON.parse(rawAttempt) : null;
  } catch {
    return null;
  }
}

function createAttemptId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function getSubmittedAttemptKey(attemptId) {
  return `${SUBMITTED_ATTEMPT_PREFIX}${attemptId}`;
}

function WelcomeScreen({ participant, setParticipant, onStart }) {
  const canStart = participant.fullName.trim().length >= 3 && participant.nomination;

  return html`
    <main className="welcome-shell">
      <section className="welcome-art" aria-label="Обложка игры">
        <img src="/assets/chalkboard.svg" alt="" />
      </section>

      <section className="welcome-panel">
        <div className="eyebrow">
          <${Award} size=${18} />
          <span>${APP_SETTINGS.contestTitle}</span>
        </div>
        <h1>${APP_SETTINGS.gameTitle}</h1>
        <p className="lead">
          Викторина в 4 этапа: история, теория, практические ситуации и творческое задание.
        </p>

        <div className="meta-grid" aria-label="Параметры игры">
          <div>
            <span>Дата</span>
            <strong>${APP_SETTINGS.eventDates}</strong>
          </div>
          <div>
            <span>Время</span>
            <strong>${APP_SETTINGS.durationMinutes} минут</strong>
          </div>
          <div>
            <span>Автобаллы</span>
            <strong>${autoMaxScore}</strong>
          </div>
          <div>
            <span>Творчество</span>
            <strong>до ${manualMaxScore}</strong>
          </div>
        </div>

        <form
          className="start-form"
          onSubmit=${(event) => {
            event.preventDefault();
            if (canStart) onStart();
          }}
        >
          <label>
            <span>ФИО участника</span>
            <input
              type="text"
              value=${participant.fullName}
              placeholder="Иванова Мария Сергеевна"
              onInput=${(event) => {
                const value = event.currentTarget.value;
                setParticipant((current) => ({ ...current, fullName: value }));
              }}
            />
          </label>

          <label>
            <span>Номинация конкурса</span>
            <select
              value=${participant.nomination}
              onChange=${(event) => {
                const value = event.currentTarget.value;
                setParticipant((current) => ({ ...current, nomination: value }));
              }}
            >
              <option value="">Выберите номинацию</option>
              ${APP_SETTINGS.nominations.map(
                (nomination) => html`<option key=${nomination} value=${nomination}>${nomination}</option>`
              )}
            </select>
          </label>

          <button className="primary-action" type="submit" disabled=${!canStart}>
            <${UserRound} size=${19} />
            <span>Начать игру</span>
          </button>
        </form>

      </section>
    </main>
  `;
}

function Header({ participant, currentStageIndex, remainingSeconds, onStageSelect, score }) {
  return html`
    <header className="app-header">
      <div>
        <div className="eyebrow compact">
          <${Trophy} size=${17} />
          <span>${APP_SETTINGS.contestTitle}</span>
        </div>
        <h1>${APP_SETTINGS.gameTitle}</h1>
        <p>${participant.fullName} · ${participant.nomination}</p>
      </div>

      <div className=${cx("timer", remainingSeconds < 300 && "danger")}>
        <${Clock3} size=${19} />
        <span>${formatTime(remainingSeconds)}</span>
      </div>

      <nav className="stage-nav" aria-label="Этапы игры">
        ${quizStages.map((stage, index) => {
          const Icon = stageIcons[stage.id];
          const stageScore = score.stageScores[stage.id];
          const isActive = currentStageIndex === index;

          return html`
            <button
              key=${stage.id}
              type="button"
              className=${cx("stage-tab", isActive && "active")}
              onClick=${() => onStageSelect(index)}
            >
              <${Icon} size=${18} />
              <span>${stage.shortTitle}</span>
              ${stageScore &&
              html`<small>${stageScore.answered}/${stageScore.total}</small>`}
            </button>
          `;
        })}
      </nav>
    </header>
  `;
}

function OptionButton({ option, selected, onSelect }) {
  return html`
    <button type="button" className=${cx("option", selected && "selected")} onClick=${onSelect}>
      <span className="option-letter">${option.label}</span>
      <span>${option.text}</span>
    </button>
  `;
}

function QuestionCard({ question, answer, onAnswerChange, isPractice }) {
  return html`
    <article className="question-card">
      <div className="question-kicker">${question.title || "Вопрос"}</div>
      <h3>${question.prompt}</h3>

      <div className="options-grid">
        ${question.options.map(
          (option) => html`
            <${OptionButton}
              key=${option.id}
              option=${option}
              selected=${answer.selectedOptionId === option.id}
              onSelect=${() => onAnswerChange(question.id, { selectedOptionId: option.id })}
            />
          `
        )}
      </div>

      ${isPractice &&
      html`
        <label className="comment-field">
          <span>Комментарий к выбранному решению</span>
          <textarea
            rows="4"
            value=${answer.comment || ""}
            placeholder="Коротко объясните педагогическую логику решения..."
            onInput=${(event) => onAnswerChange(question.id, { comment: event.currentTarget.value })}
          />
        </label>
      `}
    </article>
  `;
}

function ChoiceStage({ stage, answers, onAnswerChange }) {
  return html`
    <section className="stage-panel">
      <div className="stage-heading">
        <div>
          <span className="stage-number">Этап ${quizStages.findIndex((item) => item.id === stage.id) + 1}</span>
          <h2>${stage.title}</h2>
        </div>
        <p>${stage.description}</p>
      </div>

      <div className="question-stack">
        ${stage.questions.map(
          (question) => html`
            <${QuestionCard}
              key=${question.id}
              question=${question}
              answer=${answers[question.id] || {}}
              onAnswerChange=${onAnswerChange}
              isPractice=${stage.id === "practice"}
            />
          `
        )}
      </div>
    </section>
  `;
}

function CreativityStage({ creativeAnswer, setCreativeAnswer }) {
  return html`
    <section className="stage-panel">
      <div className="stage-heading">
        <div>
          <span className="stage-number">Этап 4</span>
          <h2>${creativeStage.title}</h2>
        </div>
        <p>${creativeStage.description}</p>
      </div>

      <article className="creative-card">
        <div>
          <div className="question-kicker">Развернутый ответ</div>
          <h3>${creativeStage.task}</h3>
        </div>

        <ul className="prompt-list">
          ${creativeStage.prompts.map((prompt) => html`<li key=${prompt}>${prompt}</li>`)}
        </ul>

        <label className="comment-field large">
          <span>Ответ участника</span>
          <textarea
            rows="10"
            value=${creativeAnswer}
            placeholder="Опишите педагогическую находку, применение, результат и нюансы..."
            onInput=${(event) => setCreativeAnswer(event.currentTarget.value)}
          />
        </label>
      </article>
    </section>
  `;
}

function ProgressSummary({ answers, creativeAnswer }) {
  const answeredByStage = choiceStages.map((stage) => {
    const answered = stage.questions.filter((question) => answers[question.id]?.selectedOptionId).length;

    return {
      id: stage.id,
      title: stage.title,
      answered,
      total: stage.questions.length
    };
  });
  const answeredTotal = answeredByStage.reduce((total, stage) => total + stage.answered, 0);
  const questionTotal = answeredByStage.reduce((total, stage) => total + stage.total, 0);
  const hasCreativeAnswer = Boolean(creativeAnswer.trim());

  return html`
    <aside className="summary-panel">
      <div className="summary-card">
        <span>Прогресс прохождения</span>
        <strong>${answeredTotal}/${questionTotal}</strong>
        <p>Баллы будут показаны после отправки результата.</p>
      </div>

      ${answeredByStage.map(
        (stage) => html`
          <div className="mini-score" key=${stage.id}>
            <span>${stage.title}</span>
            <strong>${stage.answered}/${stage.total}</strong>
          </div>
        `
      )}

      <div className="mini-score">
        <span>${creativeStage.title}</span>
        <strong>${hasCreativeAnswer ? "готово" : "не заполнено"}</strong>
      </div>
    </aside>
  `;
}

function FooterControls({ currentStageIndex, setCurrentStageIndex, onSubmit, isSubmitting }) {
  const isFirst = currentStageIndex === 0;
  const isLast = currentStageIndex === quizStages.length - 1;

  return html`
    <footer className="controls">
      <button
        type="button"
        className="secondary-action"
        disabled=${isFirst || isSubmitting}
        onClick=${() => setCurrentStageIndex((current) => Math.max(0, current - 1))}
      >
        <${ChevronLeft} size=${18} />
        <span>Назад</span>
      </button>

      ${isLast
        ? html`
            <button type="button" className="primary-action" disabled=${isSubmitting} onClick=${onSubmit}>
              <${Send} size=${18} />
              <span>${isSubmitting ? "Отправляем..." : "Завершить и отправить"}</span>
            </button>
          `
        : html`
            <button
              type="button"
              className="primary-action"
              disabled=${isSubmitting}
              onClick=${() => setCurrentStageIndex((current) => Math.min(quizStages.length - 1, current + 1))}
            >
              <span>Далее</span>
              <${ChevronRight} size=${18} />
            </button>
          `}
    </footer>
  `;
}

function ResultScreen({ result, score, onReset }) {
  return html`
    <main className="result-shell">
      <section className="result-card">
        <div className=${cx("result-icon", result.data?.database_saved || result.data?.email_sent ? "success" : "local")}>
          <${result.data?.database_saved || result.data?.email_sent ? CheckCircle2 : AlertCircle} size=${34} />
        </div>
        <h1>Игра завершена</h1>
        <p>${result.message}</p>

        ${result.data?.email_id &&
        html`
          <div className="email-status success">
            <${CheckCircle2} size=${17} />
            <span>Письмо с результатом отправлено на почту.</span>
          </div>
        `}

        ${result.data?.email_error &&
        html`
          <div className="email-status warning">
            <${AlertCircle} size=${17} />
            <span>Ошибка письма: ${result.data.email_error}</span>
          </div>
        `}

        ${result.data?.database_error &&
        html`
          <div className="email-status warning">
            <${AlertCircle} size=${17} />
            <span>Supabase: ${result.data.database_error}</span>
          </div>
        `}

        <div className="result-score">
          <span>Автоматический балл</span>
          <strong>${score.autoScore}/${score.autoMaxScore}</strong>
        </div>

        <div className="review-note">
          <${Sparkles} size=${19} />
          <span>Творческое задание проверяется жюри отдельно. Итоговый максимум: ${score.totalWithManualMax} балл.</span>
        </div>

        <button type="button" className="secondary-action" onClick=${onReset}>
          <${RotateCcw} size=${18} />
          <span>Начать новую попытку</span>
        </button>
      </section>
    </main>
  `;
}

function App() {
  const storedAttempt = readStoredAttempt();
  const [participant, setParticipant] = useState(
    storedAttempt?.participant || {
      fullName: "",
      nomination: ""
    }
  );
  const [answers, setAnswers] = useState(storedAttempt?.answers || createInitialAnswers());
  const [creativeAnswer, setCreativeAnswer] = useState(storedAttempt?.creativeAnswer || "");
  const [startedAt, setStartedAt] = useState(storedAttempt?.startedAt || null);
  const [attemptId, setAttemptId] = useState(storedAttempt?.attemptId || createAttemptId());
  const [currentStageIndex, setCurrentStageIndex] = useState(storedAttempt?.currentStageIndex || 0);
  const [remainingSeconds, setRemainingSeconds] = useState(APP_SETTINGS.durationMinutes * 60);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [result, setResult] = useState(null);
  const submitInFlightRef = useRef(false);

  const score = useMemo(() => calculateScore(answers), [answers]);
  const hasStarted = Boolean(startedAt);

  useEffect(() => {
    if (!startedAt || result) return;

    const tick = () => {
      const elapsed = Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000);
      setRemainingSeconds(Math.max(0, APP_SETTINGS.durationMinutes * 60 - elapsed));
    };

    tick();
    const interval = window.setInterval(tick, 1000);

    return () => window.clearInterval(interval);
  }, [startedAt, result]);

  useEffect(() => {
    if (!hasStarted || result) return;

    const attempt = {
      participant,
      answers,
      creativeAnswer,
      startedAt,
      attemptId,
      currentStageIndex
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(attempt));
  }, [answers, attemptId, creativeAnswer, currentStageIndex, hasStarted, participant, result, startedAt]);

  useEffect(() => {
    if (hasStarted && remainingSeconds === 0 && !result && !isSubmitting) {
      handleSubmit();
    }
  }, [hasStarted, remainingSeconds, result, isSubmitting]);

  function handleStart() {
    const timestamp = new Date().toISOString();
    setAttemptId(createAttemptId());
    setStartedAt(timestamp);
    setRemainingSeconds(APP_SETTINGS.durationMinutes * 60);
  }

  function handleAnswerChange(questionId, patch) {
    setAnswers((current) => ({
      ...current,
      [questionId]: {
        ...(current[questionId] || {}),
        ...patch
      }
    }));
  }

  async function handleSubmit() {
    if (isSubmitting || submitInFlightRef.current) return;

    submitInFlightRef.current = true;
    setIsSubmitting(true);
    setSubmitError("");

    try {
      if (localStorage.getItem(getSubmittedAttemptKey(attemptId))) {
        throw new Error("Эта попытка уже была отправлена. Начните новую попытку, если нужно отправить еще один результат.");
      }

      localStorage.setItem(getSubmittedAttemptKey(attemptId), new Date().toISOString());

      const finishedAt = new Date().toISOString();
      const timeSpentSeconds = startedAt
        ? Math.min(
            APP_SETTINGS.durationMinutes * 60,
            Math.max(0, Math.floor((new Date(finishedAt).getTime() - new Date(startedAt).getTime()) / 1000))
          )
        : 0;
      const submission = buildSubmission({
        attemptId,
        participant,
        answers,
        creativeAnswer,
        startedAt,
        finishedAt,
        timeSpentSeconds
      });
      const savedResult = await saveSubmission(submission);

      localStorage.removeItem(STORAGE_KEY);
      setResult(savedResult);
    } catch (error) {
      localStorage.removeItem(getSubmittedAttemptKey(attemptId));
      setSubmitError(`Не получилось отправить результат: ${error.message}`);
    } finally {
      submitInFlightRef.current = false;
      setIsSubmitting(false);
    }
  }

  function handleReset() {
    localStorage.removeItem(STORAGE_KEY);
    setParticipant({ fullName: "", nomination: "" });
    setAnswers(createInitialAnswers());
    setCreativeAnswer("");
    setAttemptId(createAttemptId());
    setStartedAt(null);
    setCurrentStageIndex(0);
    setRemainingSeconds(APP_SETTINGS.durationMinutes * 60);
    setSubmitError("");
    setResult(null);
  }

  if (result) {
    return html`<${ResultScreen} result=${result} score=${score} onReset=${handleReset} />`;
  }

  if (!hasStarted) {
    return html`
      <${WelcomeScreen}
        participant=${participant}
        setParticipant=${setParticipant}
        onStart=${handleStart}
      />
    `;
  }

  const currentStage = quizStages[currentStageIndex];

  return html`
    <div className="app-shell">
      <${Header}
        participant=${participant}
        currentStageIndex=${currentStageIndex}
        remainingSeconds=${remainingSeconds}
        onStageSelect=${setCurrentStageIndex}
        score=${score}
      />

      ${submitError &&
      html`
        <div className="error-banner" role="alert">
          <${AlertCircle} size=${18} />
          <span>${submitError}</span>
        </div>
      `}

      <main className="game-layout">
        <div>
          ${currentStage.questions
            ? html`
                <${ChoiceStage}
                  stage=${currentStage}
                  answers=${answers}
                  onAnswerChange=${handleAnswerChange}
                />
              `
            : html`
                <${CreativityStage}
                  creativeAnswer=${creativeAnswer}
                  setCreativeAnswer=${setCreativeAnswer}
                />
              `}

          <${FooterControls}
            currentStageIndex=${currentStageIndex}
            setCurrentStageIndex=${setCurrentStageIndex}
            onSubmit=${handleSubmit}
            isSubmitting=${isSubmitting}
          />
        </div>

        <${ProgressSummary} answers=${answers} creativeAnswer=${creativeAnswer} />
      </main>
    </div>
  `;
}

createRoot(document.getElementById("root")).render(html`<${App} />`);
