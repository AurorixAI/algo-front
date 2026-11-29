// LESSON-TAILS Э2 / Э3: the window of a day off and the cancellation of one say the SERVER's sentences (title, sum, substitutes note, `kept[].code`), on the server's own answers (tests/fixtures/lessonRules), 1280 / 375.
// No click under a stopped clock (LESSONS 198): the page clock runs.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup, OWNER } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { answer, WORLD_DAY, plain: plainBase } = require("./helpers/lesson-rules-answers.cjs");
const plain = (text) => plainBase(String(text ?? "").replace(/\u2060/g, ""));   // the word joiners of the date and time of a lesson

const ctx = setup(test);
const APPLIED = answer("day_off_applied");
const DAY = APPLIED.dayOff;
const PREVIEW = /\/days-off\/preview$/;
const VOID = /\/days-off\/[^/]+\/void$/;
const noise = (errors) => errors.filter((text) => !/404|Failed to load resource/.test(text));

const server = ({ preview = null, voidDry = null, voided = null } = {}) => (r) => {
  if (r.method === "GET" && r.path === "/auth/org/days-off") return { json: [DAY] };
  if (PREVIEW.test(r.path)) return { json: preview ?? answer("day_off_preview_cancel_and_convert") };
  if (r.method === "POST" && r.path === "/auth/org/days-off") return { json: APPLIED };
  if (VOID.test(r.path)) return { json: /dry_run=true/.test(r.query) ? (voidDry ?? answer("day_off_void_dry_run_mixed")) : (voided ?? answer("day_off_void_mixed")) };
  return null;
};

async function open(srv, width = 1280) {
  const run = await openPage(ctx.browser, "lesson-rules.entry.tsx", srv, { width, height: width === 375 ? 800 : 900, today: WORLD_DAY });
  await run.page.evaluate((who) => window.mount("days-off", who), OWNER);
  await run.page.waitForSelector('[data-testid="days-off-list"]');
  return run;
}
async function openGive(srv, width = 1280) {
  const run = await open(srv, width);
  await run.page.click('[data-testid="day-off-new"]');
  await run.page.waitForSelector('[data-testid="day-off-plan-text"]');
  return run;
}

