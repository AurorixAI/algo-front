// LESSON-TAILS-2 (screens), the small pure rules: Э2 the grey line of «Вернуть на отметку» by the kind of the cancellation, Э3 the word of a week whose data is not here, Э4 the line of the plan of the week
// (0 of mine, a substitute leads some, some cancelled / moved), Э5 `lessonHasEnded` by the INSTANT of the end and the given `now`, Э6 the word «перерасчёт» (the dictionary), not «вычет».
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { lib } = require("./helpers/money1-env.cjs");
const J = lib("journal-chips.ts");
const Plan = lib("schedule-plan.ts");
const C = lib("schedule-card-actions.ts");
const R = lib("lesson-restore.ts");
const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

test("Э2: the line under «Вернуть на отметку» - centre / holiday / unknown (null, undefined, unconfirmed)", () => {
  assert.equal(J.returnReviewHint("centre"), "Урок снова ждёт отметки; перерасчёт ученикам снимется.");
  assert.equal(J.returnReviewHint("holiday"), "Урок снова ждёт отметки.");
  assert.equal(J.returnReviewHint(null), "Урок снова ждёт отметки.");
  assert.equal(J.returnReviewHint(undefined), "Урок снова ждёт отметки.");
  assert.equal(J.returnReviewHint("unconfirmed"), "Урок снова ждёт отметки.");
  assert.match(read("src/components/groups/group-attendance-journal.tsx"), /returnReviewHint\(attendanceData\?\.cancellationKinds\?\.\[columnMenu\.key\] \?\? null\)/, "the journal asks the kind of THIS column");
});

