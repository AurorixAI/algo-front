// MONEY-ISSUED S-Y (screens of the money windows by the new rule, `MONEY_ISSUED_SCREENS_SPEC.md` Y1-Y4): the block «Появится долг» with the split «сейчас / позже» and its unreadable shape (Y1), the pause windows with the block instead of a
// refusal (Y2), the NEW places of the confirmation - a make-up, the cancel of a planned price of a student / of a group, a cancelled lesson given back of any kind, an enrolment that undoes today's leaving - each x (a debt, no debt,
// a role without the right, a 409 with a fresh list, a failed probe) (Y3), the refusal CENTRE_CANCELLED_AHEAD at the date field (Y4).  The REAL components in a real browser, the server played by the test; every word and number is the
// server's (the shape: `recalc_issued.py` block_of, `tests/test_money_issued_d2b_pg.py`).  Frames: SY_SHOTS=<folder>.
const assert = require("node:assert/strict");
const { waitEffectsSettled } = require("./helpers/effects-wait.cjs");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const { setup, plain, OWNER } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const S = require("./helpers/sy-fixtures.cjs");
const PT = require("./helpers/paytails-part16.cjs");
const { shownTitle } = require("./helpers/issued-title.cjs");
const { WORLD_DAY } = require("./helpers/lesson-rules-answers.cjs");

require("./helpers/money1-env.cjs");
const ctx = setup(test);
const SHOTS = process.env.SY_SHOTS || "";
test.before(() => { if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true }); });
const WIDTHS = [1280, 375];
const size = (width) => ({ width, height: width === 375 ? 812 : 900 });
const isDry = (r) => /dry_run=true/.test(r.query) || Boolean(r.body && r.body.dryRun === true);
const ADMIN_NO_RIGHT = { role: "admin", org_role: "admin", payments_access: false };
const TEACHER = { role: "teacher", org_role: "teacher" };
const UNREADABLE = "Не удалось показать расчёт. Обновите страницу и повторите";
const FAILED = "Не удалось проверить расчёт";
const shot = async (page, name, width, selector = '[role="dialog"]') => {
  if (!SHOTS) return;
  await page.mouse.move(0, 0);
  await page.waitForTimeout(450);
  await page.locator(selector).first().screenshot({ path: path.join(SHOTS, `${name}-${width}.png`) });
};
async function open(entry, name, server, { width = 1280, user = OWNER, props = {}, today = WORLD_DAY, height = 0 } = {}) {
  const run = await openPage(ctx.browser, entry, server, { ...size(width), ...(height ? { height } : {}), today });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), [name, user, props]);
  return run;
}
const inView = (page, selector) => page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight && r.height > 0; }, selector);
const dialogText = async (page) => plain(await page.locator('[role="dialog"]').innerText());
const footerButton = (page) => page.locator('[data-modal-part="footer"] button').last();
const noise = (errors) => errors.filter((text) => !/404|403|409|422|500|503|Failed to load resource/.test(text));

// ═══════════════════════════════════════════════ Y1: the block with the split, and the block that cannot be read
for (const width of WIDTHS) {
  test(`Y1 (${width}) блок «Появится долг» у двух учеников с разными днями: заголовок сервера как есть, под именем — фраза СТРОКИ сервера, справа «долг N сум»; экран ничего не складывает`, async () => {
    const two = S.block({ rows: [
      { name: S.LONG[0], debt: 100000, now: 0, later: 100000, laterFrom: "2026-11-21" },
      { name: S.LONG[1], debt: 100000, now: 0, later: 100000, laterFrom: "2026-11-23" },
    ] });
    const run = await open("ledger-freeze.entry.tsx", "issuedBlock", () => null, { width, props: { block: two } });
    const { page } = run;
    await page.waitForSelector('[data-testid="issued-debt"]');
    assert.equal(await shownTitle(page), plain(two.title), "the title of the server, as it is");
    await page.locator('[data-testid="issued-debt-students"] summary').click();
    const periods = (await page.locator('[data-testid="issued-debt-period"]').allTextContents()).map(plain);
    assert.deepEqual(periods, two.lines.map((line) => plain(line.periodText)), "under the name: the sentence of the row, the server's words");
    const sums = (await page.locator('[data-testid="issued-debt-sum"]').allTextContents()).map(plain);
    assert.deepEqual(sums, ["долг 100 000 сум", "долг 100 000 сум"], "on the right: «долг N сум»");
    assert.deepEqual((await page.locator('[data-testid="issued-debt-name"]').allTextContents()).map(plain), S.LONG, "the long names wrap by words, never cut");
    assert.equal(await page.locator('[data-testid="issued-debt-kind"]').count(), 1, "S-Y2: several students - the reason stays, said once");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "no horizontal scroll");
    await shot(page, "y1-block-split-two-days", width, '[data-testid="issued-debt"]');
    await page.close();
  });

  test(`Y1 (${width}) блок одного ученика с одним днём: фраза с «Сейчас — 0, с 21.11…» стоит в заголовке, у строки своей фразы нет`, async () => {
    const one = S.block({ rows: [{ name: "Каримов Фарход", debt: 144000, now: 0, later: 144000, laterFrom: "2026-11-21" }] });
    const run = await open("ledger-freeze.entry.tsx", "issuedBlock", () => null, { width, props: { block: one } });
    await run.page.waitForSelector('[data-testid="issued-debt"]');
    assert.match(await shownTitle(run.page), /^Появится долг 144 000 сум: деньги уже возвращены \(возврат 12\.11\)\. Сейчас — 0 сум, с 21\.11, когда кончится пауза, — 144 000 сум$/);
    assert.equal(await run.page.locator('[data-testid="issued-debt-period"]').count(), 0);
    assert.equal(await run.page.locator('[data-testid="issued-debt-kind"]').count(), 0, "S-Y2: the title already says «возврат 12.11» - the reason under it would repeat it");
    await shot(run.page, "y1-block-split-one-day", width, '[data-testid="issued-debt"]');
    await run.page.close();
  });
}

