// W1 round 2 (28.10), front: «Отменить выходной» (the one line of a lesson, the list of five, the sum, the substitutes that do not return, the note about exams),
// «Вам назначена замена» in one row, the card of a group (no «— Не назначен», a lead who is not a teacher), and «уроки ведёт только преподаватель» (#156).
// Spec: artifacts/analysis/W1_FIX2_SPEC.md, parts 1-3; LESSONS 46 (every new code / trigger has its words and a test), 48 (one line of a lesson in every list).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const compile = (jsx) => (mod, filename) => {
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, ...(jsx ? { jsx: ts.JsxEmit.ReactJSX } : {}) },
  }).outputText, filename);
};
require.extensions[".ts"] = compile(false);
require.extensions[".tsx"] = compile(true);
const Module = require("node:module");
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  return resolveFilename.call(this, request.startsWith("@/") ? path.join(__dirname, "..", "src", request.slice(2)) : request, ...rest);
};
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const F = require(path.join(root, "src/lib/payf.ts"));
const S = require(path.join(root, "src/lib/substitutions.ts"));
const SL = require(path.join(root, "src/lib/staff-lifecycle.ts"));
const GF = require(path.join(root, "src/lib/group-form.ts"));
// the date and the time of a lesson are held together by non-breaking spaces and a word joiner (formatLessonWhen): the words are compared as plain text
const plainOf = (line) => line.replace(/\u2060/g, "").replace(/\u00a0/g, " ");
const lineOf = (...args) => plainOf(F.dayOffLessonLine(...args));
const notRestoredOf = (...args) => plainOf(F.dayOffNotRestoredLine(...args));
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\u2060/g, "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();

const lesson = (n, over = {}) => ({ groupId: `g${n}`, groupName: `Группа ${n}`, lessonId: `l${n}`, date: "2026-10-28", startTime: "10:00", endTime: "10:45", reason: null, ...over });

// ── S2-2: PAYROLL_LOCKED is gone ─────────────────────────────────────────────────────────────────────────────────

test("S2-2: nothing in the front speaks of an «утверждённая ведомость»: the code is gone from the words and from the frozen contract", () => {
  for (const file of ["src/lib/substitutions.ts", "src/lib/ops-errors.ts"]) assert.doesNotMatch(read(file), /PAYROLL_LOCKED|уже утверждена/, file);
  assert.doesNotMatch(read("tests/fixtures/logB/_contract.json"), /PAYROLL_LOCKED/);
  assert.equal(fs.existsSync(path.join(root, "tests/fixtures/logB/x_payroll_locked.json")), false);
  // a bulk refusal of that old code (a server that still sent it) shows the server's own text, not an invented one
  assert.equal(S.bulkSkippedLine({ id: "i", code: "PAYROLL_LOCKED", message: "текст сервера" }), "текст сервера");
});

test("S2-1: the administrator's payrollSheetsAffected is only {month}: the toast note still reads (no status, no sheet id, no teacher)", () => {
  assert.deepEqual(S.assignmentNotes({ payrollSheetsAffected: [{ month: "2026-10" }] }), ["Ведомость за октябрь изменится"]);
  assert.deepEqual(S.assignmentNotes({ payrollSheetsAffected: [{ month: "2026-10", status: "settled", sheet_id: "s", teacher_id: "t" }] }), ["Ведомость за октябрь изменится"], "the owner's shape reads the same");
});

// ── part 2: «Отменить выходной» ──────────────────────────────────────────────────────────────────────────────────

test("#155 (2): ONE line of a lesson «ср, 28 октября · 10:00–10:45 · Группа» in every list of both windows; the lists go by date and time", () => {
  assert.equal(lineOf(lesson(1)), "ср, 28 октября · 10:00–10:45 · Группа 1");
  assert.equal(lineOf(lesson(1, { startTime: null, endTime: null })), "ср, 28 октября · Группа 1", "a server that sent no time (an older one): the line is still whole");
  assert.equal(lineOf(lesson(1, { reason: "идёт экзамен" })), "ср, 28 октября · 10:00–10:45 · Группа 1 — идёт экзамен");
  const sorted = F.sortDayOffLessons([lesson(1, { date: "2026-10-29", startTime: "09:00" }), lesson(2, { startTime: "14:00" }), lesson(3, { startTime: "10:00", groupName: "Б" }), lesson(4, { startTime: "10:00", groupName: "А" })]);
  assert.deepEqual(sorted.map((item) => item.groupName), ["А", "Б", "Группа 2", "Группа 1"]);
});

