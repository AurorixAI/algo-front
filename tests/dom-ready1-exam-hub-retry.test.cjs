// READY-1 ALGO-80 S-O (tail of the exam tails): the page of an exam of the teacher that could not open it because the server is busy (503) offers «Повторить» (the same retry as the library, `DataLoadError`);
// a refusal that repeating cannot fix (403) and «не найден» (404) stay as they were: no retry.  The REAL page in a real DOM; the server is played by the test.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");

const ctx = setup(test);
const DRAFT = { exam_id: "E1", title: "Алгебра 7", status: "print_ready", total_time_minutes: 40, variants_count: 1, tasks_per_variant: 5, settings: {}, delivery_mode: "print", print_package: { version: 1, status: "ready" }, skills_covered: [], created_at: "2026-12-01T00:00:00Z", variants: [] };
const WORDS = "Сервис занят. Повторите через минуту.";
/** `answer()` is the server's answer to the draft at the moment (the page itself asks a busy 503 again twice before it gives up). */
const open = async (answer, width = 1280) => {
  const run = await openPage(ctx.browser, "ready1-front.entry.tsx", (request) => (request.method === "GET" && request.path === "/exams/E1/draft" ? answer() : null), { width, height: 900 });
  await run.page.evaluate(() => window.mountHub("E1"));
  return run;
};

for (const width of [1280, 375]) {
  test(`(${width}) the exam did not open because the server is busy (503): «Не удалось открыть экзамен» with «Повторить»; the press loads it again and the exam opens`, async () => {
    let busy = true;
    const { page, calls } = await open(() => (busy ? { status: 503, json: { detail: WORDS } } : { json: DRAFT }), width);
    await page.getByText("Не удалось открыть экзамен").waitFor({ timeout: 30000 });
    const retry = page.getByRole("button", { name: "Повторить" });
    assert.equal(await retry.count(), 1);
    assert.ok((await page.locator("body").innerText()).includes(WORDS), "the server's words stay");
    busy = false;
    await retry.click();
    await page.waitForFunction(() => !document.body.innerText.includes("Не удалось открыть экзамен"), null, { timeout: 30000 });
    assert.ok((await page.locator("body").textContent()).includes("Алгебра 7"), "the exam is open");
    assert.equal(calls.filter((c) => c.path === "/exams/E1/draft").length >= 2, true, "the load was repeated");
  });
}

for (const [status, title] of [[403, "Не удалось открыть экзамен"], [404, "Экзамен не найден"]]) {
  test(`(${status}) a refusal that repeating cannot fix: «${title}» as before, no «Повторить»`, async () => {
    const { page } = await open(() => ({ status, json: { detail: "Нет доступа" } }));
    await page.getByText(title).waitFor({ timeout: 30000 });
    assert.equal(await page.getByRole("button", { name: "Повторить" }).count(), 0);
    assert.equal(await page.getByRole("link", { name: /библиотеку экзаменов/ }).count(), 1, "the way back stays");
  });
}

// S-Q 55.11: a cut line (no answer at all, status 0) is as passing as a busy server: «Повторить» is offered there too, the press loads the exam again
for (const width of [1280, 375]) {
  test(`(${width}) 55.11 the exam did not open because the line was cut (no answer, status 0): «Не удалось открыть экзамен» with «Повторить»; the press loads it again and the exam opens`, async () => {
    let cut = true;
    const { page, calls } = await open(() => (cut ? { abort: true } : { json: DRAFT }), width);
    await page.getByText("Не удалось открыть экзамен").waitFor({ timeout: 30000 });
    const retry = page.getByRole("button", { name: "Повторить" });
    assert.equal(await retry.count(), 1, "the cut line offers «Повторить»");
    assert.equal(await page.getByText("Экзамен не найден").count(), 0, "a cut line is not «не найден»");
    cut = false;
    await retry.click();
    await page.waitForFunction(() => !document.body.innerText.includes("Не удалось открыть экзамен"), null, { timeout: 30000 });
    assert.ok((await page.locator("body").textContent()).includes("Алгебра 7"), "the exam is open");
    assert.equal(calls.filter((c) => c.path === "/exams/E1/draft").length >= 2, true);
  });
}

// S-W 61 №5: the page of an exam uses the SAME rule as the library (`isTransientApiError`): the proxy's 502 / 504 offer «Повторить» too (before it was 503 and 0 only)
for (const status of [502, 504]) {
  test(`(${status}) the proxy did not pass the request: «Не удалось открыть экзамен» with «Повторить»; the press loads the exam again`, async () => {
    let broken = true;
    const { page, calls } = await open(() => (broken ? { status, json: { detail: "Bad Gateway" } } : { json: DRAFT }));
    await page.getByText("Не удалось открыть экзамен").waitFor({ timeout: 40000 });
    const retry = page.getByRole("button", { name: "Повторить" });
    assert.equal(await retry.count(), 1);
    broken = false;
    await retry.click();
    await page.waitForFunction(() => !document.body.innerText.includes("Не удалось открыть экзамен"), null, { timeout: 30000 });
    assert.equal(calls.filter((c) => c.path === "/exams/E1/draft").length >= 2, true);
  });
}
