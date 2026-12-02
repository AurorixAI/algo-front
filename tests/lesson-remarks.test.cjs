// TEACHER-PAYROLL step 2 (screens), the readers and the rules of «Сообщить о неточности»: `lib/lesson-remarks.ts` (the answers by a WHITE LIST of fields, the quiet words) and `lib/lesson-remarks-view.ts` (the lessons the window
// offers, where the trace stands) on the REAL answers of the server (tests/fixtures/remarks/s2-examples.json) and their stated changes.  Expectations are counted by hand from the world of the mock: November 2026, Камол Эргашев,
// today 02.12.2026; the profile with remarks has 11 lessons in the groups + 4 that did not get in = 15 lessons, +«Урока нет в списке» = 16 choices, two of them cannot be chosen.
const assert = require("node:assert/strict");
const test = require("node:test");
const env = require("./helpers/money1-env.cjs");
const { body, clone, profiles, refusal, EXAMPLES } = require("./helpers/remarks-answers.cjs");

const P = env.lib("my-payroll-profile.ts");
const L = env.lib("lesson-remarks.ts");
const V = env.lib("lesson-remarks-view.ts");
const PAY = env.lib("payroll.ts");
const money = (value) => env.plain(env.lib("payments.ts").formatMoney(value));
const MATH_WED = "fc465957-95de-5bb8-882b-131130fedc11|2026-11-04|lesson-wed";

// ── the profile: remarks[] and remarks_left_today by a white list ────────────────────────────────────────

test("the profile with remarks: the two remarks of the real answer (one about a lesson, one «Урока нет в списке»), 8 left today", () => {
  const profile = P.normalizeProfile(profiles.open());
  assert.equal(profile.remarksLeftToday, 8);
  assert.deepEqual(profile.remarks.map((r) => [r.status, r.groupId, r.date, r.lessonId, r.groupName, r.sentOn, r.reply, r.resolvedOn]), [
    ["open", null, null, null, null, "2026-11-26", null, null],
    ["open", "fc465957-95de-5bb8-882b-131130fedc11", "2026-11-04", "lesson-wed", "Математика 7", "2026-11-26", null, null],
  ]);
  assert.equal(profile.remarks[1].start, "17:00");
  assert.equal(profile.remarks[1].text, "Урок не вошёл в зарплату, проверьте, пожалуйста");
});

test("the profile with no remark: an empty list (not null) and the limit of the day 10; the closed remark has its reply and the day it was closed", () => {
  const none = P.normalizeProfile(profiles.none());
  assert.deepEqual([none.remarks, none.remarksLeftToday], [[], 10]);
  const closed = P.normalizeProfile(profiles.resolved()).remarks[1];
  assert.deepEqual([closed.status, closed.reply, closed.resolvedOn], ["resolved", "Проверили: урок в расчёте", "2026-11-26"]);
});

test("white list: a field the server may add (the name of the one who closed, a secret) never reaches the reader; a broken item is dropped, not made up", () => {
  const raw = profiles.open();
  Object.assign(raw.remarks[1], { resolved_by_name: "Рустам Валиев", token: "SECRET", author_id: "x" });
  raw.remarks.push({ id: "broken", month: "2026-11", status: "open" }, null, "text", { id: "no-day", month: "2026-11", text: "a", status: "open" }, { id: "x", month: "2026-13", text: "abc", status: "open", sent_on: "2026-11-26" });
  const remarks = P.normalizeProfile(raw).remarks;
  assert.equal(remarks.length, 2);
  assert.deepEqual(Object.keys(remarks[1]).sort(), ["date", "end", "groupId", "groupName", "id", "lessonId", "month", "reply", "resolvedOn", "sentOn", "start", "status", "text"]);
  assert.doesNotMatch(JSON.stringify(remarks), /SECRET|Рустам|resolved_by/);
});

test("half of a lesson is no lesson: a remark with a group and no lesson is read as «Урока нет в списке»", () => {
  const raw = profiles.open();
  raw.remarks[1].lesson_id = null;
  const half = P.normalizeProfile(raw).remarks[1];
  assert.deepEqual([half.groupId, half.date, half.lessonId], [null, null, null]);
});

