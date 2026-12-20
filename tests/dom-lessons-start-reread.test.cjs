// ALGO-95 / stability (ALGO101 spec 1): the start of the group is read again after EVERY change of the schedule, on the REAL schedule: a one-off lesson, a partial save of the weekdays, «Обновить» of the card of a lesson.
// The REAL scenario «a one-off lesson → Сохранить урок → onAdded(closed, recurring: false) → the start is read again» in the real schedule of a group.
// The one-off lesson never opens the window of the question by itself; the number of the reads and of the draws is finite and small; the page stays alive (it answers a click after the save).
const assert = require("node:assert/strict");
const test = require("node:test");
const W = require("./helpers/lessons-start-world.cjs");

const ctx = W.setup(test);
const LIMIT = { timeout: 60_000 };
const WEEK = [W.lesson("2027-01-15")];
const NO_SCHEDULE = { date: null, lineText: null, setText: null, confirmed: false, canEdit: true, question: null };
const reads = (run) => run.calls.filter(W.isRead);

const host = ({ after }) => {
  let saved = false;
  return (r) => {
    if (W.isRead(r)) return saved ? { json: after } : { json: NO_SCHEDULE };
    if (r.method === "POST" && r.path === "/auth/org/schedule/occurrences") {
      if (!/dry_run/.test(r.query || "")) saved = true;
      return { json: { id: "o1", groupId: "g1", date: r.body.lessonDate, startTime: r.body.startTime, endTime: r.body.endTime } };
    }
    if (r.method === "GET" && /\/auth\/org\/groups\/g1\/attendance$/.test(r.path)) return { json: W.attendanceAnswer(WEEK) };
    if (r.method === "GET" && r.path === "/auth/org/schedule") return { json: [] };
    return null;
  };
};

async function addOneOff(run) {
  await run.page.getByRole("button", { name: "Добавить в расписание" }).first().click();
  const dialog = run.page.getByRole("dialog", { name: "Добавить в расписание" });
  await dialog.waitFor();
  await dialog.getByRole("button", { name: /Разовое занятие/ }).click();
  await dialog.getByLabel("Дата занятия").fill("16.01.2027");
  await dialog.getByText("Дополнительный урок", { exact: true }).click();
  await dialog.getByText("Не включать в зарплату", { exact: true }).click();
  await dialog.getByLabel("Начало").fill("15:00");
  await dialog.getByLabel("Окончание").fill("16:30");
  await dialog.getByRole("button", { name: "Сохранить урок" }).click();
}

test("a one-off lesson saved in the real schedule: the page lives (answers a click), the start is read a FINITE number of times, the window of the question does not open by itself", LIMIT, async () => {
  const run = await W.mount(ctx, "schedule", host({ after: W.startAnswer() }), { width: 1280, user: W.OWNER, props: { viewerRole: "owner" }, fakeClock: true });
  await run.page.getByRole("button", { name: "Добавить в расписание" }).first().waitFor();
  await run.page.clock.runFor(500);
  const before = reads(run).length;
  await addOneOff(run);
  await run.page.waitForFunction(() => /добавлен|Урок/i.test(document.body.innerText) && !document.querySelector('[aria-modal="true"]'), null, { timeout: 15_000 });
  // the page is alive: a probe of the main thread answers at once (a hung page would not)
  const alive = await Promise.race([run.page.evaluate(() => 42), new Promise((resolve) => setTimeout(() => resolve("hung"), 5000))]);
  assert.equal(alive, 42);
  await run.page.clock.runFor(3000);
  const after = reads(run).length - before;
  assert.ok(after >= 1 && after <= 2, `the start is read ${after} times after one save (finite, small)`);
  assert.equal(await run.page.getByRole("dialog", { name: "Начало занятий" }).count(), 0, "a one-off lesson opens no window by itself");
  assert.equal(await run.page.locator('[data-testid="lessons-start-line"]').count(), 1, "the line of the start stands");
  // quiet: no new reads while nothing happens
  const settled = reads(run).length;
  await run.page.clock.runFor(30_000);   // half a minute of the page clock: nothing reads again by itself
  assert.equal(reads(run).length, settled, "no loop of the reads");
  await run.page.close();
});

const addDialog = async (run) => {
  await run.page.getByRole("button", { name: "Добавить в расписание" }).first().click();
  const dialog = run.page.getByRole("dialog", { name: "Добавить в расписание" });
  await dialog.waitFor();
  return dialog;
};

