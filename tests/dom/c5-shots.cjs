// UZ-С5: `DOM_LANG=ru|uz TMPDIR=<cache> node tests/dom/c5-shots.cjs <out dir>` - the frames of the two money windows and of the empty month of «Поступления» on the REAL answers of the server
// (tests/fixtures/uz-c5/*.<lang>.json, written by tests/test_uz_c5_pg.py with C5_DUMP), in the Russian or the Uzbek build of the screens (the real dictionary), 1280 and 375, ordinary and long names.
// Every frame is checked: no sideways scroll, nothing leaves its box, no console error; the suspicious ones are printed at the end.  Headless Chromium, no window.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const root = path.join(__dirname, "..", "..");
const lang = process.env.DOM_LANG === "uz" ? "uz" : "ru";
const out = path.join(process.argv[2], lang);
fs.mkdirSync(out, { recursive: true });
const css = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "algo-css-")), "tw.css");
execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "pipe" });
process.env.DOM_CSS = css;
const { launch, openPage } = require("../helpers/dom-page.cjs");
const { layoutProbe } = require("../helpers/layout-probe.cjs");
const E = require("../helpers/enrol-v2.cjs");

const sample = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, "..", "fixtures", "uz-c5", `${name}.${lang}.json`), "utf8"));
const LONG = ["Абдурахманова-Нурматова Мафтуна Шухратовна", "Эргашев-Муртазаев Камолиддин Шухратович (мл.)"];
const suspicious = [];
const shots = [];

async function check(page, errors, label, selector = "body") {
  const probe = await page.evaluate(layoutProbe, selector);
  const pageScroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (probe.bad.length || probe.scroll > 0 || pageScroll > 0 || errors.filter((t) => !/404|Failed to load resource/.test(t)).length) suspicious.push(`${label}: ${pageScroll > 0 ? `page scroll ${pageScroll}; ` : ""}${probe.bad.slice(0, 3).join(" | ")}${errors.length ? ` | ${errors[0].slice(0, 120)}` : ""}`);
}
const snap = async (page, errors, name, width, selector) => {
  await page.waitForTimeout(250);
  await check(page, errors, `${lang} ${name} ${width}`, selector);
  const file = path.join(out, `${name}-${width}.png`);
  await page.screenshot({ path: file });
  shots.push(file);
};

// ── the window of the consent to a debt (the real flow «Сбросить решение»)
async function debt(browser, name, block, width, long) {
  const shown = long ? { ...block, lines: block.lines.map((line, i) => ({ ...line, name: LONG[i % 2] })) } : block;
  const run = await openPage(browser, "c5.entry.tsx", (r) => (r.method === "POST" && /\/attendance\/excuses\/e1\/reset$/.test(r.path) ? { json: { issued: shown } } : null), { width, height: width === 375 ? 812 : 900, today: "2026-11-13" });
  await run.page.evaluate(() => window.mountDebt());
  await run.page.waitForSelector('[data-testid="issued-debt"]');
  if (shown.students > 1) await run.page.locator('[data-testid="issued-debt-students"] summary').click();
  await snap(run.page, run.errors, `debt-${name}${long ? "-long" : ""}`, width, '[role="dialog"]');
  await run.page.close();
}

