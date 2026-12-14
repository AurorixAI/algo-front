// ALGO-72 пачка S-U (экранные части Б-II и хвосты слов): U1 окно «Вернуть» читает `refundable`, U2 отмена прощения долга с блоком «Появится долг», U3 окна паузы (отказ `PAUSE_BREAKS_REFUND`,
// блок при отмене), U4 проба перевода с `PERIOD_CLOSED`, U6 причина у выключенной «Внести оплату».  Числа посчитаны руками (ноябрь 2026, Пн/Ср): аванс 444 000, вернуть можно 177 000, остаток 267 000.
// Настоящие компоненты в настоящем браузере; ответы сервера играет тест (образцы договора 54022ea).  Кадры: R1C_SHOTS=<папка>.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const { setup, plain, F, OWNER } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { statementServer } = require("./helpers/statement-all-kinds.cjs");
const { toshmatovPreview, TOSHMATOV } = require("./helpers/stage-numbers.cjs");
const { pauseServer, pauseOf, contract, day, dmy, setWorld, currentWorld, FIXTURE_DAY } = require("./helpers/paytails-part16.cjs");

require("./helpers/money1-env.cjs");
const SHOTS = process.env.R1C_SHOTS || "";
const ctx = setup(test);
test.before(() => { if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true }); });
const NB = " ";
const sum = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, NB) + NB + "сум";
const isDry = (r) => /dry_run/.test(r.query);
const conflict = (code, message, extra = {}) => ({ status: 409, json: { detail: { code, message, ...extra } } });
const WIDTHS = [1280, 375];
const size = (width) => ({ width, height: width === 375 ? 812 : 900 });
const shot = async (page, name, width) => { if (SHOTS) { await page.mouse.move(0, 0); await page.waitForTimeout(250); await page.locator('[role="dialog"]').first().screenshot({ path: path.join(SHOTS, `${name}-${width}.png`) }); } };

// ───────────────────────────────────────── U1: the window «Вернуть»
// S-W: the words of the zero case are the sample of the server of ONE file (`server-words/server_words_sw.json`, Г16 W2): the screen shows them as they come
const WORDS_ZERO = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/server-words/server_words_sw.json"), "utf8")).refund_zero.text;
// the words of the part case are the golden answer of the server (a0683cf, `payments_texts`), as they are - not our own
const WORDS_PART = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/paytails/advance_row_pause_part_refundable.json"), "utf8")).items[0].refundable_text;
async function openRefund(server, row, width = 1280) {
  const run = await openPage(ctx.browser, "money2.entry.tsx", server, size(width));
  await run.page.evaluate(([u, p]) => window.mount("refund", u, p), [OWNER, { row }]);
  await run.page.waitForSelector('[data-testid="refund-refundable"]');
  return run;
}
const refundPosts = (run) => run.calls.filter((c) => c.method === "POST" && /\/refunds$/.test(c.path));
const fillRefund = async (page) => { await page.click('[role="radio"]:has-text("Наличные")'); await page.fill("#refund-reason", "ученик ушёл"); };

