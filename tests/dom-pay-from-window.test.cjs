// ALGO-101 (screens): «Исправить „Оплату с“» - the line under the price of a group in the card of a student and its window.  The REAL block «Оплаты по группам», the REAL window (the same one as «Начало занятий»)
// in a real DOM; the server answers by the contract ALGO100_101_SPEC.md, раздел 2.  The states are the frames 1-7 of the mock-up artifacts/design-pay-from; the shots are taken by tests/dom/pay-from-shots.cjs.
const assert = require("node:assert/strict");
const test = require("node:test");
const W = require("./helpers/pay-from-world.cjs");

const ctx = W.setup(test);
const LIMIT = { timeout: 60_000 };
const { PLAIN: plain } = W;
const SAVE = '[data-testid="pay-from-save"]';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const UNKNOWN = "Не удалось узнать, записалось ли";
const FORGIVEN = "Долг по этой группе прощён. «Оплату с» уже не изменить";
const WAS_WARNING = "В сумму войдут уроки: ср 13.01, пт 15.01. Ученик был на уроках пн 11.01, ср 13.01 — на 2 уроках до 18.01 стоит «был», они бесплатные. Их можно будет отметить.";

const ISSUED = (debt = 123000) => ({ title: `Появится долг ${debt} сум`, total: debt, students: 1, text: "долг", now: debt, later: null, laterFrom: null, lines: [{ membershipId: "m-g1", sourceMembershipId: "m-g1", outflowId: "o1", studentId: "st1", kind: "refund", kindText: "возврат", reasonText: "Возврат 431 000 сум уже выдан, по новому расчёту положено вернуть 308 000 сум", date: "2027-01-19", amount: 431000, debt, name: "Каримова Лола", groupName: "Математика 7А", now: debt, later: null, laterFrom: null, periodText: null }], debts: [{ membershipId: "m-g1", debt }] });

/** The world of the card: `rows` is what `GET memberships` says; the write changes the day of the row it was sent to (unless `write` answers otherwise). */
function world({ rows = [W.row()], probe = (b) => ({ json: W.probeAnswer({ date: b.date }) }), write = null, onRows = null } = {}) {
  const state = { rows: rows.map((r) => ({ ...r })) };
  const answer = (r) => {
    if (W.isRows(r)) return onRows ? onRows(state, r) : { json: state.rows };
    if (W.isProbe(r)) return probe(r.body, r);
    if (W.isWrite(r)) {
      if (write) return write(r.body, r, state);
      const id = r.path.split("/").at(-2);
      const target = state.rows.find((row) => row.membership_id === id);
      if (target) target.payFrom = { ...target.payFrom, date: r.body.date, setText: "исправил Валиев Р., 20.01" };
      return { json: W.probeAnswer({ dryRun: false, date: r.body.date }) };
    }
    return null;
  };
  return { state, answer };
}
const open = async (w, over = {}) => {
  const run = await W.mount(ctx, w.answer, { width: over.width ?? 1280, user: over.user ?? W.OWNER, props: over.props, fakeClock: over.fakeClock });
  await run.page.waitForSelector('[data-testid="membership-pay-from"], [data-testid="membership-price"]');
  return run;
};
const openWindow = async (run, at = 0) => {
  await run.page.locator('[data-testid="membership-pay-from-edit"]').nth(at).click();
  await run.page.getByRole("dialog", { name: "Исправить «Оплату с»" }).waitFor();
};
const probes = (run) => run.calls.filter(W.isProbe);
const writes = (run) => run.calls.filter(W.isWrite);
const rowReads = (run) => run.calls.filter(W.isRows);
const logOf = (run) => run.page.evaluate(() => window.__log.slice());
const dialogText = async (run) => plain(await run.page.locator('[aria-modal="true"]').innerText());
const typeDate = async (run, text) => { await run.page.fill("#pay-from-date", text); await run.page.keyboard.press("Tab"); };
const until = (run, fn, arg) => run.page.waitForFunction(fn, arg, { timeout: 8000 });
const ready = (run) => until(run, () => { const b = document.querySelector('[data-testid="pay-from-save"]'); return b && !b.disabled; });
const lineText = async (run, at = 0) => plain(await run.page.locator('[data-testid="membership-pay-from"]').nth(at).innerText());
/** waits (to 10 s) for a state of the node side - the calls the page made - and fails with its name when it does not come */
const waitFor = async (fn) => { for (let i = 0; i < 100; i += 1) { if (fn()) return; await sleep(100); } assert.fail(`the state did not come: ${fn}`); };
const noScroll = (run) => run.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

