// DAYOFF-1 Э1-Э7 / Р2-9..Р2-12: the windows of a day off on the server's OWN answers (tests/fixtures/lessonRules/day_off_*), 1280 / 375, long names of groups.
// No click under a stopped clock (LESSONS 198): the page clock runs. «Видно» is a rectangle and a check of the parents, not the text in the DOM (LESSONS 203).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { setup, OWNER } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { answer, WORLD_DAY, plain: plainBase } = require("./helpers/lesson-rules-answers.cjs");
const plain = (text) => plainBase(String(text ?? "").replace(/⁠/g, ""));
const root = path.join(__dirname, "..");
// the pure functions of src/lib (.ts) are read through the same loader as in the unit tests of the screens
const ts = require("typescript");
const compile = (mod, filename) => mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, filename);
require.extensions[".ts"] = compile;
const Module = require("node:module");
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) { return resolveFilename.call(this, request.startsWith("@/") ? path.join(root, "src", request.slice(2)) : request, ...rest); };

const ctx = setup(test);
const APPLIED = answer("day_off_applied");
const DAY = APPLIED.dayOff;
const PREVIEW = /\/days-off\/preview$/;
const VOID = /\/days-off\/[^/]+\/void$/;
const noise = (errors) => errors.filter((text) => !/404|Failed to load resource/.test(text));
const LONG = ["Подготовка к олимпиаде по математике, 9 класс", "Английский язык: продвинутый уровень, вечер", "Г".repeat(32)];   // 45, 44, 32 знака
const longer = (lessons) => lessons.map((lesson, index) => ({ ...lesson, groupName: LONG[index % LONG.length] }));
const KEPT = answer("day_off_preview_kept_converted_cancel_with_money_text");
const SHORT = answer("day_off_preview_short_money_text");
const WAITING_ONLY = answer("day_off_preview_kept_waiting_only_remaining");
const NO_RECALC = answer("day_off_preview_kept_without_recalculation");
const VOID_CLOSED = answer("day_off_void_period_closed");
const VOID_CLOSED_DRY = answer("day_off_void_dry_run_period_closed");

const server = ({ preview = null, voidDry = null, voided = null, days = [DAY] } = {}) => (r) => {
  if (r.method === "GET" && r.path === "/auth/org/days-off") return { json: days };
  if (PREVIEW.test(r.path)) return { json: preview ?? KEPT };
  if (r.method === "POST" && r.path === "/auth/org/days-off") return { json: APPLIED };
  if (VOID.test(r.path)) return { json: /dry_run=true/.test(r.query) ? (voidDry ?? VOID_CLOSED_DRY) : (voided ?? VOID_CLOSED) };
  return null;
};
async function open(srv, width = 1280, who = OWNER) {
  const run = await openPage(ctx.browser, "lesson-rules.entry.tsx", srv, { width, height: width === 375 ? 800 : 900, today: WORLD_DAY });
  await run.page.evaluate((user) => window.mount("days-off", user), who);
  await run.page.waitForSelector('[data-testid="days-off-panel"]');
  return run;
}
async function openGive(srv, width = 1280) {
  const run = await open(srv, width);
  await run.page.waitForSelector('[data-testid="days-off-list"]');
  await run.page.click('[data-testid="day-off-new"]');
  await run.page.waitForSelector('[data-testid="day-off-plan-text"]');
  return run;
}
async function openVoid(srv, width = 1280) {
  const run = await open(srv, width);
  await run.page.waitForSelector('[data-testid="days-off-list"]');
  await run.page.click("text=Отменить выходной >> nth=0");
  await run.page.waitForSelector('[data-testid="day-off-kept"]');
  return run;
}
const rows = (page, id) => page.locator(`[data-testid="${id}"] li`).count();
const head = async (page, id) => plain(await page.locator(`[data-testid="${id}"] > p`).first().textContent());
/** Every row of the list is INSIDE the window, nothing above it clips it (overflow) and it is not cut by an ellipsis: «visible» as a rectangle, not as text in the DOM. */
async function rowsVisible(page, id) {
  return page.evaluate((testId) => {
    const dialog = document.querySelector('[role="dialog"]').getBoundingClientRect();
    const bad = [];
    for (const li of document.querySelectorAll(`[data-testid="${testId}"] li`)) {
      const box = li.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) bad.push("empty box");
      if (box.left < dialog.left - 1 || box.right > dialog.right + 1) bad.push(`out of the window ${Math.round(box.left)}..${Math.round(box.right)}`);
      if (li.scrollWidth > li.clientWidth + 1) bad.push("wider than itself");
      for (let el = li; el && el !== document.body; el = el.parentElement) {
        const style = getComputedStyle(el);
        if (style.textOverflow === "ellipsis" || (style.overflowX === "hidden" && el.scrollWidth > el.clientWidth + 1)) bad.push(`clipped by ${el.tagName}`);
      }
    }
    return bad;
  }, id);
}

