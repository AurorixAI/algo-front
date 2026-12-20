// ALGO-95 (screens): the world of the frames of the owner's mock-up (artifacts/design-first-lesson) and the answers of the server by the CONTRACT 3а (ALGO95_SPEC_R2.md).
// Group «Математика 7А», Mon/Wed/Fri 15:00-16:30, January 2027 (13 lessons), price 800 000, 12 students: eleven pay from 11.01, Aliev Timur from 13.01; today Thursday 14.01.2027.
// The numbers are the server's (by hand: 431 000 = 7/13, 554 000 = 9/13, 492 000 = 8/13 of 800 000, rounded to a thousand); the tests print them, they do not count them.
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { launch, openPage } = require("./dom-page.cjs");

const root = path.join(__dirname, "..", "..");
const TODAY = "2027-01-14";
const PLAIN = (text) => String(text ?? "").replace(/[\s ]+/g, " ").trim();

const QUESTION = {
  cardText: "По расписанию группа начинает 15.01, а 12 учеников платят раньше. Занималась ли она до 15.01?",
  askText: "Группа занималась до 15.01?",
 
  suggested: "2027-01-11",
};
/** the answer of `GET lessons-start` */
const startAnswer = (over = {}) => ({
  date: "2027-01-15", lineText: "Уроки считаются с 15.01.2027", setText: null, confirmed: false, canEdit: true, question: QUESTION, ...over,
});
const answered = (over = {}) => startAnswer({ date: "2027-01-11", lineText: "Уроки считаются с 11.01.2027", setText: "указал Валиев Р., 14.01", confirmed: true, question: null, ...over });

const ROWS_BACK = [{ label: "у 11 учеников", was: 431000, will: 554000 }, { label: "Алиев Тимур", was: 431000, will: 492000 }];
const DATES_BACK = "В журнале появятся прошедшие уроки: пн 11.01, ср 13.01. Отметить их можно после сохранения.";
/** the answer of the PUT (a probe or a write) */
const probeAnswer = (over = {}) => ({
  dryRun: true, date: "2027-01-11", limitText: null, datesText: DATES_BACK,
  money: [{ title: "Сумма за январь:", rows: ROWS_BACK, notes: [] }], issued: null, savedText: "Уроки считаются с 11.01", ...over,
});
const conflict = (code, message, link = null) => ({ status: 409, json: { detail: { code, message, link } } });
const B503 = { status: 503, json: { detail: "Не сохранено, повторите", code: "db_timeout" } };
const isLessonsStart = (r) => /\/auth\/org\/groups\/g1\/lessons-start$/.test(r.path);
const isProbe = (r) => isLessonsStart(r) && r.method === "PUT" && /dry_run=true/.test(r.query);
const isWrite = (r) => isLessonsStart(r) && r.method === "PUT" && !/dry_run/.test(r.query);
const isRead = (r) => isLessonsStart(r) && r.method === "GET";

function setup(test) {
  const ctx = { browser: null };
  test.before(async () => {
    const css = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "algo-css-")), "tw.css");
    execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "pipe" });
    process.env.DOM_CSS = css;
    ctx.browser = await launch();
  });
  test.after(async () => { await ctx.browser.close(); });
  return ctx;
}

/** Mounts `name` of `lessons-start.entry.tsx`; `server(request)` answers, the rest is a 404 (the test sees it in `calls`). */
async function mount(ctx, name, server, { width = 1280, user, props, today = TODAY, fakeClock = false } = {}) {
  const run = await openPage(ctx.browser, "lessons-start.entry.tsx", server, { width, height: width === 375 ? 812 : 900, today });
  // fakeClock: the timers of the page (the debounce, the limit of the wait of a probe) are driven by the test (`run.page.clock.runFor(ms)`), not waited for by the real clock - the test does not depend on the load of the machine
  if (fakeClock) await run.page.clock.install({ time: new Date(`${today}T07:00:00Z`) });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), [name, user, props ?? {}]);
  return run;
}

/** The dates of the week of the schedule host (Mon 11.01 - Sun 17.01): the lessons the server sends, `lessons` = [{date, status?, ...}] */
const lesson = (date, over = {}) => ({ id: "L1", instanceKey: `${date}_L1`, date, startTime: "15:00", endTime: "16:30", topic: "", status: "scheduled", ...over });
const attendanceAnswer = (lessons, over = {}) => ({ groupId: "g1", lessons, statuses: {}, ...over });

const OWNER = { role: "owner", org_role: "owner", payments_access: true };
const ADMIN_MONEY = { role: "admin", org_role: "admin", payments_access: true };
const ADMIN_NO_MONEY = { role: "admin", org_role: "admin", payments_access: false };
const TEACHER = { role: "teacher", org_role: "teacher" };

module.exports = {
  TODAY, PLAIN, QUESTION, startAnswer, answered, probeAnswer, ROWS_BACK, DATES_BACK, conflict, B503, isProbe, isWrite, isRead, isLessonsStart, setup, mount,
  lesson, attendanceAnswer, OWNER, ADMIN_MONEY, ADMIN_NO_MONEY, TEACHER,
};
