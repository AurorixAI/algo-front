// ALGO-72 пачка S-W (экранные части Г16 W1-W7 + Г15 (1)-(5) по поправке Г17): денежные окна.  Настоящие компоненты в настоящем браузере; ответы сервера играет тест.
// Слова сервера (отказы паузы, «вернуть нечего», пределы) берутся из ОДНОГО файла образцов `tests/fixtures/server-words/server_words_sw.json` и золотого `advance_row_pause_part_refundable.json`: экран показывает их КАК ЕСТЬ.
// Числа руками (ноябрь 2026): аванс 185 000 при уходе; вернуть можно 177 000 при аванс 444 000 (пауза сдвинула первый день); прощение 20 000 -> «Появится долг 20 000», при оплате 5 000 по дороге -> 15 000.
// Кадры: R1C_SHOTS=<папка>, суффикс `-w-<ширина>` (R1C_SUFFIX=x - `-x-<ширина>`, пачка S-X).
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const { setup, plain, F, OWNER, ADMIN } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const X = require("./helpers/paytails-fixture2.cjs");
const P3 = require("./helpers/paydue-part3.cjs");
const { statementServer } = require("./helpers/statement-all-kinds.cjs");
const { toshmatovPreview, TOSHMATOV } = require("./helpers/stage-numbers.cjs");
const { pauseServer, pauseOf, contract, day, dmy, setWorld, currentWorld, FIXTURE_DAY } = require("./helpers/paytails-part16.cjs");

require("./helpers/money1-env.cjs");
const SHOTS = process.env.R1C_SHOTS || "";
const ctx = setup(test);
test.before(() => { if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true }); });
const WORDS = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/server-words/server_words_sw.json"), "utf8"));
const word = (key) => WORDS[key].text;
const WORDS_PART = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/paytails/advance_row_pause_part_refundable.json"), "utf8")).items[0].refundable_text;
const NB = " ";
const sum = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, NB) + NB + "сум";
const isDry = (r) => /dry_run/.test(r.query);
const conflict = (code, message, extra = {}) => ({ status: 409, json: { detail: { code, message, ...extra } } });
const WIDTHS = [1280, 375];
const size = (width) => ({ width, height: width === 375 ? 812 : 900 });
const shot = async (page, name, width, locator = null) => {
  if (!SHOTS) return;
  await page.mouse.move(0, 0); await page.waitForTimeout(250);
  await (locator ?? page.locator('[role="dialog"]').first()).screenshot({ path: path.join(SHOTS, `${name}-${process.env.R1C_SUFFIX || "w"}-${width}.png`) });
};
const dialogText = async (page) => plain(await page.locator('[role="dialog"]').innerText());

// ───────────────────────────────────────── W1: leave / archive send `refundable`, the condition is `allowed`
const advanceLeave = (money = {}, over = {}) => { const row = X.LEAVE_ADVANCE(over); row.money = { ...row.money, refundable: 185000, ...money }; return row; };
async function openLeave(memberships, { post, width = 1280 } = {}) {
  const run = await openPage(ctx.browser, "money2.entry.tsx", X.F.baseServer(X.leaveServer(memberships, post)), size(width));
  await run.page.evaluate(([u]) => window.mount("leave-lines", u), [OWNER]);
  await run.page.waitForSelector('[data-testid="settle-membership"]');
  return run;
}
const settleOf = (run) => run.calls.filter((c) => c.method === "POST" && /\/leave$/.test(c.path)).at(-1)?.body.settle;
const leaveGo = async (run) => { await run.page.getByRole("button", { name: "Убрать из группы" }).click(); await run.page.waitForFunction(() => window.__log.length > 0); };

