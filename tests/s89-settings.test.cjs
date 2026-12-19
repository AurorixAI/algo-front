// Spec 89 п.4, п.5, п.6 (the settings of the payments): (4) a write of the way of payment whose outcome is UNKNOWN (no answer, 408, 5xx, an unreadable body) never says «Не сохранено»: «Изменение могло сохраниться — обновите страницу»,
// the button «Обновить» reads the settings again and closes the window, nothing is written a second time; a refusal 4xx keeps «Не сохранено».  (5) the date of the start of the accounting: the same rule as the term - «Сохранить»
// is shut while the calculation is on its way or failed, the words, «Повторить» for a transient failure.  (6) the calculation of the term and of the date waits no longer than EFFECTS_TIMEOUT_MS; «Повторить» says «Считаем…» at once.
// The REAL page of the settings; the bodies of `overload.py` (the cabinet).
const assert = require("node:assert/strict");
const test = require("node:test");
const { start, plain } = require("./helpers/money1-v.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const X = require("./helpers/paydue-fixture.cjs");
const F = require("./helpers/regime-preview-fixture.cjs");

let browser;
test.before(async () => { browser = await start(); });
test.after(async () => { await browser.close(); });

const OWNER = { role: "owner", org_role: "owner" };
const isDry = (r) => /dry_run=(true|1)/.test(r.query);
const SHOTS = process.env.ST89_SHOTS || "";
const BUSY = { status: 503, json: { detail: "Сервер занят. Действие могло сохраниться — обновите страницу и проверьте, прежде чем повторять", code: "server_busy" } };
const DB_TIMEOUT = { status: 503, json: { detail: "Не сохранено, повторите", code: "db_timeout" } };
const TIMEOUT408 = { status: 408, json: { detail: "Время ожидания истекло" } };
const REFUSAL = { status: 422, json: { detail: { code: "REGIME_SOMETHING", message: "Способ оплаты сейчас менять нельзя" } } };
const UNKNOWN = "Изменение могло сохраниться — обновите страницу";
const saveButton = (page) => page.getByRole("button", { name: /^Сохранить$/ });
const shot = async (page, name, width) => { if (SHOTS) { await page.mouse.move(0, 0); await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: true }); } };

/** `write` answers the real (not dry) PUT; `probe` the dry one; `reads` counts GET settings. */
function serverOf(state) {
  return (r) => {
    if (r.path === "/auth/org/payments/summary") return { json: X.SUMMARY };
    if (r.path === "/auth/org/groups") return { json: [{ id: "g1", name: "Математика 7", teacher_id: "t1" }] };
    if (r.path === "/auth/org/settings/payments" && r.method === "PUT") {
      if (isDry(r)) return state.probe(r);
      state.writes.push(r.body);
      return state.write(r);
    }
    if (r.path === "/auth/org/settings/payments") { state.reads += 1; return { json: state.current }; }
    return null;
  };
}
async function openSettings(state, width = 1280) {
  const run = await openPage(browser, "paydue.entry.tsx", serverOf(state), { width, height: width === 375 ? 812 : 900 });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["settings", OWNER, { moneyAvailable: true }]);
  await run.page.waitForSelector('[data-testid="pay-due-block"]');
  return run;
}
const newState = (over = {}) => ({ current: { ...X.SETTINGS }, writes: [], reads: 0, probe: (r) => ({ json: { ...X.SETTINGS, dry_run: true, regime_impact: F.MAIN, ...(r.body?.accounting_start_date ? { impact: { memberships_with_new_debt: 0, debt_delta: 0 } } : {}), pay_due_impact: X.impact(4, 0), pay_due_example: X.example(r.body?.pay_due_days ?? 5, 2) } }), write: (r) => ({ json: { ...X.SETTINGS, ...r.body } }), ...over });
const pickMode = async (page) => { await page.getByText("Свой месяц у каждого ученика", { exact: false }).first().click(); await saveButton(page).click(); await page.waitForSelector('[data-testid="regime-confirm"]'); };

