// PAYROLL-MONTH B1, screen Э5 in a real browser, on the server's OWN answers (tests/fixtures/payrollBasis): «Моя зарплата» of the teacher in a month paid «за все проведённые уроки» has no «оплачено N из M»
// (and no word about who has paid - the teacher never sees a student's payment); the numbers are the server's: 9 lessons, 756 250, paid 300 000, to pay 456 250 (on `paid`: 718 750 / 418 750).
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { answer, payrollServer, plain, WORLD_DAY } = require("./helpers/payroll-basis-answers.cjs");

const ctx = setup(test);
const TEACHER = { role: "teacher", org_role: "teacher" };
const NOISE = /Failed to load resource: the server responded with a status of 40[49]/;
const PAYMENT_WORDS = /оплачено \d+ из \d+|оплачен|оплатил|должник|долг|неоплач/i;

async function open(mode, width) {
  const run = await openPage(ctx.browser, "payroll-basis.entry.tsx", payrollServer({ mode }), { width, height: width === 375 ? 812 : 900, today: WORLD_DAY });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["myPayroll", TEACHER, { search: "" }]);
  await run.page.waitForSelector('[data-testid="my-month-card"]');
  return run;
}

for (const [mode, total, rest] of [["held", "756 250", "456 250"], ["paid", "718 750", "418 750"]]) {
  for (const width of [375, 1280]) {
    test(`${width}: ${mode} - the month card of the teacher: 9 lessons, ${total} сум, paid 300 000, to pay ${rest}; nothing about who has paid`, async () => {
      const { page, errors } = await open(mode, width);
      const lines = Object.fromEntries(await page.locator('[data-testid="my-month-card"] dl > div').evaluateAll((nodes) => nodes.map((node) => [node.getAttribute("data-testid"), node.innerText.replace(/[\s ]+/g, " ").trim()])));
      assert.deepEqual(lines, {
        "my-lessons": "Засчитано уроков 9",
        "my-total": `Зарплата · на сегодня ${total} сум`,
        "my-paid": "Выплачено 300 000 сум",
        "my-rest": `К выплате ${rest} сум`,
      });
      assert.doesNotMatch(plain(await page.locator("main").innerText()), PAYMENT_WORDS);
      const probe = await page.evaluate(layoutProbe, "body");
      assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
      assert.deepEqual(errors.filter((t) => !NOISE.test(t)), []);
      await page.close();
    });
  }
}

test("the answers behind it: both modes carry the month's own `pay_basis`, the numbers differ by the two lessons of the student who has not paid (37 500), the lesson count is the same", () => {
  const held = answer("held/my_payroll_month");
  const paid = answer("paid/my_payroll_month");
  assert.deepEqual([held.pay_basis, paid.pay_basis], ["held", "paid"]);
  assert.equal(held.total - paid.total, 37500);
  assert.equal(held.lessons_counted, paid.lessons_counted);
  assert.equal(held.balance - paid.balance, 37500);
});
