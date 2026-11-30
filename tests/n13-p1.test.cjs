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
const rules = require(path.join(__dirname, "../src/lib/attendance-excuses.ts"));

const TODAY = "2026-10-14";

test("lesson column actions follow the lesson state and date (the owner / an administrator with the money right)", () => {
  const actions = (state, date, extra = {}) => rules.lessonAdminActions(state, date, TODAY, { moneyRight: true, ...extra });
  // forgotten past lesson that was never started
  assert.deepEqual(actions("scheduled", "2026-10-10"), ["reconcile", "cancel_missed"]);
  // open (in progress), today or forgotten in the past
  assert.deepEqual(actions("in_progress", TODAY), ["finish"]);
  assert.deepEqual(actions("in_progress", "2026-10-12"), ["finish"]);
  // Money-1 A2: a completed lesson is corrected or returned to «не проведён» (money of the students and of the teacher)
  assert.deepEqual(actions("completed", "2026-10-01"), ["correct", "return"]);
  assert.deepEqual(actions("completed", TODAY), ["correct", "return"]);
  // no button: future, today not started, unknown
  assert.deepEqual(actions("scheduled", "2026-10-20"), []);
  assert.deepEqual(actions("in_progress", "2026-10-20"), []);
  assert.deepEqual(actions("scheduled", TODAY), []);
  assert.deepEqual(actions("cancelled", "2026-10-20"), []);
  assert.deepEqual(actions("whatever", "2026-10-10"), []);
  // Money-1 A2: «Урока не было» said by mistake for a lesson that has passed goes back to the review - not a move, not a day off
  assert.deepEqual(actions("cancelled", "2026-10-10"), ["return_review"]);
  assert.deepEqual(actions("cancelled", "2026-10-10", { cancelKind: "centre" }), ["return_review"]);
  // DAYOFF-2А ЭФ11: a lesson that has begun goes back to the review even under a LIVE day off (the same rule as the sheet of the lesson); one to come is given back by the day off itself
  assert.deepEqual(actions("cancelled", "2026-10-10", { cancelKind: "day_off" }), ["return_review"]);
  assert.deepEqual(actions("cancelled", "2026-10-30", { cancelKind: "day_off" }), [], "a lesson of a live day off that has not begun: nothing in the journal");
  assert.deepEqual(actions("cancelled", "2026-10-10", { moved: true }), []);
  assert.deepEqual(actions("cancelled", TODAY), []);
});

test("Money-1 A4: an administrator without the money right sees no action that moves money", () => {
  const actions = (state, date) => rules.lessonAdminActions(state, date, TODAY, { moneyRight: false });
  assert.deepEqual(actions("completed", "2026-10-01"), []);          // no correction, no return of a held lesson
  assert.deepEqual(actions("cancelled", "2026-10-10"), []);          // no return to the review
  assert.deepEqual(actions("scheduled", "2026-10-10"), ["cancel_missed"]);          // «Урока не было» stays; «Отметить посещаемость» formalises pay for a teacher: the right
  assert.deepEqual(actions("in_progress", TODAY), ["finish"]);
});

test("Money-1 A5: the teacher corrects his OWN held lesson, nothing else (the window of the centre is judged by the server: LESSON_TOO_OLD in its own words - the journal carries no flag for it)", () => {
  const own = (state, mine = true) => rules.lessonTeacherActions(state, mine);
  assert.deepEqual(own("completed"), ["correct"]);
  assert.deepEqual(own("completed", false), []);          // somebody else's lesson
  assert.deepEqual(own("in_progress"), []);
  assert.deepEqual(own("cancelled"), []);
  assert.deepEqual(own("scheduled"), []);
});

test("finishing needs every student marked, the hint counts the rest", () => {
  assert.equal(rules.finishBlockedHint(5, 5), null);
  assert.equal(rules.finishBlockedHint(0, 0), null);
  assert.equal(rules.finishBlockedHint(3, 5), "Отметьте всех: осталось 2");
  assert.equal(rules.finishBlockedHint(0, 12), "Отметьте всех: осталось 12");
  assert.equal(rules.finishBlockedHint(7, 5), null);
});

