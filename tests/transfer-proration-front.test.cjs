// TRANSFER-PRORATION (ALGO-37), screens: the statement shows the server's quiet line `sub` under the cut charge and under the transfer in (Э1), the money left on a closed membership is «остаток» (Э2),
// the refusal 409 of the window of a transfer stands over «Перевести» and says what changed, from two answers of the server (Э3), the window does not repeat `transfer_explained.sub` (Э4), «Переносить нечего» is not
// said next to a debt that stays (К8).  Every number and word is the server's; the screen counts nothing (143).  Real browser (headless Chromium, the CSS of the project) for the screens, the pure part for the rows.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { launch, openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const F = require("./helpers/money2-fixture.cjs");
const X = require("./helpers/transfer-proration-fixture.cjs");

const root = path.join(__dirname, "..");
require("./helpers/money1-env.cjs");
const L = require(path.join(root, "src/lib/payments-ledger.ts"));
const E = require(path.join(root, "src/lib/transfer-effects.ts"));
let browser;
test.before(async () => {
  const css = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "algo-css-")), "tw.css");
  execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "pipe" });
  process.env.DOM_CSS = css;
  browser = await launch();
});
test.after(async () => { await browser.close(); });

const plain = (text) => String(text ?? "").replace(/[\s  ]+/g, " ").trim();
const OWNER = { role: "owner", org_role: "owner" };
const rowsOf = (statement) => L.buildStatementItems(L.normalizeStatement(statement), null).filter((item) => item.kind === "row");

async function openStatement(width, statement) {
  const run = await openPage(browser, "money2.entry.tsx", (request) => (request.method === "GET" && request.path === "/auth/org/memberships/m-a/statement" ? { json: statement } : null), { width, height: width === 375 ? 812 : 900 });
  await run.page.evaluate((user) => window.mount("statement", user, { moneyAvailable: true }), OWNER);
  await run.page.waitForSelector('[data-testid="statement-summary"]');
  const all = run.page.getByRole("button", { name: "Все месяцы" });
  if (await all.count()) await all.click();
  await run.page.waitForSelector('[data-testid^="statement-row-"]');
  return run;
}
async function noOverflow(page, label) {
  const facts = await page.evaluate(layoutProbe, "body");
  assert.equal(facts.scroll, 0, `${label}: sideways scroll`);
  assert.deepEqual(facts.bad, [], `${label}: ${facts.bad.join(" | ")}`);
}

// ── Э1: the quiet line of the server under the cut charge and under the transfer in ─────────────────────────────────────────────────────────────────

test("Э1 (rows): `sub` of the server stands under the cut charge (instead of the price line) and under the transfer in; the transfer out says nothing unless the server does; a charge without `sub` keeps its price line", () => {
  const old = rowsOf(X.oldGroup());
  assert.equal(old.find((row) => row.type === "charge").sub, X.CHARGE_SUB);
  assert.equal(old.find((row) => row.type === "charge").title, "Стоимость 11.11–02.12", "a cut period with the server's explanation: the title is the server's, the lessons are said once - in the line under it");
  assert.equal(old.find((row) => row.type === "transfer_out").sub, null, "the giving group: the server sends no `sub` - nothing is drawn");
  assert.equal(rowsOf(X.newGroup()).find((row) => row.type === "transfer_in").sub, X.IN_SUB);
  const bare = X.oldGroup();
  bare.rows[0] = X.chargeRow({ sub: null });
  assert.match(plain(rowsOf(bare).find((row) => row.type === "charge").sub), /цена 700 000 сум в месяц/, "no `sub` - the price line as before");
  assert.equal(rowsOf(bare).find((row) => row.type === "charge").title, "Период 11.11–02.12 (9 уроков из 13)", "no `sub` - the old title, without the stray comma of «(, 9 уроков…)»");
  const noPay = X.newGroup({ sub: X.NO_PAY_SUB });
  assert.equal(rowsOf(noPay).find((row) => row.type === "transfer_in").sub, X.NO_PAY_SUB, "any words of the server are shown as they are");
  assert.equal(L.normalizeStatement(X.newGroup()).rows[0].details.transfer, undefined, "`details.transfer.sub` is not read: the fixture has none and the row does not need it");
});