test("#155 (2): a list of more than five shows five and «Показать все N» / «Свернуть»; five and fewer have no button; nothing scrolls inside the window", () => {
  const { DayOffLessonList } = require(path.join(root, "src/components/schedule/day-off-dialog.tsx"));
  const many = Array.from({ length: 22 }, (_, n) => lesson(n, { startTime: `${String(8 + (n % 10)).padStart(2, "0")}:00` }));
  const html = renderToStaticMarkup(React.createElement(DayOffLessonList, { title: "Вернутся в расписание", lessons: many, tone: "ok", testId: "restored" }));
  assert.equal((html.match(/<li/g) || []).length, 5);
  assert.match(text(html), /Показать все 22/);
  assert.doesNotMatch(html, /overflow-y-auto|max-h-|tabindex/);
  const five = renderToStaticMarkup(React.createElement(DayOffLessonList, { title: "x", lessons: many.slice(0, 5), tone: "ok", testId: "five" }));
  assert.equal((five.match(/<li/g) || []).length, 5);
  assert.doesNotMatch(five, /<button/);
  assert.equal(renderToStaticMarkup(React.createElement(DayOffLessonList, { title: "x", lessons: [], tone: "ok", testId: "none" })), "");
  const source = read("src/components/schedule/day-off-dialog.tsx");
  assert.match(source, /all \? "Свернуть" : `Показать все \$\{sorted\.length\}`/);
  assert.equal(F.DAY_OFF_LIST_PREVIEW, 5);
});

test("#155 (3) / LESSON-TAILS Э3: the sum of «Отменить выходной» is the SERVER's sentence (`summary`); the screen has no sum of its own", () => {
  assert.equal(F.voidSummary, undefined, "the words of the sum (the form of «урок», «останется / останутся») live on the server");
  const { VoidPlanBody } = require(path.join(root, "src/components/schedule/days-off-panel.tsx"));
  const draw = (plan) => text(renderToStaticMarkup(React.createElement(VoidPlanBody, { plan: { warnings: [], ...plan } })));
  // LESSON-TAILS ЭФ11: with a block below, the sentence of the server is NOT drawn over it - the number goes into the title of the block (the length of the list)
  const withBlock = draw({ summary: "Вернём в расписание: 22 урока", restored: Array(22).fill(lesson(1)), kept: [] });
  assert.match(withBlock, /^Вернутся в расписание · 22 /);
  assert.doesNotMatch(withBlock, /Вернём в расписание/);
  assert.match(draw({ summary: "В расписание не вернётся ни один урок", restored: [], kept: [] }), /^В расписание не вернётся ни один урок$/);
});

test("#155 (2) / LESSON-TAILS Э3: the reason in «Останутся отменёнными» is short BY THE CODE of the server and only when it differs from the title", () => {
  const code = (value, reason) => ({ reason, code: value });
  assert.equal(F.keptReasonShort(code("started", "Урок сегодня уже начался: остаётся отменённым")), "уже начался");
  assert.equal(F.keptReasonShort(code("other_day_off", "Дата входит в другой выходной")), "входит в другой выходной");
  assert.equal(F.keptReasonShort(code("period_closed", "Месяц зарплаты закрыт: отмена остаётся праздничной")), "Месяц зарплаты закрыт: отмена остаётся праздничной", "DAYOFF-1: a closed month has no short form - the server's sentence");
  assert.equal(F.keptReasonShort(code("centre_again", "Ручная отмена")), "Ручная отмена", "the key «centre_again» is gone with the server's code: an old answer shows its sentence");
  assert.equal(F.keptReasonShort(code("started", "any other words"), true), "уже начались", "the code decides, not the words");
  assert.equal(F.keptReasonShort(code("not_restorable", "Урок изменён после выходного")), "Урок изменён после выходного", "no short form: the server's sentence");
  assert.equal(F.keptReasonShort(code("not_restorable", "Группа закрыта")), "Группа закрыта");
  assert.equal(F.keptReasonShort({ reason: null, code: "not_restorable" }), null);
  assert.equal(F.keptReasonShort({ reason: null }), null);
  const { VoidPlanBody } = require(path.join(root, "src/components/schedule/days-off-panel.tsx"));
  const html = text(renderToStaticMarkup(React.createElement(VoidPlanBody, { plan: { summary: "s", restored: [lesson(1)], kept: [{ ...lesson(2), reason: "Урок сегодня уже начался: остаётся отменённым", code: "started" }], warnings: [] } })));
  assert.match(html, /Останутся отменёнными — уже начались · 1 ср, 28 октября · 10:00–10:45 · Группа 2(?! —)/, "one reason for all: it is in the title, the line has no suffix");
});