for (const width of WIDTHS) {
  test(`U1 (${width}) аванс 444 000, вернуть можно 0: слова сервера, кнопка закрыта с причиной, запроса нет`, async () => {
    const run = await openRefund(() => null, { advance: 444000, refundable: 0, refundable_text: WORDS_ZERO }, width);
    const { page } = run;
    assert.equal(plain(await page.textContent('[data-testid="refund-refundable"]')), "0 сум");
    assert.equal(plain(await page.textContent('[data-testid="refund-words"]')), WORDS_ZERO);
    assert.equal(await page.locator("#refund-amount, #refund-reason").count(), 0, "nothing to ask: no sum, no reason");
    assert.equal(await page.locator('[data-testid="refund-submit"]').isDisabled(), true);
    // S-W Г15(3): the words of the server ARE the reason (said once): no second line «Возвращать нечего» under them
    assert.equal(await page.locator('[data-testid="refund-why"]').count(), 0, "the reason is not said twice");
    // S-X 63.7: the reason of the off button is the EXACT words of the server and they stand above the button
    assert.equal(plain(await page.textContent('[data-testid="refund-words"]')), WORDS_ZERO, "the off button has its reason: the words of the server, as they are");
    const above = await page.evaluate(() => document.querySelector('[data-testid="refund-words"]').getBoundingClientRect().bottom <= document.querySelector('[data-testid="refund-submit"]').getBoundingClientRect().top);
    assert.equal(above, true, "the words stand above the off button");
    assert.ok(await page.getByRole("button", { name: /Отмена|Закрыть/ }).count() > 0, "the way out stays");
    assert.doesNotMatch(plain(await page.locator('[role="dialog"]').innerText()), /Аванс будет возвращён полностью/);
    assert.equal(refundPosts(run).length, 0);
    await shot(page, "refund-zero", width);
    await page.close();
  });

  test(`U1 (${width}) аванс 444 000, вернуть можно 177 000: предел и поле 177 000, остаток 267 000, слова сервера, в запросе 177 000`, async () => {
    const run = await openRefund(F.baseServer((r) => (r.method === "POST" && /\/refunds$/.test(r.path)
      ? { status: 201, json: { refund: { id: "rf1", amount: 177000, receipt_no: 1 }, row: { membership_id: "m-a", advance: 267000, refundable: 0, debt: 0 } } } : null)), { advance: 444000, refundable: 177000, refundable_text: WORDS_PART }, width);
    const { page } = run;
    assert.equal(plain(await page.textContent('[data-testid="refund-refundable"]')), "177 000 сум");
    assert.equal(plain(await page.inputValue("#refund-amount")), "177 000");
    assert.equal((await page.textContent('[data-testid="refund-words"]')).trim(), WORDS_PART, "the words of the server, byte by byte (with its non-breaking spaces)");
    const text = plain(await page.locator('[role="dialog"]').innerText());
    assert.match(text, /Останется аванс 267 000 сум/);
    assert.doesNotMatch(text, /Аванс будет возвращён полностью/);
    await shot(page, "refund-part", width);
    await fillRefund(page);
    assert.equal(await page.locator('[data-testid="refund-submit"]').isDisabled(), false);
    await page.click('[data-testid="refund-submit"]');
    await page.waitForFunction(() => window.__log.includes("done"));
    const posts = refundPosts(run);
    assert.equal(posts.length, 1);
    assert.equal(posts[0].body.amount, 177000);
    assert.equal(posts[0].body.expected_refundable, 177000, "the number the window SHOWED, not the advance");
    await page.close();
  });

  test(`U1 (${width}) 178 000 > 177 000: кнопка закрыта словами с числом сервера, запроса нет`, async () => {
    const run = await openRefund(() => null, { advance: 444000, refundable: 177000, refundable_text: WORDS_PART }, width);
    const { page } = run;
    await fillRefund(page);
    await page.fill("#refund-amount", "178 000");
    assert.equal(await page.locator('[data-testid="refund-submit"]').isDisabled(), true);
    assert.equal(plain(await page.textContent('[data-testid="refund-why"]')), "Вернуть можно не больше 177 000 сум");
    assert.equal(refundPosts(run).length, 0);
    await page.close();
  });

  test(`U1 (${width}) отказ сервера 422 «не больше 177 000» (окно открыто на старом числе): слова и число сервера видны`, async () => {
    const run = await openRefund(F.baseServer((r) => (r.method === "POST" && /\/refunds$/.test(r.path)
      ? { status: 422, json: { detail: { code: "REFUND_EXCEEDS_ADVANCE", message: "Вернуть можно не больше 177 000 сум", refundable: 177000 } } } : null)), { advance: 444000, refundable: 200000 }, width);
    const { page } = run;
    await fillRefund(page);
    await page.click('[data-testid="refund-submit"]');
    await page.waitForFunction(() => /не больше 177/.test(document.querySelector('[role="dialog"]')?.innerText.replace(/\s/g, " ") ?? ""));
    assert.equal(refundPosts(run).length, 1);
    await shot(page, "refund-refused", width);
    await page.close();
  });

  test(`U1 (${width}) обычный аванс без паузы 444 000 = 444 000: «полностью» только при остатке 0, слов сервера нет`, async () => {
    const run = await openRefund(() => null, { advance: 444000, refundable: 444000, refundable_text: null }, width);
    const { page } = run;
    assert.equal(await page.locator('[data-testid="refund-words"]').count(), 0);
    assert.match(plain(await page.locator('[role="dialog"]').innerText()), /Аванс будет возвращён полностью/);
    await page.fill("#refund-amount", "100 000");
    const text = plain(await page.locator('[role="dialog"]').innerText());
    assert.match(text, /Останется аванс 344 000 сум/);
    assert.doesNotMatch(text, /Аванс будет возвращён полностью/);
    await page.close();
  });

  test(`U1 (${width}) 409 «сумма изменилась»: окно показывает новое число 150 000, старые слова строки не показываются, остаток от нового`, async () => {
    const run = await openRefund(F.baseServer((r) => (r.method === "POST" && /\/refunds$/.test(r.path)
      ? conflict("BALANCE_CHANGED", "Сумма к возврату изменилась: было 177 000 сум, сейчас 150 000 сум", { refundable: 150000, advance: 444000 }) : null)), { advance: 444000, refundable: 177000, refundable_text: WORDS_PART }, width);
    const { page } = run;
    await fillRefund(page);
    await page.click('[data-testid="refund-submit"]');
    await page.waitForSelector('[data-testid="balance-changed-continue"]');
    assert.equal(plain(await page.textContent('[data-testid="refund-refundable"]')), "150 000 сум");
    assert.equal(await page.locator('[data-testid="refund-words"]').count(), 0, "the old words are not shown over the new number");
    await shot(page, "refund-changed", width);
    await page.click('[data-testid="balance-changed-continue"]');
    assert.equal(plain(await page.inputValue("#refund-amount")), "150 000");
    await page.fill("#refund-amount", "100 000");
    assert.match(plain(await page.locator('[role="dialog"]').innerText()), /Останется аванс 344 000 сум/, "the rest is advance − sum with the advance the 409 carried");
    await page.close();
  });
}

