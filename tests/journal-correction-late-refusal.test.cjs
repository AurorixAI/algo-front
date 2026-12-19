// The journal of a group, the window «Исправить отметки» (spec 82 p.5): the refusal of the server comes after the person has added to the reason - the added words stay.
// The real journal on the server's own answers, the refusal held by the test.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { answer, WORLD_DAY, WORLD_TEACHER_ID, plain } = require("./helpers/lesson-rules-answers.cjs");

const ctx = setup(test);
const JOURNAL = answer("journal_teacher");
const STUDENTS = answer("dry_run_confirm_centre").added.lines.map((d, index) => {
  const [last, first] = d.name.split(" ");
  return { id: d.studentId, first_name: first, last_name: last, full_name: d.name, class_level: 7, status: "active", display_id: `AL7-00${index + 1}`, student_phone: null, joined_at: "2026-09-01", last_theta: null, last_exam_date: null, last_seen: null };
});
const MENU_OLD = 'th[data-lesson-key="2026-11-02_lesson-mon"] [data-column-menu-trigger]';
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

test("a refusal after «Сохранить исправление»: the words added to the reason meanwhile are not taken back; the sentence of the refusal is under the field", async () => {
  const gate = deferred();
  const run = await openPage(ctx.browser, "lesson-rules.entry.tsx", (r) => {
    if (r.method === "POST" && /\/attendance\/impact$/.test(r.path)) return { json: answer("attendance_impact") };
    if (r.method === "POST" && /\/attendance$/.test(r.path)) return gate.promise.then(() => ({ status: 422, json: { detail: { code: "SOMETHING_REFUSED", message: "Исправление не принято сервером" } } }));
    if (/\/attendance$/.test(r.path) || /\/attendance\?/.test(r.path + (r.query ? `?${r.query}` : ""))) return { json: JOURNAL };
    return null;
  }, { width: 1280, height: 900, today: WORLD_DAY });
  const { page } = run;
  await page.evaluate(([user, props]) => window.mount("journal", user, props), [{ id: "owner-1", role: "owner", org_role: "owner" }, { groupId: JOURNAL.groupId, students: STUDENTS, adminMode: true }]);
  await page.waitForSelector('th[data-lesson-key="2026-11-02_lesson-mon"]');
  await page.locator(MENU_OLD).evaluate((el) => el.click());
  await page.click('[role="menuitem"]:has-text("Исправить отметки")');
  const cell = page.locator("tbody tr").first().locator("td").nth(1);
  await cell.locator("button").first().click();
  await page.click('[role="menuitemradio"]:not([aria-checked="true"])');
  await page.click('button:visible:has-text("Сохранить исправление")');
  await page.fill("#correction-reason", "Исправляю отметку ученика");
  await page.click('[data-testid="correction-submit"]');
  await page.fill("#correction-reason", "Исправляю отметку ученика — ошибся при вводе");   // typed while the answer is on its way
  gate.resolve();
  await page.waitForSelector("text=Исправление не принято сервером");
  assert.equal(await page.inputValue("#correction-reason"), "Исправляю отметку ученика — ошибся при вводе", "what was added is still in the field");
  await page.close();
});
