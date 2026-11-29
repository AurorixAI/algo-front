// LESSON-TAILS-2: `TMPDIR=<dir in artifacts/money1-stage/.cache> node tests/dom/lesson-tails2-shots.cjs <out dir>` - the PNGs of the screens of the package, 1280 and 375, ordinary and long names.
// Every shot is checked: no sideways scroll of the page, nothing leaves its box, no console error; the suspicious ones are printed at the end.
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
const { OWNER_EFFECTS } = require("../helpers/dom-answers.cjs");
const { answer } = require("../helpers/lesson-rules-answers.cjs");

const suspicious = [];
const heightOf = (w) => (w === 375 ? 812 : 900);
const NAMES = ["Иванов Иван", "Петрова Мария", "Сидоров Пётр"];
const LONG_NAMES = ["Эргашев-Муртазаев Камолиддин Шухратович (мл.)", "Абдурахмонова-Нурматова Дилрабо Шерзодовна", "Хасанов-Тураев Акмалжон Бахтиёрович (ст.)"];
const LONG_GROUP = "Индивидуальный курс подготовки к олимпиаде по математике для учеников седьмых и восьмых классов";
// the REAL shape of the answer of `lessons/restore` (`lesson_cancel.py`): `moneyEffects.students` is empty, `text` is `deduction_text`, `deductions` is a row per student with a recalculation (monthly payment)
const DEDUCTION_TEXT = "Ученикам снимем перерасчёт за этот урок: всего 45 000 сум (3 ученика); урок снова ждёт отметки — в зарплату преподавателя он войдёт, когда его проведут";
const restore = (names) => (r) => (r.path === "/auth/org/groups/g1/lessons/restore"
  ? { json: { ok: true, restored: false, dryRun: true, returnedToReview: true, moneyEffects: { students: [], payroll: [], text: DEDUCTION_TEXT, dryRun: true }, deductions: names.map((name, i) => ({ studentId: `s${i + 1}`, name, amount: 15000 })) } }
  : null);
const restoreNone = (r) => (r.path === "/auth/org/groups/g1/lessons/restore" ? { json: { ok: true, restored: false, dryRun: true, moneyEffects: { students: [], payroll: [], text: "", dryRun: true }, deductions: [] } } : null);
async function check(page, errors, label, selector = "body") {
  const probe = await page.evaluate(layoutProbe, selector);
  const pageScroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (probe.bad.length || pageScroll > 0 || errors.filter((t) => !/404|Failed to load resource|409|422|500/.test(t)).length) suspicious.push(`${label}: ${pageScroll > 0 ? `page scroll ${pageScroll} ` : ""}${JSON.stringify(probe.bad).slice(0, 300)}`);
}

// the journal of the menu of the column
const NOW = new Date("2026-11-06T09:00:00+05:00");
const STUDENT = { id: "st1", first_name: "Иван", last_name: "Иванов", full_name: "Иванов Иван", class_level: 7, status: "active", group_id: "g1", current_group_id: "g1", groups_count: 1 };
const lesson = (id, date, startTime, endTime) => ({ id, instanceKey: `${date}_${id}`, date, startTime, endTime, status: "cancelled" });
const J_LESSONS = [lesson("a", "2026-11-05", "10:00", "11:00"), lesson("b", "2026-11-06", "08:00", "09:00")];
const attendance = (kind) => ({ groupId: "g1", month: "2026-11", lessons: J_LESSONS, records: {}, statuses: Object.fromEntries(J_LESSONS.map((l) => [l.instanceKey, "cancelled"])),
  cancellationKinds: Object.fromEntries(J_LESSONS.map((l) => [l.instanceKey, kind])), cancellationReasons: {}, versions: {}, excuses: {}, corrections: {}, lessonTeachers: {}, rosterStudentIds: {} });

// the schedule of the teacher
const DAY = "2026-11-25";
const world = answer("teacher_dashboard_waiting_cancellation");
const lessonOf = (n, over = {}) => ({ ...world.todayLessons[0], id: `lesson-${n}`, startTime: `${14 + n}:00`, endTime: `${14 + n}:45`, occurrenceDate: DAY, dayOfWeek: 3, teacherId: "u1",
  substitutionRequest: null, substitutionOutcome: null, waiting: false, reportedBy: null, canWithdraw: null, ...over });