test("the limit of the day: a whole number from 0; what the server did not say is null (the window then does not guess a limit)", () => {
  for (const [given, want] of [[0, 0], [7, 7], ["3", 3], [-2, 0], [null, null], [undefined, null], ["x", null]]) assert.equal(L.leftTodayOf(given), want, String(given));
  const raw = profiles.none();
  delete raw.remarks_left_today;
  assert.equal(P.normalizeProfile(raw).remarksLeftToday, null);
});

test("can_remark / remark_blocked_text of the lessons: the real answer blocks the lesson that has a remark and the one that waits for the centre", () => {
  const profile = P.normalizeProfile(profiles.open());
  const blocked = [];
  for (const group of profile.groups) for (const lesson of group.lessons) if (!lesson.canRemark) blocked.push([group.name, lesson.date, lesson.remarkBlockedText]);
  for (const item of profile.notCounted) if (!item.canRemark) blocked.push([item.groupName, item.date, item.remarkBlockedText]);
  assert.deepEqual(blocked, [["Математика 7", "2026-11-04", "По этому уроку замечание уже отправлено и ждёт ответа."], ["Математика 7", "2026-11-23", "Этот урок уже ждёт решения центра — ответ появится здесь."]]);
});

// ── the window: the lessons it offers ──────────────────────────────────────────────────────────────────

test("the lessons of the window: 11 of the groups + 4 «Не вошли» + «Урока нет в списке» LAST; newest first; the second line is where the lesson is now (the server's sum or reason)", () => {
  const choices = V.lessonChoices(P.normalizeProfile(profiles.open()), money);
  assert.equal(choices.length, 16);
  assert.equal(choices[15].value, V.NO_LESSON_VALUE);
  assert.equal(choices[15].label, "Урока нет в списке");
  const dates = choices.slice(0, 15).map((choice) => choice.date);
  assert.deepEqual(dates, [...dates].sort().reverse());
  assert.deepEqual(choices.slice(0, 4).map((choice) => [choice.label, choice.sublabel, choice.disabled]), [
    ["Математика 7 · ср, 25.11 · 17:00", "Перенесён на 27.11", false],
    ["Индивидуально: Азизов · вт, 24.11 · 15:00", "в зарплате · 25 000 сум", false],
    ["Математика 7 · пн, 23.11 · 17:00", "Этот урок уже ждёт решения центра — ответ появится здесь.", true],
    ["Математика 7 · пт, 20.11 · 17:00", "Без отметки · можно отметить самому", false],
  ]);
  assert.deepEqual(choices.filter((choice) => choice.disabled).map((choice) => choice.date), ["2026-11-23", "2026-11-04"]);
});

test("the lesson that can be marked by the teacher says so (`can_mark`); the one he cannot mark does not", () => {
  const raw = profiles.open();
  const unmarked = raw.not_counted.find((item) => item.reason_code === "unmarked");
  const choices = (profile) => V.lessonChoices(P.normalizeProfile(profile), money).find((choice) => choice.date === "2026-11-20");
  assert.match(choices(raw).sublabel, /можно отметить самому$/);
  unmarked.can_mark = false;
  assert.doesNotMatch(choices(raw).sublabel, /можно отметить самому/);
});

test("a lesson of a group with no `group_id` in the answer is not offered (the server could not take the remark); the window still has «Урока нет в списке»", () => {
  const raw = profiles.none();
  delete raw.groups[2].group_id;
  const choices = V.lessonChoices(P.normalizeProfile(raw), money);
  assert.equal(choices.length, 14 + 1);
  assert.ok(!choices.some((choice) => choice.label.startsWith("Физика 9")));
});

test("a month with no lessons (no rate): only «Урока нет в списке»", () => {
  const raw = profiles.none();
  Object.assign(raw, { total: null, groups: [], not_counted: null });
  assert.deepEqual(V.lessonChoices(P.normalizeProfile(raw), money).map((choice) => choice.value), [V.NO_LESSON_VALUE]);
});

// ── the trace: which remark stands under its lesson, which in the block ─────────────────────────────────