for (const width of WIDTHS) {
  test(`W1 (${width}) уход с возвратом: предлагается и шлётся `+"`refundable`"+` (аванс 185 000 и вернуть 150 000 - число сервера, не аванс): ярлык, expected_refundable, expected_advance`, async () => {
    const run = await openLeave([advanceLeave({ refundable: 150000 })], { width });
    assert.ok((await dialogText(run.page)).includes(`Вернуть ${sum(150000)}`), "the tile says the refundable of the server");
    await run.page.getByLabel(`Вернуть ${sum(150000)}`).check();
    await run.page.getByRole("radio", { name: "Наличные" }).click();
    await leaveGo(run);
    assert.deepEqual(settleOf(run), [{ membership_id: "m-a", action: "refund", expected_unpaid: 0, expected_advance: 185000, expected_as_of: "2026-11-21", expected_refundable: 150000, method: "cash" }]);
    await run.page.close();
  });

  // S-X 63.5: the frame is made on numbers the server really gives at a leaving (the advance and `refundable` are EQUAL: nothing holds a running period); the test above, with different numbers, stays as the proof of the field
  test(`W1 (${width}) уход с возвратом на равных числах (аванс 185 000 = вернуть 185 000): плитка, ярлык и тело записи; кадр`, async () => {
    const run = await openLeave([advanceLeave({ refundable: 185000 })], { width });
    assert.ok((await dialogText(run.page)).includes(`Вернуть ${sum(185000)}`), "the tile says the refundable of the server (equal to the advance)");
    await run.page.getByLabel(`Вернуть ${sum(185000)}`).check();
    await run.page.getByRole("radio", { name: "Наличные" }).click();
    await shot(run.page, "leave-refund", width);
    await leaveGo(run);
    assert.deepEqual(settleOf(run), [{ membership_id: "m-a", action: "refund", expected_unpaid: 0, expected_advance: 185000, expected_as_of: "2026-11-21", expected_refundable: 185000, method: "cash" }]);
    await run.page.close();
  });

  test(`W1 (${width}) условие «Вернуть» - `+"`allowed`"+` сервера: аванс 185 000, но «refund» не разрешён - плитки нет, «Оставить на счёте» есть; наоборот: разрешён - плитка есть`, async () => {
    const closed = await openLeave([advanceLeave({}, { allowed: ["keep"] })], { width });
    const text = await dialogText(closed.page);
    assert.ok(!text.includes("Вернуть 185"), text);
    assert.ok(text.includes("Оставить на счёте"), text);
    await closed.page.close();
    const open = await openLeave([advanceLeave({}, { allowed: ["keep", "refund"] })], { width });
    assert.ok((await dialogText(open.page)).includes("Вернуть 185"), "allowed has refund: the tile is there");
    await open.page.close();
  });
}

test("W1 409 BALANCE_CHANGED с fresh.refundable: окно остаётся, проба читается заново, второе нажатие шлёт НОВЫЙ refundable 150 000; fresh.refundable разобран", async () => {
  const memberships = [advanceLeave()];
  let writes = 0;
  const run = await openLeave(memberships, { post: () => {
    writes += 1;
    if (writes > 1) return { json: X.LEAVE_RESULT_DEBT };
    memberships[0] = advanceLeave({ refundable: 150000 });
    return conflict("BALANCE_CHANGED", word("balance_changed_leave"), { fresh: [{ membership_id: "m-a", debt: 0, advance: 185000, refundable: 150000 }] });
  } });
  await run.page.getByLabel(`Вернуть ${sum(185000)}`).check();
  await run.page.getByRole("radio", { name: "Наличные" }).click();
  await run.page.getByRole("button", { name: "Убрать из группы" }).click();
  await run.page.waitForSelector('[data-testid="balance-stale"]');
  await run.page.waitForFunction(() => /Вернуть 150/.test(document.querySelector('[role="dialog"]')?.innerText.replace(/\s/g, " ") ?? ""));
  assert.equal(run.calls.filter((c) => c.method === "POST").length, 1, "nothing written by the refusal");
  await run.page.getByLabel(`Вернуть ${sum(150000)}`).check();
  await run.page.getByRole("radio", { name: "Наличные" }).click();
  await run.page.getByRole("button", { name: "Убрать из группы" }).click();
  await run.page.waitForFunction(() => window.__log.some((line) => String(line).startsWith("left:")));
  assert.equal(settleOf(run)[0].expected_refundable, 150000, "the second press carries the number the window shows now");
  await run.page.close();
});

