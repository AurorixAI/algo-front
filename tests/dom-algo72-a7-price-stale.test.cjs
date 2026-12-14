// ALGO-72 А7 (screen part): the window of a price says what the server measured about the SAVED payroll sheets.  `stale_payroll_sheets` is a number (the sheets this price touches: 0 = none, the window is silent) or `null` =
// «the measure of the saved payroll did not happen» - that is NOT «no sheets»: the window says so in the words of the spec (А7) and does not block the save.  Both windows that carry the block: the price of a group and the
// individual price (the window of the kind of lessons is not touched).  The real components in a real browser; the server's answer is played by the test.  Pictures: R1C_SHOTS=<dir>.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const { start, plain } = require("./helpers/money1-v.cjs");
const { openPage } = require("./helpers/dom-page.cjs");

require("./helpers/money1-env.cjs");
const SHOTS = process.env.R1C_SHOTS || "";
const TODAY = "2026-12-15";
const OWNER = { role: "owner", org_role: "owner" };
const UNKNOWN = "Не удалось проверить, изменит ли это сохранённую зарплату. Сохраните ещё раз; если строка останется — проверьте ведомости месяца.";
const SHEETS = [{ id: "sh1", month: "2026-11", teacher_id: "t1", teacher_name: "Эргашев К." }, { id: "sh2", month: "2026-12", teacher_id: "t2", teacher_name: "Каримова Д." }];
const base = { students_following: 3, students_with_override: 0, stale_sheets: [], money: null, warnings: [], correction: null };
const STATES = [
  { name: "null (the measure did not happen)", impact: { ...base, stale_payroll_sheets: null }, has: [UNKNOWN], hasNot: [/Изменится сохранённая зарплата/], shot: "unknown" },
  { name: "2 sheets (the owner sees the list)", impact: { ...base, stale_payroll_sheets: 2, stale_sheets: SHEETS }, has: ["Изменится сохранённая зарплата (2) — потом сохраните новую сумму:", "Эргашев К. — ноябрь 2026", "Каримова Д. — декабрь 2026"], hasNot: [/Не удалось проверить, изменит ли/], shot: "number" },
  { name: "0 (measured, nothing touched: silent)", impact: { ...base, stale_payroll_sheets: 0 }, has: [], hasNot: [/сохранённ\S+ зарплат/, /Не удалось проверить, изменит ли/], shot: null },
];
const WINDOWS = [
  { name: "group price", mount: "groupPrice", ready: "#group-price-amount", fill: async (page) => { await page.fill("#group-price-amount", "450 000"); }, isWrite: (r) => r.method === "PUT" && r.path === "/auth/org/groups/g1/price" },
  { name: "individual price", mount: "assignOverride", ready: "#membership-price-amount", fill: async (page) => { await page.fill("#membership-price-amount", "360 000"); await page.fill("#membership-price-reason", "По договорённости с семьёй"); }, isWrite: (r) => r.method === "PUT" && r.path === "/auth/org/memberships/m1/price-override" },
];
let browser;
test.before(async () => { browser = await start(); if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true }); });
test.after(async () => { await browser.close(); });

for (const width of [1280, 375]) for (const win of WINDOWS) for (const state of STATES) {
  test(`А7 ${win.name} (${width}): stale_payroll_sheets ${state.name}`, async () => {
    const run = await openPage(browser, "money-v.entry.tsx", (r) => (win.isWrite(r) && /dry_run/.test(r.query)
      ? { json: { dry_run: true, impact: state.impact, teacher_share: { text: "Зарплата преподавателя считается от цены ученика." }, current: "group", history: [] } } : null), { width, height: width === 375 ? 812 : 900, today: TODAY });
    await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), [win.mount, OWNER, {}]);
    await run.page.waitForSelector(win.ready);
    await win.fill(run.page);
    await run.page.waitForTimeout(600);
    await run.page.waitForFunction(() => !/Считаем последствия/.test(document.querySelector('[role="dialog"]')?.innerText ?? ""), null, { timeout: 8000 });
    const dialog = run.page.getByRole("dialog");
    const text = plain(await dialog.innerText());
    for (const want of state.has) assert.ok(text.includes(want), `${win.name} ${state.name}: «${want}» in ${text.slice(0, 300)}`);
    for (const re of state.hasNot) assert.doesNotMatch(text, re, `${win.name} ${state.name}`);
    assert.equal(await dialog.getByRole("button", { name: /^Сохранить/ }).isDisabled(), false, "a warning, not a refusal: the save stays open");
    if (SHOTS && state.shot) { await run.page.mouse.move(0, 0); await run.page.waitForTimeout(300); await dialog.screenshot({ path: path.join(SHOTS, `price-${win.mount === "groupPrice" ? "group" : "override"}-stale-${state.shot}-${width}.png`) }); }
    await run.page.close();
  });
}