test("reason of an excused absence is 3..300 characters after trimming", () => {
  assert.ok(require(path.join(__dirname, "../src/lib/reason-rules.ts")).reasonProblemFor.bind(null, "excuse")(""));
  assert.ok(require(path.join(__dirname, "../src/lib/reason-rules.ts")).reasonProblemFor.bind(null, "excuse")(null));
  assert.ok(require(path.join(__dirname, "../src/lib/reason-rules.ts")).reasonProblemFor.bind(null, "excuse")("  а  "));
  assert.ok(require(path.join(__dirname, "../src/lib/reason-rules.ts")).reasonProblemFor.bind(null, "excuse")("ab "));
  assert.equal(require(path.join(__dirname, "../src/lib/reason-rules.ts")).reasonProblemFor.bind(null, "excuse")("abc"), null);
  assert.equal(require(path.join(__dirname, "../src/lib/reason-rules.ts")).reasonProblemFor.bind(null, "excuse")("  заболел  "), null);
  assert.equal(require(path.join(__dirname, "../src/lib/reason-rules.ts")).reasonProblemFor.bind(null, "excuse")("x".repeat(300)), null);
  assert.ok(require(path.join(__dirname, "../src/lib/reason-rules.ts")).reasonProblemFor.bind(null, "excuse")("x".repeat(301)));
  // whitespace padding does not count towards the limit
  assert.equal(require(path.join(__dirname, "../src/lib/reason-rules.ts")).reasonProblemFor.bind(null, "excuse")(`  ${"x".repeat(300)}  `), null);
});

test("reason of a correction is 10..500 characters after trimming", () => {
  assert.ok(rules.validateCorrectionReason("коротко"));
  assert.ok(rules.validateCorrectionReason("123456789 "));
  assert.equal(rules.validateCorrectionReason("1234567890"), null);
  assert.equal(rules.validateCorrectionReason("x".repeat(500)), null);
  assert.ok(rules.validateCorrectionReason("x".repeat(501)));
});

test("a student marked 'excused' without a usable reason blocks the save", () => {
  const records = { a: "present", b: "excused", c: "excused" };
  // no reason and no saved excuse
  assert.deepEqual(rules.firstMissingExcuseReason(records, {}, undefined)?.studentId, "b");
  // b typed, c still empty
  assert.deepEqual(rules.firstMissingExcuseReason(records, { b: "болел" }, undefined)?.studentId, "c");
  // c already has a saved reason on the server
  assert.equal(rules.firstMissingExcuseReason(records, { b: "болел" }, { c: { reason: "семейные" } }), null);
  // too short typed reason falls back to the saved one only when empty
  assert.equal(rules.firstMissingExcuseReason({ b: "excused" }, { b: "ab" }, undefined)?.studentId, "b");
  // non-excused marks never need a reason
  assert.equal(rules.firstMissingExcuseReason({ a: "absent", b: "late" }, {}, undefined), null);
});

test("only new or changed reasons are sent with the save", () => {
  const records = { a: "excused", b: "excused", c: "present", d: "excused" };
  const existing = { a: { reason: "болел" }, b: { reason: "семейные" } };
  const sent = rules.collectExcuseReasons(
    records,
    { a: "болел", b: "уехал к врачу", d: "  сломал руку " },
    existing,
  );
  // a unchanged -> not sent; b edited -> sent; c not excused; d new -> trimmed
  assert.deepEqual(sent, { b: "уехал к врачу", d: "сломал руку" });
  assert.deepEqual(rules.collectExcuseReasons({ a: "excused" }, {}, existing), {});
});

test("correction diff lists exactly the changed marks", () => {
  const before = { a: "present", b: "absent", c: "late" };
  const after = { a: "present", b: "excused", c: "late", d: "present" };
  const diff = rules.diffAttendance(before, after);
  assert.deepEqual(
    diff.sort((x, y) => x.studentId.localeCompare(y.studentId)),
    [
      { studentId: "b", from: "absent", to: "excused" },
      { studentId: "d", from: "", to: "present" },
    ],
  );
  assert.deepEqual(rules.diffAttendance(before, { ...before }), []);
});

