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
  test(`Э1 (${width}): «Остаются „по вине центра“ · N»: the confirmed «по вине центра» lessons in a calm block, a line as everywhere, the number = the rows; long names are seen`, async () => {
    assert.equal(KEPT.keptCentre.length, 1);
    const preview = { ...KEPT, cancellable: longer(KEPT.cancellable), convertible: longer(KEPT.convertible), blocked: longer(KEPT.blocked), keptCentre: longer([...KEPT.keptCentre, { ...KEPT.keptCentre[0], lessonId: "x2", date: "2026-11-24", groupName: "Г".repeat(40) }]) };
    const { page, errors } = await openGive(server({ preview }), width);
    assert.equal(await head(page, "day-off-kept-centre"), "Остаются «по вине центра» · 2");
    assert.equal(await rows(page, "day-off-kept-centre"), 2, "the number under the title = the rows");
    assert.match(plain(await page.textContent('[data-testid="day-off-kept-centre"] li')), /^пн, 23 ноября · 14:00–15:30 · Подготовка к олимпиаде|^пн, 23 ноября · 14:00–15:30 · /);
    assert.equal(await page.$eval('[data-testid="day-off-kept-centre"]', (el) => /amber/.test(el.className)), false, "a calm block: the lessons stay as they are, nothing is wrong");
    assert.equal(await head(page, "day-off-convertible"), "Ждут решения — станут „праздник“ · 1", "Р2-10: the owner sees that the day off closes his queue");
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
  assert.equal(await head(page, "day-off-kept-centre"), "Остаются «по вине центра» · 7");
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

test("Э2: the sentence about the money is `moneyText` + `payrollText` of the server as they are (both variants); no copy on the screen", async () => {
  for (const preview of [KEPT, SHORT, NO_RECALC]) {
    const { page } = await openGive(server({ preview }));
    assert.equal(plain(await page.textContent('[data-testid="day-off-money"]')), plain(`${preview.moneyText} ${preview.payrollText}`));
    await page.close();
  }
  assert.notEqual(KEPT.moneyText, SHORT.moneyText, "the two variants of the server differ and the screen follows each");
  assert.match(KEPT.moneyText, /сохраняется/);
  assert.doesNotMatch(SHORT.moneyText, /сохраняется/);
});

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
  test(`Э1 / one_off_waiting (${width}): a waiting cancellation of a one-off lesson is in «Не будут отменены · N» with the server's reason; long names are seen`, async () => {
    const waiting = { ...KEPT.blocked[0], lessonId: "oneoff", groupName: LONG[0], date: "2026-11-24", reason: "Разовый урок: отмена ждёт решения владельца", code: "one_off_waiting" };
    const preview = { ...KEPT, blocked: longer([...KEPT.blocked, waiting]) };
    const { page, errors } = await openGive(server({ preview }), width);
    assert.equal(await head(page, "day-off-blocked"), "Не будут отменены · 2");
    assert.equal(await rows(page, "day-off-blocked"), 2);
    assert.ok(plain(await page.textContent('[data-testid="day-off-blocked"]')).includes("Разовый урок: отмена ждёт решения владельца"), "the server's sentence of the reason");
    assert.deepEqual(await rowsVisible(page, "day-off-blocked"), []);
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
  assert.deepEqual(A.lessonAdminActions("cancelled", "2026-11-23", "2026-11-26", rights("day_off")), [], "a row of a LIVE day off: no «Вернуть на отметку»");
  assert.equal(P.canChangeKind(true, "day_off"), false);
  assert.equal(S.canRestoreLesson({ role: "owner", archived: false, state: "cancelled", date: "2026-11-30", today: "2026-11-26", startTime: "10:00", now: new Date("2026-11-26T07:00:00Z"), moved: false, cancelKind: "day_off" }), false);
});

for (const width of [1280, 375]) {
  test(`Э7 (${width}): a live day off whose date has passed has «Отменить выходной» (by the server's \`active\`), is not struck through and is marked «прошёл»; a cancelled one is struck through without a button`, async () => {
    const past = { ...DAY, id: "past-live", reason: "Хайит прошлой недели", dateFrom: "2026-11-24", dateTo: "2026-11-25", active: true };
    const cancelled = { ...DAY, id: "voided", reason: "Отменённый праздник", dateFrom: "2026-11-10", dateTo: "2026-11-10", active: false, voidedAt: "2026-11-11T07:00:00" };
    const future = { ...DAY, id: "future", reason: "Навруз", dateFrom: "2026-12-01", dateTo: "2026-12-01", active: true };
    const { page, calls, errors } = await open(server({ days: [past, cancelled, future] }), width);
    await page.waitForSelector('[data-testid="days-off-past"]');
    await page.click('[data-testid="days-off-past"] summary');
    const rowOf = (text) => page.locator("li", { hasText: text });
    const lineThrough = (text) => rowOf(text).locator("span").first().evaluate((el) => getComputedStyle(el).textDecorationLine);
    assert.equal(await lineThrough("Хайит прошлой недели"), "none", "live: not struck through");
    assert.match(plain(await rowOf("Хайит прошлой недели").locator("span").first().textContent()), /Хайит прошлой недели · 24\.11\.2026–25\.11\.2026 · прошёл$/);
    assert.equal(await rowOf("Хайит прошлой недели").locator("button", { hasText: "Отменить выходной" }).count(), 1, "the button is there");
    assert.equal(await lineThrough("Отменённый праздник"), "line-through");
    assert.match(plain(await rowOf("Отменённый праздник").locator("span").first().textContent()), /· отменён$/);
    assert.equal(await rowOf("Отменённый праздник").locator("button").count(), 0, "a cancelled one has no button");
    assert.equal(await lineThrough("Навруз"), "none");
    assert.equal(await rowOf("Навруз").locator("span").first().textContent().then((t) => /прошёл|отменён/.test(t)), false, "a coming one has no mark");
    assert.equal(plain(await page.textContent('[data-testid="days-off-past"] summary')), `Отменённые и прошедшие (${await rows(page, "days-off-past-list")})`, "the number = the rows");
    const probe = await page.evaluate(layoutProbe, '[data-testid="days-off-panel"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
    await rowOf("Хайит прошлой недели").locator("button", { hasText: "Отменить выходной" }).click();
    await page.waitForSelector('[role="dialog"] [data-testid="day-off-kept"]');
    assert.ok(calls.some((call) => VOID.test(call.path) && /dry_run=true/.test(call.query) && call.path.includes("past-live")), "the window asks the server for the dry run of THIS day off");
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}
