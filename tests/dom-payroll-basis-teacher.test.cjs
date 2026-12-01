// PAYROLL-MONTH B1, screen Э2 in a real browser, on the server's OWN answers (tests/fixtures/payrollBasis): «Моя зарплата» of a teacher while the centre has not chosen what it pays for says the sentence of
// the server in the empty frame (the mock, frame N3) - it is neither an error nor the owner's step.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { answer, payrollServer, plain, WORLD_DAY } = require("./helpers/payroll-basis-answers.cjs");

const ctx = setup(test);
const TEACHER = { role: "teacher", org_role: "teacher" };

async function open(state, { name = "myPayroll", user = TEACHER, width = 1280, extra = null, search = "" } = {}) {
  const run = await openPage(ctx.browser, "payroll-basis.entry.tsx", payrollServer(state, extra), { width, height: width === 375 ? 812 : 900, today: WORLD_DAY });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), [name, user, { search }]);
  return run;
}

for (const width of [375, 1280]) {
  test(`${width}: «Моя зарплата» of a teacher without a basis says the server's sentence in the empty frame - no error, no retry`, async () => {
    const { page, errors } = await open({ mode: "unset" }, { name: "myPayroll", user: TEACHER, width, search: "" });
    await page.waitForSelector('[data-testid="my-payroll-not-configured"]');
    const real = answer("unset/my_payroll_months").detail.message;
    assert.equal(real, "Центр ещё не настроил расчёт зарплаты");
    assert.equal(plain(await page.textContent('[data-testid="my-payroll-not-configured"]')), real);
    assert.equal(plain(await page.textContent("h1")), "Моя зарплата");
    assert.equal(await page.getByRole("button", { name: "Повторить" }).count(), 0);
    assert.equal(await page.locator('[data-testid="my-month-card"]').count(), 0);
    const probe = await page.evaluate(layoutProbe, "body");
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
    assert.deepEqual(errors.filter((text) => !/Failed to load resource: the server responded with a status of 40[49]/.test(text)), []);
    await page.close();
  });
}

test("the teacher reads only his own routes while the basis is empty: no call of the owner's payroll, the step is not shown to him", async () => {
  const { page, calls } = await open({ mode: "unset" }, { name: "myPayroll", user: TEACHER, search: "" });
  await page.waitForSelector('[data-testid="my-payroll-not-configured"]');
  assert.equal(calls.filter((call) => /\/auth\/org\/payroll\//.test(call.path)).length, 0);
  assert.equal(await page.locator('[data-testid="basis-step"]').count(), 0);
  await page.close();
});

test("a month asked by the address (the profile of that month) is refused 409 PAYROLL_BASIS_REQUIRED (the basis is gone meanwhile): the server's sentence in the empty frame, not an error with «Повторить»", async () => {
  const refusedMonth = (request) => (request.path === "/auth/org/me/payroll/profile" ? { status: 409, json: answer("unset/my_payroll_month") } : null);
  const { page, errors } = await open({ mode: "held" }, { name: "myPayroll", user: TEACHER, search: "month=2026-03", extra: refusedMonth });
  await page.waitForSelector('[data-testid="my-payroll-not-configured"]');
  assert.equal(plain(await page.textContent('[data-testid="my-payroll-not-configured"]')), answer("unset/my_payroll_month").detail.message);
  assert.equal(await page.getByRole("button", { name: "Повторить" }).count(), 0);
  assert.equal(await page.locator('[data-testid="my-month-card"], [data-testid="my-profile-summary"]').count(), 0);
  assert.deepEqual(errors.filter((text) => !/Failed to load resource: the server responded with a status of 40[49]/.test(text)), []);
  await page.close();
});
