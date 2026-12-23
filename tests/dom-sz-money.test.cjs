// S-Z (MONEY_ISSUED_SCREENS_SPEC «S-Z»), the money windows: 3 - ONE look of the block «Появится долг» (the debt in bold, the cause under it with a capital letter, the words of the server);
// 2 - the name of the only student (first line under the title) in windows of a GROUP, no name where the header names the student (`studentKnown`); 6 - the block of a make-up on a phone is scrolled to.
// The REAL components in a real browser, the server played by the test.  Frames: SZ_SHOTS=<folder> (name: case-width).
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const { setup, plain } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const S = require("./helpers/sy-fixtures.cjs");
const { shownTitle } = require("./helpers/issued-title.cjs");
const { WORLD_DAY } = require("./helpers/lesson-rules-answers.cjs");

require("./helpers/money1-env.cjs");
const ctx = setup(test);
const SHOTS = process.env.SZ_SHOTS || "";
const WIDTHS = [1280, 375];
const shot = async (page, name, width, selector = '[data-testid="issued-debt"]') => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(450);
  await page.locator(selector).first().screenshot({ path: path.join(SHOTS, `${name}-${width}.png`) });
};
async function block(props, width = 1280) {
  const run = await openPage(ctx.browser, "ledger-freeze.entry.tsx", () => null, { width, height: width === 375 ? 812 : 900, today: WORLD_DAY });
  await run.page.evaluate(([p]) => window.mount("issuedBlock", { role: "owner", org_role: "owner" }, p), [props]);
  await run.page.waitForSelector('[data-testid="issued-debt"]');
  return run;
}
const weight = (page, selector) => page.locator(selector).evaluate((el) => Number(getComputedStyle(el).fontWeight));

// ═══════════════════════════════════════════════ 3: one look of the block
for (const width of WIDTHS) {
  test(`S-Z 3 (${width}): «Появится долг N сум» in bold, the rest of the sentence of the server under it as a plain line with a capital letter; the words are not changed; the name of the block is the whole title`, async () => {
    const one = S.ONE(62000, "Каримов Азиз", { now: 0, later: 62000, laterFrom: "2026-12-22" });
    const { page } = await block({ block: one, studentKnown: true }, width);
    assert.equal(plain(await page.textContent('[data-testid="issued-debt-title"]')), plain(`Появится долг ${S.sum(62000)}`), "bold: up to the first «: »");
    assert.ok((await weight(page, '[data-testid="issued-debt-title"]')) >= 600, "the head is bold");
    const rest = plain(await page.textContent('[data-testid="issued-debt-title-rest"]'));
    assert.equal(rest.charAt(0), rest.charAt(0).toUpperCase(), "the rest starts with a capital");
    assert.match(rest, /^Деньги уже возвращены \(возврат 12\.11\)\. Сейчас — 0 сум, с 22\.12, когда кончится пауза, — 62 000 сум$/, "the words of the server, nothing added or lost");
    assert.ok((await weight(page, '[data-testid="issued-debt-title-rest"]')) < 600, "the rest is a plain line");
    assert.equal(await shownTitle(page), plain(one.title), "put back, it is the sentence of the server word for word");
    assert.equal(plain(await page.getAttribute('[data-testid="issued-debt"]', "aria-label")), plain(one.titleHead), "UZ-С5: the reader hears the head (translated on every route); the cause is read as the next line");
    await shot(page, "3-title-split", width);
  });

  test(`S-Z 3 (${width}) (the pair): a title without «: » is shown whole in bold, no second line; several students: the head names the number of them`, async () => {
    const whole = S.ONE(40000, "Каримов Азиз", { title: `Появится долг ${S.sum(40000)}` });
    const run = await block({ block: { ...whole, title: `Появится долг ${S.sum(40000)}` }, studentKnown: true }, width);
    assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-title"]')), plain(`Появится долг ${S.sum(40000)}`));
    assert.equal(await run.page.locator('[data-testid="issued-debt-title-rest"]').count(), 0, "nothing to split: no second line");
    await run.page.close();
    const many = S.block({ rows: [{ name: "Каримов Азиз", debt: 100000, now: 0, later: 100000, laterFrom: "2026-11-21" }, { name: "Рахимов Санжар", debt: 50000, now: 0, later: 50000, laterFrom: "2026-11-23" }] });          // a part of the debt is held (as the server says the cause only then); two days: the sentence of the pause is in the rows
    const two = await block({ block: many }, width);
    assert.match(plain(await two.page.textContent('[data-testid="issued-debt-title"]')), /^Появится долг 150 000 сум у 2 учеников$/);
    assert.match(plain(await two.page.textContent('[data-testid="issued-debt-title-rest"]')), /^Деньги уже возвращены \(возврат 12\.11\)$/);
  });
}

