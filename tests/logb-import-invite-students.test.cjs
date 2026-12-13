// LOGIC-B O9 (import report), O10 / F8 (the page of an invitation), O12 / O15 / F7 (students «Без группы»), O17 (nothing for the student's screen).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

require.extensions[".ts"] = (mod, filename) => {
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, filename);
};
require.extensions[".tsx"] = (mod, filename) => {
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText, filename);
};
const Module = require("node:module");
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  return resolveFilename.call(this, request.startsWith("@/") ? path.join(__dirname, "..", "src", request.slice(2)) : request, ...rest);
};
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const fixture = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/logB", `${name}.json`), "utf8"));
const R = require(path.join(root, "src/lib/import-report.ts"));
const S = require(path.join(root, "src/lib/staff-lifecycle.ts"));
const St = require(path.join(root, "src/lib/student-status.ts"));
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { ReviewStep, DoneStep } = require(path.join(root, "src/components/import/import-modal.tsx"));
const textOf = (html) => html.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const refusal = (status, body) => Object.assign(new Error(body.detail.message), { status, code: body.detail.code, detail: body.detail });
const withLegacyShape = (counts) => ({ teachers_new: 0, teachers_existing: 0, ...counts });

// ── O9: chain 3 ────────────────────────────────────────────────────────────────────────────────

// The fixtures of chain 3 are the contract of step 1; the fields of 12.11 (`kind`, `reason`, `students_total`, `students_failed`) are added here the way the server of step 2 states them.
const KIND_REASON = {
  GROUP_FULL: ["refused", (row) => `нет мест (${/лимит\s+\d+,\s*занято\s+\d+/.exec(row.message)[0]})`],
  IN_OTHER_GROUP: ["refused", () => "ученик уже состоит в группе «9-А»; перевод выполните вручную — при переводе переносятся оплаты"],
  GROUP_ARCHIVED: ["refused", () => "группа в архиве, верните её из архива или выберите другую"],
  DUPLICATE_IN_FILE: ["refused", () => "ученик уже указан в строке 3"],
  ALREADY_IN_GROUP: ["info", () => "ученик уже в этой группе"],
};
const withServerFields = (answer) => {
  const skipped = (answer.skipped ?? []).map((row) => ({ ...row, kind: KIND_REASON[row.code][0], reason: KIND_REASON[row.code][1](row) }));
  const c = answer.counts;
  return { ...answer, skipped, counts: { ...withLegacyShape(c), students_total: c.students_enrolled + c.students_unchanged + c.students_skipped, students_failed: 0 } };
};

test("[O9.R6] the preview of chain 3: the three counters in one row, the list «Будут пропущены» in the reasons of the server (no table, no sheet column)", () => {
  const preview = withServerFields(fixture("c3_preview_ok"));
  const html = renderToStaticMarkup(React.createElement(ReviewStep, { preview }));
  const text = textOf(html);
  assert.match(text, /2 Будет добавлено 0 Уже в группах 5 Будет пропущено/);
  assert.match(text, /Будут пропущены/);
  assert.match(text, /9-А — нет мест \(лимит 3, занято 3\) · 1 ученик/);
  assert.match(text, /6-Д — нет мест \(лимит 2, занято 2\) · 1 ученик/);
  assert.match(text, /6-Д — ученик уже состоит в группе «9-А»; перевод выполните вручную — при переводе переносятся оплаты · 1 ученик/);
  assert.match(text, /5-В — группа в архиве, верните её из архива или выберите другую · 1 ученик/);
  assert.match(text, /Скачать отчёт/);
  assert.doesNotMatch(text, /Лист Строка Ученик Группа Причина|Пропущено и почему|Ошибок нет|Уже в этой группе/);
  assert.doesNotMatch(html, /<table/);
});

