// FRONT-TAILS-2 В (AUTH-GATE, часть Э): a failed read is NOT an empty screen.  The four places: the list of groups, the staff, the header of a group (debt / «К оплате»), the payroll of a month (the state «Месяц закрыт»).
// The rule: the error state only while the screen has no data (first read); data on screen stay, a bar over them says the failure; the empty state only for a successful empty answer.
// The failure is a 500 of the route (the layer repeats only a 503 with `Retry-After`: nothing waits for the real time).  Every test has its own `today` (LESSONS 212).
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup, OWNER } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { shot } = require("./helpers/ft2-shot.cjs");
const { payrollServer, WORLD_DAY } = require("./helpers/payroll-basis-answers.cjs");
const X = require("./helpers/paydue-fixture.cjs");

const ctx = setup(test);
const plain = (text) => String(text ?? "").replace(/[\s ]+/g, " ").trim();
const DOWN = { status: 500, json: { detail: "Сервис временно недоступен. Повторите позже." } };
const DOWN_TEXT = "Сервис временно недоступен. Повторите позже.";
const until = async (check, what, ms = 9000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await check()) return; await new Promise((r) => setTimeout(r, 50)); } assert.fail(`waited ${ms} ms: ${what}`); };
const alertText = async (page) => plain(await page.locator('[role="alert"]').first().innerText());

// ── 1. the list of groups ─────────────────────────────────────────────────────────────────────────────

const GROUP = { id: "g1", name: "Математика 7", status: "active", class_level: 7, teacher_id: "t1", teacher_name: "Каримова К.", max_students: 30, student_count: 4, students: [], price_current: { amount: 600000 }, lesson_type: "group", schedule: [] };
/** `state.groups`: an array - the answer; "down" - 500. `state.members` the same. */
const groupsServer = (state) => (r) => {
  if (r.path === "/auth/org/groups") return state.groups === "down" ? DOWN : { json: state.groups };
  if (r.path === "/auth/org/members") return state.members === "down" ? DOWN : { json: state.members ?? [] };
  if (r.path === "/auth/org/import/preview") return { json: { ok: true, counts: { teachers_new: 0, teachers_existing: 0, groups_new: 0, groups_existing: 1, students_new: 1, students_existing: 0, students_total: 1, students_enrolled: 1, students_unchanged: 0, students_skipped: 0, students_failed: 0 }, issues: [], skipped: [], teachers_preview: [], groups_preview: [], students_preview: [] } };
  if (r.path === "/auth/org/import/commit") return { json: { ok: true, counts: { teachers_new: 0, teachers_existing: 0, groups_new: 0, groups_existing: 1, students_new: 1, students_existing: 0, students_total: 1, students_enrolled: 1, students_unchanged: 0, students_skipped: 0, students_failed: 0 }, issues: [], skipped: [] } };
  return null;
};
async function openGroups(state, { width = 1280, today = "2026-11-26" } = {}) {
  const run = await openPage(ctx.browser, "ds.entry.tsx", groupsServer(state), { width, height: width === 375 ? 812 : 900, today });
  await run.page.evaluate(() => window.mount("groups"));
  return run;
}

test("В1 groups: the first read failed - the error with «Повторить», NOT «Групп пока нет»; the retry reads again and shows the groups", async () => {
  const state = { groups: "down" };
  const { page } = await openGroups(state, { today: "2026-11-20" });
  await page.waitForSelector('[role="alert"]');
  const text = await alertText(page);
  assert.ok(text.includes("Не удалось загрузить группы") && text.includes(DOWN_TEXT), text);
  await shot(page, "v1-groups-error");
  assert.equal(await page.getByText("Групп пока нет").count(), 0);
  assert.equal(await page.getByRole("button", { name: "Повторить" }).count(), 1);
  state.groups = [GROUP];
  await page.getByRole("button", { name: "Повторить" }).click();
  await page.waitForSelector("text=Математика 7");
  assert.equal(await page.locator('[role="alert"]').count(), 0);
  await page.close();
});