// ── the window «Зачислить» (the drawer of the group): the answers of the server are the real ones (the sums, the words, the captions, the sentence of the day), the rest of the world is the mock-up's
const OLD_DAY = "2026-10-21";
function enrolServer(real, long) {
  const base = E.server({ today: OLD_DAY, people: long ? E.LONG_PEOPLE : E.PEOPLE });
  const isDry = (r) => /dry_run=true/.test(r.query ?? "");
  const billingFor = (body) => (real.byDay && real.byDay[body?.pay_from]) || real.single;
  return (r) => {
    if (r.method === "GET" && /\/pay-from-default$/.test(r.path)) return { json: sample("pay_from_default_21") };
    const answer = base(r);
    if (r.method !== "POST" || !isDry(r) || !answer || !answer.json) return answer;
    if (/\/students\/bulk$/.test(r.path)) {
      const ids = r.body?.student_ids ?? [];
      if (real.bulk) return { json: { ...answer.json, students: ids.slice(0, real.bulk.students.length).map((id, i) => ({ ...answer.json.students.find((x) => x.student_id === id), student_id: id, billing: real.bulk.students[i].billing })), immediate_total: real.bulk.immediate_total } };
      if (real.single) return { json: { ...answer.json, students: answer.json.students.map((x) => ({ ...x, billing: billingFor(r.body) })), immediate_total: null } };
    }
    if (/\/students\/(?!bulk)[^/]+$/.test(r.path) && real.single) return { json: { ...answer.json, billing: billingFor(r.body) } };
    return answer;
  };
}
async function enrol(browser, name, names, real, width, long, typedDay = null) {
  const run = await openPage(browser, "enrol-v2.entry.tsx", enrolServer(real, long), { width, height: width === 375 ? 812 : 900, today: OLD_DAY });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["drawer", E.OWNER, { groupName: "М11 БС", groupPrice: { amount: 450000, valid_from: "2026-09-01" } }]);
  await run.page.waitForSelector('[data-testid="enrol-list"] label, [data-testid="enrol-list"] p');
  await E.pick(run.page, ...names.map((n) => (long && n === "Каримов" ? "Новоиспечённый" : n)));
  await E.settled(run.page);
  if (typedDay) {          // the person opens «Изменить» and types the day, as in the frame 3 of the mock-up
    await run.page.click('[data-testid="enrol-terms-toggle"]');
    const field = run.page.locator('[data-testid="enrol-terms-edit"] input').first();
    await field.fill(typedDay);
    await field.press("Tab");
    await run.page.waitForTimeout(900);
    await E.settled(run.page);
  }
  await snap(run.page, run.errors, `enrol-${name}${long ? "-long" : ""}`, width, undefined);
  await run.page.close();
}

// ── an empty month of «Поступления»
async function income(browser, width) {
  const answers = { overview: sample("income_overview_year"), journal: sample("income_journal_empty") };
  const run = await openPage(browser, "money2-fix9.entry.tsx", (r) => {
    if (r.method === "GET" && /\/payments\/income$/.test(r.path)) return { json: answers.overview };
    if (r.method === "GET" && /\/payments\/journal$/.test(r.path)) return { json: answers.journal };
    return null;
  }, { width, height: width === 375 ? 812 : 900, today: "2026-12-15" });
  await run.page.evaluate(() => window.mount("income", { role: "owner", org_role: "owner" }));
  await run.page.waitForSelector('[data-testid="income-bar"]');
  await run.page.locator('[data-testid="income-bar"][data-bucket="2026-09"]').click();
  await run.page.waitForTimeout(600);
  await snap(run.page, run.errors, "income-empty-month", width, undefined);
  const said = await run.page.evaluate(() => document.body.innerText.split("\n").filter((l) => /оплат|toʻlov/i.test(l)).slice(0, 12));
  fs.writeFileSync(path.join(out, `income-empty-month-${width}.txt`), said.join("\n") + "\n");
  await run.page.close();
}

(async () => {
  const browser = await launch();
  const one = sample("issued_today"), pause = sample("issued_pause"), two = sample("issued_two"), transfer = sample("issued_transfer");
  for (const width of [1280, 375]) {
    for (const long of [false, true]) {
      await debt(browser, "one", one, width, long);
      await debt(browser, "pause", pause, width, long);
      await debt(browser, "two", two, width, long);
      await debt(browser, "transfer", transfer, width, long);
    }
    const single21 = sample("immediate_single_21"), single07 = sample("immediate_single_07"), lines2 = sample("immediate_two_lines"), twoStudents = sample("immediate_two_students");
    for (const long of [false, true]) {
      await enrol(browser, "one", ["Каримов"], { single: single21 }, width, long);
      await enrol(browser, "one-debt", ["Каримов"], { single: single21, byDay: { "2026-10-07": single07 } }, width, long, "07.10.2026");
      await enrol(browser, "two-terms", ["Каримов", "Юсупова"], { bulk: twoStudents }, width, long);
      await enrol(browser, "debt-and-due", ["Каримов"], { single: single21, byDay: { "2026-09-20": lines2 } }, width, long, "20.09.2026");
    }
    await income(browser, width);
  }
  await browser.close();
  fs.rmSync(path.dirname(css), { recursive: true, force: true });
  fs.writeFileSync(path.join(out, "SUSPICIOUS.txt"), suspicious.join("\n") + "\n");
  console.log(`${lang}: ${shots.length} frames, suspicious ${suspicious.length}`);
  for (const line of suspicious) console.log("SUSPECT", line);
})().catch((e) => { console.error(e); process.exit(1); });