test("the trace: the remark of a lesson of the profile stands under it (the key is group + date + lesson); the block «Замечания» holds ALL the remarks of the month, the one of a lesson too", () => {
  const profile = P.normalizeProfile(profiles.open());
  const place = V.placeRemarks(profile);
  assert.deepEqual([...place.byLesson.keys()], [MATH_WED]);
  assert.deepEqual(place.all.map((remark) => V.remarkTitle(remark)).sort(), ["Математика 7 · ср, 04.11 · 17:00", "Урока нет в списке"]);
});

test("the block of the remarks: the newest first (by the day of sending), one of equal days keeps the order of the server", () => {
  const raw = profiles.open();
  raw.remarks[0].sent_on = "2026-11-20";
  raw.remarks[1].sent_on = "2026-11-28";
  const place = V.placeRemarks(P.normalizeProfile(raw));
  assert.deepEqual(place.all.map((remark) => remark.sentOn), ["2026-11-28", "2026-11-20"]);
  raw.remarks[0].sent_on = raw.remarks[1].sent_on = "2026-11-28";
  assert.deepEqual(V.placeRemarks(P.normalizeProfile(raw)).all.map((remark) => remark.id), P.normalizeProfile(raw).remarks.map((remark) => remark.id));
});

test("the remark whose lesson fell out of the profile (the group was handed to another teacher, the month got old) goes to the block with the group and the day of its SNAPSHOT", () => {
  const raw = profiles.open();
  raw.groups[0].lessons = raw.groups[0].lessons.filter((lesson) => lesson.date !== "2026-11-04");
  const place = V.placeRemarks(P.normalizeProfile(raw));
  assert.equal(place.byLesson.size, 0);
  assert.deepEqual(place.all.map((remark) => V.remarkTitle(remark)), ["Урока нет в списке", "Математика 7 · ср, 04.11 · 17:00"]);
});

test("two remarks about one lesson (the first was closed, the second is new): both stand under the lesson, the newest first", () => {
  const raw = profiles.resolved();
  raw.remarks.push({ ...clone(raw.remarks[1]), id: "second", status: "open", sent_on: "2026-12-01", reply: null, resolved_on: null });
  const place = V.placeRemarks(P.normalizeProfile(raw));
  assert.deepEqual(place.byLesson.get(MATH_WED).map((remark) => remark.id), ["second", "cda6f4ab-3167-44e6-b265-639f239a5031"]);
});

test("the words of the state: «Замечание отправлено» + 26.11 / «Разобрано» + 26.11 and the reply as a line of its own (the owner's words as they are); the short mark of a lesson has no day and no reply", () => {
  const [open, closed] = [P.normalizeProfile(profiles.open()).remarks[1], P.normalizeProfile(profiles.resolved()).remarks[1]];
  assert.deepEqual(L.remarkStateParts(open), { done: false, label: "Замечание отправлено", day: "26.11", reply: null });
  assert.deepEqual(L.remarkStateParts(closed), { done: true, label: "Разобрано", day: "26.11", reply: "Проверили: урок в расчёте" });
  assert.deepEqual(L.remarkStateParts({ ...closed, reply: null }), { done: true, label: "Разобрано", day: "26.11", reply: null });
  assert.equal(L.remarkStateParts({ ...closed, reply: "<b>да</b> & «нет»" }).reply, "<b>да</b> & «нет»");
  assert.equal(L.remarkMark(open), "замечание отправлено");
  assert.equal(L.remarkMark(closed), "замечание разобрано");
});

// ── which months may be written about (LESSONS 212: the last days of a month and the 1st) ────────────────

test("a remark is written about the current and the previous month: the 1st, the last day, the turn of the year", () => {
  const may = V.canWriteAbout;
  assert.deepEqual(["2026-12", "2026-11", "2026-10", "2027-01"].map((month) => may(month, "2026-12-02")), [true, true, false, false]);
  assert.deepEqual(["2026-12", "2026-11", "2026-10"].map((month) => may(month, "2026-12-01")), [true, true, false], "the 1st: November is still the previous month");
  assert.deepEqual(["2026-12", "2026-11", "2026-10"].map((month) => may(month, "2026-12-31")), [true, true, false], "the last day");
  assert.deepEqual(["2027-01", "2026-12", "2026-11"].map((month) => may(month, "2027-01-01")), [true, true, false], "the turn of the year");
  assert.deepEqual(["2026-03", "2026-02", "2026-01"].map((month) => may(month, "2026-03-31")), [true, true, false]);
});