// ───────────────────────────────────────── U2: the cancel of a forgiveness
const issued = (total, tag = "a") => ({
  title: `Появится долг ${sum(total)}`,
  lines: [{ membershipId: "m-a", sourceMembershipId: "m-a", outflowId: `o${tag}`, studentId: "st1", name: "Каримов Фарход", kind: "refund", kindText: "возврат", date: "2026-11-21", amount: 200000, debt: total, reasonText: "Возврат 21.11 больше, чем положено после изменения" }],
  debts: [{ membershipId: "m-a", debt: total }], total, students: 1, text: `Появится долг ${sum(total)}`,
});
const WRITEOFF_OK = { writeoff: { id: "w1", membership_id: "m-a", amount: 20000 }, row: { membership_id: "m-a", debt: 20000, advance: 0, is_active: false } };
async function openWriteoffVoid(outcomes, width = 1280) {
  const base = statementServer(F.SHORT);
  const queue = [...outcomes];
  const server = (r) => (r.method === "POST" && r.path === "/auth/org/writeoffs/w1/void" ? (queue.shift() ?? { json: WRITEOFF_OK }) : base(r));
  const run = await openPage(ctx.browser, "money2.entry.tsx", server, size(width));
  await run.page.evaluate((u) => window.mount("statement", u, { moneyAvailable: true }), OWNER);
  await run.page.waitForSelector('[aria-label^="Действия с записью: Прощено"]');
  // the menu of a row closes when the page reads its data again, and is a sheet on a phone: the press is repeated (at most five times, each try bounded) until the window of the cancel is there
  await run.page.waitForTimeout(600);
  const item = run.page.getByRole("menuitem", { name: "Отменить прощение" });
  for (let attempt = 0; attempt < 5 && !(await run.page.locator("#record-void-form").count()); attempt++) {
    if (!(await item.count())) await run.page.locator('[aria-label^="Действия с записью: Прощено"]').first().click({ timeout: 5000 }).catch(() => {});
    await item.evaluate((el) => el.click(), null, { timeout: 3000 }).catch(() => {});
    await run.page.locator("#record-void-form").waitFor({ timeout: 3000 }).catch(() => {});
  }
  await run.page.waitForSelector("#record-void-form");
  await run.page.fill("#record-void-reason", "ошиблись");
  return run;
}
const voidPosts = (run) => run.calls.filter((c) => c.method === "POST" && c.path === "/auth/org/writeoffs/w1/void" && !isDry(c));