for (const width of [1280, 375]) {
  for (const [name, answer] of [["503 server_busy", BUSY], ["503 db_timeout", DB_TIMEOUT], ["408", TIMEOUT408], ["no answer (the line cut)", { abort: true }]]) {
    test(`spec 89 п.4 (${width}) the write of the way fails with ${name}: «${UNKNOWN}», NOT «Не сохранено»; «Обновить» reads the settings and closes the window; nothing is written again`, async () => {
      const state = newState({ write: () => answer });
      const { page } = await openSettings(state, width);
      await pickMode(page);
      await page.waitForSelector('[data-testid="regime-outcome"]');
      await page.click('[data-testid="regime-confirm"]');
      await page.waitForSelector('[data-testid="regime-save-error"]');
      const said = plain(await page.locator('[data-testid="regime-save-error"]').innerText());
      assert.ok(said.includes(UNKNOWN), said);
      assert.ok(!said.includes("Не сохранено"), "the write may have gone: never «Не сохранено»");
      assert.equal(plain(await page.locator('[data-testid="regime-confirm"]').innerText()), "Обновить");
      assert.equal(state.writes.length, 1);
      await shot(page, `regime-unknown-${name.replace(/\W+/g, "-")}`, width);
      const readsBefore = state.reads;
      state.current = { ...X.SETTINGS, billing_anchor: "payment_date" };
      await page.click('[data-testid="regime-confirm"]');
      await page.waitForSelector('[role="dialog"]', { state: "detached" });
      assert.equal(state.writes.length, 1, "no second write: no automatic repeat, no repeat by the button");
      assert.ok(state.reads > readsBefore, "the settings are read again");
      await page.close();
    });
  }
  test(`spec 89 п.4 (${width}) a refusal 4xx of the write keeps «Не сохранено» and the words of the server`, async () => {
    const state = newState({ write: () => REFUSAL });
    const { page } = await openSettings(state, width);
    await pickMode(page);
    await page.waitForSelector('[data-testid="regime-outcome"]');
    await page.click('[data-testid="regime-confirm"]');
    await page.waitForSelector('[data-testid="regime-save-error"]');
    const said = plain(await page.locator('[data-testid="regime-save-error"]').innerText());
    assert.ok(said.includes("Не сохранено") && said.includes("Способ оплаты сейчас менять нельзя"), said);
    assert.ok(!said.includes("могло сохраниться"));
    assert.notEqual(plain(await page.locator('[data-testid="regime-confirm"]').innerText()), "Обновить");
    await page.close();
  });
}

// ── п.5: the date of the start of the accounting ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const dateProbe = (answer) => (r) => (r.body?.accounting_start_date ? answer() : { json: { ...X.SETTINGS, dry_run: true } });
async function typeDate(page) {
  await page.waitForSelector('[data-testid="accounting-start-change"]');
  await page.click('[data-testid="accounting-start-change"]');
  await page.fill("#payments-accounting-start", "10.11.2026");
}
for (const width of [1280, 375]) {
  test(`spec 89 п.5 (${width}) the date of the accounting: the calculation is on its way («Считаем, что изменится…»), 503 - OUR words + «Повторить» and «Сохранить» shut, Enter writes nothing; the retry says «Считаем…» at once, the answer opens the button`, async () => {
    let mode = "503";
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    const ok = () => ({ json: { ...X.SETTINGS, dry_run: true, accounting_start_date: "2026-11-10", impact: { memberships_with_new_debt: 0, debt_delta: 0 } } });
    const state = newState({ probe: dateProbe(() => (mode === "503" ? DB_TIMEOUT : mode === "held" ? held.then(ok) : ok())) });
    const { page } = await openSettings(state, width);
    await typeDate(page);
    await page.waitForSelector('[data-testid="accounting-start-failed"]');
    const words = plain(await page.locator('[data-testid="accounting-start-failed"]').innerText());
    assert.match(words, /^Не удалось проверить дату\s*Повторить$/);
    assert.doesNotMatch(words, /Не сохранено/);
    assert.equal(await saveButton(page).isDisabled(), true, "shut after a failure");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(250);
    assert.equal(state.writes.length, 0, "nothing is written");
    await shot(page, "accounting-failed", width);
    mode = "held";
    await page.click('[data-testid="accounting-start-retry"]');
    await page.waitForSelector('[data-testid="accounting-start-loading"]');
    assert.equal(await page.locator('[data-testid="accounting-start-failed"]').count(), 0, "the old words are gone at once");
    assert.match(plain(await page.locator('[data-testid="accounting-start-loading"]').innerText()), /Считаем, что изменится…/);
    assert.equal(await saveButton(page).isDisabled(), true, "shut while the retry is on its way");
    release();
    await page.waitForFunction(() => { const b = [...document.querySelectorAll("button")].find((x) => /^Сохранить$/.test(x.textContent.trim())); return b && !b.disabled; }, null, { timeout: 8000 });
    assert.equal(await page.locator('[data-testid="accounting-start-loading"]').count(), 0);
    await page.close();
  });
  test(`spec 89 п.5 (${width}) the date of the accounting: the FIRST calculation is held - «Сохранить» is shut from the first frame after typing; a refusal 4xx - the words, no «Повторить», «Сохранить» shut`, async () => {
    let mode = "held";
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    const ok = () => ({ json: { ...X.SETTINGS, dry_run: true, accounting_start_date: "2026-11-10", impact: { memberships_with_new_debt: 0, debt_delta: 0 } } });
    const refusal = { status: 422, json: { detail: { code: "ACCOUNTING_START_AFTER_PAYMENT", message: "Есть оплаты до этой даты: 05.11.2026" } } };
    const state = newState({ probe: dateProbe(() => (mode === "held" ? held.then(ok) : refusal)) });
    const { page } = await openSettings(state, width);
    await typeDate(page);
    await page.waitForSelector('[data-testid="accounting-start-loading"]');
    assert.equal(await saveButton(page).isDisabled(), true);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(250);
    assert.equal(state.writes.length, 0);
    mode = "refused";
    release();
    await page.waitForFunction(() => document.querySelector('[data-testid="accounting-start-loading"]') === null);
    await page.fill("#payments-accounting-start", "09.11.2026");
    await page.waitForSelector('[data-testid="accounting-start-failed"]');
    assert.match(plain(await page.locator('[data-testid="accounting-start-failed"]').innerText()), /^Есть оплаты до этой даты: 05\.11\.2026$/);
    assert.equal(await page.locator('[data-testid="accounting-start-retry"]').count(), 0);
    assert.equal(await saveButton(page).isDisabled(), true);
    await page.close();
  });
}

