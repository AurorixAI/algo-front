// PAYROLL-MONTH B1, screen Э3 «Настройки → Зарплата» in a real browser, on the server's OWN answers (tests/fixtures/payrollBasis): the row of the basis with «Изменить…», the window of a change
// (the sentence of the window is the server's `change_text`: at once / from the next month), the waiting change as a line with «Отменить смену с …» (its own DELETE); a write carries what the owner SAW
// (`expected`) and a stale one (409 `PAYROLL_BASIS_CHANGED`, the real answers) shows the new state and the server's sentence; the block of the divisor below is untouched.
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
// one frame: the boxes of several elements read in ONE evaluate (separate boundingBox() calls may land in different states of a page that is still settling: fonts, a line drawn late)
async function boxes(page, selectors) {
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate((qs) => qs.map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }), selectors);
}
const row = async (page) => plain(await page.textContent('[data-testid="basis-row"]'));

test("the row says what is chosen and since when (the server's words); «Изменить…» beside it; the divisor block stays where it was", async () => {
  const { page, errors } = await open({ mode: "paid" });
  assert.equal(await row(page), "За оплаченные уроки · действует с самого начала");
  assert.equal(plain(await page.textContent('[data-testid="basis-setting"] p')), "За что платим преподавателю");
  await page.getByRole("button", { name: "Изменить: За что платим преподавателю" }).waitFor();
  assert.equal(plain(await page.locator('[data-testid="basis-change"]').textContent()), "Изменить…", "the words of the button; its name for a reader says which setting it changes");
  assert.equal(await page.locator('[data-testid="basis-pending"]').count(), 0, "nothing is waiting: no line");
  await page.locator("#payroll-divisor").waitFor();
  assert.equal(await page.locator("#payroll-divisor").inputValue(), "12");
  assert.equal(await page.locator('[data-testid="divisor-change"]').count(), 1);
  // the row stands ABOVE the divisor
  const [a, b] = await boxes(page, ['[data-testid="basis-setting"]', "#payroll-divisor"]);
  assert.ok(a.y < b.y);
  assert.deepEqual(errors.filter((text) => !NOISE.test(text)), []);
  await page.close();
});

test("the window of a change in a month with records: the sentence of the server («с декабря»), the button names the month and is off until ANOTHER variant is chosen; one PUT; the waiting change appears as a line", async () => {
  const state = { mode: "paid", putAnswers: { held: "change/basis_pending", paid: "paid/basis" } };
  const { page } = await open(state);
  await page.getByRole("button", { name: "Изменить: За что платим преподавателю" }).click();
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
  assert.deepEqual(state.puts, [{ basis: "held", expected: { basis: "paid", pending_from: null, change_immediate: false } }], "what the owner saw goes with the choice");
  await page.getByRole("dialog").waitFor({ state: "detached" });   // the window closes (it fades out first)
  assert.equal(plain(await page.locator('[data-testid="basis-pending"] span').textContent()), "С декабря 2026: за все проведённые уроки");
  assert.equal(await row(page), "За оплаченные уроки · действует с самого начала", "the value in force is not changed by a waiting change");
  await page.close();
});

test("«Отменить смену с декабря 2026» withdraws the waiting change by its own call (DELETE ?from=2026-12, no PUT) and the line goes away", async () => {
  const state = { mode: "paid", basisFile: "change/basis_pending", deleteAnswer: "change/basis_pending_cancelled" };
  const { page } = await open(state);
  assert.equal(plain(await page.locator('[data-testid="basis-pending"]').innerText()), "С декабря 2026: за все проведённые уроки Отменить");
  const button = page.getByRole("button", { name: "Отменить смену с декабря 2026", exact: true });
  assert.equal(await button.textContent(), "Отменить", "the word on the button is short, the name of the button carries the month");
  await button.click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="basis-pending"]'));
  assert.deepEqual([state.deletes, state.puts], [["from=2026-12"], []]);
  assert.equal(await row(page), "За оплаченные уроки · действует с самого начала");
  await page.close();
});