for (const width of WIDTHS) {
  test(`U2 (${width}) без блока: обычная отмена, confirmDebts в запрос не идёт`, async () => {
    const run = await openWriteoffVoid([], width);
    await run.page.click('#record-void-form button[type="submit"], [data-testid="record-void-submit"], button:has-text("Отменить прощение") >> nth=-1');
    await run.page.waitForSelector("#record-void-form", { state: "detached" });
    const posts = voidPosts(run);
    assert.equal(posts.length, 1);
    assert.equal("confirmDebts" in posts[0].body, false);
    assert.equal(posts[0].body.reason, "ошиблись");
    await run.page.close();
  });

  test(`U2 (${width}) блок на сумму прощения 20 000 (не больше прощённого): после 409 тот же блок и «… и подтвердить долг», следующее нажатие несёт список; блок изменился — новый список`, async () => {
    const run = await openWriteoffVoid([
      conflict("ISSUED_DEBTS_REQUIRED", "Изменение создаёт долг у ученика. Проверьте список и подтвердите его", { issued: issued(20000) }),
      conflict("ISSUED_DEBTS_CHANGED", "Список долгов изменился: проверьте новый список и подтвердите его", { issued: issued(15000, "b") }),
    ], width);
    const { page } = run;
    const press = () => page.locator('[role="dialog"] button[type="submit"]').click();
    await press();
    await page.waitForFunction(() => /Появится долг 20/.test(document.querySelector('[role="dialog"]')?.innerText.replace(/\s/g, " ") ?? ""));
    const first = plain(await page.locator('[role="dialog"]').innerText());
    assert.match(first, /Появится долг 20 000 сум/);
    assert.match(plain(await page.locator('[role="dialog"] button[type="submit"]').innerText()), /и подтвердить долг/);
    await shot(page, "writeoff-void-required", width);
    await press();
    await page.waitForFunction(() => /Появится долг 15/.test(document.querySelector('[role="dialog"]')?.innerText.replace(/\s/g, " ") ?? ""));
    assert.match(plain(await page.locator('[role="dialog"]').innerText()), /Список долгов изменился/);
    assert.equal(await page.locator("#record-void-form").count(), 1, "the window stays open");
    await shot(page, "writeoff-void-changed", width);
    await press();
    await page.waitForSelector("#record-void-form", { state: "detached" });
    const posts = voidPosts(run);
    assert.equal(posts.length, 3);
    assert.equal("confirmDebts" in posts[0].body, false);
    assert.deepEqual(posts[1].body.confirmDebts, [{ membershipId: "m-a", debt: 20000 }]);
    assert.deepEqual(posts[2].body.confirmDebts, [{ membershipId: "m-a", debt: 15000 }]);
    await run.page.close();
  });
}