test("[O9.R7] the blocking teacher check of chain 3 is shown as ONE red block and the commit stays off", () => {
  const preview = fixture("c3_preview_teacher_not_teacher");
  assert.equal(preview.ok, false);
  const issue = preview.issues[0];
  assert.equal(issue.code, "TEACHER_NOT_FOUND");
  assert.equal(issue.message, "Преподаватель nobody@algo.test не найден в системе. Добавьте его через интерфейс.");
  const html = renderToStaticMarkup(React.createElement(ReviewStep, { preview: withServerFields(preview) }));
  const text = textOf(html);
  assert.match(text, /Исправьте файл и загрузите снова Группы, строка 4 · Почта учителя: Преподаватель nobody@algo\.test не найден в системе\. Добавьте его через интерфейс\./);
  assert.match(html, /role="alert"/);
  assert.doesNotMatch(text, /Будут пропущены|Будет добавлено|Есть ошибки/, "no skipped rows, no counters on a blocked file");
  assert.match(R.issueText(issue), /^Группы, строка 4 · Почта учителя: /);
});

test("[O9.R2] the repeat of chain 3: «уже в этой группе» is information (`kind = info`), counted apart; the plate says it in words of the table 13.1", () => {
  const repeat = withServerFields(fixture("c3_commit_repeat"));
  assert.equal(repeat.counts.students_total, 7, "7 = 0 + 2 + 5");
  assert.equal(R.importReasonGroups(repeat.skipped).reduce((n, g) => n + g.rows.length, 0), 5, "the two informational rows are not in the list");
  assert.deepEqual(R.importOutcome(R.importOutcomeInput(repeat.counts)), { tone: "warning", title: "Никто не добавлен", sub: "Уже в своих группах: 2 · Не добавлено: 5" });
  assert.equal(R.isInformational(repeat.skipped.find((row) => row.code === "ALREADY_IN_GROUP")), true);
});

test("[O9.R3] the done screen: «Добавлено 2 из 7», the created groups, no roll-back; the list «Не добавлены»", () => {
  const ok = withServerFields(fixture("c3_commit_ok"));
  const text = textOf(renderToStaticMarkup(React.createElement(DoneStep, { result: ok })));
  assert.match(text, /Добавлено 2 из 7 не добавлено: 5/);
  assert.match(text, /Созданы группы: «6-Д»/);
  assert.match(text, /Отката импорта нет/);
  assert.match(text, /Не добавлены/);
});

test("[O9.R4] the CSV of the report: BOM, semicolons, quotes escaped, the reason is the whole sentence of the server (`message`)", () => {
  const csv = R.importReportCsv(fixture("c3_preview_ok").skipped);
  assert.ok(csv.startsWith("﻿Лист;Строка;Ученик;Группа;Причина\r\n"));
  assert.match(csv, /Ученики;2;Бобоев Али;9-А;В группе «9-А» нет мест: лимит 3, занято 3\r\n/);
  assert.equal(R.importReportCsv([{ sheet: "Ученики", row: 9, code: "X", kind: "refused", reason: "r", message: 'Строка "с кавычкой"; и точка с запятой', student: "А", group: "Б" }]).split("\r\n")[1], 'Ученики;9;А;Б;"Строка ""с кавычкой""; и точка с запятой"');
  assert.equal(R.importReportCsv([]), "﻿Лист;Строка;Ученик;Группа;Причина\r\n");
});

test("[O9.R4] a parallel import: «Импорт уже выполняется. Подождите минуту»", () => {
  const busy = fixture("x_import_in_progress");
  assert.equal(R.importErrorText(refusal(busy.status, busy.body), "x"), "Импорт уже выполняется. Подождите минуту");
  assert.equal(R.importErrorText(new Error("boom"), "x"), "boom");
  assert.equal(R.importErrorText({}, "fallback"), "fallback");
});

test("the import modal is wired: the CSV button, the retry text, no loss of the old screens", () => {
  const modal = read("src/components/import/import-modal.tsx");
  for (const needle of [/importErrorText/, /ReasonList/, /IMPORT_REPORT_BUTTON/, /Будет добавлено/, /Уже в группах/, /Будет пропущено/, /Будут пропущены/, /Не добавлены/, /saveBlobAs/, /<Notice\b/]) assert.match(modal, needle, String(needle));
  for (const gone of [/SkippedTable/, /CountPill/, /Пропущено и почему/, /Ошибок нет/, /предупреждений/, /skipReasonText/]) assert.doesNotMatch(modal, gone, String(gone));
});