test("#155 (4): the substitutes that do not return: the block's title says it once, the line is built from the fields (not the server's message)", () => {
  assert.equal(F.NOT_RESTORED_TITLE, "Замена не вернётся — назначьте заново");
  const restored = [lesson(1, { date: "2026-10-28", startTime: "10:00" })];
  const warning = { code: "SUBSTITUTE_NOT_RESTORED", message: "28.10 — «Группа 1»: замена (Иванов И.) была снята выходным и не вернулась — назначьте её заново", groupId: "g1", lessonId: "l1", date: "2026-10-28", startTime: "10:00", substituteName: "Иванов И." };
  assert.equal(notRestoredOf(warning, restored), "ср, 28 октября · 10:00–10:45 · Группа 1 — была замена: Иванов И.", "the end of the lesson comes from the lesson that came back");
  assert.equal(notRestoredOf({ ...warning, groupName: "Группа 1", endTime: "10:45" }, []), "ср, 28 октября · 10:00–10:45 · Группа 1 — была замена: Иванов И.", "the server sends the end itself");
  // rule 48: the line of the substitute and the line of the lists agree on the time
  assert.ok(notRestoredOf(warning, restored).startsWith(lineOf(restored[0])));
  // the group and the time come from the lesson that came back when the warning has no start time
  assert.equal(notRestoredOf({ ...warning, startTime: undefined }, restored), "ср, 28 октября · 10:00–10:45 · Группа 1 — была замена: Иванов И.");
  assert.equal(notRestoredOf({ ...warning, substituteName: null }, restored), "ср, 28 октября · 10:00–10:45 · Группа 1 — была замена");
  assert.equal(notRestoredOf({ code: "x", message: "m", date: "2026-10-28", substituteName: "Ким А." }, []), "ср, 28 октября — была замена: Ким А.");
  const { VoidPlanBody } = require(path.join(root, "src/components/schedule/days-off-panel.tsx"));
  const html = renderToStaticMarkup(React.createElement(VoidPlanBody, { plan: { restored, kept: [], warnings: [warning] } }));
  assert.match(text(html), /Замена не вернётся — назначьте заново ср, 28 октября · 10:00–10:45 · Группа 1 — была замена: Иванов И\./);
  assert.doesNotMatch(html, /была снята выходным/, "the server's message is for the journal and the API");
  assert.doesNotMatch(html, /Вернутся без замены/);
});

test("#155 (5): the note about exams is conditional («Если … снимались …») and only when some lessons come back", () => {
  const { VoidPlanBody } = require(path.join(root, "src/components/schedule/days-off-panel.tsx"));
  assert.equal(F.VOID_EXAMS_NOTE, "Если с этих уроков снимались экзамены — назначьте их заново");
  const some = renderToStaticMarkup(React.createElement(VoidPlanBody, { plan: { restored: [lesson(1)], kept: [], warnings: [] } }));
  assert.match(some, /data-testid="day-off-void-exams-note"/);
  assert.match(text(some), /Если с этих уроков снимались экзамены — назначьте их заново/);
  const none = renderToStaticMarkup(React.createElement(VoidPlanBody, { plan: { restored: [], kept: [lesson(1)], warnings: [] } }));
  assert.doesNotMatch(none, /exams-note|экзамен/);
  // the server's own flat sentence («… не вернутся») is no longer printed in this window
  assert.doesNotMatch(read("src/components/schedule/days-off-panel.tsx"), /plan\?\.examsNote|\bEXAMS_NOTE\b/);
});

test("#155: the notice after the cancellation of a day off names the lessons with the same lines and the same title", () => {
  const source = read("src/components/schedule/days-off-panel.tsx");
  assert.match(source, /setNoticeLines\(notRestoredLines\(result\)\.map\(\(line\) => \(\{ key: line\.key, head: line\.text, reason: null \}\)\)\)/, "DAYOFF-2А ЭФ9: a line of the notice is {head, reason}; the lines of the cancellation of a day off carry no separate reason");
  assert.match(source, /setNoticeLabel\(`\$\{NOT_RESTORED_TITLE\}:`\)/);
  assert.equal((source.match(/setNotice\(result\.summary\)/g) ?? []).length, 2, "LESSON-TAILS Э2 / Э3: both notices (given, cancelled) are the server's `summary`");
  assert.doesNotMatch(source, /lessonsCount|остались отменёнными|Выходной назначен/, "no sentence of the sum on the screen");
});

// ── part 2: «Вам назначена замена» in one row ────────────────────────────────────────────────────────────────────

test("#155 (6): one substitution is ONE row «Вам назначена замена: вс, 15.11 · 10:00 · Группа» (nothing to open); two and more open as before", () => {
  const { AssignedLessons } = require(path.join(root, "src/components/substitutions/teacher-requests-block.tsx"));
  const entry = (n, date = "2026-11-15") => ({ groupId: `g${n}`, groupName: `9-${n}`, lessonId: `l${n}`, lessonDate: date, startTime: "10:00", endTime: "11:30", replacing: { id: "t", name: "Иванов Иван" } });
  assert.equal(S.assignedSingleLine(entry(1)), "Вам назначена замена: вс, 15.11 · 10:00 · 9-1");
  const one = renderToStaticMarkup(React.createElement(AssignedLessons, { entries: [entry(1)] }));
  assert.equal(text(one), "Вам назначена замена: вс, 15.11 · 10:00 · 9-1");
  assert.doesNotMatch(one, /<details|<summary/);
  const two = renderToStaticMarkup(React.createElement(AssignedLessons, { entries: [entry(1), entry(2)] }));
  assert.match(two, /<details/);
  assert.match(text(two), /^Вам назначены замены: 2/);
});

// ── part 2: the card of a group ──────────────────────────────────────────────────────────────────────────────────

const member = (id, role, first, last, active = true) => ({ id, member_id: `m-${id}`, user_id: id, email: `${id}@x`, first_name: first, last_name: last, org_role: role, is_active: active });
const STAFF = [member("t1", "teacher", "Иван", "Иванов"), member("t2", "teacher", "Пётр", "Петров"), member("a1", "admin", "Дилноза", "Каримова"), member("o1", "owner", "Усман", "Усманов")];

