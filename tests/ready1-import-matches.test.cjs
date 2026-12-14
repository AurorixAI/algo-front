// READY-1 ALGO-80 step 5 (no browser): the pure functions of the list «Проверьте совпадения» (`lib/import-check.ts`) on the SAMPLES OF THE SERVER (tests/fixtures/logB/c3v_*.json, copied from auth-service-rp
// tests/fixtures/logicb), the counters of the samples, the state of the result, and the guards of the screen's own words (LESSONS 143, 259): the answers of the person, the ready maps of the actions, «Отменить»,
// the answers kept or dropped after a new list, the three refusals, the next row.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

require.extensions[".ts"] = (mod, filename) => {
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, filename);
};
const C = require("../src/lib/import-check.ts");
const R = require("../src/lib/import-report.ts");
const root = path.join(__dirname, "..");
const FIX = path.join(root, "tests", "fixtures", "logB");
const sample = (name) => JSON.parse(fs.readFileSync(path.join(FIX, `${name}.json`), "utf8"));
const { withKeys } = require("./helpers/import-matches-fake.cjs");
/** the sample of the server as the contract 62.3 gives it: the ready maps carry `key` = the `row_key` of their row */
const v = (name) => withKeys(sample(`c3v_${name}`));
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("the counters of every sample of the server add up: total = enrolled + unchanged + skipped + pending; the screen reads them as they are", () => {
  const names = fs.readdirSync(FIX).filter((file) => /^c3(v_(preview|commit)_.*|_commit_.*|_preview_ok)\.json$/.test(file));
  assert.ok(names.length >= 9, `the samples of the server: ${names.length}`);
  for (const file of names) {
    const one = JSON.parse(fs.readFileSync(path.join(FIX, file), "utf8"));
    if (!one.counts || one.counts.students_total === undefined) continue;
    const input = R.importOutcomeInput(one.counts);
    const parts = input.added + input.unchanged + input.skipped + (one.counts.students_pending ?? 0);
    assert.equal(input.total, parts, `${file}: ${JSON.stringify(input)}`);
    assert.ok(input.failed <= input.skipped, file);
  }
  assert.equal(v("preview_s2_matches").counts.students_pending, 5);
});

test("the samples of the server are of ONE shape: every row has the fields of the contract; `students_pending` is the number of rows that need an answer", () => {
  const fields = ["row", "full_name", "group", "file_line", "view", "similar", "question", "options", "chosen", "chosen_by", "second", "required", "situation", "situation_title", "summary", "result"];
  for (const file of fs.readdirSync(FIX).filter((name) => /^c3v_/.test(name))) {
    const one = JSON.parse(fs.readFileSync(path.join(FIX, file), "utf8"));
    for (const row of one.review) {
      for (const field of fields) assert.ok(field in row, `${file}: row ${row.row} has ${field}`);
      assert.ok(["compare", "short"].includes(row.view), `${file}: ${row.view}`);
      assert.ok([null, "default", "answer"].includes(row.chosen_by), `${file}: ${row.chosen_by}`);
    }
    assert.equal(C.leftRows(one.review, new Set()).length, one.counts.students_pending, `${file}: the rows that need an answer = students_pending`);
    for (const situation of one.situations) for (const key of ["key", "title", "note", "count", "actions"]) assert.ok(key in situation, `${file}: situation ${key}`);
  }
});

test("the result after a write the server accepted: the rows are added, unchanged or skipped, none waits; «Готово» whenever nothing was skipped", () => {
  const out = (a, u, s, o = 0, f = 0) => R.importOutcome({ added: a, unchanged: u, skipped: s, failed: f, openings: o, total: a + u + s });
  assert.deepEqual(out(24, 0, 0, 5), { tone: "success", title: "Готово: добавлено 24", sub: "Оплата или долг из файла внесены: 5 учеников" });
  assert.deepEqual(out(16, 4, 2), { tone: "warning", title: "Добавлено 16 из 22", sub: "Уже в своих группах: 4 · не добавлено: 2" });
  assert.deepEqual(out(0, 0, 3), { tone: "warning", title: "Никто не добавлен", sub: "Не добавлено: 3" });
  assert.deepEqual(R.importOutcome({ added: 20, unchanged: 4, skipped: 0, failed: 0, openings: 0, total: 24 }), { tone: "success", title: "Готово: добавлено 20", sub: "Уже в своих группах: 4" });
  assert.equal("pending" in R.importOutcomeInput({ students_total: 9, students_enrolled: 2, students_unchanged: 3, students_skipped: 4, students_failed: 1, openings: 7 }), false, "the result has no waiting rows");
  assert.doesNotMatch(read("src/lib/import-report.ts"), /ждут ответа|(?<!students_)pending|importCountsBalance|isInformational/, "the dead branches and helpers are gone (the counter `students_pending` of the server is read by `nothingToWrite`, 51.2)");
});