// ───────────────────────────────────────────────────────────────────────── the line (frames 1, 6, 7)
test("кадр 1/7: the line «Оплата с 18.01.2027 · Изменить · исправил Валиев Р., 20.01» stands under the price; the date is the server's day, the words are the server's", LIMIT, async () => {
  const run = await open(world({ rows: [W.row({ payFrom: W.payFrom({ date: "2027-01-13", setText: "исправил Валиев Р., 20.01" }) })] }));
  assert.equal(await lineText(run), "Оплата с 13.01.2027 Изменить исправил Валиев Р., 20.01");
  const order = await run.page.evaluate(() => { const price = document.querySelector('[data-testid="membership-price"]'); const line = document.querySelector('[data-testid="membership-pay-from"]'); return Boolean(price.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING); });
  assert.equal(order, true, "under the price");
  assert.deepEqual(run.calls.filter((c) => W.isPayFrom(c)), [], "nothing is asked until the window is opened");
  await run.page.close();
});

test("кадр 6: the day was set by a transfer (`canEdit: false`, `sourceText`): the line says whence, there is no «Изменить» and no window", LIMIT, async () => {
  const run = await open(world({ rows: [W.row({ payFrom: W.payFrom({ date: "2027-01-15", canEdit: false, sourceText: "перевод из «Математика 6Б»" }) })] }));
  assert.equal(await lineText(run), "Оплата с 15.01.2027 перевод из «Математика 6Б»");
  assert.equal(await run.page.locator('[data-testid="membership-pay-from-edit"]').count(), 0);
  assert.equal(await run.page.getByRole("button", { name: "Изменить" }).count(), 0);
  await run.page.close();
});

test("п.5: a role without the right - no `payFrom` in the row: no line, no button, no window, no request of it (an administrator without money, a teacher)", LIMIT, async () => {
  const run = await open(world({ rows: [W.row({ payFrom: undefined })] }), { user: W.ADMIN_NO_MONEY });
  assert.equal(await run.page.locator('[data-testid="membership-pay-from"]').count(), 0);
  assert.equal(await run.page.getByText("Оплата с").count(), 0);
  assert.deepEqual(run.calls.filter((c) => W.isPayFrom(c)), []);
  await run.page.close();
  const teacher = await W.mount(ctx, world().answer, { user: W.TEACHER, props: { isTeacher: true } });
  await sleep(500);
  assert.equal(await teacher.page.locator('[data-testid="membership-pay-from"]').count(), 0);
  assert.deepEqual(teacher.calls, [], "a teacher asks for nothing");
  await teacher.page.close();
});

test("a field that is not what the contract says (no day, a wrong day) draws nothing and invents nothing", LIMIT, async () => {
  for (const bad of [{ date: null, canEdit: true }, { date: "18.01.2027", canEdit: true }, "text", []]) {
    const run = await open(world({ rows: [W.row({ payFrom: bad })] }));
    assert.equal(await run.page.locator('[data-testid="membership-pay-from"]').count(), 0, JSON.stringify(bad));
    await run.page.close();
  }
});

// ───────────────────────────────────────────────────────────────────────── the window (frames 2, 3)
test("кадр 2: «Изменить» opens «Исправить «Оплату с»» - «Имя · «Группа»», the field holds the day it is now, the button is shut with its reason, nothing is asked yet", LIMIT, async () => {
  const run = await open(world());
  await openWindow(run);
  const dialog = await dialogText(run);
  assert.ok(dialog.startsWith("Исправить «Оплату с»"), dialog);
  assert.ok(dialog.includes("Каримова Лола · «Математика 7А»"));
  assert.equal(await run.page.inputValue("#pay-from-date"), "18.01.2027");
  assert.equal(await run.page.locator('label[for="pay-from-date"]').innerText(), "Оплата с");
  assert.equal(await run.page.locator(SAVE).isDisabled(), true);
  assert.ok(dialog.includes("«Оплата с» не изменилась"));
  assert.deepEqual(probes(run), []);
  await run.page.close();
});

