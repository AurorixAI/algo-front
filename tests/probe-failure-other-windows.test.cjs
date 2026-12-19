// Spec 85 (LESSONS 299): the other windows that count «что изменится» before a write - the change of the mode of payment (the regime window) and the leaving of a student (the preview of the settle block).
// The REAL 503 with a code is transient («Повторить» + the button shut); a refusal for a reason (4xx with words) is told in the server's words with NO «Повторить» and the button shut.
const assert = require("node:assert/strict");
const test = require("node:test");
const { openPage } = require("./helpers/dom-page.cjs");
const { setup, plain, mount, F, OWNER } = require("./helpers/money2-w2.cjs");
const RF = require("./helpers/regime-preview-fixture.cjs");

const ctx = setup(test);
// the REAL body of overload.py (spec 86, LESSONS 302): its words are about a write - the calculation says its own
const DB_TIMEOUT = { status: 503, json: { detail: "Не сохранено, повторите", code: "db_timeout" } };
const REFUSAL = { status: 422, json: { detail: { code: "SOMETHING_ELSE", message: "Такой способ оплаты сейчас менять нельзя" } } };
const isDry = (r) => /dry_run=(true|1)/.test(r.query);

// ── the regime window ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const MODE = { period_mode: "calendar", billing_anchor: "fixed_day" };
async function openRegime(width, answer) {
  const run = await openPage(ctx.browser, "regime-preview.entry.tsx", answer, { width, height: width === 375 ? 812 : 900 });
  await run.page.evaluate((p) => window.mount("dialog", { role: "owner", org_role: "owner" }, p), { changes: MODE, newIsPackage: false });
  await run.page.waitForSelector('[data-testid="regime-failed"]');
  await run.page.waitForTimeout(450);
  return run;
}
const regimeProbe = (answer) => (r) => (r.method === "PUT" && r.path === "/auth/org/settings/payments" && isDry(r) ? answer() : null);

for (const width of [1280, 375]) {
  test(`spec 85 regime (${width}): 503 db_timeout - «Не удалось посчитать» + «Повторить», «Сохранять без расчёта нельзя», the button is shut; the retry brings the answer`, async () => {
    let broken = true;
    const { page } = await openRegime(width, regimeProbe(() => (broken ? DB_TIMEOUT : { json: { dry_run: true, regime_impact: RF.MAIN } })));
    const words = plain(await page.locator('[data-testid="regime-failed"]').textContent());
    assert.match(words, /Не удалось посчитать/);
    assert.match(words, /Сохранять без расчёта нельзя — настройки не изменены/);
    assert.equal(await page.locator('[data-testid="regime-retry"]').count(), 1);
    assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), true);
    broken = false;
    await page.click('[data-testid="regime-retry"]');
    await page.waitForSelector('[data-testid="regime-outcome"]');
    assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), false);
    await page.close();
  });
  test(`spec 85 regime (${width}): a refusal for a reason (422 with words) - the words, NO «Повторить», the button is shut`, async () => {
    const { page } = await openRegime(width, regimeProbe(() => REFUSAL));
    const words = plain(await page.locator('[data-testid="regime-failed"]').textContent());
    assert.match(words, /Такой способ оплаты сейчас менять нельзя/);
    assert.match(words, /Сохранять без расчёта нельзя/);
    assert.equal(await page.locator('[data-testid="regime-retry"]').count(), 0);
    assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), true);
    await page.close();
  });
}

// ── the leaving of a student: the preview of the settle block ───────────────────────────────────────────────────────────────────────────────────────────────────
const leaveServer = (answer) => F.baseServer((r) => (r.method === "GET" && /\/students\/st1\/leave-preview$/.test(r.path) ? answer() : null));
for (const width of [1280, 375]) {
  test(`spec 85 leaving (${width}): 503 db_timeout - the words + «Повторить»; a 422 with words - the words, NO «Повторить»; the button is shut in both`, async () => {
    for (const [answer, retry, pattern] of [[DB_TIMEOUT, 1, /Не удалось проверить расчёты ученика/], [REFUSAL, 0, /Такой способ оплаты сейчас менять нельзя/]]) {
      const run = await mount(ctx, leaveServer(() => answer), "leave", OWNER, {}, width);
      await run.page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[role="dialog"]')?.innerText ?? ""), pattern.source);
      assert.equal(await run.page.locator('[role="dialog"]').getByRole("button", { name: "Повторить" }).count(), retry);
      const primary = run.page.locator('[role="dialog"] [data-modal-part="footer"] button').last();
      assert.equal(await primary.isDisabled(), true);
      await run.page.close();
    }
  });
}

// ── the shared block «Что изменится» of a window of cancel (one place for every window that uses `MoneyEffectsBlock`) ──────────────────────────────────────────────
for (const width of [1280, 375]) {
  test(`spec 85 «Отменить оплату» (${width}): 503 db_timeout - the general sentence of the block + «Повторить»; a 422 with words - the server's words, NO «Повторить»; the button is shut and Enter writes nothing in both`, async () => {
    for (const [answer, retry, pattern] of [[DB_TIMEOUT, 1, /Не удалось посчитать, что изменится/], [REFUSAL, 0, /Такой способ оплаты сейчас менять нельзя/]]) {
      const run = await openPage(ctx.browser, "money-v.entry.tsx", (r) => (r.method === "POST" && r.path === "/auth/org/payments/p1/void" ? answer : null), { width, height: width === 375 ? 812 : 900 });
      await run.page.evaluate(() => window.mount("voidPayment", { role: "owner", org_role: "owner" }, {}));
      await run.page.waitForSelector("#record-void-reason");
      await run.page.fill("#record-void-reason", "оплата внесена по ошибке");
      await run.page.waitForSelector('[data-testid="money-effects"][data-state="failed"]');
      assert.match(plain(await run.page.locator('[data-testid="money-effects"]').innerText()), pattern);
      assert.equal(await run.page.locator('[data-testid="money-effects-retry"]').count(), retry);
      assert.equal(await run.page.locator('[role="dialog"] [data-modal-part="footer"] button').last().isDisabled(), true);
      await run.page.locator("#record-void-reason").press("Enter");
      await run.page.waitForTimeout(250);
      assert.equal(run.calls.filter((c) => c.method === "POST" && !/dry_run/.test(c.query) && c.body?.dryRun !== true).length, 0, "Enter writes nothing");
      await run.page.close();
    }
  });
}