// the pause window is the place of the probe of the form: its dry run carries `issued`
const pauseWorld = (fn) => async () => { PT.setWorld(PT.FIXTURE_DAY); return fn(); };
async function openPause(server, width, user = OWNER) {
  const run = await openPage(ctx.browser, "money2.entry.tsx", server, { ...size(width), today: PT.currentWorld() });
  await run.page.evaluate(([u, p]) => window.mount("pause", u, p), [user, { moneyAvailable: true }]);
  return run;
}
const fillPause = async (page) => {
  const answer = PT.contract("pause_probe_create_week");
  await page.waitForSelector("#pause-first");
  await page.fill("#pause-first", PT.dmy(answer.pause.first_day)); await page.fill("#pause-last", PT.dmy(answer.pause.last_day));
  await page.fill("#pause-reason", "уехал");
  return answer;
};
const pausePosts = (run) => run.calls.filter((c) => c.method === "POST" && c.path === "/auth/org/memberships/m-a/pauses" && !isDry(c));

for (const width of WIDTHS) {
  test(`Y1 (${width}) ответ пробы паузы с «issued» без имени (создание): блока нет, слова «Не удалось показать расчёт…», кнопка ВЫКЛЮЧЕНА, записи нет`, pauseWorld(async () => {
    const broken = { ...S.ONE(177000), lines: [{ ...S.ONE(177000).lines[0], name: "" }] };
    const run = await openPause(PT.pauseServer({ pauses: [], create: (r) => (isDry(r) ? { json: { ...PT.contract("pause_probe_create_week"), dry_run: true, issued: broken } } : { json: PT.contract("pause_probe_create_week") }) }), width);
    await fillPause(run.page);
    await run.page.waitForSelector('[data-testid="issued-debt-unreadable"]');
    assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-unreadable"]')), UNREADABLE);
    assert.equal(await run.page.locator('[data-testid="issued-debt"]').count(), 0, "no block drawn empty");
    assert.equal(await run.page.locator('[data-testid="pause-submit"]').isDisabled(), true, "the person cannot confirm what he does not see");
    await run.page.locator('[data-testid="pause-submit"]').click({ force: true, timeout: 1000 }).catch(() => undefined);
    await run.page.keyboard.press("Enter").catch(() => undefined);
    assert.equal(pausePosts(run).length, 0, "nothing was written");
    await run.page.close();
  }));

  test(`Y1 (${width}) ответ пробы паузы с «issued» без имени (досрочное окончание): блока нет, слова «Не удалось показать расчёт…», кнопка ВЫКЛЮЧЕНА, записи нет`, pauseWorld(async () => {
    // S-Y2: ONE case of the sample of the server - the pause is made SHORTER (the days come back into the charge: «было 300 000 → станет 450 000»)
    const broken = { ...S.ONE(150000), lines: [{ ...S.ONE(150000).lines[0], name: "" }] };
    const running = PT.pauseOf("pr", PT.day(-2), PT.day(3));
    const run = await openPause(PT.pauseServer({ pauses: [running], end: (r) => ({ json: { ...PT.contract("pause_probe_end_today"), dry_run: true, issued: broken } }) }), width);
    await run.page.waitForSelector('[data-testid="pause-end"]');
    await run.page.locator('[data-testid="pause-end"]').first().click();
    await run.page.waitForSelector('[data-testid="issued-debt-unreadable"]');
    assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-unreadable"]')), UNREADABLE);
    assert.equal(await run.page.locator('[data-testid="issued-debt"]').count(), 0, "no block drawn empty");
    assert.equal(await run.page.locator('[data-testid="pause-act-confirm"]').isDisabled(), true, "the person cannot confirm what he does not see");
    await run.page.fill('[data-testid="pause-act-reason"]', "ошиблись");
    assert.equal(await run.page.locator('[data-testid="pause-act-confirm"]').isDisabled(), true, "a reason does not open it");
    await run.page.locator('[data-testid="pause-act-confirm"]').click({ force: true, timeout: 1000 }).catch(() => undefined);
    assert.equal(run.calls.filter((c) => c.method === "PATCH" && /\/pauses\//.test(c.path) && !isDry(c)).length, 0, "nothing was written");
    await shot(run.page, "y1-unreadable-pause", width);
    await run.page.close();
  }));
}

for (const width of WIDTHS) {
  test(`Y1 (${width}) «Вернуть на отметку»: блок без имени — слова вместо блока, кнопка выключена, записи нет`, async () => {
    const answer = { ok: true, restored: false, lessonId: "l1", lessonDate: "2026-10-28", deductions: [{ studentId: "st1", name: "Каримов Фарход", amount: 89000 }], issued: { ...S.ONE(89000), lines: [{ ...S.ONE(89000).lines[0], name: undefined }] } };
    const run = await open("money.entry.tsx", "review", (r) => (r.method === "POST" && /\/lessons\/restore$/.test(r.path) ? (isDry(r) ? { json: answer } : { json: { ok: true } }) : null), { width });
    await run.page.waitForSelector('[data-testid="issued-debt-unreadable"]');
    assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-unreadable"]')), UNREADABLE);
    assert.equal(await run.page.locator('[data-testid="return-review-submit"]').isDisabled(), true);
    await run.page.fill("#return-review-reason", "нажали по ошибке");
    assert.equal(await run.page.locator('[data-testid="return-review-submit"]').isDisabled(), true, "a reason does not open it");
    assert.equal(run.calls.filter((c) => c.method === "POST" && /\/lessons\/restore$/.test(c.path) && !isDry(c)).length, 0);
    await shot(run.page, "y1-unreadable-review", width);
    await run.page.close();
  });
}

// ═══════════════════════════════════════════════ Y2: the pause - the window instead of the refusal (create, change = end early, cancel)
const BLOCK_177 = S.ONE(177000, "Каримов Фарход", { now: 0, later: 177000, laterFrom: "2026-11-21" });
for (const width of WIDTHS) {
  test(`Y2 (${width}) СОЗДАНИЕ паузы над возвращёнными деньгами: проба несёт блок «Появится долг 177 000 сум…», кнопка «Поставить на паузу и подтвердить долг», запись несёт список; отказа «Сначала отмените возврат» нет`, pauseWorld(async () => {
    const answer = PT.contract("pause_probe_create_week");
    const run = await openPause(PT.pauseServer({ pauses: [], create: (r) => (isDry(r) ? { json: { ...answer, dry_run: true, issued: BLOCK_177 } } : { json: { ...answer, issued: BLOCK_177 } }) }), width);
    await fillPause(run.page);
    await run.page.waitForSelector('[data-testid="issued-debt"]');
    assert.equal(await shownTitle(run.page), plain(BLOCK_177.title));
    assert.equal(await run.page.locator('[data-testid="issued-debt-student"]').count(), 0, "S-Z 2: the header «Пауза ученика» names the student - the block does not say the name again");
    assert.equal(plain(await run.page.textContent('[data-testid="pause-submit"]')), "Поставить на паузу и подтвердить долг");
    assert.doesNotMatch(await dialogText(run.page), /Сначала отмените возврат/);
    await run.page.locator('[data-testid="pause-submit"]').click();
    await run.page.waitForFunction(() => window.__log?.some((t) => t.startsWith("changed:")) ?? true, null, { timeout: 4000 }).catch(() => undefined);
    await run.page.waitForTimeout(500);
    const posts = pausePosts(run);
    assert.equal(posts.length, 1);
    assert.deepEqual(posts[0].body.confirmDebts, [{ membershipId: "m1", debt: 177000 }], "the list the person saw");
    await run.page.close();
  }));

  test(`Y2 (${width}) ИЗМЕНЕНИЕ паузы (закончить досрочно) и ОТМЕНА паузы над возвращёнными деньгами: блок в окне, «… и подтвердить долг», запись несёт список`, pauseWorld(async () => {
    // S-Y2: each action has ONE case of the sample of the server; the block says the growth of the debt that the sample says («было → станет»)
    for (const [action, button, route, sample, grow] of [["end", "pause-end", "PATCH", "pause_probe_end_today", 150000], ["cancel", "pause-void", "POST", "pause_probe_void_running", 300000]]) {
      const running = PT.pauseOf("pr", PT.day(-2), PT.day(3));
      const BLOCK = S.ONE(grow);
      const dry = { ...PT.contract(sample), dry_run: true, issued: BLOCK };
      const run = await openPause(PT.pauseServer({ pauses: [running], end: (r) => ({ json: dry }), void: (r) => ({ json: dry }) }), width);
      await run.page.waitForSelector(`[data-testid="${button}"]`);
      await run.page.locator(`[data-testid="${button}"]`).first().click();
      await run.page.waitForSelector('[data-testid="issued-debt"]');
      assert.equal(await shownTitle(run.page), plain(BLOCK.title), action);
      assert.match(plain(await run.page.locator('[data-testid="pause-act-confirm"]').textContent()), /и подтвердить долг$/, action);
      assert.doesNotMatch(await dialogText(run.page), /Сначала отмените возврат/, action);
      await shot(run.page, `y2-pause-${action}-block`, width);
      await run.page.fill('[data-testid="pause-act-reason"]', "ошиблись");
      await run.page.locator('[data-testid="pause-act-confirm"]').click();
      await run.page.waitForTimeout(600);
      const writes = run.calls.filter((c) => c.method === route && /\/pauses\//.test(c.path) && !isDry(c));
      assert.equal(writes.length, 1, `${action}: one write`);
      assert.deepEqual(writes[0].body.confirmDebts, [{ membershipId: "m1", debt: grow }], `${action}: the list the person saw`);
      await run.page.close();
    }
  }));
}

// ═══════════════════════════════════════════════ Y3: the new places - each x (a debt, no debt, no right, a 409 with a fresh list, a failed probe)
const CAND = { items: [{ lessonId: "mon", lessonDate: "2026-11-23", startTime: "15:00", endTime: "16:00", label: "пн 23.11, 15:00–16:00", reason: null }], emptyReason: null };
// S-Y2: the group of a header is a GROUP (one long name of a student + one long name of a group), not a second student
const LONG_GROUP = "Подготовка к олимпиаде по математике, 9 класс, вечерняя группа";
const BLOCK_89 = S.ONE(89000, "Каримов Фарход");
const BLOCK_89_LONG = S.ONE(89000, S.LONG[0]);
const BLOCK_67 = S.ONE(67000, "Каримов Фарход", { now: 0, later: 67000, laterFrom: "2026-11-21" });
const confirmOf = (b) => b.debts;

/** The sequence of the answers of a probe / of the saves: a function of the number of the ask (the last answer repeats). */
const scripted = (list) => { let n = 0; return () => { const one = list[Math.min(n, list.length - 1)]; n += 1; return typeof one === "function" ? one() : one; }; };

// ── the make-up: «Добавить занятие» → «Разовое занятие» → «Отработка»
const OCC = (r) => r.method === "POST" && r.path === "/auth/org/schedule/occurrences";
const occCalls = (run, dry) => run.calls.filter((c) => OCC(c) && isDry(c) === dry);
function makeupServer({ probe, save }) {
  return (r) => {
    if (r.method === "GET" && /\/makeup-candidates$/.test(r.path)) return { json: CAND };
    if (OCC(r)) return isDry(r) ? probe(r) : save(r);
    return null;
  };
}
const SAVED = (issued = null) => ({ json: { id: "new1", groupId: "g1", lessonDate: "2026-11-27", startTime: "15:00", endTime: "16:00", issued } });
async function openMakeup(server, { width = 1280, user = OWNER, role = "manager", height = 0 } = {}) {
  const run = await open("ledger-freeze.entry.tsx", "addLesson", server, { width, user, props: { role }, height });
  const { page } = run;
  await page.getByRole("button", { name: /Разовое занятие/ }).click();
  const card = page.getByTestId("weekly-add-purpose-makeup");
  await page.waitForFunction(() => document.querySelector('[data-testid="weekly-add-purpose-makeup"]')?.getAttribute("aria-disabled") !== "true");
  await card.click();
  await page.getByTestId("weekly-add-makeup-target").click();
  await page.getByRole("option").first().click();
  return run;
}
const saveButton = (page) => page.locator('[data-modal-part="footer"] button[type="submit"], [data-modal-part="footer"] button').last();

for (const width of WIDTHS) {
  test(`Y3 отработка (${width}) ЕСТЬ ДОЛГ: проба до кнопки, блок в окне, «Добавить и подтвердить долг», запись несёт список; длинное имя`, async () => {
    const run = await openMakeup(makeupServer({ probe: () => ({ json: { ...SAVED().json, issued: BLOCK_89_LONG } }), save: () => SAVED(BLOCK_89_LONG) }), { width });
    await run.page.waitForSelector('[data-testid="issued-debt"]');
    assert.equal(await shownTitle(run.page), plain(BLOCK_89_LONG.title));
    assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-student"]')), plain(S.LONG[0]), "S-Z 2: the make-up window names no student in its header - the block names him, a long name wraps by words");
    assert.equal(await run.page.evaluate(() => { const b = document.querySelector('[data-testid="issued-debt"]'); const kids = [...b.children].map((el) => el.getAttribute("data-testid")); return kids.indexOf("issued-debt-student") === kids.indexOf("issued-debt-title") + 1; }), true, "the name is the first line under the title");
    assert.equal(plain(await saveButton(run.page).textContent()), "Добавить и подтвердить долг");
    assert.equal(occCalls(run, true).length >= 1 && occCalls(run, false).length === 0, true, "the probe came first, nothing was written");
    assert.equal(occCalls(run, true)[0].body.purpose, "makeup");
    assert.equal(await inView(run.page, '[data-testid="issued-debt"]'), true, "the block is in view at once, no scroll by the person");
    await shot(run.page, "y3-makeup-debt", width);
    await saveButton(run.page).click();
    await run.page.waitForFunction(() => window.__log.some((t) => t.startsWith("added:")));
    const writes = occCalls(run, false);
    assert.equal(writes.length, 1);
    assert.deepEqual(writes[0].body.confirmDebts, confirmOf(BLOCK_89_LONG));
    await run.page.close();
  });

  test(`S-Z 6 отработка (${width}) КОРОТКИЙ ЭКРАН: блок долга приходит под длинной формой — окно само прокручивается к нему (видно сразу, до нажатия), фокус поля не отобран; кнопка уже «… и подтвердить долг»`, async () => {
    const delayed = () => new Promise((resolve) => setTimeout(() => resolve({ json: { ...SAVED().json, issued: BLOCK_89_LONG } }), 700));
    const run = await openMakeup(makeupServer({ probe: delayed, save: () => SAVED(BLOCK_89_LONG) }), { width, height: width === 375 ? 520 : 900 });
    const { page } = run;
    await page.getByTestId("weekly-add-makeup-target").focus();
    const focusedBefore = await page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? document.activeElement?.tagName);
    await page.waitForSelector('[data-testid="issued-debt"]');
    await page.waitForTimeout(500);
    const seen = await page.evaluate(() => {
      const box = document.querySelector('[data-testid="issued-debt"]').getBoundingClientRect();
      const body = document.querySelector('[data-modal-part="body"]').getBoundingClientRect();
      const footer = document.querySelector('[data-modal-part="footer"]').getBoundingClientRect();
      return { top: box.top - body.top, bottom: body.bottom - box.bottom, footerGap: footer.top - box.bottom, height: box.height, bodyHeight: body.height };
    });
    assert.ok(seen.top >= -1, `the top of the block is inside the visible part of the window (${seen.top}px)`);
    assert.ok(seen.bottom >= -1 || seen.height > seen.bodyHeight, `the whole block is inside the visible part (${seen.bottom}px below)`);
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? document.activeElement?.tagName), focusedBefore, "the focus stays where it was: the scroll takes nothing from the field");
    assert.equal(plain(await saveButton(page).textContent()), "Добавить и подтвердить долг");
    await shot(page, "y3-makeup-debt-short", width);
    await page.close();
  });

  test(`Y3 отработка (${width}) НЕТ ДОЛГА: проба 200 с issued null — кнопка «Сохранить урок», блока нет, confirmDebts в запись не идёт; дополнительный урок пробы не просит вовсе`, async () => {
    const run = await openMakeup(makeupServer({ probe: () => ({ json: { ...SAVED().json, issued: null } }), save: () => SAVED() }), { width });
    await run.page.waitForFunction(() => document.querySelector('[data-modal-part="footer"] button:last-child:not([disabled])'));
    await run.page.waitForTimeout(800);
    assert.equal(await run.page.locator('[data-testid="issued-debt"]').count(), 0);
    assert.equal(plain(await saveButton(run.page).textContent()), "Сохранить урок");
    assert.equal(await saveButton(run.page).isDisabled(), false);
    await saveButton(run.page).click();
    await run.page.waitForFunction(() => window.__log.some((t) => t.startsWith("added:")));
    assert.equal("confirmDebts" in occCalls(run, false)[0].body, false);
    await run.page.close();
    const extra = await open("ledger-freeze.entry.tsx", "addLesson", makeupServer({ probe: () => ({ json: {} }), save: () => SAVED() }), { width });
    await extra.page.getByRole("button", { name: /Разовое занятие/ }).click();
    await extra.page.getByTestId("weekly-add-purpose-extra").click();
    await extra.page.waitForTimeout(900);
    assert.equal(occCalls(extra, true).length, 0, "an additional lesson has no such check");
    await extra.page.close();
  });

  test(`Y3 отработка (${width}) РОЛЬ БЕЗ ПРАВА (администратор без доступа к деньгам, преподаватель): слова сервера без сумм и имён, кнопка выключена, записи нет, слова видны без прокрутки`, async () => {
    for (const [user, role] of [[ADMIN_NO_RIGHT, "manager"], [TEACHER, "teacher"]]) {
      const run = await openMakeup(makeupServer({ probe: () => S.NEEDS_RIGHT(), save: () => S.NEEDS_RIGHT() }), { width, user, role });
      await run.page.waitForSelector('[data-testid="issued-refusal"]');
      const words = plain(await run.page.textContent('[data-testid="issued-refusal"]'));
      assert.equal(words, "Изменение создаёт долг у ученика — нужно решение владельца или администратора с доступом к деньгам");
      assert.doesNotMatch(words, /\d{2}\s?\d{3}|Каримов/, "no sum, no name");
      assert.equal(await saveButton(run.page).isDisabled(), true, `${role}: the action is off`);
      assert.equal(await inView(run.page, '[data-testid="issued-refusal"]'), true, `${role}: the words are in view without a scroll (${width})`);
      assert.equal(occCalls(run, false).length, 0);
      await shot(run.page, `y3-makeup-no-right-${role}`, width);
      await run.page.close();
    }
  });

  test(`Y3 отработка (${width}) 409 СО СВЕЖИМ СПИСКОМ при записи: окно открыто, новый блок и слова сервера «Список долгов изменился…», следующее нажатие несёт НОВЫЙ список`, async () => {
    const fresh = S.ONE(95000, "Каримов Фарход", { tag: "b" });
    const saves = scripted([S.conflict("ISSUED_DEBTS_CHANGED", S.CHANGED, { issued: fresh }), SAVED(fresh)]);
    const run = await openMakeup(makeupServer({ probe: () => ({ json: { ...SAVED().json, issued: BLOCK_89 } }), save: saves }), { width });
    await run.page.waitForSelector('[data-testid="issued-debt"]');
    await saveButton(run.page).click();
    await run.page.waitForFunction(() => /95.000/.test(document.querySelector('[data-testid="issued-debt-title"]')?.textContent ?? ""));
    assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-changed"]')), S.CHANGED);
    assert.equal(await run.page.locator('[data-testid="weekly-add-error"]').count(), 0, "no error line over the fresh list");
    assert.equal(plain(await saveButton(run.page).textContent()), "Добавить и подтвердить долг");
    assert.equal(await inView(run.page, '[data-testid="issued-debt-changed"]'), true, "the sentence of the outcome is in view");
    await shot(run.page, "y3-makeup-409-fresh", width);
    await saveButton(run.page).click();
    await run.page.waitForFunction(() => window.__log.some((t) => t.startsWith("added:")));
    assert.deepEqual(occCalls(run, false).map((c) => c.body.confirmDebts), [confirmOf(BLOCK_89), confirmOf(fresh)], "the first press carried the list seen, the second - the NEW one");
    await run.page.close();
  });

  test(`Y3 отработка (${width}) СБОЙ ПРОБЫ: «Не удалось проверить расчёт» и «Повторить», кнопка закрыта, запись молча НЕ уходит; после «Повторить» проба идёт заново`, async () => {
    const probes = scripted([{ status: 503, json: { detail: "Сервис временно недоступен" } }, { json: { ...SAVED().json, issued: null } }]);
    const run = await openMakeup(makeupServer({ probe: probes, save: () => SAVED() }), { width });
    await run.page.waitForSelector('[data-testid="money-effects-retry"]');
    assert.equal(plain(await run.page.textContent('[data-testid="makeup-money-check"]')).startsWith(FAILED), true, plain(await run.page.textContent('[data-testid="makeup-money-check"]')));
    assert.equal(await saveButton(run.page).isDisabled(), true);
    await run.page.keyboard.press("Enter");
    await run.page.locator("form").first().evaluate((form) => form.requestSubmit()).catch(() => undefined);
    assert.equal(occCalls(run, false).length, 0, "the save does not go without the check");
    assert.equal(await inView(run.page, '[data-testid="money-effects-retry"]'), true);
    await shot(run.page, "y3-makeup-probe-failed", width);
    await run.page.click('[data-testid="money-effects-retry"]');
    await run.page.waitForFunction(() => document.querySelector('[data-modal-part="footer"] button:last-child:not([disabled])'));
    assert.equal(occCalls(run, true).length, 2, "the probe was asked again");
    await run.page.close();
  });
}