// ── O10 / F8: the page of an invitation ────────────────────────────────────────────────────────

test("[O10.R1][O10.R9] the page of a returning member: the words of the spec, the e-mail is shown MASKED and neither edited nor sent", () => {
  const info = fixture("c6_invite_info_returning");
  assert.equal(info.is_returning, true);
  assert.equal(S.returningIntroText(info.org_name), "Вы возвращаетесь в «Алго Тест». Задайте новый пароль для входа.");
  const page = read("src/app/invite/[code]/page.tsx");
  for (const needle of [/returningIntroText\(inviteInfo\.org_name\)/, /inviteInfo\.email_masked/, /inviteAcceptErrorText\(failure\)/, /inviteLoadErrorText\(failure\)/, /\{!returning && \(/, /returning \? \{\} : \{ first_name/]) assert.match(page, needle, String(needle));
  assert.doesNotMatch(page, /Приглашение не найдено или истекло"/);
});

test("[O10.R1][O10.R9] the refusals of «Принять приглашение» in the words of the spec", () => {
  const mismatch = fixture("c6_invite_mismatch");
  assert.equal(mismatch.status, 400);
  assert.equal(S.inviteAcceptErrorText(refusal(mismatch.status, mismatch.body)), "Это приглашение выдано для другой почты");
  assert.equal(S.inviteAcceptErrorText({ code: "EMAIL_IN_OTHER_ORG", message: "x" }), "Эта почта уже зарегистрирована в другом центре. Пока одна почта работает только в одном центре.");
  assert.equal(S.inviteAcceptErrorText(new Error("Приглашение не найдено или уже использовано")), "Приглашение не найдено или уже использовано");
  assert.equal(S.INVITE_NOT_FOUND_TEXT, "Приглашение не найдено, использовано или истекло.");
});

// ── O12 / O15 / F7: students ───────────────────────────────────────────────────────────────────

test("[O15.R1] «Без группы» comes from the server's `has_group` / `status_view`; the old client logic stays for an older server (the window of enrolment says it in the tag of a row: «без группы», «в «…»», «в 2 группах»)", () => {
  const student = fixture("x_student_no_group");
  assert.equal(student.status, "active");
  assert.equal(student.status_view, "no_group");
  assert.equal(St.studentHasGroup(student), false);
  assert.equal(St.studentGroupId(student), null);
  // an older server: no status_view, no has_group - only group_id / groups_count are known
  assert.equal(St.studentHasGroup({ status: "active", group_id: null }), false);
  assert.equal(St.studentHasGroup({ status: "active", group_id: "g" }), true);
  assert.equal(St.studentHasGroup({ status: "active", groups_count: 0 }), false);
  // `has_group` is the server's own verdict, a stale `group_id` does not make a student «in a group»
  assert.equal(St.studentHasGroup({ has_group: false, group_id: "stale" }), false);
  assert.equal(St.studentHasGroup({ has_group: true }), true);
  assert.equal(fixture("x_org_stats").no_group_students, 1);
});

test("[O12.R8] a teacher does not add students: the refusal is in the words of the spec and nothing in the teacher's UI creates a student", () => {
  const refused = fixture("x_staff_role_required");
  assert.equal(refused.status, 403);
  assert.equal(refused.body.detail.message, "Добавлять учеников может администратор центра");
  const callers = [];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(tsx?)$/.test(entry.name) && /createStudent\(/.test(fs.readFileSync(full, "utf8")) && !full.endsWith("lib/api.ts")) callers.push(path.relative(root, full).replace(/\\/g, "/"));
  });
  walk(path.join(root, "src"));
  assert.deepEqual(callers, ["src/app/admin/students/new/page.tsx"]);
});

test("[O17] nothing changes on the student's screen: the exam page does not mention the roster check, the front sends no `as_of`", () => {
  const exam = read("src/app/e/[code]/page.tsx");
  assert.doesNotMatch(exam, /as_of|resume_only/);
  assert.doesNotMatch(read("src/lib/api.ts"), /(?<![a-z_])as_of/, "no `as_of` of the roster check (`expected_as_of` of a transfer is another field: the business day of its probe)");
});
