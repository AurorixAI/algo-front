// Spec 86 п.8, п.9, п.10, п.11: the small rules of the windows of money, each as a person meets it.
//  п.8  - no line «Кнопка включится, когда…» / «Заполните остаток» / «Считаем…» over a shut button when the words of the failure or of the refusal already stand in the block (one message once);
//  п.9  - «Простить»: a failed calculation of the pay of the teacher says «Не удалось посчитать зарплату преподавателя; простить можно»;
//  п.10 - the list of debts of a price is kept for the sum and the day, NOT for the reason: after a 409 with a fresh list a corrected reason does not bring the old list back;
//  п.11 - a make-up: 408, 429, 5xx and a cut line are failures of the CHECK («Повторить», the save waits), not a refusal about the lesson.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup, plain, OWNER } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const E = require("./helpers/enrol-v2.cjs");
const env = require("./helpers/money1-env.cjs");

const ctx = setup(test);
const wait = (p, ms) => p.waitForTimeout(ms);
// the REAL bodies of overload.py
const B503 = { status: 503, json: { detail: "Не сохранено, повторите", code: "db_timeout" } };
const REFUSAL = { status: 422, json: { detail: { code: "SOMETHING_ELSE", message: "Такой день сейчас поставить нельзя" } } };
const NO_RIGHT = { status: 403, json: { detail: { code: "ISSUED_NEEDS_MONEY_RIGHT", message: "Нужно право на деньги" } } };
const isDry = (r) => /dry_run/.test(r.query) || Boolean(r.body && r.body.dryRun === true);
const CAPTION = /Кнопка включится|Заполните остаток|Считаем…/;
async function mountMoney(name, server, { props = {}, width = 1280, user } = {}) {
  const run = await openPage(ctx.browser, "money-v.entry.tsx", server, { width, height: width === 375 ? 812 : 900 });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), [name, user, props]);
  return run;
}
const dialogText = async (page) => plain(await page.locator('[role="dialog"]').innerText());

// ── п.8 ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const PRICE_WINDOWS = [
  { name: "price of a group", mount: "groupPrice", ready: "#group-price-amount", route: (r) => r.method === "PUT" && r.path === "/auth/org/groups/g1/price", fill: (p) => p.fill("#group-price-amount", "450 000") },
  { name: "kind of lessons", mount: "groupLessonType", ready: "#group-lesson-type-from", route: (r) => r.method === "PUT" && r.path === "/auth/org/groups/g1/lesson-type",
    fill: async (p) => { await p.fill("#group-lesson-type-from", "20.11.2026"); await p.keyboard.press("Tab"); await p.getByRole("combobox").click(); await p.getByRole("option", { name: "Парный" }).click(); await p.locator('[data-testid="lesson-type-current"]').click(); } },
];
const TYPES = { current: "group", history: [{ valid_from: "2026-09-01", lesson_type: "group", created_by_name: "Админ" }] };
for (const win of PRICE_WINDOWS) {
  for (const [label, answer] of [["503", B503], ["a refusal in words (422)", REFUSAL]]) {
    test(`spec 86 п.8 ${win.name}: the probe fails (${label}) - the words stand in the block, the caption «Кнопка включится…» does not`, async () => {
      const { page } = await mountMoney(win.mount, (r) => (win.mount === "groupLessonType" && r.method === "GET" && /lesson-types/.test(r.path) ? { json: TYPES } : win.route(r) && isDry(r) ? answer : null));
      await page.waitForSelector(win.ready);
      await win.fill(page);
      await wait(page, 1100);
      const text = await dialogText(page);
      assert.match(text, /Не удалось посчитать|Не удалось проверить|Такой день сейчас поставить нельзя/, "the words of the failure stand");
      assert.doesNotMatch(text, CAPTION);
      await page.close();
    });
  }
}

const ROW_OPENING = { id: "o1", paid_until: null, debt_amount: 250000, debt_on: "2026-09-01" };
for (const [label, answer] of [["a failed probe (503)", B503], ["no right to money (403)", NO_RIGHT]]) {
  test(`spec 86 п.8 opening balance: ${label} - no «Заполните остаток» over the shut button`, async () => {
    const GET = "/auth/org/memberships/m1/opening-balance";
    const { page } = await mountMoney("openingLive", (r) => (r.method === "GET" && r.path === GET ? { json: { ...ROW_OPENING, note: "x" } } : r.method === "PUT" && r.path === GET && isDry(r) ? answer : null), { props: { opening: ROW_OPENING, hasPayments: true } });
    await page.waitForSelector("#opening-form");
    await page.waitForFunction(() => document.querySelector("#opening-why")?.textContent !== "Загружаем остаток…");
    await page.fill("#opening-debt", "100 000");
    await wait(page, 1100);
    assert.equal(await page.locator('[data-testid="opening-save"]').isDisabled(), true);
    assert.doesNotMatch(await dialogText(page), CAPTION);
    await page.close();
  });
}

