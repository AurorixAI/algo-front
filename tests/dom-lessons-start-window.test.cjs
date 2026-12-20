// ALGO-95 (screens): the window «Начало занятий» - frames A1-A8, C1-C7 of the owner's mock-up in a real DOM.  The REAL window; the server answers by the contract 3а (the numbers and the words are the server's:
// the test prints them, it does not count them).  Every state is checked at once after the action (LESSONS 220), a probe that comes late never wins over a newer one, and the button writes only what was shown.
const assert = require("node:assert/strict");
const test = require("node:test");
const W = require("./helpers/lessons-start-world.cjs");

const ctx = W.setup(test);
const LIMIT = { timeout: 60_000 };
const { PLAIN: plain } = W;
const SAVE = '[data-testid="lessons-start-save"]';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** the server of the window: `probe(body)` and `write(body)` answer the PUTs; the log of what was asked is `calls`. */
const server = ({ probe = (body) => ({ json: W.probeAnswer({ date: body.date }) }), write = (body) => ({ json: W.probeAnswer({ dryRun: false, date: body.date }) }) } = {}) => (r) => {
  if (W.isProbe(r)) return probe(r.body);
  if (W.isWrite(r)) return write(r.body);
  return null;
};
const open = async (answer, over = {}) => {
  const run = await W.mount(ctx, "dialog", answer, { width: over.width ?? 1280, user: over.user, props: { state: over.state ?? W.startAnswer(), canOpenLink: over.canOpenLink } });
  await run.page.waitForSelector('[role="dialog"]');
  return run;
};
const probes = (run) => run.calls.filter(W.isProbe);
const writes = (run) => run.calls.filter(W.isWrite);
const logOf = (run) => run.page.evaluate(() => window.__log.slice());
const dialogText = async (run) => plain(await run.page.locator('[role="dialog"]').innerText());
const typeDate = async (run, text) => { await run.page.fill("#lessons-start-date", text); await run.page.keyboard.press("Tab"); };
const until = (run, fn, arg) => run.page.waitForFunction(fn, arg, { timeout: 8000 });

for (const width of [1280, 375]) {
  test(`A1/A1e (${width}): the question without a chosen tile - the button is OPEN, nothing is asked; pressing it says why at the question at once (role=alert, focus on the first tile), writes nothing`, LIMIT, async () => {
    const run = await open(server(), { width });
    const text = await dialogText(run);
    assert.match(text, /Группа занималась до 15\.01\?/);
    assert.equal(await run.page.locator('[data-testid="lessons-start-yes"]').getAttribute("aria-pressed"), "false");
    assert.equal(await run.page.locator('[data-testid="lessons-start-no"]').getAttribute("aria-pressed"), "false");
    assert.equal(await run.page.locator("#lessons-start-date").count(), 0, "no field before the answer");
    assert.equal(await run.page.locator(SAVE).isDisabled(), false, "«Сохранить» is open without an answer");
    assert.equal(probes(run).length, 0, "nothing is asked before the answer");
    await run.page.locator(SAVE).click();
    const why = run.page.locator('[data-testid="lessons-start-ask-why"]');
    assert.equal(await why.isVisible(), true, "the reason stands right after the press, in view");
    assert.equal(await why.getAttribute("role"), "alert");
    assert.equal(plain(await why.innerText()), "Ответьте, занималась ли группа");
    assert.equal(await run.page.evaluate(() => document.activeElement && document.activeElement.getAttribute("data-testid")), "lessons-start-yes", "the focus goes to the question");
    assert.equal(writes(run).length + probes(run).length, 0);
    // a choice takes the reason away
    await run.page.locator('[data-testid="lessons-start-no"]').click();
    assert.equal(await run.page.locator('[data-testid="lessons-start-ask-why"]').count(), 0);
    assert.deepEqual(run.errors, []);
    await run.page.close();
  });

  test(`A2 (${width}): «Да» puts the earliest day into «Считать уроки с», asks the server for exactly that day, shows its words and the money «было → станет»; «Сохранить» writes the day with the start the person saw`, LIMIT, async () => {
    const run = await open(server(), { width });
    await run.page.locator('[data-testid="lessons-start-yes"]').click();
    assert.equal(await run.page.inputValue("#lessons-start-date"), "11.01.2027");
    await until(run, () => document.querySelector('[data-testid="lessons-start-money"]'));
    const text = await dialogText(run);
    assert.match(text, /В журнале появятся прошедшие уроки: пн 11\.01, ср 13\.01\. Отметить их можно после сохранения\./);
    assert.match(text, /Что изменится/);
    assert.match(text, /Сумма за январь:/);
    const rows = (await run.page.locator('[data-testid="lessons-start-row"]').allInnerTexts()).map(plain);
    assert.deepEqual(rows, ["у 11 учеников 431 000 → 554 000", "Алиев Тимур 431 000 → 492 000"]);
    assert.deepEqual(probes(run).map((c) => c.body), [{ date: "2027-01-11", expected: "2027-01-15", answer: "yes" }]);
    assert.equal(await run.page.locator(SAVE).isDisabled(), false);
    await run.page.locator(SAVE).click();
    await until(run, () => window.__log.some((line) => line.startsWith("saved:")));
    assert.deepEqual(writes(run).map((c) => c.body), [{ date: "2027-01-11", expected: "2027-01-15", answer: "yes" }]);
    assert.deepEqual(await logOf(run), ["saved:2027-01-11:Уроки считаются с 11.01", "close"]);
    await run.page.close();
  });
}