// ═══════════════════════════════════════════════ 2: whose debt
for (const width of WIDTHS) {
  test(`S-Z 2 (${width}): ONE student and the window does not name him - his name is the first line under the title (a long name wraps by words); the window that names him says «studentKnown» - no name; several students - the list names them`, async () => {
    const one = S.ONE(62000, S.LONG[0]);
    const named = await block({ block: one }, width);
    assert.equal(plain(await named.page.textContent('[data-testid="issued-debt-student"]')), plain(S.LONG[0]));
    assert.equal(await named.page.evaluate(() => { const kids = [...document.querySelector('[data-testid="issued-debt"]').children].map((el) => el.getAttribute("data-testid")); return kids.indexOf("issued-debt-student") === kids.indexOf("issued-debt-title") + 1; }), true, "right under the title");
    assert.equal(await named.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "no horizontal scroll");
    await shot(named.page, "2-name-shown", width);
    await named.page.close();
    const known = await block({ block: one, studentKnown: true }, width);
    assert.equal(await known.page.locator('[data-testid="issued-debt-student"]').count(), 0, "the header names him: no second name");
    await known.page.close();
    const many = await block({ block: S.block({ rows: [{ name: "Каримов Азиз", debt: 100000 }, { name: "Рахимов Санжар", debt: 50000 }] }) }, width);
    assert.equal(await many.page.locator('[data-testid="issued-debt-student"]').count(), 0, "several students: the folded list «Ученики» names them, no single name line");
  });
}

