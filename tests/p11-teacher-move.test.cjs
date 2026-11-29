// P1.1: the teacher moves HIS OWN lesson ahead of time with the administrator's dialog (one path with #124); the journal says who moved it.
// Spec: artifacts/p1/P1_1_TEACHER_MOVE_SPEC.md.  The rules are run on the real helpers; the wiring is pinned on the sources.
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
const read = require("./helpers/panel-sources.cjs").withPanel((p) => fs.readFileSync(path.join(root, p), "utf8"));
const S = require(path.join(root, "src/lib/substitutions.ts"));
const A = require(path.join(root, "src/lib/schedule-card-actions.ts"));

const MIN = 60_000;
const START = Date.UTC(2026, 9, 26, 5, 0);                // some lesson start
const base = { role: "teacher", userId: "t1", lessonTeacherId: "t1", isSubstitution: false, lessonStatus: "scheduled", startsAtMs: START };
const control = (patch, minutesBefore) => S.teacherMoveControl({ ...base, ...patch, nowMs: START - minutesBefore * MIN }).kind;

test("the button is on his own future lesson while more than 60 minutes are left; then the hint", () => {
  assert.equal(control({}, 24 * 60), "button");
  assert.equal(control({}, 120), "button");
  assert.equal(control({}, 61), "button");
  assert.equal(control({}, 60), "late");                  // the server: now < start - 60 min
  assert.equal(control({}, 59), "late");
  assert.equal(control({}, 1), "late");
  assert.equal(control({}, 0), "none");                   // started
  assert.equal(control({}, -30), "none");
  assert.equal(S.MOVE_TOO_LATE_HINT, "Перенести можно не позднее чем за 60 минут до начала");
});

test("not his lesson, a substitution of one lesson, a manager, a lesson that is not planned: nothing", () => {
  assert.equal(control({ lessonTeacherId: "t2" }, 300), "none");
  assert.equal(control({ isSubstitution: true }, 300), "none");
  assert.equal(control({ role: "admin" }, 300), "none");
  assert.equal(control({ role: "owner" }, 300), "none");
  assert.equal(control({ lessonStatus: "cancelled" }, 300), "none");
  assert.equal(control({ lessonStatus: "completed" }, 300), "none");
  assert.equal(control({ startsAtMs: null }, 300), "none");
  assert.equal(control({ lessonTeacherId: null }, 300), "button");        // teacher not read yet: the server has the last word
});

test("the history says WHO moved the lesson: a teacher by «преподаватель», a manager by his role (never a role by default); other decisions keep their line", () => {
  const T = require(path.join(root, "src/lib/substitution-timeline.ts"));
  const event = (via, actor) => ({ requestId: "r", action: "rescheduled", actor, at: "2026-10-21T09:12:00", snapshot: { via, reason: "Болен", movedTo: { date: "2026-10-29", startTime: "16:00", endTime: "17:00" } } });
  const row = (via, actor, audience = "manager") => T.timelineOf({ item: { id: "r", origin: "system", trigger: via === "teacher_move" ? "teacher_move" : "manager_move" }, events: [event(via, actor)] }, audience).rows[0];
  assert.equal(row("teacher_move", { id: "u", name: "Каримов А.", role: "teacher" }).author, "Каримов А., преподаватель");
  assert.equal(row("request", { id: "u", name: "Каримова Н.", role: "admin" }).author, "Каримова Н., администратор");
  assert.equal(row("request", { id: "u", name: "Тестов О.", role: "owner" }).author, "Тестов О., владелец");
  assert.equal(row("request", { id: "u", name: "Каримова Н.", role: null }).author, "Каримова Н.", "no role from the server - the name alone");
  assert.equal(row("teacher_move", null).author, null);
  assert.equal(row("teacher_move", { id: "u", name: "Каримов А.", role: "teacher" }).title, "Урок перенесён на чт, 29.10, 16:00");
  assert.equal(row("teacher_move", { id: "u", name: "Каримов А.", role: "teacher" }).when, "21.10, 14:12");
  // a teacher reads his own history: «Вы» for himself, the role alone for a manager
  assert.equal(row("teacher_move", { role: "teacher" }, "teacher").author, "Вы");
  assert.equal(row("request", { role: "admin" }, "teacher").author, "Администратор");
  const cancelled = T.timelineOf({ item: { id: "r", origin: "teacher" }, events: [{ requestId: "r", action: "cancelled", actor: { id: "u", name: "Каримова Н.", role: "admin" }, at: "2026-10-21T09:12:00", snapshot: { reason: "Болен", cancellationKind: "centre" } }] }, "manager").rows[0];
  assert.deepEqual([cancelled.title, cancelled.details, cancelled.author], ["Урок отменён", ["Болен", "по вине центра"], "Каримова Н., администратор"]);
});

