// DAYOFF-2А Э1-Э6, Р2-13..Р2-15: the windows that take a recalculation away, on the server's OWN answers (tests/fixtures/lessonRules/c*, restore_*, r2_*), 1280 / 375, long names.
// No click under a stopped clock (LESSONS 198); «visible» is a rectangle (LESSONS 203); the sums are read as the server wrote them, with a non-breaking space (LESSONS 143, 201, 204).
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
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
const withNames = (block, names) => ({ ...block, lines: block.lines.map((l, i) => ({ ...l, name: names[i % names.length] })) });
const longRemoved = (names) => ({ ...REMOVED, removed: REMOVED.removed.map((l, i) => ({ ...l, name: names[i % names.length] })) });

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
  test(`Э1 (${width}): three students 3 x 50 000 - the card «Ученикам снимем перерасчёт» with the rows and «Всего 150 000 сум»; the line of the kind is the teacher's alone`, async () => {
    const { page, errors } = await openKind(server({ kindDry: longRemoved(LONG) }), { width });
    await page.waitForSelector('[data-testid="kind-removal"]');
    const rows = await page.locator('[data-testid="kind-removal-row"]').allTextContents();
    assert.equal(rows.length, 3);
    for (const [i, row] of rows.entries()) assert.equal(plain(row), LONG[i] + plain(money(50000)), "the name, then the sum of the server");
    assert.equal(plain(await page.textContent('[data-testid="kind-removal-total"]')), "Всего" + plain(money(150000)));
    assert.match(await page.textContent('[data-testid="kind-removal-total"]'), new RegExp(`150${NB}000${NB}сум`), "the sum is one word (non-breaking spaces)");
    const holiday = plain(await page.textContent('[data-testid="cancellation-kind-holiday"]'));
    assert.match(holiday, /Преподавателю: урок не входит в зарплату/);
    assert.ok(!/Ученикам: без перерасчёта/.test(plain(await page.textContent("body"))), "«без перерасчёта» is false here: the recalculation is taken away");
    const probe = await geometry(page, '[role="dialog"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false], `nothing leaves its box at ${width}`);
    // the long name wraps by words, the sum stays on one line at the right edge
    const cut = await page.evaluate(() => [...document.querySelectorAll('[data-testid="kind-removal-row"]')].map((li) => { const [n, s] = li.children; return [n.scrollWidth > n.clientWidth + 1, s.getBoundingClientRect().height < 24, Math.abs(li.getBoundingClientRect().right - s.getBoundingClientRect().right) <= 1]; }));
    assert.deepEqual(cut, [[false, true, true], [false, true, true], [false, true, true]]);
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

test("Э1: nothing to remove (a real answer: removed is empty) - the window is what it was: «Ученикам: без перерасчёта», no card, the old sentence under the field, the plain button", async () => {
  const { page } = await openKind(server({ kindDry: NOTHING }));
  await page.waitForFunction(() => !document.querySelector('[data-testid="money-effects"]'));
  assert.equal(await page.locator('[data-testid="kind-removal"]').count(), 0);
  assert.match(plain(await page.textContent('[data-testid="cancellation-kind-holiday"]')), /Ученикам: без перерасчёта/);
  assert.match(plain(await page.textContent('[data-testid="sheet-kind-form"]')), /оплаты и выписку менять не нужно/);
  assert.equal(await primary(page), "Сохранить причину");
  await page.close();
});

// ── Э2 / Р2-14 / Р2-15: the block «уже выдано», the button names the outcome, the list «участие → долг» goes with the save ──
for (const width of [1280, 375]) {
  test(`Э2 (${width}): the block «выдано» is the server's words; a long name wraps by words, «долг 50 000» stays on one line; the button names the debt; no sentence «оплаты и выписку менять не нужно»`, async () => {
    const withLong = { ...ISSUED, issued: withNames(ISSUED.issued, LONG) };
    const { page, errors } = await openKind(server({ kindDry: withLong }), { width });
    await page.waitForSelector('[data-testid="issued-debt"]');
    assert.equal(plain(await page.textContent('[data-testid="issued-debt-title"]')), ISSUED.issued.title);
    assert.equal(plain(await page.textContent('[data-testid="issued-debt-name"]')), LONG[0]);
    assert.equal(plain(await page.textContent('[data-testid="issued-debt-sum"]')), `долг 50${NB}000`.replace(NB, " "));
    assert.equal(plain(await page.textContent('[data-testid="issued-debt-kind"]')), "возврат 26.11");
    assert.equal(await primary(page), `Сохранить, долг ${money(50000)}`.replace(new RegExp(NB, "g"), " "));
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
  const fresh = { ...KIND_409_CHANGED, issued: { ...KIND_409_CHANGED.issued, total: 70000, debts: [{ ...KIND_409_CHANGED.issued.debts[0], debt: 70000 }], lines: [{ ...KIND_409_CHANGED.issued.lines[0], debt: 70000 }] } };
  const first = { status: 409, json: { detail: fresh } };
  let n = 0;
  const srv = server({ kindDry: ISSUED });
  const { page, calls } = await openKind((r) => (r.method === "PUT" && KIND.test(r.path) && !dry(r) ? (++n === 1 ? first : { json: { ok: true, changed: true, cancellationKind: "holiday", version: 3 } }) : srv(r)));
  await page.waitForSelector('[data-testid="issued-debt"]');
  await page.fill("#sheet-reason", "Это был праздник");
  const button = page.locator('[data-modal-part="footer"] button').last();
  await button.click();
  await page.waitForFunction(() => /70.000/.test(document.querySelector('[data-testid="issued-debt-sum"]')?.textContent ?? ""));
  assert.equal(await page.locator('[role="dialog"]').count(), 1, "nothing was closed");
  assert.equal(await primary(page), "Сохранить, долг 70 000 сум");
  assert.equal(plain(await page.textContent('[data-testid="issued-debt-changed"]')), fresh.message);
  assert.deepEqual(await page.evaluate(() => window.__log.filter((t) => t.startsWith("changed:"))), []);
  await button.click();
  await page.waitForFunction(() => window.__log.some((t) => t.startsWith("changed:")));
  assert.deepEqual(reals(calls, KIND).map((c) => c.body.confirmDebts[0].debt), [50000, 70000]);
  await page.close();
});

test("Э2: a transfer is named by the server's words («перевод в «Г2»») and the debt is the server's (40 000), not the sum of the transfer", async () => {
  const transfer = answer("r2_9_window_transfer");
  const { page } = await openKind(server({ kindDry: transfer }));
  await page.waitForSelector('[data-testid="issued-debt"]');
  assert.equal(plain(await page.textContent('[data-testid="issued-debt-kind"]')), "перевод в «Г2» 26.11");
  assert.equal(plain(await page.textContent('[data-testid="issued-debt-sum"]')), "долг 40 000");
  assert.equal(await primary(page), "Сохранить, долг 40 000 сум");
  await page.close();
});

test("Э2: the other direction (holiday -> centre) asks nothing and the window is as it was", async () => {
  const { page, calls } = await openKind(server(), { props: { kind: "holiday" } });
  await page.waitForTimeout(300);
  assert.equal(calls.filter((c) => KIND.test(c.path)).length, 0);
  assert.equal(await primary(page), "Сохранить причину");
  await page.close();
});

// ── «Вернуть урок» (a lesson to come) and «Вернуть на отметку» (a lesson that has begun) ──
test("Э2 (К20): «Вернуть урок» of a lesson to come with a refund - the block, the button «Вернуть урок, долг 50 000 сум»; the save carries the list", async () => {
  const { page, calls } = await openSheet(server({ restoreDry: RESTORE_FUTURE }), { props: { actions: ["restore"], kind: "centre", lesson: { date: "2026-11-30" } } });
  await page.click('[data-testid="sheet-restore"]');
  await page.waitForSelector('[data-testid="issued-debt"]');
  assert.equal(await primary(page), "Вернуть урок, долг 50 000 сум");
  await page.fill("#sheet-reason", "центр работает");
  await page.locator('[data-modal-part="footer"] button').last().click();
  await page.waitForFunction(() => window.__log.some((t) => t.startsWith("changed:")));
  assert.deepEqual(reals(calls, RESTORE)[0].body.confirmDebts, RESTORE_FUTURE.issued.debts);
  await page.close();
});

for (const width of [1280, 375]) {
  test(`Э2 (К20, К25, ${width}): «Вернуть на отметку» with a refund and a long name - the block under the rows, the button «Вернуть урок, долг 50 000 сум»; 409 shows the new list`, async () => {
    const past = { ...RESTORE_PAST, issued: withNames(RESTORE_PAST.issued, LONG) };
    const fresh = { code: "RECALC_DEBTS_CHANGED", message: "Список долгов изменился: проверьте новый список и подтвердите его", issued: { ...past.issued, total: 60000, debts: [{ ...past.issued.debts[0], debt: 60000 }], lines: [{ ...past.issued.lines[0], debt: 60000 }] } };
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
    assert.equal(await primary(page), "Вернуть урок, долг 50 000 сум");
    const probe = await geometry(page, '[role="dialog"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
    await page.fill("#return-review-reason", "нажали по ошибке");
    await page.locator('[data-testid="return-review-submit"]').click();
    await page.waitForFunction(() => /60.000/.test(document.querySelector('[data-testid="issued-debt-sum"]')?.textContent ?? ""));
    assert.equal(await primary(page), "Вернуть урок, долг 60 000 сум");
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

test("Р2-14: a role without the money right - the refusal of the server is the text of the window, with no sums and no «Повторить»; the button stays off", async () => {
  const refused = answer("restore_refused_without_right");
  const run = await openPage(ctx.browser, "money.entry.tsx", (r) => (r.method === "POST" && RESTORE.test(r.path) ? { status: 409, json: { detail: refused } } : null), { today: WORLD_DAY });
  await run.page.evaluate((who) => window.mount("review", who), ADMIN_NO_RIGHT);
  await run.page.waitForSelector('[data-testid="money-effects"]');
  assert.equal(plain(await run.page.textContent('[data-testid="money-effects"]')).includes(refused.message), true);
  assert.equal(await run.page.locator('[data-testid="money-effects-retry"]').count(), 0, "a repeat changes nothing");
  assert.equal(await run.page.locator('[data-testid="issued-debt"]').count(), 0);
  assert.ok(!/\d\s?000/.test(plain(await run.page.textContent('[role="dialog"]'))), "no sums for this role");
  assert.equal(await run.page.locator('[data-testid="return-review-submit"]').isDisabled(), true);
  assert.equal(plain(await run.page.textContent('[data-testid="return-review-why"]')), "Сейчас это сделать нельзя — причина выше", "the line over the off button says it was refused, not «считаем»");
  await run.page.close();
});

test("Э3: the refusal «отмените сам выходной» (RESTORE_DAY_OFF) of the server is shown in its words, with no «Повторить»", async () => {
  const refused = { code: "RESTORE_DAY_OFF", message: "Дата — выходной день центра (Хайит): чтобы вернуть урок, отмените сам выходной" };
  const run = await openPage(ctx.browser, "money.entry.tsx", (r) => (r.method === "POST" && RESTORE.test(r.path) ? { status: 409, json: { detail: refused } } : null), { today: WORLD_DAY });
  await run.page.evaluate(() => window.mount("review"));
  await run.page.waitForSelector('[data-testid="money-effects"]');
  assert.ok(plain(await run.page.textContent('[data-testid="money-effects"]')).includes(refused.message));
  assert.equal(await run.page.locator('[data-testid="money-effects-retry"]').count(), 0);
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
for (const [label, notes] of [["on the date of a day off", answer("c6_warning_teacher")], ["waiting for the administrator (no money words)", ["Отмену подтвердит администратор. За отменённый урок оплаты нет."]]]) {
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
test("Э7: the 18 answers of the server for the package are in tests/fixtures/lessonRules", () => {
  for (const name of ["c10_cancel_dry_owner", "c1_window_nothing_to_remove", "c1_window_other_direction", "c1_window_removed_three", "c3_409_changed", "c3_409_required", "c3_window_issued", "c6_warning_teacher", "c7_journal_live_day_off_A", "c7_journal_live_day_off_owner", "c7_journal_old_row_ordinary", "c8_plan_head_waiting", "c8_void_hand_cancelled", "r2_5_statement_references", "r2_9_window_transfer", "restore_future_window_issued", "restore_past_window_issued", "restore_refused_without_right"]) assert.ok(answer(name) !== undefined, name);
});