test("photo size is reduced to 1600 px on the longer side, never enlarged", () => {
  assert.deepEqual(rules.fitWithin(4000, 3000), { width: 1600, height: 1200 });
  assert.deepEqual(rules.fitWithin(3000, 4000), { width: 1200, height: 1600 });
  assert.deepEqual(rules.fitWithin(1600, 900), { width: 1600, height: 900 });
  assert.deepEqual(rules.fitWithin(800, 600), { width: 800, height: 600 });
  assert.deepEqual(rules.fitWithin(12000, 100), { width: 1600, height: 13 });
  assert.deepEqual(rules.fitWithin(10000, 1), { width: 1600, height: 1 });
  assert.deepEqual(rules.fitWithin(0, 100), { width: 0, height: 0 });
  const big = rules.fitWithin(4032, 3024);
  assert.ok(Math.max(big.width, big.height) <= 1600);
  // the aspect ratio survives the rounding within one pixel
  assert.ok(Math.abs(big.width / big.height - 4032 / 3024) < 0.01);
});

test("certificate files: type, size and the three-file limit", () => {
  const png = { name: "a.png", type: "image/png", size: 5_000_000 };
  const pdf = (size) => ({ name: "s.pdf", type: "application/pdf", size });
  // photos are shrunk before upload, so their raw size is not a reason to refuse
  assert.deepEqual(rules.checkExcuseFile(png, 0), { ok: true, kind: "image" });
  assert.deepEqual(rules.checkExcuseFile(pdf(2 * 1024 * 1024), 0), { ok: true, kind: "pdf" });
  assert.equal(rules.checkExcuseFile(pdf(2 * 1024 * 1024 + 1), 0).ok, false);
  assert.equal(rules.checkExcuseFile({ name: "x.docx", type: "application/msword", size: 100 }, 0).ok, false);
  assert.equal(rules.checkExcuseFile({ name: "x.exe", type: "", size: 100 }, 0).ok, false);
  // a camera file with an empty MIME type is judged by its extension
  assert.equal(rules.checkExcuseFile({ name: "IMG_1.JPG", type: "", size: 100 }, 0).kind, "image");
  assert.equal(rules.checkExcuseFile(png, 2).ok, true);
  assert.equal(rules.checkExcuseFile(png, 3).ok, false);
});

test("dates are shown as ДД.ММ.ГГГГ and times on the Tashkent clock", () => {
  assert.equal(rules.formatDateRu("2026-10-14"), "14.10.2026");
  assert.equal(rules.formatDateRu("2026-01-05T10:00:00"), "05.01.2026");
  assert.equal(rules.formatDateRu(null), "");
  // a value with an explicit zone is converted: 19:30 UTC is 00:30 next day in Tashkent (UTC+5)
  assert.equal(rules.formatDateTimeRu("2026-10-13T19:30:00Z"), "14.10.2026 00:30");
  // the server sends naive timestamps that are already Tashkent time: no shift
  assert.equal(rules.formatDateTimeRu("2026-10-13T19:30:00"), "13.10.2026 19:30");
  assert.equal(rules.formatDateTimeRu("2026-10-14T00:05:12.123456"), "14.10.2026 00:05");
  assert.equal(rules.formatDateTimeRu(""), "");
});

test("journal cell reflects the review state of an excuse", () => {
  // whole words, no abbreviations (UX-1 B)
  assert.deepEqual(rules.excuseCellView("pending"), { label: "Ждёт решения", tone: "pending" });
  assert.deepEqual(rules.excuseCellView("confirmed"), { label: "Подтверждена", tone: "confirmed" });
  assert.deepEqual(rules.excuseCellView("rejected"), { label: "Отклонена", tone: "rejected" });
  // legacy mark with no excuse record
  assert.deepEqual(rules.excuseCellView(undefined), { label: "Уважительная", tone: "plain" });
});