// ── п.6: the limit of the waiting and the retry of the term ───────────────────────────────────────────────────────────────────────────────────────────────────────
test("spec 89 п.6 the term: «Повторить» says «Считаем…» at once and the old words are gone", async () => {
  let broken = true;
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const state = newState({ probe: (r) => (broken ? DB_TIMEOUT : held.then(() => ({ json: { ...X.SETTINGS, dry_run: true, pay_due_impact: X.impact(4, 0), pay_due_example: X.example(r.body?.pay_due_days ?? 5, 2) } }))) });
  const { page } = await openSettings(state);
  await page.fill("#pay-due-days", "10");
  await page.waitForSelector('[data-testid="pay-due-failed"]');
  broken = false;
  await page.click('[data-testid="pay-due-retry"]');
  await page.waitForSelector('[data-testid="pay-due-loading"]');
  assert.equal(await page.locator('[data-testid="pay-due-failed"]').count(), 0, "the old words of the failure are gone at once");
  assert.equal(await saveButton(page).isDisabled(), true);
  release();
  await page.waitForSelector('[data-testid="pay-due-impact"]');
  await page.close();
});

test("spec 89 п.6 the term and the date wait for the calculation no longer than EFFECTS_TIMEOUT_MS (10 s): then the words «Расчёт не отвечает…» and «Повторить»", { timeout: 120000 }, async () => {
  const never = new Promise(() => {});
  const state = newState({ probe: (r) => (r.body?.accounting_start_date || r.body?.pay_due_days ? never : { json: { ...X.SETTINGS, dry_run: true } }) });
  const { page } = await openSettings(state);
  await page.fill("#pay-due-days", "10");
  await page.waitForSelector('[data-testid="pay-due-loading"]');
  await page.waitForSelector('[data-testid="pay-due-failed"]', { timeout: 20000 });
  const words = plain(await page.locator('[data-testid="pay-due-failed"]').innerText());
  assert.match(words, /Расчёт не отвечает\. Проверьте связь и повторите\.\s*Повторить/);
  assert.equal(await saveButton(page).isDisabled(), true);
  await page.fill("#pay-due-days", String(X.SETTINGS.pay_due_days));
  await typeDate(page);
  await page.waitForSelector('[data-testid="accounting-start-loading"]');
  await page.waitForSelector('[data-testid="accounting-start-failed"]', { timeout: 20000 });
  assert.match(plain(await page.locator('[data-testid="accounting-start-failed"]').innerText()), /Расчёт не отвечает\. Проверьте связь и повторите\.\s*Повторить/);
  assert.equal(await saveButton(page).isDisabled(), true);
  await page.close();
});