for (const width of [1280, 375]) {
  test(`Э1 (${width}): «Остаются отменёнными по вине центра · N»: the confirmed «по вине центра» lessons in a calm block, a line as everywhere, the number = the rows; long names are seen`, async () => {
    assert.equal(KEPT.keptCentre.length, 1);
    const preview = { ...KEPT, cancellable: longer(KEPT.cancellable), convertible: longer(KEPT.convertible), blocked: longer(KEPT.blocked), keptCentre: longer([...KEPT.keptCentre, { ...KEPT.keptCentre[0], lessonId: "x2", date: "2026-11-24", groupName: "Г".repeat(40) }]) };
    const { page, errors } = await openGive(server({ preview }), width);
    assert.equal(await head(page, "day-off-kept-centre"), "Остаются отменёнными по вине центра · 2");
    assert.equal(await rows(page, "day-off-kept-centre"), 2, "the number under the title = the rows");
    assert.match(plain(await page.textContent('[data-testid="day-off-kept-centre"] li')), /^пн, 23 ноября · 14:00–15:30 · Подготовка к олимпиаде|^пн, 23 ноября · 14:00–15:30 · /);
    assert.equal(await page.$eval('[data-testid="day-off-kept-centre"]', (el) => /amber/.test(el.className)), false, "a calm block: the lessons stay as they are, nothing is wrong");
    assert.equal(await head(page, "day-off-convertible"), "Ждут решения — станут праздником · 1", "Р2-10: the owner sees that the day off closes his queue");
    assert.equal(await rows(page, "day-off-convertible"), 1);
    assert.equal(await head(page, "day-off-blocked"), "Не будут отменены · 1");
    assert.equal(await rows(page, "day-off-blocked"), 1);
    assert.equal(await rows(page, "day-off-cancellable"), 2, "the server's sentence over the cancellations: «2 урока», 2 rows");
    for (const id of ["day-off-kept-centre", "day-off-convertible", "day-off-blocked", "day-off-cancellable"]) assert.deepEqual(await rowsVisible(page, id), [], `${id}: every row is visible at ${width}`);
    const probe = await page.evaluate(layoutProbe, '[role="dialog"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false], `nothing leaves its box at ${width}`);
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

test("Э1: a long list of the kept lessons folds as every list does: «Показать все N» opens the rest, the number stays", async () => {
  const many = Array.from({ length: 7 }, (_, index) => ({ ...KEPT.keptCentre[0], lessonId: `k${index}`, date: `2026-11-${String(23 + (index % 3)).padStart(2, "0")}`, startTime: `${10 + index}:00` }));
  const { page } = await openGive(server({ preview: { ...KEPT, keptCentre: many } }));
  assert.equal(await head(page, "day-off-kept-centre"), "Остаются отменёнными по вине центра · 7");
  assert.equal(await rows(page, "day-off-kept-centre"), 5);
  assert.equal(plain(await page.textContent('[data-testid="day-off-kept-centre-toggle"]')), "Показать все 7");
  await page.click('[data-testid="day-off-kept-centre-toggle"]');
  assert.equal(await rows(page, "day-off-kept-centre"), 7);
  await page.close();
});

test("Э1: no kept lesson - no block at all (an empty frame is not left)", async () => {
  assert.deepEqual(SHORT.keptCentre, []);
  const { page } = await openGive(server({ preview: SHORT }));
  assert.equal(await page.locator('[data-testid="day-off-kept-centre"]').count(), 0);
  const old = answer("day_off_preview_cancel_and_convert");
  assert.equal(old.keptCentre, undefined, "an old answer has no field at all");
  await page.close();
  const again = await openGive(server({ preview: old }));
  assert.equal(await again.page.locator('[data-testid="day-off-kept-centre"]').count(), 0);
  await again.page.close();
});

test("Э2 / ЭФ3: the sentences about the money are `moneyText` and `payrollText` of the server as they are, each on its OWN line (both variants); no copy on the screen", async () => {
  for (const preview of [KEPT, SHORT, NO_RECALC, WAITING_ONLY]) {
    const { page } = await openGive(server({ preview }));
    assert.equal(plain(await page.textContent('[data-testid="day-off-money-text"]')), plain(preview.moneyText));
    if (!preview.payrollText) {
      // FIX1 СФ4: the server says nothing about the payroll when nothing is cancelled - the screen has NO second line (and no empty one)
      assert.equal(await page.locator('[data-testid="day-off-payroll-text"]').count(), 0);
      assert.equal(await page.locator('[data-testid="day-off-money"] p').count(), 1);
    } else {
      assert.equal(plain(await page.textContent('[data-testid="day-off-payroll-text"]')), plain(preview.payrollText));
      const [first, second] = await Promise.all(["day-off-money-text", "day-off-payroll-text"].map((id) => page.$eval(`[data-testid="${id}"]`, (el) => { const box = el.getBoundingClientRect(); return { top: box.top, bottom: box.bottom, display: getComputedStyle(el).display }; })));
      assert.ok(second.top >= first.bottom - 0.5, `ЭФ3: the payroll line starts under the money line (${first.bottom} / ${second.top})`);
      assert.equal(first.display, "block");
    }
    await page.close();
  }
  assert.equal(NO_RECALC.payrollText, "", "the real answer: an empty payrollText");
  assert.notEqual(KEPT.moneyText, SHORT.moneyText, "the two variants of the server differ and the screen follows each");
  assert.match(KEPT.moneyText, /сохраняется/);
  assert.doesNotMatch(SHORT.moneyText, /сохраняется/);
});

for (const width of [1280, 375]) {
  test(`ЭФ3 (${width}): the money block has air from the frames around it (it is not glued to the neighbours), the two lines do not touch`, async () => {
    const { page } = await openGive(server({ preview: KEPT }), width);
    const gap = await page.evaluate(() => {
      const money = document.querySelector('[data-testid="day-off-money"]');
      const box = money.getBoundingClientRect();
      const before = money.previousElementSibling.getBoundingClientRect();
      const after = money.nextElementSibling.getBoundingClientRect();
      const [one, two] = [...money.querySelectorAll("p")].map((p) => p.getBoundingClientRect());
      return { above: box.top - before.bottom, below: after.top - box.bottom, between: two.top - one.bottom, count: money.querySelectorAll("p").length };
    });
    assert.equal(gap.count, 2);
    assert.ok(gap.above >= 6 && gap.below >= 6, `air above and below the block: ${JSON.stringify(gap)}`);
    assert.ok(gap.between >= 3, `the two lines are apart: ${gap.between}`);
    await page.close();
  });
}

test("Э2 (LESSONS 204): the answer has no `moneyText` (an old answer / a role that was not told) - no sentence about the money at all, not «не изменятся»", async () => {
  const bare = { ...KEPT };
  delete bare.moneyText;
  delete bare.payrollText;
  const { page } = await openGive(server({ preview: bare }));
  assert.equal(await page.locator('[data-testid="day-off-money"]').count(), 0);
  assert.doesNotMatch(plain(await page.textContent('[role="dialog"]')), /Деньги учеников|не изменятся|перерасчёт|в зарплату/);
  await page.close();
  const half = { ...KEPT, moneyText: "", payrollText: "В зарплату преподавателей отменённые уроки не войдут." };
  const second = await openGive(server({ preview: half }));
  assert.equal(plain(await second.page.textContent('[data-testid="day-off-money"]')), half.payrollText, "only the part the server said");
  assert.equal(await second.page.locator('[data-testid="day-off-money"] p').count(), 1, "ЭФ3: an empty field - no second line, no empty line");
  assert.equal(await second.page.locator('[data-testid="day-off-money-text"]').count(), 0);
  await second.page.close();
});

test("Э2: the role without the money right does not get the window: no «Назначить выходной», no «Отменить выходной»; the list of days off is read-only and the card says why", async () => {
  const who = { role: "admin", org_role: "admin", payments_access: false };
  const past = { ...DAY, id: "p", dateFrom: "2026-11-20", dateTo: "2026-11-20" };
  const { page, calls } = await open(server({ days: [DAY, past] }), 1280, who);
  await page.waitForSelector('[data-testid="days-off-list"]');
  assert.equal(await page.locator('[data-testid="day-off-new"]').count(), 0);
  assert.equal(await page.locator("button", { hasText: "Отменить выходной" }).count(), 0);
  assert.equal(plain(await page.textContent('[data-testid="day-off-no-right"]')), "Назначает и отменяет владелец или администратор с доступом к деньгам. Список выходных виден вам, менять его нельзя.");
  assert.ok((await rows(page, "days-off-list")) + (await rows(page, "days-off-past-list")) >= 2, "the list itself is seen");
  assert.equal(calls.some((call) => PREVIEW.test(call.path) || VOID.test(call.path)), false, "no request of a window was made");
  assert.doesNotMatch(plain(await page.textContent('[data-testid="days-off-panel"]')), /перерасчёт|Деньги учеников/);
  await page.close();
});

test("Э4: the subtitle of the window says only what the day off does; no «ученики увидят причину» (there is no student cabinet)", async () => {
  const { page } = await openGive(server());
  const dialog = plain(await page.textContent('[role="dialog"]'));
  assert.match(dialog, /Уроки этих дней отменятся у всех групп центра\./);
  assert.doesNotMatch(dialog, /ученики увидят|увидят причину/);
  await page.close();
});

for (const width of [1280, 375]) {
  test(`ЭФ1 (${width}): the waiting cancellations of one-off lessons (the server's \`keptWaiting\`) are a calm block «Ждут решения — выходной их не меняет · N» of their own, NOT in «Не будут отменены»; the blocks go in the order of the spec; long names are seen`, async () => {
    const waiting = KEPT.blocked[0];
    const keptWaiting = longer([0, 1, 2].map((n) => ({ ...WAITING_ONLY.keptWaiting[0], lessonId: `w${n}`, date: `2026-11-2${3 + n}`, groupName: "x" })));
    const preview = { ...KEPT, cancellable: longer(KEPT.cancellable), convertible: longer(KEPT.convertible), blocked: longer([waiting]), keptCentre: longer(KEPT.keptCentre), keptWaiting };
    assert.equal(WAITING_ONLY.keptWaiting[0].code, "one_off_waiting");
    const { page, errors } = await openGive(server({ preview }), width);
    assert.equal(await head(page, "day-off-kept-waiting"), "Ждут решения — выходной их не меняет · 3");
    assert.equal(await rows(page, "day-off-kept-waiting"), 3, "the number = the rows");
    assert.equal(await head(page, "day-off-blocked"), "Не будут отменены · 1", "the waiting ones are not counted here");
    assert.equal(await page.$eval('[data-testid="day-off-kept-waiting"]', (el) => /amber/.test(el.className)), false, "a calm block: nothing is wrong, the lessons are cancelled already");
    // Э2-2: the title already says why they wait; no reason is repeated under every line (only «дата · время · группа»)
    assert.equal(await page.locator('[data-testid="day-off-kept-waiting"] [data-testid="day-off-lesson-reason"]').count(), 0, "no reason under the lines");
    assert.equal(plain(await page.textContent('[data-testid="day-off-kept-waiting"]')).includes("отмена остаётся ждать решения"), false, "the sentence of the reason is not repeated");
    assert.ok(await page.locator('[data-testid="day-off-blocked"] [data-testid="day-off-lesson-reason"]').count() > 0, "the amber block keeps the reason of each line");
    const order = await page.$$eval('[data-testid="day-off-plan"] > [data-testid]', (nodes) => nodes.map((n) => n.getAttribute("data-testid")));
    const ids = ["day-off-cancellable", "day-off-convertible", "day-off-blocked", "day-off-kept-waiting", "day-off-kept-centre", "day-off-money", "day-off-exams-note"];
    assert.deepEqual(order.filter((id) => ids.includes(id)), ids, "cancelled -> become a holiday -> not cancelled (amber) -> wait, unchanged -> stay by the fault of the centre");
    assert.deepEqual(await rowsVisible(page, "day-off-kept-waiting"), []);
    const probe = await page.evaluate(layoutProbe, '[role="dialog"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false], `nothing leaves its box at ${width}`);
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

test("ЭФ1: the real answer with only a waiting one-off lesson left: the block, the title of the server «Новых отмен не будет», no «Не будут отменены», only the money sentence of the server", async () => {
  const { page } = await openGive(server({ preview: WAITING_ONLY }));
  assert.equal(await head(page, "day-off-kept-waiting"), "Ждут решения — выходной их не меняет · 1");
  assert.equal(await rows(page, "day-off-kept-waiting"), 1);
  assert.equal(plain(await page.textContent('[data-testid="day-off-plan-text"]')), WAITING_ONLY.title);
  for (const id of ["day-off-blocked", "day-off-cancellable", "day-off-convertible", "day-off-kept-centre"]) assert.equal(await page.locator(`[data-testid="${id}"]`).count(), 0, `${id}: no empty frame`);
  await page.close();
});

test("Э2-3: the note about exams is shown only when the day off cancels some lesson: not with «Новых отмен не будет» (both real answers), yes with the ordinary preview", async () => {
  for (const preview of [WAITING_ONLY, NO_RECALC]) {
    assert.equal(preview.cancellable.length, 0);
    const { page } = await openGive(server({ preview }));
    assert.equal(await page.locator('[data-testid="day-off-exams-note"]').count(), 0, preview.title);
    assert.equal(plain(await page.textContent('[data-testid="day-off-plan"]')).includes("назначьте заново"), false);
    await page.close();
  }
  const { page } = await openGive(server({ preview: KEPT }));
  assert.ok(KEPT.cancellable.length > 0);
  assert.match(plain(await page.textContent('[data-testid="day-off-exams-note"]')), /назначьте заново/);
  await page.close();
});

test("ЭФ1: an answer without `keptWaiting` (an empty list) has no such block; no mixed quotes „ “ anywhere in the window, only «ёлочки»", async () => {
  const { page } = await openGive(server({ preview: KEPT }));
  assert.deepEqual(KEPT.keptWaiting, []);
  assert.equal(await page.locator('[data-testid="day-off-kept-waiting"]').count(), 0);
  assert.doesNotMatch(plain(await page.textContent('[role="dialog"]')), /[„“”]/);
  await page.close();
});

for (const width of [1280, 375]) {
  test(`ЭФ5 (${width}): the notice after «Назначить выходной» counts only what the server sent: the lines are \`blocked\`, the sum is the server's; the waiting one-off lessons (\`keptWaiting\`) are not «Не отменены»`, async () => {
    const applied = { ...APPLIED, blocked: longer(APPLIED.blocked), keptWaiting: longer(WAITING_ONLY.keptWaiting) };
    const srv = (r) => (r.method === "POST" && r.path === "/auth/org/days-off" ? { json: applied } : server({})(r));
    const { page, errors } = await openGive(srv, width);
    await page.fill("#day-off-reason", "Хайит");
    await page.waitForFunction(() => !document.querySelector('[data-testid="day-off-apply"]')?.disabled, null, { timeout: 5000 });
    await page.click('[data-testid="day-off-apply"]');
    await page.waitForSelector('[role="status"]');
    assert.equal(plain(await page.textContent('[role="status"] > p:first-child')), APPLIED.summary);
    assert.equal(await page.locator('[data-testid="day-off-notice-lines"] li').count(), APPLIED.blocked.length, "the lines = what `blocked` has");
    assert.equal(APPLIED.blocked.length, 1);
    assert.ok(!plain(await page.textContent('[data-testid="day-off-notice-lines"]')).includes(WAITING_ONLY.keptWaiting[0].reason), "a waiting one-off lesson is not in «Не отменены»");
    assert.deepEqual(APPLIED.keptWaiting, []);
    assert.equal("moneyText" in APPLIED || "payrollText" in APPLIED || "keptCentre" in APPLIED, false, "the real result has no removed fields");
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

for (const width of [1280, 375]) {
  test(`Э3 (${width}): the cancellation of a day off with a closed month: «Останутся отменёнными · 3» = 3 rows, the reason of the server on the line; the sum of the server is the notice`, async () => {
    assert.deepEqual(VOID_CLOSED_DRY.kept.map((k) => k.code), ["period_closed", "not_restorable", "not_restorable"]);
    const dry = { ...VOID_CLOSED_DRY, kept: longer(VOID_CLOSED_DRY.kept) };
    const { page, errors } = await openVoid(server({ voidDry: dry }), width);
    assert.equal(await head(page, "day-off-kept"), "Останутся отменёнными · 3");
    assert.equal(await rows(page, "day-off-kept"), 3);
    const first = plain(await page.locator('[data-testid="day-off-kept"] li').first().textContent());
    assert.ok(first.includes(VOID_CLOSED_DRY.kept[0].reason), `the reason of the server on the line: ${first}`);
    assert.equal(await page.locator('[data-testid="day-off-waiting-again"]').count(), 0, "a closed month is not «ждут решения»");
    assert.equal(await page.locator('[data-testid="day-off-void-text"]').count(), 0, "the number is in the title, the sum is not repeated over the block");
    assert.deepEqual(await rowsVisible(page, "day-off-kept"), []);
    const probe = await page.evaluate(layoutProbe, '[role="dialog"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false], `nothing leaves its box at ${width}`);
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

test("Э3: when EVERY kept line is `period_closed` the sentence of the server stands once under the title, the lines are bare; the number is still the rows", async () => {
  const same = { ...VOID_CLOSED_DRY, kept: VOID_CLOSED_DRY.kept.map((k) => ({ ...VOID_CLOSED_DRY.kept[0], lessonId: k.lessonId + "x", date: k.date })) };
  const { page } = await openVoid(server({ voidDry: same }));
  assert.equal(await head(page, "day-off-kept"), "Останутся отменёнными · 3");
  assert.equal(await rows(page, "day-off-kept"), 3);
  assert.equal(plain(await page.textContent('[data-testid="day-off-kept-note"]')), VOID_CLOSED_DRY.kept[0].reason);
  assert.equal((plain(await page.textContent('[data-testid="day-off-kept"]')).match(/Месяц зарплаты закрыт/g) ?? []).length, 1, "once, not on every line");
  await page.close();
});

test("Э3: after the cancellation the notice is the server's sum as it is (a closed month: «Остались отменёнными: 3 урока»)", async () => {
  const { page } = await openVoid(server());
  await page.waitForFunction(() => !document.querySelector('[data-testid="day-off-void-apply"]')?.disabled, null, { timeout: 5000 });
  await page.click('[data-testid="day-off-void-apply"]');
  await page.waitForSelector('[role="status"]');
  assert.equal(plain(await page.textContent('[role="status"] > p:first-child')), VOID_CLOSED.summary);
  await page.close();
});

test("Э5 / Р2-9: the screen keeps no copy of the words «измените / отмените сам выходной», «ученики увидят причину» or the sentence about the money of a day off", () => {
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]));
  const hits = [];
  for (const file of walk(path.join(root, "src")).filter((name) => /\.(ts|tsx)$/.test(name))) {
    const text = fs.readFileSync(file, "utf8");
    for (const pattern of [/измените сам выходной/, /отмените сам выходной/, /ученики увидят причину/, /Ученикам перерасчёта нет, в зарплату/, /DAY_OFF_MONEY_LINE/, /centre_again/]) if (pattern.test(text)) hits.push(`${path.relative(root, file)}: ${pattern}`);
  }
  assert.deepEqual(hits, []);
});

test("Э6 / Р2-12 / Р2-11: a row of a voided day off (the server gave it back its kind «праздник» / «по вине центра», no `day_off`): «Вернуть на отметку», «Вернуть урок» and «Изменить причину» are there by the data of the column; a live day off stays closed", () => {
  const A = require(path.join(root, "src/lib/attendance-excuses.ts"));
  const S = require(path.join(root, "src/lib/schedule-card-actions.ts"));
  const P = require(path.join(root, "src/lib/payf.ts"));
  const L = require(path.join(root, "src/lib/lesson-return.ts"));
  const rights = (cancelKind) => ({ moneyRight: true, cancelKind, started: true, moved: false });
  for (const kind of ["holiday", "centre"]) {
    assert.deepEqual(A.lessonAdminActions("cancelled", "2026-11-23", "2026-11-26", rights(kind)), ["return_review"], `${kind}: a past orphan row goes back to the marking`);
    assert.equal(L.canReturnToReview({ moneyRight: true, archived: false, state: "cancelled", started: true, moved: false, cancelKind: kind }), true);
    assert.equal(P.canChangeKind(true, kind), true, `${kind}: «Изменить причину» is offered`);
    const card = { role: "owner", archived: false, state: "cancelled", date: "2026-11-30", today: "2026-11-26", startTime: "10:00", now: new Date("2026-11-26T07:00:00Z"), moved: false, cancelKind: kind };
    assert.equal(S.canRestoreLesson(card), true, `${kind}: «Вернуть урок» stays visible on a future date (the server may refuse with its own words, which the screen shows)`);
  }
  assert.deepEqual(A.lessonAdminActions("cancelled", "2026-11-23", "2026-11-26", rights("day_off")), ["return_review"], "ЭФ11: a PAST row of a LIVE day off: «Вернуть на отметку» (one rule with the sheet of the lesson)");
  assert.deepEqual(A.lessonAdminActions("cancelled", "2026-11-30", "2026-11-26", rights("day_off")), [], "a row of a LIVE day off that has not begun: the day off gives it back");
  assert.equal(P.canChangeKind(true, "day_off"), false);
  assert.equal(S.canRestoreLesson({ role: "owner", archived: false, state: "cancelled", date: "2026-11-30", today: "2026-11-26", startTime: "10:00", now: new Date("2026-11-26T07:00:00Z"), moved: false, cancelKind: "day_off" }), false);
});

for (const width of [1280, 375]) {
  test(`Э7 / ЭФ4 (${width}): two folded sections: «Прошедшие (N)» - live days off whose date has passed (not struck through, marked «прошёл», each with «Отменить выходной» and a name for the screen reader), «Отменённые (N)» - struck through, no button; the number = the rows`, async () => {
    const past = { ...DAY, id: "past-live", reason: "Хайит прошлой недели", dateFrom: "2026-11-24", dateTo: "2026-11-25", active: true };
    const past2 = { ...DAY, id: "past-live2", reason: "Навруз прошлого года", dateFrom: "2026-11-02", dateTo: "2026-11-02", active: true };
    const cancelled = { ...DAY, id: "voided", reason: "Отменённый праздник", dateFrom: "2026-11-10", dateTo: "2026-11-10", active: false, voidedAt: "2026-11-11T07:00:00" };
    const future = { ...DAY, id: "future", reason: "Навруз", dateFrom: "2026-12-01", dateTo: "2026-12-01", active: true };
    const { page, calls, errors } = await open(server({ days: [past, past2, cancelled, future] }), width);
    await page.waitForSelector('[data-testid="days-off-past"]');
    assert.equal(await page.$eval('[data-testid="days-off-past"]', (el) => el.open), false, "folded at the start");
    assert.equal(await page.$eval('[data-testid="days-off-cancelled"]', (el) => el.open), false, "folded at the start");
    await page.click('[data-testid="days-off-past"] summary');
    await page.click('[data-testid="days-off-cancelled"] summary');
    const rowOf = (text) => page.locator("li", { hasText: text });
    const lineThrough = (text) => rowOf(text).locator("span").first().evaluate((el) => getComputedStyle(el).textDecorationLine);
    assert.equal(await lineThrough("Хайит прошлой недели"), "none", "live: not struck through");
    assert.match(plain(await rowOf("Хайит прошлой недели").locator("span").first().textContent()), /^Хайит прошлой недели · 24\.11\.2026–25\.11\.2026$/, "Э2-4: the section says «Прошедшие»: no «прошёл» tail");
    assert.equal(await rowOf("Хайит прошлой недели").locator("button", { hasText: "Отменить выходной" }).count(), 1, "the button is there");
    assert.equal(await lineThrough("Отменённый праздник"), "line-through");
    // Э2-4: the title says «Отменённые», the line is struck through; the word stays for the screen reader only
    assert.equal(plain(await rowOf("Отменённый праздник").locator("span").first().evaluate((el) => { const c = el.cloneNode(true); c.querySelectorAll(".sr-only").forEach((n) => n.remove()); return c.textContent; })), "Отменённый праздник · 10.11.2026", "no «отменён» tail in the sight");
    assert.equal(plain(await rowOf("Отменённый праздник").locator("span .sr-only").textContent()).trim(), "· отменён", "the screen reader still hears «отменён»");
    assert.equal(await rowOf("Отменённый праздник").locator("button").count(), 0, "a cancelled one has no button");
    assert.equal(await lineThrough("Навруз"), "none");
    assert.equal(await rowOf("Навруз").locator("span").first().textContent().then((t) => /прошёл|отменён/.test(t)), false, "a coming one has no mark");
    assert.equal(await rowOf("Хайит прошлой недели").locator("span").first().textContent().then((t) => /прошёл|отменён/.test(t)), false, "Э2-4: a past live one has no mark either");
    assert.equal(plain(await page.textContent('[data-testid="days-off-past"] summary')), "Прошедшие (2)");
    assert.equal(await rows(page, "days-off-past-list"), 2, "the number = the rows");
    assert.equal(plain(await page.textContent('[data-testid="days-off-cancelled"] summary')), "Отменённые (1)");
    assert.equal(await rows(page, "days-off-cancelled-list"), 1);
    assert.equal(await page.locator('[data-testid="days-off-past-list"] button').count(), 2, "every past live day off has its button");
    assert.equal(await page.locator('[data-testid="days-off-cancelled-list"] button').count(), 0);
    // a name for the screen reader: the date and the reason of THIS day off
    const label = await rowOf("Хайит прошлой недели").locator("button").getAttribute("aria-label");
    assert.equal(plain(label), "Отменить выходной: Хайит прошлой недели, 24.11.2026–25.11.2026");
    const labels = await page.locator('[data-testid="days-off-past-list"] button').evaluateAll((list) => list.map((b) => b.getAttribute("aria-label")));
    assert.equal(new Set(labels).size, 2, "the names differ");
    const probe = await page.evaluate(layoutProbe, '[data-testid="days-off-panel"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
    await rowOf("Хайит прошлой недели").locator("button", { hasText: "Отменить выходной" }).click();
    await page.waitForSelector('[role="dialog"] [data-testid="day-off-kept"]');
    assert.ok(calls.some((call) => VOID.test(call.path) && /dry_run=true/.test(call.query) && call.path.includes("past-live")), "the window asks the server for the dry run of THIS day off");
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

test("ЭФ4: no past live day off - no «Прошедшие»; no cancelled one - no «Отменённые» (no empty section is left)", async () => {
  const future = { ...DAY, id: "future", reason: "Навруз", dateFrom: "2026-12-01", dateTo: "2026-12-01", active: true };
  const { page } = await open(server({ days: [future] }));
  await page.waitForSelector('[data-testid="days-off-list"]');
  assert.equal(await page.locator('[data-testid="days-off-past"]').count(), 0);
  assert.equal(await page.locator('[data-testid="days-off-cancelled"]').count(), 0);
  await page.close();
});

test("ЭФ4: a day off just given for a PAST date opens «Прошедшие» by itself and its button is seen; a day off for a coming date leaves the section folded", async () => {
  const gone = { ...DAY, id: "gone", reason: "Прошедший", dateFrom: "2026-11-20", dateTo: "2026-11-20", active: true };
  for (const [created, expectOpen] of [[gone, true], [{ ...DAY, id: "soon", dateFrom: "2026-12-01", dateTo: "2026-12-01" }, false]]) {
    const days = [DAY, { ...DAY, id: "old", reason: "Старый", dateFrom: "2026-11-02", dateTo: "2026-11-02", active: true }];
    const applied = { ...APPLIED, dayOff: created };
    const srv = (r) => (r.method === "POST" && r.path === "/auth/org/days-off" ? { json: applied } : server({ days })(r));
    const { page } = await openGive(srv);
    await page.fill("#day-off-reason", "Прошедший день");
    await page.waitForFunction(() => !document.querySelector('[data-testid="day-off-apply"]')?.disabled, null, { timeout: 5000 });
    days.push(created);
    await page.click('[data-testid="day-off-apply"]');
    await page.waitForSelector('[role="status"]');
    assert.equal(await page.$eval('[data-testid="days-off-past"]', (el) => el.open), expectOpen);
    if (expectOpen) {
      await page.waitForFunction(() => document.querySelectorAll('[data-testid="days-off-past-list"] li').length === 2);
      const button = page.locator('[data-testid="days-off-past-list"] li', { hasText: "Прошедший" }).locator("button");
      assert.equal(await button.isVisible(), true, "the button is seen, nothing to open first");
      assert.equal(plain(await page.textContent('[data-testid="days-off-past"] summary')), "Прошедшие (2)");
    }
    await page.close();
  }
});

for (const width of [1280, 375]) {
  test(`ЭФ2 (${width}): «Не будут отменены · N»: the line «дата · время · группа», the reason UNDER it on its own line; words are not cut in the middle, only a word longer than the line breaks; the number = the rows`, async () => {
    const base = KEPT.blocked[0];
    const blocked = [
      { ...base, lessonId: "b1", date: "2026-11-23", groupName: LONG[0], reason: "Разовый урок: отмена ждёт решения владельца, поэтому выходной её не трогает", code: "one_off_waiting" },
      { ...base, lessonId: "b2", date: "2026-11-24", groupName: LONG[1], reason: "У урока идёт экзамен: сначала снимите экзамен с урока в разделе экзаменов", code: null },
      { ...base, lessonId: "b3", date: "2026-11-25", groupName: "Г".repeat(60), reason: "Урок уже начался", code: "started" },
    ];
    const { page, errors } = await openGive(server({ preview: { ...KEPT, blocked } }), width);
    assert.equal(await head(page, "day-off-blocked"), "Не будут отменены · 3");
    assert.equal(await rows(page, "day-off-blocked"), 3);
    const info = await page.evaluate(() => {
      const out = [];
      for (const li of document.querySelectorAll('[data-testid="day-off-blocked"] li')) {
        const [first, second] = li.children;
        const a = first.getBoundingClientRect();
        const b = second.getBoundingClientRect();
        const cut = [];
        for (const node of [first, second]) {
          const text = node.firstChild;
          const box = node.getBoundingClientRect();
          let at = 0;
          for (const word of text.textContent.split(/(\s+)/)) {
            if (word.trim() && word.length < 25) {
              const range = document.createRange();
              range.setStart(text, at); range.setEnd(text, at + word.length);
              if (range.getClientRects().length > 1) cut.push(word);
            }
            at += word.length;
          }
        }
        out.push({ under: b.top >= a.bottom - 0.5, wide: li.scrollWidth > li.clientWidth + 1, cut, reasonColor: getComputedStyle(second).color });
      }
      return out;
    });
    for (const row of info) {
      assert.equal(row.under, true, "the reason is under the line");
      assert.equal(row.wide, false, "nothing sticks out of the row (a 60-letter word breaks)");
      assert.deepEqual(row.cut, [], "ordinary words are not cut in the middle");
    }
    assert.deepEqual(await rowsVisible(page, "day-off-blocked"), []);
    const probe = await page.evaluate(layoutProbe, '[role="dialog"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false], `nothing leaves its box at ${width}`);
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

test("Э3 / FIX1 СФ7: the old «по вине центра» row that came back as it was (`centre_back`, the server's own answer): «Останутся отменёнными · 1» with the server's sentence; the number = the rows", async () => {
  const back = answer("day_off_void_old_centre_row_back");
  assert.equal(back.kept[0].code, "centre_back");
  const { page } = await openVoid(server({ voidDry: { ...back, dryRun: true } }));
  assert.equal(await head(page, "day-off-kept"), "Останутся отменёнными · 1");
  assert.equal(await rows(page, "day-off-kept"), 1);
  assert.ok(plain(await page.textContent('[data-testid="day-off-kept"]')).includes(back.kept[0].reason));
  assert.equal(back.kept[0].reason, "Остаётся отменённым по вине центра", "the fixture is the current answer of the server (Э2-1)");
  assert.equal(await page.locator('[data-testid="day-off-waiting-again"]').count(), 0);
  await page.close();
});