// the rows of the plan of the sample «s2» (the ids of the students are the sample's: they are generated apart, none is written here)
const plan = (name = "preview_s2_matches") => {
  const sampleOf = v(name);
  const by = (pred) => sampleOf.review.find(pred);
  return { sample: sampleOf, one: by((r) => r.situation === "similar" && r.options.length === 2), many: by((r) => r.situation === "similar" && r.options.length === 3), twin: by((r) => r.situation === "similar_row"), short: sampleOf.review.filter((r) => r.view === "short") };
};

test("the form field `decisions`: {plan_token, answers {row: {who, second_group, key}}} (62.1: the key of the row the answer was given on); none before the first answer and without a token; empty answers are not sent", () => {
  const { sample: preview, one, short } = plan();
  assert.equal(C.buildDecisions(undefined, {}), undefined);
  assert.deepEqual(JSON.parse(C.buildDecisions(preview.plan_token, {})), { plan_token: preview.plan_token, answers: {} });
  const who = one.options[0].key;
  const skip = short[0].row;
  const sent = JSON.parse(C.buildDecisions(preview.plan_token, { [one.row]: { who, second_group: null, key: one.row_key }, [skip]: { who: null, second_group: "skip", key: short[0].row_key }, 99: { who: null, second_group: null, key: "k99" } }));
  assert.deepEqual(sent, { plan_token: preview.plan_token, answers: { [one.row]: { who, second_group: null, key: one.row_key }, [skip]: { who: null, second_group: "skip", key: short[0].row_key } } });
});

test("putAnswer (62.5): a part replaces the old one, the other part stays; the key is the key of the row the answer is given on - a part ADDED to an answer keeps the key of that answer; an answer left empty is no answer; the input is not changed", () => {
  const start = Object.freeze({ 7: Object.freeze({ who: "student:A", second_group: "add:A", key: "k-old" }) });
  assert.deepEqual(C.putAnswer(start, 7, { second_group: "skip" }, "k-now", true)[7], { who: "student:A", second_group: "skip", key: "k-old" }, "the second group on top of «Это он»: the first part was given on the OLD version of the row");
  assert.deepEqual(C.putAnswer(start, 7, { who: "new", second_group: null }, "k-now")[7], { who: "new", second_group: null, key: "k-now" }, "a whole new answer is given on the list on screen now");
  assert.deepEqual(C.putAnswer({ 7: { who: "new", second_group: null, key: "k" } }, 7, { who: null }, "k"), {}, "nothing left: the row has no answer");
  assert.deepEqual(C.putAnswer({}, 21, { second_group: "add:B" }, "k21", true), { 21: { who: null, second_group: "add:B", key: "k21" } });
});

