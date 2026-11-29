// LESSON-TAILS-2 (screens): Э1 «Что изменится» of «Вернуть на отметку» does not say the same sentence twice (the window and the panel of the lesson), Э3 the teacher's schedule while the lessons of the
// shown week are not here (awaited / failed): every number of the week is a dash, no «уроков нет».  The REAL components and pages in a real DOM; the server answered by the test (LESSONS 143, 197, 201).
const assert = require("node:assert/strict");
const test = require("node:test");
const { launch, openPage } = require("./helpers/dom-page.cjs");
const { setup } = require("./helpers/money2-w2.cjs");
const { OWNER_EFFECTS, EMPTY_EFFECTS } = require("./helpers/dom-answers.cjs");
const { deferred } = require("./helpers/dom-answers.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { answer, plain } = require("./helpers/lesson-rules-answers.cjs");

const ctx = setup(test);
const noise = (errors) => errors.filter((text) => !/404|Failed to load resource|409|422|500/.test(text));

// ── Э1 ──────────────────────────────────────────────────────────────────────────────────────────────────────
const PHRASE = "Ученикам снимем перерасчёт за урок: всего 45 000 сум";            // the sentence of the server (`moneyEffects.text`) that the rows of the block already say
const names = ["Иванов Иван", "Петрова Мария", "Сидоров Пётр"];
const students = (count) => names.slice(0, count).map((name, i) => ({ studentId: `s${i + 1}`, name, delta: -1 }));
const deductions = (count) => names.slice(0, count).map((name, i) => ({ studentId: `s${i + 1}`, name, amount: 15000 }));
const restoreServer = (count, effects = {}) => (request) => {
  if (request.path !== "/auth/org/groups/g1/lessons/restore") return null;
  return { json: { ok: true, restored: false, dryRun: true, returnedToReview: true, moneyEffects: { students: students(count), payroll: [], text: PHRASE, dryRun: true, ...effects }, deductions: deductions(count) } };
};
const openWindow = async (server, width) => {
  const run = await openPage(ctx.browser, "money.entry.tsx", server, { width, height: width === 375 ? 800 : 900 });
  await run.page.evaluate(() => window.mount("review"));
  await run.page.waitForSelector('[data-testid="return-review-deductions"]');
  return run;
};
const openPanel = async (server, width) => {
  const run = await openPage(ctx.browser, "money.entry.tsx", server, { width, height: width === 375 ? 800 : 900 });
  await run.page.evaluate(() => window.mount("sheet"));
  await run.page.click('[data-testid="sheet-restore"]');
  await run.page.fill("#sheet-reason", "центр работает, выходной отменили");
  await run.page.waitForSelector('[data-testid="return-review-deductions"]');
  return run;
};
for (const [place, open] of [["window", openWindow], ["panel of the lesson", openPanel]]) {
  for (const width of [1280, 375]) {
    test(`Э1 (${place}, ${width}): 3 students - the rows and «Всего 45 000 сум», the sentence of the server is NOT repeated under them`, async () => {
      const { page, errors } = await open(restoreServer(3), width);
      const block = plain(await page.textContent('[data-testid="return-review-deductions"]'));
      assert.match(block, /^Что изменится\s*Ученикам снимем перерасчёт за этот урок\s*Иванов Иван\s*(?:·[^0-9]*)?15 000 сум\s*Петрова Мария\s*(?:·[^0-9]*)?15 000 сум\s*Сидоров Пётр\s*(?:·[^0-9]*)?15 000 сум\s*Всего\s*45 000 сум$/, block);
      assert.equal(await page.locator('[data-testid="effect-line"]').count(), 0, "no line of the effects under the table");
      assert.ok(!plain(await page.textContent("body")).includes("за урок: всего"), "the sentence of the server is not on the screen");
      const probe = await page.evaluate(layoutProbe, '[data-testid="return-review-deductions"]');
      assert.deepEqual([probe.bad, probe.scroll > 0], [[], false], `nothing leaves its box at ${width}`);
      assert.deepEqual(noise(errors), []);
      await page.close();
    });
  }
  test(`Э1 (${place}): 1 student - no «Всего», no repeat; the pay of a teacher and the warning «numbers could not be worked out» stay in the block`, async () => {
    const one = await open(restoreServer(1), 1280);
    const text = plain(await one.page.textContent('[data-testid="return-review-deductions"]'));
    assert.match(text, /^Что изменится\s*Ученикам снимем перерасчёт за этот урок\s*Иванов Иван\s*(?:·[^0-9]*)?15 000 сум$/, text);
    assert.ok(!/Всего/.test(text));
    await one.page.close();
    const pay = await open(restoreServer(3, { payroll: OWNER_EFFECTS.payroll }), 1280);
    const withPay = plain(await pay.page.textContent('[data-testid="return-review-deductions"]'));
    assert.match(withPay, /Зарплата Каримовой К\. за октябрь/, "the pay of the teacher is in its place");
    assert.match(withPay, /Всего\s*45 000 сум/);
    assert.ok(!withPay.includes("за урок: всего"));
    await pay.page.close();
    const warn = await open(restoreServer(3, { unavailable: true }), 1280);
    const withWarn = plain(await warn.page.textContent('[data-testid="return-review-deductions"]'));
    assert.match(withWarn, /Всего\s*45 000 сум/);
    assert.ok(await warn.page.locator('[data-testid="effect-line"]').count() >= 1, "the warning line stays");
    assert.ok(!withWarn.includes("за урок: всего"));
    await warn.page.close();
  });
}
test("Э1: 0 rows - the grey line of the window (`RETURN_REVIEW_NONE_TEXT`), no block of the students", async () => {
  const run = await openPage(ctx.browser, "money.entry.tsx", (request) => (request.path === "/auth/org/groups/g1/lessons/restore" ? { json: { ok: true, restored: false, dryRun: true, moneyEffects: { ...EMPTY_EFFECTS, text: PHRASE }, deductions: [] } } : null));
  await run.page.evaluate(() => window.mount("review"));
  await run.page.waitForSelector('[data-testid="money-effects-none"]');
  assert.equal(plain(await run.page.textContent('[data-testid="money-effects-none"]')), "Счета учеников и сохранённые ведомости не изменятся.");
  assert.equal(await run.page.locator('[data-testid="return-review-deductions"]').count(), 0);
  await run.page.close();
});

// ── Э3 ──────────────────────────────────────────────────────────────────────────────────────────────────────
const DAY = "2026-11-25";                         // Wednesday; the week is 23.11 - 29.11
const world = answer("teacher_dashboard_waiting_cancellation");
const lessonOf = (n, over = {}) => ({
  ...world.todayLessons[0], id: `lesson-${n}`, startTime: `${14 + n}:00`, endTime: `${14 + n}:45`, occurrenceDate: DAY, dayOfWeek: 3, teacherId: "u1",
  substitutionRequest: null, substitutionOutcome: null, waiting: false, reportedBy: null, canWithdraw: null, ...over,
});
const LESSONS = [1, 2, 3].map((n) => lessonOf(n));
const isWeek = (r) => /date_from=2026-11-23/.test(r.query) && /date_to=2026-11-29/.test(r.query);
const weekServer = (week) => (r) => {
  if (r.path === "/auth/org/groups") return { json: world.groups };
  if (r.path === "/auth/org/schedule") return { json: [] };
  if (r.path === "/auth/org/schedule/occurrences") return /date_from=2026-11-30/.test(r.query) ? { status: 500, json: { detail: "boom" } } : isWeek(r) ? week(r) : { json: LESSONS };
  if (r.path === "/auth/org/attendance/open-actions") return { json: [] };
  if (/\/auth\/org\/groups\/[^/]+\/attendance$/.test(r.path)) return { json: { records: {}, statuses: {}, versions: {}, rosterStudentIds: {} } };
  if (r.path === "/exams/live-summary") return { json: [] };
  return null;
};
async function openSchedule(week, width) {
  const run = await openPage(ctx.browser, "lesson-tails.entry.tsx", weekServer(week), { width, height: width === 375 ? 800 : 900, today: DAY });
  await run.page.evaluate(() => window.mount("schedule", { id: "u1", role: "teacher", org_role: "teacher" }));
  await run.page.waitForSelector("text=Посещаемость сегодня");
  return run;
}
const tile = async (page) => plain(await page.locator("p:text-is('План недели')").locator("xpath=..").textContent());
const tab = async (page) => plain(await page.locator("button", { hasText: "На неделю" }).filter({ has: page.locator("span.rounded-full") }).first().textContent());
const shownNumber = (page) => page.locator("p:text-is('План недели')").locator("xpath=..").getByText(/^\d+\s*урок/).first().waitFor();

for (const width of [1280, 375]) {
  test(`Э3 (${width}): the week could NOT be read - dashes on the tile, the tab and the window, «Неделя не загружена» in the grid; no «уроков нет» anywhere; the retry brings the VISIBLE number`, async () => {
    let fail = true;
    const { page, errors } = await openSchedule(() => (fail ? { status: 500, json: { detail: "boom" } } : { json: LESSONS }), width);
    await page.waitForSelector('text=/Неделя не загружена/');
    const seen = await tile(page);
    assert.match(seen, /^План недели\s*—\s*Неделя не загружена$/, seen);
    assert.match(await tab(page), /^На неделю\s*—$/);
    assert.ok(!/уроков нет|занятий нет — |На эту неделю/.test(await tile(page)));
    // the banner says «не загружена» (there was no week at all), not «не обновлена»
    assert.equal(await page.locator("text=Неделя не обновлена").count(), 0);
    await page.locator('button[aria-label="Открыть подробный план недели"]').click();
    await page.waitForSelector('[data-testid="week-plan-unknown"]');
    const dialog = plain(await page.textContent('[role="dialog"]'));
    assert.match(dialog, /По плану\s*—\s*Проведено\s*—\s*Отменено\s*—/, dialog);
    assert.match(dialog, /Неделя не загружена/);
    assert.ok(!/На эту неделю занятий нет|Добавьте урок, и он появится здесь/.test(dialog), "no «занятий нет — Добавьте урок»");
    await page.keyboard.press("Escape");
    await page.locator("button", { hasText: "На неделю" }).first().click();
    await page.waitForSelector("text=Неделя не загружена");
    assert.equal(await page.locator("text=Нет занятий").count(), 0, "the grid says «не загружена», not «Нет занятий»");
    fail = false;
    await page.locator('button:has-text("Повторить")').first().click();
    await shownNumber(page);
    assert.match(await tile(page), /^План недели\s*3\s*урока/);
    assert.match(await tab(page), /^На неделю\s*3$/);
    assert.equal(await page.locator("text=Неделя не загружена").count(), 0);
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

test("Э3: the week is AWAITED - dashes and «Загружаем…», not «0 уроков»; then the real number", async () => {
  const hold = deferred();
  const { page } = await openSchedule(() => hold.promise.then(() => ({ json: LESSONS })), 1280);
  assert.match(await tile(page), /^План недели\s*—\s*Загружаем…$/);
  assert.match(await tab(page), /^На неделю\s*—$/);
  await page.locator('button[aria-label="Открыть подробный план недели"]').click();
  await page.waitForSelector('[data-testid="week-plan-unknown"]');
  assert.match(plain(await page.textContent('[role="dialog"]')), /По плану\s*—.*Загружаем…/);
  assert.equal(await page.locator('[role="dialog"] button:has-text("Повторить")').count(), 0, "nothing failed - nothing to retry");
  await page.locator('[role="dialog"]').getByRole("button", { name: /Закрыть|Отмена/ }).last().click();
  await page.waitForSelector('[role="dialog"]', { state: "detached" });
  hold.open();
  await shownNumber(page);
  assert.match(await tile(page), /^План недели\s*3\s*урока/);
  assert.equal(await page.locator('[data-testid="week-plan-unknown"]').count(), 0);
  await page.close();
});

test("Э3: the teacher moves to the NEXT week and it cannot be read - the numbers of the week he left are not shown under the new dates: dashes and «Неделя не загружена»; back to the week that is here - its numbers at once", async () => {
  const { page } = await openSchedule(() => ({ json: LESSONS }), 1280);
  await shownNumber(page);
  await page.locator("button", { hasText: "На неделю" }).first().click();
  await page.locator('button[title="Следующая неделя"]').click();
  await page.waitForSelector("text=/Неделя не загружена/");
  assert.match(await tile(page), /^План недели\s*—\s*Неделя не загружена$/);
  assert.match(await tab(page), /^На неделю\s*—$/);
  assert.equal(await page.locator("text=Нет занятий").count(), 0);
  await page.locator('button:has-text("К текущей неделе")').click();
  await shownNumber(page);
  assert.match(await tile(page), /^План недели\s*3\s*урока/);
  await page.close();
});
