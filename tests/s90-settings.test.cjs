// Spec 90 п.1-3 (the settings after a write whose outcome is unknown).  The REAL page; the bodies of `overload.py`.
// п.1 «Обновить» whose read fails too changes NOTHING: the sections stay, the window stays with «Не удалось обновить» and «Повторить»; when the read answers the window closes and the form of «Оплаты» is the server's.
// п.2 «Обновить» replaces only «Оплаты»: what is typed in «Посещаемость» stays.
// п.3 the window closed (Escape / «Отмена») after an unknown outcome: under the section stands «Изменение могло сохраниться — обновите страницу» with «Обновить», not the words of a failure with an offer to write again.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup, plain } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const RF = require("./helpers/regime-preview-fixture.cjs");

const ctx = setup(test);
const LIM = { timeout: 90000 };
const S = { period_mode: "calendar", billing_anchor: "payment_date", billing_day: 1, lessons_per_payment: 12, excuse_deadline_days: 2, excuse_deadline_lessons: 1 };
const BUSY = { status: 503, json: { detail: "Сервер занят. Действие могло сохраниться — обновите страницу и проверьте, прежде чем повторять", code: "server_busy" } };
const UNKNOWN = "Изменение могло сохраниться — обновите страницу";
const SHOTS = process.env.ST90_SHOTS || "";
const shot = async (page, name, width) => { if (SHOTS) { await page.mouse.move(0, 0); await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: true }); } };
const isDry = (r) => /dry_run=(true|1)/.test(r.query);

async function open(width, getAnswer) {
  const st = { writes: 0, reads: 0 };
  const run = await openPage(ctx.browser, "regime-preview.entry.tsx", (r) => {
    if (r.path !== "/auth/org/settings/payments") return null;
    if (r.method === "GET") { st.reads += 1; return st.reads === 1 ? { json: S } : getAnswer(st); }
    if (isDry(r)) return { json: { dry_run: true, regime_impact: RF.MAIN } };
    st.writes += 1;
    return BUSY;
  }, { width, height: width === 375 ? 812 : 900 });
  await run.page.evaluate(() => window.mount("settings", { role: "owner", org_role: "owner" }, { section: "payments" }));
  await run.page.waitForSelector('input[type="radio"]');
  return { ...run, st };
}
async function pickOther(page) {
  const radios = page.locator('input[type="radio"]');
  const n = await radios.count();
  const was = await checkedIndex(page);
  for (let i = 0; i < n; i++) if (!(await radios.nth(i).isChecked())) { await radios.nth(i).check({ force: true }); break; }
  return was;
}
const checkedIndex = async (page) => page.locator('input[type="radio"]').evaluateAll((xs) => xs.map((x) => (x.checked ? 1 : 0)).join(""));
async function toUnknown(page) {
  const was = await pickOther(page);
  await page.getByRole("button", { name: /^Сохранить/ }).first().click();
  await page.waitForSelector('[data-testid="regime-confirm"]');
  await page.locator('[data-testid="regime-confirm"]:not([disabled])').waitFor();
  await page.locator('[data-testid="regime-confirm"]').click();
  await page.waitForSelector('[data-testid="regime-save-error"]');
  return was;
}

for (const width of [1280, 375]) {
  test(`spec 90 п.1 (${width}) «Обновить», then the read fails too: the sections stay, the window stays with «Не удалось обновить» + «Повторить», nothing is written; the retry that is answered closes the window and the form is the server's`, LIM, async () => {
    let answer = () => BUSY;
    const { page, st } = await open(width, () => answer());
    const was = await toUnknown(page);
    assert.equal(await page.locator('[data-testid="regime-confirm"]').innerText().then(plain), "Обновить");
    await page.locator('[data-testid="regime-confirm"]').click();
    await page.waitForTimeout(700);
    assert.equal(await page.locator('[role="dialog"]').count(), 1, "the window stays open");
    const said = plain(await page.locator('[role="dialog"]').innerText());
    assert.ok(said.includes("Не удалось обновить"), said);
    assert.equal(plain(await page.locator('[data-testid="regime-confirm"]').innerText()), "Повторить");
    const body = plain(await page.locator("body").innerText());
    for (const word of ["Оплаты", "Посещаемость", "Уроки"]) assert.ok(body.includes(word), `the section «${word}» is still there`);
    assert.equal(await page.locator('input[type="radio"]').count() > 0, true, "the section «Оплаты» stays on the screen");
    assert.equal(st.writes, 1, "nothing is written again");
    await shot(page, "refresh-failed", width);
    answer = () => ({ json: S });
    await page.locator('[data-testid="regime-confirm"]').click();
    await page.waitForSelector('[role="dialog"]', { state: "detached" });
    assert.equal(await checkedIndex(page), was, "the form of «Оплаты» is what the server holds");
    assert.equal(st.writes, 1);
    await page.close();
  });

  test(`spec 90 п.2 (${width}) «Обновить» replaces only «Оплаты»: what is typed in «Посещаемость» stays`, LIM, async () => {
    const { page, st } = await open(width, () => ({ json: S }));
    await page.evaluate(() => { window.__search = "section=attendance"; window.rerenderSettings(); });
    await page.waitForSelector("#payments-excuse-days");
    await page.fill("#payments-excuse-days", "7");
    await page.evaluate(() => { window.__search = "section=payments"; window.rerenderSettings(); });
    await page.waitForSelector('input[type="radio"]');
    await toUnknown(page);
    await page.locator('[data-testid="regime-confirm"]').click();
    await page.waitForSelector('[role="dialog"]', { state: "detached" });
    await page.evaluate(() => { window.__search = "section=attendance"; window.rerenderSettings(); });
    await page.waitForSelector("#payments-excuse-days");
    assert.equal(await page.inputValue("#payments-excuse-days"), "7", "the typed value of «Посещаемость» is kept");
    assert.equal(st.writes, 1);
    await page.close();
  });

  for (const how of ["Escape", "Отмена"]) {
    test(`spec 90 п.3 (${width}) the window closed by ${how} after an unknown outcome: under the section «${UNKNOWN}» + «Обновить», not the words of a failure`, LIM, async () => {
      const { page, st } = await open(width, () => ({ json: S }));
      await toUnknown(page);
      if (how === "Escape") await page.keyboard.press("Escape"); else await page.getByRole("button", { name: /^Отмена$/ }).click();
      await page.waitForSelector('[role="dialog"]', { state: "detached" });
      const line = page.locator('[data-testid="settings-outcome-unknown"]');
      await line.waitFor({ timeout: 3000 });
      const text = plain(await line.innerText());
      assert.ok(text.includes(UNKNOWN), text);
      assert.ok(!/Не сохранено|повторите/.test(plain(await page.locator("body").innerText())), "no words of a failure with an offer to write again");
      await shot(page, `closed-${how}`, width);
      const button = line.getByRole("button", { name: /^Обновить$/ });
      assert.equal(await button.count(), 1);
      assert.equal(await line.isVisible(), true);
      await button.click();
      await page.waitForSelector('[data-testid="settings-outcome-unknown"]', { state: "detached" });
      assert.equal(st.writes, 1, "nothing is written again");
      await page.close();
    });
  }
}