test("a PARTIAL save of the weekdays (Mon is written, Wed is refused): the start is read again once, the window of adding stays with its words, the window of the start does not open by itself", LIMIT, async () => {
  let saved = false;
  const answer = (r) => {
    if (W.isRead(r)) return { json: saved ? W.startAnswer() : NO_SCHEDULE };
    if (r.method === "POST" && r.path === "/auth/org/schedule/lessons" && r.body.dryRun) return { json: { id: "dry", groupId: "g1", dayOfWeek: r.body.dayOfWeek, dryRun: true, newLessons: null } };
    if (r.method === "POST" && r.path === "/auth/org/schedule/lessons") {
      if (r.body.dayOfWeek === 3) return { status: 409, json: { detail: { code: "TEACHER_BUSY", message: "В это время у преподавателя другой урок" } } };
      saved = true;
      return { json: { id: "l1", groupId: "g1", groupName: "7-А", dayOfWeek: r.body.dayOfWeek, startTime: r.body.startTime, endTime: r.body.endTime, room: null, format: "offline", color: "blue" } };
    }
    return host({ after: W.startAnswer() })(r);
  };
  const run = await W.mount(ctx, "schedule", answer, { width: 1280, user: W.OWNER, props: { viewerRole: "owner" }, fakeClock: true });
  await run.page.getByRole("button", { name: "Добавить в расписание" }).first().waitFor();
  const before = reads(run).length;
  const dialog = await addDialog(run);
  for (const name of ["Пн Понедельник", "Ср Среда"]) await dialog.getByRole("button", { name, exact: true }).click();
  await dialog.getByLabel("Начало").fill("15:00");
  await dialog.getByLabel("Окончание").fill("16:30");
  await dialog.getByRole("button", { name: "Сохранить урок" }).click();
  await run.page.waitForFunction(() => document.body.innerText.includes("Пн добавлен, Ср — преподаватель занят"), null, { timeout: 15_000 });
  await run.page.clock.runFor(3000);
  assert.equal(reads(run).length - before, 1, "the start is read ONCE after the partial save");
  assert.equal(await run.page.getByRole("dialog", { name: "Добавить в расписание" }).count(), 1, "the window of adding stays");
  assert.equal(await run.page.getByRole("dialog", { name: "Начало занятий" }).count(), 0, "the window of the start does not open over it");
  assert.equal(await run.page.locator('[data-testid="lessons-start-line"]').count(), 1, "the line stands, read again");
  await run.page.close();
});

test("«Обновить» in the card of a lesson (somebody changed it first, 409 LESSON_CHANGED on the check of the move): the card is closed, the schedule and the start of the group are read again, one read each", LIMIT, async () => {
  const answer = (r) => {
    if (r.method === "GET" && /\/lesson-move-check$/.test(r.path)) return { status: 409, json: { detail: { code: "LESSON_CHANGED", message: "Урок уже изменили. Обновите страницу" } } };
    if (W.isRead(r)) return { json: W.startAnswer() };
    return host({ after: W.startAnswer() })(r);
  };
  const run = await W.mount(ctx, "schedule", answer, { width: 1280, user: W.OWNER, props: { viewerRole: "owner" }, fakeClock: true });
  await run.page.locator('[data-testid="schedule-card"]').first().click();
  await run.page.getByRole("button", { name: "Перенести урок" }).click();
  await run.page.fill("#sheet-date", "16.01.2027");
  await run.page.keyboard.press("Tab");
  await run.page.clock.runFor(1500);
  const refresh = run.page.locator('[data-testid="sheet-refresh"]').first();
  await refresh.waitFor({ timeout: 10_000 });
  const startBefore = reads(run).length;
  const weekBefore = run.calls.filter((c) => c.method === "GET" && /\/groups\/g1\/attendance$/.test(c.path)).length;
  await refresh.click();
  await run.page.waitForFunction(() => !document.querySelector('[data-testid="sheet-refresh"]'), null, { timeout: 8000 });
  await run.page.clock.runFor(2000);
  assert.equal(reads(run).length - startBefore, 1, "the start is read again once");
  assert.equal(run.calls.filter((c) => c.method === "GET" && /\/groups\/g1\/attendance$/.test(c.path)).length - weekBefore, 1, "the week is read again once");
  assert.equal(await run.page.locator('[data-testid="lessons-start-line"]').count(), 1);
  await run.page.close();
});