test("excuse list period: current month by default, at most 93 days", () => {
  assert.deepEqual(rules.monthRangeOf("2026-10-14"), { from: "2026-10-01", to: "2026-10-31" });
  assert.deepEqual(rules.monthRangeOf("2026-02-03"), { from: "2026-02-01", to: "2026-02-28" });
  assert.deepEqual(rules.monthRangeOf("2028-02-29"), { from: "2028-02-01", to: "2028-02-29" });
  assert.equal(rules.validateExcusePeriod("2026-10-01", "2026-10-31"), null);
  assert.equal(rules.validateExcusePeriod("2026-07-01", "2026-10-01"), null); // 93 days
  assert.ok(rules.validateExcusePeriod("2026-07-01", "2026-10-02")); // 94 days
  assert.ok(rules.validateExcusePeriod("2026-10-10", "2026-10-01"));
  assert.ok(rules.validateExcusePeriod("", "2026-10-01"));
});

test("new screens exist and follow the contract (routes, menu, demo guard)", () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");
  for (const role of ["admin", "owner"]) {
    assert.ok(fs.existsSync(path.join(__dirname, `../src/app/${role}/attendance/page.tsx`)), role);
    // the old bookmark redirects into the new section
    assert.match(read(`src/app/${role}/attendance-excuses/page.tsx`), new RegExp(`redirect\\("/${role}/attendance\\?tab=excuses"\\)`), role);
  }
  const sidebar = read("src/components/layout/sidebar.tsx");
  assert.match(sidebar, /href: "\/admin\/attendance", label: "Посещаемость"/);
  assert.match(sidebar, /href: "\/owner\/attendance", label: "Посещаемость"/);
  assert.match(sidebar, /showExcuses = rawRole === "owner" \|\| role === "admin"/);
  assert.match(sidebar, /badge\?: number/);
  // the teacher menu never gets the item
  const teacherNav = sidebar.slice(sidebar.indexOf("const teacherNav"), sidebar.indexOf("const navItems"));
  assert.doesNotMatch(teacherNav, /\/attendance/);
  // the section keeps the excuses tab first and the default, tabs come from one list
  const section = read("src/components/attendance/attendance-section.tsx");
  assert.match(section, /key: "excuses"/);
  assert.match(section, /searchParams\?\.get\("tab"\)/);
  assert.match(section, /Журнал по всем группам: что требует действий администратора/);
  // decisions are made one by one: no bulk selection, no student search on the excuses tab
  const excusesPage = read("src/components/attendance/excuses-page.tsx");
  assert.doesNotMatch(excusesPage, /Выбрать все|Подтвердить выбранные|checkbox|reviewAttendanceExcusesBulk|Поиск по ученику/);
  assert.match(excusesPage, /CascadingFilter/);
  assert.doesNotMatch(read("src/lib/api.ts"), /reviewAttendanceExcusesBulk|review-bulk/);
  // the admin journal is editable and in admin mode on both group cards
  for (const role of ["admin", "owner"]) {
    const page = read("src/components/groups/group-detail-view.tsx");
    // LOGIC-B (O4): the journal of an archived group is read-only, so `canEdit` is no longer a bare flag
    assert.match(page, /canEdit=\{journal\.canEdit\}\s+adminMode=\{journal\.adminMode\}/, role);
    assert.match(page, /AddStudentDrawer/, role);
  }
});

test("finishing is judged by the frozen roster, transferred students included", () => {
  // frozen roster has 3 students (one was transferred out later); only 2 are marked
  const frozen = ["a", "b", "t"];
  assert.deepEqual(rules.rosterProgress(frozen, ["a", "b"], { a: "present", b: "late" }), { rosterCount: 3, markedCount: 2 });
  assert.equal(rules.finishBlockedHint(2, 3), "Отметьте всех: осталось 1");
  // marking the transferred student unblocks the finish
  const done = rules.rosterProgress(frozen, ["a", "b"], { a: "present", b: "late", t: "excused" });
  assert.equal(rules.finishBlockedHint(done.markedCount, done.rosterCount), null);
  // marks of people outside the roster do not count
  assert.deepEqual(rules.rosterProgress(frozen, [], { x: "present" }), { rosterCount: 3, markedCount: 0 });
  // no frozen roster yet: fall back to the active list; duplicates are counted once
  assert.deepEqual(rules.rosterProgress(undefined, ["a", "a", "b"], { a: "present" }), { rosterCount: 2, markedCount: 1 });
  assert.deepEqual(rules.rosterProgress([], ["a"], {}), { rosterCount: 0, markedCount: 0 });
});

