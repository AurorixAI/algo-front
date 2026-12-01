// PAYROLL-MONTH B1, screen Э5 -> TEACHER-PAYROLL step 1: «Моя зарплата» of the teacher (the PROFILE of a month) in a month paid «за все проведённые уроки» (`held`) and «за оплаченные уроки» (`paid`), on the real answer of the
// server and its «по оплаченным» variant (tests/helpers/my-payroll-answers.cjs).  The numbers are the server's: held 1 175 000, 11 lessons; paid 1 156 250, the same 11 lessons - the difference is ONE lesson (06.11) of the student
// who has not paid: 168 750 - 150 000 = 18 750.  The screen says «1 не оплачен» (a number, no name - decision 01.12); it never says who paid, how much, or a debt (the old rule «nothing about payments» is kept for everything else).
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { WORLD_DAY, plain } = require("./helpers/payroll-basis-answers.cjs");
const { example, variants, myPayrollServer } = require("./helpers/my-payroll-answers.cjs");

const ctx = setup(test);
const TEACHER = { role: "teacher", org_role: "teacher" };
const NOISE = /Failed to load resource: the server responded with a status of 40[49]/;
const PAYMENT_WORDS = /оплачено \d+ из \d+|должник|долг/i;
const money = (text) => Number(String(text).replace(/\D/g, ""));

async function open(mode, width) {
  const profile = mode === "paid" ? variants.paidBasis() : example();
  const run = await openPage(ctx.browser, "my-payroll.entry.tsx", myPayrollServer({ profiles: { "2026-11": profile } }), { width, height: width === 375 ? 812 : 900, today: WORLD_DAY });
  await run.page.evaluate(([user]) => window.mount("month=2026-11", user), [TEACHER]);
  await run.page.waitForSelector('[data-testid="my-profile-summary"]');
  return run;
}

for (const [mode, total] of [["held", "1 175 000"], ["paid", "1 156 250"]]) {
  for (const width of [375, 1280]) {
    test(`${width}: ${mode} - the month of the teacher: 11 lessons, ${total} сум; the server's number is on the screen as it is; nothing about who has paid`, async () => {
      const { page, errors } = await open(mode, width);
      assert.equal(plain(await page.getByTestId("my-profile-total").innerText()), `Начислено на сегодня ${total} сум`);
      assert.equal(plain(await page.getByTestId("my-profile-lessons").innerText()).startsWith("Уроков в зарплате 11"), true);
      await page.getByTestId("my-group-toggle").first().click();
      assert.doesNotMatch(plain(await page.getByTestId("my-profile").innerText()), PAYMENT_WORDS);
      const probe = await page.evaluate(layoutProbe, "body");
      assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
      assert.deepEqual(errors.filter((t) => !NOISE.test(t)), []);
      await page.close();
    });
  }
}

test("on the SCREEN the two modes differ by the one lesson of the student who has not paid (18 750) in the sum; the lesson count is the same; the lesson says «1 не оплачен» only in `paid`", async () => {
  const read = async (mode) => {
    const { page } = await open(mode, 1280);
    const lessons = plain(await page.getByTestId("my-profile-lessons").innerText());
    const sum = money(await page.getByTestId("my-profile-total").innerText());
    await page.getByTestId("my-group-toggle").first().click();
    const extras = (await page.getByTestId("my-lesson-extra").allInnerTexts()).map(plain);
    await page.close();
    return { lessons, sum, extras };
  };
  const held = await read("held");
  const paid = await read("paid");
  assert.deepEqual([held.sum, paid.sum], [1175000, 1156250]);
  assert.equal(held.sum - paid.sum, 18750);
  assert.equal(held.lessons, paid.lessons);
  assert.equal(held.extras.some((text) => /не оплачен/.test(text)), false);
  assert.equal(paid.extras.some((text) => /1 не оплачен/.test(text)), true);
});
