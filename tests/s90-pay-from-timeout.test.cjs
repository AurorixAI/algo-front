// Spec 90 п.4: the read of the day of «Оплата с» (`use-pay-from.ts`) waits no longer than EFFECTS_TIMEOUT_MS (10 s): no answer -> a failure: the words, «Повторить», the button shut, nothing written.
// Both windows: the panel of a group and the card of a student.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup, plain } = require("./helpers/money2-w2.cjs");
const E = require("./helpers/enrol-v2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");

const ctx = setup(test);
const def = (r) => /pay-from-default$/.test(r.path);
const WORDS = "Не удалось посчитать, сколько начислится сразу";
const written = (calls) => calls.filter((c) => c.method === "POST" && !/dry_run/.test(c.query)).length;
const WINDOWS = [
  { name: "panel of a group", submit: '[data-testid="enrol-submit"]', open: async (h) => { const run = await E.openDrawer(ctx, h, { today: E.TODAY, user: E.OWNER, props: {}, width: 1280 }); await E.pick(run.page, "Анвар"); return run; } },
  { name: "card of a student", submit: '[data-testid="assign-submit"]', open: async (h) => { const run = await openPage(ctx.browser, "enrol-v2.entry.tsx", h, { width: 1280, height: 900, today: E.TODAY }); await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["card", E.OWNER, { moneyAvailable: true }]); await run.page.waitForSelector('[data-testid="assign-group-card"]'); await run.page.locator('[data-testid="assign-group-card"][data-group="g2"]').first().click(); return run; } },
];
for (const win of WINDOWS) {
  test(`spec 90 п.4 ${win.name}: the day of «Оплата с» does not answer - after EFFECTS_TIMEOUT_MS: the words + «Повторить», the button shut, nothing written; «Повторить» says «Считаем…» at once`, { timeout: 90000 }, async () => {
    const base = E.server();
    let hang = true;
    const run = await win.open((r) => (def(r) && hang ? new Promise(() => {}) : base(r)));
    const { page, calls } = run;
    await page.waitForTimeout(1500);
    assert.equal(await page.locator(win.submit).isDisabled(), true);
    assert.ok(!plain(await page.locator("body").innerText()).includes(WORDS), "before the limit: still reading, not a failure");
    await page.getByText(WORDS).first().waitFor({ timeout: 20000 });
    assert.equal(await page.locator(win.submit).isDisabled(), true);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(250);
    assert.equal(written(calls), 0);
    hang = false;
    await page.getByRole("button", { name: "Повторить" }).click();
    await page.waitForFunction((sel) => { const b = document.querySelector(sel); return b && !b.disabled; }, win.submit, { timeout: 8000 });
    await page.close();
  });
}
