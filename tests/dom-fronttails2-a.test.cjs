// FRONT-TAILS-2 А (DAYOFF-2A Р2-5): the statement says WHERE the current debt comes from - `references` of the full statement, shown in the card of the totals under the state,
// the server's text as is (no own sum, no own words); the months, the arrows and the Excel are NOT touched.  Every test has its own `today` (LESSONS 212).
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const ts = require("typescript");
const { launch, openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { shot } = require("./helpers/ft2-shot.cjs");
const { fx, plain } = require("./helpers/paytails-server.cjs");
const { answer } = require("./helpers/lesson-rules-answers.cjs");
const F = require("./helpers/money2-fixture.cjs");

require.extensions[".ts"] = (mod, filename) => {
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, filename);
};
const root = path.join(__dirname, "..");
const { referencesOf } = require(path.join(root, "src/lib/paytails-contract.ts"));

let browser;
test.before(async () => {
  const css = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "algo-css-")), "tw.css");
  execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "pipe" });
  process.env.DOM_CSS = css;
  browser = await launch();
});
test.after(async () => { await browser.close(); });

const OWNER = { role: "owner", org_role: "owner" };
const NB = " ";
const REF = answer("r2_5_statement_references")[0];   // the server's own line: {date: 2026-11-26, text, amount}
const REF_NEW = { date: "2026-12-01", text: `Перерасчёт снят 01.12: урок 28.11, причина отмены изменена — 70${NB}000${NB}сум`, amount: 70000 };

test("referencesOf: rubbish is skipped, empty is empty, several go the new one first, the sum is not read", () => {
  assert.deepEqual(referencesOf(null), []);
  assert.deepEqual(referencesOf({}), []);
  assert.deepEqual(referencesOf({ references: [] }), []);
  assert.deepEqual(referencesOf({ references: "text" }), []);
  assert.deepEqual(referencesOf({ references: [null, 5, {}, { date: "2026-12-01" }, { text: "x" }, { date: "01.12.2026", text: "x" }, { date: "2026-12-01", text: "   " }, { date: "2026-12-01", text: 7 }] }), []);
  const out = referencesOf({ references: [{ date: "2026-11-26", text: " старая ", amount: 5 }, { date: "bad", text: "x" }, { date: "2026-12-01", text: "новая" }] });
  assert.deepEqual(out, [{ date: "2026-12-01", text: "новая" }, { date: "2026-11-26", text: "старая" }]);
});

/** A student who LEFT in November (rows in November), the statement is read on 01.12. */
function leftStatement(references) {
  const statement = fx("statement_settled_with_used_forgiveness");
  statement.as_of = "2026-12-01";
  if (references) statement.references = references;
  return statement;
}
const serverOf = (statement) => F.baseServer((r) => (r.method === "GET" && /\/auth\/org\/memberships\/[^/]+\/statement$/.test(r.path) ? { json: statement } : r.method === "GET" && /\/payments$/.test(r.path) ? { json: [] } : null));
async function open(statement, { today, width = 1280, sidebar = 0 }) {
  const run = await openPage(browser, "money2.entry.tsx", serverOf(statement), { width, height: width <= 375 ? 812 : 900, today });
  await run.page.evaluate((u) => window.mount("statement", u, { moneyAvailable: true }), OWNER);
  await run.page.waitForSelector('[data-testid="statement-summary"]', { timeout: 9000 });
  if (sidebar) await run.page.evaluate((px) => { document.body.style.paddingLeft = `${px}px`; }, sidebar);
  return run;
}
const monthLabel = async (page) => plain(await page.locator('[data-testid="statement-months"] [aria-live="polite"]').innerText());
const refs = async (page) => (await page.locator('[data-testid="statement-reference"]').allInnerTexts()).map(plain);
const nav = async (page) => ({ prev: await page.getByRole("button", { name: "Предыдущий месяц" }).isDisabled(), next: await page.getByRole("button", { name: "Следующий месяц" }).isDisabled() });

test("А: a student who left in November, the reference of 01.12: the page opens on November (as without it), the reference is under the state; on December and on «Все месяцы» it is there too", async () => {
  const run = await open(leftStatement([REF_NEW]), { today: "2026-12-01" });
  assert.equal(await monthLabel(run.page), "Ноябрь 2026", "the month of opening is the same as without a reference");
  assert.deepEqual(await refs(run.page), [plain(REF_NEW.text)], "the server's words, as they are");
  await shot(run.page, "a-one-reference");
  const inSummary = await run.page.locator('[data-testid="statement-summary"] [data-testid="statement-reference"]').count();
  assert.equal(inSummary, 1, "inside the card of the totals, not a row of the table");
  assert.equal(await run.page.locator('[data-testid="statement-table"] [data-testid="statement-reference"]').count(), 0);
  await run.page.getByRole("button", { name: "Следующий месяц" }).click();
  assert.equal(await monthLabel(run.page), "Декабрь 2026");
  assert.deepEqual(await refs(run.page), [plain(REF_NEW.text)]);
  await shot(run.page, "a-month-without-records");
  await run.page.getByRole("button", { name: "Все месяцы" }).click();
  assert.deepEqual(await refs(run.page), [plain(REF_NEW.text)]);
  await shot(run.page, "a-all-months");
  await run.page.close();
});