test("W1 архив ученика: возврат шлёт тот же refundable, условие - allowed", async () => {
  const run = await openPage(ctx.browser, "money2.entry.tsx", X.F.baseServer(X.archiveServer([advanceLeave({ refundable: 150000 })])), size(1280));
  await run.page.evaluate(() => window.mount("archive-lines", { role: "owner", org_role: "owner" }, { groupNames: ["Математика 7"] }));
  await run.page.waitForSelector('[data-testid="settle-membership"]');
  await run.page.getByLabel(`Вернуть ${sum(150000)}`).check();
  await run.page.getByRole("radio", { name: "Наличные" }).click();
  await run.page.getByRole("button", { name: "В архив" }).click();
  await run.page.waitForFunction(() => window.__log.length > 0);
  assert.equal(run.calls.find((c) => c.method === "POST").body.settle[0].expected_refundable, 150000);
  await run.page.close();
});

// ───────────────────────────────────────── the window «Вернуть»: W2/Г15(3) words once, W3, W4
async function openRefund(server, row, width = 1280) {
  const run = await openPage(ctx.browser, "money2.entry.tsx", server, size(width));
  await run.page.evaluate(([u, p]) => window.mount("refund", u, p), [OWNER, { row }]);
  await run.page.waitForSelector('[data-testid="refund-refundable"]');
  return run;
}
const refundPosts = (run) => run.calls.filter((c) => c.method === "POST" && /\/refunds$/.test(c.path));
const fillRefund = async (page) => { await page.click('[role="radio"]:has-text("Наличные")'); await page.fill("#refund-reason", "ученик ушёл"); };

for (const width of WIDTHS) {
  test(`Г15(3)/W2 (${width}) аванс 444 000, вернуть можно 0: слова сервера стоят ОДИН раз, строки причины «Возвращать нечего» у кнопки нет, кнопка закрыта, запроса нет`, async () => {
    const run = await openRefund(() => null, { advance: 444000, refundable: 0, refundable_text: word("refund_zero") }, width);
    const { page } = run;
    assert.equal(plain(await page.textContent('[data-testid="refund-words"]')), plain(word("refund_zero")), "the words as they came");
    assert.equal(await page.locator('[data-testid="refund-submit"]').isDisabled(), true);
    assert.equal(await page.locator('[data-testid="refund-why"]').count(), 0, "no second line under the words of the server");
    assert.ok(!(await dialogText(page)).includes("Возвращать нечего"), "not said twice");
    assert.ok(await page.getByRole("button", { name: /Отмена|Закрыть/ }).count() > 0, "the way out stays");
    assert.equal(refundPosts(run).length, 0);
    await shot(page, "refund-zero", width);
    await page.close();
  });

  test(`Г15(3) (${width}) вернуть можно 0 и слов сервера нет: причина «Возвращать нечего» остаётся у кнопки (иначе кнопка закрыта молча)`, async () => {
    const run = await openRefund(() => null, { advance: 0, refundable: 0, refundable_text: null }, width);
    assert.equal(plain(await run.page.textContent('[data-testid="refund-why"]')), "Возвращать нечего");
    await run.page.close();
  });

  test(`W3 (${width}) после отказа REFUND_EXCEEDS_ADVANCE окно берёт refundable отказа новым пределом: «Можно вернуть» 177 000 (число), слова строки спрятаны, слова сервера видны один раз, кнопка закрыта без второй строки; 177 000 - проходит с expected_refundable 177 000`, async () => {
    let first = true;
    const run = await openRefund(F.baseServer((r) => {
      if (r.method === "POST" && /\/refunds$/.test(r.path)) {
        if (first) { first = false; return { status: 422, json: { detail: { code: "REFUND_EXCEEDS_ADVANCE", message: word("refund_exceeds_177"), refundable: 177000 } } }; }
        return { status: 201, json: { refund: { id: "rf1", amount: 177000, receipt_no: 1 }, row: { membership_id: "m-a", advance: 267000, refundable: 0, debt: 0 } } };
      }
      return null;
    }), { advance: 444000, refundable: 200000, refundable_text: WORDS_PART }, width);
    const { page } = run;
    assert.equal(plain(await page.textContent('[data-testid="refund-refundable"]')), "200 000 сум");
    assert.equal(plain(await page.inputValue("#refund-amount")), "200 000");
    await fillRefund(page);
    await page.click('[data-testid="refund-submit"]');
    await page.waitForFunction(() => document.querySelector('[data-testid="refund-refundable"]')?.textContent.replace(/\s/g, "") === "177000сум");
    assert.equal(plain(await page.textContent('[data-testid="refund-refundable"]')), "177 000 сум", "the limit is the number of the refusal");
    assert.equal(await page.locator('[data-testid="refund-words"]').count(), 0, "the words of the row speak of the old number: hidden");
    assert.ok((await dialogText(page)).includes(word("refund_exceeds_177")), "the sentence of the server stands");
    assert.equal(((await dialogText(page)).match(/не больше 177/g) ?? []).length, 1, "the refusal is said once");
    assert.equal(await page.locator('[data-testid="refund-submit"]').isDisabled(), true, "200 000 is over the new limit");
    assert.equal(await page.locator('[data-testid="refund-why"]').count(), 0);
    await shot(page, "refund-refused-limit", width);
    await page.fill("#refund-amount", "177 000");
    assert.equal(await page.locator('[data-testid="refund-submit"]').isDisabled(), false);
    await page.click('[data-testid="refund-submit"]');
    await page.waitForFunction(() => window.__log.includes("done"));
    assert.equal(refundPosts(run).length, 2);
    assert.equal(refundPosts(run)[1].body.amount, 177000);
    assert.equal(refundPosts(run)[1].body.expected_refundable, 177000, "the second write is checked against the number of the refusal");
    await page.close();
  });
}

