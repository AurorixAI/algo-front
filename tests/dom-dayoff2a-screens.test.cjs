// DAYOFF-2А Э1-Э6, Р2-13..Р2-15: the windows that take a recalculation away, on the server's OWN answers (tests/fixtures/lessonRules/c*, restore_*, r2_*), 1280 / 375, long names.
// No click under a stopped clock (LESSONS 198); «visible» is a rectangle (LESSONS 203); the sums are read as the server wrote them, with a non-breaking space (LESSONS 143, 201, 204).
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { shownTitle } = require("./helpers/issued-title.cjs");
const { answer, WORLD_DAY, plain } = require("./helpers/lesson-rules-answers.cjs");

const ctx = setup(test);
const KIND = /\/attendance\/cancellation-kind$/;
const RESTORE = /\/lessons\/restore$/;
const dry = (r) => /dry_run=true/.test(r.query) || (r.body && r.body.dryRun === true);
const noise = (errors) => errors.filter((text) => !/404|Failed to load resource|409|422|500|503/.test(text));
const OWNER = { role: "owner", org_role: "owner" };
const ADMIN_NO_RIGHT = { role: "admin", org_role: "admin", payments_access: false };
const NB = " ";
const money = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, NB) + NB + "сум";
const LONG = ["Абдурахманова-Нурматова Мафтуна Шухратовна", "Эргашев-Муртазаев Камолиддин Шухратович (мл.)", "Хасанов-Тураев Акмалжон Бахтиёрович"];

const REMOVED = answer("c1_window_removed_three");
const NOTHING = answer("c1_window_nothing_to_remove");
const ISSUED = answer("c3_window_issued");
const KIND_409_CHANGED = answer("c3_409_changed");
const RESTORE_FUTURE = answer("restore_future_window_issued");
const RESTORE_PAST = answer("restore_past_window_issued");

/** The server of the sheet: the dry run answers `dryAnswer`, the real change is recorded (and answered by `real`). */
const server = ({ kindDry = REMOVED, restoreDry = RESTORE_FUTURE, real = null, restoreReal = null } = {}) => (r) => {
  if (r.method === "PUT" && KIND.test(r.path)) return dry(r) ? { json: kindDry } : (real ?? { json: { ok: true, changed: true, cancellationKind: "holiday", version: 2 } });
  if (r.method === "POST" && RESTORE.test(r.path)) return dry(r) ? (restoreDry.status ? restoreDry : { json: restoreDry }) : (restoreReal ?? { json: { ok: true, restored: true, lessonId: "l1", lessonDate: "2026-11-20", previousKind: "centre" } });
  return null;
};
const reals = (calls, pattern) => calls.filter((c) => pattern.test(c.path) && !dry(c));
/** LEDGER-FREEZE Э3: «имя» and «долг N сум» of a row stand only with SEVERAL students (one student: the title has the sum, the row is the reason) - the same row for two students with the names given. */
const twoStudents = (block, names) => ({ ...block, students: 2, total: block.total * 2, lines: names.slice(0, 2).map((name, i) => ({ ...block.lines[0], name, membershipId: `${block.lines[0].membershipId}-${i}`, sourceMembershipId: `${block.lines[0].sourceMembershipId ?? block.lines[0].membershipId}-${i}`, outflowId: `${block.lines[0].outflowId}-${i}` })), debts: names.slice(0, 2).map((_, i) => ({ ...block.debts[0], membershipId: `${block.debts[0].membershipId}-${i}` })) });
const withNames = (block, names) => ({ ...block, lines: block.lines.map((l, i) => ({ ...l, name: names[i % names.length] })) });
const longRemoved = (names) => ({ ...REMOVED, removed: { ...REMOVED.removed, lines: REMOVED.removed.lines.map((l, i) => ({ ...l, name: names[i % names.length] })) } });
const SUMMARY = "Ученикам снимем перерасчёт: " + money(150000) + " · 3 ученика";
const box = (page, selector) => page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height }; }, selector);
/** The list of the students is open from 768 (up to three rows) and folded on a phone: the toggle opens it. */
const openRows = async (page, testId = "removal-toggle") => { if ((await page.locator('[data-testid="removal-rows"]').count()) === 0) await page.click(`[data-testid="${testId}"]`); await page.waitForSelector('[data-testid="removal-rows"]'); };

async function openSheet(srv, { width = 1280, user = OWNER, props = {} } = {}) {
  const run = await openPage(ctx.browser, "money.entry.tsx", srv, { width, height: width === 375 ? 800 : 900, today: WORLD_DAY });
  await run.page.evaluate(([who, p]) => window.mount("sheet", who, p), [user, props]);
  await run.page.waitForSelector('[role="dialog"]');
  return run;
}
async function openKind(srv, opts = {}) {
  const run = await openSheet(srv, { ...opts, props: { actions: [], kind: "centre", ...(opts.props ?? {}) } });
  await run.page.click('[data-testid="sheet-change-kind"]');
  await run.page.waitForSelector('[data-testid="sheet-kind-form"]');
  return run;
}
const primary = async (page) => plain(await page.locator('[data-modal-part="footer"] button').last().textContent());
const geometry = (page, selector) => page.evaluate(layoutProbe, selector);

