// PAYROLL-MONTH B1: `node tests/dom/payroll-basis-shots.cjs <out dir>` - the PNGs of the screens of the package on the SERVER'S OWN answers (tests/fixtures/payrollBasis), 1280 / 1024 / 375, ordinary and long
// names, one world (Thursday 26.11.2026, no shift of dates).  Every shot is checked: no sideways scroll, nothing leaves its box, no console error; the suspicious ones are printed at the end
// (run with TMPDIR in `artifacts/money1-stage/.cache`).  The long names replace the names in a COPY of the real answer (the rest is the server's).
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
const { launch, openPage } = require("../helpers/dom-page.cjs");
const { layoutProbe } = require("../helpers/layout-probe.cjs");
const { answer, payrollServer, WORLD_DAY } = require("../helpers/payroll-basis-answers.cjs");

const OWNER = { role: "owner", org_role: "owner" };
const TEACHER = { role: "teacher", org_role: "teacher" };
const NOISE = /Failed to load resource: the server responded with a status of 40[49]/;
const suspicious = [];
const LONG_TEACHER = ["Эргашев-Муртазаев", "Камолиддин Абдурахмонович"];
const LONG_STUDENT = "Абдурахмонова-Хушбахтова Мадинабону";
const heightOf = (w) => (w === 375 ? 812 : 900);

async function check(page, errors, label, selector = "body") {
  const probe = await page.evaluate(layoutProbe, selector);
  const pageScroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (probe.bad.length || probe.scroll > 0 || pageScroll > 0 || errors.filter((t) => !NOISE.test(t)).length) suspicious.push(`${label}: ${pageScroll > 0 ? `page scroll ${pageScroll} ` : ""}${probe.bad.slice(0, 3).join(" | ")} ${errors.filter((t) => !NOISE.test(t)).join(" | ")}`);
}

/** The server with the names of a COPY of the real answers made long (only `long`). */
function named(state, long) {
  const server = payrollServer(state);
  if (!long) return server;
  const renameTeacher = (item) => { if (item && "teacher_name" in item) { item.teacher_first_name = LONG_TEACHER[1]; item.teacher_last_name = LONG_TEACHER[0]; item.teacher_name = `${LONG_TEACHER[1]} ${LONG_TEACHER[0]}`; } };
  return (request) => {
    const result = server(request);
    if (!result || !result.json) return result;
    const json = JSON.parse(JSON.stringify(result.json));
    for (const item of Array.isArray(json) ? json : [json]) {
      renameTeacher(item);
      for (const teacher of item.teachers || []) renameTeacher(teacher);
      for (const sheet of item.sheets || []) { renameTeacher(sheet); (sheet.lines || []).slice(0, 2).forEach((line, i) => { line.student_name = `${LONG_STUDENT} ${i + 1}`; }); }
      (item.lines || []).slice(0, 2).forEach((line, i) => { line.student_name = `${LONG_STUDENT} ${i + 1}`; });
    }
    return { ...result, json: Array.isArray(result.json) ? json : json[0] === undefined ? json : json };
  };
}