for (const [width, wide] of [[1280, true], [375, false]]) {
  test(`W4 (${width}) окно возврата ${wide ? "на широком экране - фокус в поле суммы" : "на телефоне - БЕЗ автофокуса на сумме (клавиатура не закрывает «Можно вернуть» и слова)"}`, async () => {
    const run = await openRefund(() => null, { advance: 444000, refundable: 177000, refundable_text: WORDS_PART }, width);
    await run.page.waitForTimeout(300);
    const focused = await run.page.evaluate(() => document.activeElement?.id ?? "");
    assert.equal(focused === "refund-amount", wide, `activeElement = «${focused}»`);
    await shot(run.page, "refund-focus", width);
    await run.page.close();
  });
}

// ───────────────────────────────────────── W5: a transfer into a closed month
const CLOSED = { month: "2026-11", teacherId: "t1", teacherName: "Эргашев К.", closedOn: "2026-12-03", sheetId: "sh1" };
const CLOSED_TEXT = "Это изменение меняет зарплату за ноябрь 2026 (Эргашев К.), а она уже сохранена 03.12.2026. Сначала переоткройте месяц — это делает владелец или администратор с доступом к деньгам.";
async function openTransfer(server, width, user = { role: "owner", org_role: "owner" }) {
  const run = await openPage(ctx.browser, "money2.entry.tsx", F.baseServer(server, F.SHORT), size(width));
  await run.page.evaluate(([u, p]) => window.mount("assign", u, p), [user, { moneyAvailable: true, sourceGroups: [F.SOURCES[0]], excludeGroupIds: ["ga"] }]);
  await run.page.click('[data-testid="assign-group-card"][data-group="gt"] [data-testid="group-card-name"]');
  return run;
}
for (const width of WIDTHS) {
  test(`W5 (${width}) перевод в закрытый месяц у роли БЕЗ права переоткрыть: у кнопки «Месяц закрыт: переоткрыть может владелец или администратор с доступом к деньгам», без «сначала переоткройте его»`, async () => {
    const run = await openTransfer((r) => (r.path === "/auth/org/groups/gt/students/st1" ? conflict("PERIOD_CLOSED", CLOSED_TEXT, { ...CLOSED, can_reopen: false }) : null), width, ADMIN);
    const { page } = run;
    await page.waitForSelector('[data-testid="closed-month-notice"]');
    assert.equal(plain(await page.textContent('[data-testid="assign-why"]')), plain(word("closed_month_no_right")));
    assert.ok(!(await dialogText(page)).includes("сначала переоткройте его"), "the way out of the one who may not is not promised");
    assert.equal(await page.locator('[data-testid="assign-submit"]').isDisabled(), true);
    await shot(page, "transfer-closed-no-right", width);
    await page.close();
  });

  test(`W5 (${width}) тот же перевод у роли С правом переоткрыть (can_reopen): «Месяц закрыт: сначала переоткройте его»`, async () => {
    const run = await openTransfer((r) => (r.path === "/auth/org/groups/gt/students/st1" ? conflict("PERIOD_CLOSED", CLOSED_TEXT, { ...CLOSED, can_reopen: true }) : null), width);
    await run.page.waitForSelector('[data-testid="closed-month-notice"]');
    assert.equal(plain(await run.page.textContent('[data-testid="assign-why"]')), "Месяц закрыт: сначала переоткройте его");
    await shot(run.page, "transfer-closed-can-reopen", width);
    await run.page.close();
  });
}

