// ALGO-100 (screens): «Нет отметки» in the journal.  A lesson that was marked WITHOUT a student who was in the group by the rule (`rosterLateStudents`): the cell is not a hatch but the amber dashed «Нет отметки» with the hint of the server;
// in «⋯ → Исправить отметки» and on a lesson that goes on it is chosen like any cell; the counters and the finish do not count him.  The REAL journal in a real DOM (artifacts/design-pay-from, frames 8, 9).
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");

const ctx = setup(test);
const plain = (text) => String(text ?? "").replace(/[\s ]+/g, " ").trim();
const TODAY = "2027-01-20";
const HINT_OWNER = "В группе с 14.01, оплата с 11.01. Урок отметили раньше — поставить отметку: «⋯ → Исправить отметки»";
const HINT_TEACHER = "В группе с 14.01. Урок отметили раньше — поставить отметку: «⋯ → Исправить отметки»";
const OWNER = { id: "owner-1", role: "owner", org_role: "owner", payments_access: true };
const TEACHER = { id: "t1", role: "teacher", org_role: "teacher" };

const student = (id, name, over = {}) => { const [last, first] = name.split(" "); return { id, first_name: first, last_name: last, full_name: name, class_level: 7, status: "active", display_id: `AL7-${id}`, student_phone: null, joined_at: "2027-01-05", last_theta: null, last_level: null, last_diagnosed_at: null, ...over }; };
const A = student("a", "Алиев Тимур");
const K = student("k", "Каримова Лола", { joined_at: "2027-01-14", periods: [{ joined_at: "2027-01-13T19:00:00", present_from: "2027-01-10T19:00:00", left_at: null }] });
const Y = student("y", "Юсупова Мадина");
const lesson = (date, id, status, over = {}) => ({ id, instanceKey: `${date}_${id}`, date, topic: "Алгебра", status, startTime: "15:00", endTime: "16:30", room: null, format: "offline", isRescheduled: false, canActSelf: true, monthClosed: false, windowDays: 7, waiting: false, ...over });
const L11 = "2027-01-11_l-mon", L13 = "2027-01-13_l-wed", L15 = "2027-01-15_l-fri", L18 = "2027-01-18_l-mon";

const journal = (over = {}) => ({
  groupId: "g1", month: "2027-01",
  lessons: [lesson("2027-01-11", "l-mon", "completed"), lesson("2027-01-13", "l-wed", "completed"), lesson("2027-01-15", "l-fri", "completed"), lesson("2027-01-18", "l-mon", "in_progress")],
  records: { [L11]: { a: "present", y: "present" }, [L13]: { a: "present", y: "absent" }, [L15]: { a: "present", y: "present", k: "present" }, [L18]: { a: "present" } },
  statuses: { [L11]: "completed", [L13]: "completed", [L15]: "completed", [L18]: "in_progress" },
  cancellationReasons: {}, cancellationKinds: {},
  rosterStudentIds: { [L11]: ["a", "y"], [L13]: ["a", "y"], [L15]: ["a", "y", "k"], [L18]: ["a", "y"] },
  rosterLateStudents: { [L11]: [{ studentId: "k", hint: HINT_OWNER }], [L13]: [{ studentId: "k", hint: HINT_OWNER }], [L18]: [{ studentId: "k", hint: HINT_OWNER }] },
  historicalStudents: [], membershipEvents: [], diagnosticReportNotices: [], excuses: {}, corrections: {}, backdated: {}, versions: {}, lessonTeachers: {}, substitutionRequests: {}, lessonRoster: null, ...over,
});

