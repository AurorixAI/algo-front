// Spec 89 п.1 (audit of the other windows): while the probe is on the way (the answer is HELD) the button of the window is shut and Enter writes nothing; the answer comes - the button opens.
// «Первый кадр» (the form is filled, the debounce passes) and «повтор идёт» (after a failure the repeat is held) are both caught.
const assert = require("node:assert/strict");
const test = require("node:test");
const { start, open } = require("./helpers/money1-v.cjs");

let browser;
test.before(async () => { browser = await start(); });
test.after(async () => { await browser.close(); });

const IMPACT = { students_following: 3, students_with_override: 0, stale_payroll_sheets: 0, stale_sheets: [], money: null, warnings: [], correction: null };
const TYPES = { current: "group", history: [{ valid_from: "2026-09-01", lesson_type: "group", created_by_name: "Админ" }] };
const DB_TIMEOUT = { status: 503, json: { detail: "Не сохранено, повторите", code: "db_timeout" } };
const isDry = (request) => /dry_run/.test(request.query);
const settle = (page, ms) => page.evaluate((t) => new Promise((r) => setTimeout(r, t)), ms);
const WINDOWS = [
  { name: "group price", mount: "groupPrice", ready: "#group-price-amount", form: "group-price-form", route: (r) => r.method === "PUT" && r.path === "/auth/org/groups/g1/price", fill: async (page) => { await page.fill("#group-price-amount", "450 000"); } },
  { name: "individual price", mount: "assignOverride", ready: "#membership-price-amount", form: "membership-price-form", route: (r) => r.method === "PUT" && r.path === "/auth/org/memberships/m1/price-override", fill: async (page) => { await page.fill("#membership-price-amount", "360 000"); await page.fill("#membership-price-reason", "По договорённости с семьёй"); } },
  { name: "return of the group price", mount: "returnPrice", ready: "#membership-price-return-from", form: "membership-price-return-form", route: (r) => r.method === "PUT" && r.path === "/auth/org/memberships/m1/price-override", fill: async (page) => { await page.fill("#membership-price-return-from", "26.11.2026"); } },
  { name: "kind of lessons", mount: "groupLessonType", ready: "#group-lesson-type-from", form: "group-lesson-type-form", route: (r) => r.method === "PUT" && r.path === "/auth/org/groups/g1/lesson-type", fill: async (page) => { await page.fill("#group-lesson-type-from", "20.11.2026"); await page.keyboard.press("Tab"); await page.getByRole("combobox").click(); await page.getByRole("option", { name: "Парный" }).click(); } },
];
const ok = () => ({ json: { dry_run: true, impact: IMPACT, row: null, current: null, history: [] } });

for (const win of WINDOWS) {
  test(`spec 89 п.1 ${win.name}: the probe is held (first ask and repeat after 503) - the button is shut, Enter writes nothing; the answer - the button opens`, async () => {
    let mode = "503";
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    const run = await open(browser, "money-v.entry.tsx", win.mount, {
      width: 1280,
      props: {},
      server: (r) => {
        if (win.mount === "groupLessonType" && r.method === "GET" && /lesson-types/.test(r.path)) return { json: TYPES };
        if (win.route(r) && isDry(r)) { if (mode === "503") return DB_TIMEOUT; if (mode === "held") return held.then(ok); return ok(); }
        if (win.route(r)) return { json: { dry_run: false, current: null, history: [], impact: IMPACT, row: null } };
        return null;
      },
    });
    const { page, calls } = run;
    await page.waitForSelector(win.ready);
    const save = page.locator(`button[form="${win.form}"]`);
    const writes = () => calls.filter((c) => win.route(c) && !isDry(c)).length;
    await win.fill(page);
    await page.locator('[role="dialog"]').getByRole("button", { name: "Повторить" }).waitFor();
    await settle(page, 600);
    mode = "held";
    await page.locator('[role="dialog"]').getByRole("button", { name: "Повторить" }).click();
    await settle(page, 700);
    assert.equal(await save.isDisabled(), true, "shut while the repeat is on the way");
    await page.keyboard.press("Enter");
    await settle(page, 300);
    assert.equal(writes(), 0, "nothing is written");
    release();
    await page.waitForFunction((form) => { const b = document.querySelector(`button[form="${form}"]`); return b && !b.disabled; }, win.form, { timeout: 8000 });
    await page.close();
  });
}