test("A2b: the sentence under the field is the server's own words (a case with students added later), verbatim", LIMIT, async () => {
  const words = "В сумму учеников войдут прошедшие уроки: пн 11.01, ср 13.01. Отмечать их не нужно: учеников добавили позже. Зарплата за них не начисляется";
  const run = await open(server({ probe: (b) => ({ json: W.probeAnswer({ date: b.date, datesText: words }) }) }));
  await run.page.locator('[data-testid="lessons-start-yes"]').click();
  await until(run, () => document.querySelector('[data-testid="lessons-start-dates"]'));
  assert.equal(plain(await run.page.locator('[data-testid="lessons-start-dates"]').innerText()), words);
  await run.page.close();
});

test("A3: «Нет» opens no field and no money; the same PUT with date = expected is asked first (a debt or a refusal would be shown), «Сохранить» writes it, the sentence of the server is handed on", LIMIT, async () => {
  const run = await open(server({ probe: (b) => ({ json: W.probeAnswer({ date: b.date, datesText: null, money: null }) }), write: (b) => ({ json: W.probeAnswer({ dryRun: false, date: b.date, savedText: "Записано: до 15.01 группа не занималась" }) }) }));
  await run.page.locator('[data-testid="lessons-start-no"]').click();
  assert.equal(await run.page.locator("#lessons-start-date").count(), 0);
  await run.page.waitForFunction(() => { const b = document.querySelector('[data-testid="lessons-start-save"]'); return b && !b.disabled; }, null, { timeout: 8000 });
  assert.deepEqual(probes(run).map((c) => c.body), [{ date: "2027-01-15", expected: "2027-01-15", answer: "no" }], "the probe of the answer «Нет»");
  const text = await dialogText(run);
  assert.doesNotMatch(text, /Что изменится/);
  assert.equal(await run.page.locator('[data-testid="lessons-start-money"]').count(), 0);
  await run.page.locator(SAVE).click();
  await until(run, () => window.__log.some((line) => line.startsWith("saved:")));
  assert.deepEqual(writes(run).map((c) => c.body), [{ date: "2027-01-15", expected: "2027-01-15", answer: "no" }]);
  assert.deepEqual(await logOf(run), ["saved:2027-01-15:Записано: до 15.01 группа не занималась", "close"]);
  await run.page.close();
});

test("A3 refusal: the probe of «Нет» comes back refused - the words stand, «Сохранить» is shut, nothing is written", LIMIT, async () => {
  const run = await open(server({ probe: () => W.conflict("LESSONS_START_SHEET", "Ведомость за январь сохранена: она изменилась бы. Откройте месяц заново.") }));
  await run.page.locator('[data-testid="lessons-start-no"]').click();
  await until(run, () => document.querySelector('[data-testid="lessons-start-refusal"]'));
  assert.match(plain(await run.page.locator('[data-testid="lessons-start-refusal"]').innerText()), /Ведомость за январь сохранена/);
  assert.equal(await run.page.locator(SAVE).isDisabled(), true);
  await run.page.keyboard.press("Enter");
  await sleep(200);
  assert.equal(writes(run).length, 0);
  await run.page.close();
});