test("Э4 (places): a cut period has no `days_text` (the server sends `sub`): «N из M» is not lost and there is no empty bracket or double line in the table of the statement, in the cancelled rows / journal (`statementRowView`), in the title without `sub`", () => {
  const cut = X.oldGroup().rows.find((row) => row.type === "charge");
  assert.equal(cut.details.segment.days_text, null, "the fixture is in the shape of the server now: no days_text for a cut period");
  const row = L.normalizeStatement(X.oldGroup()).rows.find((item) => item.type === "charge");
  assert.deepEqual(L.statementRowNotes(row).map(plain), [plain(X.CHARGE_SUB)], "cancelled row / journal: the server's line stands INSTEAD of the price (it holds «за 9 уроков из 13 · цена периода 700 000»), once");
  assert.ok(/9 уроков из 13/.test(L.statementRowView(row).notes.join(" ")));
  assert.equal(plain(L.statementRowView(row).title), "Стоимость 11.11–02.12");
  const bare = X.oldGroup();
  bare.rows[0] = X.chargeRow({ sub: null });
  const bareRow = L.normalizeStatement(bare).rows[0];
  assert.deepEqual(L.statementRowNotes(bareRow).map(plain).length, 2, "no `sub`: the price line and the lessons («9 уроков из 13») as before");
  assert.ok(L.statementRowNotes(bareRow).some((note) => plain(note) === "9 уроков из 13"), JSON.stringify(L.statementRowNotes(bareRow)));
  assert.equal(rowsOf(bare).find((item) => item.type === "charge").title, "Период 11.11–02.12 (9 уроков из 13)", "title without `sub`: «N из M» from `lessons`, no empty brackets");
  assert.ok(!/\(\s*\)|\(,/.test(L.chargeWords(bareRow.details.segment).title));
  // the screen: the line of the server is drawn once under the charge
  const shown = rowsOf(X.oldGroup()).find((item) => item.type === "charge");
  assert.equal((plain(shown.sub).match(/9 уроков из 13/g) ?? []).length, 1);
});

test("Э2 (fix2): the quiet line of the server stands under ANY charge it explains: a cut piece of a COMMON month (title + `sub` once, no repeated «N из M»), a personal cut period (as before), a package (no `sub` - the price line and the lessons as before)", () => {
  const monthSegment = { ...X.oldGroup().rows[0].details.segment, id: "seg:0:2026-12-01", period_from: "2026-12-01", period_to: "2026-12-11" };
  const common = X.oldGroup();
  common.rows[0] = X.chargeRow({ title: "Декабрь 2026 — неполный месяц (с 01.12)", details: { ...common.rows[0].details, segment: monthSegment } });
  const shown = rowsOf(common).find((row) => row.type === "charge");
  assert.equal((plain(shown.sub).match(/9 уроков из 13/g) ?? []).length, 1, `table: the line of the server once - ${shown.sub}`);
  assert.ok(!/цена 700 000 сум в месяц/.test(plain(shown.sub)), "the server's line stands instead of the price line");
  assert.ok(!/из 13/.test(shown.title), `the title does not repeat «N из M»: ${shown.title}`);
  const row = L.normalizeStatement(common).rows[0];
  assert.deepEqual(L.statementRowNotes(row).map(plain), [plain(X.CHARGE_SUB)], "cancelled row / journal of a common month: the server's line once");
  // personal cut period: as in Э1/Э4
  assert.equal(rowsOf(X.oldGroup()).find((item) => item.type === "charge").sub, X.CHARGE_SUB);
  // package: the server sends no `sub` - the price line and the lessons as before
  const pack = X.oldGroup();
  pack.rows[0] = X.chargeRow({ sub: null, details: { ...pack.rows[0].details, segment: { ...pack.rows[0].details.segment, kind: "package" } } });
  const packRow = L.normalizeStatement(pack).rows[0];
  assert.ok(L.statementRowNotes(packRow).some((note) => plain(note) === "9 из 13 уроков"), JSON.stringify(L.statementRowNotes(packRow)));
  assert.ok(/цена 700 000/.test(plain(rowsOf(pack).find((item) => item.type === "charge").sub)));
});

for (const width of [1280, 375]) {
  test(`Э1 (${width}): the statement of the old group and of the new one - the server's line under the charge and under the transfer in, no overflow; nothing under the transfer out`, async () => {
    const old = await openStatement(width, X.oldGroup());
    const charge = plain(await old.page.locator('[data-testid="statement-row-charge"]').first().innerText());
    assert.ok(charge.includes(plain(X.CHARGE_SUB)), charge);
    const out = plain(await old.page.locator('[data-testid="statement-row-transfer_out"]').first().innerText());
    assert.ok(!/оплачено|за 9 уроков|перешло 215/.test(out), `no quiet line under the transfer out: ${out}`);
    await noOverflow(old.page, `old ${width}`);
    await old.page.close();
    const fresh = await openStatement(width, X.newGroup());
    const transfer = plain(await fresh.page.locator('[data-testid="statement-row-transfer_in"]').first().innerText());
    assert.ok(transfer.includes(plain(X.IN_SUB)), transfer);
    await noOverflow(fresh.page, `new ${width}`);
    await fresh.page.close();
    const long = await openStatement(width, X.newGroup({ names: ["Физика и инженерное мышление: подготовка к олимпиаде, 9 класс, Вт-Чт-Сб", "Математика углублённая, 9 класс, Пн-Ср-Пт"], student: "Абдурахманова-Салихова Гульнора Шухратовна" }));
    await noOverflow(long.page, `long names ${width}`);
    await long.page.close();
  });
}

// ── Э2: the money left on a closed membership ────────────────────────────────────────────────────────────────────────────────────────────────────

test("Э2: the money left on a CLOSED membership says «остаток N» (a left student: the server sends the advance line); closed by a transfer - the server sends no such line and the screen invents none; the active one - «аванс на следующие уроки — N»", () => {
  const left = rowsOf(X.leftGroup()).find((row) => row.type === "payment");
  assert.ok(left.allocations.map(plain).includes("остаток 215 000"), JSON.stringify(left.allocations));
  assert.ok(!left.allocations.some((line) => /аванс/.test(line)));
  const moved = rowsOf(X.oldGroup()).find((row) => row.type === "payment");
  assert.equal(moved.allocations.length, 1, `closed by a transfer: only the part laid on the charge - ${JSON.stringify(moved.allocations)}`);
  assert.ok(/485 000/.test(plain(moved.allocations[0])) && !/остаток|аванс/.test(moved.allocations[0]), moved.allocations[0]);
  const active = rowsOf(X.activeGroup()).find((row) => row.type === "payment");
  assert.ok(active.allocations.map(plain).includes("аванс на следующие уроки — 215 000"), JSON.stringify(active.allocations));
  assert.ok(active.allocations.map(plain).some((line) => /485 000/.test(line)), "the part laid on the charge is said the same way in both");
});

test("Э2 (screen): the payment row of a left student shows «остаток 215 000»; of a group closed by a transfer - no «остаток» and no «аванс на следующие уроки»", async () => {
  const run = await openStatement(1280, X.leftGroup());
  const text = plain(await run.page.locator('[data-testid="statement-row-payment"]').first().innerText());
  assert.ok(/остаток 215 000/.test(text) && !/аванс на следующие/.test(text), text);
  await run.page.close();
  const moved = await openStatement(1280, X.oldGroup());
  const movedText = plain(await moved.page.locator('[data-testid="statement-row-payment"]').first().innerText());
  assert.ok(!/остаток|аванс на следующие/.test(movedText) && /485 000/.test(movedText), movedText);
  await moved.page.close();
});

// ── Э3, Э4, К8: the window of a transfer ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const EXPLAINED = (kept, sub = "Прошло 9 уроков из 13 · начислено 485 000 из 700 000 · перешло 215 000 в «Физика 9»") => [{ paid_amount: 700000, kept_amount: kept, carried_amount: 700000 - kept, debt_amount: 0, lessons_in_part: 9, lessons_in_period: 13, part_amount: kept, price: 700000, from_group_name: "Алгебра 7", to_group_name: "Физика 9", sub }];
const isDry = (request) => /dry_run=true/.test(request.query);
const posts = (calls) => calls.filter((call) => call.method === "POST" && /\/groups\/gt\/students\/st1/.test(call.path));
async function openTransfer(width, answer) {
  const run = await openPage(browser, "money2.entry.tsx", answer, { width, height: width === 375 ? 812 : 900 });
  await run.page.evaluate((p) => window.mount("assign", { role: "owner", org_role: "owner" }, p), { moneyAvailable: true, sourceGroups: [F.SOURCES[0]], excludeGroupIds: ["ga"] });
  await run.page.click('[data-testid="assign-group-card"][data-group="gt"] [data-testid="group-card-name"]');
  await run.page.waitForSelector('[data-testid="transfer-effects"]');
  return run;
}
/** A server of the window: the probe answers the sum that carries over (`carried`); the first real write is refused with 409 and changes what the next probe says (`after`). */
function transferServer({ before, after }) {
  let carried = before;
  let writes = 0;
  return F.baseServer((request) => {
    if (request.path !== "/auth/org/groups/gt/students/st1") return null;
    if (isDry(request)) return { json: { student_id: "st1", group_id: "gt", status: "added", dry_run: true, as_of: "2026-11-21", effects: F.transferEffects({ names: F.SHORT, carried }), transfer_explained: EXPLAINED(700000 - carried) } };
    writes += 1;
    if (writes === 1) { carried = after; return { status: 409, json: { detail: { code: "BALANCE_CHANGED", message: "Сумма изменилась, откройте окно заново" } } }; }
    return { json: { student_id: "st1", group_id: "gt", status: "added", effects: F.transferEffects({ names: F.SHORT }) } };
  }, F.SHORT);
}
const STALE_NEW = "Пока окно было открыто, сумма изменилась: перейдёт 162 000 вместо 215 000. Проверьте и нажмите «Перевести»";
const STALE_SAME = "Пока окно было открыто, расчёт изменился. Проверьте и нажмите «Перевести»";

for (const width of [1280, 375]) {
  test(`Э3 (${width}): the refusal 409 - the line is over «Перевести» in the footer, role=alert, visible at once, says «перейдёт 162 000 вместо 215 000» (two answers of the server); a new press sends the new numbers`, async () => {
    const run = await openTransfer(width, transferServer({ before: 215000, after: 162000 }));
    await run.page.click('[data-testid="assign-submit"]');
    await run.page.waitForSelector('[data-testid="balance-stale"]');
    await run.page.waitForFunction((text) => (document.querySelector('[data-testid="balance-stale"]')?.textContent ?? "").replace(/[\s ]+/g, " ").includes(text), STALE_NEW.slice(0, 70));
    const note = run.page.locator('[data-testid="balance-stale"]');
    assert.equal(await note.getAttribute("role"), "alert");
    assert.equal(plain(await note.innerText()), STALE_NEW);
    assert.ok(/162 000 вместо 215 000/.test(await note.innerText()) || /162 000/.test(await note.textContent()), "the numbers are written with non-breaking spaces");
    const facts = await run.page.evaluate(() => {
      const n = document.querySelector('[data-testid="balance-stale"]');
      const button = document.querySelector('[data-testid="assign-submit"]');
      const footer = document.querySelector('[role="dialog"] [data-modal-part="footer"]');
      const effects = document.querySelector('[data-testid="transfer-effects"]');
      const a = n.getBoundingClientRect(); const b = button.getBoundingClientRect();
      return { inFooter: footer.contains(n), above: a.bottom <= b.top + 1, inView: a.top >= 0 && b.bottom <= window.innerHeight, belowNumbers: Boolean(effects.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING), count: document.querySelectorAll('[data-testid="balance-stale"]').length, top: Boolean(document.querySelector('[data-modal-part="header"] [data-testid="balance-stale"]')) };
    });
    assert.deepEqual(facts, { inFooter: true, above: true, inView: true, belowNumbers: true, count: 1, top: false });
    assert.equal(await run.page.locator('text=/Посчитать заново|Счёт изменился, пока/').count(), 0, "no separate button, no old sentence");
    assert.equal(posts(run.calls).filter((call) => !isDry(call)).length, 1, "nothing was written by the refusal");
    await noOverflow(run.page, `stale ${width}`);
    await run.page.click('[data-testid="assign-submit"]');
    await run.page.waitForSelector('[data-tone]');
    assert.equal(posts(run.calls).filter((call) => !isDry(call)).length, 2);
    await run.page.close();
  });
}

test("Э3: the sum that carries over did not change (something else did) - one calm sentence without numbers; no money in the answers - the same sentence", async () => {
  const same = await openTransfer(1280, transferServer({ before: 215000, after: 215000 }));
  await same.page.click('[data-testid="assign-submit"]');
  await same.page.waitForSelector('[data-testid="balance-stale"]');
  assert.equal(plain(await same.page.locator('[data-testid="balance-stale"]').innerText()), STALE_SAME);
  await same.page.waitForFunction(() => document.querySelectorAll('[data-testid="transfer-effects"]').length === 1);
  assert.equal(plain(await same.page.locator('[data-testid="balance-stale"]').innerText()), STALE_SAME, "after the new probe it is still the same sentence");
  await same.page.close();
  const none = await openTransfer(1280, F.baseServer((request) => {
    if (request.path !== "/auth/org/groups/gt/students/st1") return null;
    if (isDry(request)) return { json: { student_id: "st1", group_id: "gt", status: "added", dry_run: true, as_of: "2026-11-21", effects: F.transferEffects({ names: F.SHORT }) } };
    return { status: 409, json: { detail: { code: "BALANCE_CHANGED", message: "x" } } };
  }, F.SHORT));
  await none.page.click('[data-testid="assign-submit"]');
  await none.page.waitForSelector('[data-testid="balance-stale"]');
  assert.equal(plain(await none.page.locator('[data-testid="balance-stale"]').innerText()), STALE_SAME);
  await none.page.close();
});

test("Э3 (pure): the sentence is made of the sum that CARRIES OVER (`moves[code=money].amount`) of the two answers; the kept sum is not read", () => {
  const answer = (carried) => ({ effects: F.transferEffects({ names: F.SHORT, carried }), transfer_explained: EXPLAINED(700000 - carried) });
  assert.equal(E.expectedCarriedOf(answer(215000)), 215000);
  assert.equal(E.expectedCarriedOf({ effects: F.transferEffects({ names: F.SHORT, money: false }) }), null);
  assert.equal(E.expectedCarriedOf(null), null);
  assert.equal(E.keptAmountOf, undefined, "the kept sum includes the past periods and does not change with a payment: no longer used");
  assert.equal(E.transferStaleText(215000, 162000), STALE_NEW.replace(/(\d) (?=\d{3})/g, "$1\u00a0"));
  assert.equal(E.transferStaleText(215000, 215000), STALE_SAME);
  assert.equal(E.transferStaleText(0, 0), STALE_SAME);
  assert.equal(E.transferStaleText(null, 162000), STALE_SAME);
});

test("ALGO-49: «0» is not «нет значения» - the refusal «сумма изменилась» says 162 000 → 0 and 0 → 54 000; no sum (no right to money) stays the calm sentence", () => {
  const nbsp = (text) => text.replace(/(\d) (?=\d{3})/g, "$1\u00a0");
  const nothingCarried = { effects: F.transferEffects({ names: F.SHORT, money: false }) };
  // with the right to money an answer that has effects and no `money` row carries 0 - the write compares it (the server counts a missing row as 0); without the right, or without an answer, there is no value
  assert.equal(E.expectedCarriedOf(nothingCarried, true), 0);
  assert.equal(E.expectedCarriedOf(nothingCarried, false), null);
  assert.equal(E.expectedCarriedOf(nothingCarried), null);
  assert.equal(E.expectedCarriedOf(null, true), null);
  assert.equal(E.expectedCarriedOf({ effects: F.transferEffects({ names: F.SHORT, carried: 54000 }) }, true), 54000);
  assert.equal(E.transferStaleText(162000, 0), nbsp("Пока окно было открыто, сумма изменилась: перейдёт 0 вместо 162 000. Проверьте и нажмите «Перевести»"));
  assert.equal(E.transferStaleText(0, 54000), nbsp("Пока окно было открыто, сумма изменилась: перейдёт 54 000 вместо 0. Проверьте и нажмите «Перевести»"));
  assert.equal(E.transferStaleText(null, 54000), STALE_SAME, "no value before: the calm sentence");
  assert.equal(E.transferStaleText(162000, null), STALE_SAME, "no value after: the calm sentence");
});

test("Э4: the window of a transfer does not draw `transfer_explained.sub` (the block «Что изменится» already says it); К5 the line of the new group stays the server's", async () => {
  const sub = "Прошло 9 уроков из 13 · начислено 485 000 из 700 000 · перешло 215 000 в «Физика 9»";
  const run = await openTransfer(1280, F.baseServer((request) => {
    if (request.path !== "/auth/org/groups/gt/students/st1") return null;
    return { json: { student_id: "st1", group_id: "gt", status: "added", dry_run: true, as_of: "2026-11-21", effects: F.transferEffects({ names: F.SHORT }), transfer_explained: EXPLAINED(485000, sub), recalc: { lines: [{ text: "11.11–10.12: 700 000 → 485 000 сум", basis_text: "пересчёт по день перевода · 9 уроков из 13" }], more: 0 }, others: ["В «Физика 9» с 03.12: 700 000, к оплате 485 000"] } };
  }, F.SHORT));
  const dialog = plain(await run.page.locator('[role="dialog"]').innerText());
  assert.ok(!dialog.includes("Прошло 9 уроков из 13") && !dialog.includes("начислено 485 000 из 700 000"), dialog);
  assert.ok(/Что изменится/.test(dialog), "the block itself is here");
  assert.ok(/пересчёт по день перевода · 9 уроков из 13/.test(dialog) && /В «Физика 9» с 03\.12: 700 000, к оплате 485 000/.test(dialog), "the server's lines of the block stand as they are (К5, К10)");
  await run.page.close();
});

test("К8: «Переносить нечего» is not said when the part that stays below names a debt; without a debt it stays", () => {
  const calm = { code: "money_stays", amount: 0, text: "Переносить нечего: в группе «Алгебра 7» нет аванса" };
  assert.equal(E.calmMoneyText({ kind: "transfer", moves: [], stays: [calm, { code: "debt", amount: 485000, text: "Долг 485 000 сум" }], ends: [] }), null);
  assert.equal(E.calmMoneyText({ kind: "transfer", moves: [], stays: [calm], ends: [] }), calm.text);
});