(async () => {
  const browser = await launch();
  for (const width of [1280, 1024, 375]) {
    const size = { width, height: heightOf(width) };
    const shot = async (page, name) => { await page.waitForTimeout(450); await page.screenshot({ path: path.join(out, `${name}-${width}.png`), fullPage: true }); };
    const open = async (state, mount, who, props, { long = false } = {}) => {
      const run = await openPage(browser, "payroll-basis.entry.tsx", named(state, long), { ...size, today: WORLD_DAY });
      await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), [mount, who, props]);
      return run;
    };

    // Э1: the step (nothing chosen; one chosen)
    {
      const { page, errors } = await open({ mode: "unset" }, "monthPage", OWNER, { search: "month=2026-11" });
      await page.waitForSelector('[data-testid="basis-card-held"]');
      await check(page, errors, `Э1 step ${width}`);
      await shot(page, "E1-step-nothing-chosen");
      await page.getByRole("radio", { name: /^За все проведённые уроки/ }).check();
      await check(page, errors, `Э1 step chosen ${width}`);
      await shot(page, "E1-step-chosen");
      await page.close();
    }
    // Э2: «Моя зарплата» of a teacher, no basis
    {
      const { page, errors } = await open({ mode: "unset" }, "myPayroll", TEACHER, { search: "" });
      await page.waitForSelector('[data-testid="my-payroll-not-configured"]');
      await check(page, errors, `Э2 teacher ${width}`);
      await shot(page, "E2-teacher-not-configured");
      await page.close();
    }
    // Э3: the setting (paid / waiting change / unset), the window of each kind
    for (const [tag, state] of [["paid", { mode: "paid" }], ["pending", { mode: "paid", basisFile: "change/basis_pending" }], ["held-since", { mode: "held", basisFile: "change/basis_after_change" }], ["unset", { mode: "unset" }]]) {
      const { page, errors } = await open(state, "settings", OWNER, { search: "section=payroll" });
      await page.waitForSelector('[data-testid="basis-setting"]');
      await page.waitForSelector("#payroll-divisor");
      await check(page, errors, `Э3 setting ${tag} ${width}`, '[data-testid="basis-setting"]');
      await shot(page, `E3-setting-${tag}`);
      if (tag === "paid" || tag === "unset") {
        await page.click('[data-testid="basis-change"]');
        await page.getByRole("dialog").waitFor();
        await page.waitForTimeout(300);
        await check(page, errors, `Э3 window ${tag} ${width}`, '[role="dialog"]');
        await shot(page, `E3-window-${tag}-start`);
        await page.getByRole("radio", { name: tag === "paid" ? /^За все проведённые уроки/ : /^За оплаченные уроки/ }).check();
        await shot(page, `E3-window-${tag}-chosen`);
      }
      if (tag === "pending") {          // the window over a waiting change: the value in force chosen = «Оставить как сейчас», no «Начнёт действовать…»
        await page.click('[data-testid="basis-change"]');
        await page.getByRole("dialog").waitFor();
        await page.getByRole("radio", { name: /^За оплаченные уроки/ }).check();
        await page.waitForTimeout(300);
        await check(page, errors, `Э3 window keep ${width}`, '[role="dialog"]');
        await shot(page, "E3-window-pending-keep");
      }
      await page.close();
    }
    // Э3 (pack 2): a STALE write (409 PAYROLL_BASIS_CHANGED, the real answer): the window stays, the server's sentence, the new state
    {
      const state = { mode: "paid", basisFile: "unset/first_choice_corrected", putRefused: "change/put_stale_immediate_409" };
      const { page, errors } = await open(state, "settings", OWNER, { search: "section=payroll" });
      await page.waitForSelector('[data-testid="basis-setting"]');
      await page.click('[data-testid="basis-change"]');
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      await dialog.getByRole("radio", { name: /^За все проведённые уроки/ }).check();
      await dialog.getByRole("button", { name: "Изменить", exact: true }).click();
      await dialog.locator('[data-testid="basis-window-error"]').waitFor();
      await page.waitForTimeout(300);
      await check(page, errors, `Э3 window stale ${width}`, '[role="dialog"]');
      await shot(page, "E3-window-stale");
      await page.close();
    }
    // Э1 (pack 2): the step when another owner has chosen already (409 PAYROLL_BASIS_CHANGED)
    {
      const { page, errors } = await open({ mode: "unset", putRefused: "unset/put_step_already_chosen_409" }, "monthPage", OWNER, { search: "month=2026-11" });
      await page.waitForSelector('[data-testid="basis-card-held"]');
      await page.getByRole("radio", { name: "За оплаченные уроки", exact: true }).check();
      await page.getByRole("button", { name: "Продолжить" }).click();
      await page.waitForSelector('[data-testid="basis-step-error"]');
      await check(page, errors, `Э1 step already chosen ${width}`);
      await shot(page, "E1-step-already-chosen");
      await page.close();
    }
    // Э4: the month list and the preview and the saved sheet on `held` (and `paid` for the contrast), ordinary and long names
    for (const [mode, tag, long] of [["held", "ordinary", false], ["held", "long", true], ["paid", "ordinary", false]]) {
      const state = { mode };
      const { page, errors } = await open(state, "monthPage", OWNER, { search: "month=2026-11" }, { long });
      await page.waitForSelector('[data-testid="month-list"]');
      await check(page, errors, `Э4 list ${mode} ${tag} ${width}`);
      await shot(page, `E4-list-${mode}-${tag}`);
      await page.getByRole("button", { name: "Рассчитать всех" }).click();
      await page.waitForSelector('section[aria-label="Предпросмотр расчёта"] table');
      await page.waitForTimeout(300);
      await check(page, errors, `Э4 preview ${mode} ${tag} ${width}`, 'section[aria-label="Предпросмотр расчёта"]');
      await shot(page, `E4-preview-${mode}-${tag}`);
      if (tag === "ordinary") {
        await page.getByRole("button", { name: "По датам" }).first().click();
        await page.waitForTimeout(300);
        await shot(page, `E4-preview-${mode}-dates`);
      }
      await page.close();
    }
    for (const [mode, long] of [["held", false], ["held", true], ["paid", false]]) {
      const state = { mode, sheetSaved: true };
      const { page, errors } = await open(state, "sheetPage", OWNER, { search: "", sheetId: answer(`${mode}/sheet_get`).id }, { long });
      await page.waitForSelector('[data-testid="payroll-total"]');
      await page.waitForTimeout(400);
      await check(page, errors, `Э4 sheet ${mode} ${long ? "long" : "ordinary"} ${width}`, "main");
      await shot(page, `E4-sheet-${mode}-${long ? "long" : "ordinary"}`);
      await page.close();
    }
    // Э5: «Моя зарплата» in both modes
    for (const mode of ["held", "paid"]) {
      const { page, errors } = await open({ mode }, "myPayroll", TEACHER, { search: "" });
      await page.waitForSelector('[data-testid="my-month-card"]');
      await check(page, errors, `Э5 teacher ${mode} ${width}`);
      await shot(page, `E5-my-payroll-${mode}`);
      await page.close();
    }
  }
  await browser.close();
  console.log(suspicious.length ? `SUSPICIOUS (${suspicious.length}):\n${suspicious.join("\n")}` : "no suspicious shots");
})().catch((error) => { console.error(error); process.exit(1); });