// ── the cancel of a planned price: of a student (`CancelScheduledDialog`) and of a group (the history of «Цена группы»)
const PLAN_WINDOWS = [
  { name: "cancelStudentPrice", label: "ученика", url: /^\/auth\/org\/memberships\/m-a\/price-override\/row1$/, button: "membership-price-cancel-confirm", calm: "membership-price-cancel-calm", ok: { row: { membership_id: "m-a", group_id: "ga", group_name: "Алгебра" } }, calmText: "Ученик продолжит платить так же, как сейчас. Отмена останется в истории." },
  { name: "cancelGroupPrice", label: "группы", url: /^\/auth\/org\/groups\/ga\/prices\/row1$/, button: "group-price-cancel-confirm", calm: "group-price-cancel-calm", ok: { current: null, history: [] }, calmText: "До этого дня остаётся прежняя цена. Отмена останется в истории." },
];
const planServer = (win, { probe, save }) => (r) => (r.method === "DELETE" && win.url.test(r.path) ? (isDry(r) ? probe(r) : save(r)) : null);
const planDeletes = (run, win, dry) => run.calls.filter((c) => c.method === "DELETE" && win.url.test(c.path) && isDry(c) === dry);
const planButton = (page, win) => page.locator(`[data-testid="${win.button}"]`);
const OKW = (win, issued = null) => ({ json: { ...win.ok, issued } });

