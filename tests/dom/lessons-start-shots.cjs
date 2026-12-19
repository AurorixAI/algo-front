// ALGO-95: the frames of the built screens (Playwright, no window) for the owner's mock-up «artifacts/design-first-lesson»: node tests/dom/lessons-start-shots.cjs <out dir>.
// Not a test: a script the lead runs; every frame is looked at by a person.
const path = require("node:path");
const fs = require("node:fs");
const W = require("../helpers/lessons-start-world.cjs");
const { launch } = require("../helpers/dom-page.cjs");

const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const NOTE = "Урок прошёл до того, как учеников добавили. Отмечать не нужно, в сумму месяца он входит.";
const LONG = "Углублённая математика для поступающих в лицей, 7 класс, группа А";
const WEEK = [W.lesson("2027-01-15")];
const PAST = [W.lesson("2027-01-11", { beforeStudents: true, beforeStudentsText: NOTE }), W.lesson("2027-01-13", { beforeStudents: true, beforeStudentsText: NOTE }), W.lesson("2027-01-15")];
const ISSUED = (name) => ({ title: "Появится долг 308 000 сум: деньги уже возвращены (возврат 20.01)", total: 308000, students: 1, text: "долг", now: 308000, later: null, laterFrom: null,
  lines: [{ membershipId: "m1", sourceMembershipId: "m1", outflowId: "o1", studentId: "s1", kind: "refund", kindText: "возврат", reasonText: "Возврат 20.01 больше, чем положено после изменения", date: "2027-01-20", amount: 554000, debt: 308000, name, groupName: "Математика 7А", now: 308000, later: null, laterFrom: null, periodText: null }], debts: [{ membershipId: "m1", debt: 308000 }] });

const host = (start, lessons, probe, extra) => (r) => {
  if (extra) { const own = extra(r); if (own) return own; }
  if (W.isRead(r)) return { json: start };
  if (W.isProbe(r) && probe) return probe(r);
  if (r.method === "GET" && /\/auth\/org\/groups\/g1\/attendance$/.test(r.path)) return { json: W.attendanceAnswer(lessons) };
  if (r.method === "GET" && r.path === "/auth/org/schedule") return { json: [] };
  return null;
};
const okProbe = (over = {}) => (r) => ({ json: W.probeAnswer({ date: r.body.date, ...over }) });

async function frame(browser, name, { width, user = W.OWNER, role = "owner", server, groupName, steps = async () => {}, today = W.TODAY }) {
  const run = await W.mount({ browser }, "schedule", server, { width, user, props: { viewerRole: role, groupName }, today });
  await run.page.waitForSelector('[data-testid="schedule-card"], [data-testid="lessons-start-line"]');
  await sleep(300);
  await steps(run.page);
  await sleep(450);
  await run.page.screenshot({ path: path.join(out, `${name}-${width}.png`), fullPage: false });
  await run.page.close();
}
const answerBtn = (page) => page.locator('[data-testid="lessons-start-answer"]').click().then(() => page.locator("#lessons-start-date, [data-testid=\"lessons-start-yes\"]").first().waitFor());
const yes = (page) => page.locator('[data-testid="lessons-start-yes"]').click();
const settled = (page) => page.waitForFunction(() => { const b = document.querySelector('[data-testid="lessons-start-save"]'); return b && !b.disabled; });