// the decision «who names the student» is made for EVERY place of the block: a new place without it fails here
const SRC = path.join(__dirname, "..", "src");
const read = (file) => fs.readFileSync(path.join(SRC, file), "utf8");
const PLACES = {
  // the header of the window names the student: `studentKnown`
  known: { "components/attendance/excuse-decision-dialog.tsx": 1, "components/payments/opening-balance-dialog.tsx": 1, "components/payments/membership-price.tsx": 3, "components/payments/pause-dialog.tsx": 2, "components/payments/payment-dialog.tsx": 1, "components/groups/assign-group-modal.tsx": 1, "components/payments/record-void-modal.tsx": 1 },
  // a window of a group / a lesson / the centre / a file: the block names the student
  named: { "components/ui/confirm-host.tsx": 1, "components/payments/openings-dialogs.tsx": 2, "components/payments/accounting-start-line.tsx": 1, "components/schedule/makeup-money-check.tsx": 1, "components/groups/restore-consequences.tsx": 1, "components/schedule/days-off-panel.tsx": 1, "components/groups/change-kind-form.tsx": 1, "components/groups/group-price-cancel-dialog.tsx": 1, "components/groups/group-price-dialog.tsx": 1, "components/money/removal-block.tsx": 1 },
  // ONE window for two screens (ALGO-101): who names the student is the prop `studentKnown` of the window; each of the two wrappers decides it (checked below)
  byWindow: { "components/money/start-day-window.tsx": 1 },
  // no block, only the words «не удалось показать расчёт»
  none: { "components/groups/lesson-return-dialogs.tsx": 1, "components/groups/lesson-action-sheet.tsx": 1 },
};
const uses = (source) => (source.match(/<IssuedDebt(?:Section|Block)\b[^>]*?\/>/gs) ?? []);
test("S-Z 2: every place of the block is decided - the windows that name the student say `studentKnown`, the others do not (the table of the report)", () => {
  for (const [kind, files] of Object.entries(PLACES)) {
    for (const [file, count] of Object.entries(files)) {
      const found = uses(read(file));
      assert.equal(found.length, count, `${file}: ${count} place(s) of the block`);
      if (kind === "byWindow") { for (const use of found) assert.match(use, /studentKnown=\{studentKnown\}/, `${file}: the window passes the decision of its wrapper`); continue; }
      for (const use of found) assert.equal(/\bstudentKnown\b/.test(use) || (kind === "none" && /\bunreadable\b/.test(use) && /block=\{null\}/.test(use)), kind === "known" ? true : kind === "none", `${file}: ${kind} - ${use.slice(0, 90)}`);
    }
  }
  // the two wrappers of that window: the group window does not name the student in its header (the block names him), the window of a student does (the header does)
  assert.doesNotMatch(read("components/groups/lessons-start-dialog.tsx"), /studentKnown/, "«Начало занятий»: the header names the group - the block names the student");
  assert.match(read("components/payments/pay-from-dialog.tsx"), /\bstudentKnown\b/, "«Оплата с»: the header names the student - the block does not");
  // no place outside the table
  const all = [];
  const walk = (dir) => { for (const name of fs.readdirSync(dir, { withFileTypes: true })) { const full = path.join(dir, name.name); if (name.isDirectory()) walk(full); else if (/\.tsx$/.test(name.name) && !/issued-debt-block\.tsx$/.test(name.name) && /<IssuedDebt(?:Section|Block)\b/.test(fs.readFileSync(full, "utf8"))) all.push(path.relative(SRC, full)); } };
  walk(SRC);
  const listed = new Set(Object.values(PLACES).flatMap((files) => Object.keys(files)));
  assert.deepEqual(all.filter((file) => !listed.has(file)), [], "a new place of the block must be put into the table: who names the student");
});

// the window «Отменить оплату» (case 9b): the header names the student, the block does not; the debt under the title in the two parts
for (const width of WIDTHS) {
  test(`S-Z 2 / 3 (${width}) «Отменить оплату» (9b): the header names the student - the block names no one; the title is the debt in bold and the cause under it; the window fits`, async () => {
    const one = S.ONE(62000, "Иванов Иван", { now: 0, later: 62000, laterFrom: "2026-12-22" });
    const server = (request) => (request.method === "POST" && request.path === "/auth/org/payments/p1/void" && (/dry_run=true/.test(request.query) || request.body?.dryRun === true)
      ? { json: { payment: { id: "p1" }, row: { membership_id: "m1" }, money_effects: { students: [], payroll: [], text: "", dryRun: true }, issued: one } }
      : null);
    const run = await openPage(ctx.browser, "money.entry.tsx", server, { width, height: width === 375 ? 812 : 900, today: WORLD_DAY });
    await run.page.evaluate(() => window.mount("voidPayment", { role: "owner", org_role: "owner" }, {}));
    await run.page.waitForSelector("#record-void-reason");
    await run.page.fill("#record-void-reason", "оплата внесена по ошибке");
    await run.page.waitForSelector('[data-testid="issued-debt"]');
    assert.equal(await run.page.locator('[data-testid="issued-debt-student"]').count(), 0, "no second name");
    assert.match(plain(await run.page.locator('[role="dialog"]').innerText()), /Иванов Иван/, "the header names him");
    assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-title"]')), plain(`Появится долг ${S.sum(62000)}`));
    assert.equal(await run.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await shot(run.page, "9b-debt-window", width, '[role="dialog"]');
    await run.page.close();
  });
}