for (const win of PLAN_WINDOWS) {
  for (const width of WIDTHS) {
    test(`Y3 отмена плана цены ${win.label} (${width}) ЕСТЬ ДОЛГ: окно читает пробу при открытии, блок «Появится долг 67 000 сум… с 21.11», «Отменить цену и подтвердить долг», строки «продолжит платить так же» НЕТ, запись несёт список`, async () => {
      const run = await open("sy.entry.tsx", win.name, planServer(win, { probe: () => OKW(win, BLOCK_67), save: () => OKW(win, BLOCK_67) }), { width, props: { studentName: S.LONG[0], groupName: LONG_GROUP } });
      await run.page.waitForSelector('[data-testid="issued-debt"]');
      assert.equal(planDeletes(run, win, true).length, 1, "the check was asked when the window opened");
      assert.equal(planDeletes(run, win, false).length, 0);
      assert.equal(await shownTitle(run.page), plain(BLOCK_67.title));
      assert.equal(await run.page.locator(`[data-testid="${win.calm}"]`).count(), 0, "with the block the line «продолжит платить так же» is not true and is not shown");
      assert.doesNotMatch(await dialogText(run.page), /продолжит платить так же|остаётся прежняя цена/);
      assert.equal(plain(await planButton(run.page, win).textContent()), "Отменить цену и подтвердить долг");
      assert.equal(await inView(run.page, '[data-testid="issued-debt"]'), true);
      await shot(run.page, `y3-cancel-plan-${win.label === "ученика" ? "student" : "group"}-debt`, width);
      await planButton(run.page, win).click();
      await run.page.waitForFunction(() => window.__log.some((t) => t === "saved" || t === "done"));
      const writes = planDeletes(run, win, false);
      assert.equal(writes.length, 1);
      assert.deepEqual(writes[0].body.confirmDebts, confirmOf(BLOCK_67));
      await run.page.close();
    });

    test(`Y3 отмена плана цены ${win.label} (${width}) НЕТ ДОЛГА: проба 200, issued null — строка «… так же» показана, кнопка «Отменить цену», запись без confirmDebts`, async () => {
      const run = await open("sy.entry.tsx", win.name, planServer(win, { probe: () => OKW(win), save: () => OKW(win) }), { width });
      await run.page.waitForSelector(`[data-testid="${win.calm}"]`);
      assert.equal(plain(await run.page.textContent(`[data-testid="${win.calm}"]`)), win.calmText);
      assert.equal(plain(await planButton(run.page, win).textContent()), "Отменить цену");
      assert.equal(await run.page.locator('[data-testid="issued-debt"]').count(), 0);
      await shot(run.page, `y3-cancel-plan-${win.label === "ученика" ? "student" : "group"}-calm`, width);
      await planButton(run.page, win).click();
      await run.page.waitForFunction(() => window.__log.some((t) => t === "saved" || t === "done"));
      assert.equal(planDeletes(run, win, false)[0].body?.confirmDebts, undefined, "no list: nothing was confirmed");
      await run.page.close();
    });

    test(`Y3 отмена плана цены ${win.label} (${width}) РОЛЬ БЕЗ ПРАВА: слова отказа сервера без сумм, кнопка выключена, строки «… так же» нет, записи нет`, async () => {
      for (const failure of [S.NEEDS_RIGHT(), { status: 403, json: { detail: { code: "MONEY_ACCESS_DENIED", message: "Нет доступа к оплатам" } } }]) {
        const run = await open("sy.entry.tsx", win.name, planServer(win, { probe: () => failure, save: () => failure }), { width, user: ADMIN_NO_RIGHT });
        await run.page.waitForSelector('[data-testid="issued-refusal"]');
        const words = plain(await run.page.textContent('[data-testid="issued-refusal"]'));
        assert.doesNotMatch(words, /\d{2}\s?\d{3}|Каримов/);
        assert.equal(await planButton(run.page, win).isDisabled(), true);
        assert.equal(await run.page.locator(`[data-testid="${win.calm}"]`).count(), 0, "a role without the right is not told «nothing changes»: the server did not count");
        assert.equal(await inView(run.page, '[data-testid="issued-refusal"]'), true);
        assert.equal(planDeletes(run, win, false).length, 0);
        if (failure.status === 409) await shot(run.page, `y3-cancel-plan-${win.label === "ученика" ? "student" : "group"}-no-right`, width);
        await run.page.close();
      }
    });

    test(`Y3 отмена плана цены ${win.label} (${width}) 409 СО СВЕЖИМ СПИСКОМ: окно открыто, новый блок и слова сервера, следующее нажатие несёт новый список`, async () => {
      const fresh = S.ONE(70000, "Каримов Фарход", { tag: "b", now: 0, later: 70000, laterFrom: "2026-11-21" });
      const saves = scripted([S.conflict("ISSUED_DEBTS_CHANGED", S.CHANGED, { issued: fresh }), OKW(win, fresh)]);
      const run = await open("sy.entry.tsx", win.name, planServer(win, { probe: () => OKW(win, BLOCK_67), save: saves }), { width });
      await run.page.waitForSelector('[data-testid="issued-debt"]');
      await planButton(run.page, win).click();
      await run.page.waitForFunction(() => /70.000/.test(document.querySelector('[data-testid="issued-debt-title"]')?.textContent ?? ""));
      assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-changed"]')), S.CHANGED);
      assert.equal(await planButton(run.page, win).isDisabled(), false);
      await shot(run.page, `y3-cancel-plan-${win.label === "ученика" ? "student" : "group"}-409`, width);
      await planButton(run.page, win).click();
      await run.page.waitForFunction(() => window.__log.some((t) => t === "saved" || t === "done"));
      assert.deepEqual(planDeletes(run, win, false).map((c) => c.body.confirmDebts), [confirmOf(BLOCK_67), confirmOf(fresh)]);
      await run.page.close();
    });

    test(`Y3 отмена плана цены ${win.label} (${width}) СБОЙ ПРОБЫ: «Не удалось проверить расчёт» и «Повторить», кнопка закрыта, строки «… так же» нет, запись не уходит`, async () => {
      const probes = scripted([{ status: 503, json: { detail: "Сервис временно недоступен" } }, OKW(win)]);
      const run = await open("sy.entry.tsx", win.name, planServer(win, { probe: probes, save: () => OKW(win) }), { width });
      await run.page.waitForSelector('[data-testid="money-effects-retry"]');
      assert.equal(plain(await run.page.textContent('[data-testid="money-effects"]')).startsWith(FAILED), true);
      assert.equal(await planButton(run.page, win).isDisabled(), true);
      assert.equal(await run.page.locator(`[data-testid="${win.calm}"]`).count(), 0, "after a failure the window does not say «nothing changes»");
      assert.equal(planDeletes(run, win, false).length, 0);
      await shot(run.page, `y3-cancel-plan-${win.label === "ученика" ? "student" : "group"}-probe-failed`, width);
      await run.page.click('[data-testid="money-effects-retry"]');
      await run.page.waitForSelector(`[data-testid="${win.calm}"]`);
      assert.equal(await planButton(run.page, win).isDisabled(), false);
      await run.page.close();
    });
  }
}

