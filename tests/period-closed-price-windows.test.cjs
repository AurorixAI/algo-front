// ALGO-70 (the screens of it): a record of the price of a group, of an individual price and of the kind of lessons that would change the saved sheet of a CLOSED month is refused by the server with 409
// `PERIOD_CLOSED {message, month, can_reopen}` - in the probe (`dry_run`) and at the save.  The three windows say the refusal in the words of the server, the button of the save stays off while the refusal stands, and there is
// neither a silent state nor the general «Не удалось…» / «Повторить» (it would be refused again).  The answers are the samples of the refusal of the server; the windows are the real components in a real browser.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const { start, plain, conflict, root } = require("./helpers/money1-v.cjs");
const { openPage } = require("./helpers/dom-page.cjs");

require("./helpers/money1-env.cjs");
const SHOTS = path.join(root, "..", "artifacts", "design-ledger-freeze", "shots");
const WANT_SHOTS = Boolean(process.env.LEDGER_SHOTS);
const WIDTHS = WANT_SHOTS ? [1280, 1024, 375] : [1280, 375];
const TODAY = "2026-12-15";
const OWNER = { role: "owner", org_role: "owner" };
const MESSAGE = "Ноябрь закрыт: зарплата сохранена 03.12.2026. Чтобы изменить цену с этого дня, владелец или администратор с доступом к деньгам сначала переоткрывает месяц.";
const MESSAGE_TYPE = "Ноябрь закрыт: зарплата сохранена 03.12.2026. Чтобы изменить тип занятий с этого дня, владелец или администратор с доступом к деньгам сначала переоткрывает месяц.";
const refusal = (message) => conflict("PERIOD_CLOSED", message, { month: "2026-11", can_reopen: true });
const IMPACT = { students_following: 3, students_with_override: 0, stale_payroll_sheets: 0, stale_sheets: [], money: null, warnings: [], correction: null };
const TYPES = { current: "group", history: [{ valid_from: "2026-09-01", lesson_type: "group", created_by_name: "Админ" }] };
let browser;
test.before(async () => { browser = await start(); if (WANT_SHOTS) fs.mkdirSync(SHOTS, { recursive: true }); });
test.after(async () => { await browser.close(); });

const shot = async (page, name, width) => { if (WANT_SHOTS) { await page.waitForTimeout(350); await page.screenshot({ path: path.join(SHOTS, `${name}-${width}.png`) }); } };

/** The three windows: how each is opened, filled, and which of its routes the server refuses. */
const WINDOWS = [
  {
    name: "group price", mount: "groupPrice", message: MESSAGE, shot: "G1-period-closed-group-price", ready: "#group-price-amount",
    fill: async (page) => { await page.fill("#group-price-amount", "450 000"); },
    isWrite: (r) => r.method === "PUT" && r.path === "/auth/org/groups/g1/price",
  },
  {
    name: "individual price", mount: "assignOverride", message: MESSAGE, shot: "G2-period-closed-override", ready: "#membership-price-amount",
    fill: async (page) => { await page.fill("#membership-price-amount", "360 000"); await page.fill("#membership-price-reason", "По договорённости с семьёй"); },
    isWrite: (r) => r.method === "PUT" && r.path === "/auth/org/memberships/m1/price-override",
  },
  {
    name: "kind of lessons", mount: "groupLessonType", message: MESSAGE_TYPE, shot: "G3-period-closed-lesson-type", ready: "#group-lesson-type-from",
    fill: async (page) => { await page.getByRole("combobox").click(); await page.getByRole("option", { name: "Парный" }).click(); },
    isWrite: (r) => r.method === "PUT" && r.path === "/auth/org/groups/g1/lesson-type",
  },
];
const save = (page) => page.getByRole("dialog").getByRole("button", { name: /^Сохранить/ });
const GENERAL = /Не удалось|Повторить|Нет доступа/;

for (const width of WIDTHS) {
  for (const win of WINDOWS) {
    test(`${win.name} (${width}): 409 PERIOD_CLOSED in the PROBE - the server's sentence, the save is off, nothing general`, async () => {
      const run = await openPage(browser, "money-v.entry.tsx", (r) => {
        if (win.isWrite(r) && /dry_run/.test(r.query)) return refusal(win.message);
        if (win.mount === "groupLessonType" && r.method === "GET" && /lesson-types/.test(r.path)) return { json: TYPES };
        return null;
      }, { width, height: width === 375 ? 812 : 900, today: TODAY });
      await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), [win.mount, OWNER, {}]);
      await run.page.waitForSelector(win.ready);
      await win.fill(run.page);
      const dialog = run.page.getByRole("dialog");
      await dialog.getByText(plain(win.message).slice(0, 40), { exact: false }).waitFor();
      const text = plain(await dialog.innerText());
      assert.ok(text.includes(plain(win.message).replace(/\.$/, "")), `the sentence of the server is in the window: ${text.slice(0, 200)}`);
      assert.equal(await save(run.page).isDisabled(), true, "the save is off while the refusal stands");
      assert.ok(!GENERAL.test(text), `no general error and no «Повторить»: ${text}`);
      await shot(run.page, win.shot + "-probe", width);
      await run.page.close();
    });

    test(`${win.name} (${width}): 409 PERIOD_CLOSED at the SAVE (the probe was fine) - the server's sentence, the save is off`, async () => {
      const run = await openPage(browser, "money-v.entry.tsx", (r) => {
        if (win.isWrite(r)) return /dry_run/.test(r.query) ? { json: { dry_run: true, impact: IMPACT, teacher_share: { text: "Зарплата преподавателя считается от цены ученика." }, current: "group", history: TYPES.history } } : refusal(win.message);
        if (win.mount === "groupLessonType" && r.method === "GET" && /lesson-types/.test(r.path)) return { json: TYPES };
        return null;
      }, { width, height: width === 375 ? 812 : 900, today: TODAY });
      await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), [win.mount, OWNER, {}]);
      await run.page.waitForSelector(win.ready);
      await win.fill(run.page);
      const button = save(run.page);
      await run.page.waitForFunction(() => { const b = [...document.querySelectorAll('[role="dialog"] button')].find((x) => /^Сохранить/.test(x.textContent || "")); return b && !b.disabled; });
      await button.click();
      const dialog = run.page.getByRole("dialog");
      await dialog.getByText(plain(win.message).slice(0, 40), { exact: false }).waitFor();
      const text = plain(await dialog.innerText());
      assert.ok(text.includes(plain(win.message).replace(/\.$/, "")), `the sentence of the server is in the window after the save: ${text.slice(0, 200)}`);
      assert.equal(await button.isDisabled(), true, "the save is off after the refusal");
      assert.ok(!/Не удалось (сохранить|выполнить)/.test(text), `no general error: ${text}`);
      await shot(run.page, win.shot + "-save", width);
      await run.page.close();
    });
  }
}