test("the live check says why a teacher is late (the server's ok=false + code) and the error texts are the server's", () => {
  const message = "Перенести урок можно не позднее чем за 60 минут до начала. Нажмите «Не смогу провести» — решит администратор";
  const lines = A.lessonMoveCheckLines({ ok: false, code: "MOVE_TOO_LATE", message, teacherConflicts: [], groupConflicts: [], warnings: [] });
  assert.deepEqual([lines.ok, lines.lines, lines.code, lines.stale], [false, [message], "MOVE_TOO_LATE", false]);
  assert.equal(A.moveConfirmDisabled({ checking: false, failed: false, check: { ok: false } }), true);
  const refused = Object.assign(new Error(message), { status: 409, code: "MOVE_TOO_LATE", detail: { code: "MOVE_TOO_LATE", message } });
  assert.equal(A.lessonMoveErrorText(refused), message);
});

test("one dialog for both: the teacher's page holds the shared sheet through the control, not a copy of the form", () => {
  const page = read("src/app/teacher/schedule/page.tsx");
  const control_ = read("src/components/substitutions/teacher-move-control.tsx");
  const sheet = read("src/components/groups/lesson-action-sheet.tsx");
  const dashboard = read("src/app/teacher/dashboard/page.tsx");
  assert.match(page, /<TeacherLessonControls/);
  assert.match(dashboard, /<TeacherLessonControls/, "the dashboard's panel has the same controls");
  assert.doesNotMatch(dashboard, /<RequestControl/);
  const lines = (file) => fs.readFileSync(path.join(root, file), "utf8").split("\n").length;   // the page itself, without the shared panel files
  assert.ok(lines("src/app/teacher/dashboard/page.tsx") <= 2842 + 11, "the dashboard did not grow");
  assert.match(read("src/components/substitutions/teacher-lesson-controls.tsx"), /<RequestControl[\s\S]*<TeacherMoveControl/);
  assert.doesNotMatch(page, /только на сегодня|canRescheduleToday|rescheduleLessonOccurrence|isReschedulingLesson|rescheduleReason/, "the same-day-only move is gone from the page");
  assert.doesNotMatch(read("src/lib/api.ts"), /rescheduleLessonOccurrence/);
  assert.ok(lines("src/app/teacher/schedule/page.tsx") < 3210, "the page did not grow");
  assert.match(control_, /<LessonActionSheet[\s\S]*moveOnly[\s\S]*aboveLessonPanel/);
  assert.match(control_, /actions=\{\["reschedule"\]\}/);
  assert.match(sheet, /moveOnly/);
  assert.match(sheet, /lessonMove\(groupId/, "the sheet posts the one lesson-move");
  assert.equal((sheet.match(/substitutionsApi\.lessonMove\(/g) || []).length, 1);
  // both pages hold their Escape key while the dialog is open
  for (const source of [page, dashboard]) {
    assert.match(source, /moveHoldsEscape\.current\) return/);
    assert.match(source, /onDialogChange=\{\(open\) => \{ moveHoldsEscape\.current = open; \}\}/);
    assert.match(source, /onMoved=\{\(text, notes\) => \{ showToast\(text, notes\?\.length \? "warning" : "success", notes\);/, "the toast lives in the page: the control goes away with the panel");
    assert.match(source, /onMoved=\{\(text, notes\) => \{ setActiveLesson\(null\); onMoved\(text, notes\); \}\}/, "the panel closes, then the page tells the person (WE-E: one panel)");
    assert.match(source, /\{toastNode\}/);
  }
});

test("the last hour: «Перенести урок» is a disabled row of the «⋯» menu with the reason, next to «Не смогу провести»", () => {
  const control_ = read("src/components/substitutions/teacher-move-control.tsx");
  assert.match(control_, /onKind\?\.\(kind\)/);                      // the control says «button» / «late» / «none»; the menu draws the row
  const menu = read("src/components/substitutions/teacher-lesson-controls.tsx");
  assert.match(menu, /actions\.moveKind === "late"[\s\S]*disabledReason: MOVE_TOO_LATE_HINT/);
  // the page's Escape key is released when the control goes away with the dialog open
  assert.match(control_, /useEffect\(\(\) => \(\) => \{ window\.setTimeout\(\(\) => onDialogChange\?\.\(false\), 0\); \}, \[\]\)/);
});

test("the journal of «Замены и переносы» types the new via", () => {
  assert.match(read("src/lib/substitution-types.ts"), /"request" \| "teacher_move"/);
});

test("rooms are written one way: «Кабинет 5» / «кабинет 5» / «Каб. 5» / «каб 5» -> «каб. 5»; other words stay (display only)", () => {
  const F = require(path.join(root, "src/lib/lesson-slot-form.ts"));
  for (const room of ["Кабинет 5", "кабинет 5", "Каб. 5", "каб 5", "КАБ.5", "  Кабинет   5 ", "каб. 5"]) assert.equal(F.roomWithPrefix(room), "каб. 5", room);
  assert.equal(F.roomWithPrefix("Кабинет 3-А"), "каб. 3-А");
  assert.equal(F.roomWithPrefix("21"), "каб. 21");
  assert.equal(F.roomWithPrefix("5"), "каб. 5");
  for (const room of ["Зал", "Малый зал", "Актовый зал", "Кабинетный зал", "каб5", "Каб"]) assert.equal(F.roomWithPrefix(room), room, room);
  // saving is not changed: the value that is sent is the one the teacher typed
  assert.equal(F.roomWithPrefix.length, 1);
});

test("both week grids write the head of a day with the one component: weekday, the date under it, the pill of today", () => {
  const Day = require(path.join(root, "src/components/schedule/day-heading.tsx"));
  assert.equal(Day.weekdayShort("2026-10-26"), "пн");
  assert.equal(Day.dayAndMonth("2026-10-26"), "26 окт.");
  const owner = read("src/components/groups/group-schedule-overview.tsx");
  const teacher = read("src/app/teacher/schedule/page.tsx");
  assert.match(owner, /<DayHeading date=\{date\} isToday=\{isToday\} \/>/);
  assert.match(teacher, /<DayHeading date=\{businessWeekdayDate\(day\.id, weekOffset\)\} isToday=\{isToday\} onAccent \/>/);
  assert.doesNotMatch(owner + teacher, /text-\[10px\] bg-white\/20 px-2 py-1 rounded-md font-bold/, "no second copy of the pill");
  assert.ok(fs.readFileSync(path.join(root, "src/app/teacher/schedule/page.tsx"), "utf8").split("\n").length < 3210, "the teacher page did not grow");
});

test("the journal: a move without a request has NO badge «без запроса» (LESSON-RULES: the history says what happened in its one chip), its chip is «Урок перенесён»; a teacher's request keeps its reason", () => {
  const O = require(path.join(root, "src/lib/substitution-outcome.ts"));
  const moved = (trigger) => ({ origin: "system", trigger, outcome: "rescheduled", status: "rescheduled", reasonCode: "other", reasonLabel: "Другое", decision: { via: trigger } });
  assert.equal(O.originBadge(moved("teacher_move")), null);
  assert.equal(O.originBadge(moved("manager_move")), null);
  assert.equal(O.reasonShort(moved("teacher_move")), null);
  assert.equal(O.outcomeOf(moved("teacher_move"), "manager").text, "Урок перенесён");
  assert.equal(O.originBadge({ origin: "system", status: "pending", trigger: null }), "открыт заново");
  const asked = { origin: "teacher", status: "rescheduled", reasonCode: "sick", reasonLabel: "", decision: { via: "request" } };
  assert.equal(O.originBadge(asked), null);
  assert.equal(O.reasonShort(asked), "Болезнь");
});

test("the teacher's week grid never shows the cards of another week while the next one loads (a click acted on the old week's lesson)", () => {
  const page = read("src/app/teacher/schedule/page.tsx");
  assert.match(page, /const weekLoading = loadedWeek\?\.start !== weekPeriod\.start;/);
  assert.match(page, /loadedWeek && !weekLoading \? loadedWeek\.lessons : \[\]/);
  assert.doesNotMatch(page, /setWeekOccurrences/, "the lessons of a week are always stored with their week");
  // LESSON-TAILS-2 Э3: the words of «no data of this week» are ONE helper (`weekDataWord`), shared by the grid, the tile, the tab and the window of the plan
  assert.match(page, /weekDataWord\(\{ weekLoading, loadFailed: Boolean\(weekLoadError\) \}\)/);
  // LESSON-TAILS-2 ЭФ6: «Нет занятий» is said only for a week that IS here (the grid says nothing seven times while the data is not here: `dom-lesson-tails2-screens`)
  assert.match(page, /weekWord === null && \(\s*<div[^>]*>\s*<p className="text-xs">Нет занятий<\/p>/);
});