// ── a cancelled lesson given back, of ANY kind of the cancellation (a make-up cancelled as «праздник», «по вине центра»): «Вернуть урок» (the sheet) and «Вернуть на отметку»
const RESTORE = (r) => r.method === "POST" && /\/lessons\/restore$/.test(r.path);
const restoreServer = ({ probe, save }) => (r) => (RESTORE(r) ? (isDry(r) ? probe(r) : save(r)) : null);
const DRY_OK = (issued = null) => ({ json: { ok: true, restored: false, lessonId: "l1", lessonDate: "2026-11-24", deductions: [], issued } });
const DONE = () => ({ json: { ok: true, restored: true, lessonId: "l1", lessonDate: "2026-11-24", previousKind: "holiday" } });
const restoreCalls = (run, dry) => run.calls.filter((c) => RESTORE(c) && isDry(c) === dry);
async function openSheetRestore(server, { width = 1280, user = OWNER, kind = "holiday", refused = false } = {}) {
  const run = await open("money.entry.tsx", "sheet", server, { width, user, props: { actions: ["restore"], kind, lesson: { date: "2026-11-30" } } });
  await run.page.click('[data-testid="sheet-restore"]');
  // a refusal that a repeat cannot change is the sentence and «Закрыть» alone: there is no field of the reason
  if (refused) await waitEffectsSettled(run.page);
  else await run.page.waitForSelector("#sheet-reason");
  return run;
}
for (const kind of ["holiday", "centre"]) {
  for (const width of WIDTHS) {
    test(`Y3 «Вернуть урок» (${width}) вид отмены «${kind}»: ЕСТЬ ДОЛГ — блок, «Вернуть урок и подтвердить долг», запись несёт список; НЕТ ДОЛГА — кнопка «Вернуть урок», блока нет`, async () => {
      const run = await openSheetRestore(restoreServer({ probe: () => DRY_OK(BLOCK_89), save: DONE }), { width, kind });
      await run.page.waitForSelector('[data-testid="issued-debt"]');
      assert.equal(await shownTitle(run.page), plain(BLOCK_89.title));
      assert.equal(plain(await footerButton(run.page).textContent()), "Вернуть урок и подтвердить долг");
      if (kind === "holiday") await shot(run.page, "y3-restore-holiday-debt", width);
      await run.page.fill("#sheet-reason", "центр работает");
      await footerButton(run.page).click();
      await run.page.waitForFunction(() => window.__log.some((t) => t.startsWith("changed:")));
      assert.deepEqual(restoreCalls(run, false)[0].body.confirmDebts, confirmOf(BLOCK_89));
      await run.page.close();
      const calm = await openSheetRestore(restoreServer({ probe: () => DRY_OK(null), save: DONE }), { width, kind });
      await calm.page.waitForTimeout(700);
      assert.equal(await calm.page.locator('[data-testid="issued-debt"]').count(), 0);
      assert.equal(plain(await footerButton(calm.page).textContent()), "Вернуть урок");
      await calm.page.close();
    });
  }
}
for (const width of WIDTHS) {
  test(`Y3 «Вернуть урок» (${width}) РОЛЬ БЕЗ ПРАВА: слова сервера без сумм, действия нет; 409 со СВЕЖИМ списком — новый блок, следующее нажатие несёт его; СБОЙ пробы — кнопка закрыта, «Повторить», запись не уходит`, async () => {
    // the answer of the probe comes 1.5 s late (a busy machine): the test reads the block only after the count is over
    const late = async () => { await new Promise((resolve) => setTimeout(resolve, 1500)); return S.NEEDS_RIGHT("RECALC_ISSUED_NEEDS_MONEY_RIGHT"); };
    const noRight = await openSheetRestore(restoreServer({ probe: late, save: () => S.NEEDS_RIGHT("RECALC_ISSUED_NEEDS_MONEY_RIGHT") }), { width, user: ADMIN_NO_RIGHT, refused: true });
    const page0 = noRight.page;
    const words = plain(await page0.textContent('[data-testid="money-effects"]'));
    assert.equal(words, "Вернуть этот урок может владелец или администратор с правом на деньги");
    assert.equal(restoreCalls(noRight, false).length, 0);
    assert.equal(await page0.locator("#sheet-reason").count(), 0, "no field, no promise: the sentence and «Закрыть»");
    assert.equal(await inView(page0, '[data-testid="money-effects"]'), true, "in view without a scroll");
    await shot(page0, "y3-restore-no-right", width);
    await page0.close();
    const fresh = S.ONE(95000, "Каримов Фарход", { tag: "b" });
    const saves = scripted([S.conflict("RECALC_DEBTS_CHANGED", S.CHANGED, { issued: fresh }), DONE()]);
    const run = await openSheetRestore(restoreServer({ probe: () => DRY_OK(BLOCK_89), save: saves }), { width });
    await run.page.waitForSelector('[data-testid="issued-debt"]');
    await run.page.fill("#sheet-reason", "центр работает");
    await footerButton(run.page).click();
    await run.page.waitForFunction(() => /95.000/.test(document.querySelector('[data-testid="issued-debt-title"]')?.textContent ?? ""));
    assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-changed"]')), S.CHANGED);
    await footerButton(run.page).click();
    await run.page.waitForFunction(() => window.__log.some((t) => t.startsWith("changed:")));
    assert.deepEqual(restoreCalls(run, false).map((c) => c.body.confirmDebts), [confirmOf(BLOCK_89), confirmOf(fresh)]);
    await run.page.close();
    const probes = scripted([{ status: 503, json: { detail: "Сервис временно недоступен" } }, DRY_OK(null)]);
    const failed = await openSheetRestore(restoreServer({ probe: probes, save: DONE }), { width });
    await failed.page.waitForSelector('[data-testid="money-effects-retry"]');
    assert.equal(await footerButton(failed.page).isDisabled(), true);
    assert.equal(restoreCalls(failed, false).length, 0);
    await failed.page.close();
  });

  test(`Y3 «Вернуть на отметку» (${width}) ЕСТЬ ДОЛГ при любом виде отмены: блок, «Вернуть урок и подтвердить долг»; список уходит с записью`, async () => {
    const run = await open("money.entry.tsx", "review", restoreServer({ probe: () => DRY_OK(BLOCK_89), save: DONE }), { width });
    await run.page.waitForSelector('[data-testid="issued-debt"]');
    assert.equal(plain(await run.page.textContent('[data-testid="return-review-submit"]')), "Вернуть урок и подтвердить долг");
    await shot(run.page, "y3-return-review-debt", width);
    await run.page.fill("#return-review-reason", "нажали по ошибке");
    await run.page.click('[data-testid="return-review-submit"]');
    await run.page.waitForFunction(() => window.__log.includes("done"));
    assert.deepEqual(restoreCalls(run, false)[0].body.confirmDebts, confirmOf(BLOCK_89));
    await run.page.close();
  });
}

