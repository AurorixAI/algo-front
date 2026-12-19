// Spec 85 (LESSONS 299): the windows of the price (the price of a group, an individual price, the return of the group price) and of the kind of lessons save ONLY what the person saw worked out.
// The probe failed (the REAL 503 with a code, a cut line, a refusal for a reason) -> the button is shut, Enter writes nothing, the words stand; «Повторить» only for a transient failure.
const assert = require("node:assert/strict");
const test = require("node:test");
const { start, plain, open } = require("./helpers/money1-v.cjs");

let browser;
test.before(async () => { browser = await start(); });
test.after(async () => { await browser.close(); });

const IMPACT = { students_following: 3, students_with_override: 0, stale_payroll_sheets: 0, stale_sheets: [], money: null, warnings: [], correction: null };
const TYPES = { current: "group", history: [{ valid_from: "2026-09-01", lesson_type: "group", created_by_name: "Админ" }] };
// the REAL body of overload.py (spec 86, LESSONS 302); its words are about a write - the calculation says its own
const DB_TIMEOUT = { status: 503, json: { detail: "Не сохранено, повторите", code: "db_timeout" } };
const REFUSAL = { status: 422, json: { detail: { code: "PRICE_SOMETHING", message: "Такую цену с этого дня поставить нельзя" } } };
const isDry = (request) => /dry_run/.test(request.query);

const WINDOWS = [
  {
    name: "group price", mount: "groupPrice", ready: "#group-price-amount", form: "group-price-form", route: (r) => r.method === "PUT" && r.path === "/auth/org/groups/g1/price",
    fill: async (page) => { await page.fill("#group-price-amount", "450 000"); },
    later: async (page) => { await page.fill("#group-price-note", "новый учебный год"); },
    laterKeepsWords: true,
  },
  {
    name: "individual price", mount: "assignOverride", ready: "#membership-price-amount", form: "membership-price-form", route: (r) => r.method === "PUT" && r.path === "/auth/org/memberships/m1/price-override",
    fill: async (page) => { await page.fill("#membership-price-amount", "360 000"); await page.fill("#membership-price-reason", "По договорённости с семьёй"); },
    later: async (page) => { await page.fill("#membership-price-reason", "По договорённости с семьёй, письмо 12.12"); },
    laterKeepsWords: true,
  },
  {
    name: "return of the group price", mount: "returnPrice", ready: "#membership-price-return-from", form: "membership-price-return-form", route: (r) => r.method === "PUT" && r.path === "/auth/org/memberships/m1/price-override",
    fill: async (page) => { await page.fill("#membership-price-return-from", "26.11.2026"); },
    later: null,
  },
  {
    name: "kind of lessons", mount: "groupLessonType", ready: "#group-lesson-type-from", form: "group-lesson-type-form", route: (r) => r.method === "PUT" && r.path === "/auth/org/groups/g1/lesson-type",
    fill: async (page) => { await page.fill("#group-lesson-type-from", "20.11.2026"); await page.keyboard.press("Tab"); await page.getByRole("combobox").click(); await page.getByRole("option", { name: "Парный" }).click(); await page.locator("[data-testid=\"lesson-type-current\"]").click(); },
    later: null,
  },
];
const failedLine = (page) => page.locator('[role="dialog"]').getByText(/Не удалось посчитать|Не удалось проверить|Такую цену/).first();
const saveOf = (page, win) => page.locator(`button[form="${win.form}"]`);
const retryOf = (page) => page.locator('[role="dialog"]').getByRole("button", { name: "Повторить" });
const settle = (page, ms = 800) => page.evaluate((t) => new Promise((r) => setTimeout(r, t)), ms);
async function show(win, probe, width = 1280) {
  const run = await open(browser, "money-v.entry.tsx", win.mount, {
    width,
    props: {},
    server: (r) => {
      if (win.mount === "groupLessonType" && r.method === "GET" && /lesson-types/.test(r.path)) return { json: TYPES };
      if (win.route(r) && isDry(r)) return probe(r);
      if (win.route(r)) return { json: { dry_run: false, current: null, history: [], impact: IMPACT, row: null } };
      return null;
    },
  });
  await run.page.waitForSelector(win.ready);
  return run;
}
const ok = () => ({ json: { dry_run: true, impact: IMPACT, row: null, current: null, history: [] } });
const writes = (calls, win) => calls.filter((c) => win.route(c) && !isDry(c));

for (const win of WINDOWS) {
  test(`spec 85 ${win.name}: the probe 503 db_timeout - our words + «Повторить», the button is shut, Enter writes nothing; the retry brings the calculation and opens the button`, async () => {
    let broken = true;
    const { page, calls } = await show(win, () => (broken ? DB_TIMEOUT : ok()));
    await win.fill(page);
    await failedLine(page).waitFor();
    const said = plain(await page.locator('[role="dialog"]').innerText());
    assert.match(said, /Не удалось (посчитать|проверить)/);
    assert.doesNotMatch(said, /Не сохранено, повторите/, "the words of a busy write do not stand on a calculation");
    assert.equal(await retryOf(page).count(), 1, "a 503 with a code is transient: «Повторить» stands");
    assert.equal(await saveOf(page, win).isDisabled(), true, "the button is shut while the calculation failed");
    if (win.later) {
      await win.later(page);
      await settle(page);
      assert.equal(await retryOf(page).count(), 1, "a note / a reason does not wipe the words");
      assert.equal(await saveOf(page, win).isDisabled(), true);
    }
    await page.keyboard.press("Enter");
    await settle(page, 300);
    assert.equal(writes(calls, win).length, 0, "Enter writes nothing: the person did not see the calculation");
    broken = false;
    await retryOf(page).click();
    await page.waitForFunction((form) => { const b = document.querySelector(`button[form="${form}"]`); return b && !b.disabled; }, win.form);
    assert.equal(await retryOf(page).count(), 0);
    await page.close();
  });

  test(`spec 85 ${win.name}: a refusal for a reason (4xx with words) - the words, NO «Повторить», the button is shut`, async () => {
    if (win.mount === "groupLessonType" || win.mount === "returnPrice" || win.mount === "assignOverride" || win.mount === "groupPrice") {
      const { page, calls } = await show(win, () => REFUSAL);
      await win.fill(page);
      await page.locator('[role="dialog"]').getByText(/Такую цену с этого дня поставить нельзя/).first().waitFor();
      assert.equal(await retryOf(page).count(), 0, "a refusal is not repeated away");
      assert.equal(await saveOf(page, win).isDisabled(), true);
      await page.keyboard.press("Enter");
      await settle(page, 300);
      assert.equal(writes(calls, win).length, 0);
      await page.close();
    }
  });
}

test("spec 85 kind of lessons: the list of types does not load - 503 db_timeout: «Повторить»; 404: the words, no «Повторить»", async () => {
  const win = WINDOWS[3];
  for (const [answer, expectRetry] of [[DB_TIMEOUT, 1], [{ status: 404, json: { detail: { code: "GROUP_NOT_FOUND", message: "Группа не найдена" } } }, 0]]) {
    const run = await open(browser, "money-v.entry.tsx", win.mount, { props: {}, server: (r) => (r.method === "GET" && /lesson-types/.test(r.path) ? answer : null) });
    await run.page.waitForSelector('[data-testid="lesson-type-load-error"]');
    assert.equal(await run.page.locator('[data-testid="lesson-type-load-error"]').getByRole("button", { name: "Повторить" }).count(), expectRetry);
    await run.page.close();
  }
});
