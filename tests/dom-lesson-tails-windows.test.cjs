// LESSON-TAILS Э4: the windows «Вернуть урок» (a held lesson) and «Вернуть на отметку» (a cancelled one) say what stays when the block of money is EMPTY - with their own words (the prop `noneText`),
// not the common «Деньги не изменятся» (the common constant is read by other windows and by tests that forbid the phrase).  The windows are the real components, the server's answer is the empty block of money.
const assert = require("node:assert/strict");
const test = require("node:test");
const { launch, openPage } = require("./helpers/dom-page.cjs");
const { OWNER_EFFECTS, EMPTY_EFFECTS } = require("./helpers/dom-answers.cjs");

let browser;
test.before(async () => { browser = await launch(); });
test.after(async () => { await browser.close(); });

const plain = (text) => String(text ?? "").replace(/[\s ]+/g, " ").trim();
const RETURN_PATH = "/auth/org/groups/g1/attendance/return";
const RESTORE_PATH = "/auth/org/groups/g1/lessons/restore";

test("Э4: «Вернуть урок» with an empty block: students' accounts and saved sheets stay; the lesson leaves the salary of ITS month (the date of the window is 28.10 - October) until it is held again", async () => {
  const { page } = await openPage(browser, "money.entry.tsx", (r) => (r.path === RETURN_PATH ? { json: { ok: true, changed: true, version: 4, status: "completed", dryRun: true, moneyEffects: EMPTY_EFFECTS } } : null));
  await page.evaluate(() => window.mount("return"));
  await page.waitForSelector('[data-testid="money-effects-none"]');
  assert.equal(plain(await page.textContent('[data-testid="money-effects-none"]')), "Счета учеников и сохранённые ведомости не изменятся. Из расчёта зарплаты за октябрь урок выйдет, пока его не проведут заново.");
  assert.doesNotMatch(await page.textContent('[role="dialog"]'), /Деньги не изменятся/);
  await page.close();
});

test("Э4: «Вернуть урок» with money that DOES move: the block of the server stays, the own words of the empty case are not drawn", async () => {
  const { page } = await openPage(browser, "money.entry.tsx", (r) => (r.path === RETURN_PATH ? { json: { ok: true, changed: true, version: 4, status: "completed", dryRun: true, moneyEffects: OWNER_EFFECTS } } : null));
  await page.evaluate(() => window.mount("return"));
  await page.waitForSelector('[data-testid="money-effects"][data-state="ready"]');
  assert.equal(await page.locator('[data-testid="money-effects-none"]').count(), 0);
  assert.doesNotMatch(await page.textContent('[role="dialog"]'), /не изменятся\. Из расчёта зарплаты/);
  await page.close();
});

test("Э4: «Вернуть на отметку» with an empty block: students' accounts and saved sheets stay (no sentence about the salary: the lesson is cancelled, it was not in it)", async () => {
  const { page } = await openPage(browser, "money.entry.tsx", (r) => (r.path === RESTORE_PATH ? { json: { ok: true, restored: false, dryRun: true, moneyEffects: EMPTY_EFFECTS, deductions: [] } } : null));
  await page.evaluate(() => window.mount("review"));
  await page.waitForSelector('[data-testid="money-effects-none"]');
  assert.equal(plain(await page.textContent('[data-testid="money-effects-none"]')), "Счета учеников и сохранённые ведомости не изменятся.");
  await page.close();
});

test("Э4: the common constant stays (other windows read it)", () => {
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "src", "lib", "money-effects.ts"), "utf8");
  assert.match(source, /export const EFFECTS_NONE_TEXT = "Деньги не изменятся";/);
});