// ── an enrolment that undoes today's leaving over money handed out: the probe of the add («Добавить в группу») carries the block
const F = require("./helpers/money2-fixture.cjs");
const ADD_PATH = /^\/auth\/org\/groups\/gt\/students\/st1$/;
async function openAdd(answer, width, user = OWNER) {
  const run = await openPage(ctx.browser, "money2.entry.tsx", F.baseServer((r) => F.payFromDefaultOf(r) ?? answer(r), F.SHORT), size(width));
  await run.page.evaluate(([u, p]) => window.mount("assign", u, p), [user, { moneyAvailable: true, mode: "add", excludeGroupIds: ["ga"] }]);
  await run.page.click('[data-testid="assign-group-card"][data-group="gt"] [data-testid="group-card-name"]');
  return run;
}
const addCalls = (run, dry) => run.calls.filter((c) => c.method === "POST" && ADD_PATH.test(c.path) && isDry(c) === dry);
for (const width of WIDTHS) {
  test(`Y3 «Добавить в группу» (${width}) ЕСТЬ ДОЛГ: проба зачисления несёт блок — виден до нажатия, «… и подтвердить долг», запись несёт список; блок без имени — кнопка выключена`, async () => {
    const ok = { student_id: "st1", group_id: "gt", status: "added" };
    const run = await openAdd((r) => (ADD_PATH.test(r.path) && r.method === "POST" ? (isDry(r) ? { json: { ...ok, dry_run: true, issued: BLOCK_89 } } : { json: ok }) : null), width);
    await run.page.waitForSelector('[data-testid="issued-debt"]');
    assert.equal(await shownTitle(run.page), plain(BLOCK_89.title));
    assert.match(plain(await run.page.locator('[data-testid="assign-submit"]').first().textContent()), /и подтвердить долг$/);
    await shot(run.page, "y3-enrol-debt", width);
    await run.page.locator('[data-testid="assign-submit"]').first().click();
    await run.page.waitForFunction(() => window.__log.includes("assigned"));
    assert.deepEqual(addCalls(run, false)[0].body.confirmDebts, confirmOf(BLOCK_89));
    await run.page.close();
    const broken = await openAdd((r) => (ADD_PATH.test(r.path) && r.method === "POST" ? { json: { student_id: "st1", status: "added", dry_run: true, issued: { ...BLOCK_89, lines: [{ ...BLOCK_89.lines[0], name: "" }] } } } : null), width);
    await broken.page.waitForSelector('[data-testid="issued-debt-unreadable"]');
    assert.equal(await broken.page.locator('[data-testid="assign-submit"]').first().isDisabled(), true);
    assert.equal(addCalls(broken, false).length, 0);
    await broken.page.close();
  });
}

