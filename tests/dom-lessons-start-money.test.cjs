// ALGO-95 (screens) п.5.2 and п.5.3: the quiet yellow line of «Оплаты» (`lessonsStartOpen` of the summary) and the warning in «Вернуть деньги» (the same GET lessons-start).  The REAL page and window in a real DOM.
const assert = require("node:assert/strict");
const test = require("node:test");
const W = require("./helpers/lessons-start-world.cjs");
const X = require("./helpers/paydue-fixture.cjs");
const { launch, openPage } = require("./helpers/dom-page.cjs");

const ctx = W.setup(test);
const LIMIT = { timeout: 60_000 };
const { PLAIN: plain } = W;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const OPEN = (count = 5, groups) => ({ count, text: `Не указано начало занятий: ${count} групп. Суммы могут измениться`, groups: groups ?? Array.from({ length: count }, (_, i) => ({ id: `g${i + 1}`, name: `Группа ${i + 1}` })) });
const pageServer = (open) => (r) => {
  if (r.path === "/auth/org/payments/summary") return { json: { ...X.SUMMARY, ...(open === undefined ? {} : { lessonsStartOpen: open }) } };
  if (r.path === "/auth/org/payments/status") return { json: X.statusPage(r.query) };
  if (r.path === "/auth/org/groups") return { json: [{ id: "g1", name: "Математика 7", teacher_id: "t1" }] };
  return null;
};
const payments = async (open, { name = "payments", user = W.OWNER, width = 1280 } = {}) => {
  const run = await openPage(ctx.browser, "paydue.entry.tsx", pageServer(open), { width, height: width === 375 ? 812 : 900 });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), [name, user, {}]);
  await run.page.waitForSelector(width === 375 ? '[data-testid="payments-position-compact"]' : '[data-testid="payments-position"]');
  return run;
};

for (const width of [1280, 375]) {
  test(`п.5.2 (${width}): «Оплаты» - the sentence of the server over the list, three groups as links to their schedule, «и ещё 2» for the rest`, LIMIT, async () => {
    const run = await payments(OPEN(5), { width });
    await run.page.waitForSelector('[data-testid="lessons-start-open"]');
    assert.equal(plain(await run.page.locator('[data-testid="lessons-start-open-text"]').innerText()), "Не указано начало занятий: 5 групп. Суммы могут измениться");
    const links = await run.page.locator('[data-testid="lessons-start-open-group"]').evaluateAll((a) => a.map((x) => [x.textContent, x.getAttribute("href")]));
    assert.deepEqual(links, [["Группа 1", "/owner/groups/g1?tab=schedule"], ["Группа 2", "/owner/groups/g2?tab=schedule"], ["Группа 3", "/owner/groups/g3?tab=schedule"]]);
    assert.equal(plain(await run.page.locator('[data-testid="lessons-start-open-more"]').innerText()), "и ещё 2");
    assert.equal(await run.page.locator('[data-testid="lessons-start-open"]').count(), 1, "one line, on a phone too");
    await run.page.close();
  });
}

test("п.5.2: three groups or fewer - no «и ещё»; an administrator with the right gets the links of his own workspace", LIMIT, async () => {
  const run = await payments(OPEN(2), { name: "paymentsAdmin", user: W.ADMIN_MONEY });
  await run.page.waitForSelector('[data-testid="lessons-start-open"]');
  assert.equal(await run.page.locator('[data-testid="lessons-start-open-more"]').count(), 0);
  assert.equal(await run.page.locator('[data-testid="lessons-start-open-group"]').first().getAttribute("href"), "/admin/groups/g1?tab=schedule");
  await run.page.close();
});

test("п.5.2: no field, count 0, a field of another shape, a sentence missing - nothing is drawn", LIMIT, async () => {
  for (const open of [undefined, null, { count: 0, text: "x", groups: [] }, { count: "3", text: "x", groups: [] }, { count: 2, text: "", groups: [] }, "x"]) {
    const run = await payments(open);
    await sleep(300);
    assert.equal(await run.page.locator('[data-testid="lessons-start-open"]').count(), 0, JSON.stringify(open));
    await run.page.close();
  }
});

test("п.5.2: groups that cannot be read are dropped, the sentence of the server stays", LIMIT, async () => {
  const run = await payments({ count: 2, text: "Не указано начало занятий: 2 группы", groups: [{ id: "g1" }, null, { id: "g2", name: "Алгебра 8" }] });
  await run.page.waitForSelector('[data-testid="lessons-start-open"]');
  assert.deepEqual(await run.page.locator('[data-testid="lessons-start-open-group"]').allInnerTexts(), ["Алгебра 8"]);
  await run.page.close();
});

// ───────────────────────── п.5.3
const ROW = { membership_id: "m1", student_id: "st1", student_name: "Иванов Иван", group_id: "g1", group_name: "7-А Алгебра", is_primary: true, is_active: true, status: "ok", debt: 0, advance: 344000, refundable: 344000 };
const refund = async (start, { user = W.OWNER, width = 1280 } = {}) => {
  const run = await openPage(ctx.browser, "money-v.entry.tsx", (r) => (W.isRead(r) ? (typeof start === "function" ? start(r) : { json: start }) : null), { width, height: width === 375 ? 812 : 900 });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["refund", user, { row: ROW }]);
  await run.page.waitForSelector('[data-testid="refund-refundable"]');
  return run;
};
for (const width of [1280, 375]) {
  test(`п.5.3 (${width}): «Вернуть деньги» of a group with an open question - the warning and «Ответить» (the schedule of the group); the refund itself is open at once`, LIMIT, async () => {
    const run = await refund(W.startAnswer(), { width });
    await run.page.waitForSelector('[data-testid="lessons-start-refund-warning"]');
    assert.equal(plain(await run.page.locator('[data-testid="lessons-start-refund-warning"]').innerText()), "Начало занятий группы не указано: сумма к возврату может измениться Ответить");
    assert.equal(await run.page.locator('[data-testid="lessons-start-refund-link"]').getAttribute("href"), "/owner/groups/g1?tab=schedule");
    assert.equal(await run.page.locator("#refund-amount").isEnabled(), true);
    await run.page.close();
  });
}

test("п.5.3: no question, an answer without the right to edit, a server without the route, a failed read - no line, no error, the refund goes on", LIMIT, async () => {
  for (const [name, start] of [["answered", W.answered()], ["archived group (the server: no question, no right to edit)", W.answered({ canEdit: false, question: null })], ["no right", W.startAnswer({ canEdit: false })], ["404", () => ({ status: 404, json: { detail: "Not Found" } })], ["503", () => W.B503], ["no schedule", { date: null }]]) {
    const run = await refund(start, { user: name === "no right" ? W.ADMIN_NO_MONEY : W.OWNER });
    await sleep(500);
    assert.equal(await run.page.locator('[data-testid="lessons-start-refund-warning"]').count(), 0, name);
    assert.equal(await run.page.locator("#refund-amount").isEnabled(), true, `${name}: the refund is not held back`);
    assert.deepEqual(run.errors.filter((e) => !/40[45]|503/.test(e)), [], name);
    await run.page.close();
  }
});

test("п.5.3: a slow read does not hold the window - the sum and the form are there at once, the line comes when the answer does", LIMIT, async () => {
  const run = await refund(async () => { await sleep(1200); return { json: W.startAnswer() }; });
  assert.equal(await run.page.locator('[data-testid="lessons-start-refund-warning"]').count(), 0, "not yet");
  assert.equal(await run.page.locator("#refund-amount").isEnabled(), true);
  await run.page.waitForSelector('[data-testid="lessons-start-refund-warning"]');
  await run.page.close();
});