test("the ready actions: the map of the server goes in AS IT IS (nothing is worked out on the screen); «Отменить» gives the former answers back, rows without an answer go back to none", () => {
  const { sample: preview, one, short } = plan();
  const second = preview.situations.find((x) => x.key === "second_group");
  const addAll = second.actions.find((x) => x.label.startsWith("Добавить всех"));
  const [r1, r2] = short.map((r) => String(r.row));
  const before = { [r1]: { who: null, second_group: "skip", key: "k-r1-old" }, [one.row]: { who: one.options[0].key, second_group: null, key: one.row_key } };
  const done = C.applyAction(before, addAll);
  assert.deepEqual(done.answers[r1], addAll.answers[r1], "62.3: the key of the map is the server's own, copied as it is");
  assert.deepEqual(done.answers[r2], addAll.answers[r2]);
  assert.deepEqual(done.answers[one.row], before[one.row], "the rows outside the map stay");
  assert.deepEqual(done.former, { [r1]: before[r1], [r2]: undefined });
  assert.deepEqual(C.undoAction(done.answers, done.former), before, "the former answers are back WITH the keys they had (62.5: nothing is renewed, the server judges); the second row had none");
  // «Для 1 из 2»: only the rows of its map
  const some = preview.situations.find((x) => x.key === "similar").actions.find((x) => x.scope_text.startsWith("Для 1 из 2"));
  assert.deepEqual(Object.keys(C.applyAction({}, some).answers), Object.keys(some.answers));
  assert.deepEqual(Object.keys(some.answers), [String(one.row)], "the action is not for the row with several options");
  // every action of every sample: the keys of its map are rows of the list, the keys of the answers are the options of the row
  for (const name of ["preview_s2_matches", "preview_s3_group_a", "preview_s4_second_all", "preview_s5_answered", "commit_questions_changed"]) {
    const one2 = v(name);
    for (const situation of one2.situations) for (const action of situation.actions) for (const [row, answer] of Object.entries(action.answers)) {
      const found = one2.review.find((r) => String(r.row) === row);
      assert.ok(found, `${name}: row ${row}`);
      if (answer.who) assert.ok(found.options.some((o) => o.key === answer.who), `${name}: ${row} who ${answer.who}`);
      if (answer.second_group) assert.ok((found.second?.options ?? []).some((o) => o.key === answer.second_group), `${name}: ${row} second ${answer.second_group}`);
    }
  }
});

test("removeRows (62.5): the screen takes off EXACTLY the rows the server named (`dropped_rows` / `changed_rows`) - no comparison of keys here; `dropChanged`, `rowKeysOf`, `reconcile` and `pruneByOptions` are gone", () => {
  assert.equal(C.reconcile, undefined);
  assert.equal(C.pruneByOptions, undefined, "the old rule «keep the answer when its key is among the options» is deleted: «new» is always among them");
  assert.equal(C.dropChanged, undefined, "62.5: the screen does not compare keys itself");
  assert.equal(C.rowKeysOf, undefined);
  assert.doesNotMatch(code(read("src/components/import/import-modal.tsx")), /reconcile|pruneByOptions|dropChanged|answeredAt|rowKeysOf/);
  const answers = { 2: { who: "new", second_group: null, key: "a" }, 3: { who: "student:x", second_group: null, key: "b" }, 4: { who: null, second_group: "skip", key: "c" } };
  const out = C.removeRows(answers, [3, 98]);
  assert.deepEqual(Object.keys(out.answers), ["2", "4"], "row 3 goes; 98 (no answer on the screen) is not an error");
  assert.deepEqual(out.removed, ["3"]);
  assert.deepEqual(C.removeRows(answers, undefined), { answers, removed: [] }, "the server named nothing: nothing goes");
  assert.deepEqual(C.removeRows(answers, []).answers, answers);
  assert.deepEqual(Object.keys(answers), ["2", "3", "4"], "the input is not changed");
  assert.equal(C.removedWords([3]), "Ответ в строке 3 снят — проверьте его.");
  assert.equal(C.removedWords([5, 3]), "Ответы в строках 3, 5 сняты — проверьте их.");
  assert.equal(C.rowsLimitWords(1000), "до\u00a01\u00a0000\u00a0строк\u00a0на\u00a0лист");
});

test("shownWho / shownSecond: the answer just given, else what the server put (its default too)", () => {
  const row = v("preview_s1_repeat").review[0];
  assert.equal(C.shownWho(row, undefined), row.chosen);
  assert.equal(C.shownWho(row, { who: "new", second_group: null }), "new");
  const short = v("preview_s5_answered").review.find((r) => r.view === "short");
  assert.equal(C.shownSecond(short, undefined), short.second.chosen);
  assert.equal(C.shownSecond(short, { who: null, second_group: "skip" }), "skip");
});