// ───────────────────────────────────────── U3: the windows of a pause
const PAUSE_REFUSAL = "Сначала отмените возврат: без паузы вернуть нечего";
const savedPause = (extra = {}) => ({ ...contract("pause_probe_create_week"), ...extra });
const withWorld = (fn) => async () => { setWorld(FIXTURE_DAY); return fn(); };
const openPause = async (server, width) => {
  const run = await openPage(ctx.browser, "money2.entry.tsx", server, { ...size(width), today: currentWorld() });
  await run.page.evaluate(([u, p]) => window.mount("pause", u, p), [OWNER, { moneyAvailable: true }]);
  return run;
};
for (const width of WIDTHS) {
  test(`U3 (${width}) создание паузы: отказ PAUSE_BREAKS_REFUND в пробе — слова сервера у формы, дни не потеряны`, withWorld(async () => {
    const answer = contract("pause_probe_create_week");
    const run = await openPause(pauseServer({ pauses: [], create: () => conflict("PAUSE_BREAKS_REFUND", PAUSE_REFUSAL) }), width);
    await run.page.waitForSelector("#pause-first");
    await run.page.fill("#pause-first", dmy(answer.pause.first_day)); await run.page.fill("#pause-last", dmy(answer.pause.last_day));
    await run.page.fill("#pause-reason", "уехал");
    await run.page.waitForFunction((words) => document.querySelector('[data-testid="pause-calc"]')?.textContent.trim() === words, PAUSE_REFUSAL);
    assert.equal(plain(await run.page.textContent('[data-testid="pause-calc"]')), PAUSE_REFUSAL);
    assert.equal(await run.page.inputValue("#pause-first"), dmy(answer.pause.first_day));
    assert.equal(await run.page.inputValue("#pause-reason"), "уехал");
    await shot(run.page, "pause-refused-create", width);
    await run.page.close();
  }));

  test(`U3 (${width}) создание паузы: проба прошла, запись отказана PAUSE_BREAKS_REFUND — слова у кнопки, окно открыто, данные на месте`, withWorld(async () => {
    const answer = contract("pause_probe_create_week");
    const run = await openPause(pauseServer({ pauses: [], create: (r) => (isDry(r) ? { json: { ...answer, dry_run: true } } : conflict("PAUSE_BREAKS_REFUND", PAUSE_REFUSAL)) }), width);
    await run.page.waitForSelector("#pause-first");
    await run.page.fill("#pause-first", dmy(answer.pause.first_day)); await run.page.fill("#pause-last", dmy(answer.pause.last_day));
    await run.page.fill("#pause-reason", "уехал");
    await run.page.waitForSelector('[data-testid="pause-money"]');
    await run.page.getByRole("button", { name: /^Поставить на паузу/ }).click();
    await run.page.waitForSelector('[data-testid="pause-error"]');
    assert.equal(plain(await run.page.textContent('[data-testid="pause-error"]')), PAUSE_REFUSAL);
    assert.equal(await run.page.locator("#pause-first").count(), 1, "the window stays");
    assert.equal(await run.page.inputValue("#pause-reason"), "уехал");
    await shot(run.page, "pause-refused-write", width);
    await run.page.close();
  }));

  test(`U3 (${width}) отмена паузы: 409 ISSUED_DEBTS_REQUIRED с суммой 177 000 — блок виден, кнопка «… и подтвердить долг», следующее нажатие несёт список`, withWorld(async () => {
    const running = pauseOf("pr", day(-2), day(3));
    const queue = [conflict("ISSUED_DEBTS_REQUIRED", "Изменение создаёт долг у ученика. Проверьте список и подтвердите его", { issued: issued(177000) })];
    const run = await openPause(pauseServer({ pauses: [running], void: (r) => (isDry(r) ? { json: { pause: running, impact: null, row: null } } : (queue.shift() ?? { json: { pause: running, impact: null, row: null } })) }), width);
    await run.page.waitForSelector('[data-testid="pause-void"]');
    await run.page.locator('[data-testid="pause-void"]').first().click();
    await run.page.fill('[data-testid="pause-act-reason"]', "ошиблись");
    const button = run.page.locator('[data-testid="pause-card-acting"] button:not([data-testid="pause-act-back"])').last();
    await button.click();
    await run.page.waitForFunction(() => /Появится долг 177/.test(document.querySelector('[role="dialog"]')?.innerText.replace(/\s/g, " ") ?? ""));
    assert.match(plain(await run.page.locator('[role="dialog"]').innerText()), /и подтвердить долг/);
    await shot(run.page, "pause-refused-void-issued", width);
    await button.click();
    await run.page.waitForTimeout(500);
    const posts = run.calls.filter((c) => c.method === "POST" && /\/void$/.test(c.path) && !isDry(c));
    assert.deepEqual(posts[posts.length - 1].body.confirmDebts, [{ membershipId: "m-a", debt: 177000 }]);
    await run.page.close();
  }));
}

