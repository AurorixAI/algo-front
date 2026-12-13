// READY-1 ALGO-80 step 3 (no browser): the state of the result window (the table 13.1), the groups of reasons (13.2), the texts come from the server (13.6).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

require.extensions[".ts"] = (mod, filename) => {
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, filename);
};
const R = require("../src/lib/import-report.ts");
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const out = (added, unchanged, skipped, failed = 0, openings = 0) => R.importOutcome({ added, unchanged, skipped, failed, openings, total: added + unchanged + skipped });

test("13.1 the table of the states: tone, title, second line - every row", () => {
  // added > 0, nothing skipped: green; the second line = the non-empty parts
  assert.deepEqual(out(24, 0, 0), { tone: "success", title: "Готово: добавлено 24", sub: "" });
  assert.deepEqual(out(24, 0, 0, 0, 5), { tone: "success", title: "Готово: добавлено 24", sub: "Оплата или долг из файла внесены: 5 учеников" });
  assert.deepEqual(out(20, 4, 0), { tone: "success", title: "Готово: добавлено 20", sub: "Уже в своих группах: 4" });
  assert.deepEqual(out(20, 4, 0, 0, 1), { tone: "success", title: "Готово: добавлено 20", sub: "Уже в своих группах: 4 · Оплата или долг из файла внесены: 1 ученик" });
  // added > 0, skipped > 0: yellow
  assert.deepEqual(out(18, 4, 2), { tone: "warning", title: "Добавлено 18 из 24", sub: "Уже в своих группах: 4 · не добавлено: 2" });
  assert.deepEqual(out(18, 0, 6), { tone: "warning", title: "Добавлено 18 из 24", sub: "не добавлено: 6" });
  assert.deepEqual(out(18, 2, 4, 2), { tone: "warning", title: "Добавлено 18 из 24", sub: "Уже в своих группах: 2 · не добавлено: 4, из них 2 — из-за сбоя" });
  // added = 0, skipped > 0: yellow
  assert.deepEqual(out(0, 0, 24), { tone: "warning", title: "Никто не добавлен", sub: "Не добавлено: 24" });
  assert.deepEqual(out(0, 0, 24, 3), { tone: "warning", title: "Никто не добавлен", sub: "Не добавлено: 24, из них 3 — из-за сбоя" });
  assert.deepEqual(out(0, 4, 20), { tone: "warning", title: "Никто не добавлен", sub: "Уже в своих группах: 4 · Не добавлено: 20" });
  // nothing added, nothing skipped, some already in: grey
  assert.deepEqual(out(0, 24, 0), { tone: "neutral", title: "Новых записей нет", sub: "Все 24 ученика уже в своих группах" });
  assert.equal(R.importOutcomeInput({ students_total: 9, students_enrolled: 2, students_unchanged: 3, students_skipped: 4, students_failed: 1, openings: 7 }).total, 9);
});

test("13.1 the declension of the openings and of «все N учеников» (1, 2, 5, 21)", () => {
  for (const [n, word] of [[1, "ученик"], [2, "ученика"], [5, "учеников"], [11, "учеников"], [21, "ученик"], [22, "ученика"]]) {
    assert.equal(out(3, 0, 0, 0, n).sub, `Оплата или долг из файла внесены: ${n} ${word}`);
  }
  assert.equal(out(0, 1, 0).sub, "Ученик уже в своей группе");
  assert.equal(out(0, 2, 0).sub, "Все 2 ученика уже в своих группах");
  assert.equal(out(0, 5, 0).sub, "Все 5 учеников уже в своих группах");
  assert.equal(out(0, 21, 0).sub, "Все 21 ученик уже в своих группах");
});

test("13.1 the arithmetic: the title «из t» is the sum of the three parts", () => {
  for (const [a, u, s] of [[1, 0, 1], [10, 3, 7], [18, 4, 2], [21, 21, 1]]) assert.equal(out(a, u, s).title, `Добавлено ${a} из ${a + u + s}`);
});

const row = (n, group, kind, reason, code = "X") => ({ sheet: "Ученики", row: n, code, kind, reason, message: `${group}: ${reason}`, student: `Ученик ${n}`, group });

test("13.2 the groups of reasons: by (group, reason), the failures ONE group and first, the informational rows out; counts and declension", () => {
  const skipped = [
    row(2, "Математика 7", "refused", "нет мест (лимит 20, занято 20)"),
    row(3, "Физика 9", "refused", "идёт урок, загрузите файл после урока"),
    row(4, "Математика 7", "refused", "нет мест (лимит 20, занято 20)"),
    row(5, "Математика 7", "info", "ученик уже в этой группе"),
    row(6, "Физика 9", "failed", "сбой при обработке"),
    row(7, "Алгебра 8", "failed", "сбой при обработке"),
    row(8, "Математика 7", "refused", "ученик уже состоит в группе «Математика 8»"),
  ];
  const groups = R.importReasonGroups(skipped);
  assert.deepEqual(groups.map((g) => `${g.text} · ${R.importReasonCount(g)}${g.tail}`), [
    "Сбой при обработке · 2 строки. Загрузите файл ещё раз — уже добавленные ученики пропустятся",
    "Математика 7 — нет мест (лимит 20, занято 20) · 2 ученика",
    "Физика 9 — идёт урок, загрузите файл после урока · 1 ученик",
    "Математика 7 — ученик уже состоит в группе «Математика 8» · 1 ученик",
  ]);
  assert.deepEqual(groups[0].rows.map((r) => r.row), [6, 7]);
  assert.equal(groups.some((g) => g.rows.some((r) => r.kind === "info")), false);
  assert.deepEqual(R.importReasonGroups([row(1, "A", "info", "x")]), []);
  assert.deepEqual(R.importReasonGroups(undefined), []);
  const many = (n) => R.importReasonGroups(Array.from({ length: n }, (_, i) => row(i + 2, "Г", "refused", "причина")))[0];
  assert.deepEqual([1, 2, 5, 21].map((n) => R.importReasonCount(many(n))), ["1 ученик", "2 ученика", "5 учеников", "21 ученик"]);
  const fails = (n) => R.importReasonGroups(Array.from({ length: n }, (_, i) => row(i + 2, "Г", "failed", "сбой")))[0];
  assert.deepEqual([1, 2, 5].map((n) => R.importReasonCount(fails(n))), ["1 строка", "2 строки", "5 строк"]);
  // a row without a group: the reason alone
  assert.equal(R.importReasonGroups([{ ...row(2, "", "refused", "причина"), group: null }])[0].text, "причина");
});