test("a correction that only edits the reason of an excused mark is a change", () => {
  const before = { a: "excused", b: "present" };
  const existing = { a: { reason: "болел" } };
  // same mark, same reason typed again: nothing changed
  assert.deepEqual(rules.diffCorrection(before, { ...before }, { a: "болел" }, existing), []);
  assert.deepEqual(rules.diffCorrection(before, { ...before }, { a: "  болел " }, existing), []);
  // same mark, new reason: one change flagged reasonChanged, and the reason is sent
  const changes = rules.diffCorrection(before, { ...before }, { a: "уехал к врачу" }, existing);
  assert.deepEqual(changes, [{ studentId: "a", from: "excused", to: "excused", reasonChanged: true }]);
  assert.deepEqual(rules.collectExcuseReasons({ ...before }, { a: "уехал к врачу" }, existing), { a: "уехал к врачу" });
  // a mark change plus an edited reason is reported once
  const both = rules.diffCorrection(before, { a: "excused", b: "excused" }, { a: "x y z", b: "насморк" }, existing);
  assert.equal(both.length, 2);
  assert.equal(both.find((c) => c.studentId === "b").reasonChanged, false);
  assert.equal(both.find((c) => c.studentId === "a").reasonChanged, true);
});

test("correction warnings name what a change destroys", () => {
  const existing = {
    a: { status: "confirmed", has_files: false },
    b: { status: "pending", has_files: true },
    c: { status: "pending", has_files: false },
    d: { status: "rejected", has_files: false },
  };
  const changes = [
    { studentId: "a", from: "excused", to: "present", reasonChanged: false },
    { studentId: "b", from: "excused", to: "absent", reasonChanged: false },
    { studentId: "c", from: "excused", to: "late", reasonChanged: false },
    { studentId: "d", from: "excused", to: "excused", reasonChanged: true },
    { studentId: "c", from: "excused", to: "excused", reasonChanged: true },
  ];
  const w = rules.correctionWarnings(changes, existing);
  const byStudent = (id) => w.filter((x) => x.studentId === id).map((x) => x.text);
  assert.deepEqual(byStudent("a"), [rules.WARN_EXCUSE_REMOVED]); // decided
  assert.deepEqual(byStudent("b"), [rules.WARN_EXCUSE_REMOVED]); // has files
  assert.deepEqual(byStudent("d"), [rules.WARN_EXCUSE_REPENDING]); // decided, only reason edited
  // a pending excuse without files loses nothing worth a warning, nor does editing its reason
  assert.deepEqual(byStudent("c"), []);
  assert.equal(rules.WARN_EXCUSE_REMOVED, "Подтверждение пропуска и прикреплённые справки будут удалены");
  assert.equal(rules.WARN_EXCUSE_REPENDING, "Пропуск вернётся на подтверждение");
});

test("a period switch cannot wipe marks of a lesson with pending saves", () => {
  // click A (in flight) and click B (queued) on lesson L1, then the user opens another month
  const local = { L1: { a: "present", b: "late" }, L0: { a: "absent" } };
  const loadedForNewMonth = { L2: { a: "present" } }; // the server answer has no L1 at all
  const merged = rules.mergeLoadedRecords(loadedForNewMonth, local, ["L1"]);
  assert.deepEqual(merged.L1, { a: "present", b: "late" });
  assert.deepEqual(merged.L2, { a: "present" });
  assert.equal(merged.L0, undefined); // lessons without pending work follow the server
  // the queued task of L1 sends exactly its own marks
  assert.deepEqual(rules.recordsForSave(merged, "L1"), { a: "present", b: "late" });
  // the copy is detached: later local edits do not change a request already built
  const sent = rules.recordsForSave(merged, "L1");
  merged.L1.a = "absent";
  assert.equal(sent.a, "present");
  // unknown lesson: nothing is sent instead of an empty or foreign object
  assert.equal(rules.recordsForSave(merged, "L9"), null);
  assert.equal(rules.recordsForSave({}, "L1"), null);
  // a lesson whose marks were all reset legitimately has its own empty record
  assert.deepEqual(rules.recordsForSave({ L1: {} }, "L1"), {});
  // no pending lessons: the server state is taken as is
  assert.deepEqual(rules.mergeLoadedRecords({ L2: { a: "late" } }, local, []), { L2: { a: "late" } });
  assert.deepEqual(rules.mergeLoadedRecords(undefined, local, ["L1"]), { L1: local.L1 });
});