for (const width of [1280, 375]) {
  test(`A4 (${width}): while the server counts, grey bars stand where the sums will be and «Сохранить» is shut with its line; a double press of the ready button is ONE write`, LIMIT, async () => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const run = await open(async (r) => { if (W.isProbe(r)) { await gate; return { json: W.probeAnswer({ date: r.body.date }) }; } if (W.isWrite(r)) { await sleep(300); return { json: W.probeAnswer({ dryRun: false, date: r.body.date }) }; } return null; }, { width });
    await run.page.locator('[data-testid="lessons-start-yes"]').click();
    await run.page.waitForSelector('[data-testid="money-effects-skeleton"]');
    assert.equal(await run.page.locator(SAVE).isDisabled(), true, "no answer - no write");
    assert.match(plain(await run.page.locator('[data-testid="lessons-start-why"]').innerText()), /Считаем, что изменится/);
    await run.page.keyboard.press("Enter");
    await sleep(150);
    assert.equal(writes(run).length, 0, "Enter does not write what was not shown");
    release();
    await run.page.waitForFunction(() => { const b = document.querySelector('[data-testid="lessons-start-save"]'); return b && !b.disabled; }, null, { timeout: 8000 });
    await run.page.locator(SAVE).dblclick();
    await sleep(700);
    assert.equal(writes(run).length, 1, "two presses - one request");
    await run.page.close();
  });
}

test("A4e: the probe failed (the real 503) - our words «Не удалось проверить расчёт» and «Повторить»; «Сохранить» shut, Enter writes nothing; the retry brings the sums and opens the button", LIMIT, async () => {
  let broken = true;
  const run = await open(server({ probe: (b) => (broken ? W.B503 : { json: W.probeAnswer({ date: b.date }) }) }));
  await run.page.locator('[data-testid="lessons-start-yes"]').click();
  await run.page.getByRole("button", { name: "Повторить" }).waitFor();
  const text = await dialogText(run);
  assert.match(text, /Не удалось проверить расчёт/);
  assert.doesNotMatch(text, /Не сохранено, повторите/, "the words of a busy write do not stand on a calculation");
  assert.equal(await run.page.locator(SAVE).isDisabled(), true);
  await run.page.keyboard.press("Enter");
  await sleep(200);
  assert.equal(writes(run).length, 0);
  broken = false;
  await run.page.getByRole("button", { name: "Повторить" }).click();
  await until(run, () => document.querySelector('[data-testid="lessons-start-money"]'));
  assert.equal(await run.page.locator(SAVE).isDisabled(), false);
  assert.equal(await run.page.getByRole("button", { name: "Повторить" }).count(), 0);
  await run.page.close();
});

test("a probe answer that cannot be read (a money block of another shape) is a failed probe: the button stays shut, nothing is guessed", LIMIT, async () => {
  const run = await open(server({ probe: (b) => ({ json: W.probeAnswer({ date: b.date, money: [{ title: "x", rows: [{ label: "у 11 учеников", was: "431 000", will: 1 }], notes: [] }] }) }) }));
  await run.page.locator('[data-testid="lessons-start-yes"]').click();
  await run.page.getByRole("button", { name: "Повторить" }).waitFor();
  assert.equal(await run.page.locator(SAVE).isDisabled(), true);
  assert.equal(await run.page.locator('[data-testid="lessons-start-money"]').count(), 0);
  await run.page.close();
});

test("A7: a day earlier than the books - the server moves it: the field takes the day of the answer, the sentence says why (no second request for the moved day)", LIMIT, async () => {
  const run = await open(server({ probe: (b) => ({ json: W.probeAnswer({ date: "2027-01-01", limitText: "Раньше 01.01 не нужно: с этого дня центр ведёт учёт оплат", datesText: "В журнале появятся прошедшие уроки: пт 01.01, пн 04.01, ср 06.01" }) }) }), { state: W.answered() });
  await typeDate(run, "05.09.2026");
  await until(run, () => document.querySelector('[data-testid="lessons-start-limit"]'));
  assert.equal(await run.page.inputValue("#lessons-start-date"), "01.01.2027");
  assert.equal(plain(await run.page.locator('[data-testid="lessons-start-limit"]').innerText()), "Раньше 01.01 не нужно: с этого дня центр ведёт учёт оплат");
  assert.equal(await run.page.locator(SAVE).isDisabled(), false);
  await sleep(700);
  assert.deepEqual(probes(run).map((c) => c.body.date), ["2026-09-05"], "the moved day is not asked again");
  await run.page.locator(SAVE).click();
  await until(run, () => window.__log.some((line) => line.startsWith("saved:")));
  assert.deepEqual(writes(run).map((c) => c.body), [{ date: "2027-01-01", expected: "2027-01-11", answer: null }], "the day the server took is written");
  await run.page.close();
});

