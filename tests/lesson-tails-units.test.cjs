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
  assert.equal(A.waitingCancellationLabel({ cancellationKind: "unconfirmed", stateLabel: null }), "Отмена ждёт подтверждения", "the code without the word: the dictionary's word of the outcome");
  for (const kind of ["centre", "holiday", null, undefined]) assert.equal(A.waitingCancellationLabel({ cancellationKind: kind, stateLabel: "Отмена ждёт подтверждения" }), null, String(kind));
  assert.equal(A.waitingCancellationLabel(undefined), null);
});