test("13.6 the texts come from the server: no copy of the server's sentences and no parsing of messages in the front", () => {
  const source = read("src/lib/import-report.ts");
  for (const gone of [/SKIP_REASONS/, /groupFullReason/, /inOtherGroupReason/, /skipReasonText/, /importReportView/, /importDoneText/, /лимит/, /\.exec\(|\.match\(|RegExp/]) assert.doesNotMatch(source, gone, String(gone));
  // the kind decides, not the code: an `info` row is not in the list, a `refused` row of the same code is
  assert.deepEqual(R.importReasonGroups([{ sheet: "Ученики", row: 2, code: "ALREADY_IN_GROUP", kind: "info", reason: "r", message: "m", student: "У", group: "Г" }]), []);
  assert.equal(R.importReasonGroups([{ sheet: "Ученики", row: 2, code: "ALREADY_IN_GROUP", kind: "refused", reason: "r", message: "m", student: "У", group: "Г" }]).length, 1);
  assert.doesNotMatch(source, /isInformational/, "no helper that only the tests call");
  // the types of the contract 12.11
  const types = read("src/lib/ops-b-types.ts");
  for (const field of [/students_total: number/, /students_failed: number/, /kind: ImportSkippedKind/, /reason: string/]) assert.match(types, field, String(field));
});

test("19.2 the same warning of several rows is one line; row 0 stays alone; the order is the order of the first appearance; the rows are not repeated", () => {
  const w = (message, row) => ({ sheet: "Ученики", row, level: "warning", message });
  const lines = R.importWarningLines([w("A", 0), w("B", 3), w("C", 4), w("B", 5), w("B", 5), w("A", 0), w("B", 9)]);
  assert.deepEqual(lines, [{ text: "A", rows: [] }, { text: "B", rows: [3, 5, 9] }, { text: "C", rows: [4] }, { text: "A", rows: [] }]);
  assert.deepEqual(lines.map(R.importWarningText), ["A", "B · строки 3, 5, 9", "Строка 4: C", "A"]);
  assert.equal(R.importWarningText({ text: "T", rows: [7] }), "Строка 7: T");
  assert.deepEqual(R.importWarningLines([]), []);
});

test("19.2 a warning of 300 rows is one short line: ten rows and «и ещё N»", () => {
  const rows = Array.from({ length: 300 }, (_, i) => i + 2);
  assert.equal(R.importWarningText({ text: "T", rows }), "T · строки 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 и ещё 290");
  assert.equal(R.importWarningText({ text: "T", rows: rows.slice(0, 10) }), "T · строки 2, 3, 4, 5, 6, 7, 8, 9, 10, 11");
});

test("19.2 the kind `refused` (ROW_REFUSED, SECOND_GROUP_DECLINED) is a reason in the list, never the «сбой» group; `info` is not in the list", () => {
  const row = (code, kind, reason, n) => ({ sheet: "Ученики", row: n, code, kind, reason, message: reason, student: `У${n}`, group: "Г" });
  const groups = R.importReasonGroups([row("ROW_REFUSED", "refused", "отказ", 2), row("SECOND_GROUP_DECLINED", "refused", "вы решили не добавлять", 3), row("ALREADY_IN_GROUP", "info", "уже", 4), row("ROW_ERROR", "failed", "сбой", 5)]);
  assert.deepEqual(groups.map((g) => [g.failed, g.text, g.rows.length]), [[true, "Сбой при обработке", 1], [false, "Г — отказ", 1], [false, "Г — вы решили не добавлять", 1]]);
});

test("ALGO-80 step 4: the front's types know the fields of the frozen contract (questions, presumed, presumed_texts, plan_token, students_pending) as optional; the window of the import draws them through the section of the questions and sends the answers as `decisions` (Э-Б)", () => {
  const types = read("src/lib/ops-b-types.ts");
  const api = read("src/lib/api.ts");
  for (const field of ["students_pending?: number", "interface ImportQuestion ", "interface ImportPresumed ", "interface ImportPresumedTexts"]) assert.ok(types.includes(field), field);
  assert.equal((api.match(/questions\?: ImportQuestion\[\]/g) || []).length, 2, "preview and commit");
  assert.equal((api.match(/plan_token\?: string/g) || []).length, 2);
  assert.equal((api.match(/presumed_texts\?: ImportPresumedTexts \| null/g) || []).length, 2);
  const modal = read("src/components/import/import-modal.tsx");
  for (const name of ["QuestionsSection", "PresumedFold", "buildDecisions", "questionsRefusal"]) assert.ok(modal.includes(name), `the window of the import uses ${name}`);
  assert.match(api, /importPreview: \(file: File, decisions\?: string, signal\?: AbortSignal\)/);
  assert.match(api, /form\.append\("decisions", decisions\)/);
});