test("кадр 2: a day typed - ONE probe {date, expected} WITHOUT an answer; the words of the server stand (the lessons, the sums «было → станет»); «Сохранить» opens; the write carries the same; the message of the server stands at once, the row and the summary are read again, the line shows the new day", LIMIT, async () => {
  const w = world();
  const run = await open(w);
  await openWindow(run);
  await typeDate(run, "13.01.2027");
  await ready(run);
  assert.deepEqual(probes(run).map((c) => c.body), [{ date: "2027-01-13", expected: "2027-01-18" }]);
  assert.ok(Object.keys(probes(run)[0].body).every((k) => ["date", "expected"].includes(k)), "no `answer` here");
  assert.equal(plain(await run.page.locator('[data-testid="pay-from-dates"]').innerText()), "В сумму войдут уроки: ср 13.01, пт 15.01. Их можно будет отметить.");
  assert.equal(plain(await run.page.locator('[data-testid="pay-from-money"]').innerText()), "Что изменится Сумма за январь: Каримова Лола 369 000 → 492 000");
  const reads = rowReads(run).length;
  await run.page.locator(SAVE).click();
  await run.page.getByText("Оплата с 13.01. Сумма за январь — 492 000").waitFor({ timeout: 8000 });
  await until(run, () => !document.querySelector('[role="dialog"]'));   // the window is closed
  assert.deepEqual(writes(run).map((c) => c.body), [{ date: "2027-01-13", expected: "2027-01-18" }]);
  await until(run, () => document.querySelector('[data-testid="membership-pay-from-date"]')?.textContent === "13.01.2027");
  assert.equal(rowReads(run).length - reads, 1, "the row is read again once");
  assert.equal((await logOf(run)).filter((x) => x === "summary").length >= 1, true, "the summary of the money is read again");
  assert.equal(await lineText(run), "Оплата с 13.01.2027 Изменить исправил Валиев Р., 20.01");
  await run.page.close();
});

test("кадр 3: the other way (stood 11.01, he began 18.01): the words and the sums of the server «554 000 → 369 000»; the typed day goes to the server as it is", LIMIT, async () => {
  const w = world({ rows: [W.row({ payFrom: W.payFrom({ date: "2027-01-11" }) })], probe: (b) => ({ json: W.probeAnswer({ date: b.date, datesText: "Из суммы уйдут уроки: пн 11.01, ср 13.01, пт 15.01", money: [{ title: "Сумма за январь:", rows: [{ label: "Каримова Лола", was: 554000, will: 369000 }], notes: [] }] }) }) });
  const run = await open(w);
  await openWindow(run);
  await typeDate(run, "18.01.2027");
  await ready(run);
  assert.equal(plain(await run.page.locator('[data-testid="pay-from-dates"]').innerText()), "Из суммы уйдут уроки: пн 11.01, ср 13.01, пт 15.01");
  assert.equal(plain(await run.page.locator('[data-testid="pay-from-money"]').innerText()), "Что изменится Сумма за январь: Каримова Лола 554 000 → 369 000");
  await run.page.close();
});

test("a day the server moved (earlier than the books): the field takes it, `limitText` stands, ONE probe for the typed day, the write carries the taken day", LIMIT, async () => {
  const w = world({ probe: (b) => ({ json: W.probeAnswer({ date: "2027-01-05", limitText: "Раньше 05.01 не нужно: с этого дня центр ведёт учёт оплат" }) }) });
  const run = await open(w);
  await openWindow(run);
  await typeDate(run, "01.01.2027");
  await until(run, () => document.querySelector('[data-testid="pay-from-limit"]'));
  assert.equal(plain(await run.page.locator('[data-testid="pay-from-limit"]').innerText()), "Раньше 05.01 не нужно: с этого дня центр ведёт учёт оплат");
  assert.equal(await run.page.inputValue("#pay-from-date"), "05.01.2027");
  await ready(run);
  await sleep(900);
  assert.equal(probes(run).length, 1);
  await run.page.locator(SAVE).click();
  await until(run, () => !document.querySelector('[role="dialog"]'));
  assert.equal(writes(run)[0].body.date, "2027-01-05");
  await run.page.close();
});