(async () => {
  const fs2 = require("node:fs"); const os = require("node:os"); const { execFileSync } = require("node:child_process");
  const css = path.join(fs2.mkdtempSync(path.join(os.tmpdir(), "algo-css-")), "tw.css");
  const root = path.join(__dirname, "..", "..");
  execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "pipe" });
  process.env.DOM_CSS = css;
  const browser = await launch();
  for (const width of [1280, 1024, 375]) {
    for (const [suffix, groupName, student] of [["", "Математика 7А", "Алиев Тимур"], ["L", LONG, "Каримова-Абдурахманова Лола Бахтиёровна (ушла 20.01)"]]) {
      const n = (x) => `${x}${suffix}`;
      const base = (start, lessons, probe, extra) => host(start, lessons, probe, extra);
      await frame(browser, n("B1"), { width, groupName, server: base(W.startAnswer(), WEEK) });
      if (suffix === "") {
        await frame(browser, "B1n", { width, user: W.ADMIN_NO_MONEY, role: "admin", groupName, server: base(W.startAnswer({ canEdit: false, question: { cardText: "По расписанию группа начинает 15.01, а 12 учеников платят раньше. Занималась ли она до 15.01, укажет владелец", askText: null, answerBy: null, suggested: null } }), WEEK) });
        await frame(browser, "B1t", { width, user: W.TEACHER, role: "teacher", groupName, server: base(W.startAnswer({ canEdit: false, question: { cardText: "Занималась ли группа до 15.01, укажет владелец", askText: null, answerBy: null, suggested: null } }), WEEK) });
      }
      await frame(browser, n("B2"), { width, groupName, server: base(W.answered(), PAST.slice(2)) });
      await frame(browser, n("A1"), { width, groupName, server: base(W.startAnswer(), WEEK), steps: answerBtn });
      await frame(browser, n("A1e"), { width, groupName, server: base(W.startAnswer(), WEEK), steps: async (p) => { await answerBtn(p); await p.locator('[data-testid="lessons-start-save"]').click(); } });
      await frame(browser, n("A2"), { width, groupName, server: base(W.startAnswer(), WEEK, okProbe()), steps: async (p) => { await answerBtn(p); await yes(p); await settled(p); } });
      if (suffix === "") {
        await frame(browser, "A2b", { width, groupName, server: base(W.startAnswer(), WEEK, okProbe({ datesText: "В сумму учеников войдут прошедшие уроки: пн 11.01, ср 13.01. Отмечать их не нужно: учеников добавили позже. Зарплата за них не начисляется" })), steps: async (p) => { await answerBtn(p); await yes(p); await settled(p); } });
        await frame(browser, "A3", { width, groupName, server: base(W.startAnswer(), WEEK, okProbe({ date: "2027-01-15", datesText: null, money: [] })), steps: async (p) => { await answerBtn(p); await p.locator('[data-testid="lessons-start-no"]').click(); await settled(p); } });
        await frame(browser, "A4", { width, groupName, server: base(W.startAnswer(), WEEK, () => new Promise(() => {})), steps: async (p) => { await answerBtn(p); await yes(p); await p.waitForSelector('[data-testid="money-effects-skeleton"]'); } });
        await frame(browser, "A4e", { width, groupName, server: base(W.startAnswer(), WEEK, () => W.B503), steps: async (p) => { await answerBtn(p); await yes(p); await p.getByRole("button", { name: "Повторить" }).waitFor(); } });
        await frame(browser, "A7", { width, groupName, server: base(W.answered(), PAST.slice(2), okProbe({ date: "2027-01-01", limitText: "Раньше 01.01 не нужно: с этого дня центр ведёт учёт оплат", datesText: "В журнале появятся прошедшие уроки: пт 01.01, пн 04.01, ср 06.01, пт 08.01, пн 11.01, ср 13.01." })), steps: async (p) => { await p.locator('[data-testid="lessons-start-edit"]').click(); await p.fill("#lessons-start-date", "05.09.2026"); await p.keyboard.press("Tab"); await settled(p); } });
        await frame(browser, "A8", { width, groupName, server: base(W.answered({ date: "2027-01-18", lineText: "Уроки считаются с 18.01.2027" }), WEEK, okProbe({ datesText: "В журнале появятся уроки: ср 13.01, пт 15.01", money: [{ title: "", rows: [], notes: ["У 12 учеников сумма не изменится: они платят с 18.01"] }] })), steps: async (p) => { await p.locator('[data-testid="lessons-start-edit"]').click(); await p.fill("#lessons-start-date", "13.01.2027"); await p.keyboard.press("Tab"); await settled(p); } });
        await frame(browser, "C2", { width, groupName, server: base(W.answered(), WEEK, okProbe({ date: "2027-01-15", datesText: "Из журнала уйдут уроки: пн 11.01, ср 13.01. Отмечено 0, у преподавателя Рахимова Д. уйдут 2 неотмеченных урока.", money: [{ title: "Сумма за январь:", rows: [{ label: "у 11 учеников", was: 554000, will: 431000 }, { label: "Алиев Тимур", was: 492000, will: 431000 }], notes: [] }] })), steps: async (p) => { await p.locator('[data-testid="lessons-start-edit"]').click(); await p.fill("#lessons-start-date", "15.01.2027"); await p.keyboard.press("Tab"); await settled(p); } });
        await frame(browser, "C3", { width, groupName, server: base(W.answered({ date: "2027-01-11" }), WEEK, () => W.conflict("LESSONS_START_HAS_RECORDS", "Урок пн 11.01 уже отмечен. Начало занятий не может быть позже него")), steps: async (p) => { await p.locator('[data-testid="lessons-start-edit"]').click(); await p.fill("#lessons-start-date", "15.01.2027"); await p.keyboard.press("Tab"); await p.waitForSelector('[data-testid="lessons-start-refusal"]'); } });
        await frame(browser, "C4", { width, groupName, server: base(W.answered({ date: "2027-01-11" }), WEEK, () => W.conflict("LESSONS_START_SHEET", "Зарплата за январь закрыта. Чтобы изменить начало, сначала откройте месяц заново", { text: "Открыть ведомость", href: "/owner/payroll?month=2027-01" })), steps: async (p) => { await p.locator('[data-testid="lessons-start-edit"]').click(); await p.fill("#lessons-start-date", "15.01.2027"); await p.keyboard.press("Tab"); await p.waitForSelector('[data-testid="lessons-start-refusal"]'); } });
        await frame(browser, "D", { width, groupName, server: base(W.answered(), PAST), steps: async (p) => { await p.locator('[data-testid="schedule-card"]').first().click(); await p.waitForSelector('[data-testid="sheet-before-students"]'); } });
        await frame(browser, "Dcards", { width, groupName, server: base(W.answered(), PAST) });
      }
      await frame(browser, n("C5"), { width, groupName, server: base(W.answered({ date: "2027-01-12", lineText: "Уроки считаются с 12.01.2027" }), WEEK, okProbe({ date: "2027-01-01", issued: ISSUED(student), datesText: "В журнале появятся прошедшие уроки: пт 01.01, пн 04.01, ср 06.01, пт 08.01, пн 11.01" })), steps: async (p) => { await p.locator('[data-testid="lessons-start-edit"]').click(); await p.fill("#lessons-start-date", "01.01.2027"); await p.keyboard.press("Tab"); await p.waitForSelector('[data-testid="issued-debt"]'); } });
    }
  }
  await browser.close();
  console.log("done");
})().catch((error) => { console.error(error); process.exit(1); });