for (const [name, title] of [["day_off_preview_cancel_and_convert", "Будут отменены 2 урока в 2 группах"], ["day_off_preview_convert_only", "Новых отмен не будет"], ["day_off_preview_nothing", "Уроков для отмены нет"]]) {
  test(`Э2 (${name}): the sentence over the list is the server's title «${title}», not cut from the text`, async () => {
    const preview = answer(name);
    assert.equal(preview.title, title, "the server's own field");
    const { page, errors } = await openGive(server({ preview }));
    assert.equal(plain(await page.textContent('[data-testid="day-off-plan-text"]')), title);
    if (name === "day_off_preview_convert_only") {
      assert.equal(await page.locator('[data-testid="day-off-cancellable"]').count(), 0);
      assert.ok((await page.locator('[data-testid="day-off-convertible"] li').count()) > 0, "the lessons that turn into a holiday are listed");
      assert.equal(await page.locator('[data-testid="day-off-money"]').count(), 0, "DAYOFF-1 (LESSONS 204): this old answer has no `moneyText` - the screen says nothing about the money (the sentences of the server: tests/dom-dayoff1-screens)");
    }
    if (name === "day_off_preview_nothing") assert.equal(await page.locator('[data-testid="day-off-money"]').count(), 0);
    assert.equal(await page.locator('[data-testid="day-off-substitutes-note"]').count(), 0, "no substitute: no line about them");
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

for (const width of [1280, 375]) {
  test(`Э2 / С8 (${width}): a lesson with a substitute: the server's line «Замены … не вернутся» stands under the list of cancellations`, async () => {
    const preview = answer("day_off_preview_with_substitute");
    assert.match(preview.substitutesNote, /^Замены на отменяемых уроках снимутся и при отмене выходного не вернутся: 1/);
    const { page, errors } = await openGive(server({ preview }), width);
    const note = plain(await page.textContent('[data-testid="day-off-substitutes-note"]'));
    assert.equal(note, preview.substitutesNote, "the server's words as they are");
    const order = await page.evaluate(() => {
      const list = document.querySelector('[data-testid="day-off-cancellable"]'), note = document.querySelector('[data-testid="day-off-substitutes-note"]');
      return Boolean(list && note && (list.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING));
    });
    assert.equal(order, true, "under the list");
    const probe = await page.evaluate(layoutProbe, '[role="dialog"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false], `nothing leaves its box at ${width}`);
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

test("Э2: the answer of the apply has `summary`: the notice shows it as it is (no own sentence)", async () => {
  assert.equal(typeof APPLIED.summary, "string");
  const { page } = await openGive(server());
  await page.fill("#day-off-reason", "Хайит и ещё");
  await page.waitForFunction(() => !document.querySelector('[data-testid="day-off-apply"]')?.disabled, null, { timeout: 5000 });
  await page.click('[data-testid="day-off-apply"]');
  await page.waitForSelector('[role="status"]');
  assert.equal(plain(await page.textContent('[role="status"] > p:first-child')), APPLIED.summary);
  await page.close();
});

for (const width of [1280, 375]) {
  test(`Э3 (${width}): the cancellation of a day off, the dry run: the server's sum, the lesson that waits again is a block of its own and is NOT among «Останутся отменёнными»`, async () => {
    const dry = answer("day_off_void_dry_run_mixed");
    assert.deepEqual(dry.kept.map((k) => k.code), ["waiting_again", "other_day_off"]);
    const { page, errors } = await open(server(), width);
    await page.click("text=Отменить выходной >> nth=0");
    await page.waitForSelector('[data-testid="day-off-restored"]');
    // ЭФ11 (а): with blocks below, the flat sentence of the server is NOT shown over them - the number is in the title of each block (the length of its list)
    assert.equal(await page.locator('[data-testid="day-off-void-text"]').count(), 0, "no sum over the blocks");
    assert.doesNotMatch(plain(await page.textContent('[role="dialog"]')), /Вернём в расписание: 2 урока/);
    const waiting = plain(await page.textContent('[data-testid="day-off-waiting-again"]'));
    assert.match(waiting, /^Снова будут ждать решения · 1\s*пн, 23 ноября · 10:00–11:30 · Г$/, "the line of the lesson only: the title says why");
    const kept = plain(await page.textContent('[data-testid="day-off-kept"]'));
    assert.match(kept, /^Останутся отменёнными — входят в другой выходной · 1\s*пн, 23 ноября · 14:00–15:30 · Г2$/, "the one kept lesson: its code says why, in the title");
    assert.equal(await page.locator('[data-testid="day-off-kept"] li').count(), 1, "the waiting lesson is not in the block of the cancelled");
    assert.equal(plain(await page.textContent('[data-testid="day-off-restored"] p')), "Вернутся в расписание · 2");
    assert.equal(await page.locator('[data-testid="day-off-restored"] li').count(), 2);
    // ЭФ11 (б): the kept block is quiet like the returned one; only «Снова будут ждать решения» is amber
    const tone = (id) => page.$eval(`[data-testid="${id}"]`, (el) => /amber/.test(el.className));
    assert.deepEqual([await tone("day-off-restored"), await tone("day-off-kept"), await tone("day-off-waiting-again")], [false, false, true]);
    // ЭФ11 (в): the second button closes the window - nothing is cancelled by it, so it is not «Не отменять»
    assert.equal(plain(await page.textContent('[data-testid="confirm-cancel"]')), "Закрыть");
    const probe = await page.evaluate(layoutProbe, '[role="dialog"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false], `nothing leaves its box at ${width}`);
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

test("Э3: after «Отменить выходной» the notice is the server's sentence (waiting again counted apart, no «вернулось 0 уроков»)", async () => {
  const done = answer("day_off_void_mixed");
  assert.equal(done.summary, "Выходной отменён. В расписание вернулось: 2 урока; снова ждут решения: 1 урок; остались отменёнными: 1 урок.");
  const { page } = await open(server());
  await page.click("text=Отменить выходной >> nth=0");
  await page.waitForSelector('[data-testid="day-off-restored"]');
  await page.waitForFunction(() => !document.querySelector('[data-testid="day-off-void-apply"]')?.disabled, null, { timeout: 5000 });
  await page.click('[data-testid="day-off-void-apply"]');
  await page.waitForSelector('[role="status"]');
  assert.equal(plain(await page.textContent('[role="status"] > p:first-child')), done.summary);
  await page.close();
});

test("ЭФ11 (а): a dry run with NO block (nothing comes back, nothing stays) keeps the sentence of the server as the only line", async () => {
  const dry = { ...answer("day_off_void_dry_run_mixed"), restored: [], kept: [], summary: "В расписание не вернётся ни один урок" };
  const { page } = await open(server({ voidDry: dry }));
  await page.click("text=Отменить выходной >> nth=0");
  await page.waitForSelector('[data-testid="day-off-void-text"]');
  assert.equal(plain(await page.textContent('[data-testid="day-off-void-text"]')), dry.summary);
  await page.close();
});

for (const width of [1280, 375]) {
  test(`ЭФ12 (${width}): the notice after the cancellation - the server's sentence as it is; with a lesson back in «Ждут решения» (CODE waiting_again) it is amber with the link «Открыть в „Заменах“»; without - green, no link`, async () => {
    const done = answer("day_off_void_mixed");
    const noWaiting = { ...done, kept: done.kept.filter((k) => k.code !== "waiting_again"), summary: "Выходной отменён. В расписание вернулось: 2 урока; остались отменёнными: 1 урок." };
    const run = async (voided) => {
      const { page } = await open(server({ voided }), width);
      await page.click("text=Отменить выходной >> nth=0");
      await page.waitForSelector('[data-testid="day-off-restored"]');
      await page.waitForFunction(() => !document.querySelector('[data-testid="day-off-void-apply"]')?.disabled, null, { timeout: 5000 });
      await page.click('[data-testid="day-off-void-apply"]');
      await page.waitForSelector('[role="status"]');
      const box = page.locator('[role="status"]').filter({ hasText: "Выходной отменён" });
      await box.waitFor();
      return { page, box };
    };
    const amber = await run(done);
    assert.equal(plain(await amber.box.locator("p").first().textContent()), done.summary, "the sentence of the server as it is");
    assert.match(await amber.box.getAttribute("class"), /bg-amber-50/);
    const link = amber.box.locator('[data-testid="day-off-notice-substitutions"]');
    assert.equal(plain(await link.textContent()), "Открыть в „Заменах“");
    assert.equal(await link.getAttribute("href"), "/owner/substitutions", "the path of the requests of the role (owner)");
    await amber.page.close();
    const green = await run(noWaiting);
    assert.equal(plain(await green.box.locator("p").first().textContent()), noWaiting.summary);
    assert.match(await green.box.getAttribute("class"), /bg-emerald-50/);
    assert.equal(await green.box.locator("a").count(), 0, "no link without waiting_again");
    await green.page.close();
  });
}

test("ЭФ13: the card «Выходной день центра» does not repeat the window: one sentence about the lessons of all groups", async () => {
  const { page } = await open(server());
  assert.equal(plain(await page.textContent('[data-testid="days-off-panel"] h2 + p')), "Праздник или день, когда центр не работает: уроки всех групп отменяются сразу.");
  assert.doesNotMatch(plain(await page.textContent('[data-testid="days-off-panel"]')), /перерасчёта ученикам не будет/);
  await page.close();
});

test("Э3: the lesson that waits again is told by its CODE: the words of `reason` change nothing", async () => {
  const dry = answer("day_off_void_dry_run_mixed");
  const reworded = { ...dry, kept: dry.kept.map((k) => ({ ...k, reason: "совсем другие слова" })) };
  const { page } = await open(server({ voidDry: reworded }));
  await page.click("text=Отменить выходной >> nth=0");
  await page.waitForSelector('[data-testid="day-off-waiting-again"]');
  assert.equal(await page.locator('[data-testid="day-off-waiting-again"] li').count(), 1);
  assert.match(plain(await page.textContent('[data-testid="day-off-kept"]')), /^Останутся отменёнными — входят в другой выходной/);
  await page.close();
});
