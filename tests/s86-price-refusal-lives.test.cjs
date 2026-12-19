// Spec 86 п.1 + п.6 (LESSONS 299, 302): a refusal of the WRITE lives only for the sum and the day it was given for.  After the day changes, the new calculation stands (the block «Появится долг»,
// a 503 with its words and «Повторить»), the old plaque is gone, and the write carries exactly the list that was seen.  Both windows: «Назначить» and «Вернуть цену».
// Bodies of the server are the REAL ones of overload.py: `{detail: "…", code: "…"}`.
const assert = require("node:assert/strict");
const test = require("node:test");
const { start, plain, open } = require("./helpers/money1-v.cjs");

let browser;
test.before(async () => { browser = await start(); });
test.after(async () => { await browser.close(); });

const isDry = (r) => /dry_run/.test(r.query);
const ROUTE = (r) => r.method === "PUT" && r.path === "/auth/org/memberships/m1/price-override";
const BACK = { status: 409, json: { detail: { code: "PRICE_BACKDATE_WITH_PAYMENTS", message: "Цену задним числом поставить нельзя: за этот период есть оплаты", can_correct: false } } };
const BUSY = { status: 503, headers: { "Retry-After": "2" }, json: { detail: "Не сохранено, повторите", code: "db_timeout" } };
const issued = (n) => ({ title: `Появится долг ${n} сум: деньги уже возвращены`, lines: [{ membershipId: "m1", outflowId: "r1", studentId: "st1", kind: "refund", kindText: "возврат", date: "2026-11-20", amount: 100000, debt: n, name: "Иванов Иван" }], debts: [{ membershipId: "m1", debt: n }], total: n, students: 1, text: "x" });
const okProbe = () => ({ json: { dry_run: true, impact: { students_following: 1, students_with_override: 0, stale_payroll_sheets: 2, stale_sheets: [], warnings: [], correction: null, money: null }, issued: issued(55000), row: null } });
const WINDOWS = [
  { name: "assign", mount: "assignOverride", ready: "#membership-price-amount", from: "#membership-price-from", form: "membership-price-form", fill: async (p) => { await p.fill("#membership-price-amount", "360 000"); await p.fill("#membership-price-reason", "по договорённости"); } },
  { name: "return", mount: "returnPrice", ready: "#membership-price-return-from", from: "#membership-price-return-from", form: "membership-price-return-form", fill: async () => {} },
];
const BACK_DAY = (r) => (r.body?.valid_from ?? "9999") <= "2026-11-25";
const settle = (p, ms = 1000) => p.waitForTimeout(ms);
const dayTo = async (p, sel, text) => { await p.fill(sel, text); await p.keyboard.press("Tab"); };

for (const win of WINDOWS) {
  for (const later of ["ok", "503"]) {
    test(`spec 86 п.1 ${win.name}: the refusal of the write (day 20.11), then the day 27.11 - ${later === "ok" ? "the block «Появится долг» stands, the old plaque is gone, the write carries the seen list" : "the 503 words and «Повторить» stand, the old plaque is gone"}`, async () => {
      const { page, calls } = await open(browser, "money-v.entry.tsx", win.mount, { props: {}, server: (r) => {
        if (!ROUTE(r)) return null;
        if (BACK_DAY(r)) return BACK;
        if (isDry(r)) return later === "ok" ? okProbe() : BUSY;
        return { json: { dry_run: false, row: null, impact: null, history: [] } };
      } });
      await page.waitForSelector(win.ready);
      await win.fill(page);
      await dayTo(page, win.from, "20.11.2026");
      await settle(page);
      // the probe already said «нельзя»: the button is shut - the refusal of the WRITE is made by a forced submit
      await page.evaluate((f) => document.getElementById(f).requestSubmit(), win.form);
      await settle(page, 500);
      await dayTo(page, win.from, "27.11.2026");
      await settle(page);
      const text = plain(await page.locator('[role="dialog"]').innerText());
      assert.doesNotMatch(text, /Цену задним числом поставить нельзя/, "the plaque of the old day is gone");
      if (later === "ok") {
        assert.match(text, /Появится долг 55\s?000/);
        const save = page.locator(`button[form="${win.form}"]`);
        assert.equal(await save.isDisabled(), false);
        await save.click();
        await settle(page, 400);
        const writes = calls.filter((c) => ROUTE(c) && !isDry(c) && !BACK_DAY(c));
        assert.equal(writes.length, 1);
        assert.deepEqual(writes[0].body.confirmDebts?.map((d) => [d.membershipId, d.debt]), [["m1", 55000]], "the write carries exactly the list that was seen");
      } else {
        assert.match(text, /Не удалось (посчитать|проверить)/, "our words (spec 86 п.3)");
        assert.doesNotMatch(text, /Не сохранено, повторите/);
        assert.equal(await page.locator('[role="dialog"]').getByRole("button", { name: "Повторить" }).count(), 1);
        assert.equal(await page.locator(`button[form="${win.form}"]`).isDisabled(), true);
      }
      await page.close();
    });
  }
}

// п.6: the refusal «for a reason» of the probe shuts «Вернуть» like «Назначить» - one condition for both windows
test("spec 86 п.6: «Вернуть цену группы» - a refusal for a reason (PERIOD_CLOSED, BACKDATE_OWNER_ONLY, in words) shuts the button, Enter writes nothing; «Назначить» does the same", async () => {
  for (const win of WINDOWS) {
    for (const [status, code, message] of [[409, "PERIOD_CLOSED", "Октябрь 2026 закрыт"], [403, "BACKDATE_OWNER_ONLY", "Запись старше 7 дней меняет владелец"], [422, "SOMETHING_ELSE", "Такую цену с этого дня поставить нельзя"]]) {
      const { page, calls } = await open(browser, "money-v.entry.tsx", win.mount, { props: {}, server: (r) => (ROUTE(r) ? { status, json: { detail: { code, message } } } : null) });
      await page.waitForSelector(win.ready);
      await win.fill(page);
      await settle(page, 900);
      assert.equal(await page.locator(`button[form="${win.form}"]`).isDisabled(), true, `${win.name} ${status} ${code}: the button is shut`);
      await page.locator(win.from).focus();
      await page.keyboard.press("Enter");
      await settle(page, 300);
      assert.equal(calls.filter((c) => ROUTE(c) && !isDry(c)).length, 0, `${win.name} ${status} ${code}: Enter writes nothing`);
      await page.close();
    }
  }
});