test("spec 86 п.8 decision on an excuse: a failed probe (503) and a refusal (422) - no «Считаем…» over the shut button, the words of the block stand", async () => {
  const target = { items: [{ id: "e1", status: "pending", studentName: "Иванов Иван", groupName: "7-А Алгебра", lessonDate: "2026-11-05", reason: "болел", createdBy: null }], decision: "confirmed", noteMode: "none" };
  for (const answer of [B503, REFUSAL]) {
    const run = await openPage(ctx.browser, "money.entry.tsx", (r) => (r.method === "POST" && /attendance\/excuses\/e1\/review$/.test(r.path) && isDry(r) ? answer : null), { width: 1280, height: 900 });
    await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["excuse", OWNER, { target }]);
    await run.page.waitForSelector('[data-testid="money-effects"][data-state="failed"]');
    await wait(run.page, 300);
    assert.equal(await run.page.locator('[data-testid="excuse-decision-submit"]').isDisabled(), true);
    assert.doesNotMatch(await dialogText(run.page), /Считаем/);
    await run.page.close();
  }
});

for (const [label, user, props, who] of [["a transfer into a group from the card of a student", OWNER, { moneyAvailable: true, mode: "transfer", currentGroupId: "g7", currentGroupName: "Алгебра 7", excludeGroupIds: ["g7"] }, null], ["a transfer from the panel of a group", E.OWNER, {}, "Саид"]]) {
  test(`spec 86 п.8 ${label}: the probe of the transfer fails (503) - the words stand in the block, no «Кнопка включится, когда будет посчитано…»`, async () => {
    const server = (r) => (dry(r) && /mode=transfer/.test(r.query) ? B503 : E.server()(r));
    let run;
    if (who) {
      run = await E.openDrawer(ctx, server, { today: E.TODAY, user, props });
      await E.search(run.page, who);
      await E.pick(run.page, who);
    } else {
      run = await openPage(ctx.browser, "enrol-v2.entry.tsx", server, { width: 1280, height: 900, today: E.TODAY });
      await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["card", user, props]);
      await run.page.waitForSelector('[data-testid="assign-group-card"]');
      await run.page.locator('[data-testid="assign-group-card"][data-group="g2"]').first().click();
    }
    await wait(run.page, 1500);
    const text = plain(await run.page.locator("body").innerText());
    assert.match(text, /Не удалось посчитать/, "the failure is said");
    assert.doesNotMatch(text, /Кнопка включится/);
    await run.page.close();
  });
}
function dry(r) { return /dry_run=true/.test(r.query) && r.method === "POST"; }

// ── п.9 ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("spec 86 п.9 «Простить»: the calculation of the pay of the teacher failed - «Не удалось посчитать зарплату преподавателя; простить можно» (no «Без этого подтвердить нельзя»); a refusal says the server's words", () => {
  const { ForgivenessLine } = env.component("payments/forgiveness-line.tsx");
  const render = (error) => env.textOf(env.html(env.React.createElement(ForgivenessLine, { preview: { status: "failed", error }, onRetry() {} })));
  const transient = render(Object.assign(new Error("Не сохранено, повторите"), { status: 503, code: "db_timeout" }));
  assert.match(transient, /^Не удалось посчитать зарплату преподавателя; простить можно/);
  assert.doesNotMatch(transient, /Без этого подтвердить нельзя|Не сохранено/);
  assert.match(transient, /Повторить/);
  const cut = render(Object.assign(new Error("Failed to fetch"), { status: 0 }));
  assert.match(cut, /^Не удалось посчитать зарплату преподавателя; простить можно/);
  const refused = render(Object.assign(new Error("Расчёт зарплаты сейчас закрыт"), { status: 422, code: "X" }));
  assert.match(refused, /^Расчёт зарплаты сейчас закрыт/);
  assert.doesNotMatch(refused, /Повторить/);
});

