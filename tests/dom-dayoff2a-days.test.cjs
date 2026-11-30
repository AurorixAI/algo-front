// DAYOFF-2А Э5 / Э6 / Э7 / Р2-19: the notice after a day off, the window of the cancellation of a day off, the repeat of a busy read.  The server's OWN answers (tests/fixtures/lessonRules).
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup, OWNER } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { answer, WORLD_DAY, plain } = require("./helpers/lesson-rules-answers.cjs");

const ctx = setup(test);
const APPLIED = answer("day_off_applied");
const DAY = APPLIED.dayOff;
const PREVIEW = /\/days-off\/preview$/;
const VOID = /\/days-off\/[^/]+\/void$/;
const noise = (errors) => errors.filter((text) => !/404|Failed to load resource|409|422|500|503/.test(text));
const server = ({ applied = APPLIED, days = [DAY], voidDry = answer("day_off_void_dry_run_period_closed") } = {}) => (r) => {
  if (r.method === "GET" && r.path === "/auth/org/days-off") return { json: days };
  if (PREVIEW.test(r.path)) return { json: answer("day_off_preview_kept_converted_cancel_with_money_text") };
  if (r.method === "POST" && r.path === "/auth/org/days-off") return { json: applied };
  if (VOID.test(r.path)) return { json: /dry_run=true/.test(r.query) ? voidDry : answer("day_off_void_period_closed") };
  return null;
};
async function open(srv, { width = 1280, height } = {}) {
  const run = await openPage(ctx.browser, "lesson-rules.entry.tsx", srv, { width, height: height ?? (width === 375 ? 800 : 900), today: WORLD_DAY });
  await run.page.evaluate((who) => window.mount("days-off", who), OWNER);
  await run.page.waitForSelector('[data-testid="days-off-panel"]');
  return run;
}
const give = async (srv, opts) => {
  const run = await open(srv, opts);
  await run.page.waitForSelector('[data-testid="days-off-list"]');
  await run.page.click('[data-testid="day-off-new"]');
  await run.page.waitForSelector('[data-testid="day-off-plan-text"]');
  await run.page.fill("#day-off-reason", "Хайит");
  await run.page.waitForFunction(() => !document.querySelector('[data-testid="day-off-apply"]')?.disabled, null, { timeout: 5000 });
  await run.page.click('[data-testid="day-off-apply"]');
  await run.page.waitForSelector('[role="status"]');
  return run;
};
const blockedList = (n) => Array.from({ length: n }, (_, i) => ({ ...APPLIED.blocked[0], lessonId: `${APPLIED.blocked[0].lessonId}-${i}`, date: `2026-11-${String(10 + i).padStart(2, "0")}`, groupName: `Группа ${i + 1}: подготовка к олимпиаде по математике` }));