test("A8: the start moves but nobody's sum does - the words of the server stand, there are no rows", LIMIT, async () => {
  const note = "У 12 учеников сумма не изменится: они платят с 18.01";
  const run = await open(server({ probe: (b) => ({ json: W.probeAnswer({ date: b.date, datesText: "В журнале появятся уроки: ср 13.01, пт 15.01", money: [{ title: "", rows: [], notes: [note] }] }) }) }), { state: W.answered({ date: "2027-01-18", lineText: "Уроки считаются с 18.01.2027" }) });
  await typeDate(run, "13.01.2027");
  await until(run, () => document.querySelector('[data-testid="lessons-start-money"]'));
  assert.equal(plain(await run.page.locator('[data-testid="lessons-start-note"]').innerText()), note);
  assert.equal(await run.page.locator('[data-testid="lessons-start-row"]').count(), 0);
  assert.equal(await run.page.locator(SAVE).isDisabled(), false);
  await run.page.close();
});

test("a probe with nothing to say (money null) - no «Что изменится» block at all; the lessons sentence stays", LIMIT, async () => {
  const run = await open(server({ probe: (b) => ({ json: W.probeAnswer({ date: b.date, money: null }) }) }), { state: W.answered() });
  await typeDate(run, "13.01.2027");
  await until(run, () => document.querySelector('[data-testid="lessons-start-dates"]'));
  assert.equal(await run.page.locator('[data-testid="lessons-start-money"]').count(), 0);
  assert.doesNotMatch(await dialogText(run), /Что изменится/);
  await run.page.close();
});

test("several months: one block per month, each with its title (money is always a list)", LIMIT, async () => {
  const run = await open(server({ probe: (b) => ({ json: W.probeAnswer({ date: b.date, money: [{ title: "Сумма за декабрь:", rows: [{ label: "у 3 учеников", was: 300000, will: 400000 }], notes: [] }, { title: "Сумма за январь:", rows: W.ROWS_BACK, notes: [] }] }) }) }), { state: W.answered() });
  await typeDate(run, "13.12.2026");
  await until(run, () => document.querySelectorAll('[data-testid="lessons-start-month"]').length === 2);
  const titles = (await run.page.locator('[data-testid="lessons-start-month"] > p').allInnerTexts()).map(plain);
  assert.deepEqual(titles, ["Сумма за декабрь:", "Сумма за январь:"]);
  await run.page.close();
});

// ─────────────────────────────────────────── «Изменить» (no question)
test("C1/C2: «Изменить» - the field holds the day it is now, the button is shut with its reason while nothing changed; a typed day is asked and its words (back / forward) are the server's", LIMIT, async () => {
  const forward = "Из журнала уйдут уроки: пн 11.01, ср 13.01. Отмечено 0, у преподавателя Рахимова Д. уйдут 2 неотмеченных урока.";
  const run = await open(server({ probe: (b) => ({ json: W.probeAnswer({ date: b.date, datesText: forward, money: [{ title: "Сумма за январь:", rows: [{ label: "у 11 учеников", was: 554000, will: 431000 }], notes: [] }] }) }) }), { state: W.answered() });
  assert.equal(await run.page.inputValue("#lessons-start-date"), "11.01.2027");
  assert.equal(await run.page.locator('[data-testid="lessons-start-yes"]').count(), 0, "no question in this look");
  assert.equal(await run.page.locator(SAVE).isDisabled(), true);
  assert.match(plain(await run.page.locator('[data-testid="lessons-start-why"]').innerText()), /Начало занятий не изменилось/);
  assert.equal(probes(run).length, 0);
  await typeDate(run, "15.01.2027");
  await until(run, () => document.querySelector('[data-testid="lessons-start-money"]'));
  assert.equal(plain(await run.page.locator('[data-testid="lessons-start-dates"]').innerText()), forward);
  assert.deepEqual(plain(await run.page.locator('[data-testid="lessons-start-row"]').first().innerText()), "у 11 учеников 554 000 → 431 000");
  assert.deepEqual(probes(run).map((c) => c.body), [{ date: "2027-01-15", expected: "2027-01-11", answer: null }]);
  await run.page.locator(SAVE).click();
  await until(run, () => window.__log.some((line) => line.startsWith("saved:")));
  assert.deepEqual(writes(run).map((c) => c.body), [{ date: "2027-01-15", expected: "2027-01-11", answer: null }]);
  await run.page.close();
});

