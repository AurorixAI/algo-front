// ALGO-95 п.5 frames (Playwright, no window): node tests/dom/lessons-start-shots-money.cjs <out dir> - the line of «Оплаты», the warning of «Вернуть деньги», the answer «Нет» with the money sentence.
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const W = require("../helpers/lessons-start-world.cjs");
const X = require("../helpers/paydue-fixture.cjs");
const { launch, openPage } = require("../helpers/dom-page.cjs");
const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const LONG = "Углублённая математика для поступающих в лицей, 7 класс, группа А";
const ROW = { membership_id: "m1", student_id: "st1", student_name: "Каримова-Абдурахманова Лола Бахтиёровна", group_id: "g1", group_name: LONG, is_primary: true, is_active: true, status: "ok", debt: 0, advance: 344000, refundable: 344000 };
(async () => {
  const root = path.join(__dirname, "..", "..");
  const css = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "algo-css-")), "tw.css");
  execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "pipe" });
  process.env.DOM_CSS = css;
  const browser = await launch();
  for (const width of [1280, 1024, 375]) {
    const h = width === 375 ? 812 : 900;
    const shot = async (name, run) => { await sleep(500); await run.page.screenshot({ path: path.join(out, `${name}-${width}.png`) }); await run.page.close(); };
    for (const [suffix, names] of [["", (i) => `Группа ${i}`], ["L", (i) => `Углублённая математика для поступающих в лицей, 7 класс, группа ${i}`]]) {
      const open = { count: 5, text: "Не указано начало занятий: 5 групп. Суммы могут измениться", groups: Array.from({ length: 5 }, (_, i) => ({ id: `g${i + 1}`, name: names(i + 1) })) };
      const run = await openPage(browser, "paydue.entry.tsx", (r) => r.path === "/auth/org/payments/summary" ? { json: { ...X.SUMMARY, lessonsStartOpen: open } } : r.path === "/auth/org/payments/status" ? { json: X.statusPage(r.query) } : r.path === "/auth/org/groups" ? { json: [] } : null, { width, height: h });
      await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["payments", W.OWNER, {}]);
      await run.page.waitForSelector('[data-testid="lessons-start-open"]');
      await shot(`P1${suffix}`, run);
    }
    for (const [suffix, row] of [["", { ...ROW, student_name: "Иванов Иван", group_name: "7-А Алгебра" }], ["L", ROW]]) {
      const run = await openPage(browser, "money-v.entry.tsx", (r) => (W.isRead(r) ? { json: W.startAnswer() } : null), { width, height: h });
      await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["refund", W.OWNER, { row }]);
      await run.page.waitForSelector('[data-testid="lessons-start-refund-warning"]');
      await shot(`R1${suffix}`, run);
    }
    const run = await W.mount({ browser }, "dialog", (r) => (W.isProbe(r) ? { json: W.probeAnswer({ date: r.body.date, datesText: null, money: [{ title: "", rows: [], notes: ["У 3 учеников январь — 431 000, 7 уроков из 13"] }] }) } : null), { width, props: { state: W.startAnswer() } });
    await run.page.waitForSelector('[role="dialog"]');
    await run.page.locator('[data-testid="lessons-start-no"]').click();
    await run.page.waitForSelector('[data-testid="lessons-start-money"]');
    await shot("A3n", run);
  }
  await browser.close();
  console.log("done");
})().catch((e) => { console.error(e); process.exit(1); });