const weekIsMon = (r) => /date_from=2026-11-23/.test(r.query);
const scheduleServer = (lessons, week, statuses = {}) => (r) => {
  if (r.path === "/auth/org/groups") return { json: world.groups };
  if (r.path === "/auth/org/schedule") return { json: [] };
  if (r.path === "/auth/org/schedule/occurrences") return weekIsMon(r) ? week(r) : { json: lessons };
  if (r.path === "/auth/org/attendance/open-actions") return { json: [] };
  if (/\/auth\/org\/groups\/[^/]+\/attendance$/.test(r.path)) return { json: { records: {}, statuses, versions: {}, rosterStudentIds: {} } };
  if (r.path === "/exams/live-summary") return { json: [] };
  return null;
};

(async () => {
  const browser = await launch();
  for (const width of [1280, 375]) {
    const size = { width, height: heightOf(width) };
    const shot = async (page, name, full = true) => { await page.waitForTimeout(450); await page.screenshot({ path: path.join(out, `TAILS2-${name}-${width}.png`), fullPage: full }); };
    // Э1: the window and the panel of the lesson - 3 students (ordinary / long names), 0 rows
    for (const [tag, names] of [["ordinary", NAMES], ["long", LONG_NAMES]]) {
      {
        const { page, errors } = await openPage(browser, "money.entry.tsx", restore(names), size);
        await page.evaluate(() => window.mount("review"));
        await page.waitForSelector('[data-testid="return-review-deductions"]');
        await check(page, errors, `Э1 window ${tag} ${width}`);
        await shot(page, `E1-return-review-3-${tag}`);
        await page.close();
      }
      {
        const { page, errors } = await openPage(browser, "money.entry.tsx", restore(names), size);
        await page.evaluate(() => window.mount("sheet"));
        await page.click('[data-testid="sheet-restore"]');
        await page.fill("#sheet-reason", "центр работает, выходной отменили");
        await page.waitForSelector('[data-testid="return-review-deductions"]');
        await check(page, errors, `Э1 panel ${tag} ${width}`);
        await shot(page, `E1-panel-3-${tag}`);
        await page.close();
      }
    }
    {
      const { page, errors } = await openPage(browser, "money.entry.tsx", restoreNone, size);
      await page.evaluate(() => window.mount("review"));
      await page.waitForSelector('[data-testid="money-effects-none"]');
      await check(page, errors, `Э1 window none ${width}`);
      await shot(page, "E1-return-review-0");
      await page.close();
    }
    {
      const pay = (r) => (r.path === "/auth/org/groups/g1/lessons/restore" ? { json: { ok: true, restored: false, dryRun: true, moneyEffects: { ...OWNER_EFFECTS, students: [], text: DEDUCTION_TEXT }, deductions: [{ studentId: "st1", name: "Иванов Иван", amount: 15000 }, { studentId: "st2", name: "Петрова Мария", amount: 15000 }] } } : null);
      const { page, errors } = await openPage(browser, "money.entry.tsx", pay, size);
      await page.evaluate(() => window.mount("review"));
      await page.waitForSelector('[data-testid="return-review-deductions"]');
      await check(page, errors, `Э1 window with pay ${width}`);
      await shot(page, "E1-return-review-1-with-pay");
      await page.close();
    }
    // Э2: the menu of the column (holiday / centre)
    for (const kind of ["holiday", "centre"]) {
      const { page, errors } = await openPage(browser, "money.entry.tsx", (r) => (r.method === "GET" && /\/auth\/org\/groups\/g1\/attendance$/.test(r.path) ? { json: attendance(kind) } : null), size);
      await page.clock.setFixedTime(NOW);
      await page.evaluate(([who, props]) => window.mount("journal", who, props), [{ role: "owner", org_role: "owner" }, { students: [STUDENT], month: "2026-11" }]);
      await page.waitForSelector('button[aria-label="Действия с уроком 05.11.2026"]');
      await page.locator('button[aria-label="Действия с уроком 05.11.2026"]').first().click();
      await page.waitForSelector('[role="menuitem"]');
      await check(page, errors, `Э2 menu ${kind} ${width}`, '[role="menu"]');
      await shot(page, `E2-column-menu-${kind}`, false);
      await page.close();
    }
    // Э3 / ЭФ6-ЭФ8: the schedule with a week that is NOT here (failed - ONE banner; awaited - «Загружаем…»); the window of the plan of the week
    {
      const lessons = [1, 2, 3].map((n) => lessonOf(n));
      const failed = scheduleServer(lessons, () => ({ status: 500, json: { detail: "boom" } }));
      const { page, errors } = await openPage(browser, "lesson-tails.entry.tsx", failed, { ...size, today: DAY });
      await page.evaluate(() => window.mount("schedule", { id: "u1", role: "teacher", org_role: "teacher" }));
      await page.waitForSelector("text=Посещаемость сегодня");
      await page.waitForSelector('text="Неделя не загружена"');
      await check(page, errors, `Э3 tile ${width}`);
      await shot(page, "E3-week-not-loaded-tile", false);
      await page.locator('button[aria-label="Открыть подробный план недели"]').click();
      await page.waitForSelector('[data-testid="week-plan-unknown"]');
      await check(page, errors, `Э3 window ${width}`, '[role="dialog"]');
      await shot(page, "E3-week-not-loaded-window", false);
      await page.locator('[role="dialog"]').getByRole("button", { name: /Закрыть|Отмена/ }).last().click();
      await page.waitForSelector('[role="dialog"]', { state: "detached" });
      await page.locator("button", { hasText: "На неделю" }).first().click();
      await page.waitForSelector('button:has-text("Добавить в расписание")');
      await check(page, errors, `Э3 grid ${width}`);
      await shot(page, "E3-week-not-loaded-grid", true);
      await page.close();
    }
    {
      let release; const hold = new Promise((resolve) => { release = resolve; });
      const awaited = scheduleServer([1, 2, 3].map((n) => lessonOf(n)), () => hold.then(() => ({ json: [] })));
      const { page, errors } = await openPage(browser, "lesson-tails.entry.tsx", awaited, { ...size, today: DAY });
      await page.evaluate(() => window.mount("schedule", { id: "u1", role: "teacher", org_role: "teacher" }));
      await page.waitForSelector("text=Посещаемость сегодня");
      await page.locator("button", { hasText: "На неделю" }).first().click();
      await page.waitForSelector('[data-testid="week-grid-loading"]');
      await check(page, errors, `Э3 awaited grid ${width}`);
      await shot(page, "E3-week-awaited-grid", true);
      release();
      await page.close();
    }
    // Э4 / ЭФ9 / ЭФ14: the plan of the week - 0 of his own, 3 led by a substitute, 2 cancelled (one of them WITH a substitute); ordinary and long names of the groups in the window
    for (const [tag, group] of [["ordinary", null], ["long", LONG_GROUP]]) {
      const led = [1, 2, 3].map((n) => lessonOf(n, { replacedBy: { id: "s1", name: "Каримов Н." }, ...(group ? { groupName: group } : {}) }));
      const cancelled = [lessonOf(4, group ? { groupName: group } : {}), lessonOf(5, { replacedBy: { id: "s1", name: "Каримов Н." }, ...(group ? { groupName: group } : {}) })];
      const all = [...led, ...cancelled];
      const statuses = Object.fromEntries(cancelled.map((l) => [`${DAY}_${l.id}`, "cancelled"]));
      const { page, errors } = await openPage(browser, "lesson-tails.entry.tsx", scheduleServer(all, () => ({ json: all }), statuses), { ...size, today: DAY });
      await page.evaluate(() => window.mount("schedule", { id: "u1", role: "teacher", org_role: "teacher" }));
      await page.waitForSelector("text=Посещаемость сегодня");
      await page.waitForSelector("text=/Ведёт замена: 3 · отменено или перенесено: 2/");
      await check(page, errors, `Э4 tile ${tag} ${width}`);
      await shot(page, `E4-plan-mixed-tile-${tag}`, false);
      await page.locator('button[aria-label="Открыть подробный план недели"]').click();
      await page.waitForSelector('[data-testid="week-plan-row"]');
      await check(page, errors, `Э4 window ${tag} ${width}`, '[role="dialog"]');
      await shot(page, `E4-plan-mixed-window-${tag}`, false);
      await page.close();
    }
    // ЭФ9: a week of everything - the tiles (planned, held, cancelled, moved, led) add up to the rows
    {
      const who = { id: "s1", name: "Каримов Н." };
      const all = [lessonOf(1, { groupName: "Математика 7-А" }), lessonOf(2, { groupName: "Физика 8-Б" }), lessonOf(3), lessonOf(4, { replacedBy: who }), lessonOf(5, { replacedBy: who }), lessonOf(6, { replacedBy: who }),
        lessonOf(7, { substitutionOutcome: { kind: "rescheduled", movedTo: { date: "2026-11-27", startTime: "10:00" } } })];
      const statuses = { ...Object.fromEntries([all[2], all[3]].map((l) => [`${DAY}_${l.id}`, "cancelled"])), [`${DAY}_${all[0].id}`]: "completed", [`${DAY}_${all[6].id}`]: "cancelled" };
      const { page, errors } = await openPage(browser, "lesson-tails.entry.tsx", scheduleServer(all, () => ({ json: all }), statuses), { ...size, today: DAY });
      await page.evaluate(() => window.mount("schedule", { id: "u1", role: "teacher", org_role: "teacher" }));
      await page.waitForSelector("text=Посещаемость сегодня");
      await page.waitForSelector("text=/\\d+\\s*урок/");
      await page.locator('button[aria-label="Открыть подробный план недели"]').click();
      await page.waitForSelector('[data-testid="week-plan-row"]');
      await check(page, errors, `ЭФ9 window sum ${width}`, '[role="dialog"]');
      await shot(page, "E4-plan-sum-window", false);
      await page.close();
    }
    // Э2Ф2: the window of the plan with a lesson HELD by the substitute («Провела замена», grey) next to his own held and planned ones
    {
      const who = { id: "s1", name: "Каримов Н." };
      const all = [lessonOf(1, { groupName: "Математика 7-А" }), lessonOf(2, { groupName: "Физика 8-Б" }), lessonOf(3, { replacedBy: who }), lessonOf(4, { replacedBy: who })];
      const statuses = { [`${DAY}_${all[0].id}`]: "completed", [`${DAY}_${all[2].id}`]: "completed" };
      const { page, errors } = await openPage(browser, "lesson-tails.entry.tsx", scheduleServer(all, () => ({ json: all }), statuses), { ...size, today: DAY });
      await page.evaluate(() => window.mount("schedule", { id: "u1", role: "teacher", org_role: "teacher" }));
      await page.waitForSelector("text=Посещаемость сегодня");
      await page.waitForSelector("text=/\\d+\\s*урок/");
      await page.locator('button[aria-label="Открыть подробный план недели"]').click();
      await page.waitForSelector('[data-testid="week-plan-row"]');
      await check(page, errors, `Э2Ф2 window ${width}`, '[role="dialog"]');
      await shot(page, "E2F2-plan-held-by-substitute-window", false);
      await page.close();
    }
    // Э2Ф1: «Вернуть урок» of a lesson cancelled «по вине центра» - the administrator WITHOUT the money right (the empty block of the server) and the owner
    for (const [tag, who] of [["admin-no-money", { role: "admin", org_role: "admin", payments_access: false }], ["owner", { role: "owner", org_role: "owner" }]]) {
      const server = (r) => (r.path === "/auth/org/groups/g1/lessons/restore" ? { json: { ok: true, restored: false, lessonId: "l1", lessonDate: "2026-11-20", previousKind: "centre", examsNote: "x", warnings: [], moneyEffects: { students: [], payroll: [], text: tag === "owner" ? "Перерасчёт учеников за этот урок не изменится; урок снова в расписании" : "", dryRun: true } } } : null);
      const { page, errors } = await openPage(browser, "money.entry.tsx", server, size);
      await page.evaluate((u) => window.mount("sheet", u), who);
      await page.click('[data-testid="sheet-restore"]');
      await page.waitForSelector('[data-testid="restore-note"]');
      await page.waitForTimeout(500);
      await check(page, errors, `Э2Ф1 panel ${tag} ${width}`);
      await shot(page, `E2F1-restore-${tag}`);
      await page.close();
    }
    // Э2Ф3: the panel of a CANCELLED lesson with a substitute (no «Урок ведёт … у него»)
    {
      const l = lessonOf(1, { replacedBy: { id: "s1", name: "Каримов Н." } });
      const base = scheduleServer([l], () => ({ json: [l] }), { [`${DAY}_${l.id}`]: "cancelled" });
      const server = (r) => (/\/auth\/org\/groups\/[^/]+$/.test(r.path) ? { json: { ...world.groups[0], students: [{ id: "st1", first_name: "Иван", last_name: "Иванов", full_name: "Иванов Иван" }] } } : base(r));
      const { page, errors } = await openPage(browser, "lesson-tails.entry.tsx", server, { ...size, today: DAY });
      await page.evaluate(() => window.mount("schedule", { id: "u1", role: "teacher", org_role: "teacher" }));
      await page.waitForSelector("text=Посещаемость сегодня");
      await page.waitForSelector("text=/\\d+\\s*урок/");
      await page.locator("div.cursor-pointer", { hasText: l.groupName }).first().click();
      await page.waitForSelector('[role="dialog"]');
      await page.waitForTimeout(600);
      await check(page, errors, `Э2Ф3 panel ${width}`, '[role="dialog"]');
      await shot(page, "E2F3-panel-cancelled-with-substitute", false);
      await page.close();
    }
    // Э7 / ЭФ11-ЭФ13: the card of the dashboard - the name in two lines, under it ONE row (the chip of the state, then the marks); ordinary and long names; the states: waiting extra, cancelled, led by a substitute, an ordinary one
    for (const [tag, group] of [["ordinary", null], ["long", "Индивидуальный курс подготовки к олимпиаде по математике М23П З Замена"]]) {
      const summary = answer("teacher_dashboard_waiting_cancellation");
      const extra = { ...summary, todayLessons: summary.todayLessons.map((l) => ({ ...l, ...(group ? { groupName: group } : {}), purpose: "extra", purposeLabel: "Дополнительный", substitutionOutcome: { kind: "cancelled" } })) };
      const server = (r) => (/\/teacher\/dashboard\/summary$/.test(r.path) ? { json: extra } : r.path === "/exams/live-summary" ? { json: [] } : null);
      const { page, errors } = await openPage(browser, "lesson-tails.entry.tsx", server, { ...size, today: summary.businessDate });
      await page.evaluate(() => window.mount("dashboard"));
      await page.waitForSelector('[data-testid="cancellation-waiting"]');
      await check(page, errors, `Э7 dashboard ${tag} ${width}`);
      await shot(page, `dash-waiting-extra-${tag}`, true);
      await page.close();
    }
    {
      const summary = answer("teacher_dashboard_waiting_cancellation");
      const base = summary.todayLessons[0];
      const long = "Индивидуальный курс подготовки к олимпиаде по математике М23П З Замена";
      const many = { ...summary, attendanceStates: [], todayLessons: [
        { ...base, id: "a1", groupName: long, startTime: "09:00", endTime: "09:45", purpose: "extra", purposeLabel: "Дополнительный", substitutionOutcome: null, waiting: false, room: "204" },
        { ...base, id: "a2", groupName: "Математика 7-А", startTime: "10:00", endTime: "10:45", substitutionOutcome: null, waiting: false, room: null },
        { ...base, id: "a3", groupName: long, startTime: "11:00", endTime: "11:45", substitutionOutcome: null, waiting: false, replacedBy: { id: "s1", name: "Каримов Н." }, room: null },
        { ...base, id: "a4", groupName: "Физика 8-Б", startTime: "12:00", endTime: "12:45", substitutionOutcome: { kind: "cancelled", movedTo: null }, waiting: false, replacedBy: { id: "s1", name: "Каримов Н." }, room: null },
      ] };
      const server = (r) => (/\/teacher\/dashboard\/summary$/.test(r.path) ? { json: { ...many, attendanceStates: [{ ...summary.attendanceStates[0], lessonId: "a4", cancellationKind: "centre", stateLabel: null }] } } : r.path === "/exams/live-summary" ? { json: [] } : null);
      const { page, errors } = await openPage(browser, "lesson-tails.entry.tsx", server, { ...size, today: summary.businessDate });
      await page.evaluate(() => window.mount("dashboard"));
      await page.waitForSelector("text=Расписание на сегодня");
      await check(page, errors, `ЭФ11 dashboard states ${width}`);
      await page.locator("div.rounded-3xl", { has: page.locator("h2:text('Расписание на сегодня')") }).screenshot({ path: path.join(out, `TAILS2-dash-states-${width}.png`) });
      await page.close();
    }
  }
  await browser.close();
  console.log(suspicious.length ? `SUSPICIOUS (${suspicious.length}):\n${suspicious.join("\n")}` : "no suspicious shot");
})();
