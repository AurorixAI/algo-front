// LESSON-TAILS-2 (screens): Э1 «Что изменится» of «Вернуть на отметку» does not say the same sentence twice (the window and the panel of the lesson), Э3 the teacher's schedule while the lessons of the
// shown week are not here (awaited / failed): every number of the week is a dash, no «уроков нет».  The REAL components and pages in a real DOM; the server answered by the test (LESSONS 143, 197, 201).
const assert = require("node:assert/strict");
const test = require("node:test");
const { launch, openPage } = require("./helpers/dom-page.cjs");
const { setup } = require("./helpers/money2-w2.cjs");
const { OWNER_EFFECTS, EMPTY_EFFECTS } = require("./helpers/dom-answers.cjs");
const { deferred } = require("./helpers/dom-answers.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { answer, plain } = require("./helpers/lesson-rules-answers.cjs");

const ctx = setup(test);
const noise = (errors) => errors.filter((text) => !/404|Failed to load resource|409|422|500/.test(text));

// ── Э1 / ЭФ1-ЭФ5: the block «Что изменится» of «Вернуть на отметку» ────────────────────────────────────────────────────────────────
// The fixture is the shape of the REAL answer of `lessons/restore` (`lesson_cancel.py`): `moneyEffects.students` is EMPTY (a lesson nobody held pays nobody), `text` is `deduction_text` (the sum, the number of
// students, the tail «урок снова ждёт отметки …»), `deductions` is a row per student with a recalculation (monthly payment).  A student of a pack has no deduction and no row.
const PHRASE = "Ученикам снимем перерасчёт за этот урок: всего 45 000 сум (3 ученика); урок снова ждёт отметки — в зарплату преподавателя он войдёт, когда его проведут";
const names = ["Иванов Иван", "Петрова Мария", "Сидоров Пётр"];
const LONG = ["Эргашев-Муртазаев Камолиддин Шухратович (мл.)", "Абдурахмонова-Нурматова Дилрабо Шерзодовна", "Хасанов-Тураев Акмалжон Бахтиёрович (ст.)"];
const deductions = (list) => list.map((name, i) => ({ studentId: `s${i + 1}`, name, amount: 15000 }));
const restoreServer = (list, effects = {}) => (request) => {
  if (request.path !== "/auth/org/groups/g1/lessons/restore") return null;
  return { json: { ok: true, restored: false, dryRun: true, returnedToReview: true, moneyEffects: { students: [], payroll: [], text: PHRASE, dryRun: true, ...effects }, deductions: deductions(list) } };
};
const openWindow = async (server, width) => {
  const run = await openPage(ctx.browser, "money.entry.tsx", server, { width, height: width === 375 ? 800 : 900 });
  await run.page.evaluate(() => window.mount("review"));
  await run.page.waitForSelector('[data-testid="return-review-deductions"]');
  return run;
};
const openPanel = async (server, width, { kind = "centre" } = {}) => {
  const run = await openPage(ctx.browser, "money.entry.tsx", server, { width, height: width === 375 ? 800 : 900 });
  await run.page.evaluate(() => window.mount("sheet"));
  await run.page.click('[data-testid="sheet-restore"]');
  await run.page.fill("#sheet-reason", "центр работает, выходной отменили");
  await run.page.waitForSelector('[data-testid="return-review-deductions"]');
  return run;
};
/** DAYOFF-2А ЭФ4: the rows are shown at once from 768 px (up to three) and folded on a phone: open the fold when it is shut, so the rows can be read. */
const openRows = async (page) => { const toggle = page.locator('[data-testid="removal-toggle"]'); if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click(); await page.waitForSelector('[data-testid="removal-rows"]'); };
/** The rows of the block as they are DRAWN: the box of the row, of the name, of the sum (geometry, LESSONS 203). */
const rowGeometry = (page) => page.evaluate(() => {
  const section = document.querySelector('[data-testid="return-review-deductions"]');
  const pad = parseFloat(getComputedStyle(section).paddingRight);
  const inner = section.getBoundingClientRect().right - pad;
  return [...section.querySelectorAll('[data-testid="removal-rows"] > li[data-testid="removal-row"]')].map((li) => {
    const [name, sum] = [...li.children];
    const box = li.getBoundingClientRect();
    const nameBox = name.getBoundingClientRect();
    const sumBox = sum.getBoundingClientRect();

    const firstLine = parseFloat(getComputedStyle(name).lineHeight) || nameBox.height;
    return {
      text: name.textContent, sumText: sum.textContent, sumRightToRow: Math.round((box.right - sumBox.right) * 10) / 10, rowRightToInner: Math.round((inner - box.right) * 10) / 10,
      sumAboveFirstLineEnd: sumBox.top >= nameBox.top - 1 && sumBox.bottom <= nameBox.top + firstLine + 2, nameCut: name.scrollWidth > name.clientWidth + 1,
      nameLines: Math.round(nameBox.height / firstLine),
      sumInside: sumBox.right <= box.right + 1 && sumBox.left >= box.left,
    };
  });
});
for (const [place, open] of [["window", openWindow], ["panel of the lesson", openPanel]]) {
  for (const width of [1280, 375]) {
    test(`Э1 (${place}, ${width}): 3 students - the rows and «Всего 45 000 сум», the sentence of the server is NOT repeated under them`, async () => {
      const { page, errors } = await open(restoreServer(names), width);
      // ЭФ4 (DAYOFF-2А): the line of the total first («Ученикам снимем перерасчёт: 45 000 сум · 3 ученика»), the rows under it: shown at once from 768 px, folded on a phone
      assert.match(plain(await page.textContent('[data-testid="removal-summary"]')), /^Ученикам снимем перерасчёт: 45 000 сум · 3 ученика$/);
      assert.equal(await page.locator('[data-testid="removal-rows"]').count(), width === 375 ? 0 : 1, "wide: the three rows are open; a phone: folded");
      await openRows(page);
      const block = plain(await page.textContent('[data-testid="return-review-deductions"]'));
      assert.match(block, /^Что изменится\s*Ученикам снимем перерасчёт: 45 000 сум · 3 ученика\s*(Скрыть учеников|Показать учеников · 3)\s*Иванов Иван\s*15 000 сум\s*Петрова Мария\s*15 000 сум\s*Сидоров Пётр\s*15 000 сум\s*Всего\s*45 000 сум$/, block);
      assert.equal(await page.locator('[data-testid="effect-line"]').count(), 0, "no line of the effects under the table");
      assert.ok(!plain(await page.textContent("body")).includes("за этот урок: всего"), "the sentence of the server is not on the screen");
      const probe = await page.evaluate(layoutProbe, '[data-testid="return-review-deductions"]');
      assert.deepEqual([probe.bad, probe.scroll > 0], [[], false], `nothing leaves its box at ${width}`);
      assert.deepEqual(noise(errors), []);
      await page.close();
    });
    // ЭФ1: the row is two columns - the name (wraps, never cut) and the sum on the right at the level of the FIRST line of the name; the same on 1280 and 375
    test(`ЭФ1 (${place}, ${width}): names of 40+ signs - the sum of every row stands at the right edge of the block at the level of the first line of the name`, async () => {
      const { page, errors } = await open(restoreServer(LONG), width);
      await openRows(page);
      const rows = await rowGeometry(page);
      assert.equal(rows.length, 3);
      for (const row of rows) {
        assert.ok(row.text.length >= 40, row.text);
        assert.ok(Math.abs(row.sumRightToRow) <= 1 && Math.abs(row.rowRightToInner) <= 1, `the sum is at the right edge of the block (±1 px): ${JSON.stringify(row)}`);
        assert.ok(row.sumAboveFirstLineEnd, `the sum is on the level of the first line of the name: ${JSON.stringify(row)}`);
        assert.ok(row.sumInside && !row.nameCut, JSON.stringify(row));
        assert.equal(plain(row.sumText), "15 000 сум");
      }
      if (width === 375) assert.ok(rows.every((row) => row.nameLines >= 2), "at 375 the long names wrap into lines, they are not cut");
      // «Всего» is the same two columns: its sum is at the right edge too
      const total = await page.evaluate(() => { const li = [...document.querySelectorAll('[data-testid="removal-rows"] > li')].pop(); const sum = li.lastElementChild.getBoundingClientRect(); return [li.textContent.replace(/\s+/g, " "), Math.round((li.getBoundingClientRect().right - sum.right) * 10) / 10]; });
      assert.match(plain(total[0]), /^Всего\s*45 000 сум$/);
      assert.ok(Math.abs(total[1]) <= 1);
      const probe = await page.evaluate(layoutProbe, '[data-testid="return-review-deductions"]');
      assert.deepEqual([probe.bad, probe.scroll > 0], [[], false], `nothing leaves its box at ${width}`);
      assert.deepEqual(noise(errors), []);
      await page.close();
    });
  }
  test(`Э1 (${place}): 1 student - no «Всего», no repeat; the pay of a teacher and the warning «numbers could not be worked out» stay in the block`, async () => {
    const one = await open(restoreServer(names.slice(0, 1)), 1280);
    const text = plain(await one.page.textContent('[data-testid="return-review-deductions"]'));
    assert.match(text, /^Что изменится\s*Ученикам снимем перерасчёт: 15 000 сум · 1 ученик\s*Скрыть учеников\s*Иванов Иван\s*15 000 сум$/, text);
    assert.ok(!/Всего/.test(text));
    await one.page.close();
    const pay = await open(restoreServer(names, { payroll: OWNER_EFFECTS.payroll }), 1280);
    await openRows(pay.page);
    const withPay = plain(await pay.page.textContent('[data-testid="return-review-deductions"]'));
    assert.match(withPay, /Зарплата Каримовой К\. за октябрь/, "the pay of the teacher is in its place");
    assert.match(withPay, /Всего\s*45 000 сум/);
    assert.ok(!withPay.includes("за этот урок: всего"));
    await pay.page.close();
    const warn = await open(restoreServer(names, { unavailable: true }), 1280);
    await openRows(warn.page);
    const withWarn = plain(await warn.page.textContent('[data-testid="return-review-deductions"]'));
    assert.match(withWarn, /Всего\s*45 000 сум/);
    assert.ok(await warn.page.locator('[data-testid="effect-line"]').count() >= 1, "the warning line stays");
    assert.ok(!withWarn.includes("за этот урок: всего"));
    await warn.page.close();
  });
  // ЭФ3: the two sub-headings are of one kind, a thin line between the groups, the figures of the pay on one baseline with the total «станет» the main one
  test(`ЭФ3 (${place}): «Ученикам снимем …» and «Зарплата …» are one kind of heading; a thin line between the groups; «−50 000 сум» and «425 000 сум» on one baseline, the total is the main figure`, async () => {
    const { page } = await open(restoreServer(names.slice(0, 1), { payroll: OWNER_EFFECTS.payroll }), 1280);
    const probe = await page.evaluate(() => {
      const section = document.querySelector('[data-testid="return-review-deductions"]');
      const heads = [...section.querySelectorAll("p:not([data-testid='removal-summary']), [data-testid='removal-summary'] > span:first-child")].filter((p) => /^(Ученикам снимем|Зарплата)/.test(p.textContent.trim()));
      const style = (el) => { const c = getComputedStyle(el); return [c.fontSize, c.fontWeight, c.color]; };
      const group = (head) => head.closest("[data-testid='effect-line']") ?? head.parentElement;
      const rule = [...section.children].find((el) => el.querySelector("[data-testid='effect-line']") && parseFloat(getComputedStyle(el).borderTopWidth) > 0);
      const baseline = (el) => { const mark = document.createElement("span"); mark.style.cssText = "display:inline-block;width:0;height:0"; el.appendChild(mark); const y = mark.getBoundingClientRect().bottom; mark.remove(); return y; };
      const after = section.querySelector('[data-testid="effect-after"]');
      const [delta, total] = [after.querySelector('[data-testid="effect-delta"]'), after.querySelector("span:last-child")];
      return { heads: heads.map((h) => [h.textContent.trim().slice(0, 12), ...style(h)]), rule: Boolean(rule), group: heads.length === 2 && group(heads[0]) !== group(heads[1]),
        baseline: delta && total ? Math.abs(baseline(delta) - baseline(total)) : null, sizes: delta && total ? [parseFloat(getComputedStyle(delta).fontSize), parseFloat(getComputedStyle(total).fontSize)] : null };
    });
    assert.equal(probe.heads.length, 2, JSON.stringify(probe));
    assert.deepEqual(probe.heads[0].slice(1), probe.heads[1].slice(1), `one kind of heading: ${JSON.stringify(probe.heads)}`);
    assert.ok(Number(probe.heads[0][2]) >= 600, "semibold");
    assert.ok(probe.rule, "a thin line (a border) between the group of the students and the group of the pay");
    assert.ok(probe.baseline !== null && probe.baseline <= 1, `the figures stand on one baseline: ${probe.baseline}`);
    assert.ok(probe.sizes[1] > probe.sizes[0], `the total is the main one: ${probe.sizes}`);
    await page.close();
  });
}
// ЭФ4: the general sentence about the recalculation (the note of the panel of the lesson) is said only while the block below cannot say it
test("ЭФ4: the panel of the lesson - the sentence «…перерасчёт у учеников (если он был) исчезнет» is on the screen while the answer is awaited and when it did not come; gone once the block is drawn (rows, or «не изменятся»)", async () => {
  const GENERAL = /перерасчёт у учеников \(если он был\) исчезнет/;
  const noteOf = async (page) => plain(await page.textContent('[data-testid="restore-note"]'));
  const hold = deferred();
  const run = await openPage(ctx.browser, "money.entry.tsx", (request) => (request.path === "/auth/org/groups/g1/lessons/restore" ? hold.promise.then(() => restoreServer(names)(request)) : null), { width: 1280, height: 900 });
  await run.page.evaluate(() => window.mount("sheet"));
  await run.page.click('[data-testid="sheet-restore"]');
  assert.match(await noteOf(run.page), GENERAL, "awaited: the general sentence is there");
  hold.open();
  await run.page.waitForSelector('[data-testid="return-review-deductions"]');
  const after = await noteOf(run.page);
  assert.doesNotMatch(after, GENERAL, "rows are drawn: the general sentence is gone");
  assert.match(after, /Экзамены, снятые с него при отмене, не вернутся/, "what the block does not say stays");
  assert.ok(!/перерасчёт/.test(plain(await run.page.textContent('[data-testid="restore-note"]'))));
  await run.page.close();
  const none = await openPage(ctx.browser, "money.entry.tsx", (request) => (request.path === "/auth/org/groups/g1/lessons/restore" ? { json: { ok: true, restored: false, dryRun: true, moneyEffects: { ...EMPTY_EFFECTS, text: "Перерасчёт учеников за этот урок не изменится" }, deductions: [] } } : null), { width: 1280, height: 900 });
  await none.page.evaluate(() => window.mount("sheet"));
  await none.page.click('[data-testid="sheet-restore"]');
  await none.page.waitForSelector('[data-testid="money-effects-none"]');
  assert.doesNotMatch(await noteOf(none.page), GENERAL, "«не изменятся» is drawn: the general sentence is gone");
  await none.page.close();
  const failed = await openPage(ctx.browser, "money.entry.tsx", (request) => (request.path === "/auth/org/groups/g1/lessons/restore" ? { status: 500, json: { detail: "boom" } } : null), { width: 1280, height: 900 });
  await failed.page.evaluate(() => window.mount("sheet"));
  await failed.page.click('[data-testid="sheet-restore"]');
  await failed.page.waitForSelector('[data-testid="money-effects-retry"]');
  assert.match(await noteOf(failed.page), GENERAL, "the preview is not available: the general sentence is there");
  await failed.page.close();
  const unavailable = await openPanel(restoreServer(names, { unavailable: true }), 1280);
  assert.match(await noteOf(unavailable.page), GENERAL, "the numbers could not be worked out: the general sentence stays");
  await unavailable.page.close();
});

// Э2Ф1: the REAL answer of `lessons/restore` (dry run) for a lesson of the FUTURE cancelled «по вине центра» (`lesson_cancel.py` `_restore_locked`): a person WITHOUT the money right gets an EMPTY block
// (no rows, no `text`, no `deductions`: the server does not work the recalculation out for him); the owner gets the sentence `deduction_text` («… не изменится; урок снова в расписании»).
const FUTURE_NONE = "Перерасчёт учеников за этот урок не изменится; урок снова в расписании";
const futureRestore = (text) => (request) => (request.path === "/auth/org/groups/g1/lessons/restore"
  ? { json: { ok: true, restored: false, lessonId: "l1", lessonDate: "2026-11-20", previousKind: "centre", examsNote: "Экзамены не вернутся", warnings: [], moneyEffects: { students: [], payroll: [], text, dryRun: true } } }
  : null);
const ADMIN_NO_MONEY = { role: "admin", org_role: "admin", payments_access: false };
for (const width of [1280, 375]) {
  test(`Э2Ф1 (${width}): administrator WITHOUT the money right, a cancellation «по вине центра»: the panel does not say «не изменятся» - it says the general sentence (the recalculation, if there was one, goes away); the owner with the same answer reads «не изменятся» and no general sentence`, async () => {
    const GENERAL = /перерасчёт у учеников \(если он был\) исчезнет/;
    const admin = await openPage(ctx.browser, "money.entry.tsx", futureRestore(""), { width, height: width === 375 ? 800 : 900 });
    await admin.page.evaluate((who) => window.mount("sheet", who), ADMIN_NO_MONEY);
    await admin.page.click('[data-testid="sheet-restore"]');
    await admin.page.waitForSelector('[data-testid="restore-note"]');
    await admin.page.waitForTimeout(500);
    assert.equal(await admin.page.locator('[data-testid="restore-note"]').count(), 1);
    assert.match(plain(await admin.page.textContent('[data-testid="restore-note"]')), GENERAL, "the general sentence about the recalculation is there");
    const body = plain(await admin.page.textContent("body"));
    assert.doesNotMatch(body, /не изменятся|не изменится|Деньги не/, "no claim that nothing changes");
    assert.equal(await admin.page.locator('[data-testid="money-effects-none"]').count(), 0);
    assert.deepEqual(noise(admin.errors), []);
    await admin.page.close();
    const owner = await openPage(ctx.browser, "money.entry.tsx", futureRestore(FUTURE_NONE), { width, height: width === 375 ? 800 : 900 });
    await owner.page.evaluate(() => window.mount("sheet"));
    await owner.page.click('[data-testid="sheet-restore"]');
    await owner.page.waitForSelector('[data-testid="money-effects-none"]');
    assert.match(plain(await owner.page.textContent('[data-testid="money-effects-none"]')), /не изменятся/, "the owner: the block says «не изменятся»");
    assert.doesNotMatch(plain(await owner.page.textContent('[data-testid="restore-note"]')), GENERAL, "the block speaks - no general sentence");
    await owner.page.close();
  });
}
// the holiday cancellation moves no money for anybody: the person without the right keeps the line «Деньги не изменятся» (the rule is not about this kind)
test("Э2Ф1: a cancellation for a HOLIDAY - the administrator without the money right still reads «Деньги не изменятся» (nothing is said that is not known)", async () => {
  const run = await openPage(ctx.browser, "money.entry.tsx", futureRestore(""), { width: 1280, height: 900 });
  await run.page.evaluate((who) => window.mount("sheet", who, { kind: "holiday" }), ADMIN_NO_MONEY);
  await run.page.click('[data-testid="sheet-restore"]');
  await run.page.waitForSelector('[data-testid="money-effects-none"]');
  assert.doesNotMatch(plain(await run.page.textContent('[data-testid="restore-note"]')), /перерасчёт/);
  await run.page.close();
});

test("Э1: 0 rows - the grey line of the window (`RETURN_REVIEW_NONE_TEXT`), no block of the students", async () => {
  const run = await openPage(ctx.browser, "money.entry.tsx", (request) => (request.path === "/auth/org/groups/g1/lessons/restore" ? { json: { ok: true, restored: false, dryRun: true, moneyEffects: { ...EMPTY_EFFECTS, text: "Перерасчёт учеников за этот урок не изменится" }, deductions: [] } } : null), { width: 1280, height: 900 });
  await run.page.evaluate(() => window.mount("review"));
  await run.page.waitForSelector('[data-testid="money-effects-none"]');
  assert.equal(plain(await run.page.textContent('[data-testid="money-effects-none"]')), "Счета учеников и сохранённые ведомости не изменятся.");
  assert.equal(await run.page.locator('[data-testid="return-review-deductions"]').count(), 0);
  await run.page.close();
});
// ЭФ5: the phrase of the window with 0 rows stands as far from the label of the reason as the text of the block does in the window with money
for (const width of [1280, 375]) {
  test(`ЭФ5 (${width}): 0 rows - the grey phrase is as far from «Причина (обязательно)» as the text inside the block «Что изменится» is in the window with the rows`, async () => {
    const gapOf = (page, selector, inner) => page.evaluate(([selector, inner]) => {
      const el = document.querySelector(selector);
      const label = [...document.querySelectorAll("label")].find((l) => /Причина/.test(l.textContent));
      // DAYOFF-2А ЭФ4: the block ends with the rows (a phone: with the fold button) - the BOX of the last row / button, whose own padding is the text's room
      const lastText = inner ? [...el.querySelectorAll("li, p, button")].filter((n) => !n.querySelector("li, p, button")).pop() : el;
      const range = document.createRange(); range.selectNodeContents(lastText);
      return label.getBoundingClientRect().top - (inner ? lastText.getBoundingClientRect() : range.getBoundingClientRect()).bottom;
    }, [selector, inner]);
    const none = await openPage(ctx.browser, "money.entry.tsx", (request) => (request.path === "/auth/org/groups/g1/lessons/restore" ? { json: { ok: true, restored: false, dryRun: true, moneyEffects: { ...EMPTY_EFFECTS, text: "" }, deductions: [] } } : null), { width, height: width === 375 ? 800 : 900 });
    await none.page.evaluate(() => window.mount("review"));
    await none.page.waitForSelector('[data-testid="money-effects-none"]');
    const money = await openWindow(restoreServer(names.slice(0, 2)), width);
    const [phrase, block] = [await gapOf(none.page, '[data-testid="money-effects-none"]', false), await gapOf(money.page, '[data-testid="return-review-deductions"]', true)];
    // the text of the block ends one padding (12 px) above its border: the phrase gets the same room under it
    assert.ok(Math.abs(phrase - block) <= 3, `phrase to label ${phrase}, text of the block to label ${block}`);
    await none.page.close(); await money.page.close();
  });
}

// ── Э3 ──────────────────────────────────────────────────────────────────────────────────────────────────────
const DAY = "2026-11-25";                         // Wednesday; the week is 23.11 - 29.11
const world = answer("teacher_dashboard_waiting_cancellation");
const lessonOf = (n, over = {}) => ({
  ...world.todayLessons[0], id: `lesson-${n}`, startTime: `${14 + n}:00`, endTime: `${14 + n}:45`, occurrenceDate: DAY, dayOfWeek: 3, teacherId: "u1",
  substitutionRequest: null, substitutionOutcome: null, waiting: false, reportedBy: null, canWithdraw: null, ...over,
});
const LESSONS = [1, 2, 3].map((n) => lessonOf(n));
const isWeek = (r) => /date_from=2026-11-23/.test(r.query) && /date_to=2026-11-29/.test(r.query);
const weekServer = (week) => (r) => {
  if (r.path === "/auth/org/groups") return { json: world.groups };
  if (r.path === "/auth/org/schedule") return { json: [] };
  if (r.path === "/auth/org/schedule/occurrences") return /date_from=2026-11-30/.test(r.query) ? { status: 500, json: { detail: "boom" } } : isWeek(r) ? week(r) : { json: LESSONS };
  if (r.path === "/auth/org/attendance/open-actions") return { json: [] };
  if (/\/auth\/org\/groups\/[^/]+\/attendance$/.test(r.path)) return { json: { records: {}, statuses: {}, versions: {}, rosterStudentIds: {} } };
  if (r.path === "/exams/live-summary") return { json: [] };
  return null;
};
async function openSchedule(week, width) {
  const run = await openPage(ctx.browser, "lesson-tails.entry.tsx", weekServer(week), { width, height: width === 375 ? 800 : 900, today: DAY });
  await run.page.evaluate(() => window.mount("schedule", { id: "u1", role: "teacher", org_role: "teacher" }));
  await run.page.waitForSelector("text=Посещаемость сегодня");
  return run;
}
const tile = async (page) => plain(await page.locator("p:text-is('План недели')").locator("xpath=..").textContent());
const tab = async (page, name = "На неделю") => plain(await page.locator("button", { hasText: name }).filter({ has: page.locator("span.rounded-full") }).first().textContent());
const shownNumber = (page) => page.locator("p:text-is('План недели')").locator("xpath=..").getByText(/^\d+\s*урок/).first().waitFor();

const NOT_LOADED = "Неделя не загружена";
const exact = (page, text) => page.locator(`text="${text}"`).count();
const addState = async (page) => ({ top: await page.locator("button", { hasText: "Добавить в расписание" }).isDisabled(), days: await page.locator("button", { hasText: /^\s*Добавить\s*$/ }).evaluateAll((els) => els.map((el) => el.disabled)) });
for (const width of [1280, 375]) {
  test(`Э3 / ЭФ6-ЭФ8 (${width}): the week could NOT be read - ONE banner says «Неделя не загружена»; the tile is a dash with no line, the window has no tiles and ONE empty state with «Повторить», the grid says nothing seven times; no «уроков нет»; the retry brings the VISIBLE number`, async () => {
    let fail = true;
    const { page, errors } = await openSchedule(() => (fail ? { status: 500, json: { detail: "boom" } } : { json: LESSONS }), width);
    await page.waitForSelector(`text="${NOT_LOADED}"`);
    // ЭФ6: the phrase is said ONCE on the page - by the banner (with «Повторить»); the tile is «—» with no line under it
    assert.equal(await exact(page, NOT_LOADED), 1, "one phrase on the page");
    assert.equal(await tile(page), "План недели—", "a dash, no line");
    assert.match(await tab(page), /^На неделю\s*—$/);
    assert.ok(!/уроков нет|занятий нет — |На эту неделю/.test(await tile(page)));
    assert.equal(await page.locator("text=Неделя не обновлена").count(), 0, "no data at all: «не загружена», not «не обновлена»");
    // ЭФ8: the window - no tiles of the numbers, one empty state, «Повторить» in it
    await page.locator('button[aria-label="Открыть подробный план недели"]').click();
    await page.waitForSelector('[data-testid="week-plan-unknown"]');
    assert.equal(await page.locator('[data-testid="week-plan-tiles"]').count(), 0, "no tiles with dashes over an empty state");
    const dialog = plain(await page.textContent('[role="dialog"]'));
    assert.ok(!/По плану|Проведено|Отменено/.test(dialog), dialog);
    assert.equal(await page.locator('[role="dialog"]').locator(`text="${NOT_LOADED}"`).count(), 1);
    assert.equal(await page.locator('[role="dialog"] button:has-text("Повторить")').count(), 1, "«Повторить» in the empty state");
    assert.ok(!/На эту неделю занятий нет|Добавьте урок, и он появится здесь/.test(dialog), "no «занятий нет — Добавьте урок»");
    await page.keyboard.press("Escape");
    await page.waitForSelector('[role="dialog"]', { state: "detached" });
    await page.locator("button", { hasText: "На неделю" }).first().click();
    await page.waitForSelector('button:has-text("Добавить в расписание")');
    // ЭФ6 (grid): no text seven times; ЭФ7: «+ Добавить» of the days is OFF like the button on top (the same flag)
    assert.equal(await page.locator("text=Нет занятий").count(), 0, "the grid does not say «Нет занятий»");
    assert.equal(await exact(page, NOT_LOADED), 1, "the grid does not repeat the phrase of the banner");
    const adds = await addState(page);
    assert.deepEqual([adds.top, adds.days.length, adds.days.every(Boolean)], [true, 7, true], `top ${adds.top}, days ${adds.days}`);
    fail = false;
    await page.locator('button:has-text("Повторить")').first().click();
    await shownNumber(page);
    assert.match(await tile(page), /^План недели\s*3\s*урока/);
    assert.match(await tab(page), /^На неделю\s*3$/);
    assert.equal(await page.locator(`text="${NOT_LOADED}"`).count(), 0);
    assert.deepEqual((await addState(page)), { top: false, days: Array(7).fill(false) }, "the data is here: both are on");
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

test("Э3 / ЭФ6-ЭФ8: the week is AWAITED (no banner) - «—» and «Загружаем…» on the tile, ONE line in the grid, the window has no tiles and «Загружаем…» with no «Повторить»; the day buttons are in the state of the top one; then the real number", async () => {
  const hold = deferred();
  const { page } = await openSchedule(() => hold.promise.then(() => ({ json: LESSONS })), 1280);
  assert.match(await tile(page), /^План недели\s*—\s*Загружаем…$/);
  assert.match(await tab(page), /^На неделю\s*—$/);
  await page.locator('button[aria-label="Открыть подробный план недели"]').click();
  await page.waitForSelector('[data-testid="week-plan-unknown"]');
  assert.equal(await page.locator('[data-testid="week-plan-tiles"]').count(), 0, "no tiles with dashes");
  assert.match(plain(await page.textContent('[data-testid="week-plan-unknown"]')), /^Загружаем…$/);
  assert.equal(await page.locator('[role="dialog"] button:has-text("Повторить")').count(), 0, "nothing failed - nothing to retry");
  await page.locator('[role="dialog"]').getByRole("button", { name: /Закрыть|Отмена/ }).last().click();
  await page.waitForSelector('[role="dialog"]', { state: "detached" });
  await page.locator("button", { hasText: "На неделю" }).first().click();
  await page.waitForSelector('[data-testid="week-grid-loading"]');
  assert.equal(await page.locator('[data-testid="week-grid-loading"]').count(), 1, "ONE line in the grid");
  assert.equal(await page.locator("text=Нет занятий").count(), 0);
  const adds = await addState(page);
  assert.deepEqual([adds.days.length, adds.days.every((x) => x === adds.top)], [7, true], `the day buttons are in the state of the top one: ${JSON.stringify(adds)}`);
  hold.open();
  await shownNumber(page);
  assert.match(await tile(page), /^План недели\s*3\s*урока/);
  assert.equal(await page.locator('[data-testid="week-grid-loading"]').count(), 0);
  assert.equal(await page.locator('[data-testid="week-plan-unknown"]').count(), 0);
  await page.close();
});

test("Э3: the teacher moves to the NEXT week and it cannot be read - the numbers of the week he left are not shown under the new dates: a dash, one banner; back to the week that is here - its numbers at once", async () => {
  const { page } = await openSchedule(() => ({ json: LESSONS }), 1280);
  await shownNumber(page);
  await page.locator("button", { hasText: "На неделю" }).first().click();
  await page.locator('button[title="Следующая неделя"]').click();
  await page.waitForSelector(`text="${NOT_LOADED}"`);
  assert.equal(await tile(page), "План недели—");
  assert.match(await tab(page), /^На неделю\s*—$/);
  assert.equal(await page.locator("text=Нет занятий").count(), 0);
  assert.equal(await exact(page, NOT_LOADED), 1);
  await page.locator('button:has-text("К текущей неделе")').click();
  await shownNumber(page);
  assert.match(await tile(page), /^План недели\s*3\s*урока/);
  await page.close();
});

// ── ЭФ9 / ЭФ10 / ЭФ14: the window «План недели» WITH data - the tiles add up to the rows; the name of the group is seen; a cancellation is stronger than a replacement ──
const WHO = { id: "s1", name: "Каримов Н." };
const tileOf = async (page, title) => plain(await page.locator(`p:text-is('${title}')`).locator("xpath=..").textContent());
const planServer = (lessons, statuses = {}) => (r) => {
  if (r.path === "/auth/org/groups") return { json: world.groups };
  if (r.path === "/auth/org/schedule") return { json: [] };
  if (r.path === "/auth/org/schedule/occurrences") return { json: lessons };
  if (r.path === "/auth/org/attendance/open-actions") return { json: [] };
  if (/\/auth\/org\/groups\/[^/]+\/attendance$/.test(r.path)) return { json: { records: {}, statuses, versions: {}, rosterStudentIds: {} } };
  if (r.path === "/exams/live-summary") return { json: [] };
  return null;
};
async function openPlanWindow(lessons, statuses, width) {
  const run = await openPage(ctx.browser, "lesson-tails.entry.tsx", planServer(lessons, statuses), { width, height: width === 375 ? 800 : 900, today: DAY });
  await run.page.evaluate(() => window.mount("schedule", { id: "u1", role: "teacher", org_role: "teacher" }));
  await run.page.waitForSelector("text=Посещаемость сегодня");
  await shownNumber(run.page);
  await run.page.locator('button[aria-label="Открыть подробный план недели"]').click();
  await run.page.waitForSelector('[data-testid="week-plan-row"]');
  return run;
}
const tiles = async (page) => Object.fromEntries(await page.locator('[data-testid^="week-plan-tile-"]').evaluateAll((els) => els.map((el) => [el.getAttribute("data-testid").replace("week-plan-tile-", ""), Number(el.querySelector("p:last-child").textContent)])));
const labels = async (page) => (await page.locator('[data-testid="week-plan-row-status"]').allTextContents()).map((t) => plain(t));
const count = (list, word) => list.filter((x) => x === word).length;
const cancelledStatus = (...ls) => Object.fromEntries(ls.map((l) => [`${DAY}_${l.id}`, "cancelled"]));

// Э2Ф3: the panel of a lesson the teacher opens from the day list.  «Этот урок ведёт … Отметки, перенос и отмена — у него» is said while the substitute LEADS; a CANCELLED lesson with a substitute is «Отменён» on the card
// and has nothing to mark, move or cancel - the panel does not say it.  Only the phrase moves: the buttons of the panel are the same as before (the flag of the rights `ledByOther` is not touched).
const openLessonPanel = async (lesson, status, width) => {
  const server = (r) => {
    if (/\/auth\/org\/groups\/[^/]+$/.test(r.path)) return { json: { ...world.groups[0], students: [{ id: "st1", first_name: "Иван", last_name: "Иванов", full_name: "Иванов Иван" }] } };
    return planServer([lesson], { [`${DAY}_${lesson.id}`]: status })(r);
  };
  const run = await openPage(ctx.browser, "lesson-tails.entry.tsx", server, { width, height: width === 375 ? 800 : 900, today: DAY });
  await run.page.evaluate(() => window.mount("schedule", { id: "u1", role: "teacher", org_role: "teacher" }));
  await run.page.waitForSelector("text=Посещаемость сегодня");
  await shownNumber(run.page);
  await run.page.locator("div.cursor-pointer", { hasText: lesson.groupName }).first().click();
  await run.page.waitForSelector('[role="dialog"]');
  await run.page.waitForTimeout(600);
  const panel = await run.page.evaluate(() => ({ led: document.querySelectorAll('[data-testid="led-by-other"]').length,
    buttons: [...document.querySelectorAll('[role="dialog"] button')].map((b) => (b.getAttribute("aria-label") || b.textContent).trim()), text: document.querySelector('[role="dialog"]').textContent }));
  return { ...run, panel };
};
for (const width of [1280, 375]) {
  test(`Э2Ф3 (${width}): a CANCELLED lesson with a substitute - the panel does not say «Урок ведёт … у него» and has the same buttons; the lesson the substitute LEADS says it, with its menu`, async () => {
    const gone = await openLessonPanel(lessonOf(1, { replacedBy: WHO }), "cancelled", width);
    assert.equal(gone.panel.led, 0, "no phrase");
    assert.doesNotMatch(plain(gone.panel.text), /у него|ведёт Каримов/);
    assert.deepEqual(gone.panel.buttons, ["Закрыть"], "the buttons of the panel are what they were: only «Закрыть» (no action is added or taken)");
    await gone.page.close();
    const leads = await openLessonPanel(lessonOf(1, { replacedBy: WHO }), "scheduled", width);
    assert.equal(leads.panel.led, 1);
    assert.match(plain(leads.panel.text), /Этот урок ведёт Каримов Н\. Отметки, перенос и отмена — у него\./);
    assert.deepEqual(leads.panel.buttons, ["Закрыть", "Дополнительные действия с уроком"]);
    await leads.page.close();
    const byOutcome = await openLessonPanel(lessonOf(1, { replacedBy: WHO, substitutionOutcome: { kind: "cancelled", movedTo: null } }), "scheduled", width);
    assert.equal(byOutcome.panel.led, 0, "cancelled by the outcome of the cancellation (the status of the day is not yet «cancelled») - no phrase either");
    await byOutcome.page.close();
  });
}
for (const width of [1280, 375]) {
  test(`ЭФ9 (${width}): 0 of his own + 3 led by a substitute + 2 cancelled -> the tiles 0 / 0 / 2 and «Ведёт замена 3»; the five rows are the sum`, async () => {
    const led = [1, 2, 3].map((n) => lessonOf(n, { replacedBy: WHO }));
    const gone = [4, 5].map((n) => lessonOf(n));
    const { page, errors } = await openPlanWindow([...led, ...gone], cancelledStatus(...gone), width);
    assert.deepEqual(await tiles(page), { planned: 0, completed: 0, cancelled: 2, led: 3 });
    const list = await labels(page);
    assert.equal(list.length, 5);
    assert.deepEqual([count(list, "Ведёт замена"), count(list, "Отменён")], [3, 2]);
    assert.equal(plain(await page.locator('[data-testid="week-plan-tile-led"] p').first().textContent()), "Ведёт замена");
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
  test(`ЭФ9 / ЭФ14 (${width}): the tiles add up to the rows in a mixed week - 2 of his own (1 held), 1 cancelled of his own, 1 cancelled WITH a substitute, 2 led by a substitute, 1 moved away`, async () => {
    const own = [lessonOf(1), lessonOf(2)];
    const ownGone = lessonOf(3);
    const subGone = lessonOf(4, { replacedBy: WHO });
    const led = [5, 6].map((n) => lessonOf(n, { replacedBy: WHO }));
    const moved = lessonOf(7, { substitutionOutcome: { kind: "rescheduled", movedTo: { date: "2026-11-27", startTime: "10:00" } } });
    const statuses = { ...cancelledStatus(ownGone, subGone, moved), [`${DAY}_${own[0].id}`]: "completed" };
    const { page } = await openPlanWindow([...own, ownGone, subGone, ...led, moved], statuses, width);
    const t = await tiles(page);
    const list = await labels(page);
    assert.deepEqual(t, { planned: 2, completed: 1, cancelled: 2, moved: 1, led: 2 }, JSON.stringify(t));
    assert.equal(t.planned + t.cancelled + t.moved + t.led, list.length, `the tiles add up to the rows: ${JSON.stringify(t)} ${list.length}`);
    // ЭФ14: the cancelled lesson with a substitute is «Отменён» like the one of his own, in «Отменено 2» - not in «Ведёт замена»
    assert.deepEqual([count(list, "Отменён"), count(list, "Ведёт замена"), count(list, "Перенесён"), count(list, "Проведён")], [t.cancelled, t.led, t.moved, t.completed]);
    // the tile of the plan says the same words as the tiles (the numbers of the page agree)
    await page.keyboard.press("Escape");
    await page.waitForSelector('[role="dialog"]', { state: "detached" });
    assert.match(await tileOf(page, "План недели"), /^План недели\s*2\s*урока/);
    assert.match(plain(await page.textContent("body")), /Вы ведёте 2 занятия · ведёт замена: 2/, "the line of the day: his own, the substitute's");
    // LESSONS 201 (г): every number of the page agrees with the cards under it - the day tile, its tab, the week tab, the cards with the mark
    const cards = await page.locator("div.rounded-2xl.cursor-pointer.group").count();
    assert.equal(cards, list.length, "a card of the day per lesson of the list");
    assert.equal(await page.locator('[data-testid="led-by-substitute"]').count(), t.led, "the cards with «Ведёт замена» are the number of the tile");
    assert.match(await tileOf(page, "Сегодня"), new RegExp(`^Сегодня\\s*${cards - t.cancelled - t.moved - t.led}\\s*урока`), "the tile of the day: his own = cards - cancelled - moved - led");
    assert.match(await tab(page, "Сегодня"), new RegExp(`Сегодня\\s*${t.planned}$`));
    assert.match(await tab(page, "На неделю"), new RegExp(`На неделю\\s*${t.planned}$`));
    await page.close();
  });
  test(`ЭФ15 / Э2Ф2 (${width}): a lesson already HELD by the substitute: «Провела замена» in the list (grey), «ведёт замена» in the counter - one rule; it is not his «Проведено» and not a green «Проведён»`, async () => {
    const held = lessonOf(1, { replacedBy: WHO });
    const mine = lessonOf(2);
    const { page } = await openPlanWindow([held, mine], { [`${DAY}_${held.id}`]: "completed" }, width);
    assert.deepEqual(await tiles(page), { planned: 1, completed: 0, cancelled: 0, led: 1 });
    assert.deepEqual((await labels(page)).sort(), ["Запланирован", "Провела замена"].sort());
    const cls = await page.locator('[data-testid="week-plan-row-status"]').evaluateAll((els) => els.map((el) => [el.textContent.trim().replace(/\s+/g, " "), el.className]));
    const heldClass = cls.find(([word]) => word === "Провела замена")[1];
    assert.match(heldClass, /bg-slate-100/, "neutral grey like «Ведёт замена», not green");
    assert.doesNotMatch(heldClass, /emerald/);
    await page.close();
  });
  // Э2Ф2: the number under EVERY tile is the number of the rows whose words it is made of (a tile per word set)
  test(`Э2Ф2 (${width}): the number under each tile = the rows of its words: По плану = Проведён + Идёт + Не отмечен + Запланирован; Проведено = Проведён; Отменено = Отменён; Перенесено = Перенесён; Ведёт замена = Ведёт замена + Провела замена`, async () => {
    const done = lessonOf(1);
    const planned = lessonOf(2);
    const heldBySub = lessonOf(3, { replacedBy: WHO });
    const leadsSub = lessonOf(4, { replacedBy: WHO });
    const gone = lessonOf(5);
    const goneSub = lessonOf(6, { replacedBy: WHO });
    const moved = lessonOf(7, { substitutionOutcome: { kind: "rescheduled", movedTo: { date: "2026-11-27", startTime: "10:00" } } });
    const statuses = { ...cancelledStatus(gone, goneSub, moved), [`${DAY}_${done.id}`]: "completed", [`${DAY}_${heldBySub.id}`]: "completed" };
    const { page } = await openPlanWindow([done, planned, heldBySub, leadsSub, gone, goneSub, moved], statuses, width);
    const t = await tiles(page);
    const list = await labels(page);
    const rows = (...words) => words.reduce((sum, word) => sum + count(list, word), 0);
    assert.deepEqual(t, { planned: 2, completed: 1, cancelled: 2, moved: 1, led: 2 }, JSON.stringify(t));
    assert.equal(t.planned, rows("Проведён", "Идёт", "Не отмечен", "Запланирован"), "По плану");
    assert.equal(t.completed, rows("Проведён"), "Проведено");
    assert.equal(t.cancelled, rows("Отменён"), "Отменено");
    assert.equal(t.moved, rows("Перенесён"), "Перенесено");
    assert.equal(t.led, rows("Ведёт замена", "Провела замена"), "Ведёт замена");
    assert.equal(list.length, 7);
    await page.close();
  });
  test(`ЭФ14 (${width}): 4 lessons led by a substitute + 1 cancelled with a substitute -> «Ведёт замена: 4» and «Отменено 1»; the day says the same`, async () => {
    const lessons = [1, 2, 3, 4, 5].map((n) => lessonOf(n, { replacedBy: WHO }));
    const { page } = await openPlanWindow(lessons, cancelledStatus(lessons[4]), width);
    assert.deepEqual(await tiles(page), { planned: 0, completed: 0, cancelled: 1, led: 4 });
    const list = await labels(page);
    assert.deepEqual([count(list, "Ведёт замена"), count(list, "Отменён"), list.length], [4, 1, 5]);
    await page.keyboard.press("Escape");
    await page.waitForSelector('[role="dialog"]', { state: "detached" });
    assert.match(await tileOf(page, "План недели"), /^План недели\s*0\s*уроков.*Ведёт замена: 4 · отменено или перенесено: 1$/);
    assert.match(await tileOf(page, "Сегодня"), /^Сегодня\s*0\s*уроков.*Ведёт замена: 4$/);
    assert.match(plain(await page.textContent("body")), /Вы ведёте 0 занятий · ведёт замена: 4/);
    assert.equal(await page.locator('[data-testid="led-by-substitute"]').count(), 4, "the cards: four with the mark, the fifth says «Урок отменён»");
    await page.close();
  });
  // ЭФ10: the name of the group is SEEN in every row (geometry, LESSONS 203), the arrow is inside the row and the window
  test(`ЭФ10 (${width}): names of the groups of 30+ signs - every row shows the whole name (not cut, not zero width), the rows of different groups can be told apart, the arrow is inside the window`, async () => {
    const names = ["Индивидуальный курс подготовки к олимпиаде по математике", "Подготовка к вступительным экзаменам в лицей при университете", "Разговорный английский для взрослых начинающих уровня A1"];
    const lessons = names.map((groupName, i) => lessonOf(i + 1, { groupName }));
    const { page } = await openPlanWindow(lessons, {}, width);
    const rows = await page.evaluate(() => [...document.querySelectorAll('[data-testid="week-plan-row"]')].map((grid) => {
      const button = grid.closest("button");
      const dialog = grid.closest('[role="dialog"]').getBoundingClientRect();
      const group = grid.querySelector('[data-testid="week-plan-row-group"] p').getBoundingClientRect();
      const nameEl = grid.querySelector('[data-testid="week-plan-row-group"] p');
      const arrow = button.lastElementChild.getBoundingClientRect();
      const box = button.getBoundingClientRect();
      const status = grid.querySelector('[data-testid="week-plan-row-status"]').getBoundingClientRect();
      const lineHeight = parseFloat(getComputedStyle(nameEl).lineHeight);
      return { text: nameEl.textContent, width: Math.round(group.width), lines: Math.round(group.height / lineHeight), cut: nameEl.scrollWidth > nameEl.clientWidth + 1 || /truncate|line-clamp/.test(nameEl.className),
        arrowInside: arrow.right <= box.right + 0.5 && arrow.right <= dialog.right && arrow.left >= box.left, statusInside: status.right <= box.right && status.left >= box.left, groupInsideRow: group.right <= box.right && group.left >= box.left };
    }));
    assert.equal(rows.length, 3);
    for (const row of rows) {
      assert.ok(row.width >= 100, `the name has room: ${JSON.stringify(row)}`);
      assert.ok(!row.cut && row.arrowInside && row.statusInside && row.groupInsideRow, JSON.stringify(row));
    }
    assert.equal(new Set(rows.map((row) => row.text)).size, 3, "three different names are shown");
    const probe = await page.evaluate(layoutProbe, '[role="dialog"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false], `nothing leaves its box at ${width}`);
    await page.close();
  });
}
