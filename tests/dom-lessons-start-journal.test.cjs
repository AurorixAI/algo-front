// ALGO-95 (screens) п.5: the journal of the group says the same quiet label for a lesson that went before the students were added, and offers no marking for it («Урока не было» only to the money right);
// ALGO-95 п.7а: the card of a student, «Зачислить» - when the probe fails the line under the sum says ONE sentence (not «Считаем…» and the failure at once).
const assert = require("node:assert/strict");
const test = require("node:test");
const W = require("./helpers/lessons-start-world.cjs");
const E = require("./helpers/enrol-v2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");

const ctx = W.setup(test);
const LIMIT = { timeout: 60_000 };
const { PLAIN: plain } = W;
const NOTE = "Урок прошёл до того, как учеников добавили. Отмечать не нужно, в сумму месяца он входит.";
const LESSONS = [W.lesson("2027-01-11", { beforeStudents: true, beforeStudentsText: NOTE }), W.lesson("2027-01-13")];
const server = (r) => (r.method === "GET" && /\/auth\/org\/groups\/g1\/attendance$/.test(r.path) ? { json: W.attendanceAnswer(LESSONS) } : null);
const journal = (user, props) => W.mount(ctx, "journal", server, { user, props: { props: { students: [{ id: "s1", first_name: "Лола", last_name: "Каримова", full_name: "Каримова Лола", status: "active" }], canEdit: true, groupName: "Математика 7А", initialMonth: "2027-01", ...props } } });

test("the journal: the head of the column of the lesson before the students says «Отмечать не нужно» (the sentence of the server in the tooltip); the ordinary unmarked lesson stays «Не отмечен»", LIMIT, async () => {
  const run = await journal(W.OWNER, { adminMode: true });
  await run.page.waitForSelector("th[title]");
  const heads = await run.page.locator("th[title]").evaluateAll((cells) => cells.map((cell) => ({ text: cell.innerText.replace(/\s+/g, " ").trim(), title: cell.getAttribute("title") })));
  const first = heads.find((h) => /11/.test(h.text));
  const second = heads.find((h) => /13/.test(h.text));
  assert.match(first.text, /Отмечать не нужно/);
  assert.equal(first.title, NOTE);
  assert.match(second.text, /Не отмечен/);
  await run.page.close();
});

const trigger = (run, day) => run.page.getByRole("button", { name: new RegExp(`Действия с уроком .*${day}`) });
const items = async (run) => (await run.page.getByRole("menuitem").allInnerTexts()).map(plain);

test("the journal, administrator WITHOUT the money right: the lesson before the students has no menu at all (no marking, no «Урока не было»); the ordinary lesson keeps its menu", LIMIT, async () => {
  const run = await journal(W.ADMIN_NO_MONEY, { adminMode: true });
  await run.page.waitForSelector("th[title]");
  assert.match(plain(await run.page.locator("table").first().innerText()), /Отмечать не нужно/);
  assert.equal(await trigger(run, "11").count(), 0, "nothing to offer for the lesson before the students");
  assert.equal(await trigger(run, "13").count(), 1);
  await run.page.close();
});

test("the journal, owner (the money right): the lesson before the students offers «Урока не было» (the cancellation by the fault of the centre is allowed to the right) and NO marking; the ordinary lesson offers both", LIMIT, async () => {
  const run = await journal(W.OWNER, { adminMode: true });
  await run.page.waitForSelector("th[title]");
  await trigger(run, "11").click();
  await run.page.getByRole("menuitem").first().waitFor();
  const before = await items(run);
  assert.ok(before.some((t) => /Урока не было/.test(t)), before.join("|"));
  assert.equal(before.some((t) => /Отметить/.test(t)), false, before.join("|"));
  await run.page.keyboard.press("Escape");
  await trigger(run, "13").click();
  await run.page.getByRole("menuitem").first().waitFor();
  const ordinary = await items(run);
  assert.ok(ordinary.some((t) => /Урока не было/.test(t)) && ordinary.some((t) => /Отметить/.test(t)), ordinary.join("|"));
  await run.page.close();
});

// ───────────────────────── п.7а
const B503 = { status: 503, json: { detail: "Не сохранено, повторите", code: "db_timeout" } };
const WORDS = "Не удалось посчитать, что изменится";
test("п.7а: «Зачислить» from the card of a student - the probe of the consequences fails while the sum is still being counted: ONE sentence about the failure with «Повторить», never «Считаем, что изменится…» beside it", LIMIT, async () => {
  const base = E.server();
  const slow = async (r) => {
    if (r.method === "POST" && /dry_run=true/.test(r.query)) {
      if (!r.body || !r.body.pay_from) return B503;      // the probe of the consequences
      await new Promise((resolve) => setTimeout(resolve, 5000));   // the sum is still counted
    }
    return base(r);
  };
  const run = await openPage(ctx.browser, "enrol-v2.entry.tsx", slow, { width: 1280, height: 900, today: E.TODAY });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["card", E.OWNER, { moneyAvailable: true }]);
  await run.page.waitForSelector('[data-testid="assign-group-card"]');
  await run.page.locator('[data-testid="assign-group-card"][data-group="g2"]').first().click();
  await run.page.waitForFunction((words) => document.body.innerText.includes(words), WORDS, { timeout: 8000 });
  const text = plain(await run.page.locator("body").innerText());
  assert.equal(text.split(WORDS).length - 1, 1, "the failure is said once");
  assert.doesNotMatch(text, /Считаем, что изменится/, "and the line «считаем» is not beside it");
  assert.equal(await run.page.getByRole("button", { name: "Повторить" }).count(), 1);
  await run.page.close();
});
