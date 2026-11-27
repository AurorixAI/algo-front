// PAYROLL-MONTH B1, screen Э3 «Настройки → Зарплата» in a real browser, on the server's OWN answers (tests/fixtures/payrollBasis): the row of the basis with «Изменить…», the window of a change
// (the sentence of the window is the server's `change_text`: at once / from the next month), the waiting change as a line with «Отменить»; the block of the divisor below is untouched.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { answer, payrollServer, plain, WORLD_DAY } = require("./helpers/payroll-basis-answers.cjs");

const ctx = setup(test);
const OWNER = { role: "owner", org_role: "owner" };
const NOISE = /Failed to load resource: the server responded with a status of 40[49]/;

async function open(state, width = 1280) {
  const run = await openPage(ctx.browser, "payroll-basis.entry.tsx", payrollServer(state), { width, height: width === 375 ? 812 : 900, today: WORLD_DAY });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["settings", OWNER, { search: "section=payroll" }]);
  await run.page.waitForSelector('[data-testid="basis-setting"]');
  return run;
}
const row = async (page) => plain(await page.textContent('[data-testid="basis-row"]'));

test("the row says what is chosen and since when (the server's words); «Изменить…» beside it; the divisor block stays where it was", async () => {
  const { page, errors } = await open({ mode: "paid" });
  assert.equal(await row(page), "За оплаченные уроки · действует с самого начала");
  assert.equal(plain(await page.textContent('[data-testid="basis-setting"] p')), "За что платим преподавателю");
  await page.getByRole("button", { name: "Изменить…" }).waitFor();
  assert.equal(await page.locator('[data-testid="basis-pending"]').count(), 0, "nothing is waiting: no line");
  await page.locator("#payroll-divisor").waitFor();
  assert.equal(await page.locator("#payroll-divisor").inputValue(), "12");
  assert.equal(await page.locator('[data-testid="divisor-change"]').count(), 1);
  // the row stands ABOVE the divisor
  const [a, b] = await Promise.all([page.locator('[data-testid="basis-setting"]').boundingBox(), page.locator("#payroll-divisor").boundingBox()]);
  assert.ok(a.y < b.y);
  assert.deepEqual(errors.filter((text) => !NOISE.test(text)), []);
  await page.close();
});

test("the window of a change in a month with records: the sentence of the server («с декабря»), the button names the month and is off until ANOTHER variant is chosen; one PUT; the waiting change appears as a line", async () => {
  const state = { mode: "paid", putAnswers: { held: "change/basis_pending", paid: "paid/basis" } };
  const { page } = await open(state);
  await page.getByRole("button", { name: "Изменить…" }).click();
  const dialog = page.getByRole("dialog", { name: "За что платим преподавателю?" });
  await dialog.waitFor();
  assert.equal(plain(await dialog.locator('[data-modal-part="header"]').innerText()), "За что платим преподавателю?Сейчас: за оплаченные уроки".replace("?", "? "));
  assert.equal(await dialog.getByRole("radio", { name: /^За оплаченные уроки/ }).isChecked(), true, "the value in force is the start");
  const submit = dialog.getByRole("button", { name: "Изменить с декабря" });
  assert.equal(await submit.isDisabled(), true);
  assert.equal(plain(await dialog.locator('[data-testid="confirm-why"]').textContent()), "Выберите другой вариант");
  assert.equal(plain(await dialog.locator('[data-testid="basis-change-text"]').textContent()), answer("paid/basis").change_text);
  assert.equal(answer("paid/basis").change_text, "Начнёт действовать с декабря 2026 — со следующего месяца. Ноябрь 2026 и закрытые месяцы считаются по прежнему правилу.");
  await dialog.getByRole("radio", { name: /^За все проведённые уроки/ }).check();
  assert.equal(await submit.isEnabled(), true);
  await submit.click();
  await page.waitForSelector('[data-testid="basis-pending"]');
  assert.deepEqual(state.puts, [{ basis: "held" }]);
  await page.getByRole("dialog").waitFor({ state: "detached" });   // the window closes (it fades out first)
  assert.equal(plain(await page.locator('[data-testid="basis-pending"] span').textContent()), "с декабря 2026: за все проведённые уроки");
  assert.equal(await row(page), "За оплаченные уроки · действует с самого начала", "the value in force is not changed by a waiting change");
  await page.close();
});

test("«Отменить» on the waiting line sets the value in force again (one PUT) and the line goes away", async () => {
  const state = { mode: "paid", basisFile: "change/basis_pending", putAnswers: { paid: "paid/basis" } };
  const { page } = await open(state);
  assert.equal(plain(await page.locator('[data-testid="basis-pending"]').innerText()), "с декабря 2026: за все проведённые уроки Отменить");
  await page.getByRole("button", { name: "Отменить" }).click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="basis-pending"]'));
  assert.deepEqual(state.puts, [{ basis: "paid" }]);
  assert.equal(await row(page), "За оплаченные уроки · действует с самого начала");
  await page.close();
});

