// READY-1 ALGO-80 step 4 (Э-Б, no browser): the pure functions of the questions of the import window (`lib/import-questions.ts`) and the state of the result with `students_pending` (`lib/import-report.ts`).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

require.extensions[".ts"] = (mod, filename) => {
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, filename);
};
const Qs = require("../src/lib/import-questions.ts");
const R = require("../src/lib/import-report.ts");
const root = path.join(__dirname, "..");
const fixture = (name) => JSON.parse(fs.readFileSync(path.join(root, "tests", "fixtures", "logB", `c3q_${name}.json`), "utf8"));

test("the counters of every sample of the server add up: total = enrolled + unchanged + skipped + pending (SPEC 20.2); the screen reads them as they are", () => {
  const names = fs.readdirSync(path.join(root, "tests", "fixtures", "logB")).filter((file) => /^c3(q_(preview|commit)_.*|_commit_.*|_preview_ok)\.json$/.test(file));
  assert.ok(names.length >= 20, `the samples of the server: ${names.length}`);
  for (const file of names) {
    const sample = JSON.parse(fs.readFileSync(path.join(root, "tests", "fixtures", "logB", file), "utf8"));
    if (!sample.counts || sample.counts.students_total === undefined) continue;
    const input = R.importOutcomeInput(sample.counts);
    assert.equal(input.total, input.added + input.unchanged + input.skipped + (sample.counts.students_pending ?? 0), `${file}: ${JSON.stringify(input)}`);
    assert.ok(input.failed <= input.skipped, file);
  }
  assert.equal(fixture("preview_identity").counts.students_pending, 2);
});

test("the result after a write the server accepted: the rows are added, unchanged or skipped, none waits (13.1); «Готово» whenever nothing was skipped", () => {
  const out = (a, u, s, o = 0, f = 0) => R.importOutcome({ added: a, unchanged: u, skipped: s, failed: f, openings: o, total: a + u + s });
  assert.deepEqual(out(24, 0, 0, 5), { tone: "success", title: "Готово: добавлено 24", sub: "Оплата или долг из файла внесены: 5 учеников" });
  assert.deepEqual(out(16, 4, 2), { tone: "warning", title: "Добавлено 16 из 22", sub: "Уже в своих группах: 4 · не добавлено: 2" });
  assert.deepEqual(out(0, 0, 3), { tone: "warning", title: "Никто не добавлен", sub: "Не добавлено: 3" });
  assert.deepEqual(R.importOutcome({ added: 20, unchanged: 4, skipped: 0, failed: 0, openings: 0, total: 24 }), { tone: "success", title: "Готово: добавлено 20", sub: "Уже в своих группах: 4" });
  assert.equal("pending" in R.importOutcomeInput({ students_total: 9, students_enrolled: 2, students_unchanged: 3, students_skipped: 4, students_failed: 1, openings: 7 }), false, "the result has no waiting rows");
  const source = fs.readFileSync(path.join(root, "src/lib/import-report.ts"), "utf8");
  assert.doesNotMatch(source, /ждут ответа|pending|importCountsBalance|isInformational/, "the dead branches and helpers are gone");
});

test("answerKey: the key of the texts of the server for the answer; null while the answer is not complete", () => {
  const identity = fixture("preview_identity").questions;
  const [one, two] = identity;
  assert.equal(Qs.answerKey(one, undefined), null);
  assert.equal(Qs.answerKey(one, { choice: "other" }), "other");
  assert.equal(Qs.answerKey(one, { choice: "same" }), null, "«same» leads to a second step: not complete");
  assert.equal(Qs.answerKey(one, { choice: "same", second_step: "add" }), "same:add");
  assert.equal(Qs.answerKey(one, { choice: "same", second_step: "skip" }), "same:skip");
  // two candidates: neither has a second step (one has no group - he is added, the other is already in the group)
  const k1 = two.options[0].key, k2 = two.options[1].key;
  assert.equal(Qs.answerKey(two, { choice: k1 }), k1);
  assert.equal(Qs.answerKey(two, { choice: k2 }), k2);
  assert.equal(Qs.secondStepOf(two, { choice: k1 }), null);
  assert.equal(Qs.secondStepOf(one, { choice: "same" }).options.length, 2);
  // a student transferred today: the choice is the answer, the options are the question's own
  const today = fixture("preview_transferred_today").questions[0];
  assert.equal(Qs.answerKey(today, { choice: "add" }), "add");
  assert.equal(Qs.secondStepOf(today, { choice: "add" }), null);
  // the bulk: the key is the option
  const bulk = fixture("preview_second_group_bulk").questions[0];
  assert.equal(Qs.answerKey(bulk, { choice: "all" }), "all");
});

