// READY-1 ALGO-80: the server of the window of the import, played by the test.  Every text and every counter it answers is a sample of the SERVER (tests/fixtures/logB/c3*.json, copied from
// auth-service-rp tests/fixtures/logicb): the fake writes NO text of its own and adds nothing up.  What a test decides is WHICH sample the server answers with after the person's answers:
// `after(decisions, base)` returns that sample (or null: the base again, with the `answered` flags the answers complete).  The ids of the questions the sample shares with the base are
// carried over (the real server keeps an id while the data does not change; the samples are generated apart, so their ids differ).
const fs = require("node:fs");
const path = require("node:path");

const FIX = path.join(__dirname, "..", "fixtures", "logB");
const read = (file) => JSON.parse(fs.readFileSync(path.join(FIX, `${file}.json`), "utf8"));
/** A preview / commit sample of the contract: `load("preview_identity")` = c3q_preview_identity.json. */
const load = (name) => read(`c3q_${name}`);
const clone = (value) => JSON.parse(JSON.stringify(value));

/** A field of a multipart body written down by `dom-page.cjs` (`record.raw`). */
function formField(record, name) {
  const raw = record.raw || "";
  const at = raw.indexOf(`name="${name}"`);
  if (at < 0) return null;
  const start = raw.indexOf("\r\n\r\n", at) + 4;
  return raw.slice(start, raw.indexOf("\r\n--", start));
}
const decisionsOf = (record) => { const text = formField(record, "decisions"); return text ? JSON.parse(text) : null; };

/** Does the answer complete the question (the same rule as the screen's wire form: a partition, a choice, a second step, a selection). */
function complete(question, answer) {
  if (!answer) return false;
  if (question.kind === "file_pair") return Array.isArray(answer.partition);
  if (!answer.choice) return false;
  if (question.kind === "second_group_bulk" && answer.choice === "by_one") return (answer.selected_rows ?? []).length > 0;
  const step = (question.second_steps ?? []).find((one) => one.after.includes(answer.choice));
  return step ? Boolean(answer.second_step) : true;
}

/** The sample `sample` with the ids of the questions of `base` it shares (the same kind, in order) and the plan token of the base kept apart. */
function carryIds(sample, base) {
  const out = clone(sample);
  const used = new Set();
  for (const question of out.questions ?? []) {
    const same = (base.questions ?? []).find((one) => one.kind === question.kind && !used.has(one.id) && (one.rows ?? []).join() === (question.rows ?? []).join())
      ?? (base.questions ?? []).find((one) => one.kind === question.kind && !used.has(one.id));
    if (same) { question.id = same.id; used.add(same.id); }
  }
  return out;
}

/** What the server answers to the preview with `decisions`: the sample `after` returns - `sample`, or `[sample, like]` to carry the ids of `like` (a sample of an earlier state of the same plan) - else the base with the `answered` flags the answers complete. */
function counted(base, decisions, after) {
  const got = decisions && after ? after(decisions, base) : null;
  if (got) { const [sample, like] = Array.isArray(got) ? got : [got, base]; return carryIds(sample, like); }
  const out = clone(base);
  const answers = decisions?.answers ?? {};
  for (const question of out.questions ?? []) question.answered = question.answered || complete(question, answers[question.id]);
  return out;
}

/** `answer(request)` for `openPage`; `commit(decisions, request, state)` answers the write (default: the server writes and says `ok` when nothing waits, else refuses with a sample's QUESTIONS_*). */
function server(base, { after, commit } = {}) {
  return (request) => {
    if (request.path === "/auth/org/import/preview") return { json: counted(base, decisionsOf(request), after) };
    if (request.path === "/auth/org/import/commit") {
      const decisions = decisionsOf(request);
      const state = counted(base, decisions, after);
      if (commit) return commit(decisions, request, state);
      return { json: { ...state, ok: true, credentials: [], created_groups: [], issues: [] } };
    }
    return null;
  };
}

module.exports = { load, read, clone, formField, decisionsOf, counted, carryIds, complete, server };