// ── the text of the remark and the words of a refusal ────────────────────────────────────────────────

test("the text: 3-500 letters, the ends are not counted, a letter is a letter (an emoji is one); the counter counts what the teacher sees; the field never takes more than the server", () => {
  assert.deepEqual(["", "  ", "ab", " ab ", "abc", " abc ", "а".repeat(500), "а".repeat(501)].map(L.remarkTextOk), [false, false, false, false, true, true, true, false]);
  assert.equal(L.remarkTextOk("😀😀😀"), true);
  assert.equal(L.remarkCounter("😀😀😀"), "3 из 500");
  assert.equal(L.remarkCounter(""), "0 из 500");
  assert.equal(Array.from(L.clipRemarkText("я".repeat(900))).length, 500);
  assert.equal(L.clipRemarkText("короткий"), "короткий");
});

test("a refusal says the server's own words and its code; only 429 / REMARK_LIMIT is the limit; a break of the net has its own words", () => {
  const eachCode = Object.keys(EXAMPLES).filter((name) => /^refuse_(409|422|429)_REMARK_|^refuse_422_MONTH_INVALID/.test(name));
  assert.ok(eachCode.length >= 11, "the real records of every code");
  for (const name of eachCode) {
    const detail = EXAMPLES[name].body.detail;
    const out = L.refusalOf({ status: EXAMPLES[name].status, code: detail.code, message: detail.message });
    assert.deepEqual([out.code, out.message, out.limit], [detail.code, detail.message, detail.code === "REMARK_LIMIT"], name);
  }
  assert.deepEqual(L.refusalOf({ status: 0, message: "Нет связи с сервером" }), { code: "", message: "Нет связи с сервером", limit: false });
  assert.equal(L.refusalOf(null).message, L.REMARK_FALLBACK);
  assert.equal(L.refusalOf({ status: 500 }, "своё").message, "своё");
  assert.equal(L.refusalOf({ status: 429 }).limit, false, "a 429 with no code is the general limiter, not the limit of the day");
  assert.equal(L.refusalOf({ status: 429, code: "REMARK_LIMIT" }).limit, true);
  assert.equal(L.refusalOf({ status: 200, code: "REMARK_LIMIT" }).limit, true, "the code decides");
});

// ── the owner's list, the closed remark, the signal over the months ─────────────────────────────────────

test("the owner's list of the real answer: two open remarks of Камол; the one about a lesson says what it is NOW in the pay (the server's words) and where its journal is; «Урока нет в списке» has neither", () => {
  const list = L.normalizeOwnerRemarks(body("owner_list_of_teacher_A"));
  assert.deepEqual([list.month, list.teacherName, list.openCount, list.items.length], ["2026-11", "Камол Эргашев", 2, 2]);
  const [free, lesson] = list.items;
  assert.deepEqual([free.nowInPay, free.lessonLink, free.groupId], [null, null, null]);
  assert.deepEqual([lesson.nowInPay.inPay, env.plain(lesson.nowInPay.text), lesson.nowInPay.text], [true, "168 750 сум", body("owner_list_of_teacher_A").items[1].now_in_pay.text]);   // the server's own text, as it is
  assert.deepEqual(lesson.lessonLink, { groupId: "fc465957-95de-5bb8-882b-131130fedc11", date: "2026-11-04", lessonId: "lesson-wed" });
  assert.equal(lesson.authorName, "Камол Эргашев");
});

test("the owner's list: open first (the server's order inside), closed after; a list that is not a list is null (the window says a failure, never «замечаний нет»)", () => {
  const raw = body("owner_list_of_teacher_A");
  raw.items[0].status = "resolved";
  raw.items[0].reply = "Исправили";
  raw.items[0].resolved_on = "2026-11-27";
  assert.deepEqual(L.normalizeOwnerRemarks(raw).items.map((item) => item.status), ["open", "resolved"]);
  for (const bad of [null, [], "x", {}, { month: "2026-11", teacher_id: "a" }, { month: "bad", teacher_id: "a", items: [] }, { month: "2026-11", items: [] }]) assert.equal(L.normalizeOwnerRemarks(bad), null);
  assert.deepEqual(L.normalizeOwnerRemarks({ month: "2026-11", teacher_id: "a", items: [] }).items, []);
});

