// LESSON-TAILS Э6: «Расписание на сегодня» of the dashboard: a lesson whose cancellation WAITS says the server's word (`attendanceStates[].stateLabel`), a decided cancellation stays «Отменён».
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { answer, plain } = require("./helpers/lesson-rules-answers.cjs");

const ctx = setup(test);
const SUMMARY = /\/teacher\/dashboard\/summary$/;
const noise = (errors) => errors.filter((text) => !/404|Failed to load resource|409|422|500/.test(text));

const server = (summary) => (r) => {
  if (SUMMARY.test(r.path)) return { json: summary };
  if (r.path === "/exams/live-summary") return { json: [] };
  return null;
};
async function openDashboard(summary, width = 1280) {
  const run = await openPage(ctx.browser, "lesson-tails.entry.tsx", server(summary), { width, height: width === 375 ? 800 : 900, today: summary.businessDate });
  await run.page.evaluate(() => window.mount("dashboard"));
  await run.page.waitForSelector("text=Расписание на сегодня");
  return run;
}

for (const width of [1280, 375]) {
  test(`Э6 (${width}): the lesson with a waiting cancellation says «Отмена ждёт подтверждения» (amber), not «Отменён» (the real answer teacher_dashboard_waiting_cancellation)`, async () => {
    const summary = answer("teacher_dashboard_waiting_cancellation");
    assert.deepEqual([summary.attendanceStates[0].cancellationKind, summary.attendanceStates[0].stateLabel], ["unconfirmed", "Отмена ждёт подтверждения"]);
    const { page, errors } = await openDashboard(summary, width);
    await page.waitForSelector('[data-testid="cancellation-waiting"]');
    assert.equal(plain(await page.textContent('[data-testid="cancellation-waiting"]')), "Отмена ждёт подтверждения");
    const card = page.locator('[data-testid="cancellation-waiting"]').locator("xpath=ancestor::div[contains(@class,'rounded-2xl')][1]");
    assert.ok(!/тменён/i.test(plain(await card.textContent())), "the card of the lesson says neither «Отменён» nor the chip «Урок отменён» (it would contradict the waiting)");
    const name = await card.locator("p").first().evaluate((el) => [el.scrollWidth, el.clientWidth]);
    assert.ok(name[0] <= name[1], `the name of the group is not cut by the label (${name})`);
    assert.match(await page.getAttribute('[data-testid="cancellation-waiting"]', "class"), /bg-warning-50/, "the amber (warn) tone of the design system: somebody has to act");
    const probe = await page.evaluate(layoutProbe, "body");
    // the card «Ближайшее действие» cuts its long title with an ellipsis by design (not a part of this task): the rest of the page must not leave its box
    assert.deepEqual([probe.bad.filter((line) => !/next-action-card/.test(line)), probe.scroll > 0], [[], false], `nothing leaves its box at ${width}`);
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

test("Э6: a DECIDED cancellation (the state has another kind, no label) stays «Отменён»; a waiting kind with the label in other words shows the server's words", async () => {
  const summary = answer("teacher_dashboard_waiting_cancellation");
  const decided = { ...summary, attendanceStates: summary.attendanceStates.map((s) => ({ ...s, cancellationKind: "centre", stateLabel: null })) };
  const one = await openDashboard(decided);
  await one.page.waitForSelector("text=Отменён");
  assert.equal(await one.page.locator('[data-testid="cancellation-waiting"]').count(), 0);
  await one.page.close();
  const reworded = { ...summary, attendanceStates: summary.attendanceStates.map((s) => ({ ...s, stateLabel: "Слова сервера" })) };
  const two = await openDashboard(reworded);
  await two.page.waitForSelector('[data-testid="cancellation-waiting"]');
  assert.equal(plain(await two.page.textContent('[data-testid="cancellation-waiting"]')), "Слова сервера");
  await two.page.close();
});

test("Э6: a lesson a substitute leads is still grey «Ведёт замена» (the new branch does not take it)", async () => {
  const summary = answer("teacher_dashboard_waiting_cancellation");
  const led = { ...summary, attendanceStates: [], todayLessons: summary.todayLessons.map((l) => ({ ...l, replacedBy: { id: "s1", name: "Каримов Н." }, substitutionOutcome: null })) };
  const { page } = await openDashboard(led);
  await page.waitForSelector('[data-testid="led-by-substitute"]');
  assert.equal(await page.locator('[data-testid="cancellation-waiting"]').count(), 0);
  await page.close();
});

// ── Э7: the schedule of the teacher, «Посещаемость сегодня» ─────────────────────────────────────────────────────
const DAY = "2026-11-25";                      // Wednesday; the page clock stands at noon of it, the lessons are in the afternoon (before the start: no minute of the border matters)
const world = answer("teacher_dashboard_waiting_cancellation");
const GROUPS = world.groups;
const lessonOf = (n, over = {}) => ({
  ...world.todayLessons[0], id: `lesson-${n}`, startTime: `${14 + n}:00`, endTime: `${14 + n}:45`, occurrenceDate: DAY, dayOfWeek: 3, teacherId: "u1",
  substitutionRequest: null, substitutionOutcome: null, waiting: false, reportedBy: null, canWithdraw: null, ...over,
});
const scheduleServer = (lessons, statuses = {}) => (r) => {
  if (r.path === "/auth/org/groups") return { json: GROUPS };
  if (r.path === "/auth/org/schedule") return { json: [] };
  if (r.path === "/auth/org/schedule/occurrences") return { json: lessons };
  if (r.path === "/auth/org/attendance/open-actions") return { json: [] };
  if (/\/auth\/org\/groups\/[^/]+\/attendance$/.test(r.path)) return { json: { records: {}, statuses, versions: {}, rosterStudentIds: {} } };
  if (r.path === "/exams/live-summary") return { json: [] };
  return null;
};
async function openSchedule(lessons, statuses = {}, width = 1280) {
  const run = await openPage(ctx.browser, "lesson-tails.entry.tsx", scheduleServer(lessons, statuses), { width, height: width === 375 ? 800 : 900, today: DAY });
  await run.page.evaluate(() => window.mount("schedule", { id: "u1", role: "teacher", org_role: "teacher" }));
  await run.page.waitForSelector("text=Посещаемость сегодня");
  return run;
}
const attendanceTile = async (page) => plain(await page.locator("p:has-text('Посещаемость сегодня')").locator("xpath=..").textContent());

for (const width of [1280, 375]) {
  test(`Э7 (${width}): three lessons a SUBSTITUTE leads today are not in the plan of the main teacher: «0 / 0», «Нет занятий для отметки», no «не отмечен»; each card says «Ведёт замена: …»`, async () => {
    const lessons = [1, 2, 3].map((n) => lessonOf(n, { replacedBy: { id: "s1", name: "Каримов Н." } }));
    const { page, errors } = await openSchedule(lessons, {}, width);
    await page.waitForSelector('[data-testid="led-by-substitute"]');
    assert.equal(await page.locator('[data-testid="led-by-substitute"]').count(), 3);
    assert.equal(plain(await page.locator('[data-testid="led-by-substitute"]').first().textContent()), "Ведёт замена: Каримов Н.");
    const tile = await attendanceTile(page);
    assert.match(tile, /0 \/ 0/);
    assert.match(tile, /Нет занятий для отметки/);
    assert.ok(!/не отмечен|Нужно отметить|Сначала начните|Отмечено/.test(tile), tile);
    assert.ok(!/Начать урок/.test(plain(await page.textContent("body"))), "nothing to start in a lesson a substitute leads");
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

test("Э7: the SUBSTITUTE has the same three lessons in his list (no `replacedBy`): they count - «3 / 3» after the marks", async () => {
  const lessons = [1, 2, 3].map((n) => lessonOf(n, { isSubstitution: true, replacedBy: null }));
  const statuses = Object.fromEntries([1, 2, 3].map((n) => [`${DAY}_lesson-${n}`, "completed"]));
  const { page } = await openSchedule(lessons, statuses);
  assert.match(await attendanceTile(page), /3 \/ 3/);
  assert.match(await attendanceTile(page), /Все занятия отмечены/);
  await page.close();
});

test("Э7: the main teacher with one lesson of his own and one led by a substitute: the plan counts ONE, the cancelled count stays apart", async () => {
  const lessons = [lessonOf(1), lessonOf(2, { replacedBy: { id: "s1", name: "Каримов Н." } })];
  const { page } = await openSchedule(lessons);
  assert.match(await attendanceTile(page), /0 \/ 1/);
  assert.match(plain(await page.textContent("body")), /Всего запланировано 1 занятие/);
  await page.close();
});