// ───────────────────────────────────────── W6: «Внести оплату» - the way out only where typed data can change the refusal
async function openTill(preview, width, user = { role: "admin", org_role: "admin" }) {
  const run = await openPage(ctx.browser, "money.entry.tsx", (r) => (r.method === "GET" && r.path === "/auth/org/memberships/m1/payments/preview" ? preview(r) : null), { ...size(width), today: "2026-12-15" });
  await run.page.evaluate(([u, membership]) => window.mount("till", u, { membership }), [user, TOSHMATOV]);
  await run.page.waitForSelector("#payment-amount");
  await run.page.fill("#payment-amount", "5000");
  await run.page.click('[data-testid="payment-methods"] >> text=Наличные');
  await run.page.waitForSelector('[data-testid="payment-calc"] [role="alert"]');
  return run;
}
for (const width of WIDTHS) {
  test(`W6 (${width}) отказ расчёта от введённых данных (BACKDATE_OWNER_ONLY - дата записи): «Чтобы внести оплату, измените данные выше»`, async () => {
    const run = await openTill((r) => (/amount=5000(&|$)/.test(r.query) ? { status: 403, json: { detail: { code: "BACKDATE_OWNER_ONLY", message: "Запись старше 7 дней вносит владелец" } } } : { json: toshmatovPreview(Number(/amount=(\d+)/.exec(r.query)?.[1]) || null) }), width);
    assert.equal(plain(await run.page.textContent('[data-testid="payment-blocker"]')), "Чтобы внести оплату, измените данные выше");
    await shot(run.page, "payment-refused-by-data", width);
    await run.page.close();
  });

  test(`W6 (${width}) отказ расчёта НЕ от введённых данных (нет права на деньги, ISSUED_NEEDS_MONEY_RIGHT): слов «измените данные выше» нет, причина - в блоке выше`, async () => {
    const run = await openTill((r) => (/amount=5000(&|$)/.test(r.query) ? { status: 403, json: { detail: { code: "ISSUED_NEEDS_MONEY_RIGHT", message: "Это изменение создаёт долг у ученика. Подтвердить его может владелец или администратор с доступом к деньгам" } } } : { json: toshmatovPreview(Number(/amount=(\d+)/.exec(r.query)?.[1]) || null) }), width);
    const why = plain(await run.page.textContent('[data-testid="payment-blocker"]'));
    assert.ok(!/измените данные/.test(why), `no way out is promised: «${why}»`);
    assert.ok(why.length > 3, "the off button still says why");
    assert.equal(await run.page.locator('[data-testid="payment-submit"], button:has-text("Внести")').first().isDisabled(), true);
    await shot(run.page, "payment-refused-no-way", width);
    await run.page.close();
  });
}

