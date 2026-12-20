// ALGO-95 round 2 frames (Playwright, no window): node tests/dom/lessons-start-shots-r2.cjs <out dir> - B1n (blue), «Да» / «Изменить» with a day without a lesson, CHANGED.
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const W = require("../helpers/lessons-start-world.cjs");
const { launch } = require("../helpers/dom-page.cjs");
const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const LONG = "Углублённая математика для поступающих в лицей, 7 класс, группа А";
const WEEK = [W.lesson("2027-01-15")];
const host = (start, probe, extra) => (r) => {
  if (extra) { const own = extra(r); if (own) return own; }
  if (W.isRead(r)) return { json: start };
  if (W.isProbe(r) && probe) return probe(r);
  if (r.method === "GET" && /\/auth\/org\/groups\/g1\/attendance$/.test(r.path)) return { json: W.attendanceAnswer(WEEK) };
  if (r.method === "GET" && r.path === "/auth/org/schedule") return { json: [] };
  return null;
};
async function frame(browser, name, width, { user = W.OWNER, role = "owner", server, groupName, steps = async () => {} }) {
  const run = await W.mount({ browser }, "schedule", server, { width, user, props: { viewerRole: role, groupName } });
  await run.page.waitForSelector('[data-testid="schedule-card"], [data-testid="lessons-start-line"]');
  await sleep(300);
  await steps(run.page);
  await sleep(500);
  await run.page.screenshot({ path: path.join(out, `${name}-${width}.png`) });
  await run.page.close();
}
const answerBtn = (p) => p.locator('[data-testid="lessons-start-answer"]').click().then(() => p.locator('[data-testid="lessons-start-yes"]').waitFor());
(async () => {
  const root = path.join(__dirname, "..", "..");
  const css = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "algo-css-")), "tw.css");
  execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "pipe" });
  process.env.DOM_CSS = css;
  const browser = await launch();
  for (const width of [1280, 375]) {
    for (const [suffix, groupName] of [["", "Математика 7А"], ["L", LONG]]) {
      const n = (x) => `${x}${suffix}`;
      await frame(browser, n("B1n"), width, { user: W.ADMIN_NO_MONEY, role: "admin", groupName, server: host(W.startAnswer({ canEdit: false, question: { cardText: "По расписанию группа начинает 15.01, а 12 учеников платят раньше. Занималась ли она до 15.01, укажет владелец", askText: null, suggested: null } })) });
      await frame(browser, n("A2n"), width, { groupName, server: host(W.startAnswer(), (r) => ({ json: W.probeAnswer({ date: r.body.date === "2027-01-14" ? "2027-01-15" : r.body.date, limitText: r.body.date === "2027-01-14" ? "14.01 урока нет, ближайший — 15.01" : null, money: [], datesText: null }) }), null),
        steps: async (p) => { await answerBtn(p); await p.locator('[data-testid="lessons-start-yes"]').click(); await p.waitForFunction(() => !document.querySelector('[data-testid="lessons-start-save"]').disabled); await p.fill("#lessons-start-date", "14.01.2027"); await p.keyboard.press("Tab"); await p.waitForSelector('[data-testid="lessons-start-limit"]'); } });
      await frame(browser, n("A7n"), width, { groupName, server: host(W.answered(), (r) => ({ json: W.probeAnswer({ date: "2027-01-11", limitText: "09.01 урока нет, ближайший — 11.01", money: [], datesText: null }) })),
        steps: async (p) => { await p.locator('[data-testid="lessons-start-edit"]').click(); await p.fill("#lessons-start-date", "09.01.2027"); await p.keyboard.press("Tab"); await p.waitForSelector('[data-testid="lessons-start-limit"]'); } });
      let reads = 0;
      await frame(browser, n("CHANGED"), width, { groupName, server: (r) => { if (W.isRead(r)) { reads += 1; return { json: reads === 1 ? W.startAnswer() : W.startAnswer({ date: "2027-01-13", lineText: "Уроки считаются с 13.01.2027", question: { ...W.QUESTION, cardText: "По расписанию группа начинает 13.01, а 12 учеников платят раньше. Занималась ли она до 13.01?", askText: "Группа занималась до 13.01?" } }) }; } if (W.isProbe(r)) return W.conflict("LESSONS_START_CHANGED", "Начало занятий уже изменили. Показали новое начало"); return host(W.startAnswer())(r); },
        steps: async (p) => { await answerBtn(p); await p.locator('[data-testid="lessons-start-yes"]').click(); await p.waitForSelector('[data-testid="lessons-start-changed"]'); await sleep(600); } });
    }
  }
  await browser.close();
  console.log("done");
})().catch((e) => { console.error(e); process.exit(1); });