// ───────────────────────────────────────────────────────────────────────── money handed out (frame 4)
test("кадр 4: money already handed out - the block of the debt stands under the sums, the button names it, the write carries the list the person saw", LIMIT, async () => {
  const w = world({ probe: (b) => ({ json: W.probeAnswer({ date: b.date, issued: ISSUED() }) }) });
  const run = await open(w);
  await openWindow(run);
  await typeDate(run, "13.01.2027");
  await until(run, () => document.querySelector('[data-testid="issued-debt"]'));
  await ready(run);
  assert.equal(plain(await run.page.locator(SAVE).innerText()), "Сохранить и подтвердить долг");
  assert.equal(await run.page.locator('[data-testid="issued-debt-student"]').count(), 0, "the header names the student - the block does not name him again");
  assert.match(await dialogText(run), /Появится долг 123000 сум/);
  await run.page.locator(SAVE).click();
  await until(run, () => !document.querySelector('[role="dialog"]'));
  assert.deepEqual(writes(run)[0].body.confirmDebts, [{ membershipId: "m-g1", debt: 123000 }]);
  await run.page.close();
});

// ───────────────────────────────────────────────────────────────────────── refusals (frame 5)
for (const [code, words, link, status] of [
  ["PAY_FROM_FORGIVEN", FORGIVEN, null, 409],
  ["PAY_FROM_SHEET", "Зарплата за январь закрыта. Сначала переоткройте её", { text: "Открыть ведомость", href: "/owner/payroll?month=2027-01" }, 409],
  ["PAY_FROM_TRANSFER", "Дату задал перевод из «Математика 6Б», здесь её менять нельзя", null, 409],
  ["PAY_FROM_RANGE", "Раньше 05.01 «Оплата с» быть не может", null, 409],
  ["PAY_FROM_LEFT", "Ученик уже ушёл из группы", null, 409],
  ["PAY_FROM_OPENING", "У ученика есть входящий остаток. Сначала измените его", null, 409],
  ["PAY_FROM_PRICE", "С этого дня у ученика начинается другая цена", null, 409],
  ["FORBIDDEN_OLD", "Дату старше 7 дней исправляет только владелец", null, 403],
]) {
  test(`кадр 5: the probe is refused (${code}, ${status}): the words of the server stand ALONE in the yellow plate, no sums, the button is shut${link ? ", the link for the owner" : ""}`, LIMIT, async () => {
    const w = world({ probe: () => (status === 403 ? { status: 403, json: { detail: { code, message: words } } } : W.conflict(code, words, link)) });
    const run = await open(w, { user: W.OWNER });
    await openWindow(run);
    await typeDate(run, "20.01.2027");
    await until(run, () => document.querySelector('[data-testid="pay-from-refusal"]'));
    assert.equal(plain(await run.page.locator('[data-testid="pay-from-refusal-text"]').innerText()), words);
    assert.equal(await run.page.locator('[data-testid="pay-from-money"]').count(), 0);
    assert.equal(await run.page.locator(SAVE).isDisabled(), true);
    assert.deepEqual(writes(run), []);
    assert.equal(await run.page.locator('[data-testid="pay-from-refusal-link"]').count(), link ? 1 : 0);
    await run.page.close();
    if (link) {
      const admin = await open(w, { user: W.ADMIN_MONEY });
      await openWindow(admin);
      await typeDate(admin, "20.01.2027");
      await until(admin, () => document.querySelector('[data-testid="pay-from-refusal"]'));
      assert.equal(await admin.page.locator('[data-testid="pay-from-refusal-link"]').count(), 0, "an administrator has no page of the payroll: no link");
      await admin.page.close();
    }
  });
}

test("a refusal of the WRITE (409 PAY_FROM_FORGIVEN at the moment of saving): the words stand at once in the window (nothing closes), the line is not changed, the sums are asked again", LIMIT, async () => {
  const w = world({ write: () => W.conflict("PAY_FROM_FORGIVEN", FORGIVEN) });
  const run = await open(w);
  await openWindow(run);
  await typeDate(run, "13.01.2027");
  await ready(run);
  await run.page.locator(SAVE).click();
  await until(run, () => document.querySelector('[data-testid="pay-from-refusal"]'));
  assert.equal(plain(await run.page.locator('[data-testid="pay-from-refusal-text"]').innerText()), FORGIVEN);
  assert.equal(await run.page.getByRole("dialog", { name: "Исправить «Оплату с»" }).count(), 1);
  assert.deepEqual(await logOf(run), []);
  assert.equal(await lineText(run), "Оплата с 18.01.2027 Изменить");
  await run.page.close();
});

