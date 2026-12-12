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
/** The 15 s tick is kept by the page for the test (nothing waits for the real time). */
const takeTick = () => {
  window.__t = [];
  const setInt = window.setInterval.bind(window);
  window.setInterval = (fn, ms, ...rest) => { if (ms === 15000) { window.__t.push(fn); return -1; } return setInt(fn, ms, ...rest); };
};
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
  const run = await openPage(ctx.browser, "lesson-tails.entry.tsx", server(liveSummary), { width, height: width === 375 ? 800 : 900, today: DAY, initScript: takeTick });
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

test("an ERROR before the first answer: the slot stays «loading» (not «nothing is running») and ONE yellow one-line banner shows (role alert, no server text, no «Повторить»); the next self-made ask gives the answer", async () => {
  let fail = true;
  const { page } = await open(() => (fail ? { status: 500, json: { detail: "Сервис временно недоступен" } } : { json: [EXAM] }));
  await page.waitForSelector("text=Не удалось загрузить экзамены. Повторяем…");
  const banner = page.locator('[data-testid="schedule-exams-not-loaded"]');
  assert.equal(await banner.getAttribute("role"), "alert");
  assert.equal(await banner.getAttribute("data-variant"), "warning");
  assert.equal(await banner.locator("button").count(), 0, "no button inside");
  assert.equal(await page.getByRole("button", { name: /повтор/i }).count(), 0, "no retry button: the retry goes by itself");
  assert.equal(await page.locator("text=Сервис временно недоступен").count(), 0, "the text of the server is not shown");
  assert.equal(await page.locator("text=Показано последнее подтверждённое состояние").count(), 0, "before the first answer nothing is «confirmed»");
  assert.equal(await page.locator('[data-testid="live-exam-loading"]').count(), 1, "still «loading», the first answer has not come");
  assert.equal(await page.locator('[data-testid="live-exam-loading"]').getAttribute("aria-label"), "Загружаем экзамены…", "the aria-label stays");
  assert.ok(!/Загружаем экзамены/.test(plain(await page.locator('[data-testid="live-exam-loading"]').textContent())), "the grey bars have no caption under the banner: one message, not two");
  assert.equal(await page.locator('[data-testid="schedule-next-step"]').count(), 0);
  fail = false;
  await page.evaluate(() => window.__t.at(-1)());
  await page.waitForSelector('a[href="/teacher/exams/ex1"]');
  assert.equal(await page.locator('[data-testid="schedule-exams-not-loaded"]').count(), 0, "a good answer takes the banner away");
  await page.close();
});

for (const width of [1280, 375]) {
  test(`(${width}) ERROR before the first answer: the banner is ONE line of text in the warning tone and fits the screen`, async () => {
    const { page } = await open(() => ({ status: 500, json: { detail: "Сервис временно недоступен" } }), width);
    const banner = page.locator('[data-testid="schedule-exams-not-loaded"]');
    await banner.waitFor();
    assert.equal(plain(await banner.textContent()), "Не удалось загрузить экзамены. Повторяем…");
    const box = await banner.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= width, "inside the screen");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/error_${width}.png` });
    await page.close();
  });
}

for (const width of [1280, 375]) {
  test(`(${width}) an ERROR after a verified answer keeps the old words: the last confirmed state is shown (a busy server is quiet once, the banner shows at the repeat)`, async () => {
    let fail = false;
    const { page } = await open(() => (fail ? { status: 500, json: { detail: "boom" } } : { json: [EXAM] }), width);
    await page.waitForSelector('a[href="/teacher/exams/ex1"]');
    fail = true;
    const tickNow = () => page.evaluate(() => window.__t.at(-1)());
    await tickNow();
    await tickNow();
    await page.waitForSelector("text=Показано последнее подтверждённое состояние");
    assert.equal(await page.locator("text=Не удалось загрузить экзамены. Повторяем…").count(), 0);
    const stale = page.getByRole("alert").filter({ hasText: "Не удалось обновить состояние экзаменов" });
    assert.equal(plain(await stale.locator("p, div").filter({ hasText: /^Показано последнее/ }).first().textContent()), "Показано последнее подтверждённое состояние.");
    assert.equal(await page.locator("text=boom").count(), 0, "the text of the server is not shown after the first answer");
    assert.equal(await page.getByRole("button", { name: /повторить/i }).count(), 1, "the retry button stays: the data is there, the person may refresh by hand");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/stale_schedule_${width}.png` });
    assert.equal(await page.locator('a[href="/teacher/exams/ex1"]').count(), 1, "the confirmed card stays");
    await page.close();
  });
}