test("the owner's item: an item without an author is dropped; the lesson link needs all three parts and a lesson; unknown fields do not pass", () => {
  const raw = body("owner_list_of_teacher_A");
  raw.items[1].lesson_link.lesson_id = null;
  raw.items[0].author_id = null;
  raw.items[1].secret = "x";
  const list = L.normalizeOwnerRemarks(raw);
  assert.equal(list.items.length, 1);
  assert.equal(list.items[0].lessonLink, null);
  assert.ok(!("secret" in list.items[0]));
});

test("the answer of «Разобрано»: the closed remark with the reply and the day; a closed remark has no link to nothing", () => {
  const closed = L.normalizeOwnerRemark(body("owner_resolve_with_reply"));
  assert.deepEqual([closed.status, closed.reply, closed.resolvedOn, env.plain(closed.nowInPay.text)], ["resolved", "Проверили: урок в расчёте", "2026-11-26", "168 750 сум"]);
  assert.equal(L.normalizeOwnerRemark({ id: "x" }), null);
});

test("the signal over the months: the real answer is one month with 2 open; months are oldest first, a twin and a month with 0 are dropped; not a list - no signal", () => {
  assert.deepEqual(L.normalizeRemarkMonths(body("owner_remark_months_signal")), [{ month: "2026-11", open: 2 }]);
  assert.deepEqual(L.normalizeRemarkMonths({ items: [{ month: "2026-11", open: 1 }, { month: "2026-09", open: 3 }, { month: "2026-11", open: 5 }, { month: "2026-10", open: 0 }, { month: "bad", open: 1 }] }), [{ month: "2026-09", open: 3 }, { month: "2026-11", open: 1 }]);
  for (const bad of [null, {}, [], { items: "x" }]) assert.equal(L.normalizeRemarkMonths(bad), null);
});

test("the line over the other months: the open month of the page is not repeated; «Ноябрь — 2» (the year only for another year); nothing for none", () => {
  const months = L.normalizeRemarkMonths({ items: [{ month: "2026-11", open: 2 }, { month: "2026-12", open: 1 }, { month: "2025-12", open: 4 }] });
  assert.deepEqual(L.remarkMonthParts(months, "2026-12", "2026-12-02"), [{ month: "2025-12", text: "Декабрь 2025 — 4" }, { month: "2026-11", text: "Ноябрь — 2" }]);
  assert.deepEqual(L.remarkMonthParts(months, "2026-11", "2026-12-02").map((part) => part.month), ["2025-12", "2026-12"]);
  assert.deepEqual(L.remarkMonthParts(null, "2026-11", "2026-12-02"), []);
  assert.deepEqual(L.remarkMonthParts([{ month: "2026-11", open: 2 }], "2026-11", "2026-12-02"), []);
});

test("the counter of a row: «1 замечание» / «2 замечания» / «5 замечаний» / «11 замечаний» / «21 замечание»", () => {
  assert.deepEqual([1, 2, 4, 5, 11, 12, 21, 22, 25].map(L.remarksCountText), ["1 замечание", "2 замечания", "4 замечания", "5 замечаний", "11 замечаний", "12 замечаний", "21 замечание", "22 замечания", "25 замечаний"]);
});

// ── the owner's page: a row for the remarks only is not a payroll row ───────────────────────────────

const rows = () => {
  const month = body("owner_month_list_row_open_remarks");
  return [...month.teachers, { ...body("owner_month_row_remark_only")[0] }];
};

test("the row of the author with no lessons and no sheet (`remark_only`) is NOT in «Рассчитать всех»: the real month asks for the 2 teachers with lessons, never the third", () => {
  const all = rows();
  assert.equal(all[2].remark_only, true);
  assert.deepEqual(PAY.calculationScope(all).map((row) => row.teacher_name), ["Камол Эргашев", "Сергей Ли"]);
  assert.deepEqual(EXAMPLES.owner_calculate_all_skips_remark_only.body.answered.length, 2);
  assert.equal(EXAMPLES.owner_calculate_all_skips_remark_only.body.asked.length, 3, "the server itself skips the third: the screen need not even ask for it");
});