test("кадр 5: the student was marked on lessons before the new day - NOT a refusal: the warning stands inside the words of the server (`datesText`), the sums are shown, «Сохранить» is open, the write goes", LIMIT, async () => {
  const w = world({ rows: [W.row({ payFrom: W.payFrom({ date: "2027-01-11" }) })], probe: (b) => ({ json: W.probeAnswer({ date: b.date, datesText: WAS_WARNING }) }) });
  const run = await open(w);
  await openWindow(run);
  await typeDate(run, "18.01.2027");
  await ready(run);
  assert.equal(plain(await run.page.locator('[data-testid="pay-from-dates"]').innerText()), WAS_WARNING);
  assert.equal(await run.page.locator('[data-testid="pay-from-refusal"]').count(), 0);
  await run.page.locator(SAVE).click();
  await until(run, () => !document.querySelector('[role="dialog"]'));
  assert.equal(writes(run).length, 1);
  await run.page.close();
});

test("the day is already the new one (the server answers 200 and writes nothing): an ordinary success - the window closes, the sentence of the server stands, the row is read again", LIMIT, async () => {
  const w = world({ write: (b, r, state) => { state.rows[0].payFrom = { ...state.rows[0].payFrom, date: b.date }; return { json: W.probeAnswer({ dryRun: false, date: b.date, savedText: "Оплата с 13.01 уже стоит" }) }; } });
  const run = await open(w);
  await openWindow(run);
  await typeDate(run, "13.01.2027");
  await ready(run);
  await run.page.locator(SAVE).click();
  await run.page.getByText("Оплата с 13.01 уже стоит").waitFor({ timeout: 8000 });
  await until(run, () => !document.querySelector('[role="dialog"]'));
  assert.equal(await lineText(run), "Оплата с 13.01.2027 Изменить");
  await run.page.close();
});

// ───────────────────────────────────────────────────────────────────────── the day changed meanwhile
for (const [where, mk] of [
  ["a probe", (ans) => world({ probe: () => W.conflict("PAY_FROM_CHANGED", "Дату уже изменили: теперь 14.01"), onRows: ans })],
  ["a write", (ans) => world({ write: () => W.conflict("PAY_FROM_CHANGED", "Дату уже изменили: теперь 14.01"), onRows: ans })],
]) {
  test(`${where}, 409 PAY_FROM_CHANGED: the words of the server stand, the row is read again (the new day), the window asks again for the typed day with the new \`expected\``, LIMIT, async () => {
    let reads = 0;
    const w = mk((state) => { reads += 1; if (reads > 1) state.rows[0].payFrom = { ...state.rows[0].payFrom, date: "2027-01-14" }; return { json: state.rows }; });
    let nProbe = 0;
    const base = w.answer;
    const run = await open({ ...w, answer: (r) => { if (W.isProbe(r) && where === "a write") { nProbe += 1; return { json: W.probeAnswer({ date: r.body.date }) }; } return base(r); } });
    await openWindow(run);
    await typeDate(run, "13.01.2027");
    if (where === "a write") { await ready(run); await run.page.locator(SAVE).click(); }
    await run.page.locator('[data-testid="pay-from-changed"]').waitFor({ timeout: 8000 });
    assert.equal(plain(await run.page.locator('[data-testid="pay-from-changed"]').innerText()), "Дату уже изменили: теперь 14.01");
    await until(run, () => document.querySelector('[data-testid="membership-pay-from-date"]')?.textContent === "14.01.2027");
    assert.equal(await run.page.getByRole("dialog", { name: "Исправить «Оплату с»" }).count(), 1, "the window does not close by itself");
    assert.ok(rowReads(run).length >= 2, "the row was read again");
    await waitFor(() => probes(run).at(-1)?.body.expected === "2027-01-14");   // the final state, not a pause
    assert.equal(probes(run).at(-1).body.expected, "2027-01-14", "asked again with the day the card has read now");
    assert.equal(probes(run).at(-1).body.date, "2027-01-13", "the typed day is kept");
    await run.page.close();
  });
}

// ───────────────────────────────────────────────────────────────────────── a failed probe, a write that did not answer
test("a probe that failed (503): «Повторить» stands, the button is shut with its reason; the retry is a new ask and opens the button", LIMIT, async () => {
  let n = 0;
  const w = world({ probe: (b) => { n += 1; return n === 1 ? W.B503 : { json: W.probeAnswer({ date: b.date }) }; } });
  const run = await open(w);
  await openWindow(run);
  await typeDate(run, "13.01.2027");
  await run.page.getByRole("button", { name: "Повторить" }).waitFor({ timeout: 8000 });
  assert.equal(await run.page.locator(SAVE).isDisabled(), true);
  await run.page.getByRole("button", { name: "Повторить" }).click();
  await until(run, () => document.querySelector('[data-testid="pay-from-money"]'));
  await ready(run);
  assert.equal(probes(run).length, 2);
  assert.deepEqual(writes(run), []);
  await run.page.close();
});