test("А: the months, the arrows and the card are the same with and without a reference (a statement with none: no line, no empty place)", async () => {
  const withRef = await open(leftStatement([REF_NEW]), { today: "2026-12-01" });
  const without = await open(leftStatement(null), { today: "2026-12-01" });
  assert.equal(await monthLabel(withRef.page), await monthLabel(without.page));
  assert.deepEqual(await nav(withRef.page), await nav(without.page));
  assert.equal(await without.page.locator('[data-testid="statement-reference"]').count(), 0);
  const textWith = plain(await withRef.page.locator('[data-testid="statement-summary"]').innerText());
  const textWithout = plain(await without.page.locator('[data-testid="statement-summary"]').innerText());
  assert.equal(textWith, plain(`${textWithout} ${REF_NEW.text}`).replace(/ +/g, " "), "the card differs by the line of the reference only");
  // an empty list is the same as none
  const empty = await open(leftStatement([]), { today: "2026-12-01" });
  assert.equal(await empty.page.locator('[data-testid="statement-reference"]').count(), 0);
  assert.equal(plain(await empty.page.locator('[data-testid="statement-summary"]').innerText()), textWithout);
  for (const run of [withRef, without, empty]) await run.page.close();
});

test("А: a reference of November and a forecast of December: the page opens on December (the forecast), the reference is seen on both months; Excel is not asked for by the reference", async () => {
  const statement = fx("statement_forecast");
  statement.as_of = "2026-11-28";
  statement.forecast = { date: "2026-12-03", title: "Декабрь 2026 — неполный месяц (с 03.12, 9 уроков из 12)", sub: `прогноз: начислится 150${NB}000${NB}сум` };
  statement.references = [REF];
  const run = await open(statement, { today: "2026-11-28" });
  assert.equal(await monthLabel(run.page), "Декабрь 2026");
  assert.equal(await run.page.locator('[data-testid="statement-forecast"]').count(), 1);
  assert.deepEqual(await refs(run.page), [plain(REF.text)]);
  await run.page.getByRole("button", { name: "Предыдущий месяц" }).click();
  assert.equal(await monthLabel(run.page), "Ноябрь 2026");
  assert.equal(await run.page.locator('[data-testid="statement-forecast"]').count(), 0);
  assert.deepEqual(await refs(run.page), [plain(REF.text)]);
  await run.page.close();
});

test("А: two references stand one under another, the new one first, in the server's words", async () => {
  const run = await open(leftStatement([REF, REF_NEW]), { today: "2026-12-01" });
  assert.deepEqual(await refs(run.page), [plain(REF_NEW.text), plain(REF.text)]);
  await shot(run.page, "a-two-references");
  const tops = await run.page.locator('[data-testid="statement-reference"]').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
  assert.ok(tops[0] < tops[1], "one under another");
  await run.page.close();
});

test("А, LESSONS 155: a long name of the group inside the text of a reference (a translation): 1280 / 1024 with the open side panel (240 px) / 375 - no sideways scroll, the text wraps", async () => {
  const group = "Подготовка к международному экзамену по математике для старшеклассников · вечерняя группа";
  const text = `Перерасчёт снят 01.12: урок 28.11 в группе «${group}», причина отмены изменена — 70${NB}000${NB}сум`;
  for (const [width, sidebar] of [[1280, 0], [1024, 240], [375, 0]]) {
    const statement = leftStatement([{ date: "2026-12-01", text, amount: 70000 }, REF]);
    statement.membership.group_name = group;
    const run = await open(statement, { today: "2026-12-01", width, sidebar });
    assert.deepEqual(await refs(run.page), [plain(text), plain(REF.text)], `${width}/${sidebar}: both references are on the screen, the new one first`);
    const facts = await run.page.evaluate(layoutProbe, '[data-testid="statement-summary"]');
    assert.equal(facts.scroll, 0, `${width}/${sidebar}: sideways scroll`);
    assert.deepEqual(facts.bad, [], `${width}/${sidebar}: ${facts.bad.join(" | ")}`);
    assert.ok(await run.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${width}: the page does not scroll`);
    const shot = process.env.FT2_SHOT;
    if (shot) await run.page.screenshot({ path: `${shot}/a-${width}.png`, fullPage: true });
    await run.page.close();
  }
});

test("S-Y Y6: the statement shows the line of a NEW record as the server words it («Долг после исправления 26.11: …») and the OLD line «Перерасчёт снят …» as before - the screen has no wording of its own", async () => {
  const NEWWORDS = { date: "2026-11-26", text: `Долг после исправления 26.11: урок 23.11, причина отмены изменена — 50${NB}000${NB}сум`, amount: 50000 };
  const run = await open(leftStatement([NEWWORDS, REF_NEW]), { today: "2026-12-01", width: 1280, sidebar: 0 });
  assert.deepEqual(await refs(run.page), [plain(REF_NEW.text), plain(NEWWORDS.text)], "both lines as they came (the later date first)");
  await run.page.close();
});