test("the groups: the situations of the server in its order, the rows of each in the order of the list; a row of an unnamed situation goes to a group of its own title", () => {
  const one = v("preview_s3_group_a");
  const groups = C.groupRows(one.review, one.situations);
  assert.deepEqual(groups.map((g) => [g.key, g.title, g.count, g.rows.length]), one.situations.map((x) => [x.key, x.title, x.count, one.review.filter((r) => r.situation === x.key).length]));
  assert.deepEqual(groups.map((g) => g.key), ["similar", "similar_row", "second_group", "already_here"]);
  const odd = C.groupRows([{ ...one.review[0], situation: "x_new", situation_title: "Новая ситуация" }], []);
  assert.deepEqual(odd.map((g) => [g.key, g.title, g.count]), [["x_new", "Новая ситуация", 1]]);
  const repeat = v("preview_s1_repeat");
  assert.deepEqual(C.groupRows(repeat.review, repeat.situations).map((g) => g.key), [C.SITUATION_ALREADY_HERE]);
});

test("the next row: the first row of the list that still needs an answer (the server's `required`)", () => {
  const s2 = v("preview_s2_matches");
  assert.equal(C.leftRows(s2.review, new Set())[0].row, s2.review.find((r) => r.required).row);
  const s4 = v("preview_s4_second_all");
  assert.equal(C.leftRows(s4.review, new Set())[0].row, s4.review.find((r) => r.required).row);
  assert.equal(C.leftRows(v("preview_s5_answered").review, new Set())[0], undefined);
  assert.equal(C.leftRows(undefined, new Set())[0], undefined);
  assert.equal(C.leftRows(v("preview_s3_group_a").review, new Set()).length, v("preview_s3_group_a").counts.students_pending);
});

test("39.2: a row whose answer differs from the answer the plan was counted for is stale and is not among the rows that wait; the same answer (an empty one and none too) is not stale", () => {
  const s2 = v("preview_s2_matches");
  const a = s2.review.find((r) => r.required);
  const answers = { [a.row]: { who: "new", second_group: null } };
  assert.deepEqual([...C.staleRows(s2.review, answers, {})], [a.row]);
  assert.deepEqual([...C.staleRows(s2.review, answers, answers)], []);
  assert.deepEqual([...C.staleRows(s2.review, { [a.row]: { who: null, second_group: null } }, {})], [], "an empty answer is no answer");
  assert.equal(C.leftRows(s2.review, C.staleRows(s2.review, answers, {})).length, s2.counts.students_pending - 1);
});

test("39.4: a ready action stands only over a map of 3 rows and more (the samples cover 1-2: no button)", () => {
  const s2 = v("preview_s2_matches");
  const row = (n) => ({ [n]: { who: "new", second_group: null } });
  assert.deepEqual(C.massActions([{ label: "x", scope_text: "", answers: { ...row(1), ...row(2) } }, { label: "y", scope_text: "", answers: { ...row(1), ...row(2), ...row(3) } }]).map((x) => x.label), ["y"]);
  assert.equal(C.groupRows(s2.review, s2.situations).every((g) => g.actions.length === 0), true);
});

test("41.3: a ready action also needs to CHANGE an answer: a map already in the answers (the defaults of the server count) is not shown; one rule, no key of a situation in the code", () => {
  const s2 = v("preview_s2_matches");
  const rows = [2, 3, 4].map((n) => ({ ...s2.review.find((r) => r.row === 2), row: n, chosen: null, second: null }));
  const map = (who) => Object.fromEntries(rows.map((r) => [String(r.row), { who, second_group: null }]));
  const actions = [{ label: "new", scope_text: "", answers: map("new") }, { label: "same", scope_text: "", answers: map(rows[0].options[0].key) }];
  const names = (answers, review = rows) => C.massActions(actions, review, answers).map((a) => a.label);
  assert.deepEqual(names({}), ["new", "same"], "nothing answered: both change something");
  assert.deepEqual(names(map("new")), ["same"], "the map «new» is in the answers: gone");
  assert.deepEqual(names({ ...map("new"), "3": { who: rows[1].options[0].key, second_group: null } }), ["new", "same"], "one row answered otherwise: the map changes it again");
  // the default of the server counts as the current answer: rows that already stand on «same» by default need no button for «same»
  const byDefault = rows.map((r) => ({ ...r, chosen: rows[0].options[0].key, chosen_by: "default" }));
  assert.deepEqual(names({}, byDefault.map((r, i) => ({ ...r, options: [{ ...r.options[0], key: rows[0].options[0].key }, ...r.options.slice(1)], row: rows[i].row }))), ["new"]);
  // the second answer of the map counts the same way: the server's chosen second group is the current one
  const second = rows.map((r) => ({ ...r, chosen: "student:x", second: { question: "q", options: [], chosen: "add:x" } }));
  const sec = [{ label: "add", scope_text: "", answers: Object.fromEntries(rows.map((r) => [String(r.row), { who: "student:x", second_group: "add:x" }])) }];
  assert.deepEqual(C.massActions(sec, second, {}).map((a) => a.label), [], "the rows already say «add»");
  assert.deepEqual(C.massActions(sec, second, { "2": { who: "student:x", second_group: "skip" } }).map((a) => a.label), ["add"], "one row says «skip»");
  assert.deepEqual(C.groupRows(second, [{ key: "similar", title: "t", note: "", count: 3, actions: sec }], {}).map((g) => g.actions.length), [0]);
});

