// Spec 86 п.12 (rule of spec 85, LESSONS 299): the dry run of «Срок оплаты» failed -> the page's «Сохранить» is shut, the words stand under the field (OUR words for a transient failure, the server's for a refusal for a reason),
// «Повторить» only for a transient one; the retry brings the line about the students and opens the button.  The REAL page of the settings, the bodies of overload.py.
const assert = require("node:assert/strict");
const test = require("node:test");
const { start, plain } = require("./helpers/money1-v.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const X = require("./helpers/paydue-fixture.cjs");

let browser;
test.before(async () => { browser = await start(); });
test.after(async () => { await browser.close(); });

const OWNER = { role: "owner", org_role: "owner" };
const isDry = (r) => /dry_run=(true|1)/.test(r.query);
const DB_TIMEOUT = { status: 503, json: { detail: "Не сохранено, повторите", code: "db_timeout" } };
const REFUSAL = { status: 422, json: { detail: { code: "PAY_DUE_SOMETHING", message: "Такой срок сейчас поставить нельзя" } } };
const saveButton = (page) => page.getByRole("button", { name: /^Сохранить$/ });
const serverOf = (puts, probe) => (r) => {
  if (r.path === "/auth/org/payments/summary") return { json: X.SUMMARY };
  if (r.path === "/auth/org/groups") return { json: [{ id: "g1", name: "Математика 7", teacher_id: "t1" }] };
  if (r.path === "/auth/org/settings/payments" && r.method === "PUT") {
    puts.push({ dry: isDry(r), body: r.body });
    if (isDry(r)) return probe(r);
    return { json: { ...X.SETTINGS, ...r.body, pay_due_example: null } };
  }
  if (r.path === "/auth/org/settings/payments") return { json: X.SETTINGS };
  return null;
};
const okProbe = (r) => ({ json: { ...X.SETTINGS, dry_run: true, pay_due_impact: X.impact(4, 0), pay_due_example: X.example(r.body?.pay_due_days ?? 5, 2) } });
async function openSettings(probe, width = 1280) {
  const puts = [];
  const run = await openPage(browser, "paydue.entry.tsx", serverOf(puts, probe), { width, height: width === 375 ? 812 : 900 });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["settings", OWNER, { moneyAvailable: true }]);
  await run.page.waitForSelector('[data-testid="pay-due-block"]');
  return { ...run, puts };
}

for (const width of [1280, 375]) {
  test(`spec 86 п.12 (${width}): the probe of the term fails with a 503 - OUR words + «Повторить», «Сохранить» is shut, a typed value stays; the retry brings the line and opens the button`, async () => {
    let broken = true;
    const { page, puts } = await openSettings((r) => (broken ? DB_TIMEOUT : okProbe(r)), width);
    await page.fill("#pay-due-days", "10");
    await page.waitForSelector('[data-testid="pay-due-failed"]');
    const words = plain(await page.locator('[data-testid="pay-due-failed"]').innerText());
    assert.match(words, /^Не удалось проверить срок\s*Повторить$/);
    assert.doesNotMatch(words, /Не сохранено/, "the words of a busy write are not about a calculation");
    assert.equal(await saveButton(page).isDisabled(), true, "the button is shut");
    assert.equal(await page.inputValue("#pay-due-days"), "10");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(250);
    assert.equal(puts.filter((p) => !p.dry).length, 0, "nothing is written");
    broken = false;
    await page.click('[data-testid="pay-due-retry"]');
    await page.waitForSelector('[data-testid="pay-due-impact"]');
    assert.equal(await page.locator('[data-testid="pay-due-failed"]').count(), 0);
    assert.equal(await saveButton(page).isDisabled(), false, "the retry opens the button");
    await saveButton(page).click();
    await page.waitForSelector("text=Срок оплаты — 10 дней");
    assert.deepEqual(puts.filter((p) => !p.dry).at(-1).body, { pay_due_days: 10 });
    await page.close();
  });

  test(`spec 86 п.12 (${width}): a refusal for a reason (422 with words) - the server's words, NO «Повторить», «Сохранить» is shut; changing the value asks again and brings the shut button back to the answer`, async () => {
    let refused = true;
    const { page } = await openSettings((r) => (refused ? REFUSAL : okProbe(r)), width);
    await page.fill("#pay-due-days", "10");
    await page.waitForSelector('[data-testid="pay-due-failed"]');
    assert.equal(plain(await page.locator('[data-testid="pay-due-failed"]').innerText()), "Такой срок сейчас поставить нельзя");
    assert.equal(await page.locator('[data-testid="pay-due-retry"]').count(), 0);
    assert.equal(await saveButton(page).isDisabled(), true);
    refused = false;
    await page.fill("#pay-due-days", "8");
    await page.waitForSelector('[data-testid="pay-due-impact"]');
    assert.equal(await saveButton(page).isDisabled(), false);
    await page.close();
  });
}
test("spec 86 п.12: the saved value (nothing typed) asks nothing and the button is as before", async () => {
  const { page, puts } = await openSettings(() => DB_TIMEOUT);
  await page.waitForTimeout(500);
  assert.equal(puts.length, 0);
  assert.equal(await page.locator('[data-testid="pay-due-failed"]').count(), 0);
  await page.close();
});

// §88 п.7 (rule of spec 85: only what was seen counted is saved): while the dry run of a typed term is on its way «Сохранить» of the section is shut TOO - from the first frame after the change (before the request even leaves),
// with the caption `EFFECTS_LOADING_TEXT`; the answer opens it.  Pressing Enter in the field meanwhile writes nothing.
for (const width of [1280, 375]) {
  test(`§88 п.7 (${width}): the term is typed, the calculation is not back: «Сохранить» is shut with «Считаем, что изменится…»; the answer opens it and the caption goes`, async () => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const { page, puts } = await openSettings(async (r) => { await gate; return okProbe(r); }, width);
    assert.equal(await saveButton(page).isDisabled(), false, "nothing is changed yet: the button is as it always was");
    await page.fill("#pay-due-days", "10");
    // the first frame after the change: no wait for the request
    assert.equal(await saveButton(page).isDisabled(), true, "the button is shut at once");
    assert.equal(plain(await page.locator('[data-testid="pay-due-loading"]').innerText()), "Считаем, что изменится…", "the caption of the platform");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(250);
    assert.equal(puts.filter((p) => !p.dry).length, 0, "nothing is written while it is counted");
    release();
    await page.waitForSelector('[data-testid="pay-due-impact"]');
    assert.equal(await page.locator('[data-testid="pay-due-loading"]').count(), 0, "the caption goes with the answer");
    assert.equal(await saveButton(page).isDisabled(), false, "the answer opens the button");
    await page.close();
  });
}