test("the partition of a file pair: two rows from the option, three rows and more from the choices per row (a row joins the group of `joins_row` or opens a student)", () => {
  const pair = fixture("preview_file_pair").questions[0];
  assert.deepEqual(Qs.partitionOf(pair, { choice: "same" }), [[2, 3]]);
  assert.deepEqual(Qs.partitionOf(pair, { choice: "different" }), [[2], [3]]);
  assert.equal(Qs.partitionOf(pair, undefined), null);
  const triple = fixture("preview_file_triple").questions[0];
  assert.deepEqual(triple.rows, [2, 3, 4]);
  assert.equal(Qs.partitionOf(triple, { picks: { 3: "same_as:2" } }), null, "row 4 is not chosen yet");
  assert.deepEqual(Qs.partitionOf(triple, { picks: { 3: "same_as:2", 4: "other" } }), [[2, 3], [4]]);
  assert.deepEqual(Qs.partitionOf(triple, { picks: { 3: "other", 4: "same_as:3" } }), [[2], [3, 4]]);
  assert.deepEqual(Qs.partitionOf(triple, { picks: { 3: "same_as:2", 4: "same_as:3" } }), [[2, 3, 4]]);
  assert.deepEqual(Qs.partitionOf(triple, { picks: { 3: "other", 4: "other" } }), [[2], [3], [4]]);
  assert.deepEqual(Qs.partitionOf(triple, { picks: { 3: "other", 4: "same_as:2" } }), [[2, 4], [3]]);
  assert.equal(Qs.answerKey(triple, { picks: { 3: "same_as:2", 4: "other" } }), "partition");
  assert.equal(Qs.answerKey(triple, { picks: { 3: "same_as:2" } }), null);
});

test("the wire form: choice / second_step / selected_rows (by_one of the second group only, sorted) / partition (file pair); nothing is sent for an unfinished answer", () => {
  const [one] = fixture("preview_identity").questions;
  assert.deepEqual(Qs.wireAnswer(one, { choice: "other" }), { choice: "other" });
  assert.deepEqual(Qs.wireAnswer(one, { choice: "same", second_step: "skip" }), { choice: "same", second_step: "skip" });
  const bulk = fixture("preview_second_group_bulk").questions[0];
  assert.deepEqual(Qs.wireAnswer(bulk, { choice: "by_one", selected_rows: [6, 3, 4] }), { choice: "by_one", selected_rows: [3, 4, 6] });
  assert.deepEqual(Qs.wireAnswer(bulk, { choice: "all" }), { choice: "all" });
  const ib = fixture("preview_identity_bulk").questions[0];
  assert.deepEqual(Qs.wireAnswer(ib, { choice: "by_one" }), { choice: "by_one" }, "identity_bulk has no switches: no selected_rows");
  const pair = fixture("preview_file_pair").questions[0];
  assert.deepEqual(Qs.wireAnswer(pair, { choice: "different" }), { partition: [[2], [3]] });
  assert.equal(Qs.wireAnswer(fixture("preview_file_triple").questions[0], { picks: { 3: "other" } }), null);
  assert.equal(Qs.wireAnswer(one, {}), null);
});

test("the form field `decisions`: {plan_token, answers, overrides}; none before the first answer and without a token", () => {
  const preview = fixture("preview_identity");
  assert.equal(Qs.buildDecisions(undefined, preview.questions, {}, {}), undefined);
  const sent = JSON.parse(Qs.buildDecisions(preview.plan_token, preview.questions, { [preview.questions[0].id]: { choice: "other" }, gone: { choice: "x" } }, { 3: "other" }));
  assert.deepEqual(sent, { plan_token: preview.plan_token, answers: { [preview.questions[0].id]: { choice: "other" } }, overrides: { 3: "other" } });
});

test("the questions that wait are the server's word (`answered`); an answer to a question that is gone, and a row that is gone, are dropped", () => {
  const state = fixture("preview_identity");
  assert.equal(Qs.unansweredQuestions(state.questions).length, 2);
  assert.equal(Qs.unansweredQuestions(fixture("preview_identity_answered").questions).length, 0);
  assert.equal(Qs.unansweredQuestions(undefined).length, 0);
  const kept = Qs.pruneAnswers(state.questions, { [state.questions[0].id]: { choice: "other" }, gone: { choice: "other" } });
  assert.deepEqual(Object.keys(kept), [state.questions[0].id]);
  assert.deepEqual(Qs.pruneOverrides(fixture("preview_presumed").presumed, { 3: "other", 999: "other" }), { 3: "other" });
});

