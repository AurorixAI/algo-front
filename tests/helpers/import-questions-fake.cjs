// READY-1 ALGO-80 step 4 (Э-Б): the server of the window of the import, played by the test.  The BASES are the samples of the contract (tests/fixtures/logB/c3q_*.json); the answer to a preview with
// `decisions` marks the questions the decisions answer (`answered`), writes the `state_text` of a bulk question and of the rows «counted as the same» the way the server does, and moves the counters
// by a fixed step per answered question (the test reads the NEW numbers from the answer - the screen adds nothing up).
const fs = require("node:fs");
const path = require("node:path");

const FIX = path.join(__dirname, "..", "fixtures", "logB");
const load = (name) => JSON.parse(fs.readFileSync(path.join(FIX, `c3q_${name}.json`), "utf8"));

/** A field of a multipart body written down by `dom-page.cjs` (`record.raw`). */
function formField(record, name) {
  const raw = record.raw || "";
  const at = raw.indexOf(`name="${name}"`);
  if (at < 0) return null;
  const start = raw.indexOf("\r\n\r\n", at) + 4;
  return raw.slice(start, raw.indexOf("\r\n--", start));
}
const decisionsOf = (record) => { const text = formField(record, "decisions"); return text ? JSON.parse(text) : null; };

function complete(question, answer) {
  if (!answer) return false;
  if (question.kind === "file_pair") return Array.isArray(answer.partition);
  if (!answer.choice) return false;
  if (question.kind === "second_group_bulk" && answer.choice === "by_one") return (answer.selected_rows ?? []).length > 0;
  const step = (question.second_steps ?? []).find((one) => one.after.includes(answer.choice));
  return step ? Boolean(answer.second_step) : true;
}

/** The preview of `base` with the decisions: what the server answers. */
function counted(base, decisions, states = {}) {
  const out = JSON.parse(JSON.stringify(base));
  const answers = decisions?.answers ?? {};
  let done = 0;
  for (const question of out.questions) {
    const answer = answers[question.id];
    question.answered = complete(question, answer);
    if (question.answered && states[question.id]) question.state_text = states[question.id];
    if (question.answered) done += 1;
    if (question.kind === "second_group_bulk" && answer?.choice === "by_one") {
      const n = (answer.selected_rows ?? []).length;
      question.state_text = n ? `Выбрано ${n} из ${question.items.length}` : `Выбрано 0 из ${question.items.length}`;
    }
  }
  const overrides = decisions?.overrides ?? {};
  for (const one of out.presumed ?? []) one.state_text = overrides[String(one.row)] === "other" ? "— создадим новую карточку" : "";
  // fixed steps: every answered question adds 1 to «Будет добавлено» and takes 1 from the waiting rows (`students_pending`)
  out.counts.students_enrolled += done;
  out.counts.students_pending = Math.max(0, out.counts.students_pending - done);
  return out;
}

/** `answer(request)` for `openPage`: the preview is counted from the decisions, the write answers `commit(decisions, request)` (default: refuses with QUESTIONS_PENDING while a question waits). */
function server(base, { commit, states } = {}) {
  return (request) => {
    if (request.path === "/auth/org/import/preview") return { json: counted(base, decisionsOf(request), states) };
    if (request.path === "/auth/org/import/commit") {
      const decisions = decisionsOf(request);
      if (commit) return commit(decisions, request, counted(base, decisions, states));
      const state = counted(base, decisions, states);
      if (state.questions.some((q) => !q.answered)) return { json: { ...state, ok: false, credentials: [], created_groups: [], issues: [{ sheet: "-", row: 0, level: "error", code: "QUESTIONS_PENDING", message: "Ответьте на все вопросы по файлу — ничего не записано" }] } };
      return { json: { ...state, ok: true, credentials: [], created_groups: [], issues: [] } };
    }
    return null;
  };
}

module.exports = { load, formField, decisionsOf, counted, server };
