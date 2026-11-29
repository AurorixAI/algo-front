// LESSON-TAILS (screens), the small pure rules: the border «урок закончился» of the dashboard (`phaseOf`, from the MINUTE of the end, as the server counts it), the line of a request of the teacher
// (the start of the lesson stands after the date), the state of a waiting cancellation by its CODE.
const assert = require("node:assert/strict");
const test = require("node:test");
const { lib } = require("./helpers/money1-env.cjs");
const A = lib("teacher-agenda.ts");
const S = lib("substitutions.ts");

const LESSON = { id: "l1", startTime: "10:00", endTime: "11:30", replacedBy: null, substitutionOutcome: null };
const phaseAt = (hhmm, status = () => "scheduled") => {
  const [h, m] = hhmm.split(":").map(Number);
  const agenda = A.todayAgenda([LESSON], status, h * 60 + m);
  return agenda.entries[0]?.phase ?? null;
};

test("С4 (screen): a lesson 10:00–11:30 that was not started is «to_start» up to 11:29 and «missed» from 11:30 - the minute the server lets «Разобрать пропущенный урок» in (the dashboard must not offer «Начать» there)", () => {
  assert.equal(phaseAt("09:59"), "upcoming");
  assert.equal(phaseAt("10:00"), "to_start");
  assert.equal(phaseAt("11:29"), "to_start", "a minute before the end: the lesson can still be started");
  assert.equal(phaseAt("11:30"), "missed", "the minute of the end: the server already says «пропущенный»");
  assert.equal(phaseAt("11:31"), "missed");
  // a started lesson is not «missed» whatever the clock says; a held one is done
  assert.equal(phaseAt("11:30", () => "in_progress"), "in_progress");
  assert.equal(phaseAt("11:30", () => "completed"), "done");
});

test("С4 (screen): the same border for «the next lesson ahead» and the counter «осталось»: a lesson at its minute of the end is not «remaining»", () => {
  const agenda = (minutes) => A.todayAgenda([LESSON], () => "scheduled", minutes);
  assert.equal(agenda(11 * 60 + 29).remaining, 1);
  assert.equal(agenda(11 * 60 + 30).remaining, 0);
});

test("Э1: «пн, 23.11 · 10:00 · Математика 7» - the start of the lesson stands after the date and names the button «Отозвать» too; without a start - the old line", () => {
  assert.equal(S.myRequestLine({ group: { id: "g", name: "Математика 7" }, lesson: { lessonId: "l", date: "2026-11-23", startTime: "10:00", endTime: "11:30" } }), "пн, 23.11 · 10:00 · Математика 7");
  assert.equal(S.myRequestLine({ group: { id: "g", name: "М23П З Замена" }, lesson: { lessonId: "l", date: "2026-11-29", startTime: "00:10", endTime: "00:40" } }), "вс, 29.11 · 00:10 · М23П З Замена");
  assert.equal(S.myRequestLine({ group: { id: "g", name: "Математика 7" }, lesson: { lessonId: "l", date: "2026-11-23", startTime: null, endTime: null } }), "пн, 23.11 · Математика 7");
});

test("Э6: a waiting cancellation is told by the CODE `unconfirmed` and shows the server's word; any other kind (or none) says nothing", () => {
  assert.equal(A.waitingCancellationLabel({ cancellationKind: "unconfirmed", stateLabel: "Отмена ждёт подтверждения" }), "Отмена ждёт подтверждения");
  assert.equal(A.waitingCancellationLabel({ cancellationKind: "unconfirmed", stateLabel: "Слова сервера" }), "Слова сервера");
  assert.equal(A.waitingCancellationLabel({ cancellationKind: "unconfirmed", stateLabel: null }), null, "LESSON-TAILS ЭФ6: the code without the server's word: no mark - the screen has no copy of the words");
  assert.equal(A.waitingCancellationLabel({ cancellationKind: "unconfirmed", stateLabel: "  " }), null);
  for (const kind of ["centre", "holiday", null, undefined]) assert.equal(A.waitingCancellationLabel({ cancellationKind: kind, stateLabel: "Отмена ждёт подтверждения" }), null, String(kind));
  assert.equal(A.waitingCancellationLabel(undefined), null);
});