test("a window opened over a waiting change starts from the waiting value; choosing the value in force says «Оставить как сейчас», does NOT say «Начнёт действовать…» and withdraws the change (DELETE, no PUT)", async () => {
  const state = { mode: "paid", basisFile: "change/basis_pending", deleteAnswer: "change/basis_pending_cancelled" };
  const { page } = await open(state);
  await page.getByRole("button", { name: "Изменить: За что платим преподавателю" }).click();
  const dialog = page.getByRole("dialog");
  assert.equal(await dialog.getByRole("radio", { name: /^За все проведённые уроки/ }).isChecked(), true);
  assert.equal(await dialog.getByRole("button", { name: /^Изменить с/ }).isDisabled(), true);
  assert.equal(plain(await dialog.locator('[data-testid="confirm-why"]').textContent()), "Выберите другой вариант");
  assert.match(plain(await dialog.locator('[data-testid="basis-change-text"]').textContent()), /^Начнёт действовать с декабря 2026/, "a waiting change is the chosen one: the sentence of the month stays");
  await dialog.getByRole("radio", { name: /^За оплаченные уроки/ }).check();
  assert.equal(await dialog.locator('[data-testid="basis-change-text"]').count(), 0, "the value in force chosen: nothing «starts» - the phrase is not shown");
  assert.doesNotMatch(plain(await dialog.innerText()), /Начнёт действовать/);
  await dialog.getByRole("button", { name: "Оставить как сейчас" }).click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="basis-pending"]'));
  assert.deepEqual([state.deletes, state.puts], [["from=2026-12"], []]);
  await page.close();
});

test("the value in force chosen WITHOUT a waiting change: the button stays off («Выберите другой вариант»); the phrase still says when a change would start (nothing is withdrawn)", async () => {
  const { page } = await open({ mode: "paid" });
  await page.getByRole("button", { name: "Изменить: За что платим преподавателю" }).click();
  const dialog = page.getByRole("dialog");
  assert.equal(await dialog.getByRole("radio", { name: /^За оплаченные уроки/ }).isChecked(), true);
  assert.match(plain(await dialog.locator('[data-testid="basis-change-text"]').textContent()), /^Начнёт действовать с декабря 2026/);
  assert.equal(await dialog.getByRole("button", { name: /^Изменить с/ }).isDisabled(), true);
  assert.equal(plain(await dialog.locator('[data-testid="confirm-why"]').textContent()), "Выберите другой вариант");
  await page.close();
});