test("pending lesson keys are the ones with a positive counter", () => {
  assert.deepEqual(rules.pendingLessonKeys({ L1: 2, L2: 0, L3: 1 }).sort(), ["L1", "L3"]);
  assert.deepEqual(rules.pendingLessonKeys({}), []);
});

test("month switcher: label, neighbours across the year edge, list range", () => {
  assert.equal(rules.monthOf("2026-10-14"), "2026-10");
  assert.equal(rules.monthLabelRu("2026-10"), "Октябрь 2026");
  assert.equal(rules.monthLabelRu("2027-01"), "Январь 2027");
  assert.equal(require(path.join(__dirname, "../src/lib/business-time.ts")).shiftMonthKey("2026-10", 1), "2026-11");
  assert.equal(require(path.join(__dirname, "../src/lib/business-time.ts")).shiftMonthKey("2026-12", 1), "2027-01");
  assert.equal(require(path.join(__dirname, "../src/lib/business-time.ts")).shiftMonthKey("2027-01", -1), "2026-12");
  assert.equal(require(path.join(__dirname, "../src/lib/business-time.ts")).shiftMonthKey("2026-01", -13), "2024-12");
  // the request range is the month's boundaries
  assert.deepEqual(rules.monthRangeOf("2026-12-01"), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(rules.monthRangeOf("2028-02-01"), { from: "2028-02-01", to: "2028-02-29" });
});

test("excuses tab: month switcher instead of date fields, one tab needs no tab row", () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");
  const page = read("src/components/attendance/excuses-page.tsx");
  assert.match(page, /Предыдущий месяц/);
  assert.doesNotMatch(page, /type="date"|Этот месяц|Период:/);
  const section = read("src/components/attendance/attendance-section.tsx");
  assert.match(section, /tabs\.length > 1/);
  assert.doesNotMatch(page, /<h2/);
});

// ---- N13 P1.1: "Уроки без отметки" -------------------------------------------

const openLessons = require(path.join(__dirname, "../src/lib/open-lessons.ts"));

const action = (over) => ({
  actionType: "missed", groupId: "g1", groupName: "Группа А", classLevel: 9, lessonId: "s1",
  lessonDate: "2026-10-13", subject: "Математика", startTime: "10:00", endTime: "11:00",
  markedCount: 0, rosterCount: 0, remainingCount: 0, ...over,
});

test("open lesson date reads «вт, 13 октября» (the one date of a row, C14) without timezone drift", () => {
  assert.equal(openLessons.formatLessonDate("2026-10-13"), "вт, 13 октября");
  assert.equal(openLessons.formatLessonDate("2026-10-12"), "пн, 12 октября");
  assert.equal(openLessons.formatLessonDate("2026-01-01"), "чт, 1 января");
  assert.equal(openLessons.formatLessonDate("2026-12-31"), "чт, 31 декабря");
  assert.equal(openLessons.formatLessonDate("2026-10-13T00:00:00"), "вт, 13 октября");
  assert.equal(openLessons.formatLessonDate(""), "");
  assert.equal(openLessons.formatLessonDate(null), "");
});

test("open lessons are sorted OLDEST date first (as the months go, re-audit Н6), earlier lesson first within a day", () => {
  const sorted = openLessons.sortOpenLessons([
    action({ lessonId: "a", lessonDate: "2026-10-01" }),
    action({ lessonId: "b", lessonDate: "2026-10-13", startTime: "09:00" }),
    action({ lessonId: "c", lessonDate: "2026-10-13", startTime: "15:00" }),
    action({ lessonId: "d", lessonDate: "2026-10-13", startTime: "15:00", groupName: "Алгебра" }),
  ]);
  assert.deepEqual(sorted.map((i) => i.lessonId), ["a", "b", "d", "c"]);
  // the input is not mutated
  const input = [action({ lessonDate: "2026-10-01" }), action({ lessonDate: "2026-10-05" })];
  openLessons.sortOpenLessons(input);
  assert.equal(input[0].lessonDate, "2026-10-01");
});