// ── Э1: «Праздник, выходной» names whom the recalculation is taken from ──
for (const width of [1280, 375]) {
  test(`Э1 (${width}): three students 3 x 50 000 - «Ученикам снимем перерасчёт: 150 000 сум · 3 ученика», the rows (by the server's order) and «Всего»; the line of the kind is the teacher's alone; no frame inside the chosen kind`, async () => {
    const { page, errors } = await openKind(server({ kindDry: longRemoved(LONG) }), { width });
    await page.waitForSelector('[data-testid="kind-removal"]');
    assert.equal(plain(await page.textContent('[data-testid="removal-summary"]')), plain(SUMMARY));
    assert.match(await page.textContent('[data-testid="removal-summary"]'), new RegExp(`150${NB}000${NB}сум`), "the sum is one word (non-breaking spaces)");
    // ЭФ4: from 768 up to three rows are shown at once, on a phone they are folded under «Показать учеников · 3»
    assert.equal(await page.locator('[data-testid="removal-rows"]').count(), width === 375 ? 0 : 1);
    assert.equal(plain((await page.textContent('[data-testid="removal-toggle"]')).replace("▸", "")), width === 375 ? "Показать учеников · 3" : "Скрыть учеников");
    await openRows(page);
    const rows = await page.locator('[data-testid="removal-row"]').allTextContents();
    assert.equal(rows.length, 3);
    for (const [i, row] of rows.entries()) assert.equal(plain(row), LONG[i] + plain(money(50000)), "the name, then the sum of the server");
    assert.equal(plain(await page.textContent('[data-testid="removal-total"]')), "Всего" + plain(money(150000)));
    // СФ7: the line of the CURRENT kind «по вине центра» is the server's own sentence («Ученикам зачтено по 50 000 сум…»), not a copy and not «влияние на оплату уточняется»
    assert.equal(plain(await page.textContent('[data-testid="cancellation-kind-centre"] [data-testid="cancellation-kind-students"]')), plain(REMOVED.centre_text));
    assert.ok(!/уточняется/.test(plain(await page.textContent('[data-testid="cancellation-kind"]'))));
    const holiday = plain(await page.textContent('[data-testid="cancellation-kind-holiday"]'));
    assert.match(holiday, /Преподавателю: урок не входит в зарплату/);
    assert.ok(!/Ученикам: без перерасчёта/.test(plain(await page.textContent("body"))), "«без перерасчёта» is false here: the recalculation is taken away");
    // ЭФ5: inside the chosen kind there is no second white frame: the block has no border and no white background of its own
    const frames = await page.evaluate(() => { const el = document.querySelector('[data-testid="kind-removal"]'); const own = (e) => { const c = getComputedStyle(e); return parseFloat(c.borderTopWidth) > 0 || c.backgroundColor === "rgb(255, 255, 255)"; }; return [own(el), ...[...el.querySelectorAll("ul, p, div")].filter((e) => !e.closest('[data-testid="issued-debt"]')).map(own)]; });
    assert.ok(frames.every((x) => x === false), "no frame of its own: " + frames.join());
    const probe = await geometry(page, '[role="dialog"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false], `nothing leaves its box at ${width}`);
    // the long name wraps by words, the sum stays on one line at the right edge
    const cut = await page.evaluate(() => [...document.querySelectorAll('[data-testid="removal-row"]')].map((li) => { const [n, s] = li.children; return [n.scrollWidth > n.clientWidth + 1, s.getBoundingClientRect().height < 24, Math.abs(li.getBoundingClientRect().right - s.getBoundingClientRect().right) <= 1]; }));
    assert.deepEqual(cut, [[false, true, true], [false, true, true], [false, true, true]]);
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

test("ЭФ4: more than three students are folded even on a wide screen; the toggle opens and closes the rows", async () => {
  const four = { ...REMOVED, removed: { lines: [...REMOVED.removed.lines, { ...REMOVED.removed.lines[0], studentId: "x4", name: "Четвёртый Ученик" }], total: 200000, students: 4 } };
  const { page } = await openKind(server({ kindDry: four }));
  await page.waitForSelector('[data-testid="removal-summary"]');
  assert.equal(await page.locator('[data-testid="removal-rows"]').count(), 0);
  assert.equal(plain(await page.textContent('[data-testid="removal-summary"]')), "Ученикам снимем перерасчёт: " + plain(money(200000)) + " · 4 ученика");
  await page.click('[data-testid="removal-toggle"]');
  assert.equal(await page.locator('[data-testid="removal-row"]').count(), 4);
  await page.click('[data-testid="removal-toggle"]');
  assert.equal(await page.locator('[data-testid="removal-rows"]').count(), 0);
  await page.close();
});

test("ЭФ1: the screen reads `added` / `removed` ({lines, total, students}) and keeps no flat field of the old answer in src", () => {
  const fs = require("node:fs");
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(require("node:path").join(dir, e.name)) : [require("node:path").join(dir, e.name)]));
  const hits = walk(require("node:path").join(__dirname, "..", "src")).filter((f) => /\.(ts|tsx)$/.test(f) && /per_student|removed_total|removed_students/.test(fs.readFileSync(f, "utf8")));
  assert.deepEqual(hits, []);
});

test("Э1: nothing to remove (a real answer: removed is empty) - the window is what it was: «Ученикам: без перерасчёта», no card, the old sentence under the field, the plain button", async () => {
  const { page } = await openKind(server({ kindDry: NOTHING }));
  await page.waitForFunction(() => !document.querySelector('[data-testid="money-effects"]'));
  assert.equal(await page.locator('[data-testid="kind-removal"]').count(), 0);
  assert.match(plain(await page.textContent('[data-testid="cancellation-kind-holiday"]')), /Ученикам: без перерасчёта/);
  // ЭФ8: the pay of the teacher stands INSIDE the card of the chosen kind, not as a loose line under both cards
  assert.match(plain(await page.textContent('[data-testid="cancellation-kind-holiday"]')), /Преподавателю: урок не входит в зарплату/);
  assert.equal(await page.locator('[data-testid="cancellation-kind-teacher"]').count(), 0);
  assert.match(plain(await page.textContent('[data-testid="sheet-kind-form"]')), /оплаты и выписку менять не нужно/);
  assert.equal(await primary(page), "Сохранить причину");
  await page.close();
});

// ── Э2 / Р2-14 / Р2-15: the block «уже выдано», the button names the outcome, the list «участие → долг» goes with the save ──
for (const width of [1280, 375]) {
  test(`Э2 (${width}): the block «выдано» is the server's words; a long name wraps by words, «долг 50 000» stays on one line; the button names the debt; no sentence «оплаты и выписку менять не нужно»`, async () => {
    const withLong = { ...ISSUED, issued: twoStudents(ISSUED.issued, LONG) };
    const { page, errors } = await openKind(server({ kindDry: withLong }), { width });
    await page.waitForSelector('[data-testid="issued-debt"]');
    assert.equal(await shownTitle(page), ISSUED.issued.title);
    assert.deepEqual((await page.locator('[data-testid="issued-debt-name"]').allTextContents()).map(plain), [LONG[0], LONG[1]]);
    assert.equal(plain(await page.locator('[data-testid="issued-debt-sum"]').first().textContent()), `долг ${money(50000)}`.replace(new RegExp(NB, "g"), " "), "ЭФ6: «долг 50 000 сум» - the unit is with the sum");
    assert.match(await page.locator('[data-testid="issued-debt-sum"]').first().textContent(), new RegExp(`долг 50${NB}000${NB}сум`), "ЭФ6: non-breaking spaces");
    // ЭФ4: ONE order on every width - the total, the debt, the students; on a phone the debt is seen without scrolling (the footer's top is the fold)
    const [sum, debt, toggle, footer] = await Promise.all(['[data-testid="removal-summary"]', '[data-testid="issued-debt"]', '[data-testid="removal-toggle"]', '[data-modal-part="footer"]'].map((sel) => box(page, sel)));
    assert.ok(sum.bottom <= debt.top && debt.bottom <= toggle.top, "the total, then the debt, then the students");
    assert.ok(debt.bottom <= footer.top, `the block «выдано» is above the fold at ${width}: ${debt.bottom} > ${footer.top}`);
    assert.equal(await page.evaluate(() => document.querySelector('[data-modal-part="body"]')?.scrollTop ?? 0), 0);
    if (width === 375) assert.equal(await page.locator('[data-testid="removal-rows"]').count(), 0, "the students are folded on a phone");
    else { const rows = await box(page, '[data-testid="removal-rows"]'); assert.ok(debt.bottom <= rows.top, "from 768 the rows follow the debt"); }
    // ЭФ7: the window names the sums - no grey sentence «появится или исчезнет сам»
    assert.ok(!/появится или исчезнет/.test(plain(await page.textContent('[data-testid="sheet-kind-form"]'))));
    assert.equal(plain(await page.locator('[data-testid="issued-debt-kind"]').first().textContent()), "возврат 26.11");
    assert.equal(await primary(page), "Сохранить и подтвердить долг");
    assert.ok(!/оплаты и выписку менять не нужно/.test(plain(await page.textContent("body"))));
    assert.equal(await page.locator('[role="dialog"] input[type="checkbox"]').count(), 0, "no tick: the button names the outcome");
    const shape = await page.evaluate(() => { const [n, s] = document.querySelector('[data-testid="issued-debt-row"] > div').children; return [n.scrollWidth > n.clientWidth + 1, s.getBoundingClientRect().height < 24]; });
    assert.deepEqual(shape, [false, true]);
    const probe = await geometry(page, '[role="dialog"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

test("Э2 / Р2-14: the save carries the list «участие → долг» the person saw (the same as the server's `debts`), the expected kind, and the window closes with the toast text", async () => {
  const { page, calls } = await openKind(server({ kindDry: ISSUED }));
  await page.waitForSelector('[data-testid="issued-debt"]');
  await page.fill("#sheet-reason", "Это был праздник");
  await page.locator('[data-modal-part="footer"] button').last().click();
  await page.waitForFunction(() => window.__log.some((t) => t.startsWith("changed:")));
  const sent = reals(calls, KIND);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].body.confirmDebts, ISSUED.issued.debts);
  assert.equal(sent[0].body.expectedKind, "centre");
  assert.equal(sent[0].body.cancellationKind, "holiday");
  await page.close();
});

test("Э2 / Р2-14: 409 «список долгов изменился» - the window stays open, shows the NEW block and the NEW button; the next save carries the new list", async () => {
  const fresh = { ...KIND_409_CHANGED, issued: { ...KIND_409_CHANGED.issued, title: `Появится долг ${money(70000)}`, total: 70000, debts: [{ ...KIND_409_CHANGED.issued.debts[0], debt: 70000 }], lines: [{ ...KIND_409_CHANGED.issued.lines[0], debt: 70000 }] } };
  const first = { status: 409, json: { detail: fresh } };
  let n = 0;
  const srv = server({ kindDry: ISSUED });
  const { page, calls } = await openKind((r) => (r.method === "PUT" && KIND.test(r.path) && !dry(r) ? (++n === 1 ? first : { json: { ok: true, changed: true, cancellationKind: "holiday", version: 3 } }) : srv(r)));
  await page.waitForSelector('[data-testid="issued-debt"]');
  await page.fill("#sheet-reason", "Это был праздник");
  const button = page.locator('[data-modal-part="footer"] button').last();
  await button.click();
  await page.waitForFunction(() => /70.000/.test(document.querySelector('[data-testid="issued-debt-title"]')?.textContent ?? ""));      // one student: the sum stands once, in the title of the server
  assert.equal(await page.locator('[role="dialog"]').count(), 1, "nothing was closed");
  assert.equal(await primary(page), "Сохранить и подтвердить долг");
  assert.equal(plain(await page.textContent('[data-testid="issued-debt-changed"]')), fresh.message);
  assert.deepEqual(await page.evaluate(() => window.__log.filter((t) => t.startsWith("changed:"))), []);
  await button.click();
  await page.waitForFunction(() => window.__log.some((t) => t.startsWith("changed:")));
  assert.deepEqual(reals(calls, KIND).map((c) => c.body.confirmDebts[0].debt), [50000, 70000]);
  await page.close();
});

test("Э2: a transfer is named by the server's words («перевод в «Г2»») and the debt is the server's (40 000), not the sum of the transfer", async () => {
  const transfer0 = answer("r2_9_window_transfer");
  const transfer = { ...transfer0, issued: { ...transfer0.issued, title: `Появится долг ${money(40000)}` } };
  const { page } = await openKind(server({ kindDry: transfer }));
  await page.waitForSelector('[data-testid="issued-debt"]');
  assert.equal(plain(await page.textContent('[data-testid="issued-debt-kind"]')), "перевод в «Г2» из «Г» 26.11");
  assert.equal(plain(await page.textContent('[data-testid="issued-debt-title"]')), `Появится долг ${money(40000)}`.replace(new RegExp(NB, "g"), " "), "the debt is the server's (40 000), once, in the title");
  assert.equal(await page.locator('[data-testid="issued-debt-sum"]').count(), 0, "one student, one row: no second sum");
  assert.equal(await primary(page), "Сохранить и подтвердить долг");
  await page.close();
});

test("Э2 (FRONT-TAILS-2 Г1): the other direction (holiday -> centre) asks the server once (the same dry run, the other kind) and the window is otherwise as it was - the sentence of «По вине центра» is the server's `centre_text`", async () => {
  const { page, calls } = await openKind(server({ kindDry: answer("c1_window_other_direction") }), { props: { kind: "holiday" } });
  await page.waitForFunction(() => !document.querySelector('[data-testid="cancellation-kind-students-loading"]'));
  const probes = calls.filter((c) => KIND.test(c.path));
  assert.equal(probes.length, 1);
  assert.deepEqual([probes[0].body.cancellationKind, probes[0].body.expectedKind], ["centre", "holiday"]);
  assert.equal(await primary(page), "Сохранить причину");
  assert.equal(plain(await page.textContent('[data-testid="cancellation-kind-centre"] [data-testid="cancellation-kind-students"]')), plain(answer("c1_window_other_direction").centre_text));
  await page.close();
});

// ── «Вернуть урок» (a lesson to come) and «Вернуть на отметку» (a lesson that has begun) ──
test("Э2 (К20): «Вернуть урок» of a lesson to come with a refund - the block, the button «Вернуть урок и подтвердить долг»; the save carries the list", async () => {
  const { page, calls } = await openSheet(server({ restoreDry: RESTORE_FUTURE }), { props: { actions: ["restore"], kind: "centre", lesson: { date: "2026-11-30" } } });
  await page.click('[data-testid="sheet-restore"]');
  await page.waitForSelector('[data-testid="issued-debt"]');
  assert.equal(await primary(page), "Вернуть урок и подтвердить долг");
  await page.fill("#sheet-reason", "центр работает");
  await page.locator('[data-modal-part="footer"] button').last().click();
  await page.waitForFunction(() => window.__log.some((t) => t.startsWith("changed:")));
  assert.deepEqual(reals(calls, RESTORE)[0].body.confirmDebts, RESTORE_FUTURE.issued.debts);
  await page.close();
});

for (const width of [1280, 375]) {
  test(`Э2 (К20, К25, ${width}): «Вернуть на отметку» with a refund and a long name - the block under the rows, the button «Вернуть урок и подтвердить долг»; 409 shows the new list`, async () => {
    const past = { ...RESTORE_PAST, issued: { ...withNames(RESTORE_PAST.issued, LONG), title: `Появится долг ${money(50000)}` } };
    const fresh = { code: "RECALC_DEBTS_CHANGED", message: "Список долгов изменился: проверьте новый список и подтвердите его", issued: { ...past.issued, title: `Появится долг ${money(60000)}`, total: 60000, debts: [{ ...past.issued.debts[0], debt: 60000 }], lines: [{ ...past.issued.lines[0], debt: 60000 }] } };
    let n = 0;
    const { page, calls } = await (async () => {
      const run = await openPage(ctx.browser, "money.entry.tsx", (r) => {
        if (r.method === "POST" && RESTORE.test(r.path)) return dry(r) ? { json: past } : (++n === 1 ? { status: 409, json: { detail: fresh } } : { json: { ok: true, restored: true, returnedToReview: true } });
        return null;
      }, { width, height: width === 375 ? 800 : 900, today: WORLD_DAY });
      await run.page.evaluate(() => window.mount("review"));
      await run.page.waitForSelector('[data-testid="issued-debt"]');
      return run;
    })();
    assert.equal(await primary(page), "Вернуть урок и подтвердить долг");
    // ЭФ3 / ЭФ4: «Что изменится» (the total) -> the debt -> the students -> the reason; the debt is above the fold on a phone; ONE heading in every window of the package
    const [frame, sum, debt, toggle, reasonBox, footer] = await Promise.all(['[data-testid="return-review-deductions"]', '[data-testid="removal-summary"]', '[data-testid="issued-debt"]', '[data-testid="removal-toggle"]', "#return-review-reason", '[data-modal-part="footer"]'].map((sel) => box(page, sel)));
    assert.ok(frame.top <= sum.top && sum.bottom <= debt.top && debt.bottom <= toggle.top && toggle.bottom <= reasonBox.top, "the total, the debt, the students, the reason");
    assert.ok(debt.bottom <= footer.top, `the debt is above the fold at ${width}`);
    assert.equal(plain(await page.textContent('[data-testid="removal-summary"] span')), "Ученикам снимем перерасчёт:");
    assert.ok(!/за этот урок/.test(plain(await page.textContent('[role="dialog"]'))), "ЭФ6: one form of the heading, no «за этот урок»");
    // the students are in the order of the server (by name), not sorted by the screen
    await openRows(page);
    assert.deepEqual((await page.locator('[data-testid="removal-row"] > span:first-child').allTextContents()).map(plain), past.deductions.map((d) => plain(d.name)));
    const probe = await geometry(page, '[role="dialog"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
    await page.fill("#return-review-reason", "нажали по ошибке");
    await page.locator('[data-testid="return-review-submit"]').click();
    await page.waitForFunction(() => /60.000/.test(document.querySelector('[data-testid="issued-debt-title"]')?.textContent ?? ""));
    assert.equal(await primary(page), "Вернуть урок и подтвердить долг");
    assert.equal(plain(await page.textContent('[data-testid="issued-debt-changed"]')), fresh.message);
    await page.locator('[data-testid="return-review-submit"]').click();
    await page.waitForFunction(() => window.__log.includes("done"));
    assert.deepEqual(reals(calls, RESTORE).map((c) => c.body.confirmDebts[0].debt), [50000, 60000]);
    await page.close();
  });
}

test("Э2: a return with no debt keeps the old button «Вернуть на отметку» and sends no list", async () => {
  const plainAnswer = { ...RESTORE_PAST, issued: null };
  const run = await openPage(ctx.browser, "money.entry.tsx", (r) => (r.method === "POST" && RESTORE.test(r.path) ? { json: dry(r) ? plainAnswer : { ok: true, restored: true } } : null), { today: WORLD_DAY });
  await run.page.evaluate(() => window.mount("review"));
  await run.page.waitForSelector('[data-testid="return-review-deductions"]');
  assert.equal(await run.page.locator('[data-testid="issued-debt"]').count(), 0);
  assert.equal(plain(await run.page.textContent('[data-testid="return-review-submit"]')), "Вернуть на отметку");
  await run.page.fill("#return-review-reason", "нажали по ошибке");
  await run.page.click('[data-testid="return-review-submit"]');
  await run.page.waitForFunction(() => window.__log.includes("done"));
  assert.equal("confirmDebts" in reals(run.calls, RESTORE)[0].body, false);
  await run.page.close();
});

// ── ЭФ3: «Вернуть урок» of a lesson to come - the title is the ACTION, under it the lesson; what changes, then the debt, then the reason, then the button ──
for (const width of [1280, 375]) {
  test(`ЭФ3 (${width}): the window «Вернуть урок» - the title is the action, the group and the date under it; the order: «Что изменится» (the total) -> the debt -> the reason -> the button; the debt is above the fold`, async () => {
    const { page } = await openSheet(server({ restoreDry: RESTORE_FUTURE }), { width, props: { actions: ["restore"], kind: "centre", lesson: { date: "2026-11-30" } } });
    await page.click('[data-testid="sheet-restore"]');
    await page.waitForSelector('[data-testid="issued-debt"]');
    assert.equal(plain(await page.textContent('[role="dialog"] h2')), "Вернуть урок");
    const sub = plain(await page.textContent('[data-modal-part="header"]'));
    assert.match(sub, /7-А Алгебра/, "the group under the title");
    assert.match(sub, /20 ноября/, "and the date");
    const [frame, sum, debt, reasonBox, footer] = await Promise.all(['[data-testid="return-review-deductions"]', '[data-testid="removal-summary"]', '[data-testid="issued-debt"]', "#sheet-reason", '[data-modal-part="footer"]'].map((sel) => box(page, sel)));
    assert.ok(frame.top <= sum.top && sum.bottom <= debt.top && debt.bottom <= reasonBox.top, "the total, the debt, the reason");
    assert.ok(debt.bottom <= footer.top, `the debt is above the fold at ${width}`);
    assert.equal(await page.locator('[data-testid="return-review-deductions"]').count(), 1, "ONE frame «Что изменится»");
    assert.equal(plain(await page.textContent('[data-testid="removal-summary"] span')), "Ученикам снимем перерасчёт:");
    const probe = await geometry(page, '[role="dialog"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
    await page.close();
  });
}

test("ЭФ3: the window «Изменить причину» also names the action in the title and the lesson under it", async () => {
  const { page } = await openKind(server({ kindDry: REMOVED }));
  assert.equal(plain(await page.textContent('[role="dialog"] h2')), "Изменить причину отмены");
  assert.match(plain(await page.textContent('[data-modal-part="header"]')), /7-А Алгебра/);
  await page.close();
});

// ── СФ13: a PAST lesson of a LIVE day off goes back to the review - the window of the success ──
test("СФ13: «Вернуть на отметку» of a past lesson of a live day off - the answer of the server has no sums and no debt: the one sentence, the reason field, the plain button; the request is sent and the window closes", async () => {
  const past = answer("sf13_restore_past_day_off_window");
  const run = await openPage(ctx.browser, "money.entry.tsx", (r) => (r.method === "POST" && RESTORE.test(r.path) ? { json: dry(r) ? past : { ok: true, restored: true, returnedToReview: true } } : null), { today: WORLD_DAY });
  await run.page.evaluate(() => window.mount("review"));
  await run.page.waitForSelector("#return-review-reason");
  assert.equal(await run.page.locator('[data-testid="issued-debt"], [data-testid="return-review-deductions"]').count(), 0);
  assert.match(plain(await run.page.textContent('[data-testid="money-effects-none"]')), /Счета учеников и сохранённые ведомости не изменятся/);
  assert.equal(plain(await run.page.textContent('[data-testid="return-review-submit"]')), "Вернуть на отметку");
  await run.page.fill("#return-review-reason", "урок был, выходной назначили позже");
  await run.page.click('[data-testid="return-review-submit"]');
  await run.page.waitForFunction(() => window.__log.includes("done"));
  assert.equal(reals(run.calls, RESTORE).length, 1);
  assert.equal("confirmDebts" in reals(run.calls, RESTORE)[0].body, false);
  await run.page.close();
});

// ── ЭФ10: the link under the note of a day off stands 12 px from its frame ──
for (const width of [1280, 375]) {
  test(`ЭФ10 (${width}): «Открыть выходные дни» stands at least 12 px under the frame of the note`, async () => {
    const { page } = await openSheet(() => null, { width, props: { actions: [], kind: "day_off", dayOffName: "Навруз", lesson: { date: "2026-11-30" } } });
    await page.waitForTimeout(450); // the opening animation of the window (a scale) is over
    const frame = await box(page, '[data-testid="sheet-day-off"] > div');
    const link = await box(page, '[data-testid="sheet-day-off-link"]');
    assert.ok(link.top - frame.bottom >= 12, `the gap is ${link.top - frame.bottom}px`);
    await page.close();
  });
}

// ── ЭФ12: the sentences of СФ14 / СФ15 are the server's: the screen has no copy ──
test("ЭФ12: the words «Отмену подтвердит администратор…» and the warning of a day off are the server's - the screen keeps no copy and the window shows them as they come", () => {
  const fs = require("node:fs");
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(require("node:path").join(dir, e.name)) : [require("node:path").join(dir, e.name)]));
  const hits = walk(require("node:path").join(__dirname, "..", "src")).filter((f) => /\.(ts|tsx)$/.test(f) && /За отменённый урок оплаты нет|Отменённый урок в зарплату не входит|— выходной день центра \(|Урок отменён\./.test(fs.readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")));
  assert.deepEqual(hits.map((f) => require("node:path").basename(f)), []);
  assert.deepEqual(answer("c6_warning_teacher"), ["26.11 — выходной день центра (Хайит)"]);
});

// ── ЭФ2: a refusal that a repeat cannot change is the sentence of the server and «Закрыть» - no form, no promise, no «Считаем…» ──
const CLOSED = answer("confirm_period_closed_409");
const REFUSALS = [
  ["RECALC_ISSUED_NEEDS_MONEY_RIGHT", answer("restore_refused_without_right"), ADMIN_NO_RIGHT],
  ["RESTORE_DAY_OFF", answer("sf13_restore_future_day_off_refused").detail, OWNER],
  ["RESTORE_BEFORE_START", { code: "RESTORE_BEFORE_START", message: "Этот урок был раньше начала учёта центра: вернуть его на отметку нельзя" }, OWNER],
  ["PERIOD_CLOSED", CLOSED.detail ?? CLOSED, OWNER],
];
for (const [code, refused, who] of REFUSALS) {
  for (const width of [1280, 375]) {
    test(`ЭФ2 (${code}, ${width}): «Вернуть на отметку» refused for good - the server's sentence with a warning sign and the one button «Закрыть»; no reason field, no promise, no title «Что изменится», no «Считаем», no sums, no «Повторить»`, async () => {
      assert.equal(refused.code, code);
      const run = await openPage(ctx.browser, "money.entry.tsx", (r) => (r.method === "POST" && RESTORE.test(r.path) ? { status: 409, json: { detail: refused } } : null), { width, height: width === 375 ? 800 : 900, today: WORLD_DAY });
      await run.page.evaluate((u) => window.mount("review", u), who);
      await run.page.waitForSelector('[data-testid="money-effects"][data-state="failed"], [data-testid="period-closed-head"]');
      await run.page.waitForTimeout(150);
      const { page } = run;
      const text = plain(await page.textContent('[role="dialog"]'));
      if (code === "PERIOD_CLOSED") assert.equal(await page.locator('[data-testid="period-closed-head"]').count(), 1, "the notice of the closed month (its own button reopens it)");
      else assert.ok(text.includes(plain(refused.message)), "the sentence of the server");
      assert.equal(await page.locator("#return-review-reason").count(), 0, "no field to fill in");
      assert.equal(await page.locator('[data-testid="return-review-submit"], [data-testid="return-review-why"], [data-testid="money-effects-retry"]').count(), 0);
      for (const promise of [/Урок снова появится/, /Считаем/, /Причина и ваше имя/, /Сейчас это сделать нельзя/]) assert.ok(!promise.test(text), String(promise));
      assert.ok(!/Что изменится/.test(text), "no title over a refusal");
      assert.ok(!/\d\s?000/.test(text), "no sums");
      assert.deepEqual((await page.locator('[data-modal-part="footer"] button').allTextContents()).map(plain), ["Закрыть"]);
      if (code !== "PERIOD_CLOSED") assert.equal(await page.locator('[data-testid="money-effects"] svg').count(), 1, "the sign of a warning");
      const probe = await geometry(page, '[role="dialog"]');
      assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
      await page.click('[data-modal-part="footer"] button');
      await page.waitForFunction(() => window.__log.includes("close"));
      await page.close();
    });
  }
}

test("ЭФ2: the refusal of the SHEET («Вернуть урок» of a lesson to come, RESTORE_DAY_OFF) is the sentence and «Закрыть» (FRONT-TAILS-2 Б: it closes the whole sheet) - no reason field, no consequences block", async () => {
  const refused = answer("sf13_restore_future_day_off_refused").detail;
  const { page } = await openSheet(server({ restoreDry: { status: 409, json: { detail: refused } } }), { props: { actions: ["restore"], kind: "centre", lesson: { date: "2026-11-30" } } });
  await page.click('[data-testid="sheet-restore"]');
  await page.waitForSelector('[data-testid="money-effects"][data-state="failed"]');
  assert.ok(plain(await page.textContent('[role="dialog"]')).includes(plain(refused.message)));
  assert.equal(await page.locator("#sheet-reason, [data-testid=\"restore-note\"], [data-testid=\"money-effects-retry\"]").count(), 0);
  assert.deepEqual((await page.locator('[data-modal-part="footer"] button').allTextContents()).map(plain), ["Закрыть"]);
  await page.click('[data-modal-part="footer"] button');
  await page.waitForFunction(() => window.__log.includes("close"));
  await page.close();
});

test("ЭФ2: a refusal that CAN change by a repeat (a broken read) keeps the form, the retry and the line over the button", async () => {
  const run = await openPage(ctx.browser, "money.entry.tsx", (r) => (r.method === "POST" && RESTORE.test(r.path) ? { status: 500, json: { detail: { code: "INTERNAL", message: "x" } } } : null), { today: WORLD_DAY });
  await run.page.evaluate(() => window.mount("review"));
  await run.page.waitForSelector('[data-testid="money-effects-retry"]');
  assert.equal(await run.page.locator("#return-review-reason").count(), 1);
  assert.equal(await run.page.locator('[data-testid="return-review-submit"]').isDisabled(), true);
  await run.page.close();
});

// ── Э3: the sheet of a lesson cancelled by a LIVE day off ──
for (const width of [1280, 375]) {
  test(`Э3 (${width}): a lesson to come under a live day off - «Отменён выходным «…»», the way back, the link; no restore button; a long name of the day off wraps`, async () => {
    const name = "Навруз и все связанные праздничные дни центра в этом году";
    const { page, errors } = await openSheet(() => null, { width, props: { actions: [], kind: "day_off", dayOffName: name, lesson: { date: "2026-11-30" } } });
    assert.equal(plain(await page.textContent('[data-testid="sheet-day-off-line"]')), `Отменён выходным «${name}»`);
    assert.equal(plain(await page.textContent('[data-testid="sheet-day-off-how"]')), "Чтобы вернуть урок, отмените выходной — вернутся все его будущие уроки.");
    const link = page.locator('[data-testid="sheet-day-off-link"]');
    assert.equal(plain(await link.textContent()), "Открыть выходные дни");
    assert.equal(await link.getAttribute("href"), "/owner/settings?section=days_off");
    assert.equal(await page.locator('[data-testid="sheet-restore"], [data-testid="sheet-change-kind"]').count(), 0);
    const probe = await geometry(page, '[role="dialog"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

test("Э3: the role without the money right reads only the first line - no way back, no link", async () => {
  const { page } = await openSheet(() => null, { user: ADMIN_NO_RIGHT, props: { actions: [], kind: "day_off", dayOffName: "Хайит", lesson: { date: "2026-11-30" } } });
  assert.equal(plain(await page.textContent('[data-testid="sheet-day-off-line"]')), "Отменён выходным «Хайит»");
  assert.equal(await page.locator('[data-testid="sheet-day-off-how"], [data-testid="sheet-day-off-link"]').count(), 0);
  await page.close();
});

test("Э3: a lesson that has begun under a live day off offers «Вернуть на отметку» (the rule of the actions), not «отмените выходной»", async () => {
  const { page } = await openSheet(() => null, { props: { actions: ["returnReview"], kind: "day_off", dayOffName: "Хайит", lesson: { date: "2026-11-20" } } });
  assert.equal(plain(await page.textContent('[data-testid="sheet-day-off-line"]')), "Отменён выходным «Хайит»");
  assert.equal(await page.locator('[data-testid="sheet-day-off-how"]').count(), 0);
  assert.equal(await page.locator('[data-testid="sheet-return-review"]').count(), 1);
  await page.close();
});

// ── Э4: the teacher's window «Урок отменён» ──
for (const [label, notes] of [["on the date of a day off", answer("c6_warning_teacher")], ["waiting for the administrator (no money words)", ["Отмену подтвердит администратор. Отменённый урок в зарплату не входит."]]]) {
  for (const width of [1280, 375]) {
    test(`Э4 (${label}, ${width}): the note of the server is INSIDE the window «Урок отменён», one button «Понятно»; nothing is left in a strip under the dimmed window`, async () => {
      const run = await openPage(ctx.browser, "money.entry.tsx", () => null, { width, height: width === 375 ? 800 : 900 });
      await run.page.evaluate(() => window.mount("cancelResult"));
      await run.page.waitForFunction(() => typeof window.__showResult === "function");
      await run.page.evaluate((n) => window.__showResult(n), notes);
      await run.page.waitForSelector('[role="dialog"]');
      assert.equal(plain(await run.page.textContent('[role="dialog"] h2')), "Урок отменён");
      assert.deepEqual((await run.page.locator('[data-testid="cancel-result"] p').allTextContents()).map(plain), notes.map(plain));
      assert.equal(plain(await run.page.textContent('[data-testid="cancel-result-close"]')), "Понятно");
      assert.equal(await run.page.locator('[data-testid="cancel-result-close"]').count(), 1);
      const probe = await geometry(run.page, '[role="dialog"]');
      assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
      await run.page.click('[data-testid="cancel-result-close"]');
      await run.page.waitForSelector('[role="dialog"]', { state: "detached" });
      await run.page.close();
    });
  }
}

test("Э4: both teacher pages open that window (no toast and no strip for the notes of «Урока не было»)", () => {
  const fs = require("node:fs");
  const read = (f) => fs.readFileSync(require("node:path").join(__dirname, "..", f), "utf8");
  for (const file of ["src/app/teacher/dashboard/page.tsx", "src/app/teacher/schedule/page.tsx"]) {
    const text = read(file);
    assert.match(text, /useCancelResult\(\)/);
    assert.equal((text.match(/cancelResult\.show\(/g) ?? []).length, 2, `${file}: the two roads («Урока не было» of a past lesson, and of a started one)`);
    assert.ok(!/cancelToastTitle/.test(text));
  }
});

// ── Р2-13: the sentence about the students is the server's ──
test("Р2-13: «Урока не было» (owner) - the line under «По вине центра» is the server's `consequence` as it is; the screen keeps no copy of «неоплаченная сумма уменьшится сразу»", async () => {
  const dryOwner = answer("c10_cancel_dry_owner");
  const run = await openPage(ctx.browser, "money.entry.tsx", (r) => (r.method === "POST" && /reconcile\/cancel$/.test(r.path) ? { json: dryOwner } : null), { today: WORLD_DAY });
  await run.page.evaluate((who) => window.mount("cancelMissed", who), OWNER);
  await run.page.waitForSelector('[data-testid="cancellation-kind-students"]');
  await run.page.waitForFunction((t) => document.querySelector('[data-testid="cancellation-kind-centre"] [data-testid="cancellation-kind-students"]')?.textContent?.includes(t), "зачтётся");
  assert.equal(plain(await run.page.textContent('[data-testid="cancellation-kind-centre"] [data-testid="cancellation-kind-students"]')), plain(dryOwner.consequence));
  const fs = require("node:fs");
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(require("node:path").join(dir, e.name)) : [require("node:path").join(dir, e.name)]));
  const hits = walk(require("node:path").join(__dirname, "..", "src")).filter((f) => /\.(ts|tsx)$/.test(f) && /неоплаченная сумма уменьшится сразу|Ученикам перерасчёта не будет"/.test(fs.readFileSync(f, "utf8")));
  assert.deepEqual(hits, []);
  await run.page.close();
});

// ── Э7: the fixtures are the server's answers (compared byte for byte by the executor against .cache/tmp-dayoff2a/answers; here: present and parsable) ──
test("Э7: the 20 answers of the server for the package are in tests/fixtures/lessonRules", () => {
  for (const name of ["c10_cancel_dry_owner", "c1_window_nothing_to_remove", "c1_window_other_direction", "c1_window_removed_three", "c3_409_changed", "c3_409_required", "c3_window_issued", "c6_warning_teacher", "c7_journal_live_day_off_A", "c7_journal_live_day_off_owner", "c7_journal_old_row_ordinary", "c8_plan_head_waiting", "c8_void_hand_cancelled", "r2_5_statement_references", "r2_9_window_transfer", "restore_future_window_issued", "restore_past_window_issued", "restore_refused_without_right", "sf13_restore_past_day_off_window", "sf13_restore_future_day_off_refused"]) assert.ok(answer(name) !== undefined, name);
});
