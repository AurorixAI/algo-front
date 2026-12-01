// FRONT-TAILS-2 FIX1 (the tails of the check by Opus, 01.12; LESSONS 215): a failed read is not «пусто» and not a silent loss.  One test per point of tests/../FRONT_TAILS2_FIX1.md.
// The failure is a 500 of the route (nothing waits for the real time); every test has its own `today` (LESSONS 212).
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const { setup, OWNER } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { shot } = require("./helpers/ft2-shot.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { payrollServer, WORLD_DAY } = require("./helpers/payroll-basis-answers.cjs");
const { readReal } = require("./helpers/paytails-part13.cjs");
const { answer: lessonAnswer } = require("./helpers/lesson-rules-answers.cjs");
const F = require("./helpers/money2-fixture.cjs");
const X = require("./helpers/paydue-fixture.cjs");

require.extensions[".ts"] = (mod, filename) => {
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, filename);
};
const root = path.join(__dirname, "..");
const { issuedOf } = require(path.join(root, "src/lib/issued-debt.ts"));
const { returnLessonSubtitle } = require(path.join(root, "src/lib/lesson-return.ts"));

const ctx = setup(test);
const plain = (text) => String(text ?? "").replace(/[\s ]+/g, " ").trim();
const DOWN = { status: 500, json: { detail: "Сервис временно недоступен. Повторите позже." } };
const DOWN_TEXT = "Сервис временно недоступен. Повторите позже.";
const until = async (check, what, ms = 9000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await check()) return; await new Promise((r) => setTimeout(r, 50)); } assert.fail(`waited ${ms} ms: ${what}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bodyText = async (page) => plain(await page.locator("body").innerText());

// ── 1, 2: the dashboard of the owner ─────────────────────────────────────────────────────────────────

const STATS = { total_students: 30, total_groups: 3, total_members: 5, active_diagnostics: 0, completed_diagnostics: 0, new_students: 1 };
const OVERVIEW = { groups: [{ group_id: "g1", name: "Алгебра 7", class_level: 7, student_count: 8, diagnosed_count: 8, avg_theta: 0.8 }, { group_id: "g2", name: "Геометрия 8", class_level: 8, student_count: 6, diagnosed_count: 6, avg_theta: -1.2 }], avg_theta: -0.2 };
/** `state.stats` / `state.overview`: an object or "down"; `state.delay` - ms the stats answer comes late (to see the moment of the retry). */
const dashboardServer = (state) => async (r) => {
  if (r.path === "/auth/org/stats") { if (state.delay) await sleep(state.delay); return state.stats === "down" ? DOWN : { json: state.stats }; }
  if (r.path === "/auth/org/groups-overview") return state.overview === "down" ? DOWN : { json: state.overview };
  if (r.path === "/auth/org/payments/summary") return { json: X.SUMMARY };
  return null;
};
const openDashboard = (state, { width = 1280, today = "2026-11-26" } = {}) =>
  openPage(ctx.browser, "paydue.entry.tsx", dashboardServer(state), { width, height: width === 375 ? 812 : 900, today })
    .then(async (run) => { await run.page.evaluate(() => window.mount("dashboard", { role: "owner", org_role: "owner" }, { moneyAvailable: true })); return run; });
const EMPTY_WORDS = /Нет данных для анализа|Нет групп выше среднего|Нет отстающих|Мало данных для сравнения/;

test("1 dashboard: the overview of the groups failed - the blocks of the leaders and the laggards and the tile of the average level are HIDDEN (no «Нет данных для анализа», no «—»), the bar stays; a successful empty answer keeps the old empty words", async () => {
  const state = { stats: STATS, overview: "down" };
  const { page } = await openDashboard(state, { today: "2026-11-21" });
  await page.waitForSelector('[role="alert"]:has-text("Не удалось загрузить данные по группам")');
  await page.waitForSelector("text=Всего учеников");
  const text = await bodyText(page);
  assert.doesNotMatch(text, EMPTY_WORDS, "no empty words under the bar of a failure");
  assert.equal(await page.getByText("Лидеры успеваемости").count(), 0);
  assert.equal(await page.getByText("Зоны риска").count(), 0);
  assert.equal(await page.getByText("Средний уровень (θ)").count(), 0, "the tile of the average level is not drawn with «—»");
  await page.waitForTimeout(800);   // the cards of the page fade in (framer-motion): the snapshot is taken when they stand
  await shot(page, "fix1-1-dashboard-overview-failed");
  state.overview = { groups: [], avg_theta: null };
  await page.getByRole("button", { name: "Повторить" }).click();
  await until(async () => (await page.locator('[role="alert"]').count()) === 0, "the bar is gone");
  assert.equal(await page.locator("text=Нет данных для анализа").count(), 2, "a successful empty answer: the old words, both blocks");
  assert.equal(await page.getByText("Средний уровень (θ)").count(), 1);
  await page.close();
});

test("1 dashboard (375): the bar over the hidden blocks does not scroll sideways", async () => {
  const { page } = await openDashboard({ stats: STATS, overview: "down" }, { width: 375, today: "2026-11-22" });
  await page.waitForSelector('[role="alert"]:has-text("Не удалось загрузить данные по группам")');
  assert.doesNotMatch(await bodyText(page), EMPTY_WORDS, "no empty words under the bar of a failure (phone)");
  const facts = await page.evaluate(layoutProbe, '[role="alert"]');
  assert.deepEqual([facts.bad, facts.scroll > 0], [[], false]);
  await page.waitForTimeout(800);   // the cards of the page fade in (framer-motion): the snapshot is taken when they stand
  await shot(page, "fix1-1-dashboard-overview-failed-phone", { asIs: true });
  await page.close();
});

test("2 dashboard: the numbers are on the screen and «Повторить» fails again - the numbers STAY, the bar says the failure (not silence), NO full-page spinner over them; the next retry heals", async () => {
  const state = { stats: STATS, overview: "down", delay: 500 };
  const { page } = await openDashboard(state, { today: "2026-11-23" });
  await page.waitForSelector('[role="alert"]:has-text("Не удалось загрузить данные по группам")');
  await page.waitForSelector("text=Всего учеников");
  state.stats = "down";   // the overview comes back, the stats fail
  state.overview = OVERVIEW;
  await page.getByRole("button", { name: "Повторить" }).click();
  await page.waitForTimeout(150);
  assert.equal(await page.getByText("Анализ данных организации").count(), 0, "no spinner of the whole page over the shown numbers");
  assert.equal(await page.getByText("Всего учеников").count() > 0, true, "the numbers stay while the retry runs");
  await page.waitForSelector('[role="alert"]:has-text("Не удалось обновить сводку центра")', { timeout: 9000 });
  assert.equal(await page.locator('[role="alert"]').count(), 1, "one bar: the failed stats (the retry reads both)");
  assert.equal(await page.getByText("Всего учеников").count() > 0, true, "the numbers stay after the failed retry");
  assert.ok((await page.locator('[role="alert"]').allInnerTexts()).some((t) => t.includes(DOWN_TEXT)));
  await page.waitForTimeout(800);   // the cards of the page fade in (framer-motion): the snapshot is taken when they stand
  await shot(page, "fix1-2-dashboard-retry-failed");
  state.stats = STATS;
  await page.getByRole("button", { name: "Повторить" }).click();
  await until(async () => (await page.locator('[role="alert"]').count()) === 0, "the bar is gone");
  await page.close();
});

test("2 dashboard (375): the failed retry over the numbers - no sideways scroll", async () => {
  const state = { stats: STATS, overview: "down" };
  const { page } = await openDashboard(state, { width: 375, today: "2026-11-24" });
  await page.waitForSelector('[role="alert"]:has-text("Не удалось загрузить данные по группам")');
  state.stats = "down";
  await page.getByRole("button", { name: "Повторить" }).click();
  await page.waitForSelector('[role="alert"]:has-text("Не удалось обновить сводку центра")');
  const facts = await page.evaluate(layoutProbe, "body");
  assert.equal(facts.scroll > 0, false);
  await page.waitForTimeout(800);   // the cards of the page fade in (framer-motion): the snapshot is taken when they stand
  await shot(page, "fix1-2-dashboard-retry-failed-phone", { asIs: true });
  await page.close();
});

// ── 3: the payroll of a month, the quiet reload ──────────────────────────────────────────────────────

const KAMOL = "ad32c32c-1e48-50de-bb08-b983a59bf21a";
const CLOSED = { month: "2026-11", items: [{ teacherId: KAMOL, teacherName: "Камол Эргашев", month: "2026-11", state: "closed", closedOn: "2026-11-02", sheetId: "s1", sheetRevision: 3, reopened: null }] };
test("3 payroll month: the quiet reload (a refused calculation re-reads the month) fails on the state of the month - «Месяц закрыт» STAYS in the row and the bar says the failure", async () => {
  const state = { mode: "held" };
  const flags = { down: false };
  const extra = (r) => {
    if (r.method === "GET" && r.path === "/auth/org/payroll-periods") return flags.down ? DOWN : { json: CLOSED };
    if (r.method === "POST" && /\/payroll\/months\/2026-11\/calculate$/.test(r.path)) return { status: 422, json: { detail: { code: "RATE_REQUIRED", message: "Не задана ставка преподавателя" } } };
    return null;
  };
  const run = await openPage(ctx.browser, "payroll-basis.entry.tsx", payrollServer(state, extra), { width: 1280, height: 900, today: WORLD_DAY });
  const { page } = run;
  await page.evaluate(([u, p]) => window.mount("monthPage", u, p), [OWNER, { search: "month=2026-11" }]);
  const rows = page.locator('section[aria-label="Преподаватели месяца"]');
  await rows.waitFor();
  await until(async () => /Месяц закрыт/.test(plain(await rows.innerText())), "the mark «Месяц закрыт» of the first read");
  assert.equal(await page.locator('[role="alert"]:has-text("состояние месяца")').count(), 0);
  flags.down = true;
  await page.getByRole("button", { name: "Рассчитать всех" }).click();
  await page.waitForSelector('[role="alert"]:has-text("Не удалось загрузить состояние месяца")', { timeout: 12000 });
  assert.match(plain(await rows.innerText()), /Месяц закрыт/, "the mark stays: the quiet reload that failed does not erase it");
  await shot(page, "fix1-3-payroll-quiet-reload-failed");
  await page.close();
});

// ── 4: the header of the group ──────────────────────────────────────────────────────────────────────

const GROUP = { id: "g1", name: "Математика 7", status: "active", class_level: 7, teacher_id: "t1", teacher_name: "Каримова К.", max_students: 30, student_count: 4, students: [], price_current: { amount: 600000 }, lesson_type: "group", schedule: [] };
test("4 group header: «Не удалось загрузить оплату · Повторить» is a status line (role=status), the sum is not left old", async () => {
  const run = await openPage(ctx.browser, "paydue.entry.tsx", (r) => {
    if (r.path === "/auth/org/groups/g1") return { json: GROUP };
    if (r.path === "/auth/org/payments/status") return DOWN;
    if (r.path === "/auth/org/payments/summary") return { json: X.SUMMARY };
    return null;
  }, { today: "2026-11-25" });
  await run.page.evaluate(() => window.mount("group", { role: "owner", org_role: "owner" }, { moneyAvailable: true, search: "" }));
  await run.page.waitForSelector('[data-testid="group-pay-failed"]', { timeout: 9000 });
  assert.equal(await run.page.locator('[data-testid="group-pay-failed"]').getAttribute("role"), "status");
  assert.match(plain(await run.page.locator('[data-testid="group-pay-failed"]').innerText()), /^Не удалось загрузить оплату · Повторить$/);
  assert.equal(await run.page.locator('[data-testid="group-debt-chip"]').count(), 0);
  await run.page.close();
});

// ── 5: the statement: two equal references of one day ───────────────────────────────────────────────

test("5 statement: two EQUAL references of one day are both shown (the key has the index), no warning of equal keys", async () => {
  const statement = F.statementWithVoided ? JSON.parse(JSON.stringify(require("./helpers/paytails-server.cjs").fx("statement_settled_with_used_forgiveness"))) : null;
  statement.as_of = "2026-12-01";
  const ref = { date: "2026-12-01", text: "Перерасчёт снят 01.12: урок 28.11 — 70 000 сум", amount: 70000 };
  statement.references = [ref, { ...ref }];
  const run = await openPage(ctx.browser, "money2.entry.tsx", F.baseServer((r) => (r.method === "GET" && /\/auth\/org\/memberships\/[^/]+\/statement$/.test(r.path) ? { json: statement } : r.method === "GET" && /\/payments$/.test(r.path) ? { json: [] } : null)), { today: "2026-12-01" });
  await run.page.evaluate(() => window.mount("statement", { role: "owner", org_role: "owner" }, { moneyAvailable: true }));
  await run.page.waitForSelector('[data-testid="statement-summary"]', { timeout: 9000 });
  assert.equal(await run.page.locator('[data-testid="statement-reference"]').count(), 2, "both references stand");
  assert.deepEqual(run.errors.filter((t) => /same key|unique "key"/i.test(t)), [], "React does not warn about equal keys");
  await run.page.close();
});

// ── 6: «из «группа»» by memberships, not by names ───────────────────────────────────────────────────

test("6 issuedOf: `fromGroup` by the MEMBERSHIPS - two different groups with the same name say «из «…»»; the same membership with an empty `debtGroupName` has no note", () => {
  const line = (over) => ({ membershipId: "m", sourceMembershipId: "m0", outflowId: "o", studentId: "s", kind: "transfer", kindText: "перевод", date: "2026-11-26", amount: 1000, debt: 500, name: "Ученик", ...over });
  const block = (lines) => issuedOf({ title: "t", lines, debts: [{ membershipId: "m", debt: 500 }], total: 500, students: 1, text: "t" });
  assert.equal(block([line({ groupName: "Алгебра", debtGroupName: "Алгебра" })]).lines[0].fromGroup, "Алгебра", "two different groups with one name: the note is there");
  assert.equal(block([line({ sourceMembershipId: "m", groupName: "Алгебра", debtGroupName: "" })]).lines[0].fromGroup, null, "the same membership: no note, whatever the names");
  assert.equal(block([line({ sourceMembershipId: undefined, groupName: "Алгебра", debtGroupName: "" })]).lines[0].fromGroup, null, "no source given = the same membership");
  assert.equal(block([line({ groupName: "", debtGroupName: "Г2" })]).lines[0].fromGroup, null, "an empty name is no note");
  assert.equal(block([line({ groupName: "Г", debtGroupName: "Г2" })]).lines[0].fromGroup, "Г");
});

// ── 7: the window of a return does not repeat the day ──────────────────────────────────────────────

const KIND_OPEN = (props) => props;
async function openSheet(srv, { props = {}, today = "2026-11-26" } = {}) {
  const run = await openPage(ctx.browser, "money.entry.tsx", srv, { width: 1280, height: 900, today });
  await run.page.evaluate(([who, p]) => window.mount("sheet", who, p), [OWNER, props]);
  await run.page.waitForSelector('[role="dialog"]');
  return run;
}
test("7 returnLessonSubtitle: the window with the day in the title has no day; the window without it has the day; no time - the group alone", () => {
  assert.equal(returnLessonSubtitle("7-А Алгебра", "2026-11-20", "16:00", "17:00", false), "7-А Алгебра · 16:00–17:00");
  assert.equal(returnLessonSubtitle("7-А Алгебра", "2026-11-20", null, null, false), "7-А Алгебра");
  assert.equal(returnLessonSubtitle("7-А Алгебра", "2026-11-20", "16:00", "17:00"), "7-А Алгебра · пт, 20 ноября · 16:00–17:00");
  assert.equal(returnLessonSubtitle("", "2026-11-20", "16:00", "17:00", false), "16:00–17:00");
});
test("7 the sheet of a lesson: «Вернуть урок 20 ноября?» says «7-А Алгебра · 16:00–17:00» (the day is in the title), «Вернуть на отметку?» keeps the day", async () => {
  for (const [action, button, withDay] of [["returnHeld", "sheet-return-held", false], ["returnReview", "sheet-return-review", true]]) {
    const run = await openSheet((r) => (r.method === "POST" && /\/(attendance\/)?return/.test(r.path) ? { json: lessonAnswer("dry_run_return_payroll") } : null), { props: { actions: [action], kind: "centre", lesson: { status: "held" } } });
    const { page } = run;
    await page.click(`[data-testid="${button}"]`);
    await page.waitForFunction(() => document.querySelectorAll('[role="dialog"]').length >= 2);
    const dialog = page.locator('[role="dialog"]').last();
    const head = plain(await dialog.textContent());
    assert.ok(head.includes(withDay ? "7-А Алгебра · пт, 20 ноября · 16:00–17:00" : "7-А Алгебра · 16:00–17:00"), `${action}: ${head.slice(0, 160)}`);
    if (!withDay) {
      assert.ok(/Вернуть урок [^?]*20 ноября[^?]*\?/.test(head), `the day is in the title: ${head.slice(0, 120)}`);
      assert.equal((head.match(/20 ноября/g) || []).length, 1, "the day is said once");
      await shot(page, "fix1-7-return-held-subtitle");
    }
    await page.close();
  }
});

// ── 8: the path «503 → repeats → error» of the list of groups ─────────────────────────────────────────

const groupsServer = (state) => (r) => {
  if (r.path === "/auth/org/groups") return state.answer(r);
  if (r.path === "/auth/org/members") return { json: [] };
  return null;
};
const openGroups = async (state, today) => {
  const run = await openPage(ctx.browser, "ds.entry.tsx", groupsServer(state), { width: 1280, height: 900, today });
  await run.page.evaluate(() => window.mount("groups"));
  return run;
};
test("8 groups: 503 WITHOUT Retry-After is not repeated by the layer - one request, the error with «Повторить», NOT «Групп пока нет»; the retry reads again", async () => {
  const state = { answer: () => ({ status: 503, json: { detail: "Сервис недоступен" } }) };
  const { page, calls } = await openGroups(state, "2026-11-27");
  await page.waitForSelector('[role="alert"]', { timeout: 9000 });
  assert.equal(calls.filter((c) => c.path === "/auth/org/groups").length, 1, "no repeat without the header");
  assert.ok(!/Групп пока нет/.test(await bodyText(page)));
  state.answer = () => ({ json: [GROUP] });
  await page.getByRole("button", { name: "Повторить" }).click();
  await page.waitForSelector("text=Математика 7");
  await page.close();
});
test("8 groups: 503 WITH Retry-After: the layer asks again twice (3 requests), then the error with «Повторить», NOT «Групп пока нет»", async () => {
  const state = { answer: () => ({ status: 503, json: { detail: "Сервер занят, повторите через несколько секунд" }, headers: { "retry-after": "1" } }) };
  const { page, calls } = await openGroups(state, "2026-11-28");
  await page.waitForSelector('[role="alert"]', { timeout: 12000 });
  assert.equal(calls.filter((c) => c.path === "/auth/org/groups").length, 3, "the first try and two repeats");
  assert.ok(!/Групп пока нет/.test(await bodyText(page)));
  assert.equal(await page.getByRole("button", { name: "Повторить" }).count() > 0, true);
  await page.close();
});

// ── 9: the window «Вернуть урок», the probe failed ───────────────────────────────────────────────────

test("9 «Вернуть урок»: the probe failed - the line at the button is «Сейчас это сделать нельзя — причина выше», NOT «Считаем, что изменится…»; while it runs - «Считаем…»", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const flags = { fail: false };
  const run = await openPage(ctx.browser, "money.entry.tsx", async (r) => {
    if (r.method === "POST" && /\/attendance\/return/.test(r.path)) { await gate; return flags.fail ? DOWN : { json: lessonAnswer("dry_run_return_payroll") }; }
    return null;
  }, { today: "2026-11-26" });
  flags.fail = true;
  await run.page.evaluate(([who]) => window.mount("return", who), [OWNER]);
  await run.page.waitForSelector('[data-testid="lesson-return-why"]');
  assert.match(plain(await run.page.locator('[data-testid="lesson-return-why"]').innerText()), /Считаем, что изменится/, "while the probe runs");
  release();
  await run.page.waitForSelector('[data-testid="money-effects"][data-state="failed"]', { timeout: 9000 });
  const why = plain(await run.page.locator('[data-testid="lesson-return-why"]').innerText());
  assert.doesNotMatch(why, /Считаем/);
  assert.equal(why, "Сейчас это сделать нельзя — причина выше");
  assert.equal(await run.page.locator('[data-testid="lesson-return-submit"]').isDisabled(), true);
  await shot(run.page, "fix1-9-return-probe-failed");
  await run.page.close();
});

// ── 10: the other places where a failure looks like «пусто» ──────────────────────────────────────────

const SUB_GROUP = { ...GROUP, substitution: true };
test("10 teacher «Мои группы»: the substitutions failed - a line «Не удалось загрузить замены · Повторить» (not silence); the retry heals and the card leads to the lesson; an empty successful answer - no line", async () => {
  const state = { mine: "down" };
  const run = await openPage(ctx.browser, "fix1.entry.tsx", (r) => {
    if (r.path === "/auth/org/groups") return { json: [SUB_GROUP] };
    if (r.path === "/auth/org/substitutions/mine") return state.mine === "down" ? DOWN : { json: state.mine };
    return null;
  }, { today: "2026-11-26" });
  await run.page.evaluate(() => window.mount("teacherGroups", { role: "teacher", org_role: "teacher" }, {}));
  await run.page.waitForSelector('[data-testid="teacher-covered-failed"]', { timeout: 9000 });
  assert.match(plain(await run.page.locator('[data-testid="teacher-covered-failed"]').innerText()), /^Не удалось загрузить замены · Повторить$/);
  assert.equal(await run.page.locator('[data-testid="teacher-covered-failed"]').getAttribute("role"), "status");
  state.mine = { assignedToMe: [{ groupId: "g1", groupName: "Математика 7", lessonId: "l1", lessonDate: "2026-11-30", startTime: "10:00", endTime: "11:00", replacing: { id: "t2", name: "Иванов И." } }] };
  await run.page.locator('[data-testid="teacher-covered-failed"] button').click();
  await until(async () => (await run.page.locator('[data-testid="teacher-covered-failed"]').count()) === 0, "the line is gone");
  await until(async () => /date=2026-11-30/.test((await run.page.locator('a[href^="/teacher/schedule"]').first().getAttribute("href").catch(() => "")) ?? ""), "the card leads to the lesson he covers");
  await run.page.close();
  const empty = await openPage(ctx.browser, "fix1.entry.tsx", (r) => (r.path === "/auth/org/groups" ? { json: [SUB_GROUP] } : r.path === "/auth/org/substitutions/mine" ? { json: { assignedToMe: [] } } : null), { today: "2026-11-27" });
  await empty.page.evaluate(() => window.mount("teacherGroups", { role: "teacher", org_role: "teacher" }, {}));
  await empty.page.waitForSelector("text=Математика 7");
  await empty.page.waitForTimeout(300);
  assert.equal(await empty.page.locator('[data-testid="teacher-covered-failed"]').count(), 0);
  await empty.page.close();
});

const statementServer = (flags) => F.baseServer((r) => {
  if (r.method === "GET" && r.path === "/auth/org/memberships/m-a/statement") return { json: F.statementWithVoided() };
  if (r.method === "GET" && r.path === "/auth/org/memberships/m-a/payments") return flags.payments === "down" ? DOWN : { json: F.paymentsList() };
  return null;
});
test("10 statement: the list of the payments failed on the FIRST read - a line «Не удалось загрузить отметки оплат · Повторить»; the retry heals and «Восстановить оплату» comes", async () => {
  const flags = { payments: "down" };
  const run = await openPage(ctx.browser, "money2.entry.tsx", statementServer(flags), { width: 1280, height: 900, today: "2026-11-26" });
  await run.page.evaluate(() => window.mount("statement", { role: "owner", org_role: "owner" }, { moneyAvailable: true }));
  await run.page.waitForSelector('[data-testid="statement-payments-failed"]', { timeout: 9000 });
  assert.match(plain(await run.page.locator('[data-testid="statement-payments-failed"]').innerText()), /^Не удалось загрузить отметки оплат · Повторить$/);
  await shot(run.page, "fix1-10-statement-payments-failed");
  flags.payments = "ok";
  await run.page.locator('[data-testid="statement-payments-failed"] button').click();
  await until(async () => (await run.page.locator('[data-testid="statement-payments-failed"]').count()) === 0, "the line is gone");
  await run.page.getByText("Показать отменённые").click();
  await run.page.waitForSelector('section[aria-label="Отменённые записи"] li');
  assert.equal(await run.page.getByRole("button", { name: "Восстановить оплату" }).count(), 1);
  await run.page.close();
});
test("10 statement: the payments were read, the next reload (the switch «Показать отменённые») fails on them - «Восстановить оплату» STAYS and the line says the failure", async () => {
  const flags = { payments: "ok" };
  const run = await openPage(ctx.browser, "money2.entry.tsx", statementServer(flags), { width: 1280, height: 900, today: "2026-11-26" });
  await run.page.evaluate(() => window.mount("statement", { role: "owner", org_role: "owner" }, { moneyAvailable: true }));
  await run.page.waitForSelector('[data-testid="statement-months"]');
  assert.equal(await run.page.locator('[data-testid="statement-payments-failed"]').count(), 0);
  flags.payments = "down";
  await run.page.getByText("Показать отменённые").click();
  await run.page.waitForSelector('section[aria-label="Отменённые записи"] li');
  await run.page.waitForSelector('[data-testid="statement-payments-failed"]');
  assert.equal(await run.page.getByRole("button", { name: "Восстановить оплату" }).count(), 1, "the button of the first read stays");
  await run.page.close();
});

const STUDENT = { id: "st1", first_name: "Иван", last_name: "Иванов", full_name: "Иванов Иван", class_level: 7, status: "active", group_id: "g1", current_group_id: "g1", groups_count: 1 };
const FREE = { ...STUDENT, id: "st2", first_name: "Олег", last_name: "Свободный", full_name: "Свободный Олег", group_id: null, current_group_id: null, groups_count: 0 };
const drawerServer = (flags) => (r) => {
  if (r.method === "GET" && r.path === "/auth/org/groups") return flags.groups === "down" ? DOWN : { json: [{ id: "g1", name: "7-А Алгебра" }, { id: "g2", name: "7-Б Геометрия" }] };
  if (r.method === "GET" && r.path === "/auth/org/students") return flags.students === "down" ? DOWN : { json: { items: flags.students ?? [], total: (flags.students ?? []).length } };
  return null;
};
const NOT_FOUND = /Ничего не найдено|Нет учеников без группы/;
async function openDrawer(flags, today) {
  const run = await openPage(ctx.browser, "enrol.entry.tsx", drawerServer(flags), { width: 1280, height: 900, today });
  await run.page.evaluate(() => window.mount({ role: "owner", org_role: "owner" }));
  return run;
}
test("10 «Добавить ученика»: the list of the students failed - «Не удалось загрузить список учеников · Повторить», NOT «Нет учеников без группы»; the search that failed - NOT «Ничего не найдено»; the empty successful answers keep their words", async () => {
  const flags = { students: "down" };
  const run = await openDrawer(flags, "2026-11-26");
  const { page } = run;
  await page.waitForSelector('[data-testid="enrol-list-failed"]', { timeout: 9000 });
  assert.match(plain(await page.locator('[data-testid="enrol-list-failed"]').innerText()), /^Не удалось загрузить список учеников · Повторить$/);
  assert.doesNotMatch(await bodyText(page), NOT_FOUND);
  await shot(page, "fix1-10-drawer-list-failed");
  const reads = () => run.calls.filter((c) => c.path === "/auth/org/students").length;
  const before = reads();
  await page.fill('input[placeholder^="Поиск по имени"]', "Ив");
  await until(async () => reads() > before && (await page.locator('[data-testid="enrol-list-failed"]').count()) === 1, "the search was asked and failed");
  await page.waitForTimeout(300);
  assert.doesNotMatch(await bodyText(page), NOT_FOUND, "a search that failed is not «Ничего не найдено»");
  flags.students = [];
  await page.locator('[data-testid="enrol-list-failed"] button').click();
  await until(async () => /Ничего не найдено/.test(await bodyText(page)), "a successful empty search says its old words");
  assert.equal(await page.locator('[data-testid="enrol-list-failed"]').count(), 0);
  await page.fill('input[placeholder^="Поиск по имени"]', "");
  await until(async () => /Нет учеников без группы/.test(await bodyText(page)), "a successful empty list says its old words");
  flags.students = [FREE];
  await page.fill('input[placeholder^="Поиск по имени"]', "Ол");
  await page.waitForSelector('label:has-text("Свободный Олег")');
  await page.close();
});
test("10 «Добавить ученика»: the names of the groups failed - a line «Не удалось загрузить названия групп · Повторить» (not «в другой группе» as if it were the name); the retry heals", async () => {
  const flags = { groups: "down", students: [STUDENT] };
  const run = await openDrawer(flags, "2026-11-27");
  const { page } = run;
  await page.fill('input[placeholder^="Поиск по имени"]', "Ив");
  await page.waitForSelector('label:has-text("Иванов Иван")');
  await page.waitForSelector('[data-testid="enrol-groups-failed"]');
  assert.match(plain(await page.locator('[data-testid="enrol-groups-failed"]').innerText()), /^Не удалось загрузить названия групп · Повторить$/);
  flags.groups = "ok";
  await page.locator('[data-testid="enrol-groups-failed"] button').click();
  await until(async () => (await page.locator('[data-testid="enrol-groups-failed"]').count()) === 0, "the line is gone");
  await until(async () => /в «7-А Алгебра»/.test(plain(await page.locator('label:has-text("Иванов Иван")').innerText())), "the name of the group came");
  await page.close();
});

const PAUSE = readReal("pause_without_cut");
test("10 card of the student, «Группы»: the pauses failed - «Не удалось загрузить паузы · Повторить», the retry shows the chip «На паузе»; ok - no line", async () => {
  const flags = { pauses: "down" };
  const answerOf = (r) => (/\/memberships\/m1\/pauses$/.test(r.path) ? (flags.pauses === "down" ? DOWN : { json: [{ ...PAUSE, membership_id: "m1" }] }) : null);
  const run = await openPage(ctx.browser, "money.entry.tsx", answerOf, { today: "2026-11-24" });
  await run.page.evaluate(([who]) => window.mount("studentGroups", who, { moneyRight: true }), [OWNER]);
  await run.page.waitForSelector('[data-testid="pauses-failed"]', { timeout: 9000 });
  assert.match(plain(await run.page.locator('[data-testid="pauses-failed"]').innerText()), /^Не удалось загрузить паузы · Повторить$/);
  assert.doesNotMatch(await bodyText(run.page), /На паузе/);
  await shot(run.page, "fix1-10-student-groups-pauses-failed");
  flags.pauses = "ok";
  await run.page.locator('[data-testid="pauses-failed"] button').click();
  await until(async () => (await run.page.locator('[data-testid="pauses-failed"]').count()) === 0, "the line is gone");
  await until(async () => /На паузе/.test(await bodyText(run.page)), "the chip of the pause is drawn");
  await run.page.close();
});

test("10 history of enrolments, a FORMER stay: the pauses failed - «Не удалось загрузить паузы · Повторить» instead of nothing; the retry shows «Паузы»; no pause - nothing (as before)", async () => {
  const flags = { pauses: "down" };
  const pause = readReal("pause_closed_by_leave_later");
  const run = await openPage(ctx.browser, "fix1.entry.tsx", (r) => (/\/memberships\/m1\/pauses$/.test(r.path) ? (flags.pauses === "down" ? DOWN : { json: flags.pauses === "none" ? [] : [{ ...pause, membership_id: "m1" }] }) : null), { today: "2026-11-24" });
  await run.page.evaluate(() => window.mount("formerPauses", { role: "owner", org_role: "owner" }, {}));
  await run.page.waitForSelector('[data-testid="former-pauses-failed"]', { timeout: 9000 });
  assert.match(plain(await run.page.locator('[data-testid="former-pauses-failed"]').innerText()), /^Не удалось загрузить паузы · Повторить$/);
  assert.equal(await run.page.locator('[data-testid="former-pauses"]').count(), 0);
  flags.pauses = "ok";
  await run.page.locator('[data-testid="former-pauses-failed"] button').click();
  await run.page.waitForSelector('[data-testid="former-pauses"]');
  assert.equal(await run.page.locator('[data-testid="former-pauses-failed"]').count(), 0);
  await run.page.close();
  const none = await openPage(ctx.browser, "fix1.entry.tsx", (r) => (/\/memberships\/m1\/pauses$/.test(r.path) ? { json: [] } : null), { today: "2026-11-25" });
  await none.page.evaluate(() => window.mount("formerPauses", { role: "owner", org_role: "owner" }, {}));
  await none.page.waitForTimeout(500);
  assert.equal(await none.page.locator('[data-testid="former-pauses"], [data-testid="former-pauses-failed"]').count(), 0);
  await none.page.close();
});

test("10 request of a substitution: the colleagues failed - «Не удалось загрузить список коллег · Повторить» in place of the field; the retry shows the field; no colleague - no field, no line", async () => {
  const flags = { colleagues: "down" };
  const run = await openPage(ctx.browser, "fix1.entry.tsx", (r) => (r.path === "/auth/org/substitutions/colleagues" ? (flags.colleagues === "down" ? DOWN : { json: flags.colleagues }) : null), { today: "2026-11-26" });
  await run.page.evaluate(() => window.mount("request", { role: "teacher", org_role: "teacher" }, { today: "2026-11-26" }));
  await run.page.waitForSelector('[data-testid="request-colleagues-failed"]', { timeout: 9000 });
  assert.match(plain(await run.page.locator('[data-testid="request-colleagues-failed"]').innerText()), /^Не удалось загрузить список коллег · Повторить$/);
  assert.equal(await run.page.locator("#substitution-suggested").count(), 0);
  await shot(run.page, "fix1-10-request-colleagues-failed");
  flags.colleagues = [{ id: "t2", name: "Иванов Иван", role: "teacher" }];
  await run.page.locator('[data-testid="request-colleagues-failed"] button').click();
  await run.page.waitForSelector("#substitution-suggested");
  assert.equal(await run.page.locator('[data-testid="request-colleagues-failed"]').count(), 0);
  await run.page.close();
  const none = await openPage(ctx.browser, "fix1.entry.tsx", (r) => (r.path === "/auth/org/substitutions/colleagues" ? { json: [] } : null), { today: "2026-11-27" });
  await none.page.evaluate(() => window.mount("request", { role: "teacher", org_role: "teacher" }, { today: "2026-11-27", lessonDate: "2026-11-27" }));
  await none.page.waitForSelector('[role="dialog"]');
  await none.page.waitForTimeout(400);
  assert.equal(await none.page.locator('[data-testid="request-colleagues-failed"], #substitution-suggested').count(), 0);
  await none.page.close();
});

// ── 10 (found by the multi-line search of the inventory): the same class ─────────────────────────────────

const SUMMARY_EMPTY = { totals: { total_lessons: 0, present: 0, late: 0, absent: 0, excused: 0, not_marked: 0, attendance_rate: null }, groups: [], lessons: [], notices: [] };
test("10 card of the student, attendance: the summary failed - «Не удалось загрузить сводку посещаемости · Повторить», NOT «За этот месяц нет завершённых занятий»; a successful empty month keeps its words", async () => {
  const flags = { summary: "down" };
  const run = await openPage(ctx.browser, "paydue.entry.tsx", (r) => {
    if (r.path === "/auth/org/students/st1/profile") return { json: { student: { id: "st1", org_id: "o", first_name: "Анвар", last_name: "Каримов", full_name: "Анвар Каримов", class_level: 7, group_id: null, display_id: "AL-1", status: "active" }, group: null, groups: [], group_history: [], diagnostics: [], exams: [] } };
    if (r.path === "/auth/org/students/st1/attendance") return flags.summary === "down" ? DOWN : { json: SUMMARY_EMPTY };
    if (r.path === "/auth/org/students/st1/memberships") return { json: [] };
    if (r.path === "/auth/org/payments/summary") return { json: X.SUMMARY };
    return null;
  }, { today: "2026-11-26" });
  await run.page.evaluate(([name, who, props]) => window.mount(name, who, props), ["student", OWNER, { moneyAvailable: true }]);
  await run.page.waitForSelector('[data-testid="attendance-summary-failed"]', { timeout: 12000 });
  assert.match(plain(await run.page.locator('[data-testid="attendance-summary-failed"]').innerText()), /^Не удалось загрузить сводку посещаемости · Повторить$/);
  assert.doesNotMatch(await bodyText(run.page), /нет завершённых занятий/);
  flags.summary = "ok";
  await run.page.locator('[data-testid="attendance-summary-failed"] button').click();
  await until(async () => /нет завершённых занятий/.test(await bodyText(run.page)), "a successful empty month says its old words");
  assert.equal(await run.page.locator('[data-testid="attendance-summary-failed"]').count(), 0);
  await run.page.close();
});

const DRAFT = { exam_id: "E1", title: "Алгебра 7", status: "draft", total_time_minutes: 40, variants_count: 1, tasks_per_variant: 1, settings: {}, delivery_mode: "online", skills_covered: ["Степени"], created_at: "2026-11-20T07:00:00", variants: [{ variant_id: "v1", variant_number: 1, total_points: 1, tasks: [{ task_id: "T1", skill_id: "s1", skill_name: "Степени", difficulty: "easy", question_text: "Вычислите 2+2", question_latex: null, question_image_url: null, answer_type: "numeric", correct_answer: "4", answer_options: null, distractor_meta: null }] }] };
test("10 exam draft: the alternatives failed - «Не удалось загрузить альтернативы · Повторить», NOT «Нет альтернативных задач»; the retry shows them; a successful empty answer keeps its words", async () => {
  const flags = { alts: "down" };
  const run = await openPage(ctx.browser, "fix1.entry.tsx", (r) => {
    if (/\/exams\/E1\/draft$/.test(r.path) && r.method === "GET") return { json: DRAFT };
    if (/alternatives/.test(r.path)) return flags.alts === "down" ? DOWN : { json: flags.alts };
    if (r.path === "/auth/org/groups") return { json: [] };
    return null;
  }, { today: "2026-11-26" });
  await run.page.evaluate(() => window.mount("examDraft", { role: "teacher", org_role: "teacher" }, {}));
  await run.page.waitForSelector('button[title="Заменить задачу"]', { timeout: 12000 });
  await run.page.click('button[title="Заменить задачу"]');
  await run.page.waitForSelector('[data-testid="alternatives-failed"]', { timeout: 9000 });
  assert.match(plain(await run.page.locator('[data-testid="alternatives-failed"]').innerText()), /^Не удалось загрузить альтернативы · Повторить$/);
  assert.doesNotMatch(await bodyText(run.page), /Нет альтернативных задач/);
  flags.alts = [];
  await run.page.locator('[data-testid="alternatives-failed"] button').click();
  await until(async () => /Нет альтернативных задач для этого навыка/.test(await bodyText(run.page)), "a successful empty answer says its old words");
  assert.equal(await run.page.locator('[data-testid="alternatives-failed"]').count(), 0);
  await run.page.close();
});