test("44.1: applyAction leaves a row whose answer is not counted yet (stale) as it is: no «Это он», no consent over the person's «Новый»", () => {
  const action = { label: "Добавить всех 3", scope_text: "", answers: Object.fromEntries([5, 6, 7].map((n) => [String(n), { who: `student:${n}`, second_group: `add:${n}`, key: `k${n}` }])) };
  const answers = { "7": { who: "new", second_group: null, key: "k7" } };
  const done = C.applyAction(answers, action, new Set([7]));
  assert.deepEqual(done.answers["7"], { who: "new", second_group: null, key: "k7" }, "row 7 stays «Новый»");
  assert.deepEqual(done.answers["5"], { who: "student:5", second_group: "add:5", key: "k5" }, "the key of the map is copied as it is");
  assert.deepEqual(Object.keys(done.former).sort(), ["5", "6"], "«Отменить» gives back only what the action touched");
  assert.deepEqual(C.applyAction(answers, action).answers["7"], { who: "student:7", second_group: "add:7", key: "k7" }, "without the set the map goes in as it was");
});

test("the refusals of the write: QUESTIONS_PENDING / QUESTIONS_CHANGED / QUESTIONS_INVALID with the server's words; they are not a defect of the file", () => {
  for (const [name, code] of [["commit_questions_pending", "QUESTIONS_PENDING"], ["commit_questions_changed", "QUESTIONS_CHANGED"], ["commit_questions_invalid", "QUESTIONS_INVALID"]]) {
    const issue = v(name).issues.find((x) => x.code === code);
    assert.ok(issue, `${name} carries ${code}`);
    assert.deepEqual(C.questionsRefusal(v(name).issues), { code, message: issue.message });
    assert.deepEqual(C.fileIssues(v(name).issues), v(name).issues.filter((x) => x.code !== code), name);
  }
  assert.equal(C.questionsRefusal([{ code: "GROUP_NO_PRICE", message: "x" }]), null);
  assert.equal(C.fileIssues([{ code: "GROUP_NO_PRICE" }, ...v("commit_questions_invalid").issues.filter((x) => x.code === "QUESTIONS_INVALID")]).length, 1);
});