test("nothing is chosen and nothing is written for the payroll yet: the row button is «Выбрать…», the window says the server's «Начнёт действовать сразу…» and its button is «Выбрать»; the first choice fills the row", async () => {
  const state = { mode: "unset", putAnswers: { held: "unset/first_choice", paid: "unset/first_choice_corrected" } };
  const { page } = await open(state);
  assert.equal(await row(page), "Не выбрано");
  assert.equal(plain(await page.locator('[data-testid="basis-change"]').textContent()), "Выбрать…");
  await page.getByRole("button", { name: "Изменить: За что платим преподавателю" }).click();
  const dialog = page.getByRole("dialog");
  assert.equal(plain(await dialog.locator('[data-modal-part="header"]').innerText()), "За что платим преподавателю? Сейчас: не выбрано");
  assert.equal(await dialog.locator('input[type="radio"]:checked').count(), 0);
  assert.equal(plain(await dialog.locator('[data-testid="basis-change-text"]').textContent()), "Начнёт действовать сразу: по зарплате ещё ничего не записано.");
  assert.equal(await dialog.getByRole("button", { name: "Выбрать", exact: true }).isDisabled(), true, "nothing chosen yet: the main button is «Выбрать», not «Изменить»");
  assert.equal(await dialog.getByRole("button", { name: /^Изменить/ }).count(), 0);
  assert.equal(plain(await dialog.locator('[data-testid="confirm-why"]').textContent()), "Выберите один из вариантов", "nothing is chosen: not «другой»");
  await dialog.getByRole("radio", { name: /^За все проведённые уроки/ }).check();
  await dialog.getByRole("button", { name: "Выбрать", exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-testid="basis-row"]')?.textContent?.startsWith("За все"));
  assert.equal(await row(page), "За все проведённые уроки · действует с самого начала");
  assert.deepEqual(state.puts, [{ basis: "held", expected: { basis: null, pending_from: null, change_immediate: true } }]);
  await page.close();
});

test("a change that acted from a month says «действует с декабря 2026» in the row", async () => {
  const { page } = await open({ mode: "held", basisFile: "change/basis_after_change" });
  assert.equal(await row(page), "За все проведённые уроки · действует с декабря 2026");
  await page.close();
});

test("a refused write (the real 422 POLICY_VALUE_INVALID) keeps the window open with the server's words; the setting is not changed", async () => {
  const state = { mode: "paid", putFails: true };
  const { page } = await open(state, 1280);
  await page.getByRole("button", { name: "Изменить: За что платим преподавателю" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: /^За все проведённые уроки/ }).check();
  await dialog.getByRole("button", { name: "Изменить с декабря" }).click();
  await dialog.locator('[data-testid="basis-window-error"]').waitFor();
  assert.equal(plain(await dialog.locator('[data-testid="basis-window-error"]').textContent()), answer("unset/put_value_invalid_422").detail.message);
  assert.equal(await page.getByRole("dialog").count(), 1);
  assert.equal(await row(page), "За оплаченные уроки · действует с самого начала");
  await page.close();
});

test("a STALE «сразу» (the first sheet was saved meanwhile): 409 PAYROLL_BASIS_CHANGED - the window stays open, shows the server's sentence, takes the new state in (the sentence of December), nothing is chosen any more", async () => {
  const stale = answer("change/put_stale_immediate_409");
  const state = { mode: "paid", basisFile: "unset/first_choice_corrected", putRefused: "change/put_stale_immediate_409" };
  const { page } = await open(state);
  assert.equal(answer("unset/first_choice_corrected").change_immediate, true, "the owner sees «сразу»");
  await page.getByRole("button", { name: "Изменить: За что платим преподавателю" }).click();
  const dialog = page.getByRole("dialog");
  assert.match(plain(await dialog.locator('[data-testid="basis-change-text"]').textContent()), /^Начнёт действовать сразу/);
  await dialog.getByRole("radio", { name: /^За все проведённые уроки/ }).check();
  await dialog.getByRole("button", { name: "Изменить", exact: true }).click();
  await dialog.locator('[data-testid="basis-window-error"]').waitFor();
  assert.deepEqual(state.puts, [{ basis: "held", expected: { basis: "paid", pending_from: null, change_immediate: true } }]);
  assert.equal(plain(await dialog.locator('[data-testid="basis-window-error"]').textContent()), "Настройку уже изменили: проверьте и выберите ещё раз");
  assert.equal(stale.detail.message, "Настройку уже изменили: проверьте и выберите ещё раз");
  assert.equal(await page.getByRole("dialog").count(), 1, "the window does not close silently");
  assert.equal(plain(await dialog.locator('[data-testid="basis-change-text"]').textContent()), stale.detail.current.change_text, "the new state: from the next month");
  assert.equal(await dialog.locator('input[type="radio"]:checked').count(), 0, "the owner chooses again");
  assert.equal(await dialog.getByRole("button", { name: "Изменить с декабря" }).isDisabled(), true);
  await page.close();
});

test("«Отменить» of a change that has started already: 409 PAYROLL_BASIS_CHANGED - the row takes the current state in (the line is gone, «действует с декабря 2026»), the server's sentence is said, nothing new is created", async () => {
  const state = { mode: "paid", basisFile: "change/basis_pending", deleteRefused: "change/cancel_after_change_409" };
  const { page } = await open(state);
  await page.getByRole("button", { name: "Отменить смену с декабря 2026", exact: true }).click();
  await page.locator('[data-testid="basis-row-error"]').waitFor();
  assert.equal(plain(await page.locator('[data-testid="basis-row-error"]').textContent()), "Настройку уже изменили: проверьте и выберите ещё раз");
  assert.equal(await page.locator('[data-testid="basis-pending"]').count(), 0);
  assert.equal(await row(page), "За все проведённые уроки · действует с декабря 2026");
  assert.deepEqual([state.deletes, state.puts], [["from=2026-12"], []]);
  await page.close();
});

test("the error of the ROW («Настройку уже изменили…» after a refused «Отменить») is gone when the window opens and stays gone after a successful write", async () => {
  const state = { mode: "paid", basisFile: "change/basis_pending", deleteRefused: "change/cancel_after_change_409", putAnswers: { paid: "change/basis_pending" } };
  const { page } = await open(state);
  await page.getByRole("button", { name: "Отменить смену с декабря 2026", exact: true }).click();
  await page.locator('[data-testid="basis-row-error"]').waitFor();
  await page.getByRole("button", { name: "Изменить: За что платим преподавателю" }).click();
  const dialog = page.getByRole("dialog");
  assert.equal(await page.locator('[data-testid="basis-row-error"]').count(), 0, "the sentence of the old refusal does not wait behind the window");
  await dialog.getByRole("radio", { name: /^За оплаченные уроки/ }).check();
  await dialog.getByRole("button", { name: /^Изменить/ }).click();
  await page.waitForSelector('[role="dialog"]', { state: "detached" });
  assert.equal(await page.locator('[data-testid="basis-row-error"]').count(), 0);
  assert.equal(state.puts.length, 1);
  await page.close();
});

test("after a 409 of the window the NEXT action goes with the state of the server (`expected` = `detail.current`) and the row shows the line of `current`", async () => {
  const stale = answer("change/put_stale_immediate_409");
  const state = { mode: "paid", basisFile: "unset/first_choice_corrected", putRefused: "change/put_stale_immediate_409" };
  const { page } = await open(state);
  await page.getByRole("button", { name: "Изменить: За что платим преподавателю" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: /^За все проведённые уроки/ }).check();
  await dialog.getByRole("button", { name: "Изменить", exact: true }).click();
  await dialog.locator('[data-testid="basis-window-error"]').waitFor();
  assert.equal(await row(page), stale.detail.current.since_line, "the row behind the window shows the line of `current`");
  state.putRefused = null;
  state.putAnswers = { held: "change/basis_pending" };
  await dialog.getByRole("radio", { name: /^За все проведённые уроки/ }).check();
  await dialog.getByRole("button", { name: "Изменить с декабря 2026" }).click();
  await page.waitForSelector('[role="dialog"]', { state: "detached" });
  const { basis, change_immediate: immediate } = stale.detail.current;
  assert.deepEqual(state.puts.map((put) => put.expected), [
    { basis: "paid", pending_from: null, change_immediate: true },
    { basis, pending_from: null, change_immediate: immediate },
  ], "the second write carries what the 409 told, not what the screen saw first");
  assert.equal(immediate, false);
  await page.close();
});

test("the words of the radios: the NAME of a card is its title, the text and the example are its description; the window's title is said once", async () => {
  const { page } = await open({ mode: "paid" });
  await page.getByRole("button", { name: "Изменить: За что платим преподавателю" }).click();
  const dialog = page.getByRole("dialog");
  const radio = dialog.getByRole("radio", { name: "За все проведённые уроки", exact: true });
  assert.equal(await radio.count(), 1);
  const described = await radio.evaluate((node) => node.getAttribute("aria-describedby").split(" ").map((id) => document.getElementById(id).innerText.replace(/\s+/g, " ").trim()));
  assert.match(described[0], /^Преподаватель получает за каждого ученика на проведённом уроке/);
  assert.match(described[1], /^Урок, 9 учеников: 9 × 18/);
  assert.equal(await dialog.getByText("За что платим преподавателю?", { exact: true }).count(), 1, "the title of the window is said once (the group has its own legend)");
  await page.close();
});

for (const width of [1280, 1024, 375]) {
  test(`${width}: the setting and its window fit the screen (no scroll, nothing leaves its box)`, async () => {
    const { page, errors } = await open({ mode: "paid", basisFile: "change/basis_pending" }, width);
    // the tab bar of the sections is its own scroll box on a phone (not this package): the probe looks at the setting and at the window
    let probe = await page.evaluate(layoutProbe, '[data-testid="basis-setting"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false], "the setting with a waiting line");
    await page.locator('[data-testid="basis-pending"]').waitFor();
    await page.locator('[data-testid="basis-pending-cancel"]').waitFor();
    const [rowBox, pendingBox, cancelBox, changeBox] = await boxes(page, ['[data-testid="basis-row"]', '[data-testid="basis-pending"]', '[data-testid="basis-pending-cancel"]', '[data-testid="basis-change"]']);
    assert.ok(cancelBox.y >= pendingBox.y - 1 && cancelBox.y + cancelBox.height <= pendingBox.y + pendingBox.height + 1, "«Отменить» stands in the line of the waiting change");
    if (width === 375) assert.ok(changeBox.y >= pendingBox.y + pendingBox.height - 1 && changeBox.y > rowBox.y, "on a phone «Изменить…» comes AFTER the row of the basis and the waiting change");
    else assert.ok(changeBox.x > rowBox.x + 200, "on a wide screen «Изменить…» stands to the right");
    await page.getByRole("button", { name: "Изменить: За что платим преподавателю" }).click();
    await page.getByRole("dialog").waitFor();
    probe = await page.evaluate(layoutProbe, '[role="dialog"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false], "the window");
    assert.deepEqual(errors.filter((text) => !NOISE.test(text)), []);
    await page.close();
  });
}