test("Э3: `weekDataWord` - the data of the week is here: no word; awaited: «Загружаем…»; failed: «Неделя не загружена»; the page uses ONE flag for the tile, the tab, the window and the grid", () => {
  assert.equal(Plan.weekDataWord({ weekLoading: false, loadFailed: false }), null);
  assert.equal(Plan.weekDataWord({ weekLoading: false, loadFailed: true }), null, "a refresh that failed over data that is here: the numbers stay, the banner says «не обновлена»");
  assert.equal(Plan.weekDataWord({ weekLoading: true, loadFailed: false }), "Загружаем…");
  assert.equal(Plan.weekDataWord({ weekLoading: true, loadFailed: true }), "Неделя не загружена");
  assert.equal(Plan.WEEK_NOT_REFRESHED_WORD, "Неделя не обновлена");
  const page = read("src/app/teacher/schedule/page.tsx");
  assert.equal((page.match(/weekDataWord\(/g) ?? []).length, 1, "one flag");
  for (const part of ["{weekCount}", "weekWord ?? weekPlanDescription", "weekWord === null ? weekKpi.completed", "weekWord === null ? weekKpi.cancelled", '{weekWord ?? "Нет занятий"}', "weekWord !== null ? ("]) assert.ok(page.includes(part), part);
  assert.match(page, /title=\{weekLoading \? WEEK_NOT_LOADED_WORD : WEEK_NOT_REFRESHED_WORD\}/, "the title of the strip: no data at all - «не загружена», else «не обновлена»");
});

test("Э4: the line of the plan of the week - 0 mine + 3 by a substitute / + 2 cancelled or moved / 0 + 0 + 2 / nothing", () => {
  const progress = (a, b) => `${a}/${b}`;
  const line = (planned, ledByOther, cancelled, moved) => Plan.weekPlanDescription({ planned, completed: 0, cancelled, moved, ledByOther }, progress);
  assert.equal(line(0, 3, 0, 0), "Ведёт замена: 3");
  assert.equal(line(0, 3, 2, 0), "Ведёт замена: 3 · отменено или перенесено: 2");
  assert.equal(line(0, 3, 1, 1), "Ведёт замена: 3 · отменено или перенесено: 2");
  assert.equal(line(0, 0, 2, 0), "Все занятия недели отменены или перенесены");
  assert.equal(line(0, 0, 0, 0), "На эту неделю уроков нет");
  assert.equal(line(2, 3, 0, 0), "0/2", "some are mine: the progress, as before");
});

// «Э5»: the lesson yesterday 23:50–23:59 with the `today` of the caller still yesterday (stale) and the real `now` 00:00 of the next day
const at = (iso) => new Date(`${iso}+05:00`);
test("Э5: `lessonHasEnded` - the end is an instant compared with the given `now`; a stale `today` does not keep the lesson «not over»", () => {
  assert.equal(C.lessonHasEnded({ date: "2026-11-25", today: "2026-11-25", endTime: "23:59", now: at("2026-11-26T00:00:00") }), true, "stale today, now past midnight: over");
  assert.equal(C.lessonHasEnded({ date: "2026-11-25", today: "2026-11-25", endTime: "23:59", now: at("2026-11-25T23:58:59") }), false, "a minute before");
  assert.equal(C.lessonHasEnded({ date: "2026-11-26", today: "2026-11-26", endTime: "10:45", now: at("2026-11-26T10:45:00") }), true, "the minute of the end");
  assert.equal(C.lessonHasEnded({ date: "2026-11-26", today: "2026-11-26", endTime: "10:45", now: at("2026-11-26T10:44:59") }), false, "a second before the minute");
  assert.equal(C.lessonHasEnded({ date: "2026-11-25", today: "2026-11-26", endTime: "23:59", now: at("2026-11-26T00:00:00") }), true, "a past day");
  assert.equal(C.lessonHasEnded({ date: "2026-11-27", today: "2026-11-26", endTime: "08:00", now: at("2026-11-26T23:00:00") }), false, "a later day");
  assert.equal(C.lessonHasEnded({ date: "2026-11-26", today: "2026-11-26", endTime: null, now: at("2026-11-26T23:00:00") }), false, "no readable end: the server has the last word");
  assert.doesNotMatch(read("src/lib/schedule-card-actions.ts"), /businessTimeMinutes|endMinuteReached/, "no minutes of the day left in the helper");
});

test("Э6: the words of the restore note are «перерасчёт» (the dictionary of the server), nowhere «вычет» in the screens' texts", () => {
  assert.equal(R.RESTORE_NOTE_CENTRE, "Урок снова станет запланированным, перерасчёт у учеников (если он был) исчезнет. Экзамены, снятые с урока при отмене, не вернутся — назначьте их заново.");
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]));
  const hits = walk(path.join(__dirname, "..", "src")).filter((file) => /\.(ts|tsx)$/.test(file)).filter((file) => /[Вв]ычет/.test(fs.readFileSync(file, "utf8")));
  assert.deepEqual(hits.map((file) => path.relative(path.join(__dirname, ".."), file)), []);
});

test("Э8: a substitute's lesson that was CANCELLED is in no counter of the plan of the week: 4 led + 1 cancelled with a substitute -> «Ведёт замена: 4», cancelled 0", () => {
  const led = [1, 2, 3, 4].map((n) => ({ date: `2026-11-2${n}`, status: "scheduled", replacedBy: { id: "s1", name: "Каримов Н." } }));
  const gone = { date: "2026-11-25", status: "cancelled", replacedBy: { id: "s1", name: "Каримов Н." } };
  const p = Plan.weekPlan([...led, gone], "2026-11-25");
  assert.deepEqual([p.planned, p.ledByOther, p.cancelled, p.moved], [0, 4, 0, 0]);
  assert.equal(Plan.weekPlanDescription(p, (a, b) => `${a}/${b}`), "Ведёт замена: 4");
  const moved = Plan.weekPlan([{ date: "2026-11-25", status: "scheduled", outcome: { kind: "rescheduled" }, replacedBy: { id: "s1", name: "К" } }], "2026-11-25");
  assert.deepEqual([moved.ledByOther, moved.moved, moved.cancelled], [0, 0, 0]);
  const own = Plan.weekPlan([{ date: "2026-11-25", status: "cancelled" }], "2026-11-25");
  assert.deepEqual([own.cancelled, own.ledByOther], [1, 0], "a cancelled lesson of his own stays «отменено»");
});