test("the row for the remarks only changes nothing in the gate, the totals and «сохранено N из M»", () => {
  const two = rows().slice(0, 2);
  const three = rows();
  assert.deepEqual(PAY.calculationGate(three), PAY.calculationGate(two));
  assert.equal(PAY.monthTotals("2026-11", three, false).saved, PAY.monthTotals("2026-11", two, false).saved);
  assert.equal(PAY.monthTotals("2026-11", three, false).saved, "сохранено 0 из 2");
  assert.deepEqual(PAY.monthTotals("2026-11", three, false).tiles, PAY.monthTotals("2026-11", two, false).tiles);
  assert.deepEqual(PAY.teacherMonthNumbers(three[2]), { salary: null, caption: null, was: null, paid: null, rest: { kind: "none", amount: 0 } });
  assert.deepEqual(three.map(PAY.isPayrollRow), [true, true, false]);
});

test("a month with ONLY a row for the remarks: nothing to calculate and no «Зарплата сохранена у всех» (nobody was to save)", () => {
  const only = [rows()[2]];
  assert.deepEqual(PAY.calculationScope(only), []);
  assert.deepEqual([PAY.calculationGate(only).ready, PAY.calculationGate(only).text], [false, null]);
});

test("open_remarks of a row: a whole number from 0 (the server may not say)", () => {
  assert.deepEqual([{ open_remarks: 2 }, { open_remarks: 0 }, {}, { open_remarks: "3" }, { open_remarks: -1 }, { open_remarks: null }].map(PAY.openRemarksOf), [2, 0, 0, 3, 0, 0]);
  assert.deepEqual(rows().map(PAY.openRemarksOf), [2, 0, 1]);
});

test("the guard of the files: the test reads the real records (35) of the server", () => {
  assert.equal(Object.keys(EXAMPLES).length, 35);
  assert.equal(refusal("refuse_429_REMARK_LIMIT").status, 429);
});

test("the lessons with no id are not offered (as the groups with no id); the heading of a month has no «г.» from ONE helper", () => {
  const raw = profiles.open();
  const before = V.lessonChoices(P.normalizeProfile(raw), money).length;
  raw.groups[0].lessons[0].lesson_id = null;
  raw.not_counted[0].lesson_id = "";
  assert.equal(V.lessonChoices(P.normalizeProfile(raw), money).length, before - 2);
  assert.ok(V.lessonChoices(P.normalizeProfile(raw), money).every((choice) => choice.value === V.NO_LESSON_VALUE || choice.lessonId));
  assert.equal(PAY.monthHeading("2026-11"), "Ноябрь 2026");
  assert.equal(PAY.monthHeading("не месяц"), "не месяц");
});

test("a sent remark is put into the profile at once: the remark (once), one less left today, its lesson cannot be chosen again; an unknown lesson and a repeat change nothing else", () => {
  const profile = P.normalizeProfile(profiles.none());
  const sent = L.remarkOf(body("create_201_about_a_lesson"));
  const next = V.withSentRemark(profile, sent);
  assert.equal(next.remarks.length, 1);
  assert.equal(next.remarksLeftToday, profile.remarksLeftToday - 1);
  const wed = V.lessonChoices(next, money).find((choice) => choice.value === MATH_WED);
  assert.equal(wed.disabled, true);
  assert.equal(V.placeRemarks(next).byLesson.get(MATH_WED).length, 1);
  const again = V.withSentRemark(next, sent);
  assert.deepEqual([again.remarks.length, again.remarksLeftToday], [1, profile.remarksLeftToday - 1], "the same remark twice is one");
  assert.equal(V.withSentRemark({ ...profile, remarksLeftToday: null }, sent).remarksLeftToday, null);
  assert.equal(V.withSentRemark({ ...profile, remarksLeftToday: 0 }, sent).remarksLeftToday, 0);
});
