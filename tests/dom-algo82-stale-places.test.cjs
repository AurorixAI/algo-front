// ALGO-82 (R1C_PAYMENTS_SPEC 15.11): the window «Внести оплату» has FOUR places it opens from - the list «Оплаты», the tab «Оплаты» of a group, the card of a student, the statement.  After the refusal «сумма изменилась» (409
// `BALANCE_CHANGED`) every one of them calls its `onStale` and READS AGAIN with `fresh=1` what it shows from a ready server result: the shared summary (all four) and the list of the group tab (`payments/status?group_id=`);
// the statement itself is read live (it has no ready result) and is read again.  Headless Chromium, the same harness as `dom-algo82-stale-payment-window`.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { launch, openPage } = require("./helpers/dom-page.cjs");
const { toshmatovPreview } = require("./helpers/stage-numbers.cjs");
const { fixture } = require("./helpers/dom-answers.cjs");
const X = require("./helpers/paydue-fixture.cjs");
const T = require("./helpers/paytails-fixture.cjs");
const S = require("./helpers/paydue-statement.cjs");

const root = path.join(__dirname, "..");
let browser;
test.before(async () => {
  const css = path.join(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "algo-css-")), "tw.css");
  execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "pipe" });
  process.env.DOM_CSS = css;
  browser = await launch();
});
test.after(async () => { await browser.close(); });

const OWNER = { role: "owner", org_role: "owner" };
const WORDS = "Пока окно было открыто, сумма к оплате изменилась: было 1 200 000 сум, сейчас 900 000 сум. Проверьте и нажмите «Внести» ещё раз.";
const FRESH = /(^|&)fresh=1(&|$)/;
const until = async (check, what, ms = 9000) => { const end = Date.now() + ms; while (Date.now() < end) { if (check()) return; await new Promise((r) => setTimeout(r, 40)); } assert.fail(`waited for: ${what}`); };

/** The calculation and the write of the membership the window is open for (any id): the write is refused once with the sentence of the server, the numbers change. */
function pay(world) {
  return (request) => {
    if (request.method === "GET" && request.path.replace(/^\/auth\/org\/memberships\/[^/]+/, "") === "/payments/preview") {
      const base = toshmatovPreview(Number(/amount=(\d+)/.exec(request.query)?.[1]) || null);
      return { json: world.changed ? { ...base, due: { ...base.due, unpaid: 900000, debt_amount: 500000 }, suggested_amount: 900000 } : base };
    }
    if (request.method === "POST" && request.path.replace(/^\/auth\/org\/memberships\/[^/]+/, "") === "/payments") {
      world.posts = (world.posts ?? 0) + 1;
      if (!world.changed) { world.changed = true; return { status: 409, json: { detail: { code: "BALANCE_CHANGED", message: WORDS, debt: 900000, advance: 0 } } }; }
      return { status: 201, json: fixture("e1_create_300000") };
    }
    return null;
  };
}
const base = (answer) => (request) => {
  const own = answer(request);
  if (own) return own;
  if (request.path === "/auth/org/payments/summary") return { json: X.SUMMARY };
  if (request.path === "/auth/org/payments/status") return { json: T.statusOf(request.query) };
  if (request.path === "/auth/org/groups") return { json: [{ id: "g1", name: "Математика 7", teacher_id: "t1" }] };
  if (request.path === "/auth/org/members") return { json: [] };
  if (request.path === "/auth/org/opening-balances/summary") return { json: { accounting_start: "2026-09-01", state: "done", can_set_opening: true, totals: { left_available: 0, memberships: 40, missing: 0, needs_review: 0 } } };
  return null;
};
const summaries = (calls) => calls.filter((c) => c.method === "GET" && c.path === "/auth/org/payments/summary");
async function refuse(page) {
  await page.waitForSelector("#payment-amount");
  await page.waitForFunction(() => /1\s?200\s?000/.test(document.querySelector("#payment-amount").value.replace(/ /g, " ")));
  await page.click('[data-testid="payment-methods"] >> text=Наличные');
  await page.waitForFunction(() => { const b = document.querySelector('button[form="payment-form"]'); return b && !b.disabled; });
  await page.click('button[form="payment-form"]');
  await page.waitForSelector('[data-testid="balance-stale-detail"]');
}

test("15.11 «Оплаты» (the list): after the refusal the list and the summary are read with fresh=1", async () => {
  const world = {};
  const server = base((r) => {
    const q = new URLSearchParams(r.query);
    if (r.path === "/auth/org/payments/status" && q.get("bucket") === "debtors" && q.get("limit") === "50") return { json: { ...X.statusPage(r.query), items: [{ ...X.LOLA, membership_id: "m1", student_name: "Тошматов Бобур" }], tab_counts: null } };
    return pay(world)(r);
  });
  const { page, calls } = await openPage(browser, "paydue.entry.tsx", server, { width: 1280, height: 900 });
  await page.evaluate(([n, user, props]) => window.mount(n, user, props), ["payments", OWNER, { search: "bucket=debtors" }]);
  await page.waitForSelector('[data-testid="pay-label"]');
  await page.getByRole("button", { name: /Внести оплату/ }).first().click();
  const before = { sum: summaries(calls).length, list: calls.filter((c) => c.path === "/auth/org/payments/status" && /limit=50/.test(c.query)).length };
  await refuse(page);
  await until(() => summaries(calls).slice(before.sum).some((c) => FRESH.test(c.query)), "the summary is read with fresh=1");
  await until(() => calls.filter((c) => c.path === "/auth/org/payments/status" && /limit=50/.test(c.query)).slice(before.list).some((c) => FRESH.test(c.query)), "the list is read with fresh=1");
  await page.close();
});