// ───────────────────────────────────────── W7: the stand of the cancel of a forgiveness - numbers agree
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
  test(`W7/Г15(1) (${width}) отмена прощения 20 000: блок «Появится долг 20 000 сум» (не больше прощённого); оплата 5 000 по дороге - список изменился: 15 000; следующее нажатие несёт 15 000`, async () => {
    const run = await openWriteoffVoid([
      conflict("ISSUED_DEBTS_REQUIRED", "Изменение создаёт долг у ученика. Проверьте список и подтвердите его", { issued: issued(20000) }),
      conflict("ISSUED_DEBTS_CHANGED", "Список долгов изменился: проверьте новый список и подтвердите его", { issued: issued(15000, "b") }),
    ], width);
    const { page } = run;
    const press = () => page.locator('[role="dialog"] button[type="submit"]').click();
    await press();
    await page.waitForFunction(() => /Появится долг 20/.test(document.querySelector('[role="dialog"]')?.innerText.replace(/\s/g, " ") ?? ""));
    assert.match(await dialogText(page), /Появится долг 20 000 сум/);
    assert.ok(!/177|150 000/.test(await dialogText(page)), "no number bigger than the forgiven 20 000");
    await shot(page, "writeoff-void-required", width);
    await press();
    await page.waitForFunction(() => /Появится долг 15/.test(document.querySelector('[role="dialog"]')?.innerText.replace(/\s/g, " ") ?? ""));
    assert.match(await dialogText(page), /Список долгов изменился/);
    await shot(page, "writeoff-void-changed", width);
    await press();
    await page.waitForSelector("#record-void-form", { state: "detached" });
    const posts = voidPosts(run);
    assert.equal(posts.length, 3);
    assert.deepEqual(posts[1].body.confirmDebts, [{ membershipId: "m-a", debt: 20000 }]);
    assert.deepEqual(posts[2].body.confirmDebts, [{ membershipId: "m-a", debt: 15000 }]);
    await page.close();
  });
}

