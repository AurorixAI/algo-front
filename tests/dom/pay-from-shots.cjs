// ALGO-101 frames (Playwright, no window): node tests/dom/pay-from-shots.cjs <out dir> - the frames 1-7 of the mock-up artifacts/design-pay-from at 1280 / 1024 / 375, plus long names, CHANGED, a failed probe, an unknown outcome.
const path = require("node:path");
const fs = require("node:fs");
const W = require("../helpers/pay-from-world.cjs");
const { launch } = require("../helpers/dom-page.cjs");
const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const LONG_STUDENT = "Абдурахмонова-Хамидуллаева Шахризода Нурмухаммадовна";
const LONG_GROUP = "Подготовка к олимпиаде по математике, продвинутый уровень, 7–8 классы, вечерняя группа";
const ISSUED = { title: "Появится долг 123 000 сум", total: 123000, students: 1, text: "долг", now: 123000, later: null, laterFrom: null, lines: [{ membershipId: "m-g1", sourceMembershipId: "m-g1", outflowId: "o1", studentId: "st1", kind: "refund", kindText: "возврат", reasonText: "Возврат 431 000 сум уже выдан, по новому расчёту положено вернуть 308 000 сум", date: "2027-01-19", amount: 431000, debt: 123000, name: "Каримова Лола", groupName: "Математика 7А", now: 123000, later: null, laterFrom: null, periodText: null }], debts: [{ membershipId: "m-g1", debt: 123000 }] };

const server = ({ rows, probe, write }) => {
  const state = rows.map((r) => ({ ...r }));
  return (r) => {
    if (W.isRows(r)) return { json: state };
    if (W.isProbe(r)) return probe ? probe(r) : { json: W.probeAnswer({ date: r.body.date }) };
    if (W.isWrite(r)) { if (write) return write(r, state); state[0].payFrom = { ...state[0].payFrom, date: r.body.date, setText: "исправил Валиев Р., 20.01" }; return { json: W.probeAnswer({ dryRun: false, date: r.body.date }) }; }
    return null;
  };
};
async function frame(browser, name, width, { rows = [W.row()], probe, write, props, typed, save = false, after = '[role="status"]', wait = null, openIt = true }) {
  const run = await W.mount({ browser }, server({ rows, probe, write }), { width, user: W.OWNER, props });
  await run.page.waitForSelector('[data-testid="membership-pay-from"]');
  await sleep(300);
  if (openIt) {
    await run.page.locator('[data-testid="membership-pay-from-edit"]').first().click();
    await run.page.getByRole("dialog", { name: "Исправить «Оплату с»" }).waitFor();
    if (typed) { await run.page.fill("#pay-from-date", typed); await run.page.keyboard.press("Tab"); if (wait) await run.page.waitForSelector(wait, { timeout: 8000 }); else await run.page.waitForFunction(() => { const b = document.querySelector('[data-testid="pay-from-save"]'); return b && !b.disabled; }); }
    if (save) { await run.page.locator('[data-testid="pay-from-save"]').click(); await run.page.waitForSelector(after); }
  }
  await sleep(500);
  await run.page.screenshot({ path: path.join(out, `${name}-${width}.png`) });
  await run.page.close();
}
(async () => {
  const root = path.join(__dirname, "..", "..");
  const fs2 = require("node:fs"); const os = require("node:os"); const { execFileSync } = require("node:child_process");
  const css = path.join(fs2.mkdtempSync(path.join(os.tmpdir(), "algo-css-")), "tw.css");
  execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "pipe" });
  process.env.DOM_CSS = css;
  const browser = await launch();
  const back = W.row({ payFrom: W.payFrom({ date: "2027-01-11" }) });
  const backProbe = (r) => ({ json: W.probeAnswer({ date: r.body.date, datesText: "Из суммы уйдут уроки: пн 11.01, ср 13.01, пт 15.01", money: [{ title: "Сумма за январь:", rows: [{ label: "Каримова Лола", was: 554000, will: 369000 }], notes: [] }] }) });
  const backWarn = (r) => ({ json: W.probeAnswer({ date: r.body.date, datesText: "Из суммы уйдут уроки: пн 11.01, ср 13.01, пт 15.01. Ученик был на уроках пн 11.01, ср 13.01: на 2 уроках до 18.01 стоит «был», они бесплатные.", money: [{ title: "Сумма за январь:", rows: [{ label: "Каримова Лола", was: 554000, will: 369000 }], notes: [] }] }) });
  for (const width of [1280, 1024, 375]) {
    await frame(browser, "1-line", width, { openIt: false });
    await frame(browser, "2-window", width, { typed: "13.01.2027" });
    await frame(browser, "2a-opened", width, {});
    await frame(browser, "3-back", width, { rows: [back], probe: backProbe, typed: "18.01.2027" });
    await frame(browser, "4-debt", width, { probe: (r) => ({ json: W.probeAnswer({ date: r.body.date, issued: ISSUED }) }), typed: "13.01.2027", wait: '[data-testid="issued-debt"]' });
    await frame(browser, "5-warning", width, { rows: [back], probe: backWarn, typed: "18.01.2027" });
    await frame(browser, "5a-refusal", width, { rows: [back], probe: () => W.conflict("PAY_FROM_SHEET", "Зарплата за январь закрыта. Сначала переоткройте её", { text: "Открыть ведомость", href: "/owner/payroll?month=2027-01" }), typed: "18.01.2027", wait: '[data-testid="pay-from-refusal"]' });
    await frame(browser, "6-transfer", width, { rows: [W.row({ payFrom: W.payFrom({ date: "2027-01-15", canEdit: false, sourceText: "перевод из «Математика 6Б»" }) })], openIt: false });
    await frame(browser, "7-saved", width, { typed: "13.01.2027", save: true });
    await frame(browser, "8-failed", width, { probe: () => W.B503, typed: "13.01.2027", wait: '[data-testid="money-effects-retry"], [role="alert"]' });
    await frame(browser, "9-changed", width, { probe: () => W.conflict("PAY_FROM_CHANGED", "Дату уже изменили. Показали новую: 14.01"), typed: "13.01.2027", wait: '[data-testid="pay-from-changed"]' });
    await frame(browser, "10-unknown", width, { write: () => W.B503, typed: "13.01.2027", save: true, after: '[data-testid="pay-from-unknown"]' });
  }
  for (const width of [1280, 375]) {
    const long = W.row({ student_name: LONG_STUDENT, group_name: LONG_GROUP, payFrom: W.payFrom({ setText: "исправил Абдурахмонов-Хамидуллаев Р., 20.01" }) });
    const props = { studentName: LONG_STUDENT, groups: [{ id: "g1", name: LONG_GROUP }] };
    await frame(browser, "L1-line", width, { rows: [long], props, openIt: false });
    await frame(browser, "L2-window", width, { rows: [long], props, typed: "13.01.2027", probe: (r) => ({ json: W.probeAnswer({ date: r.body.date, money: [{ title: "Сумма за январь:", rows: [{ label: LONG_STUDENT, was: 369000, will: 492000 }], notes: [] }] }) }) });
  }
  await browser.close();
})();
