// ALGO-101 (screens): the world of the frames of the owner's mock-up (artifacts/design-pay-from): group «Математика 7А», Mon/Wed/Fri, January 2027 (13 lessons), price 800 000;
// student Каримова Лола pays from 18.01.2027 by mistake, she goes from 13.01.  The answers of the server are by the contract ALGO100_101_SPEC.md, раздел 2 (the form of `lessons-start`).
// The numbers are the server's (by hand: 369 000 = 6/13 · 800 000, 492 000 = 8/13, rounded to a thousand); the tests print them, they do not count them.
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { launch, openPage } = require("./dom-page.cjs");
const { PLAIN } = require("./lessons-start-world.cjs");

const root = path.join(__dirname, "..", "..");
const TODAY = "2027-01-20";

const payFrom = (over = {}) => ({ date: "2027-01-18", canEdit: true, sourceText: null, setText: null, ...over });
/** the row of the membership of the student in one group (`GET /auth/org/students/{id}/memberships`) */
const row = (over = {}) => ({
  membership_id: "m-g1", student_id: "st1", student_name: "Каримова Лола", class_level: 7, group_id: "g1", group_name: "Математика 7А", teacher_name: "Рахимова Дилдора",
  is_primary: true, is_active: true, status: "ok", price: { amount: 800000, source: "group", valid_from: null, group_amount: 800000, reason: null }, monthly_fee: 800000,
  payFrom: payFrom(), ...over,
});
const probeAnswer = (over = {}) => ({
  dryRun: true, date: "2027-01-13", limitText: null, datesText: "В сумму войдут уроки: ср 13.01, пт 15.01. Их можно будет отметить.",
  money: [{ title: "Сумма за январь:", rows: [{ label: "Каримова Лола", was: 369000, will: 492000 }], notes: [] }], issued: null, savedText: "Оплата с 13.01. Сумма за январь — 492 000", ...over,
});
const conflict = (code, message, link = null) => ({ status: 409, json: { detail: { code, message, link } } });
const B503 = { status: 503, json: { detail: "Не сохранено, повторите", code: "db_timeout" } };
const isPayFrom = (r) => /\/auth\/org\/memberships\/[^/]+\/pay-from$/.test(r.path);
const isProbe = (r) => isPayFrom(r) && r.method === "PUT" && /dry_run=true/.test(r.query);
const isWrite = (r) => isPayFrom(r) && r.method === "PUT" && !/dry_run/.test(r.query);
const isRows = (r) => r.method === "GET" && /\/auth\/org\/students\/st1\/memberships$/.test(r.path);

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

/** Mounts the block of the card of the student; `server(request)` answers, the rest is a 404 (the test sees it in `calls`). */
async function mount(ctx, server, { width = 1280, user, props, fakeClock = false } = {}) {
  const run = await openPage(ctx.browser, "pay-from.entry.tsx", server, { width, height: width === 375 ? 812 : 900, today: TODAY });
  if (fakeClock) await run.page.clock.install({ time: new Date(`${TODAY}T07:00:00Z`) });
  await run.page.evaluate(([u, p]) => window.mount("block", u, p), [user, props ?? {}]);
  return run;
}

const OWNER = { role: "owner", org_role: "owner", payments_access: true };
const ADMIN_MONEY = { role: "admin", org_role: "admin", payments_access: true };
const ADMIN_NO_MONEY = { role: "admin", org_role: "admin", payments_access: false };
const TEACHER = { role: "teacher", org_role: "teacher" };

module.exports = { TODAY, PLAIN, payFrom, row, probeAnswer, conflict, B503, isPayFrom, isProbe, isWrite, isRows, setup, mount, OWNER, ADMIN_MONEY, ADMIN_NO_MONEY, TEACHER };