// ───────────────────────────────────────── W7: the windows of a pause - the words of the server with the sum, the cancel with `PAUSE_BREAKS_REFUND`
const withWorld = (fn) => async () => { setWorld(FIXTURE_DAY); return fn(); };
const openPause = async (server, width) => {
  const run = await openPage(ctx.browser, "money2.entry.tsx", server, { ...size(width), today: currentWorld() });
  await run.page.evaluate(([u, p]) => window.mount("pause", u, p), [OWNER, { moneyAvailable: true }]);
  return run;
};
for (const width of WIDTHS) {
  test(`W7 (${width}) создание паузы: слова отказа PAUSE_BREAKS_REFUND с суммой - из образца сервера, как есть`, withWorld(async () => {
    const answer = contract("pause_probe_create_week");
    const run = await openPause(pauseServer({ pauses: [], create: () => conflict("PAUSE_BREAKS_REFUND", word("pause_breaks_refund_create")) }), width);
    await run.page.waitForSelector("#pause-first");
    await run.page.fill("#pause-first", dmy(answer.pause.first_day)); await run.page.fill("#pause-last", dmy(answer.pause.last_day));
    await run.page.fill("#pause-reason", "уехал");
    await run.page.waitForFunction((words) => document.querySelector('[data-testid="pause-calc"]')?.textContent.trim() === words, word("pause_breaks_refund_create"));
    assert.equal(plain(await run.page.textContent('[data-testid="pause-calc"]')), plain(word("pause_breaks_refund_create")));
    await shot(run.page, "pause-refused-create", width);
    await run.page.close();
  }));

  // S-X 63.8: the EDIT of a pause (it is cut short - PATCH) says the same words as the creation («с новой паузой»); the CANCEL has its own («без этой паузы») - the two samples differ
  test(`W7/S-X 63.8 (${width}) ПРАВКА паузы (закончить досрочно): проба отказана PAUSE_BREAKS_REFUND - слова создания/правки «с новой паузой» из образца сервера, как есть, кнопка закрыта; слова отмены - другие`, withWorld(async () => {
    assert.notEqual(word("pause_breaks_refund_create"), word("pause_breaks_refund_cancel"), "create / edit and cancel have their own words");
    assert.match(word("pause_breaks_refund_create"), /с новой паузой/);
    assert.match(word("pause_breaks_refund_cancel"), /без этой паузы/);
    const running = pauseOf("pr", day(-2), day(3));
    const run = await openPause(pauseServer({ pauses: [running], end: (r) => (isDry(r) ? conflict("PAUSE_BREAKS_REFUND", word("pause_breaks_refund_create")) : { json: { pause: running, impact: null, row: null } }) }), width);
    await run.page.waitForSelector('[data-testid="pause-end"]');
    await run.page.locator('[data-testid="pause-end"]').first().click();
    await run.page.waitForSelector('[data-testid="pause-act-effects"]');
    assert.equal(plain(await run.page.textContent('[data-testid="pause-act-effects"]')), plain(word("pause_breaks_refund_create")), "the words of the server as they came");
    assert.equal(await run.page.locator('[data-testid="pause-act-confirm"]').isDisabled(), true, "the edit cannot be confirmed");
    assert.equal(run.calls.filter((c) => c.method === "PATCH" && !isDry(c)).length, 0, "nothing was written");
    await shot(run.page, "pause-refused-edit", width);
    await run.page.close();
  }));

  test(`W7/Г15(5) (${width}) ОТМЕНА паузы: проба отказана PAUSE_BREAKS_REFUND - слова сервера у действия, кнопка подтверждения закрыта, «Повторить» нет, окно открыто`, withWorld(async () => {
    const running = pauseOf("pr", day(-2), day(3));
    const run = await openPause(pauseServer({ pauses: [running], void: (r) => (isDry(r) ? conflict("PAUSE_BREAKS_REFUND", word("pause_breaks_refund_cancel")) : { json: { pause: running, impact: null, row: null } }) }), width);
    await run.page.waitForSelector('[data-testid="pause-void"]');
    await run.page.locator('[data-testid="pause-void"]').first().click();
    await run.page.waitForSelector('[data-testid="pause-act-effects"]');
    assert.equal(plain(await run.page.textContent('[data-testid="pause-act-effects"]')), plain(word("pause_breaks_refund_cancel")), "the words of the server as they came");
    assert.equal(await run.page.locator('[data-testid="pause-act-confirm"]').isDisabled(), true, "the cancel cannot be confirmed");
    assert.equal(await run.page.locator('[data-testid="pause-act-effects"] button').count(), 0, "a repeat cannot change it: no «Повторить»");
    assert.equal(await run.page.locator('[data-testid="pause-act-back"]').isEnabled(), true, "the way back is open");
    assert.equal(run.calls.filter((c) => c.method === "POST" && /\/void$/.test(c.path) && !isDry(c)).length, 0, "nothing was written");
    await shot(run.page, "pause-cancel-refused", width);
    await run.page.close();
  }));

  test(`W7/Г15(5) (${width}) ОТМЕНА паузы: проба прошла, запись отказана PAUSE_BREAKS_REFUND - слова у кнопки, окно открыто, причина на месте, пауза не снята`, withWorld(async () => {
    const running = pauseOf("pr", day(-2), day(3));
    const run = await openPause(pauseServer({ pauses: [running], void: (r) => (isDry(r) ? { json: { pause: running, impact: null, row: null } } : conflict("PAUSE_BREAKS_REFUND", word("pause_breaks_refund_cancel"))) }), width);
    await run.page.waitForSelector('[data-testid="pause-void"]');
    await run.page.locator('[data-testid="pause-void"]').first().click();
    await run.page.fill('[data-testid="pause-act-reason"]', "ошиблись");
    await run.page.locator('[data-testid="pause-act-confirm"]').click();
    await run.page.waitForSelector('[data-testid="pause-error"]');
    assert.equal(plain(await run.page.textContent('[data-testid="pause-error"]')), plain(word("pause_breaks_refund_cancel")));
    assert.equal(await run.page.locator('[data-testid="pause-card-acting"]').count(), 1, "the window stays on the action");
    assert.equal(await run.page.inputValue('[data-testid="pause-act-reason"]'), "ошиблись");
    await shot(run.page, "pause-cancel-refused-write", width);
    await run.page.close();
  }));
}