test("#155 (7): the form of the group sends the lead only when it was changed to a teacher; «класс» cleared is an explicit null; there is no «— Не назначен»", () => {
  const state = { name: " 9-А ", class_level: "", teacher_id: "t1", description: "", max_students: "30", lesson_type: "group" };
  assert.deepEqual(GF.groupUpdateBody(state, "t1", false), { name: "9-А", class_level: null, description: undefined, max_students: 30 });
  assert.equal("class_level" in GF.groupUpdateBody(state, "t1", false), true);
  assert.equal(GF.groupUpdateBody(state, "t1", false).class_level, null, "the cleared class goes as null (the server clears the field)");
  assert.equal(GF.groupUpdateBody({ ...state, class_level: "9" }, "t1", false).class_level, 9);
  assert.equal(GF.groupUpdateBody({ ...state, teacher_id: "t2" }, "t1", false).teacher_id, "t2");
  assert.equal("teacher_id" in GF.groupUpdateBody({ ...state, teacher_id: "" }, "t1", false), false, "never a null lead (422 TEACHER_REQUIRED)");
  assert.equal("teacher_id" in GF.groupUpdateBody(state, "t1", false), false, "an unchanged lead is not sent");
  assert.equal(GF.groupUpdateBody(state, "t1", true).lesson_type, "group");
  const view = read("src/components/groups/group-detail-view.tsx");
  assert.doesNotMatch(view, /— Не назначен/);
  assert.match(view, /groupUpdateBody\(editState, group\.teacher_id, withType\)/);
  assert.match(view, /opsErrorCode\(e\) === "TEACHER_REQUIRED"/);
});

test("#156 (6): the field of the group lists teachers; a current lead who is not a teacher is shown as «Владелец, не ведёт уроки» and cannot be chosen", () => {
  const options = SL.groupTeacherOptions(STAFF, "o1");
  assert.deepEqual(options.map((option) => option.value), ["o1", "t1", "t2"]);
  assert.equal(options[0].disabled, true);
  assert.equal(options[0].label, "Усман Усманов — Владелец, не ведёт уроки");
  assert.equal(SL.groupTeacherOptions(STAFF, "a1")[0].label, "Дилноза Каримова — Администратор, не ведёт уроки");
  assert.deepEqual(SL.groupTeacherOptions(STAFF, "t2").map((option) => option.value), ["t1", "t2"]);
  assert.deepEqual(SL.groupTeacherOptions(STAFF, null).map((option) => option.value), ["t1", "t2"]);
  assert.deepEqual(SL.groupTeacherOptions([], "ghost"), [], "an unknown lead adds nothing");
  // the select can show a disabled item and ignores a click on it
  assert.match(read("src/components/ui/select.tsx"), /options\.find\(\(o\) => o\.value === val\)\?\.disabled\) return/);
  assert.match(read("src/components/ui/select.tsx"), /aria-disabled=\{option\.disabled \|\| undefined\}/);
});

