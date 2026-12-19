// Spec 86 п.2, п.4, п.7 (LESSONS 299, 302): a person with the right to money cannot enrol on a day that was never shown.  `pay-from-default` (the day of «Оплата с») or the probe of the sum failed ->
// the button is shut, ONE sentence «Не удалось посчитать, сколько начислится сразу» beside «Повторить», the retry asks BOTH again.  A role without the right behaves as before.  Both windows:
// the panel of a group (`add-student-drawer`) and the card of a student (`assign-group-modal`).  The bodies of the server are the REAL ones of overload.py.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup, plain } = require("./helpers/money2-w2.cjs");
const E = require("./helpers/enrol-v2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");

const ctx = setup(test);
const wait = (p, ms) => p.waitForTimeout(ms);
const B503 = { status: 503, json: { detail: "Не сохранено, повторите", code: "db_timeout" } };
const NOMONEY = { role: "admin", org_role: "admin", payments_access: false };
const WORDS = "Не удалось посчитать, сколько начислится сразу";
const wrap = (base, over) => (r) => { const x = over(r); return x === undefined ? base(r) : x; };
const dry = (r) => /dry_run=true/.test(r.query) && r.method === "POST";
const def = (r) => /pay-from-default$/.test(r.path);
const count = (calls, test_) => calls.filter(test_).length;
const occurrences = (text, part) => text.split(part).length - 1;

const D = '[data-testid="enrol-submit"]';
const C = '[data-testid="assign-submit"]';
async function openPanel(handler, { user = E.OWNER, props = {}, width = 1280 } = {}) {
  const run = await E.openDrawer(ctx, handler, { today: E.TODAY, user, props, width });
  await E.pick(run.page, "Анвар");
  await wait(run.page, 1300);
  return run;
}
async function openCard(handler, { user = E.OWNER, props = { moneyAvailable: true }, width = 1280 } = {}) {
  const run = await openPage(ctx.browser, "enrol-v2.entry.tsx", handler, { width, height: width === 375 ? 812 : 900, today: E.TODAY });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["card", user, props]);
  await run.page.waitForSelector('[data-testid="assign-group-card"]');
  await run.page.locator('[data-testid="assign-group-card"][data-group="g2"]').first().click();
  await wait(run.page, 1500);
  return run;
}
const WINDOWS = [
  { name: "panel of a group", open: openPanel, submit: D, noMoney: { user: NOMONEY, props: { money: false, moneyAvailable: false } } },
  { name: "card of a student", open: openCard, submit: C, noMoney: { user: NOMONEY, props: { money: false, moneyAvailable: false } } },
];

for (const win of WINDOWS) {
  for (const [name, handler] of [
    ["«Оплата с» 503, the probe answers", (r) => (def(r) ? B503 : undefined)],
    ["«Оплата с» answers, the probe 503", (r) => (dry(r) ? B503 : undefined)],
    ["both 503", (r) => (def(r) || dry(r) ? B503 : undefined)],
    ["«Оплата с» cut line, the probe cut line", (r) => (def(r) || dry(r) ? { abort: true } : undefined)],
  ]) {
    for (const width of [1280, 375]) {
      test(`spec 86 п.2/4 ${win.name} (${width}): ${name} - the button is shut, the sentence once beside «Повторить», Enter writes nothing; the retry asks both again and opens the button`, async () => {
        let broken = true;
        const run = await win.open(wrap(E.server(), (r) => (broken ? handler(r) : undefined)), { width });
        const { page, calls } = run;
        const submit = page.locator(win.submit);
        assert.equal(await submit.isDisabled(), true, "the button is shut");
        assert.equal(occurrences(plain(await page.locator("body").innerText()), WORDS), 1, `the sentence «${WORDS}» stands ONCE`);
        assert.equal(await page.getByRole("button", { name: "Повторить" }).count(), 1);
        await page.keyboard.press("Enter");
        await wait(page, 300);
        assert.equal(count(calls, (c) => c.method === "POST" && !/dry_run/.test(c.query)), 0, "nothing is written");
        const defBefore = count(calls, (c) => def(c));
        const dryBefore = count(calls, (c) => dry(c));
        broken = false;
        await page.getByRole("button", { name: "Повторить" }).click();
        await page.waitForFunction((sel) => { const b = document.querySelector(sel); return b && !b.disabled; }, win.submit, { timeout: 8000 });
        if (!/answers, the probe/.test(name)) assert.ok(count(calls, (c) => def(c)) > defBefore, "the day of «Оплата с» is asked again");
        assert.ok(count(calls, (c) => dry(c)) > dryBefore, "the probe is asked again");
        assert.equal(await page.getByRole("button", { name: "Повторить" }).count(), 0);
        await page.close();
      });
    }
  }

  test(`spec 86 п.2 ${win.name}: a role WITHOUT the right to money - no sums, no words about them, the button as before (the failed «Оплата с» is not told, no «Повторить», the button is open)`, async () => {
    const run = await win.open(wrap(E.server(), (r) => (def(r) ? B503 : undefined)), win.noMoney);
    assert.equal(occurrences(plain(await run.page.locator("body").innerText()), WORDS), 0);
    assert.equal(await run.page.getByRole("button", { name: "Повторить" }).count(), 0);
    assert.equal(await run.page.locator(win.submit).isDisabled(), false, "as before: the button is open");
    await run.page.close();
  });
}

test("spec 86 п.7 card of a student: the stand answers «Оплата с», so the field is on the frame; the control has no failure words at all", async () => {
  const run = await openCard(E.server());
  const text = plain(await run.page.locator('[role="dialog"]').innerText());
  assert.match(text, /Оплата с/);
  assert.doesNotMatch(text, new RegExp(WORDS));
  await run.page.close();
});
