// TRANSFER-PRORATION: `node tests/dom/transfer-proration-shots.cjs <out dir>` - the PNGs of the screens, 1280 and 375, ordinary and long names: the statement of the old group, of the new one, the window of a transfer and its refusal 409.
// Prints only what is suspicious (sideways scroll, text off its block, a console error).  Run with TMPDIR in `artifacts/money1-stage/.cache`.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const root = path.join(__dirname, "..", "..");
const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
const css = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "algo-css-")), "tw.css");
execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "pipe" });
process.env.DOM_CSS = css;
require("../helpers/money1-env.cjs");
const { launch, openPage } = require("../helpers/dom-page.cjs");
const { layoutProbe } = require("../helpers/layout-probe.cjs");
const F = require("../helpers/money2-fixture.cjs");
const X = require("../helpers/transfer-proration-fixture.cjs");

const OWNER = { role: "owner", org_role: "owner" };
const LONG_NAMES = ["Физика и инженерное мышление: подготовка к олимпиаде, 9 класс, Вт-Чт-Сб", "Математика углублённая подготовка к лицею, 9 класс, Пн-Ср-Пт"];
const LONG_STUDENT = "Абдурахманова-Салихова Гульнора Шухратовна";
const suspicious = [];
const isDry = (request) => /dry_run=true/.test(request.query);
const shot = (page, name) => page.screenshot({ path: path.join(out, `${name}.png`), fullPage: true });
async function check(page, errors, label) {
  const probe = await page.evaluate(layoutProbe, "body");
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (probe.bad.length || probe.scroll > 0 || scroll > 0 || errors.length) suspicious.push(`${label}: scroll ${scroll}/${probe.scroll} ${JSON.stringify(probe.bad).slice(0, 200)} ${errors.slice(0, 2).join(" | ")}`);
}
async function statement(browser, width, data, name) {
  const { page, errors } = await openPage(browser, "money2.entry.tsx", (r) => (r.method === "GET" && r.path === "/auth/org/memberships/m-a/statement" ? { json: data } : null), { width, height: width === 375 ? 812 : 900 });
  await page.evaluate((u) => window.mount("statement", u, { moneyAvailable: true }), OWNER);
  await page.waitForSelector('[data-testid="statement-summary"]');
  const all = page.getByRole("button", { name: "Все месяцы" });
  if (await all.count()) await all.click();
  await page.waitForSelector('[data-testid^="statement-row-"]');
  await page.waitForTimeout(300);
  await shot(page, name); await check(page, errors, name); await page.close();
}
const EXPLAINED = (kept) => [{ paid_amount: 700000, kept_amount: kept, carried_amount: 700000 - kept, debt_amount: 0, lessons_in_part: 9, lessons_in_period: 13, part_amount: kept, price: 700000, from_group_name: "Алгебра 7", to_group_name: "Физика 9", sub: "Прошло 9 уроков из 13 · начислено 485 000 из 700 000 · перешло 215 000 в «Физика 9»" }];
const money = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
function windowServer(names, state) {
  const recalc = () => ({ lines: [{ text: `11.11–10.12: 700${" "}000 → ${money(state.kept)} сум`, basis_text: `пересчёт по день перевода · ${state.kept === 485000 ? 9 : 10} уроков из 13` }], more: 0 });
  return F.baseServer((request) => {
    if (request.path !== "/auth/org/groups/gt/students/st1") return null;
    if (isDry(request)) return { json: { student_id: "st1", group_id: "gt", status: "added", dry_run: true, as_of: "2026-12-02", effects: F.transferEffects({ names, carried: 700000 - state.kept }), transfer_explained: EXPLAINED(state.kept), recalc: recalc(), others: [`В «${names.T}» с 03.12: 700${" "}000, к оплате ${money(state.kept)}`] } };
    if (state.refuse) { state.refuse = false; state.kept = 538000; return { status: 409, json: { detail: { code: "BALANCE_CHANGED", message: "Сумма изменилась, откройте окно заново" } } }; }
    return { json: { student_id: "st1", group_id: "gt", status: "added", effects: F.transferEffects({ names }) } };
  }, names);
}
async function transferWindow(browser, width, names, refuse, name) {
  const state = { kept: 485000, refuse };
  const { page, errors } = await openPage(browser, "money2.entry.tsx", windowServer(names, state), { width, height: width === 375 ? 812 : 900 });
  await page.evaluate((p) => window.mount("assign", { role: "owner", org_role: "owner" }, p), { moneyAvailable: true, sourceGroups: [F.sourcesOf(names)[0]], excludeGroupIds: ["ga"] });
  await page.click('[data-testid="assign-group-card"][data-group="gt"] [data-testid="group-card-name"]');
  await page.waitForSelector('[data-testid="transfer-effects"]');
  if (refuse) {
    await page.click('[data-testid="assign-submit"]');
    await page.waitForFunction(() => /вместо/.test(document.querySelector('[data-testid="balance-stale"]')?.textContent ?? ""));
  }
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, `${name}.png`) }); await check(page, errors, name); await page.close();
}
(async () => {
  const browser = await launch();
  for (const width of [1280, 375]) {
    await statement(browser, width, X.oldGroup(), `T4-old-group-${width}`);
    await statement(browser, width, X.newGroup(), `T5-new-group-${width}`);
    await statement(browser, width, X.newGroup({ sub: X.NO_PAY_SUB }), `T6-new-group-no-payment-${width}`);
    await statement(browser, width, X.oldGroup({ names: LONG_NAMES, student: LONG_STUDENT }), `T4-old-group-long-${width}`);
    await statement(browser, width, X.newGroup({ names: LONG_NAMES, student: LONG_STUDENT }), `T5-new-group-long-${width}`);
    await transferWindow(browser, width, F.SHORT, false, `T1-window-${width}`);
    await transferWindow(browser, width, F.SHORT, true, `T3-window-409-${width}`);
    await transferWindow(browser, width, F.LONG, true, `T3-window-409-long-${width}`);
  }
  await browser.close();
  console.log(suspicious.length ? suspicious.join("\n") : "nothing suspicious");
})().catch((error) => { console.error(error); process.exit(1); });