test("15.11 the tab «Оплаты» of a group: after the refusal the list of the group (and its band of the left) and the summary are read with fresh=1", async () => {
  const world = {};
  const server = base((r) => {
    if (r.path === "/auth/org/groups/g1") return { json: { id: "g1", name: "Математика 7", status: "active", class_level: 7, teacher_id: "t1", teacher_name: "Каримова К.", max_students: 30, student_count: 3, students: [], price_current: { amount: 600000 }, lesson_type: "group", schedule: [] } };
    if (r.path === "/auth/org/payments/status" && /group_id=g1/.test(r.query)) return { json: T.groupStatus(r.query) };
    return pay(world)(r);
  });
  const { page, calls } = await openPage(browser, "paydue.entry.tsx", server, { width: 1280, height: 900 });
  await page.evaluate(([n, user, props]) => window.mount(n, user, props), ["group", OWNER, { moneyAvailable: true, search: "tab=payments" }]);
  await page.locator('[data-testid="group-payment-row"]', { hasText: "Лола Юсупова" }).getByRole("button", { name: /Внести оплату/ }).click();
  const groupReads = () => calls.filter((c) => c.path === "/auth/org/payments/status" && /group_id=g1/.test(c.query) && /limit=500/.test(c.query));
  const before = { sum: summaries(calls).length, list: groupReads().length };
  await refuse(page);
  await until(() => groupReads().slice(before.list).filter((c) => FRESH.test(c.query)).length >= 2, "the rows of the group AND its band of the left are read with fresh=1");
  await until(() => summaries(calls).slice(before.sum).some((c) => FRESH.test(c.query)), "the summary is read with fresh=1");
  await page.close();
});

test("15.11 the card of a student: after the refusal the summary is read with fresh=1", async () => {
  const world = {};
  const PROFILE = {
    student: { id: "st1", org_id: "o", first_name: "Анвар", last_name: "Каримов", full_name: "Анвар Каримов", class_level: 7, group_id: "g1", display_id: "AL-1", student_phone: null, comment: null, status: "active", created_at: "2026-11-20T08:00:00" },
    group: { id: "g1", name: "Математика 7", class_level: 7, teacher_id: "t1", teacher_name: "Каримова К." },
    groups: [{ group_id: "g1", group_name: "Математика 7", class_level: 7, teacher_id: "t1", teacher_name: "Каримова К.", is_primary: true, joined_at: "2026-11-20" }],
    group_history: [], diagnostics: [], exams: [],
  };
  const server = base((r) => {
    if (r.path === "/auth/org/students/st1/profile") return { json: PROFILE };
    if (r.path === "/auth/org/students/st1/memberships") return { json: [{ ...X.LOLA, membership_id: "m1", group_id: "g1", student_name: "Анвар Каримов" }] };
    return pay(world)(r);
  });
  const { page, calls } = await openPage(browser, "paydue.entry.tsx", server, { width: 1280, height: 900 });
  await page.evaluate(([n, user, props]) => window.mount(n, user, props), ["student", OWNER, { moneyAvailable: true, search: "tab=payments" }]);
  await page.getByRole("button", { name: /Внести оплату/ }).first().click();
  const before = summaries(calls).length;
  await refuse(page);
  await until(() => summaries(calls).slice(before).some((c) => FRESH.test(c.query)), "the summary is read with fresh=1");
  await page.close();
});

test("15.11 the statement: after the refusal the statement is read again and the summary is read with fresh=1", async () => {
  const world = {};
  const statements = (calls) => calls.filter((c) => c.method === "GET" && c.path === "/auth/org/memberships/m-a/statement");
  const server = base((r) => {
    if (r.method === "GET" && r.path === "/auth/org/memberships/m-a/statement") return { json: S.anvarDue() };
    if (r.method === "GET" && /\/payments$/.test(r.path)) return { json: [] };
    return pay(world)(r);
  });
  const { page, calls } = await openPage(browser, "money2.entry.tsx", server, { width: 1280, height: 900 });
  await page.evaluate((user) => window.mount("statement", user, { moneyAvailable: true }), OWNER);
  await page.waitForSelector('[data-testid="statement-summary"]');
  await page.click('[data-testid="statement-pay"]');
  const before = { sum: summaries(calls).length, statement: statements(calls).length };
  await refuse(page);
  await until(() => statements(calls).length > before.statement, "the statement is read again");
  await until(() => summaries(calls).slice(before.sum).some((c) => FRESH.test(c.query)), "the summary is read with fresh=1");
  await page.close();
});