test("В1 groups: a successful EMPTY answer is the empty state", async () => {
  const { page } = await openGroups({ groups: [] }, { today: "2026-11-21" });
  await page.waitForSelector("text=Групп пока нет");
  assert.equal(await page.locator('[role="alert"]').count(), 0);
  await page.close();
});

test("В1 groups: only the members failed - the page is right (the groups are shown, no error: the members only fill the names of the teachers)", async () => {
  const { page } = await openGroups({ groups: [GROUP], members: "down" }, { today: "2026-11-22" });
  await page.waitForSelector("text=Математика 7");
  assert.equal(await page.locator('[role="alert"]').count(), 0);
  await page.close();
});

test("В1 groups: the groups are shown, a re-read (the import) fails - the groups stay, a bar over them says it; «Повторить» reads again and the bar goes", async () => {
  const state = { groups: [GROUP] };
  const { page } = await openGroups(state, { today: "2026-11-23" });
  await page.waitForSelector("text=Математика 7");
  state.groups = "down";
  await page.getByRole("button", { name: "Импорт" }).click();
  await page.setInputFiles('input[type="file"]', { name: "centre.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from("x") });
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("button", { name: "Подтвердить импорт" }).click();
  await page.getByRole("button", { name: "Готово" }).click();
  await page.waitForSelector('[role="alert"]:has-text("Список групп может быть неактуален")');
  assert.ok((await alertText(page)).includes(DOWN_TEXT));
  assert.equal(await page.getByText("Математика 7").count() > 0, true, "the groups stay");
  await shot(page, "v1-groups-bar-with-data");
  state.groups = [GROUP, { ...GROUP, id: "g2", name: "Физика 8" }];
  await page.getByRole("button", { name: "Повторить" }).click();
  await page.waitForSelector("text=Физика 8");
  assert.equal(await page.locator('[role="alert"]').count(), 0);
  await page.close();
});

test("В1 groups, 375: the error does not scroll the page sideways", async () => {
  const { page } = await openGroups({ groups: "down" }, { width: 375, today: "2026-11-24" });
  await page.waitForSelector('[role="alert"]');
  const facts = await page.evaluate(layoutProbe, '[role="alert"]');
  assert.deepEqual([facts.bad, facts.scroll > 0], [[], false]);
  await page.close();
});

// ── 2. the staff ──────────────────────────────────────────────────────────────────────────────────────

const member = (id, active = true) => ({ id, member_id: `m-${id}`, user_id: id, first_name: "Имя", last_name: `Ф${id}`, email: `${id}@example.test`, org_role: "teacher", is_active: active });
const pending = (i) => ({ id: `i${i}`, email: `i${i}@example.test`, org_role: "teacher", status: "pending", mail_status: "pending", expires_at: "2030-01-01T00:00:00", created_at: "2026-11-10T00:00:00" });
/** `state.members` / `state.invites` / `state.former`: an array or "down". */
const staffServer = (state) => (r) => {
  if (r.path === "/auth/org/members") {
    const value = /status=removed/.test(r.query) ? state.former ?? [] : state.members;
    return value === "down" ? DOWN : { json: value };
  }
  if (r.path === "/auth/org/invitations") return state.invites === "down" ? DOWN : { json: state.invites };
  if (r.path === "/auth/org/payroll/rates") return state.rates === "down" ? DOWN : { json: { items: [] } };
  return null;
};
async function openStaff(state, { width = 1280, today = "2026-11-26" } = {}) {
  const run = await openPage(ctx.browser, "staff.entry.tsx", staffServer(state), { width, height: width === 375 ? 812 : 900, today });
  await run.page.evaluate(() => window.mountStaff());
  return run;
}

test("В2 staff: the first read of the active staff failed - the error with «Повторить», no list, no «Пригласить»; the retry shows the staff", async () => {
  const state = { members: "down", invites: [] };
  const { page } = await openStaff(state, { today: "2026-11-20" });
  await page.waitForSelector('[role="alert"]');
  const text = await alertText(page);
  assert.ok(text.includes("Не удалось загрузить сотрудников") && text.includes(DOWN_TEXT), text);
  await shot(page, "v2-staff-error");
  assert.equal(await page.getByRole("button", { name: "Пригласить сотрудника" }).count(), 0, "no invitation over a list that was not read");
  assert.equal(await page.locator('[data-testid="staff-tabs"]').count(), 0);
  state.members = [member("a1")];
  await page.getByRole("button", { name: "Повторить" }).click();
  await page.waitForSelector('[data-testid="staff-tabs"]');
  assert.match(plain(await page.locator('[data-testid="staff-tabs"]').innerText()), /Сотрудники.*1/);
  assert.equal(await page.locator('[role="alert"]').count(), 0);
  await page.close();
});

test("В2 staff: the invitations failed on the first read - the error too (a person would be invited twice), not «Нет приглашений»", async () => {
  const { page } = await openStaff({ members: [member("a1")], invites: "down" }, { today: "2026-11-21" });
  await page.waitForSelector('[role="alert"]');
  assert.ok((await alertText(page)).includes("Не удалось загрузить сотрудников"));
  await page.close();
});

test("В2 staff: a successful EMPTY answer is the page (no error); the removed staff and the rates failing change nothing (auxiliary)", async () => {
  const { page } = await openStaff({ members: [], invites: [], former: "down", rates: "down" }, { today: "2026-11-22" });
  await page.waitForSelector('[data-testid="staff-tabs"]');
  assert.equal(await page.locator('[role="alert"]').count(), 0);
  await page.close();
});

test("В2 staff: a letter is on its way - the poll reads the list; the poll fails: the people and the letter STAY, a bar says it; the poll recovers - the bar goes", async () => {
  const state = { members: [member("a1"), member("a2")], invites: [pending(1)] };
  const { page, calls } = await openStaff(state, { today: "2026-11-23" });
  await page.waitForSelector('[data-testid="staff-tabs"]');
  assert.match(plain(await page.locator('[data-testid="staff-tabs"]').innerText()), /Сотрудники.*2/);
  const reads = () => calls.filter((c) => c.path === "/auth/org/invitations").length;
  const before = reads();
  state.invites = "down";
  await until(() => reads() > before, "the poll read the invitations", 9000);
  await page.waitForSelector('[role="alert"]:has-text("Список сотрудников может быть неактуален")');
  assert.match(plain(await page.locator('[data-testid="staff-tabs"]').innerText()), /Сотрудники.*2/, "the staff stay");
  assert.match(plain(await page.locator('[data-testid="staff-tabs"]').innerText()), /Приглашения.*1/, "the letter stays");
  await shot(page, "v2-staff-bar-with-data");
  state.invites = [pending(1)];
  await page.getByRole("button", { name: "Повторить" }).click();
  await until(async () => (await page.locator('[role="alert"]').count()) === 0, "the bar is gone");
  await page.close();
});

// ── 3. the header of a group ──────────────────────────────────────────────────────────────────────────

/** `state.debt` / `state.due`: an object of the server or "down". */
const groupServer = (state) => (r) => {
  if (r.path === "/auth/org/groups/g1") return { json: GROUP };
  if (r.path === "/auth/org/payments/status" && /group_id=g1/.test(r.query)) {
    const bucket = /bucket=([a-z_]+)/.exec(r.query)[1];
    const value = bucket === "debtors" ? state.debt : bucket === "to_pay" ? state.due : { items: [], total: 0, students: 0, amount_total: 0, limit: 500, offset: 0, as_of: "2026-11-20" };
    return value === "down" ? DOWN : { json: value };
  }
  if (r.path === "/auth/org/payments/summary") return { json: X.SUMMARY };
  return null;
};
const sums = (students, amount) => ({ items: [], total: students, students, amount_total: amount, limit: 1, offset: 0, as_of: "2026-11-20" });
async function openGroup(state, { width = 1280, today = "2026-11-26" } = {}) {
  const run = await openPage(ctx.browser, "paydue.entry.tsx", groupServer(state), { width, height: width === 375 ? 812 : 900, today });
  await run.page.evaluate(() => window.mount("group", { role: "owner", org_role: "owner" }, { moneyAvailable: true, search: "" }));
  return run;
}

test("В3 group header: the debt could not be read - «Не удалось загрузить оплату · Повторить» instead of a vanished sum; «Повторить» reads again and the chip comes", async () => {
  const state = { debt: "down", due: sums(2, 462000) };
  const { page } = await openGroup(state, { today: "2026-11-20" });
  await page.waitForSelector('[data-testid="group-pay-failed"]', { timeout: 9000 });
  assert.match(plain(await page.locator('[data-testid="group-pay-failed"]').innerText()), /^Не удалось загрузить оплату · Повторить$/);
  await shot(page, "v3-group-header-failed");
  state.debt = sums(2, 1200000);
  await page.locator('[data-testid="group-pay-failed"] button').click();
  await page.waitForSelector('[data-testid="group-debt-chip"]');
  assert.equal(plain(await page.locator('[data-testid="group-debt-chip"]').first().innerText()), "Долг 1 200 000 сум · 2 ученика");
  assert.equal(await page.locator('[data-testid="group-pay-failed"]').count(), 0);
  await page.close();
});

test("В3 group header: «К оплате» failed alone - the same line, the debt chip stays", async () => {
  const { page } = await openGroup({ debt: sums(2, 1200000), due: "down" }, { today: "2026-11-21" });
  await page.waitForSelector('[data-testid="group-pay-failed"]', { timeout: 9000 });
  assert.equal(plain(await page.locator('[data-testid="group-debt-chip"]').first().innerText()), "Долг 1 200 000 сум · 2 ученика");
  await page.close();
});

test("В3 group header: both read - no failure line; a successful «nobody owes» is no chip and no failure; 375 does not scroll sideways", async () => {
  const ok = await openGroup({ debt: sums(0, 0), due: sums(0, 0) }, { today: "2026-11-22" });
  await ok.page.waitForSelector('[data-testid="group-price-chip"]');
  await ok.page.waitForTimeout(400);
  assert.equal(await ok.page.locator('[data-testid="group-pay-failed"], [data-testid="group-debt-chip"]').count(), 0);
  await ok.page.close();
  const phone = await openGroup({ debt: "down", due: "down" }, { width: 375, today: "2026-11-23" });
  await phone.page.waitForSelector('[data-testid="group-pay-failed"]', { timeout: 9000 });
  const facts = await phone.page.evaluate(layoutProbe, '[data-testid="group-money-chips"]');
  assert.deepEqual([facts.bad, facts.scroll > 0], [[], false]);
  await phone.page.close();
});

// ── 4. payroll of a month ─────────────────────────────────────────────────────────────────────────────

async function openMonth(state, { periods, width = 1280, today = WORLD_DAY } = {}) {
  const extra = (r) => (r.method === "GET" && r.path === "/auth/org/payroll-periods" ? (periods.down ? DOWN : { json: { month: "2026-11", items: [] } }) : null);
  const run = await openPage(ctx.browser, "payroll-basis.entry.tsx", payrollServer(state, extra), { width, height: width === 375 ? 812 : 900, today });
  await run.page.evaluate(([u, p]) => window.mount("monthPage", u, p), [OWNER, { search: "month=2026-11" }]);
  return run;
}

test("В4 payroll month: the state of the month could not be read - a bar «Не удалось загрузить состояние месяца» with «Повторить», the table STAYS; the retry removes the bar", async () => {
  const periods = { down: true };
  const { page } = await openMonth({ mode: "held" }, { periods });
  await page.waitForSelector('[role="alert"]:has-text("Не удалось загрузить состояние месяца")', { timeout: 12000 });
  assert.ok((await alertText(page)).includes(DOWN_TEXT));
  assert.ok((await page.locator('section[aria-label="Преподаватели месяца"]').innerText()).length > 20, "the teachers of the month are shown");
  await shot(page, "v4-payroll-month-bar");
  periods.down = false;
  await page.getByRole("button", { name: "Повторить" }).click();
  await until(async () => (await page.locator('[role="alert"]').count()) === 0, "the bar is gone");
  assert.ok((await page.locator('section[aria-label="Преподаватели месяца"]').innerText()).length > 20, "the table stays");
  await page.close();
});

test("В4 payroll month: the state is read - no bar; 375 with the bar does not scroll sideways", async () => {
  const ok = await openMonth({ mode: "held" }, { periods: { down: false }, today: "2026-11-25" });
  await ok.page.waitForSelector('section[aria-label="Преподаватели месяца"]');
  await ok.page.waitForTimeout(500);
  assert.equal(await ok.page.locator('[role="alert"]').count(), 0);
  await ok.page.close();
  const phone = await openMonth({ mode: "held" }, { periods: { down: true }, width: 375, today: "2026-11-24" });
  await phone.page.waitForSelector('[role="alert"]:has-text("Не удалось загрузить состояние месяца")', { timeout: 12000 });
  const facts = await phone.page.evaluate(layoutProbe, '[role="alert"]');
  assert.deepEqual([facts.bad, facts.scroll > 0], [[], false]);
  await shot(phone.page, "v4-payroll-month-bar-phone", { asIs: true });
  await phone.page.close();
});

// ── 5. the dashboard of the owner (found by the inventory: stats failing showed «0 учеников») ─────────────────────────────────────────────────

const STATS = { total_students: 30, total_groups: 3, total_members: 5, active_diagnostics: 0, completed_diagnostics: 0, new_students: 1 };
/** `state.stats` / `state.overview`: an object of the server or "down". */
const dashboardServer = (state) => (r) => {
  if (r.path === "/auth/org/stats") return state.stats === "down" ? DOWN : { json: state.stats };
  if (r.path === "/auth/org/groups-overview") return state.overview === "down" ? DOWN : { json: state.overview };
  if (r.path === "/auth/org/payments/summary") return { json: X.SUMMARY };
  return null;
};
const openDashboard = (state, { width = 1280, today = "2026-11-26" } = {}) =>
  openPage(ctx.browser, "paydue.entry.tsx", dashboardServer(state), { width, height: width === 375 ? 812 : 900, today })
    .then(async (run) => { await run.page.evaluate(() => window.mount("dashboard", { role: "owner", org_role: "owner" }, { moneyAvailable: true })); return run; });

test("В5 dashboard: the stats failed - the error with «Повторить», NOT «0 учеников»; the retry shows the centre", async () => {
  const state = { stats: "down", overview: { groups: [], avg_theta: null } };
  const { page } = await openDashboard(state, { today: "2026-11-20" });
  await page.waitForSelector('[role="alert"]');
  assert.ok((await alertText(page)).includes("Не удалось загрузить сводку центра") && (await alertText(page)).includes(DOWN_TEXT));
  assert.equal(await page.getByText("Всего учеников").count(), 0);
  await shot(page, "v5-dashboard-error");
  state.stats = STATS;
  await page.getByRole("button", { name: "Повторить" }).click();
  await page.waitForSelector("text=Всего учеников");
  assert.equal(await page.locator('[role="alert"]').count(), 0);
  await page.close();
});

test("В5 dashboard: only the overview of the groups failed - the numbers of the centre stay, a bar over them says it; both read - no bar", async () => {
  const state = { stats: STATS, overview: "down" };
  const { page } = await openDashboard(state, { today: "2026-11-21" });
  await page.waitForSelector('[role="alert"]:has-text("Не удалось загрузить данные по группам")');
  assert.equal(await page.getByText("Всего учеников").count() > 0, true);
  state.overview = { groups: [], avg_theta: null };
  await page.getByRole("button", { name: "Повторить" }).click();
  await until(async () => (await page.locator('[role="alert"]').count()) === 0, "the bar is gone");
  await page.waitForSelector("text=Всего учеников");
  await page.close();
});