test("a card stays open after its answer when something stands under it (a note, the switches, the rows)", () => {
  const [one, two] = fixture("preview_identity").questions;
  assert.equal(Qs.holdsCard(one, { choice: "other" }), false);
  assert.equal(Qs.holdsCard(one, { choice: "same", second_step: "add" }), false, "this sample has no note for «same:add»");
  assert.equal(Qs.holdsCard(two, { choice: "other" }), true, "two students with one name: the note of the server stands under the answer");
  assert.equal(Qs.holdsCard(fixture("preview_second_group_bulk").questions[0], { choice: "by_one", selected_rows: [] }), true);
  assert.equal(Qs.holdsCard(fixture("preview_second_group_bulk").questions[0], { choice: "all" }), false);
  assert.equal(Qs.holdsCard(fixture("preview_file_triple").questions[0], { picks: {} }), true);
});

test("the refusals of the write: QUESTIONS_PENDING / QUESTIONS_CHANGED with the server's words; they are not a defect of the file", () => {
  // the sample `commit_questions_pending` of the server carries the code QUESTIONS_CHANGED (see the report); the code of the pending refusal is the server's own: `QUESTIONS_PENDING`
  const changed = fixture("commit_questions_changed");
  assert.equal(Qs.questionsRefusal([{ code: "QUESTIONS_PENDING", message: "Ответьте на все вопросы по файлу — ничего не записано" }]).code, "QUESTIONS_PENDING");
  assert.deepEqual(Qs.questionsRefusal(changed.issues), { code: "QUESTIONS_CHANGED", message: "Данные в центре изменились — ответьте ещё раз" });
  assert.equal(Qs.questionsRefusal([{ code: "GROUP_NO_PRICE", message: "x" }]), null);
  assert.deepEqual(Qs.fileIssues(changed.issues), []);
  assert.equal(Qs.fileIssues([{ code: "GROUP_NO_PRICE" }, ...changed.issues]).length, 1);
});

test("the screen adds nothing up and writes no text of the questions (LESSONS 143): no arithmetic on the counters, no copy of a server sentence", () => {
  const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
  const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const src = [read("src/components/import/import-modal.tsx"), read("src/components/import/import-questions.tsx"), read("src/lib/import-questions.ts")].map(code).join("\n");
  assert.doesNotMatch(src, /students_(enrolled|unchanged|skipped|pending)\s*[-+]/, "no sum of the counters");
  for (const sentence of ["Это один и тот же ученик", "Это кто-то из них", "Добавить их и в группы из файла", "Это одни и те же ученики", "Создадим для него новую карточку", "Выбрать по одному", "Решить по одному", "Тот же, что в строке", "Другой ученик", "Выбрано "]) {
    if (sentence === "Другой ученик") continue;   // the label of the row button «Другой ученик» is the screen's own frame word (the mock t7b)
    assert.ok(!src.includes(sentence), `the sentence «${sentence}» comes from the server`);
  }
});

test("22.10 the machine of the re-count lives in `useImportRecount` (the pause, the stale answer, the retry, `recalcing` off on every exit) - not in the window", () => {
  const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
  const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const hook = code(read("src/lib/use-import-recount.ts"));
  assert.match(hook, /export function useImportRecount/);
  for (const part of [/clearTimeout/, /AbortController/, /seq\.current/, /setRecalcing\(false\)/]) assert.match(hook, part, String(part));
  assert.equal((hook.match(/setRecalcing\(false\)/g) || []).length >= 3, true, "success, failure and stop all end it");
  const modal = code(read("src/components/import/import-modal.tsx"));
  for (const gone of [/useCallback/, /flight/, /seq\b/, /const live\b/, /live\.current/, /stopRecalc/, /setTimeout/]) assert.doesNotMatch(modal, gone, String(gone));
  assert.match(modal, /useImportRecount\(/);
  assert.match(modal, /askConfirm\(CLOSE_WITH_ANSWERS\)/, "22.2: the common confirmation of the product");
  assert.doesNotMatch(modal, /res\.ok && pending|pending\b.*\bres\.ok/, "22.1: no check of waiting rows after an accepted write");
});