test("#156 (5): a group without a teacher says what it costs; the create form allows it with a hint; the restore window and the dismissal window say it too", () => {
  assert.equal(SL.GROUP_WITHOUT_TEACHER_WARNING, "Без преподавателя уроки не попадут в ведомость, а экзамен провести некому");
  const view = read("src/components/groups/group-detail-view.tsx");
  assert.match(view, /data-testid="group-no-teacher-warning"/);
  assert.match(view, /\{GROUP_WITHOUT_TEACHER_WARNING\}/);
  assert.match(view, /leadIsTeacher \? `Преподаватель: /, "a lead who is not a teacher is not named «Преподаватель: …»");
  const create = read("src/components/groups/group-create-modal.tsx");
  assert.match(create, /label: "Без преподавателя" \}/);
  assert.match(create, /\{GROUP_TEACHER_LATER_HINT\}/);
  assert.match(create, /<GroupTeacherField teachers=\{teachers\}/);
  assert.doesNotMatch(create, /Не назначен/);
  assert.match(read("src/components/groups/group-archive-dialog.tsx"), /teacherId === "__none__" && <p data-testid="restore-no-teacher-warning"[^>]*>\{GROUP_WITHOUT_TEACHER_WARNING\}/);
  const { RemovalDialogBody } = require(path.join(root, "src/components/staff/remove-member-dialog.tsx"));
  const impact = { groups: [{ id: "g1", name: "9-А" }], inProgressLessons: [] };
  const html = renderToStaticMarkup(React.createElement(RemovalDialogBody, {
    name: "Иванов", impact, loadError: null, isRole: false, targets: [{ id: "t2", name: "Петров" }], choices: { g1: { value: SL.UNASSIGNED, confirmed: false } }, everyone: "", conflicts: {}, busy: false, error: null,
    onRetry() {}, onChoice() {}, onEveryone() {},
  }));
  assert.match(text(html), /Без преподавателя уроки не попадут в ведомость, а экзамен провести некому/);
  const other = renderToStaticMarkup(React.createElement(RemovalDialogBody, {
    name: "Иванов", impact, loadError: null, isRole: false, targets: [{ id: "t2", name: "Петров" }], choices: { g1: { value: "t2", confirmed: false } }, everyone: "", conflicts: {}, busy: false, error: null,
    onRetry() {}, onChoice() {}, onEveryone() {},
  }));
  assert.doesNotMatch(other, /unassigned-warning/, "shown only for «Оставить без преподавателя»");
});

test("#156 (5): the words of the refusals: no teacher at a move, a restore with a lead who is not a teacher, a rate to a non-teacher", () => {
  const A = require(path.join(root, "src/lib/schedule-card-actions.ts"));
  assert.equal(A.lessonMoveErrorText({ code: "LESSON_HAS_NO_TEACHER", message: "x", detail: { code: "LESSON_HAS_NO_TEACHER" } }), "У группы нет преподавателя — назначьте его в карточке группы");
  const archive = require(path.join(root, "src/lib/group-archive.ts"));
  assert.doesNotMatch(archive.RESTORE_TEACHER_INACTIVE_TEXT, /не работает в центре/);
  assert.equal(archive.RESTORE_TEACHER_INACTIVE_TEXT, "Прежний преподаватель группы больше не ведёт уроки. Выберите нового или оставьте группу без преподавателя.");
  const P = require(path.join(root, "src/lib/payroll.ts"));
  assert.equal(P.payrollErrorText({ status: 422, code: "RATE_RECEIVER_NOT_TEACHER", message: "x" }), "Ставку задают только преподавателю. Этот сотрудник не ведёт уроки");
});

// ── part 3: only a teacher leads ─────────────────────────────────────────────────────────────────────────────────

test("#156 (6): who may lead is ONE function; the handover, the page «Замены» and the request dialog take only teachers", () => {
  assert.equal(SL.canLead("teacher"), true);
  for (const role of ["admin", "owner", undefined, null, ""]) assert.equal(SL.canLead(role), false);
  assert.deepEqual(SL.handoverTargets(STAFF).map((target) => target.id), ["t1", "t2"]);
  assert.deepEqual(SL.handoverTargets(STAFF, "t1").map((target) => target.id), ["t2"]);
  assert.match(read("src/components/substitutions/substitutions-page.tsx"), /canLead\(member\.org_role\)/);
  assert.match(read("src/components/substitutions/request-dialog.tsx"), /member\.id !== viewerId && canLead\(member\.role\)/);
  assert.doesNotMatch(read("src/components/substitutions/substitutions-page.tsx"), /\["teacher", "admin", "owner"\]/);
});

test("#156 (6): the dead code of a manager as a substitute is gone (ManagerAssignedBlock, roleChip, roleLabel and their lines in the dialogs)", () => {
  for (const file of ["src/components/substitutions/teacher-requests-block.tsx", "src/components/substitutions/substitutions-page.tsx"]) assert.doesNotMatch(read(file), /ManagerAssignedBlock/, file);
  assert.equal(S.roleChip, undefined);
  assert.equal(require(path.join(root, "src/lib/lesson-teacher.ts")).roleLabel, undefined);
  for (const file of ["src/components/groups/lesson-teacher-dialog.tsx", "src/components/substitutions/decision-dialog.tsx"]) assert.doesNotMatch(read(file), /roleLabel|roleChip|candidate-role/, file);
});

test("#156 (3): the window «Изменить роль» of a teacher warns before (substitutes taken off, missed lessons) and never blocks; the journal knows the new trigger", () => {
  assert.equal(SL.ROLE_TO_ADMIN_NOTE, "Администратор не ведёт уроки: его группы нужно передать другим преподавателям.");
  const { ImpactNotes } = require(path.join(root, "src/components/staff/remove-member-dialog.tsx"));
  const html = text(renderToStaticMarkup(React.createElement(ImpactNotes, { impact: { futureSubstitutions: { count: 2 }, missedLessons: { count: 3 }, pendingSubstitutionRequests: { count: 1 } } })));
  assert.match(html, /Будущие замены этого сотрудника \(2\) будут сняты/);
  assert.match(html, /Пропущенных уроков: 3\./);
  assert.match(html, /Запросов на замену этого сотрудника \(1\) будут закрыты/);
  assert.equal(renderToStaticMarkup(React.createElement(ImpactNotes, { impact: { futureSubstitutions: { count: 0 } } })), "");
  assert.equal(renderToStaticMarkup(React.createElement(ImpactNotes, { impact: null })), "");
  const page = read("src/app/owner/teachers/page.tsx");
  assert.match(page, /opsApi\.removalImpact\(memberKey, "role_change"\)/);
  assert.match(read("src/components/staff/remove-member-dialog.tsx"), /opsApi\.removalImpact\(memberId, intent\)/);
  assert.match(read("src/lib/api.ts"), /removal-impact\$\{intent === "role_change" \? "\?intent=role_change" : ""\}/);
  assert.match(page, /<RoleToAdminNotes impact=\{impact\} \/>/);
  // LESSONS 46: the new trigger `role_changed` has its words in each place of the journal
  const TL = require(path.join(root, "src/lib/substitution-timeline.ts"));
  const rows = TL.timelineOf({ item: { id: "r", origin: "teacher" }, events: [
    { requestId: "r", action: "assignment_cleared", actor: null, at: "2026-10-22T04:30:00", snapshot: { teacherId: ["t1", null], trigger: "role_changed" } },
    { requestId: "r", action: "closed", actor: null, at: "2026-10-22T04:30:00", snapshot: { closedReason: "ROLE_CHANGED", trigger: "role_changed" } },
  ] }, "manager").rows;
  assert.deepEqual(rows.map((row) => row.title), ["Замена снята: роль заменяющего изменена, он больше не ведёт уроки", "Запрос закрыт"]);
  assert.deepEqual(rows[1].details, ["Сотрудник стал администратором"]);
  assert.equal(rows[0].author, null, "the system has no author");
  assert.equal(require(path.join(root, "src/lib/substitution-outcome.ts")).outcomeOf({ outcome: "role_changed" }, "manager").text, "Стал администратором");
  assert.equal(S.CLOSED_REASON_TEXT.ROLE_CHANGED, "Сотрудник стал администратором");
});

test("#156 (4): a waiting request whose suggested colleague stopped leading lessons says it in plain words", () => {
  assert.equal(S.suggestedLine({ suggestedTeacher: { id: "x", name: "Сидоров С.", active: false } }), "Предложенный сотрудник больше не ведёт уроки");
  assert.equal(S.suggestedLine({ suggestedTeacher: { id: "x", name: "Сидоров С.", active: true } }), "Предложил: Сидоров С.");
});

test("#156 (3): the handover of a teacher who becomes an administrator lists the ARCHIVED groups too, marked «в архиве» (the server's `intent=role_change`)", () => {
  const { RemovalDialogBody } = require(path.join(root, "src/components/staff/remove-member-dialog.tsx"));
  const impact = { memberId: "m1", canRemove: false, groups: [{ id: "g1", name: "9-А", status: "active", nextLesson: { date: "2026-10-30", startTime: "10:00" } }, { id: "g2", name: "Старая 7-Б", status: "archived", nextLesson: null }], inProgressLessons: [] };
  const html = text(renderToStaticMarkup(React.createElement(RemovalDialogBody, {
    name: "Иванов", impact, loadError: null, isRole: true, targets: [{ id: "t2", name: "Петров" }], choices: { g1: { value: "", confirmed: false }, g2: { value: "", confirmed: false } }, everyone: "", conflicts: {}, busy: false, error: null,
    onRetry() {}, onChoice() {}, onEveryone() {},
  })));
  assert.match(html, /9-А/);
  assert.match(html, /Старая 7-Б · в архиве/);
  assert.doesNotMatch(html.replace(/Старая 7-Б · в архиве/, ""), /в архиве/, "an active group is not marked");
});

test("R3 1: «Можно назначить позже» stands in the «Преподаватель» block right under its select; no teachers in the centre: one line instead of the select", () => {
  const { GroupTeacherField } = require(path.join(root, "src/components/groups/group-create-modal.tsx"));
  const teachers = [{ id: "t1", first_name: "Иван", last_name: "Иванов", org_role: "teacher" }];
  const html = renderToStaticMarkup(React.createElement(GroupTeacherField, { teachers, value: "", onChange() {} }));
  assert.ok(html.indexOf(">Преподаватель<") < html.indexOf('id="group-create-uchitel"') && html.indexOf('id="group-create-uchitel"') < html.indexOf("group-create-teacher-hint"), "label, select, then the hint - all in one block");
  assert.match(text(html), /Можно назначить позже/);
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(GroupTeacherField, { teachers, value: "t1", onChange() {} })), /group-create-teacher-hint/, "a chosen teacher: no hint");
  const none = renderToStaticMarkup(React.createElement(GroupTeacherField, { teachers: [], value: "", onChange() {} }));
  assert.equal(text(none), "Преподавателей пока нет — назначьте позже");
  assert.doesNotMatch(none, /group-create-uchitel|<button/);
  // the hint is nowhere else in the form (it stood under «Тип занятий» by mistake)
  const create = read("src/components/groups/group-create-modal.tsx");
  assert.equal((create.match(/group-create-teacher-hint/g) || []).length, 1);
});

test("R3 6: a lead who is not a teacher: the header says «Ведёт не преподаватель: Имя Ф. — выберите преподавателя», never «Не назначен»", () => {
  assert.equal(SL.groupLeadNotTeacherLine("Усманов У."), "Ведёт не преподаватель: Усманов У. — выберите преподавателя");
  assert.equal(SL.groupLeadNotTeacherLine(null), "Ведёт не преподаватель — выберите преподавателя");
  const view = read("src/components/groups/group-detail-view.tsx");
  assert.match(view, /groupLeadNotTeacherLine\(group\.teacher_name\)/);
  assert.match(view, /!group\.teacher_id && !group\.teacher_name \? "Преподаватель не назначен"/);
});

test("R3 7: the note about groups only while he has groups; the substitutes are told once, by their own line", () => {
  const { RoleToAdminNotes } = require(path.join(root, "src/components/staff/remove-member-dialog.tsx"));
  const withGroups = text(renderToStaticMarkup(React.createElement(RoleToAdminNotes, { impact: { groups: [{ id: "g", name: "9-А" }], futureSubstitutions: { count: 2 } } })));
  assert.match(withGroups, /Администратор не ведёт уроки: его группы нужно передать другим преподавателям\./);
  assert.match(withGroups, /Будущие замены этого сотрудника \(2\) будут сняты/);
  assert.equal((withGroups.match(/замен/gi) || []).length, 1, "the substitutes are named once");
  const none = renderToStaticMarkup(React.createElement(RoleToAdminNotes, { impact: { groups: [], futureSubstitutions: { count: 0 } } }));
  assert.equal(none, "", "no groups and no substitutes: nothing");
  const onlySubs = renderToStaticMarkup(React.createElement(RoleToAdminNotes, { impact: { groups: [], futureSubstitutions: { count: 1 } } }));
  assert.doesNotMatch(onlySubs, /role-to-admin-note/);
  assert.doesNotMatch(SL.ROLE_TO_ADMIN_NOTE, /замен/);
});

test("R3 9: the types follow the server: `clearedTrigger` names role_changed, the unused `canChangeRole` is gone", () => {
  assert.match(read("src/lib/substitution-types.ts"), /clearedTrigger\?: [^;]*"role_changed"/);
  assert.doesNotMatch(read("src/lib/ops-b-types.ts"), /canChangeRole/);
});

test("R4 1 / LESSON-TAILS Э3: one and the same CODE of all kept lessons goes into the title; different codes stay on their lines; a lesson that waits again is not «отменён»", () => {
  const kept = (n, code, reason) => lesson(n, { code, reason });
  const same = F.keptBlock([kept(1, "other_day_off", "Дата входит в другой выходной"), kept(2, "other_day_off", "Дата входит в другой выходной")]);
  assert.equal(same.title, "Останутся отменёнными — входят в другой выходной");
  const closed = F.keptBlock([kept(1, "period_closed", "Месяц закрыт"), kept(2, "period_closed", "Месяц закрыт")]);
  assert.deepEqual([closed.title, closed.note, closed.lessons.map((item) => item.reason)], ["Останутся отменёнными", "Месяц закрыт", [null, null]], "DAYOFF-1: the same server sentence of every line stands once under the title");
  assert.equal(F.keptBlock([kept(1, "period_closed", "Месяц закрыт")]).note, null, "one line keeps its reason on the line");
  assert.deepEqual(same.lessons.map((item) => item.reason), [null, null]);
  assert.equal(F.keptBlock([kept(1, "started", "Урок сегодня уже начался: остаётся отменённым")]).title, "Останутся отменёнными — уже начались");
  const mixed = F.keptBlock([kept(1, "started", "Урок сегодня уже начался: остаётся отменённым"), kept(2, "not_restorable", "Урок изменён после выходного")]);
  assert.equal(mixed.title, "Останутся отменёнными");
  assert.deepEqual(mixed.lessons.map((item) => item.reason), ["уже начался", "Урок изменён после выходного"]);
  assert.equal(F.keptBlock([]).title, "Останутся отменёнными");
  const withWaiting = F.keptBlock([kept(1, "waiting_again", "Ручная отмена: вернулась в «Ждут решения»"), kept(2, "other_day_off", "x")]);
  assert.deepEqual(withWaiting.lessons.map((item) => item.lessonId), ["l2"], "the one that waits again is not in the block of the cancelled");
  assert.equal(withWaiting.title, "Останутся отменёнными — входят в другой выходной");
  const { VoidPlanBody } = require(path.join(root, "src/components/schedule/days-off-panel.tsx"));
  const rawHtml = renderToStaticMarkup(React.createElement(VoidPlanBody, { plan: { summary: "s", restored: [], kept: [kept(1, "not_restorable", "Урок изменён после выходного"), kept(2, "not_restorable", "Урок изменён после выходного")], warnings: [] } }));
  const html = text(rawHtml);
  // ЭФ2: the reason is NOT glued to the line with a dash: it is under the head, in an element of its own (the same words)
  assert.match(html, /Останутся отменёнными · 2 ср, 28 октября · 10:00–10:45 · Группа 1 Урок изменён после выходного ср, 28 октября · 10:00–10:45 · Группа 2 Урок изменён после выходного/);
  assert.equal((rawHtml.match(/data-testid="day-off-lesson-reason"/g) || []).length, 2, "one reason element per line");
});

test("R4 2: a waiting request for a lesson TODAY that is not over says «Пока нет решения — урок проводите вы»; no other request does", () => {
  const A = require(path.join(root, "src/lib/schedule-card-actions.ts"));
  const { TeacherRequestsBlock } = require(path.join(root, "src/components/substitutions/teacher-requests-block.tsx"));
  assert.equal(A.TODAY_PENDING_HINT, "Пока нет решения — урок проводите вы");
  const item = (over = {}, lessonOver = {}) => ({ status: "pending", lesson: { date: "2026-10-28", startTime: "10:00", endTime: "11:00", ...lessonOver }, ...over });
  const at = (hhmm) => new Date(`2026-10-28T${hhmm}:00+05:00`);          // business time (Tashkent)
  assert.equal(A.todayPendingHint(item(), "2026-10-28", at("09:00")), A.TODAY_PENDING_HINT);
  assert.equal(A.todayPendingHint(item(), "2026-10-28", at("10:30")), A.TODAY_PENDING_HINT, "the lesson has begun, not ended");
  assert.equal(A.todayPendingHint(item(), "2026-10-28", at("10:59")), A.TODAY_PENDING_HINT, "the last minute of the lesson is not over");
  assert.equal(A.todayPendingHint(item(), "2026-10-28", at("11:00")), null, "LESSON-TAILS ЭФ1: from the MINUTE of the end it is over (the border of the server)");
  assert.equal(A.todayPendingHint(item(), "2026-10-28", at("11:01")), null, "over");
  assert.equal(A.todayPendingHint(item({}, { date: "2026-10-29" }), "2026-10-28", at("09:00")), null, "tomorrow");
  assert.equal(A.todayPendingHint(item({}, { date: "2026-10-27" }), "2026-10-28", at("09:00")), null, "yesterday");
  for (const status of ["substituted", "cancelled", "rejected", "withdrawn", "closed", "rescheduled"]) assert.equal(A.todayPendingHint(item({ status }), "2026-10-28", at("09:00")), null, status);
  assert.match(read("src/components/substitutions/teacher-requests-block.tsx"), /todayPendingHint\(item, formatBusinessDate\(new Date\(now\)\), new Date\(now\)\)/);
  assert.match(read("src/components/substitutions/teacher-requests-block.tsx"), /data-testid="today-pending-hint"/);
  assert.equal(typeof TeacherRequestsBlock, "function");
});

test("R4 3: the name of the substitute in «была замена» is taken as the server sends it («Имя Ф.»): nothing is reordered", () => {
  const restored = [lesson(1)];
  for (const name of ["Иван И.", "Иванов И.", "Ким А.", "  Ким А. "]) {
    const line = notRestoredOf({ code: "SUBSTITUTE_NOT_RESTORED", message: "m", groupId: "g1", lessonId: "l1", date: "2026-10-28", substituteName: name }, restored);
    assert.ok(line.endsWith(`была замена: ${name.trim()}`), line);
  }
});

test("R4 (owner 28.10): on the teacher's dashboard «Запросы на замену» stand under «Группы в фокусе»; the card «Ближайшее действие» tells «Пока нет решения» for the lesson of a waiting request", () => {
  const page = read("src/app/teacher/dashboard/page.tsx");
  const at = (needle) => { const i = page.indexOf(needle); assert.ok(i > 0, needle); return i; };
  const tiles = at("{statCards.map");
  const action = at("<NextActionCard");
  assert.ok(tiles < action, "the tiles stay first");
  const focus = at("Группы в фокусе");
  const requests = at("<TeacherRequestsBlock");
  const right = at("Right Column (Live Schedule Widget)");
  assert.ok(action < focus && focus < requests && requests < right, "card, focus, requests - all in the left column, before the right one");
  assert.equal((page.match(/<TeacherRequestsBlock/g) || []).length, 1);
  assert.match(page, /onData=\{\(data\) => setMineRequests\(data\.items \?\? \[\]\)\}/);
  assert.match(read("src/components/teacher/next-action-card.tsx"), /data-testid="today-pending-hint-card"/);
  assert.match(page, /hint=\{actionHint\}/);
  const A = require(path.join(root, "src/lib/schedule-card-actions.ts"));
  const request = (over = {}) => ({ status: "pending", group: { id: "g1" }, lesson: { lessonId: "l1", date: "2026-10-28", endTime: "23:00", ...(over.lesson || {}) }, ...over });
  const lessonOf = (over = {}) => ({ id: "l1", groupId: "g1", occurrenceDate: "2026-10-28", ...over });
  const now = new Date("2026-10-28T09:00:00+05:00");
  assert.equal(A.todayPendingHintForLesson([request()], lessonOf(), "2026-10-28", now), A.TODAY_PENDING_HINT);
  assert.equal(A.todayPendingHintForLesson([request()], lessonOf({ occurrenceDate: null }), "2026-10-28", now), A.TODAY_PENDING_HINT, "a lesson without a date is today's");
  assert.equal(A.todayPendingHintForLesson([request()], lessonOf({ id: "l2" }), "2026-10-28", now), null, "another lesson");
  assert.equal(A.todayPendingHintForLesson([request()], lessonOf({ groupId: "g2" }), "2026-10-28", now), null, "another group");
  assert.equal(A.todayPendingHintForLesson([request({ status: "substituted" })], lessonOf(), "2026-10-28", now), null, "decided");
  assert.equal(A.todayPendingHintForLesson([], lessonOf(), "2026-10-28", now), null);
  assert.equal(A.todayPendingHintForLesson([request()], lessonOf(), "2026-10-28", new Date("2026-10-28T23:30:00+05:00")), null, "over");
});