// ───────────────────────────────────────── U4: the probe of a transfer / of a price with a closed month
const CLOSED = { month: "2026-11", can_reopen: true, teacherId: "t1", teacherName: "Эргашев К.", closedOn: "2026-12-03", sheetId: "sh1" };
const CLOSED_TEXT = "Это изменение меняет зарплату за ноябрь 2026 (Эргашев К.), а она уже сохранена 03.12.2026. Сначала переоткройте месяц — это делает владелец или администратор с доступом к деньгам.";
const closedAnswer = (extra = {}) => conflict("PERIOD_CLOSED", CLOSED_TEXT, { ...CLOSED, ...extra });
async function openTransfer(server, width) {
  const run = await openPage(ctx.browser, "money2.entry.tsx", F.baseServer(server, F.SHORT), size(width));
  await run.page.evaluate((p) => window.mount("assign", { role: "owner", org_role: "owner" }, p), { moneyAvailable: true, sourceGroups: [F.SOURCES[0]], excludeGroupIds: ["ga"] });
  await run.page.click('[data-testid="assign-group-card"][data-group="gt"] [data-testid="group-card-name"]');
  return run;
}
const noRetry = async (page) => assert.equal(await page.locator('[data-testid="transfer-preview-retry"]').count(), 0, "a refusal that «Повторить» cannot change has no «Повторить»");
for (const width of WIDTHS) {
  test(`U4 (${width}) проба перевода: 409 PERIOD_CLOSED — слова сервера целиком и «Открыть ведомость», без «Повторить», кнопка закрыта словом про месяц`, async () => {
    const run = await openTransfer((r) => (r.path === "/auth/org/groups/gt/students/st1" ? closedAnswer() : null), width);
    const { page } = run;
    await page.waitForSelector('[data-testid="closed-month-notice"]');
    assert.equal(plain(await page.textContent('[data-testid="closed-month-message"]')), CLOSED_TEXT);
    assert.match(await page.getAttribute('[data-testid="closed-month-open-sheet"]', "href"), /\/owner\/payroll\/sh1$/);
    await noRetry(page);
    assert.equal(await page.locator('[data-testid="assign-submit"]').isDisabled(), true);
    assert.doesNotMatch(plain(await page.locator('[data-testid="assign-why"]').innerText()), /Кнопка включится/);
    await shot(page, "transfer-probe-closed", width);
    await page.close();
  });

  test(`U4 (${width}) проба перевода: без права открыть месяц — слова без ссылки`, async () => {
    const run = await openTransfer((r) => (r.path === "/auth/org/groups/gt/students/st1" ? closedAnswer({ can_reopen: false }) : null), width);
    await run.page.waitForSelector('[data-testid="closed-month-notice"]');
    assert.equal(await run.page.locator('[data-testid="closed-month-open-sheet"]').count(), 0);
    await run.page.close();
  });

  test(`U4 (${width}) запись перевода: то же слово и то же действие, что в пробе`, async () => {
    const effects = F.transferEffects({ names: F.SHORT });
    const run = await openTransfer((r) => (r.path === "/auth/org/groups/gt/students/st1" ? (isDry(r) ? { json: { student_id: "st1", group_id: "gt", status: "added", dry_run: true, effects } } : closedAnswer()) : null), width);
    const { page } = run;
    await page.waitForSelector('[data-testid="transfer-effects"]');
    await page.click('[data-testid="assign-submit"]');
    await page.waitForSelector('[data-testid="closed-month-notice"]');
    assert.equal(plain(await page.textContent('[data-testid="closed-month-message"]')), CLOSED_TEXT);
    assert.equal(await page.locator('[data-testid="closed-month-open-sheet"]').count(), 1);
    await shot(page, "transfer-probe-closed-write", width);
    await page.close();
  });
}