test("the screen adds nothing up and writes no rule of its own (LESSONS 143, 259): no arithmetic on the counters, no sentence of the server copied into the code", () => {
  const src = ["src/components/import/import-modal.tsx", "src/components/import/import-matches.tsx", "src/lib/import-check.ts", "src/lib/use-import-check.ts"].map((file) => code(read(file))).join("\n");
  assert.doesNotMatch(src, /students_(enrolled|unchanged|skipped|pending)\s*[-+]/, "no sum of the counters");
  // every string the server sends in the samples (labels, questions, notes, summaries, results, titles) is NOT in the code of the screen
  const words = new Set();
  for (const file of fs.readdirSync(FIX).filter((name) => /^c3(v_.*|_preview_ok|_commit_.*)\.json$/.test(name))) {
    const one = JSON.parse(fs.readFileSync(path.join(FIX, file), "utf8"));
    for (const row of one.review ?? []) {
      for (const text of [row.question, row.situation_title, row.summary, row.result, row.second?.question, ...(row.options ?? []).flatMap((o) => [o.label, o.hint]), ...(row.second?.options ?? []).map((o) => o.label)]) if (text) words.add(text);
    }
    for (const situation of one.situations ?? []) for (const text of [situation.title, situation.note, ...situation.actions.flatMap((a) => [a.label, a.scope_text])]) if (text) words.add(text);
    for (const issue of one.issues ?? []) if (issue.message) words.add(issue.message);
  }
  assert.ok(words.size > 40, `the words of the server: ${words.size}`);
  for (const text of words) assert.ok(!src.includes(text), `«${text}» comes from the server, not from the code`);
  // the words of the rules the server owns
  for (const rule of ["платить", "за каждую группу", "повторно не добавляем", "Добавим", "Это он", "Новый ученик", "Не добавлять", "Добавить всех", "не учитываем", "уже ходит", "уже стоят"]) assert.ok(!src.includes(rule), `the rule word «${rule}» is the server's`);
});

test("the old machinery is gone (SPEC 33.7): no cards of questions, bulk questions, «считаем теми же», overrides, partitions; the window has one list", () => {
  for (const gone of ["src/components/import/import-questions.tsx", "src/lib/import-questions.ts", "src/lib/use-import-recount.ts"]) assert.ok(!fs.existsSync(path.join(root, gone)), `${gone} is deleted`);
  const src = ["src/components/import/import-modal.tsx", "src/components/import/import-matches.tsx", "src/lib/import-check.ts", "src/lib/use-import-check.ts", "src/lib/ops-b-types.ts", "src/lib/api.ts"].map((file) => code(read(file))).join("\n");
  assert.doesNotMatch(src, /ImportQuestion|ImportPresumed|presumed|overrides|partition|selected_rows|second_steps|QuestionsSection|PresumedFold|held|result_lines|note_lines/, "nothing of the old kinds of questions is left");
});

test("the machine of the count lives in `useImportCheck` (the pause, the stale answer, the retry, `counting` off on every exit) - not in the window", () => {
  const hook = code(read("src/lib/use-import-check.ts"));
  assert.match(hook, /export function useImportCheck/);
  for (const part of [/clearTimeout/, /AbortController/, /seq\.current/, /setCounting\(false\)/]) assert.match(hook, part, String(part));
  assert.equal((hook.match(/setCounting\(false\)/g) || []).length >= 3, true, "success, failure and stop all end it");
  const modal = code(read("src/components/import/import-modal.tsx"));
  for (const gone of [/useCallback/, /flight/, /seq\b/, /const live\b/, /live\.current/, /setTimeout/]) assert.doesNotMatch(modal, gone, String(gone));
  assert.match(modal, /useImportCheck\(/);
  assert.match(modal, /askConfirm\(CLOSE_WITH_ANSWERS\)/, "the common confirmation of the product");
  assert.doesNotMatch(modal, /res\.ok && pending|pending\b.*\bres\.ok/, "no check of waiting rows after an accepted write");
});

test("the types of the front know the fields of the frozen contract: review, situations, plan_token, students_pending; the window sends the answers as `decisions`", () => {
  const types = read("src/lib/ops-b-types.ts");
  const api = read("src/lib/api.ts");
  for (const field of ["students_pending?: number", "interface ImportReviewRow ", "interface ImportSituation ", "interface ImportSituationAction ", "interface ImportReviewAnswer "]) assert.ok(types.includes(field), field);
  assert.equal((api.match(/review\?: ImportReviewRow\[\]/g) || []).length, 2, "preview and commit");
  assert.equal((api.match(/situations\?: ImportSituation\[\]/g) || []).length, 2);
  assert.equal((api.match(/plan_token\?: string/g) || []).length, 2);
  const modal = read("src/components/import/import-modal.tsx");
  for (const name of ["MatchesSection", "buildDecisions", "questionsRefusal", "applyAction", "undoAction"]) assert.ok(modal.includes(name), `the window of the import uses ${name}`);
  assert.match(api, /importPreview: \(file: File, decisions\?: string, signal\?: AbortSignal\)/);
  assert.match(api, /form\.append\("decisions", decisions\)/);
});
