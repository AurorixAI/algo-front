// LESSON-TAILS Э1 / Э5: the block of the teacher «Запросы и изменения уроков» (the start of the lesson stands after the date; the chain of kind changes is folded by the server) and the row of «История»
// «Вид отмены изменён» (WHAT changed into what: the server's phrase under the chip), on the server's own answers (tests/fixtures/lessonRules), 1280 / 375.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup, OWNER, ADMIN } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe, touchTargets } = require("./helpers/layout-probe.cjs");
const { answer, listServer, WORLD_DAY, plain } = require("./helpers/lesson-rules-answers.cjs");

const ctx = setup(test);
const noise = (errors) => errors.filter((text) => !/404|Failed to load resource|409|422|500/.test(text));

async function openBlock(mine, width) {
  const run = await openPage(ctx.browser, "lesson-rules.entry.tsx", (r) => (r.path === "/auth/org/substitutions/mine" ? { json: mine } : null), { width, height: width === 375 ? 800 : 900, today: WORLD_DAY });
  await run.page.evaluate(() => window.mount("teacher-block", { role: "teacher", org_role: "teacher" }, {}));
  await run.page.waitForSelector('[data-testid="my-request-row"]');
  return run;
}
async function openHistory(server, user = OWNER, width = 1280) {
  const run = await openPage(ctx.browser, "lesson-rules.entry.tsx", server, { width, height: width === 375 ? 800 : 900, today: WORLD_DAY });
  await run.page.evaluate(([who]) => window.mount("substitutions", who, { role: who.org_role === "admin" ? "admin" : "owner" }), [user]);
  await run.page.click('[role="tab"]:has-text("История")');
  await run.page.waitForSelector('[data-testid="substitution-row"]');
  return run;
}

for (const width of [1280, 375]) {
  test(`Э1 (${width}): every row of the teacher's block has the start of the lesson after the date; the name of «Отозвать» has it too (the real answer mine_teacher)`, async () => {
    const mine = answer("mine_teacher");
    const { page, errors } = await openBlock(mine, width);
    await page.click('[data-testid="my-requests-toggle"]');
    const rows = page.locator('[data-testid="my-request-row"]');
    const texts = (await rows.allTextContents()).map(plain);
    assert.equal(texts.length, mine.items.length);
    for (const item of mine.items) {
      const [y, m, d] = item.lesson.date.split("-");
      const row = texts.find((t) => t.includes(`${d}.${m} · ${item.lesson.startTime} · ${item.group.name}`));
      assert.ok(row, `${item.lesson.date} ${item.lesson.startTime}: «${texts.join(" | ")}»`);
    }
    assert.equal(await page.locator('button[aria-label="Отозвать отмену урока: пн, 23.11 · 10:00 · Математика 7"]').count(), 1);
    const probe = await page.evaluate(layoutProbe, "body");
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

test("Э1: the chain of kind changes is already folded by the server: ONE «Вид отмены изменён» of the lesson in the block, with the time of the lesson", async () => {
  const mine = answer("mine_teacher_kind_chain_folded");
  const changed = mine.items.filter((i) => i.outcome === "kind_changed");
  assert.equal(changed.length, 1, "the server's answer: one record of the chain");
  const { page } = await openBlock(mine, 1280);
  await page.click('[data-testid="my-requests-toggle"]').catch(() => undefined);
  const row = page.locator('[data-testid="my-request-row"]').filter({ hasText: "Вид отмены изменён" });
  assert.equal(await row.count(), 1);
  const [, m, d] = changed[0].lesson.date.split("-");
  assert.match(plain(await row.textContent()), new RegExp(`${d}\\.${m} · ${changed[0].lesson.startTime} · `));
  assert.equal(await page.locator('[data-testid="kind-change"]').count(), 0, "the teacher is not told «что на что» (the server sends no phrase to him)");
  await page.close();
});

for (const width of [1280, 375]) {
  test(`Э5 (${width}): «Вид отмены изменён»: the server's «что на что» stands by the chip of each row (the real answer history_owner_kind_chain: three records, then the holiday)`, async () => {
    const history = answer("history_owner_kind_chain");
    const phrases = history.items.filter((i) => i.kindChange).map((i) => i.kindChange);
    assert.deepEqual(phrases, ["по вине центра → праздник", "праздник → по вине центра", "по вине центра → праздник"]);
    const { page, errors } = await openHistory(listServer({ decided: history }), OWNER, width);
    const lines = page.locator('[data-testid="kind-change"]');
    assert.equal(await lines.count(), 3);
    assert.deepEqual((await lines.allTextContents()).map(plain).sort(), [...phrases].sort());
    // the phrase belongs to the row of its chip, not to another one
    const rows = page.locator('[data-testid="substitution-row"]').filter({ has: page.locator('[data-testid="kind-change"]') });
    assert.equal(await rows.count(), 3);
    for (let i = 0; i < 3; i += 1) assert.match(plain(await rows.nth(i).locator('[data-testid="outcome-chip"]').textContent()), /Вид отмены изменён/);
    assert.equal(await page.locator('[data-testid="substitution-row"]').filter({ hasText: "Отменён: праздник" }).locator('[data-testid="kind-change"]').count(), 0, "a row without the field has no line");
    const probe = await page.evaluate(layoutProbe, "body");
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false], `nothing leaves its box at ${width}`);
    if (width === 375) assert.deepEqual(await page.evaluate(touchTargets, "body"), []);
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

test("Э5: no field - no line (the old history has none; an administrator without the right sees the field only when the server sends it)", async () => {
  const history = answer("history");
  assert.equal(history.items.filter((i) => i.kindChange).length, 0);
  const { page } = await openHistory(listServer({ decided: history }), ADMIN);
  assert.equal(await page.locator('[data-testid="kind-change"]').count(), 0);
  await page.close();
});