test("a window opened over a waiting change starts from the waiting value; choosing the value in force says «Оставить как сейчас» and withdraws the change", async () => {
  const state = { mode: "paid", basisFile: "change/basis_pending", putAnswers: { paid: "paid/basis" } };
  const { page } = await open(state);
  await page.getByRole("button", { name: "Изменить…" }).click();
  const dialog = page.getByRole("dialog");
  assert.equal(await dialog.getByRole("radio", { name: /^За все проведённые уроки/ }).isChecked(), true);
  assert.equal(await dialog.getByRole("button", { name: /^Изменить с/ }).isDisabled(), true);
  await dialog.getByRole("radio", { name: /^За оплаченные уроки/ }).check();
  await dialog.getByRole("button", { name: "Оставить как сейчас" }).click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="basis-pending"]'));
  assert.deepEqual(state.puts, [{ basis: "paid" }]);
  await page.close();
});

test("nothing is written for the payroll yet: the window says the server's «Начнёт действовать сразу…» and the button is «Изменить», not «с декабря»; the first choice fills the row", async () => {
  const state = { mode: "unset", putAnswers: { held: "unset/first_choice", paid: "unset/first_choice_corrected" } };
  const { page } = await open(state);
  assert.equal(await row(page), "Не выбрано");
  await page.getByRole("button", { name: "Выбрать…" }).click();
  const dialog = page.getByRole("dialog");
  assert.equal(plain(await dialog.locator('[data-modal-part="header"]').innerText()), "За что платим преподавателю? Сейчас: не выбрано");
  assert.equal(await dialog.locator('input[type="radio"]:checked').count(), 0);
  assert.equal(plain(await dialog.locator('[data-testid="basis-change-text"]').textContent()), "Начнёт действовать сразу: по зарплате ещё ничего не записано.");
  assert.equal(await dialog.getByRole("button", { name: "Изменить", exact: true }).isDisabled(), true);
  assert.equal(plain(await dialog.locator('[data-testid="confirm-why"]').textContent()), "Выберите один из вариантов", "nothing is chosen: not «другой»");
  await dialog.getByRole("radio", { name: /^За все проведённые уроки/ }).check();
  await dialog.getByRole("button", { name: "Изменить", exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-testid="basis-row"]')?.textContent?.startsWith("За все"));
  assert.equal(await row(page), "За все проведённые уроки · действует с самого начала");
  assert.deepEqual(state.puts, [{ basis: "held" }]);
  await page.close();
});

test("a change that acted from a month says «действует с декабря 2026» in the row", async () => {
  const { page } = await open({ mode: "held", basisFile: "change/basis_after_change" });
  assert.equal(await row(page), "За все проведённые уроки · действует с декабря 2026");
  await page.close();
});

test("a refused change keeps the window open with the server's words; the setting is not changed", async () => {
  const state = { mode: "paid" };
  const { page } = await open(state, 1280);
  await page.route("**/auth/org/payroll/basis", async (route) => { if (route.request().method() === "PUT") await route.fulfill({ status: 403, contentType: "application/json", headers: { "access-control-allow-origin": "http://localhost:8000", "access-control-allow-credentials": "true" }, body: JSON.stringify({ detail: { code: "FORBIDDEN", message: "Менять основу может только владелец" } }) }); else await route.fallback(); });
  await page.getByRole("button", { name: "Изменить…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: /^За все проведённые уроки/ }).check();
  await dialog.getByRole("button", { name: "Изменить с декабря" }).click();
  await dialog.locator('[data-testid="basis-window-error"]').waitFor();
  assert.equal(await page.getByRole("dialog").count(), 1);
  assert.equal(await row(page), "За оплаченные уроки · действует с самого начала");
  await page.close();
});

for (const width of [1280, 1024, 375]) {
  test(`${width}: the setting and its window fit the screen (no scroll, nothing leaves its box)`, async () => {
    const { page, errors } = await open({ mode: "paid", basisFile: "change/basis_pending" }, width);
    // the tab bar of the sections is its own scroll box on a phone (not this package): the probe looks at the setting and at the window
    let probe = await page.evaluate(layoutProbe, '[data-testid="basis-setting"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false], "the setting with a waiting line");
    await page.getByRole("button", { name: "Изменить…" }).click();
    await page.getByRole("dialog").waitFor();
    probe = await page.evaluate(layoutProbe, '[role="dialog"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false], "the window");
    assert.deepEqual(errors.filter((text) => !NOISE.test(text)), []);
    await page.close();
  });
}