const server = (state, extra) => (r) => {
  if (extra) { const out = extra(r, state); if (out) return out; }
  if (r.method === "GET" && /\/attendance(\?|$)/.test(r.path + (r.query ? `?${r.query}` : ""))) return { json: state.journal };
  if (r.method === "POST" && /\/attendance\/impact$/.test(r.path)) return { json: { ok: true, moneyEffects: null } };
  return null;
};
async function open(who, width, state, extra, students = [A, K, Y]) {
  const run = await openPage(ctx.browser, "lesson-rules.entry.tsx", server(state, extra), { width, height: width === 375 ? 800 : 900, today: TODAY });
  await run.page.evaluate(([user, props]) => window.mount("journal", user, props), [who, { groupId: "g1", students, adminMode: who.role !== "teacher", month: "2027-01", viewerId: who.id }]);
  await run.page.waitForSelector(`th[data-lesson-key="${L11}"]`);
  return run;
}
const cell = (page, name, key) => page.locator(`tr:has-text("${name}")`).first().locator(`td`).nth({ [L11]: 1, [L13]: 2, [L15]: 3, [L18]: 4 }[key]);
const SHOTS = process.env.LATE_SHOTS;   // a folder: the frames of the mock-up are taken (not part of the gate)
const shot = (page, name, width) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}-${width}.png` }) : null);
const waitCalls = async (cond) => { for (let i = 0; i < 100; i += 1) { if (cond()) return; await new Promise((r) => setTimeout(r, 100)); } assert.fail(`the state did not come: ${cond}`); };

for (const width of [1280, 1024, 375]) {
  test(`${width}: кадр 8 - a lesson marked without her: «Нет отметки» (amber dashed, not a hatch) with the hint of the server; the others are as before`, async () => {
    const state = { journal: journal() };
    const { page } = await open(OWNER, width, state);
    for (const key of [L11, L13]) {
      const c = cell(page, "Каримова", key);
      assert.ok(plain(await c.innerText()).startsWith("Нет отметки"), key);
      const cls = await c.locator("span, button").first().getAttribute("class");
      assert.match(cls, /border-dashed/); assert.match(cls, /border-amber-300/); assert.match(cls, /text-amber-800/);
    }
    assert.equal(plain(await cell(page, "Каримова", L15).innerText()), "Был", "a lesson she was in the roster of: the ordinary mark");
    assert.equal(plain(await cell(page, "Алиев", L11).innerText()), "Был");
    // the hint is the server's words; a tap (and Enter) opens it, not only the hover
    await cell(page, "Каримова", L11).locator("span").first().click();
    await page.waitForFunction((text) => document.body.innerText.includes(text), HINT_OWNER, { timeout: 4000 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "no horizontal scroll of the page");
    await shot(page, "8-no-mark-hint", width);
    await page.close();
  });
}

test("the hint is the server's words by the rights: a teacher's journal says the same without the words about the payment, the screen composes nothing", async () => {
  const state = { journal: journal({ rosterLateStudents: { [L11]: [{ studentId: "k", hint: HINT_TEACHER }] } }) };
  const { page } = await open(TEACHER, 1280, state);
  await cell(page, "Каримова", L11).locator("span").first().click();
  await page.waitForFunction((text) => document.body.innerText.includes(text), HINT_TEACHER, { timeout: 4000 });
  assert.equal(await page.evaluate(() => document.body.innerText.includes("оплата с")), false);
  await page.close();
});

test("a student who is NOT in `rosterLateStudents` (on a pause, a stranger, joined later) keeps the old hatch «—»; an answer without the new field is as before", async () => {
  const late = student("z", "Тестов Пётр", { joined_at: "2027-01-19" });
  const state = { journal: journal() };
  const { page } = await open(OWNER, 1280, state, null, [A, K, Y, late]);
  assert.equal(plain(await cell(page, "Тестов", L11).innerText()), "—");
  assert.equal(await page.locator('tr:has-text("Тестов") :text("Нет отметки")').count(), 0);
  await page.close();
  const old = journal(); delete old.rosterLateStudents;
  const run2 = await open(OWNER, 1280, { journal: old });
  assert.equal(plain(await cell(run2.page, "Каримова", L11).innerText()), "—", "no field - the hatch it was");
  assert.equal(await run2.page.locator(':text("Нет отметки")').count(), 0);
  await run2.page.close();
  for (const bad of [null, [], "x", { [L11]: "x" }, { [L11]: [{ studentId: 5 }] }]) {
    const j = journal({ rosterLateStudents: bad });
    const r = await open(OWNER, 1280, { journal: j });
    assert.equal(plain(await cell(r.page, "Каримова", L11).innerText()), "—", JSON.stringify(bad));
    await r.page.close();
  }
});

test("кадр 9: «⋯ → Исправить отметки»: the late cell is chosen like an ordinary one - the counter «Сохранить исправление (1)», the save carries her mark, after the save the answer holds an ordinary mark", async () => {
  const state = { journal: journal() };
  let saved = null;
  const extra = (r, st) => {
    if (r.method === "POST" && /\/attendance$/.test(r.path)) {
      saved = r.body;
      st.journal = journal({ records: { ...st.journal.records, [L11]: { a: "present", y: "present", k: "present" } }, rosterStudentIds: { ...st.journal.rosterStudentIds, [L11]: ["a", "y", "k"] }, rosterLateStudents: { [L13]: st.journal.rosterLateStudents[L13] } });
      return { json: { ok: true } };
    }
    return null;
  };
  const run = await open(OWNER, 1280, state, extra);
  const { page } = run;
  await page.locator(`th[data-lesson-key="${L11}"] [data-column-menu-trigger]`).evaluate((el) => el.click());
  await page.click('[role="menuitem"]:has-text("Исправить отметки")');
  const c = cell(page, "Каримова", L11);
  assert.ok(plain(await c.innerText()).startsWith("Нет отметки"), "in the correction it stays «Нет отметки» until it is chosen");
  await shot(page, "9-correction", 1280);
  await c.locator("button").first().click();
  await page.click('[role="menuitemradio"]:has-text("Был")');
  assert.equal(plain(await cell(page, "Каримова", L11).innerText()), "Был");
  await page.waitForSelector('button:visible:has-text("Сохранить исправление (1)")');
  await page.click('button:visible:has-text("Сохранить исправление")');
  await page.fill("#correction-reason", "Ученица была на уроке");
  await page.click('[data-testid="correction-submit"]');
  await waitCalls(() => saved !== null);
  assert.equal(saved.records.k, "present");
  assert.deepEqual(Object.keys(saved.records).sort(), ["a", "k", "y"]);
  await page.waitForFunction(() => !document.querySelector('[data-testid="correction-submit"]'), null, { timeout: 8000 });
  assert.equal(plain(await cell(page, "Каримова", L11).innerText()), "Был", "after the save: an ordinary mark");
  assert.ok(plain(await cell(page, "Каримова", L13).innerText()).startsWith("Нет отметки"), "the other lesson is still without a mark");
  await page.close();
});

test("a correction where the late cell is NOT chosen is saved without her (nothing is sent for her)", async () => {
  const state = { journal: journal() };
  let saved = null;
  const extra = (r) => { if (r.method === "POST" && /\/attendance$/.test(r.path)) { saved = r.body; return { json: { ok: true } }; } return null; };
  const { page } = await open(OWNER, 1280, state, extra);
  await page.locator(`th[data-lesson-key="${L11}"] [data-column-menu-trigger]`).evaluate((el) => el.click());
  await page.click('[role="menuitem"]:has-text("Исправить отметки")');
  await cell(page, "Юсупова", L11).locator("button").first().click();
  await page.click('[role="menuitemradio"]:has-text("Не был")');
  await page.click('button:visible:has-text("Сохранить исправление")');
  await page.fill("#correction-reason", "Исправляю отметку ученицы");
  await page.click('[data-testid="correction-submit"]');
  await waitCalls(() => saved !== null);
  assert.deepEqual(Object.keys(saved.records).sort(), ["a", "y"]);
  await page.close();
});

test("a lesson that goes on: the late cell is chosen like an ordinary one (the mark is sent), and the finish / the counter do not count her", async () => {
  const state = { journal: journal() };
  const marks = [];
  const extra = (r) => { if (r.method === "POST" && /\/attendance$/.test(r.path)) { marks.push(r.body); return { json: { ok: true } }; } return null; };
  const { page } = await open(OWNER, 1280, state, extra);
  const head = plain(await page.locator(`th[data-lesson-key="${L18}"]`).innerText());
  assert.doesNotMatch(head, /осталось/i, `all of the roster (2 of 2) are marked, she is not counted: ${head}`);
  const c = cell(page, "Каримова", L18);
  assert.ok(plain(await c.innerText()).startsWith("Нет отметки"));
  await c.locator("button").first().click();
  await page.click('[role="menuitemradio"]:has-text("Был")');
  await waitCalls(() => marks.length >= 1);
  assert.equal(marks.at(-1).records.k, "present");
  await page.close();
});

test("a substitute sees only his own lesson: the late cell of another lesson is not offered to him (read-only «Нет отметки» with the hint), the name comes from the roster he was given", async () => {
  const state = { journal: journal({ lessonTeachers: { [L18]: { teacherId: "someone-else", teacherName: "Другой П." } } }) };
  const { page } = await open(TEACHER, 1280, state, null, [A, K, Y]);
  const c = cell(page, "Каримова", L18);
  assert.ok(plain(await c.innerText()).startsWith("Нет отметки"));
  await c.locator("span").first().click();
  assert.equal(await page.locator('[role="menuitemradio"]').count(), 0, "no menu of marks for a teacher who does not give that lesson");
  await page.close();
});

for (const width of [1280, 375]) {
  test(`${width}: long names - the row and the cell «Нет отметки» do not break the table`, async () => {
    const long = student("k", "Абдурахмонова-Хамидуллаева Шахризода Нурмухаммадовна", { joined_at: "2027-01-14", periods: K.periods });
    const { page } = await open(OWNER, width, { journal: journal() }, null, [A, long, Y]);
    assert.ok(plain(await cell(page, "Абдурахмонова", L11).innerText()).startsWith("Нет отметки"));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await page.close();
  });
}

test("the week and the month look the same: the lessons of other periods are not drawn, the late cell comes from the key of the lesson", async () => {
  const j = journal({ lessons: journal().lessons.slice(0, 2) });
  const { page } = await open(OWNER, 1280, { journal: j });
  assert.equal(await page.locator(`th[data-lesson-key]`).count(), 2);
  assert.ok(plain(await cell(page, "Каримова", L13).innerText()).startsWith("Нет отметки"));
  await page.close();
});

// the frames of the correction at every width and with long names (taken only when LATE_SHOTS is set)
for (const [width, long] of [[1024, false], [375, false], [1280, true], [375, true]]) {
  test(`кадр 9 (${width}${long ? ", long names" : ""}): the correction with the late cell`, { skip: !SHOTS }, async () => {
    const who = long ? student("k", "Абдурахмонова-Хамидуллаева Шахризода Нурмухаммадовна", { joined_at: "2027-01-14", periods: K.periods }) : K;
    const { page } = await open(OWNER, width, { journal: journal() }, null, [A, who, Y]);
    await shot(page, long ? "8-long" : "8-no-mark", width);
    await page.locator(`th[data-lesson-key="${L11}"] [data-column-menu-trigger]`).evaluate((el) => el.click());
    await page.click('[role="menuitem"]:has-text("Исправить отметки")');
    await shot(page, long ? "9-long" : "9-correction", width);
    await page.close();
  });
}

test("п.5: a lesson that goes on - after the FIRST mark of the added student the journal is read again (the server has taken him into the roster; the finish must not meet a roster the screen does not know); a mark of an ordinary student reads nothing", async () => {
  const state = { journal: journal() };
  let saved = 0;
  const extra = (r, st) => {
    if (r.method === "POST" && /\/attendance$/.test(r.path)) {
      saved += 1;
      st.journal = journal({ records: { ...st.journal.records, [L18]: { ...r.body.records } }, rosterStudentIds: { ...st.journal.rosterStudentIds, [L18]: ["a", "y", "k"] }, rosterLateStudents: {} });
      return { json: { ok: true } };
    }
    return null;
  };
  const run = await open(OWNER, 1280, state, extra);
  const reads = () => run.calls.filter((c) => c.method === "GET" && /\/attendance(\?|$)/.test(c.path + (c.query ? `?${c.query}` : ""))).length;
  const before = reads();
  await cell(run.page, "Алиев", L18).locator("button").first().click();
  await run.page.click('[role="menuitemradio"]:has-text("Не был")');
  await waitCalls(() => saved === 1);
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(reads(), before, "an ordinary mark: no read");
  await cell(run.page, "Каримова", L18).locator("button").first().click();
  await run.page.click('[role="menuitemradio"]:has-text("Был")');
  await waitCalls(() => saved === 2 && reads() > before);
  await run.page.waitForFunction(() => document.body.innerText.includes("Был"), null, { timeout: 4000 });
  await run.page.close();
});