for (const [code, words] of [
  ["LESSONS_START_HAS_RECORDS", "Урок пн 11.01 уже отмечен. Начало занятий не может быть позже него"],
  ["LESSONS_START_SHEET", "Зарплата за январь закрыта. Чтобы изменить начало, сначала откройте месяц заново"],
  ["LESSONS_START_LATER_DAY", "Пятницу дописали позже: начало не может быть позже 08.01"],
  ["LESSONS_START_OVERLAP", "В 15:00 у группы разовый урок: начало совпало бы с ним"],
  ["LESSONS_START_RANGE", "Группа в архиве: начало занятий не меняется"],
]) {
  test(`C3/C4/C7 ${code}: the yellow plate with the words of the server stands ALONE (no «Что изменится»), the button is shut, the words are visible at once, nothing is written`, LIMIT, async () => {
    const run = await open(server({ probe: () => W.conflict(code, words) }), { state: W.answered() });
    await typeDate(run, "15.01.2027");
    await until(run, () => document.querySelector('[data-testid="lessons-start-refusal"]'));
    const plate = run.page.locator('[data-testid="lessons-start-refusal"]');
    assert.equal(plain(await plate.innerText()), words);
    assert.equal(await plate.getAttribute("role"), "alert");
    assert.equal(await plate.isVisible(), true);
    assert.doesNotMatch(await dialogText(run), /Что изменится/);
    assert.equal(await run.page.locator(SAVE).isDisabled(), true);
    await run.page.keyboard.press("Enter");
    await sleep(200);
    assert.equal(writes(run).length, 0);
    // another day: the refusal belongs to the day it was said for and goes
    await typeDate(run, "13.01.2027");
    await sleep(500);
    assert.equal(probes(run).length, 2, "a new day is a new question");
    await run.page.close();
  });
}

test("C4: the refusal «зарплата закрыта» carries the link of the server - the owner sees «Открыть ведомость», a role without that page does not", LIMIT, async () => {
  const link = { text: "Открыть ведомость", href: "/owner/payroll?month=2027-01" };
  for (const canOpenLink of [true, false]) {
    const run = await open(server({ probe: () => W.conflict("LESSONS_START_SHEET", "Зарплата за январь закрыта. Чтобы изменить начало, сначала откройте месяц заново", link) }), { state: W.answered(), canOpenLink });
    await typeDate(run, "15.01.2027");
    await until(run, () => document.querySelector('[data-testid="lessons-start-refusal"]'));
    const found = run.page.locator('[data-testid="lessons-start-refusal-link"]');
    assert.equal(await found.count(), canOpenLink ? 1 : 0);
    if (canOpenLink) { assert.equal(plain(await found.innerText()), "Открыть ведомость"); assert.equal(await found.getAttribute("href"), "/owner/payroll?month=2027-01"); }
    await run.page.close();
  }
});

test("a link that leaves the site is never drawn (only a path of ours)", LIMIT, async () => {
  const run = await open(server({ probe: () => W.conflict("LESSONS_START_SHEET", "Зарплата закрыта", { text: "Открыть", href: "https://evil.example/x" }) }), { state: W.answered() });
  await typeDate(run, "15.01.2027");
  await until(run, () => document.querySelector('[data-testid="lessons-start-refusal"]'));
  assert.equal(await run.page.locator('[data-testid="lessons-start-refusal-link"]').count(), 0);
  await run.page.close();
});