// окна цены: проба с PERIOD_CLOSED — те же слова и то же действие
const PRICE_WINDOWS = [
  { name: "group price", mount: "groupPrice", ready: "#group-price-amount", fill: async (page) => { await page.fill("#group-price-amount", "450 000"); }, isWrite: (r) => r.method === "PUT" && r.path === "/auth/org/groups/g1/price" },
  { name: "individual price", mount: "assignOverride", ready: "#membership-price-amount", fill: async (page) => { await page.fill("#membership-price-amount", "360 000"); await page.fill("#membership-price-reason", "По договорённости с семьёй"); }, isWrite: (r) => r.method === "PUT" && r.path === "/auth/org/memberships/m1/price-override" },
];
for (const width of WIDTHS) for (const win of PRICE_WINDOWS) {
  test(`U4 (${width}) ${win.name}: проба 409 PERIOD_CLOSED — слова сервера целиком и «Открыть ведомость»`, async () => {
    const run = await openPage(ctx.browser, "money-v.entry.tsx", (r) => (win.isWrite(r) && isDry(r) ? closedAnswer() : null), size(width));
    await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), [win.mount, OWNER, {}]);
    await run.page.waitForSelector(win.ready);
    await win.fill(run.page);
    await run.page.waitForSelector('[data-testid="closed-month-notice"]');
    assert.equal(plain(await run.page.textContent('[data-testid="closed-month-message"]')), CLOSED_TEXT);
    assert.match(await run.page.getAttribute('[data-testid="closed-month-open-sheet"]', "href"), /\/owner\/payroll\/sh1$/);
    await shot(run.page, `price-${win.mount === "groupPrice" ? "group" : "override"}-closed`, width);
    await run.page.close();
  });
}

// U6: «Внести оплату» — причина у выключенной кнопки после отказа расчёта
test("U6 причина у выключенной «Внести оплату» после отказа расчёта: «Чтобы внести оплату, измените данные выше»", async () => {
  for (const width of WIDTHS) {
    const run = await openPage(ctx.browser, "money.entry.tsx", (r) => {
      if (r.method === "GET" && r.path === "/auth/org/memberships/m1/payments/preview") {
        if (/amount=5000(&|$)/.test(r.query)) return { status: 403, json: { detail: { code: "BACKDATE_OWNER_ONLY", message: "Запись старше 7 дней вносит владелец" } } };
        return { json: toshmatovPreview(Number(/amount=(\d+)/.exec(r.query)?.[1]) || null) };
      }
      return null;
    }, { ...size(width), today: "2026-12-15" });
    await run.page.evaluate(([u, membership]) => window.mount("till", u, { membership }), [{ role: "admin", org_role: "admin" }, TOSHMATOV]);
    await run.page.waitForSelector("#payment-amount");
    await run.page.fill("#payment-amount", "5000");
    await run.page.click('[data-testid="payment-methods"] >> text=Наличные');
    await run.page.waitForSelector('[data-testid="payment-calc"] [role="alert"]');
    assert.equal(plain(await run.page.textContent('[data-testid="payment-blocker"]')), "Чтобы внести оплату, измените данные выше");
    await shot(run.page, "payment-reason", width);
    await run.page.close();
  }
});
