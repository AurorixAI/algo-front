// READY-1 3.2: the exam slot of the teacher's schedule («Ближайшее действие» of a day without lessons) in three states: loading / nothing running / an exam running.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { answer, plain } = require("./helpers/lesson-rules-answers.cjs");

const ctx = setup(test);
const DAY = "2026-11-25";
const world = answer("teacher_dashboard_waiting_cancellation");
const SHOTS = process.env.R1B_SHOTS || "";
const EXAM = { exam_id: "ex1", title: "Итоговая работа по алгебре", status: "active", group_name: "Алгебра 9-А" };
const LONG = { ...EXAM, title: "Итоговая контрольная работа по алгебре и началам анализа за первое полугодие", group_name: "Алгебра и начала анализа, углублённый курс, 11-Б" };

function server(liveSummary) {
  return (r) => {
    if (r.path === "/auth/org/groups") return { json: world.groups };
    if (r.path === "/auth/org/schedule") return { json: [] };
    if (r.path === "/auth/org/schedule/occurrences") return { json: [] };
    if (r.path === "/auth/org/attendance/open-actions") return { json: [] };
    if (r.path === "/exams/live-summary") return liveSummary(r);
    return null;
  };
}
async function open(liveSummary, width = 1280) {
  const run = await openPage(ctx.browser, "lesson-tails.entry.tsx", server(liveSummary), { width, height: width === 375 ? 800 : 900, today: DAY });
  await run.page.evaluate(() => window.mount("schedule", { id: "u1", role: "teacher", org_role: "teacher" }));
  await run.page.waitForSelector("text=Посещаемость сегодня");
  return run;
}
async function shot(page, name, width) {
  if (!SHOTS) return;
  const block = page.locator('[data-testid="live-exam-loading"], [data-testid="schedule-next-step"], a[href^="/teacher/exams/"]').first();
  await block.screenshot({ path: `${SHOTS}/${name}_${width}.png` });
}
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

for (const width of [1280, 375]) {
  test(`(${width}) LOADING: before the first answer the slot says «Загружаем экзамены…» (a skeleton), not «nothing to do»; then the answer replaces it`, async () => {
    const gate = deferred();
    const { page, errors } = await open(async () => { await gate.promise; return { json: [EXAM] }; }, width);
    await page.waitForSelector('[data-testid="live-exam-loading"]');
    assert.equal(await page.locator('[data-testid="schedule-next-step"]').count(), 0, "no «nothing to do» card while the answer is unknown");
    assert.match(plain(await page.locator('[data-testid="live-exam-loading"]').textContent()), /Загружаем экзамены…/);
    assert.ok(await page.locator('[data-testid="live-exam-loading"] .animate-pulse').count() >= 2, "a skeleton of the design system");
    await shot(page, "loading", width);
    gate.resolve();
    await page.waitForSelector('a[href="/teacher/exams/ex1"]');
    assert.equal(await page.locator('[data-testid="live-exam-loading"]').count(), 0);
    assert.deepEqual(errors.filter((t) => !/404|Failed to load resource/.test(t)), []);
    await page.close();
  });

  test(`(${width}) EMPTY: an answer without a running exam gives the quiet «nothing to do» card`, async () => {
    const { page } = await open(() => ({ json: [] }), width);
    await page.waitForSelector('[data-testid="schedule-next-step"][data-step="closed"]');
    assert.equal(await page.locator('[data-testid="live-exam-loading"]').count(), 0);
    await shot(page, "empty", width);
    await page.close();
  });

  test(`(${width}) CARDS: a running exam shows its card (long names stay inside the box)`, async () => {
    const { page } = await open(() => ({ json: [LONG] }), width);
    await page.waitForSelector('a[href="/teacher/exams/ex1"]');
    assert.match(plain(await page.textContent('a[href="/teacher/exams/ex1"]')), /Сейчас проводится экзамен/);
    assert.equal(await page.locator('[data-testid="live-exam-loading"]').count(), 0);
    const probe = await page.evaluate(layoutProbe, "body");
    assert.deepEqual([probe.bad.filter((l) => !/next-action-card|truncate/.test(l)), probe.scroll > 0], [[], false], `nothing leaves its box at ${width}`);
    await shot(page, "cards", width);
    await page.close();
  });
}

test("an ERROR before the first answer: the skeleton stays (not «nothing is running») and the banner with «retry» shows; the retry then gives the answer", async () => {
  let fail = true;
  const { page } = await open(() => (fail ? { status: 500, json: { detail: "boom" } } : { json: [EXAM] }));
  await page.waitForSelector('text=Показано последнее подтверждённое состояние');
  assert.equal(await page.locator('[data-testid="live-exam-loading"]').count(), 1, "still «loading», the first answer has not come");
  assert.equal(await page.locator('[data-testid="schedule-next-step"]').count(), 0);
  fail = false;
  await page.getByRole("button", { name: /повтор/i }).first().click();
  await page.waitForSelector('a[href="/teacher/exams/ex1"]');
  await page.close();
});