test("a probe that never answers fails by the common limit of the wait (10 s) on the clock of the page: «Повторить» stands, the button is shut", LIMIT, async () => {
  // not «the first request»: a request the limit cut off may never reach the stand, and the count would hang the second one
  let silent = true;
  const w = world({ probe: (b) => (silent ? new Promise(() => {}) : { json: W.probeAnswer({ date: b.date }) }) });
  const run = await open(w, { fakeClock: true });
  await openWindow(run);
  await typeDate(run, "13.01.2027");
  await run.page.waitForSelector('[data-testid="money-effects-skeleton"]');
  assert.equal(await run.page.locator(SAVE).isDisabled(), true);
  await run.page.clock.runFor(10_500);
  await run.page.getByRole("button", { name: "Повторить" }).waitFor({ timeout: 8000 });
  assert.equal(await run.page.locator(SAVE).isDisabled(), true);
  silent = false;
  await run.page.getByRole("button", { name: "Повторить" }).click();
  await ready(run);
  assert.deepEqual(writes(run), []);
  await run.page.close();
});

test("the write did not answer (503): the row is read back; it holds the day that was sent - «Сохранено» is said, the window closes, no second write", LIMIT, async () => {
  const w = world({ write: (b, r, state) => { state.rows[0].payFrom = { ...state.rows[0].payFrom, date: b.date }; return W.B503; } });
  const run = await open(w);
  await openWindow(run);
  await typeDate(run, "13.01.2027");
  await ready(run);
  await run.page.locator(SAVE).click();
  await run.page.getByText("Сохранено", { exact: true }).waitFor({ timeout: 8000 });
  await until(run, () => !document.querySelector('[role="dialog"]'));
  assert.equal(writes(run).length, 1);
  assert.equal(await lineText(run), "Оплата с 13.01.2027 Изменить");
  await run.page.close();
});

// was -> now -> why: the row read back WORKED and holds the OLD day = the write did not happen: «Не сохранилось. Повторите», the button is open (it used to be «Не удалось узнать» and shut: a dead end);
// «Не удалось узнать, записалось ли» + «Повторить» stays only when the READ itself failed
test("the write did not answer and the row read back is the OLD day: «Не сохранилось. Повторите», «Сохранить» is open, the second press writes", LIMIT, async () => {
  let n = 0;
  const w = world({ write: (b, r, state) => { n += 1; if (n === 1) return W.B503; state.rows[0].payFrom = { ...state.rows[0].payFrom, date: b.date }; return { json: W.probeAnswer({ dryRun: false, date: b.date }) }; } });
  const run = await open(w);
  await openWindow(run);
  await typeDate(run, "13.01.2027");
  await ready(run);
  await run.page.locator(SAVE).click();
  await run.page.locator('[data-testid="pay-from-error"]').waitFor({ timeout: 8000 });
  const text = await dialogText(run);
  assert.ok(text.includes("Не сохранилось. Повторите"), text);
  assert.equal(text.includes(UNKNOWN), false);
  assert.equal(await run.page.locator(SAVE).isDisabled(), false);
  await run.page.locator(SAVE).click();
  await until(run, () => !document.querySelector('[role="dialog"]'));
  assert.equal(writes(run).length, 2);
  await run.page.close();
});