// ── Э5 ──
for (const width of [1280, 375]) {
  test(`Э5 (${width}): five lessons that were not cancelled - the first three and «Показать все 5»; the number is the lines; «Свернуть» goes back`, async () => {
    const { page, errors } = await give(server({ applied: { ...APPLIED, blocked: blockedList(5) } }), { width });
    const items = page.locator('[data-testid="day-off-notice-lines"] li');
    assert.equal(await items.count(), 3);
    const toggle = page.locator('[data-testid="day-off-notice-toggle"]');
    assert.equal(plain(await toggle.textContent()), "Показать все 5");
    await toggle.click();
    assert.equal(await items.count(), 5, "the number in «Показать все N» is the number of lines");
    assert.equal(plain(await toggle.textContent()), "Свернуть");
    const probe = await page.evaluate(layoutProbe, '[role="status"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
    await toggle.click();
    assert.equal(await items.count(), 3);
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}
test("Э5: three lines or fewer - all of them, no toggle; a new notice starts folded", async () => {
  const { page } = await give(server({ applied: { ...APPLIED, blocked: blockedList(3) } }));
  assert.equal(await page.locator('[data-testid="day-off-notice-lines"] li').count(), 3);
  assert.equal(await page.locator('[data-testid="day-off-notice-toggle"]').count(), 0);
  await page.close();
});

// ── ЭФ9: the reason that is the same for every line is said once; the number of the headline = the lines = «Показать все N» ──
const withSummary = (n, blocked) => ({ ...APPLIED, blocked, summary: APPLIED.summary.replace(/не отменены \d+/, `не отменены ${n}`) });
for (const width of [1280, 375]) {
  test(`ЭФ9 (${width}): five lessons with ONE reason - the reason stands once under the list, not under every line; the number in the headline, the lines and «Показать все N» is the same 5`, async () => {
    const applied = withSummary(5, blockedList(5));
    const { page, errors } = await give(server({ applied }), { width });
    assert.match(plain(await page.textContent('[role="status"] > p:first-child')), /не отменены 5\./);
    assert.equal(await page.locator('[data-testid="day-off-notice-common-reason"]').count(), 1);
    assert.equal(plain(await page.textContent('[data-testid="day-off-notice-common-reason"]')), plain(APPLIED.blocked[0].reason));
    assert.equal(await page.locator('[data-testid="day-off-notice-reason"]').count(), 0, "not under every line");
    assert.equal(await page.locator('[data-testid="day-off-notice-lines"]').getByText(plain(APPLIED.blocked[0].reason).slice(0, 25)).count(), 0, "the lines hold the lesson only");
    const toggle = page.locator('[data-testid="day-off-notice-toggle"]');
    assert.equal(plain(await toggle.textContent()), "Показать все 5");
    await toggle.click();
    assert.equal(await page.locator('[data-testid="day-off-notice-lines"] li').count(), 5, "the headline 5 = the lines = N of the toggle");
    assert.equal(await page.locator('[data-testid="day-off-notice-common-reason"]').count(), 1, "still once");
    const probe = await page.evaluate(layoutProbe, '[role="status"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}
test("ЭФ9: different reasons stand under their own lines; two lines with one reason say it once; one line keeps its reason under it", async () => {
  const mixed = blockedList(4).map((item, i) => ({ ...item, reason: i % 2 ? "Экзамен назначен на этот урок" : item.reason }));
  const a = await give(server({ applied: withSummary(4, mixed) }));
  await a.page.click('[data-testid="day-off-notice-toggle"]');
  assert.deepEqual((await a.page.locator('[data-testid="day-off-notice-reason"]').allTextContents()).map(plain), mixed.map((item) => plain(item.reason)));
  assert.equal(await a.page.locator('[data-testid="day-off-notice-common-reason"]').count(), 0);
  await a.page.close();
  const two = await give(server({ applied: withSummary(2, blockedList(2)) }));
  assert.equal(await two.page.locator('[data-testid="day-off-notice-common-reason"]').count(), 1);
  assert.equal(await two.page.locator('[data-testid="day-off-notice-reason"]').count(), 0);
  await two.page.close();
  const one = await give(server());
  assert.equal(await one.page.locator('[data-testid="day-off-notice-common-reason"]').count(), 0);
  assert.equal(plain(await one.page.textContent('[data-testid="day-off-notice-reason"]')), plain(APPLIED.blocked[0].reason), "one lesson: its reason under it");
  await one.page.close();
});

// ── Э6: ONE line over the buttons ──
const openVoid = async (width, height, srv = server()) => {
  const run = await open(srv, { width, height });
  await run.page.waitForSelector('[data-testid="days-off-list"]');
  await run.page.click("text=Отменить выходной >> nth=0");
  await run.page.waitForSelector('[data-testid="day-off-kept"]');
  await run.page.waitForTimeout(500);
  return run;
};
const separators = (page) => page.evaluate(() => {
  const dialog = document.querySelector('[role="dialog"]');
  const footer = dialog.querySelector('[data-modal-part="footer"]');
  const body = dialog.querySelector('[data-modal-part="body"]');
  const edge = getComputedStyle(body).backgroundImage;
  const footerTop = footer.getBoundingClientRect().top;
  // every horizontal rule or shadow between the content and the buttons: the border of the footer, and the grey edge of a body (`linear-gradient` of rgba(15,23,42))
  return { footerBorder: parseFloat(getComputedStyle(footer).borderTopWidth), bodyEdge: /rgba\(15, 23, 42/.test(edge), scrolls: body.scrollHeight > body.clientHeight + 1, gap: Math.round(footerTop - body.getBoundingClientRect().bottom) };
});
for (const width of [1280, 375]) {
  test(`Э6 (${width}): the window of the cancellation of a day off whose list fits has ONE line over the buttons - the divider of the footer; the grey edge of the body is not drawn`, async () => {
    const { page, errors } = await openVoid(width, 900);
    const found = await separators(page);
    assert.deepEqual([found.footerBorder, found.scrolls, found.bodyEdge], [1, false, false], JSON.stringify(found));
    const probe = await page.evaluate(layoutProbe, '[role="dialog"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}
test("Э6: the same window on a low screen (the list scrolls) keeps the grey edge - it says there is more", async () => {
  const { page } = await openVoid(375, 360);
  const found = await separators(page);
  assert.deepEqual([found.footerBorder, found.scrolls, found.bodyEdge], [1, true, true], JSON.stringify(found));
  await page.close();
});

// ── Р2-19: a busy read is asked again by the screen itself ──
const busy = { status: 503, json: { detail: "Сервер занят, повторите через несколько секунд" }, headers: { "retry-after": "1" } };
test("Р2-19: a read that gets 503 + Retry-After is asked again, up to twice: 503, 503, 200 - the list is shown, three requests, no error", async () => {
  let n = 0;
  const { page, calls, errors } = await open((r) => (r.method === "GET" && r.path === "/auth/org/days-off" ? (++n <= 2 ? busy : { json: [DAY] }) : null));
  await page.waitForSelector('[data-testid="days-off-list"]', { timeout: 15000 });
  assert.equal(calls.filter((c) => c.path === "/auth/org/days-off").length, 3);
  assert.equal(await page.locator('[role="alert"]').count(), 0);
  assert.deepEqual(noise(errors), []);
  await page.close();
});
test("Р2-19: three busy answers - after two repeats the sentence of the server is shown (3 requests, not more)", async () => {
  const { page, calls } = await open((r) => (r.method === "GET" && r.path === "/auth/org/days-off" ? busy : null));
  await page.waitForSelector('[role="alert"]', { timeout: 15000 });
  assert.match(plain(await page.textContent('[role="alert"]')), /Сервер занят, повторите через несколько секунд/);
  assert.equal(calls.filter((c) => c.path === "/auth/org/days-off").length, 3);
  await page.close();
});
test("Р2-19: a 503 without Retry-After is not repeated; a change (POST) is never repeated and its window stays open with the typed text", async () => {
  const noHeader = { status: 503, json: { detail: "Сервис недоступен" } };
  const first = await open((r) => (r.method === "GET" && r.path === "/auth/org/days-off" ? noHeader : null));
  await first.page.waitForSelector('[role="alert"]');
  assert.equal(first.calls.filter((c) => c.path === "/auth/org/days-off").length, 1);
  await first.page.close();
  const { page, calls } = await open((r) => (r.method === "POST" && r.path === "/auth/org/days-off" ? { status: 503, json: { detail: "Сервер занят, повторите через несколько секунд" }, headers: { "retry-after": "1" } } : server()(r)));
  await page.waitForSelector('[data-testid="days-off-list"]');
  await page.click('[data-testid="day-off-new"]');
  await page.waitForSelector('[data-testid="day-off-plan-text"]');
  await page.fill("#day-off-reason", "Хайит");
  await page.waitForFunction(() => !document.querySelector('[data-testid="day-off-apply"]')?.disabled, null, { timeout: 5000 });
  await page.click('[data-testid="day-off-apply"]');
  await page.waitForSelector('[role="dialog"] [role="alert"]');
  await page.waitForTimeout(1500);
  assert.equal(calls.filter((c) => c.method === "POST" && c.path === "/auth/org/days-off").length, 1, "a change is not repeated");
  assert.equal(await page.inputValue("#day-off-reason"), "Хайит", "the window stays open with what was typed");
  await page.close();
});

// ── Э7: no unused parameter of the line of a day off ──
test("Э7: `dayOffLine` has no `withState`; the state of a day off is said by the section of the list (the panel passes only the day)", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const root = path.join(__dirname, "..");
  assert.doesNotMatch(fs.readFileSync(path.join(root, "src/lib/payf.ts"), "utf8"), /withState/);
  assert.match(fs.readFileSync(path.join(root, "src/components/schedule/days-off-panel.tsx"), "utf8"), /dayOffLine\(day\)/);
});