const ISSUED = (debt = 308000) => ({
  title: `Появится долг ${debt} сум: деньги уже возвращены (возврат 20.01)`, total: debt, students: 1, text: "долг", now: debt, later: null, laterFrom: null,
  lines: [{ membershipId: "m-lola", sourceMembershipId: "m-lola", outflowId: "o1", studentId: "s-lola", kind: "refund", kindText: "возврат", reasonText: "Возврат 20.01 больше, чем положено после изменения", date: "2027-01-20", amount: 554000, debt, name: "Каримова Лола (ушла 20.01)", groupName: "Математика 7А", now: debt, later: null, laterFrom: null, periodText: null }],
  debts: [{ membershipId: "m-lola", debt }],
});
test("C5: money already handed out - the block of the debt stands under «Что изменится», the button names it («Сохранить и подтвердить долг»), the write carries the list the person saw", LIMIT, async () => {
  const run = await open(server({ probe: (b) => ({ json: W.probeAnswer({ date: b.date, issued: ISSUED() }) }) }), { state: W.answered({ date: "2027-01-12", lineText: "Уроки считаются с 12.01.2027" }) });
  await typeDate(run, "01.01.2027");
  await until(run, () => document.querySelector('[data-testid="issued-debt"]'));
  assert.match(plain(await run.page.locator('[data-testid="issued-debt"]').innerText()), /Каримова Лола \(ушла 20\.01\)/);
  assert.equal(plain(await run.page.locator(SAVE).innerText()), "Сохранить и подтвердить долг");
  await run.page.locator(SAVE).click();
  await until(run, () => window.__log.some((line) => line.startsWith("saved:")));
  assert.deepEqual(writes(run).map((c) => c.body), [{ date: "2027-01-01", expected: "2027-01-12", answer: null, confirmDebts: [{ membershipId: "m-lola", debt: 308000 }] }]);
  await run.page.close();
});

test("C5 409: the list of debts changed while the person read - the FRESH block stands in the window (nothing closes), the next press sends the new list", LIMIT, async () => {
  let writesSeen = 0;
  const run = await open(server({
    probe: (b) => ({ json: W.probeAnswer({ date: b.date, issued: ISSUED(308000) }) }),
    write: (b) => { writesSeen += 1; return writesSeen === 1 ? { status: 409, json: { detail: { code: "ISSUED_DEBTS_CHANGED", message: "Список долгов изменился", issued: ISSUED(320000) } } } : { json: W.probeAnswer({ dryRun: false, date: b.date }) }; },
  }), { state: W.answered({ date: "2027-01-12", lineText: "Уроки считаются с 12.01.2027" }) });
  await typeDate(run, "01.01.2027");
  await until(run, () => document.querySelector('[data-testid="issued-debt"]'));
  await run.page.locator(SAVE).click();
  await until(run, () => /320/.test(document.querySelector('[data-testid="issued-debt"]')?.textContent || ""));
  assert.equal(await run.page.locator('[role="dialog"]').count(), 1, "the window stays");
  assert.deepEqual(await logOf(run), []);
  await run.page.locator(SAVE).click();
  await until(run, () => window.__log.some((line) => line.startsWith("saved:")));
  assert.deepEqual(writes(run).map((c) => c.body.confirmDebts), [[{ membershipId: "m-lola", debt: 308000 }], [{ membershipId: "m-lola", debt: 320000 }]]);
  await run.page.close();
});

test("a role without the money right (403 «Нет доступа к оплатам» on the probe): the sentence of the server, no sums, the button shut", LIMIT, async () => {
  const run = await open(server({ probe: () => ({ status: 403, json: { detail: "Нет доступа к оплатам" } }) }), { state: W.answered() });
  await typeDate(run, "15.01.2027");
  await until(run, () => document.querySelector('[data-testid="issued-refusal"]'));
  assert.equal(await run.page.locator('[data-testid="lessons-start-money"]').count(), 0);
  assert.equal(await run.page.locator(SAVE).isDisabled(), true);
  assert.deepEqual(writes(run), []);
  await run.page.close();
});

test("the start was changed by somebody else (409 LESSONS_START_CHANGED on the write): the words of the server stand at once and the card is asked to read it again", LIMIT, async () => {
  const run = await open(server({ write: () => W.conflict("LESSONS_START_CHANGED", "Начало занятий уже изменили: теперь с 13.01. Проверьте и повторите") }), { state: W.answered() });
  await typeDate(run, "15.01.2027");
  await run.page.waitForFunction(() => { const b = document.querySelector('[data-testid="lessons-start-save"]'); return b && !b.disabled; }, null, { timeout: 8000 });
  await run.page.locator(SAVE).click();
  await until(run, () => document.querySelector('[data-testid="lessons-start-changed"]'));
  assert.match(plain(await run.page.locator('[data-testid="lessons-start-changed"]').innerText()), /Начало занятий уже изменили: теперь с 13\.01/);
  assert.deepEqual(await logOf(run), ["changed"]);
  await run.page.close();
});

