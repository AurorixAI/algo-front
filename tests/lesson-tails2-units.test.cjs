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
});

test("Э3: `weekDataWord` - the data of the week is here: no word; awaited: «Загружаем…»; failed: «Неделя не загружена»; the page uses ONE flag for the tile, the tab, the window and the grid", () => {
  assert.equal(Plan.weekDataWord({ weekLoading: false, loadFailed: false }), null);
  assert.equal(Plan.weekDataWord({ weekLoading: false, loadFailed: true }), null, "a refresh that failed over data that is here: the numbers stay, the banner says «не обновлена»");
  assert.equal(Plan.weekDataWord({ weekLoading: true, loadFailed: false }), "Загружаем…");
  assert.equal(Plan.weekDataWord({ weekLoading: true, loadFailed: true }), "Неделя не загружена");
  assert.equal(Plan.WEEK_NOT_REFRESHED_WORD, "Неделя не обновлена");
  // the ONE source-reading check of this file: the word of a week without data is taken from ONE function (the places that draw it are tested in `dom-lesson-tails2-screens`)
  assert.equal((read("src/app/teacher/schedule/page.tsx").match(/weekDataWord\(/g) ?? []).length, 1, "one flag");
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
});

test("Э6: the words of the restore note are «перерасчёт» (the dictionary of the server), nowhere «вычет» in the screens' texts", () => {
  assert.equal(R.RESTORE_NOTE_CENTRE, "Урок снова станет запланированным, перерасчёт у учеников (если он был) исчезнет. Экзамены, снятые с урока при отмене, не вернутся — назначьте их заново.");
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]));
  const hits = walk(path.join(__dirname, "..", "src")).filter((file) => /\.(ts|tsx)$/.test(file)).filter((file) => /[Вв]ычет/.test(fs.readFileSync(file, "utf8")));
  assert.deepEqual(hits.map((file) => path.relative(path.join(__dirname, ".."), file)), []);
});

// ── ЭФ14 / ЭФ15: «a substitute leads this lesson» is ONE function; a cancellation is stronger than a replacement ──
const A = lib("teacher-agenda.ts");
const WHO = { id: "s1", name: "Каримов Н." };
test("ЭФ15: `substituteLeads` - a replacement that is neither cancelled nor moved away; held by the substitute is still led by him", () => {
  assert.equal(A.substituteLeads({ replacedBy: WHO }, "scheduled"), true);
  assert.equal(A.substituteLeads({ replacedBy: WHO }, "in_progress"), true);
  assert.equal(A.substituteLeads({ replacedBy: WHO }, "completed"), true, "already held by the substitute: still his lesson led by another");
  assert.equal(A.substituteLeads({ replacedBy: WHO }, "cancelled"), false, "cancelled: not led by anybody");
  assert.equal(A.substituteLeads({ replacedBy: WHO, substitutionOutcome: { kind: "cancelled" } }, "scheduled"), false, "the outcome says cancelled");
  assert.equal(A.substituteLeads({ replacedBy: WHO, substitutionOutcome: { kind: "rescheduled" } }, "scheduled"), false, "moved away");
  assert.equal(A.substituteLeads({ replacedBy: null }, "scheduled"), false, "no substitute");
  assert.equal(A.substituteLeads({}, undefined), false);
  assert.equal(A.onAgenda({ replacedBy: WHO }, "scheduled"), false, "a lesson led by another is not on the agenda of the teacher");
});

test("ЭФ14: the plan of the week - 4 led by a substitute + 1 cancelled with a substitute -> «ведёт замена: 4», «отменено 1»; the lesson of his own cancelled + the cancelled with a substitute -> «отменено 2»", () => {
  const led = [1, 2, 3, 4].map((n) => ({ date: `2026-11-2${n}`, status: "scheduled", replacedBy: WHO }));
  const gone = { date: "2026-11-25", status: "cancelled", replacedBy: WHO };
  const p = Plan.weekPlan([...led, gone], "2026-11-25");
  assert.deepEqual([p.planned, p.ledByOther, p.cancelled, p.moved], [0, 4, 1, 0]);
  assert.equal(Plan.weekPlanDescription(p, (a, b) => `${a}/${b}`), "Ведёт замена: 4 · отменено или перенесено: 1");
  const two = Plan.weekPlan([{ date: "2026-11-25", status: "cancelled" }, gone], "2026-11-25");
  assert.deepEqual([two.cancelled, two.ledByOther, two.planned], [2, 0, 0]);
  const byOutcome = Plan.weekPlan([{ date: "2026-11-25", status: "scheduled", outcome: { kind: "cancelled" }, replacedBy: WHO }], "2026-11-25");
  assert.deepEqual([byOutcome.cancelled, byOutcome.ledByOther], [1, 0], "the outcome of the cancellation is stronger than the replacement too");
  const moved = Plan.weekPlan([{ date: "2026-11-25", status: "scheduled", outcome: { kind: "rescheduled" }, replacedBy: WHO }], "2026-11-25");
  assert.deepEqual([moved.moved, moved.ledByOther, moved.cancelled], [1, 0, 0], "moved away with a substitute: in «перенесено» of his plan");
  const held = Plan.weekPlan([{ date: "2026-11-24", status: "completed", replacedBy: WHO }], "2026-11-25");
  assert.deepEqual([held.ledByOther, held.completed, held.planned], [1, 0, 0], "held by the substitute: «ведёт замена», not his «проведено»");
  const own = Plan.weekPlan([{ date: "2026-11-25", status: "cancelled" }], "2026-11-25");
  assert.deepEqual([own.cancelled, own.ledByOther], [1, 0], "a cancelled lesson of his own stays «отменено»");
});

test("Э2Ф5: `schedule-plan` and `teacher-agenda` no longer import each other - both read `lesson-out-of-plan` (no imports of its own), the old path of `outOfPlan` / `isMovedAway` still works", () => {
  const imports = (file) => [...read(file).matchAll(/^(?:import|export)[^;]*?from "([^"]+)"/gms)].map((m) => m[1]);
  assert.ok(!imports("src/lib/teacher-agenda.ts").some((p) => /schedule-plan/.test(p)), "teacher-agenda does not read schedule-plan");
  assert.ok(imports("src/lib/schedule-plan.ts").includes("./teacher-agenda"), "one direction: schedule-plan -> teacher-agenda");
  assert.deepEqual(imports("src/lib/lesson-out-of-plan.ts"), ["./substitution-types"], "the small module reads only types");
  const Mod = lib("lesson-out-of-plan.ts");
  assert.equal(Plan.outOfPlan, Mod.outOfPlan);
  assert.equal(Plan.isMovedAway, Mod.isMovedAway);
  assert.equal(Plan.outOfPlan({ status: "cancelled" }), "cancelled");
  assert.equal(Plan.outOfPlan({ outcome: { kind: "rescheduled" } }), "moved");
});

test("Э2Ф4: the row of a student of «Вернуть на отметку» is the name and the sum - no tail of a pack (the server sends `students: []` on this path)", () => {
  const src = read("src/components/groups/restore-consequences.tsx");
  assert.doesNotMatch(src, /packOf|sameStudent|deduction-tail|studentEffectText/);
});