// ── п.10 ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("spec 86 п.10 individual price: a 409 «список изменился» brings the fresh list; a corrected REASON keeps it (the old list does not come back) and the next press carries the fresh one", async () => {
  const R = (r) => r.method === "PUT" && /price-override/.test(r.path);
  const issued = (n) => ({ title: `Появится долг ${n} сум: деньги уже возвращены`, lines: [{ membershipId: "m1", outflowId: "r1", studentId: "st1", kind: "refund", kindText: "возврат", date: "2026-11-20", amount: 100000, debt: n, name: "Иванов Иван" }], debts: [{ membershipId: "m1", debt: n }], total: n, students: 1, text: "x" });
  const ok = { json: { dry_run: true, impact: { students_following: 1, students_with_override: 0, stale_payroll_sheets: 2, stale_sheets: [], warnings: [], correction: null, money: null }, issued: issued(55000), row: null } };
  let writes = 0;
  const { page, calls } = await mountMoney("assignOverride", (r) => (!R(r) ? null : isDry(r) ? ok : (writes += 1, writes === 1 ? { status: 409, json: { detail: { code: "ISSUED_DEBTS_CHANGED", message: "Список долгов изменился — проверьте ещё раз", issued: issued(90000) } } } : { json: { dry_run: false, row: null, impact: null, history: [] } })));
  await page.fill("#membership-price-amount", "360 000");
  await page.fill("#membership-price-reason", "по договорённости");
  await wait(page, 900);
  const seen = async () => (await dialogText(page)).match(/Появится долг \d+\s?\d* сум/)?.[0].replace(/\s/g, "");
  assert.equal(await seen(), "Появитсядолг55000сум");
  await page.locator('button[form="membership-price-form"]').click();
  await wait(page, 500);
  assert.equal(await seen(), "Появитсядолг90000сум", "the fresh list after the 409");
  await page.fill("#membership-price-reason", "по договорённости с мамой");
  await wait(page, 900);
  assert.equal(await seen(), "Появитсядолг90000сум", "a corrected reason does not bring the old list back");
  await page.locator('button[form="membership-price-form"]').click();
  await wait(page, 400);
  const sent = calls.filter((c) => R(c) && !isDry(c)).map((c) => c.body.confirmDebts);
  assert.deepEqual(sent, [[{ membershipId: "m1", debt: 55000 }], [{ membershipId: "m1", debt: 90000 }]], "the first press carried the list seen, the second - the fresh one the person saw");
  await page.close();
});

// ── п.11 ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const CAND = { items: [{ lessonId: "mon", lessonDate: "2026-11-23", startTime: "15:00", endTime: "16:00", label: "пн 23.11, 15:00–16:00", reason: null }], emptyReason: null };
const OCC = (r) => r.method === "POST" && r.path === "/auth/org/schedule/occurrences";
async function openMakeup(probe) {
  const run = await openPage(ctx.browser, "ledger-freeze.entry.tsx", (r) => (r.method === "GET" && /\/makeup-candidates$/.test(r.path) ? { json: CAND } : OCC(r) ? (isDry(r) ? probe(r) : { json: { id: "new1", groupId: "g1", lessonDate: "2026-11-27", startTime: "15:00", endTime: "16:00", issued: null } }) : null), { width: 1280, height: 900 });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["addLesson", OWNER, { role: "manager" }]);
  await run.page.getByRole("button", { name: /Разовое занятие/ }).click();
  await run.page.waitForFunction(() => document.querySelector('[data-testid="weekly-add-purpose-makeup"]')?.getAttribute("aria-disabled") !== "true");
  await run.page.getByTestId("weekly-add-purpose-makeup").click();
  await run.page.getByTestId("weekly-add-makeup-target").click();
  await run.page.getByRole("option").first().click();
  return run;
}
const footerLast = (page) => page.locator('[data-modal-part="footer"] button').last();
for (const [label, answer] of [["408", { status: 408, json: { detail: "Время вышло" } }], ["429", { status: 429, json: { detail: "Слишком много запросов. Подождите минуту", code: "rate_limited" } }], ["500", { status: 500, json: { detail: "Internal" } }], ["503 (the real body)", B503], ["a cut line", { abort: true }]]) {
  test(`spec 86 п.11 make-up: the check answers ${label} - it is a failure of the CHECK: «Повторить», the save waits, nothing is written; after the retry the save opens`, async () => {
    let broken = true;
    const run = await openMakeup((r) => (broken ? answer : { json: { id: "new1", groupId: "g1", lessonDate: "2026-11-27", startTime: "15:00", endTime: "16:00", issued: null } }));
    await run.page.waitForSelector('[data-testid="money-effects-retry"]');
    assert.equal(await footerLast(run.page).isDisabled(), true, "the save waits for the check");
    await run.page.keyboard.press("Enter");
    await wait(run.page, 250);
    assert.equal(run.calls.filter((c) => OCC(c) && !isDry(c)).length, 0, "nothing is written");
    broken = false;
    await run.page.click('[data-testid="money-effects-retry"]');
    await run.page.waitForFunction(() => document.querySelector('[data-modal-part="footer"] button:last-child:not([disabled])'));
    await run.page.close();
  });
}
test("spec 86 п.11 make-up: a refusal about the lesson (422 with words) is NOT a failure of the check - no «Повторить», the save is told by its own words", async () => {
  const run = await openMakeup(() => ({ status: 422, json: { detail: { code: "CENTRE_CANCELLED_AHEAD", message: "В этот день у центра выходной" } } }));
  await wait(run.page, 1000);
  assert.equal(await run.page.locator('[data-testid="money-effects-retry"]').count(), 0);
  await run.page.close();
});