test("a write that is REFUSED without a code (a 400) is said in the window, in the words of the server; the window stays open with what was typed (a line that did not answer is another test: the start is read back)", LIMIT, async () => {
  const run = await open(server({ write: () => ({ status: 400, json: { detail: "Не сохранено: проверьте дату" } }) }), { state: W.answered() });
  await typeDate(run, "15.01.2027");
  await run.page.waitForFunction(() => { const b = document.querySelector('[data-testid="lessons-start-save"]'); return b && !b.disabled; }, null, { timeout: 8000 });
  await run.page.locator(SAVE).click();
  await until(run, () => document.querySelector('[data-testid="lessons-start-error"]'));
  assert.match(plain(await run.page.locator('[data-testid="lessons-start-error"]').innerText()), /Не сохранено: проверьте дату/);
  assert.equal(await run.page.inputValue("#lessons-start-date"), "15.01.2027");
  assert.deepEqual(await logOf(run), []);
  await run.page.close();
});

test("the race of two probes: the slow answer of the FIRST day never replaces the answer of the SECOND; the sums on screen are those of the day in the field", LIMIT, async () => {
  const slowRows = [{ label: "ПЕРВЫЙ день", was: 1, will: 2 }];
  const run = await open(async (r) => {
    if (W.isProbe(r) && r.body.date === "2027-01-11") { await sleep(1500); return { json: W.probeAnswer({ date: "2027-01-11", money: [{ title: "Сумма за январь:", rows: slowRows, notes: [] }] }) }; }
    if (W.isWrite(r)) return { json: W.probeAnswer({ dryRun: false, date: r.body.date }) };
    if (W.isProbe(r)) return { json: W.probeAnswer({ date: r.body.date, money: [{ title: "Сумма за январь:", rows: [{ label: "ВТОРОЙ день", was: 3, will: 4 }], notes: [] }] }) };
    return null;
  }, { state: W.answered({ date: "2027-01-15", lineText: "Уроки считаются с 15.01.2027" }) });
  await typeDate(run, "11.01.2027");
  await sleep(500);
  await typeDate(run, "13.01.2027");
  await until(run, () => /ВТОРОЙ день/.test(document.body.innerText));
  await sleep(1800);
  const text = await dialogText(run);
  assert.match(text, /ВТОРОЙ день/);
  assert.doesNotMatch(text, /ПЕРВЫЙ день/, "the old answer did not win");
  await run.page.locator(SAVE).click();
  await until(run, () => window.__log.some((line) => line.startsWith("saved:")));
  assert.equal(writes(run)[0].body.date, "2027-01-13", "the write is for the day whose sums were shown");
  await run.page.close();
});

test("a day that is typed again while the old answer is on screen: the button is shut at once (the sums on screen belong to another day)", LIMIT, async () => {
  const run = await open(server({ probe: async (b) => { await sleep(400); return { json: W.probeAnswer({ date: b.date }) }; } }), { state: W.answered({ date: "2027-01-15", lineText: "Уроки считаются с 15.01.2027" }) });
  await typeDate(run, "11.01.2027");
  await run.page.waitForFunction(() => { const b = document.querySelector('[data-testid="lessons-start-save"]'); return b && !b.disabled; }, null, { timeout: 8000 });
  await typeDate(run, "13.01.2027");
  assert.equal(await run.page.locator(SAVE).isDisabled(), true, "no write on the sums of the other day");
  await run.page.close();
});

test("п.5.1: «Нет» shows the money block too when the server sends it (the students who pay from the 1st: «сейчас → станет» does not change - a sentence), the button stays open", LIMIT, async () => {
  const note = "У 3 учеников январь — 431 000, 7 уроков из 13";
  const run = await open(server({ probe: (b) => ({ json: W.probeAnswer({ date: b.date, datesText: null, money: [{ title: "", rows: [], notes: [note] }] }) }) }));
  await run.page.locator('[data-testid="lessons-start-no"]').click();
  await until(run, () => document.querySelector('[data-testid="lessons-start-money"]'));
  assert.equal(plain(await run.page.locator('[data-testid="lessons-start-note"]').innerText()), note);
  assert.equal(await run.page.locator("#lessons-start-date").count(), 0, "still no field");
  assert.equal(await run.page.locator(SAVE).isDisabled(), false);
  await run.page.close();
});