test("open lesson status and time wording", () => {
  assert.equal(openLessons.openLessonStatus(action({})), "Посещаемость не отмечена");
  assert.equal(
    openLessons.openLessonStatus(action({ actionType: "in_progress", markedCount: 4, rosterCount: 9 })),
    "Урок не завершён · отмечено 4 из 9",
  );
  assert.equal(openLessons.openLessonTime(action({})), "10:00–11:00");
});

test("journal link opens the group attendance tab on the lesson's month, per role", () => {
  const a = action({ groupId: "G-7", lessonDate: "2026-09-30", lessonId: undefined });
  assert.equal(openLessons.journalHref("/owner/groups", a), "/owner/groups/G-7?tab=attendance&month=2026-09");
  assert.equal(openLessons.journalHref("/admin/groups", a), "/admin/groups/G-7?tab=attendance&month=2026-09");
  assert.equal(openLessons.journalHref("/admin/groups", action({ groupId: "G-7", lessonDate: "bad" })), "/admin/groups/G-7?tab=attendance");
});

test("?month= is read as the journal's initial month only when valid", () => {
  assert.deepEqual(openLessons.parseJournalMonth("2026-09"), { year: 2026, month: 9 });
  assert.deepEqual(openLessons.parseJournalMonth("2026-12"), { year: 2026, month: 12 });
  assert.deepEqual(openLessons.parseJournalMonth("2000-01"), { year: 2000, month: 1 });
  assert.deepEqual(openLessons.parseJournalMonth("2100-12"), { year: 2100, month: 12 });
  for (const bad of ["1999-12", "2101-01", "0001-01", "9999-01", "2026-13", "2026-00", "2026-9", "2026-09-01", "sept", "", null, undefined]) {
    assert.equal(openLessons.parseJournalMonth(bad), null, String(bad));
  }
});

test("open lesson keys differ between a missed and a started lesson of the same slot", () => {
  const missed = action({ actionType: "missed" });
  const started = action({ actionType: "in_progress" });
  assert.notEqual(openLessons.openLessonKey(missed), openLessons.openLessonKey(started));
});

test("menu badge = pending excuses + open lessons, from ONE summary request", async () => {
  const Module = require("node:module");
  let calls = 0;
  let summary = { pending_total: 2, open_lessons_total: 5 };
  const originalLoad = Module._load;
  Module._load = function (request, ...rest) {
    if (request === "./api") {
      return { orgApi: { getAttendanceExcuseSummary: async () => { calls += 1; return summary; } } };
    }
    return originalLoad.call(this, request, ...rest);
  };
  let badge;
  try {
    badge = require(path.join(__dirname, "../src/lib/excuse-badge.ts"));
  } finally {
    Module._load = originalLoad;
  }
  const store = badge.useExcuseBadge;
  await store.getState().refresh(true);
  assert.equal(calls, 1);
  assert.equal(store.getState().pending, 2);
  assert.equal(store.getState().openLessons, 5);
  assert.equal(badge.selectBadgeTotal(store.getState()), 7);

  // not counted (null) or an older backend without the field: excuses update, open lessons keep their value
  summary = { pending_total: 3, open_lessons_total: null };
  await store.getState().refresh(true);
  assert.equal(store.getState().openLessons, 5);
  assert.equal(badge.selectBadgeTotal(store.getState()), 8);
  summary = { pending_total: 1 };
  await store.getState().refresh(true);
  assert.equal(badge.selectBadgeTotal(store.getState()), 6);

  // a real zero is applied
  summary = { pending_total: 0, open_lessons_total: 0 };
  await store.getState().refresh(true);
  assert.equal(badge.selectBadgeTotal(store.getState()), 0);
  assert.equal(calls, 4);
});