test("the write did not answer and the row CANNOT be read back: «Не удалось узнать, записалось ли» + «Повторить» at once, «Сохранить» shut; «Повторить» reads again, no second write", LIMIT, async () => {
  let count = 0;
  const w = world({ write: () => W.B503, onRows: (state) => { count += 1; if (count === 1) return { json: state.rows }; if (count === 2) return new Promise((resolve) => setTimeout(() => resolve(W.B503), 500)); state.rows[0].payFrom = { ...state.rows[0].payFrom, date: "2027-01-13" }; return { json: state.rows }; } });
  const run = await open(w);
  await openWindow(run);
  await typeDate(run, "13.01.2027");
  await ready(run);
  await run.page.locator(SAVE).click();
  // the strip lives in two phases: «Проверяем, записалось ли…» while the row is read back (held for half a second here: a slow machine used to meet it by chance), then «Не удалось узнать»; «Сохранить» is shut in BOTH
  await run.page.locator('[data-testid="pay-from-unknown"]').waitFor({ timeout: 8000 });
  assert.ok((await dialogText(run)).includes("Проверяем, записалось ли"));
  assert.equal(await run.page.locator(SAVE).isDisabled(), true, "shut while the row is read back");
  await run.page.locator('[data-testid="pay-from-recheck"]').waitFor({ timeout: 8000 });
  assert.ok((await dialogText(run)).includes(UNKNOWN));
  assert.equal(await run.page.locator(SAVE).isDisabled(), true);
  await run.page.locator('[data-testid="pay-from-recheck"]').click();
  await until(run, () => !document.querySelector('[role="dialog"]'));
  assert.equal(writes(run).length, 1, "no second write");
  await run.page.close();
});

// ───────────────────────────────────────────────────────────────────────── two groups: the one that was pressed
test("two groups of one student: «Изменить» of the second group changes the second one - the probe and the write go to ITS membership, the first line stays", LIMIT, async () => {
  const rows = [
    W.row({ payFrom: W.payFrom({ date: "2027-01-18" }) }),
    W.row({ membership_id: "m-g2", group_id: "g2", group_name: "Геометрия 7Б", is_primary: false, payFrom: W.payFrom({ date: "2027-01-12" }) }),
  ];
  const w = world({ rows });
  const run = await open(w, { props: { groups: [{ id: "g1", name: "Математика 7А" }, { id: "g2", name: "Геометрия 7Б" }] } });
  assert.equal(await run.page.locator('[data-testid="membership-pay-from"]').count(), 2);
  await openWindow(run, 1);
  assert.ok((await dialogText(run)).includes("Каримова Лола · «Геометрия 7Б»"));
  assert.equal(await run.page.inputValue("#pay-from-date"), "12.01.2027");
  await typeDate(run, "13.01.2027");
  await ready(run);
  await run.page.locator(SAVE).click();
  await until(run, () => !document.querySelector('[role="dialog"]'));
  assert.ok(probes(run).every((c) => /\/memberships\/m-g2\/pay-from$/.test(c.path)));
  assert.ok(writes(run).length === 1 && /\/memberships\/m-g2\/pay-from$/.test(writes(run)[0].path));
  await until(run, () => document.querySelectorAll('[data-testid="membership-pay-from-date"]')[1]?.textContent === "13.01.2027");
  assert.equal(await run.page.locator('[data-testid="membership-pay-from-date"]').first().innerText(), "18.01.2027");
  await run.page.close();
});

// ───────────────────────────────────────────────────────────────────────── long names, the phone
const LONG = "Абдурахмонова-Хамидуллаева Шахризода Нурмухаммадовна";
const LONG_GROUP = "Подготовка к олимпиаде по математике, продвинутый уровень, 7–8 классы, вечерняя группа";
for (const width of [1280, 1024, 375]) {
  test(`${width}: long names - the line and the window fit without a horizontal scroll, the words wrap, «Сохранить» and «Отмена» are on the screen`, LIMIT, async () => {
    const w = world({ rows: [W.row({ student_name: LONG, group_name: LONG_GROUP, payFrom: W.payFrom({ setText: "исправил Абдурахмонов-Хамидуллаев Р., 20.01", date: "2027-01-18" }) })], probe: (b) => ({ json: W.probeAnswer({ date: b.date, money: [{ title: "Сумма за январь:", rows: [{ label: LONG, was: 369000, will: 492000 }], notes: [] }] }) }) });
    const run = await open(w, { width, props: { studentName: LONG, groups: [{ id: "g1", name: LONG_GROUP }] } });
    assert.equal(await noScroll(run), true, "the line");
    await openWindow(run);
    await typeDate(run, "13.01.2027");
    await ready(run);
    assert.equal(await noScroll(run), true, "the window");
    const fits = await run.page.evaluate(() => { const box = document.querySelector('[aria-modal="true"]').getBoundingClientRect(); const save = document.querySelector('[data-testid="pay-from-save"]').getBoundingClientRect(); return box.left >= 0 && box.right <= window.innerWidth && save.bottom <= window.innerHeight && save.top >= 0; });
    assert.equal(fits, true, "the window and its button are on the screen");
    await run.page.close();
  });
}