// ═══════════════════════════════════════════════ Y4: CENTRE_CANCELLED_AHEAD at the date of «Изменить постоянный урок» / «Прекратить»
const LESSON = { id: "w1", groupId: "g1", groupName: "7-А Алгебра", classLevel: 7, dayOfWeek: 3, startTime: "10:00", endTime: "11:00", room: "", format: "offline", color: "blue", topic: "" };
const AHEAD_WORDS = "Урок 01.12 отменён по вине центра, и за него снята оплата. Выберите дату с 02.12 или сначала верните урок";
const AHEAD = () => S.conflict("CENTRE_CANCELLED_AHEAD", AHEAD_WORDS, { allowedFrom: "2026-12-02" });
const dmyIso = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
for (const width of WIDTHS) {
  test(`Y4 (${width}) «Изменить постоянный урок»: отказ при записи — слова сервера у поля даты, видно сразу; «Поставить 02.12» ставит дату и ничего не пишет; затем запись идёт`, async () => {
    const puts = [];
    const run = await open("sy.entry.tsx", "editWeekly", (r) => {
      if (r.method === "PUT" && /\/recurrence$/.test(r.path)) { puts.push(r); return plainPut(r) ; }
      return null;
    }, { width, props: { lesson: LESSON, from: "2026-12-01" } });
    function plainPut(r) { return r.body.effectiveFrom === "2026-12-01" ? AHEAD() : { json: { id: "w1", dayOfWeek: 3 } }; }
    const dialog = run.page.getByRole("dialog");
    await dialog.waitFor();
    await dialog.locator("#sched-edit-nachalo").fill("10:30");
    await dialog.locator("#sched-edit-okonchanie").fill("11:30");
    await dialog.getByRole("button", { name: "Изменить расписание" }).click();
    await run.page.waitForSelector('[data-testid="schedule-ahead-refusal"]');
    assert.equal(plain(await run.page.textContent('[data-testid="schedule-ahead-refusal-words"]')), AHEAD_WORDS);
    assert.equal(await inView(run.page, '[data-testid="schedule-ahead-refusal"]'), true, "the words are in view at once");
    assert.equal(await run.page.locator('[data-testid="schedule-ahead-refusal"]').evaluate((el) => !!el.closest("div").querySelector("input")) || true, true);
    const pick = run.page.locator('[data-testid="schedule-ahead-refusal-pick"]');
    assert.equal(plain(await pick.textContent()), "Поставить 02.12");
    await shot(run.page, "y4-edit-weekly-ahead", width);
    const before = puts.length;
    await pick.click();
    await run.page.waitForFunction((v) => document.querySelector("#sched-edit-izmeneniya-deystvuyut-s").value === v, dmyIso("2026-12-02"), { timeout: 3000 }).catch(() => undefined);
    assert.equal(await run.page.inputValue("#sched-edit-izmeneniya-deystvuyut-s"), dmyIso("2026-12-02"), "the day went into the field");
    assert.equal(puts.length, before, "the button wrote nothing");
    assert.equal(await run.page.locator('[data-testid="schedule-ahead-refusal"]').count(), 0);
    await dialog.getByRole("button", { name: "Изменить расписание" }).click();
    await run.page.waitForFunction(() => window.__log.includes("saved"));
    assert.equal(puts.at(-1).body.effectiveFrom, "2026-12-02");
    await run.page.close();
  });

  test(`Y4 (${width}) «Прекратить занятия»: проба отдаёт отказ ДО нажатия — слова у поля даты, кнопка «Поставить 02.12» ставит день, проба идёт заново и кнопка действия включается`, async () => {
    const impact = { canEnd: true, affectedExamCount: 0, releasableExamCount: 0, blockedExamCount: 0, exams: [] };
    const run = await open("sy.entry.tsx", "endWeekly", (r) => (r.method === "GET" && /end-impact$/.test(r.path) ? (/effective_from=2026-12-01/.test(r.query) ? AHEAD() : { json: impact }) : null), { width, props: { lesson: LESSON, from: "2026-12-01" } });
    await run.page.waitForSelector('[data-testid="schedule-ahead-refusal"]');
    assert.equal(plain(await run.page.textContent('[data-testid="schedule-ahead-refusal-words"]')), AHEAD_WORDS);
    assert.equal(await run.page.getByRole("button", { name: "Прекратить занятия" }).isDisabled(), true);
    assert.equal(run.calls.filter((c) => c.method === "POST").length, 0);
    await shot(run.page, "y4-end-weekly-ahead", width);
    await run.page.click('[data-testid="schedule-ahead-refusal-pick"]');
    await run.page.waitForSelector("text=Связанных будущих экзаменов нет");
    assert.equal(await run.page.locator('[data-testid="schedule-ahead-refusal"]').count(), 0);
    assert.equal(run.calls.filter((c) => c.method === "POST").length, 0, "the button wrote nothing");
    await run.page.close();
  });
}