// ── ЭФ1: ONE border «the lesson has ended» for the dashboard card, the panel of the lesson and the schedule ──
test("ЭФ1: a lesson 10:00–11:30 is «идёт / готов» at 11:29 and «пропущен / overdue» at 11:30 - the same minute for the card of the dashboard, the panel of the lesson, the schedule and the date-based helper", () => {
  const T = lib("schedule-time.ts");
  const P = lib("lesson-panel-view.ts");
  const C = lib("schedule-card-actions.ts");
  const lesson = { startTime: "10:00", endTime: "11:30", dayOfWeek: 3 };
  const status = (minutes) => T.getLessonTimeStatus(lesson, 3, false, false, minutes);
  const banner = (minutes) => P.lessonPanelBanner({ status: "scheduled", relation: "today", tooOld: false, isDirty: false, hasSavedMarks: false, hasSubsequentStarted: false, time: status(minutes) });
  const at = (hhmm) => new Date(`2026-11-25T${hhmm}:00+05:00`);
  const dateBased = (hhmm) => C.lessonHasEnded({ date: "2026-11-25", today: "2026-11-25", endTime: "11:30", now: at(hhmm) });
  const cases = [
    // [minutes, phase of the dashboard card, isPastEndTime of the schedule card, banner of the panel, date-based helper]
    ["11:29", "to_start", false, "ready", false],
    ["11:30", "missed", true, "overdue", true],
    ["11:31", "missed", true, "overdue", true],
  ];
  for (const [hhmm, phase, past, bannerName, ended] of cases) {
    const minutes = T.minutesOfTime(hhmm);
    assert.equal(A.todayAgenda([{ ...LESSON }], () => "scheduled", minutes).entries[0].phase, phase, `${hhmm}: the card of the dashboard`);
    assert.equal(status(minutes).isPastEndTime, past, `${hhmm}: the card of the schedule`);
    assert.equal(banner(minutes), bannerName, `${hhmm}: the panel of the lesson`);
    assert.equal(dateBased(hhmm), ended, `${hhmm}: the date-based helper (the dropdown «Урока не было», the rows of the plan of the week)`);
  }
  assert.equal(T.endMinuteReached(T.minutesOfTime("11:29"), T.minutesOfTime("11:30")), false);
  assert.equal(T.endMinuteReached(T.minutesOfTime("11:30"), T.minutesOfTime("11:30")), true);
  assert.doesNotMatch(require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "src", "lib", "schedule-time.ts"), "utf8"), /nowMinutes\s*>\s*endMinutes/, "no second copy of the border");
});

// ── ЭФ2 / ЭФ3: the lesson of the main teacher that a SUBSTITUTE leads is in no counter of «my» lessons ──
test("ЭФ2: `weekPlan` - three lessons led by a substitute: planned 0, completed 0, not started 0; the lesson of the substitute (no `replacedBy`) counts; the words of the line under the plan say who leads", () => {
  const Plan = lib("schedule-plan.ts");
  const led = [1, 2, 3].map((n) => ({ date: `2026-11-2${n}`, status: "scheduled", replacedBy: { id: "s1", name: "Каримов Н." } }));
  const p = Plan.weekPlan(led, "2026-11-25");
  assert.deepEqual([p.planned, p.completed, p.cancelled, p.moved, p.ledByOther, p.notStarted, p.needsCompletion, p.remaining], [0, 0, 0, 0, 3, 0, 0, 0], "a past lesson led by another is not «не отмечен» for me");
  assert.equal(Plan.weekPlanDescription(p, (a, b) => `${a}/${b}`), "Ведёт замена: 3");
  const mine = led.map(({ date, status }) => ({ date, status }));
  const q = Plan.weekPlan(mine, "2026-11-25");
  assert.deepEqual([q.planned, q.ledByOther, q.notStarted], [3, 0, 3], "the substitute himself: his list has the lessons without `replacedBy`: 3 planned, all three of the past days are not marked");
  const mixed = Plan.weekPlan([...led, { date: "2026-11-26", status: "scheduled" }], "2026-11-25");
  assert.deepEqual([mixed.planned, mixed.ledByOther], [1, 3]);
});
