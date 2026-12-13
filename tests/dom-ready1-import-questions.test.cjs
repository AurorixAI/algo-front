// READY-1 ALGO-80 step 4 (Э-Б): the questions of the import window in a real DOM - the REAL ImportModal, the server played by the test from the SAMPLES OF THE SERVER (tests/fixtures/logB/c3*.json, copied from auth-service-rp): every text and every counter on the screen is one of them; the test writes none.
// Every frame of the approved mock v7 (artifacts/design-import): t1, t1b, t2, t4, t5, t5b, t6, t6b, t6c, t7, t7b, t8 + identity_bulk (ib) at 1280 and 375; the behaviour: the re-count with `decisions`
// (the body of the request), the stale answer, QUESTIONS_PENDING / QUESTIONS_CHANGED, «К следующему вопросу», the keyboard, a failed re-count.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const Q = require("./helpers/import-questions-fake.cjs");

const ctx = setup(test);
const SHOTS = process.env.R1_IMPORT_SHOTS || "";
const fs = require("node:fs");
const text = (s) => String(s ?? "").replace(/[\s ]+/g, " ").trim();
const dialog = (page) => page.locator('[role="dialog"]');
const body = async (page) => text(await dialog(page).innerText());
const clone = (value) => JSON.parse(JSON.stringify(value));
const isPreview = (c) => c.path === "/auth/org/import/preview";
const isCommit = (c) => c.path === "/auth/org/import/commit";
const NEXT = "[aria-busy=\"true\"]";

/** The human's path: the window, the file, «Далее» - the step «Проверка» with the server's first answer. */
async function open(base, { width = 1280, height = 0, answer, commit, after } = {}) {
  const h = height || (width === 375 ? 3600 : 2600);
  const run = await openPage(ctx.browser, "import.entry.tsx", answer || Q.server(base, { commit, after }), { width, height: h });
  await run.page.evaluate(() => window.mount());
  await run.page.setInputFiles('input[type="file"]', { name: "import.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await run.page.getByRole("button", { name: "Далее" }).click();
  await run.page.waitForSelector('[data-testid="import-counters"], [data-testid="import-errors"]');
  return run;
}
const cards = (page) => page.locator('[data-testid="import-question"]');
const folded = (page) => page.locator('[data-testid="import-question-folded"]');
/** ALGO-80 Б1: «Ждут решения» is a counter of the row (the number over, the caption under, the number of the server); four equal columns at 1280, a 2x2 grid at 375; the grey line under the counters is gone. */
async function assertPendingCounter(page, pending, width) {
  const cell = page.locator('[data-testid="import-counters"] li[data-testid="import-pending"]');
  assert.equal(text(await cell.innerText()), `${pending} Ждут решения`);
  assert.equal(await page.locator('p[data-testid="import-pending"]').count(), 0, "no separate grey line under the counters");
  assert.equal(await page.locator('[data-testid="import-counters"] li').count(), 4);
  assert.equal(text(await cell.locator("b").innerText()), String(pending), "the number on top");
  assert.equal(text(await cell.locator("span").innerText()), "Ждут решения", "the caption under");
  const boxes = await page.locator('[data-testid="import-counters"] li').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width) }; }));
  assert.ok(Math.max(...boxes.map((b) => b.w)) - Math.min(...boxes.map((b) => b.w)) <= 1, `equal columns ${JSON.stringify(boxes)}`);
  if (width >= 640) assert.equal(new Set(boxes.map((b) => b.y)).size, 1, `one row of four ${JSON.stringify(boxes)}`);
  else {
    assert.equal(new Set(boxes.map((b) => b.y)).size, 2, `a 2x2 grid ${JSON.stringify(boxes)}`);
    assert.deepEqual([boxes[0].y === boxes[1].y, boxes[2].y === boxes[3].y, boxes[0].x === boxes[2].x, boxes[1].x === boxes[3].x], [true, true, true, true]);
  }
}
const counters = async (page) => (await page.locator('[data-testid="import-counters"] li').allInnerTexts()).map(text);
/** Waits until the screen has its server's answer to the last answer (the count is no longer busy). */
async function settle(page) { await page.waitForSelector(NEXT, { state: "detached", timeout: 8000 }); }
async function pick(scope, label) { await scope.locator("label", { hasText: label }).first().click(); }
const reasons = (page) => page.locator('[data-testid="import-reason"] summary');
const previews = (calls) => calls.filter(isPreview);
const decisions = (call) => Q.decisionsOf(call);
async function shot(page, name, width) { if (SHOTS) { await page.waitForTimeout(450); await dialog(page).screenshot({ path: `${SHOTS}/${name}-${width}.png` }); } }

/** Nothing leaves the window sideways, nothing of the review scrolls by itself (the body of the window is the one scroll), the words are 12 px and more, a control is 44 px and more. */
async function measure(page, width) {
  const bad = await page.evaluate((w) => {
    const out = [];
    const box = document.querySelector('[role="dialog"]').getBoundingClientRect();
    const scope = document.querySelector('[role="dialog"]');
    scope.querySelectorAll("*").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && (r.right > box.right + 1 || r.left < box.left - 1)) out.push(`out:${el.tagName}.${String(el.className).slice(0, 40)}`);
    });
    if (document.documentElement.scrollWidth > window.innerWidth) out.push("page scrolls sideways");
    const review = scope.querySelector('[data-testid="import-questions"]')?.parentElement;
    review?.querySelectorAll("*").forEach((el) => { const o = getComputedStyle(el); if (/(auto|scroll)/.test(o.overflowX + o.overflowY) && el.scrollHeight > el.clientHeight + 1) out.push(`scroll:${el.tagName}`); });
    const areas = scope.querySelectorAll('[data-testid="import-questions"], [data-testid="import-pending"], [data-testid="import-presumed"], [data-testid="import-warnings-folded"], [data-testid="import-left"], [data-testid="import-changed"], [data-testid="import-recalc-error"]');
    areas.forEach((area) => {
      const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!node.textContent.trim()) continue;
        const size = parseFloat(getComputedStyle(node.parentElement).fontSize);
        if (size < 12) out.push(`font:${size}:${node.textContent.trim().slice(0, 30)}`);
      }
      area.querySelectorAll('button, [role="switch"], label').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height < 43.5) out.push(`target:${el.tagName}:${Math.round(r.height)}:${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30)}`);
      });
    });
    return out.slice(0, 8);
  }, width);
  assert.deepEqual(bad, []);
}

// ── the samples of the server ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
const IDENTITY = () => Q.load("preview_identity");
const IDENTITY_DONE = () => Q.load("preview_identity_answered");
const PAIR = () => Q.load("preview_file_pair");
const TRIPLE = () => Q.load("preview_file_triple");
const TRIPLE_DONE = () => Q.load("preview_file_triple_answered");
const BULK = () => Q.load("preview_second_group_bulk");
const BULK_BY_ONE = () => Q.load("preview_second_group_bulk_by_one");
const IBULK = () => Q.load("preview_identity_bulk");
const IBULK_BY_ONE = () => Q.load("preview_identity_bulk_by_one");
const IBULK_DONE = () => Q.load("preview_identity_bulk_by_one_answered");
/** The «считаем теми же» sample as the server gives it BEFORE the person's choice (row 3 is switched in the sample itself: its text is the server's word for the choice). */
const PRESUMED_SAMPLE = () => Q.load("preview_presumed");
const PRESUMED = () => { const base = PRESUMED_SAMPLE(); for (const one of base.presumed) one.state_text = ""; return base; };
/** Rows beyond the fifth are folded behind «Ещё N»: the sample has four, two more of the same kind make six. */
const PRESUMED_SIX = () => {
  const base = PRESUMED();
  const [a, b] = base.presumed;
  base.presumed.push({ ...clone(a), row: 6, student_id: "p6" }, { ...clone(b), row: 7, student_id: "p7" });
  return base;
};
const lines = (compare) => compare.map((line) => `${line.label} ${line.text}`).join(" ");
// T1b (ALGO-80 Б1): the FOURTH counter «Ждут решения» (the server's `students_pending`) stands in the same row while rows wait for an answer; none at 0
const countersOf = (counts) => [`${counts.students_enrolled} Будет добавлено`, `${counts.students_unchanged} Уже в группах`, `${counts.students_skipped} Будет пропущено`, ...(counts.students_pending > 0 ? [`${counts.students_pending} Ждут решения`] : [])];
const issuesOf = (sample) => sample.issues.filter((issue) => issue.level === "warning").map((issue) => issue.message);
const answeredAll = (d, base) => base.questions.every((q) => d.answers?.[q.id]);
// ASSEMBLED, NOT A SAMPLE OF THE SERVER (ALGO-80 Б3): the server has NO real sample of a refused write with `QUESTIONS_PENDING` - its `c3q_commit_questions_pending.json` is, by its content, the refusal
// `QUESTIONS_CHANGED` of a write with no `plan_token` (the text «Сначала проверьте файл ещё раз: …», tests/test_import_samples_pg.py::test_s1_identity).  The body here is the schema of the refusal
// (`ImportCommitResponseB`: the questions, the counts, one issue) with the server's own code and text of PENDING (`QUESTION_ISSUE_TEXT`, import_ops.py) - the shape of that sample, the issue of the schema.
const pendingRefusal = (sample) => ({ ...sample, issues: [{ sheet: "-", row: 0, level: "error", field: null, code: "QUESTIONS_PENDING", message: "Ответьте на все вопросы по файлу — ничего не записано" }] });
/** More cards of the kind of the server's own: the unanswered `identity` cards of a sample, copied with ids of their own (the layout of eight questions; the texts are the server's). */
function manyQuestions(n) {
  const base = IBULK_BY_ONE();
  const cardsOf = base.questions.filter((q) => q.kind === "identity");
  base.questions = Array.from({ length: n }, (_, i) => { const q = clone(cardsOf[i % cardsOf.length]); q.id = `${q.id.slice(0, 12)}-${i}`; q.rows = [q.rows[0] + 10 * i]; q.subtitle = `строка ${q.rows[0]}`; return q; });
  base.counts.students_pending = n;
  return base;
}

for (const width of [1280, 375]) {
  test(`(${width}) t1b: a card before the answer - the comparison, the question, the options as rows, no second step; the footer says what is left; the counters are the server's, «Ждут решения» is the FOURTH of them; «Подтвердить импорт» is off`, async () => {
    const base = IDENTITY();
    const { page, errors } = await open(base, { width });
    assert.equal(text(await page.locator('[data-testid="import-questions"] h4').innerText()), "Нужно ваше решение · 2 вопроса");
    const first = cards(page).first();
    const q = base.questions[0];
    assert.equal(await first.locator("h5").innerText(), q.title);
    assert.equal(text(await first.locator("dl").innerText()), text(lines(q.compare)));
    assert.equal(text(await first.locator("p").first().innerText()), q.question);
    assert.deepEqual((await first.locator("label").allInnerTexts()).map(text), q.options.map((o) => text(`${o.label} ${o.hint}`)));
    assert.equal(await first.locator('[data-testid="import-second-step"]').count(), 0);
    assert.equal(await page.getByRole("radio", { checked: true }).count(), 0, "no answer is chosen for the person");
    assert.equal(text(await page.locator('[data-testid="import-left"]').innerText()), "Осталось ответить: 2 К следующему вопросу");
    assert.equal(await page.getByRole("button", { name: "Подтвердить импорт" }).isDisabled(), true);
    assert.deepEqual(await counters(page), countersOf(base.counts));
    await assertPendingCounter(page, base.counts.students_pending, width);
    assert.equal(base.counts.students_pending, 2);
    await measure(page, width); await shot(page, "t1b", width);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) t1: «Да, это он» opens the second step INSIDE the same card; the warnings are folded to one line while a question waits`, async () => {
    const base = IDENTITY();
    const { page, calls, errors } = await open(base, { width });
    const q = base.questions[0];
    const open1 = cards(page).first();
    await pick(open1, q.options[0].label);
    const step = open1.locator('[data-testid="import-second-step"]');
    assert.equal(await step.count(), 1);
    assert.equal(text(await step.locator("p").first().innerText()), q.second_steps[0].question);
    assert.deepEqual((await step.locator("label").allInnerTexts()).map(text), q.second_steps[0].options.map((o) => text(o.label)));
    await settle(page);
    assert.equal(await cards(page).first().getAttribute("data-answered"), "false", "the second step is not taken: the card stays open");
    // the second step taken: the card is answered at the server and folds on its place with the server's summary
    await pick(open1, q.second_steps[0].options[0].label);
    await settle(page);
    assert.equal(text(await folded(page).first().innerText()), `${q.summary["same:add"]} Изменить`);
    // warnings: one folded line (the count is the number of lines), closed by default, `aria-expanded`, `aria-controls` only while there is the element
    const fold = page.locator('[data-testid="import-warnings-folded"] button');
    assert.equal(text(await fold.innerText()), `Предупреждения: ${issuesOf(base).length}`);
    assert.equal(await fold.getAttribute("aria-expanded"), "false");
    assert.equal(await fold.getAttribute("aria-controls"), null, "22.8: nothing to control while it is closed");
    assert.equal(await page.locator('[data-testid="import-warnings"]').count(), 0);
    await fold.click();
    assert.equal(await fold.getAttribute("aria-expanded"), "true");
    assert.equal(await page.locator(`[id="${await fold.getAttribute("aria-controls")}"]`).count(), 1, "22.8: aria-controls names an existing element");
    assert.equal(text(await page.locator('[data-testid="import-warnings"]').innerText()), issuesOf(base)[0]);
    await fold.click();
    assert.equal(await page.locator('[data-testid="import-warnings"]').count(), 0);
    await measure(page, width); await shot(page, "t1", width);
    assert.equal(previews(calls).length >= 3, true);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) t2: all answered - the cards are folded lines with the server's summary and «Изменить»; the warnings open as the one yellow notice; the counters are the server's; the button is on`, async () => {
    const base = IDENTITY();
    const done = IDENTITY_DONE();
    const { page, calls, errors } = await open(base, { width, after: (d, b) => (answeredAll(d, b) ? done : null) });
    const [q0, q1] = base.questions;
    await pick(page.locator(`[data-question-id="${q0.id}"]`), q0.options[0].label);
    await pick(page.locator(`[data-question-id="${q0.id}"]`), q0.second_steps[0].options[0].label);
    await pick(page.locator(`[data-question-id="${q1.id}"]`), "Нет, это другой ученик");
    await settle(page);
    assert.equal(await page.getByRole("button", { name: "Подтвердить импорт" }).isEnabled(), true);
    assert.equal(await page.locator('[data-testid="import-left"]').count(), 0);
    assert.equal(await page.locator('[data-testid="import-pending"]').count(), 0, "nothing waits any more");
    assert.equal(await page.locator('[data-testid="import-warnings-folded"]').count(), 0, "nothing waits: the warnings are open");
    assert.deepEqual((await page.locator('[data-testid="import-warnings"] li').allInnerTexts()).map(text), issuesOf(done));
    assert.deepEqual(await counters(page), countersOf(done.counts), "the counters are the answer of the server, not a sum");
    // the card with a note under its answer (two students with one name) stays open for reading; the next click elsewhere folds it
    assert.equal(await page.locator(`[data-question-id="${q1.id}"][data-testid="import-question"]`).count(), 1);
    await page.locator('[data-testid="import-questions"] h4').click();
    assert.deepEqual((await folded(page).allInnerTexts()).map(text), [`${done.questions[0].summary["same:add"]} Изменить`, `${done.questions[1].summary.other} Изменить`]);
    assert.equal(await cards(page).count(), 0);
    const last = decisions(previews(calls).at(-1));
    assert.deepEqual(last.answers, { [q0.id]: { choice: "same", second_step: "add" }, [q1.id]: { choice: "other" } });
    await measure(page, width); await shot(page, "t2", width);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) t4: many questions - the answered ones are folded lines in their places, the open ones keep their order; the section says how many`, async () => {
    const base = manyQuestions(8);
    const { page, errors } = await open(base, { width, height: width === 375 ? 7000 : 5200 });
    assert.equal(text(await page.locator('[data-testid="import-questions"] h4').innerText()), "Нужно ваше решение · 8 вопросов");
    for (const i of [0, 3, 6]) await pick(page.locator(`[data-question-id="${base.questions[i].id}"]`), "Нет, это другой ученик");
    await settle(page);
    assert.equal(await folded(page).count(), 3);
    const order = await page.locator('[data-testid="import-question"], [data-testid="import-question-folded"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-question-id")));
    assert.deepEqual(order, base.questions.map((q) => q.id), "a card folds on its own place");
    assert.equal(text(await page.locator('[data-testid="import-left"]').innerText()), "Осталось ответить: 5 К следующему вопросу");
    await measure(page, width); await shot(page, "t4", width);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) t5: a pair in the file - two options; «Нет, это разные ученики» sends the partition [[2],[3]], the server's summary folds the card`, async () => {
    const base = PAIR();
    const { page, calls, errors } = await open(base, { width });
    const card = cards(page).first();
    const q = base.questions[0];
    assert.equal(text(await card.locator("h5").innerText()), q.title);
    assert.deepEqual((await card.locator("label").allInnerTexts()).map(text), q.options.map((o) => text(`${o.label} ${o.hint}`)));
    await measure(page, width); await shot(page, "t5", width);
    await pick(card, q.options[1].label);
    await settle(page);
    const sent = decisions(previews(calls).at(-1));
    assert.deepEqual(Object.values(sent.answers), [{ partition: [[2], [3]] }]);
    assert.equal(text(await folded(page).first().innerText()), `${q.summary.different} Изменить`);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) t5b: one name in three rows - a choice per row from the second, the result in the server's words; the partition is built from the choices`, async () => {
    const base = TRIPLE();
    const done = TRIPLE_DONE();
    const { page, calls, errors } = await open(base, { width, after: (d) => (JSON.stringify(Object.values(d.answers)[0]?.partition) === "[[2,3],[4]]" ? done : null) });
    const q = base.questions[0];
    const card = cards(page).first();
    assert.equal(text(await card.locator("h5").innerText()), q.title);
    assert.equal(text(await card.locator("dl").innerText()), text(lines(q.compare)));
    const groups = await card.locator('[role="radiogroup"]').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, " ").trim()));
    assert.deepEqual(groups, q.row_choices.map((rc) => text(rc.options.map((o) => o.label).join(" "))));
    await pick(card.locator('[role="radiogroup"]').nth(0), "Тот же, что в строке 2");
    await settle(page);
    assert.deepEqual(decisions(previews(calls).at(-1))?.answers ?? {}, {}, "not every row is chosen yet: no partition is sent");
    await pick(card.locator('[role="radiogroup"]').nth(1), "Другой ученик");
    await settle(page);
    assert.deepEqual(Object.values(decisions(previews(calls).at(-1)).answers), [{ partition: [[2, 3], [4]] }]);
    // the card is answered at the server and stays open for the person to read the result
    assert.equal(text(await page.locator('[data-testid="import-question-state"]').innerText()), done.questions[0].state_text);
    assert.deepEqual(await counters(page), countersOf(done.counts));
    assert.equal(await reasons(page).count() > 0, true, "the skipped row of the server is in the list");
    await measure(page, width); await shot(page, "t5b", width);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) t5b: the third row may join the second («Тот же, что в строке 3») - [[2],[3,4]]`, async () => {
    const { page, calls } = await open(TRIPLE(), { width });
    const card = cards(page).first();
    await pick(card.locator('[role="radiogroup"]').nth(0), "Другой ученик");
    await pick(card.locator('[role="radiogroup"]').nth(1), "Тот же, что в строке 3");
    await settle(page);
    assert.deepEqual(Object.values(decisions(previews(calls).at(-1)).answers), [{ partition: [[2], [3, 4]] }]);
  });

  test(`(${width}) t5c: one name in three rows AND a student of the centre in the file (the samples ..._triple_anchor and ..._anchor_answered of the server): the server counts ONE question left (the match of the row 4 is already answered by the anchor), «Ждут решения» is ITS number (2), not the number of cards; the answer of the pair completes the file`, async () => {
    const base = Q.load("preview_file_triple_anchor");
    const done = Q.load("preview_file_triple_anchor_answered");
    const { page, calls, errors } = await open(base, { width, after: (d) => (JSON.stringify(Object.values(d.answers)[0]?.partition) === "[[2],[3,4]]" ? done : null) });
    const [pair, bulk] = base.questions;
    assert.deepEqual([pair.kind, pair.answered, bulk.kind, bulk.answered], ["file_pair", false, "identity_bulk", true]);
    assert.equal(text(await page.locator('[data-testid="import-questions"] h4').innerText()), "Нужно ваше решение · 2 вопроса", "the heading counts the cards");
    assert.equal(text(await page.locator('[data-testid="import-left"]').innerText()), "Осталось ответить: 1 К следующему вопросу", "the footer counts what is left");
    assert.equal(text(await cards(page).first().locator("h5").innerText()), pair.title);
    assert.deepEqual(await counters(page), countersOf(base.counts));
    await assertPendingCounter(page, base.counts.students_pending, width);
    assert.deepEqual([base.counts.students_pending, base.counts.students_unchanged], [2, 1], "the server's numbers: two wait, one is already in his group");
    assert.equal(await page.getByRole("button", { name: "Подтвердить импорт" }).isDisabled(), true);
    // the answer of the pair: the row 2 is another student, the rows 3 and 4 are one
    const pairCard = page.locator(`[data-question-id="${pair.id}"]`);
    await pick(pairCard.locator('[role="radiogroup"]').nth(0), "Другой ученик");
    await pick(pairCard.locator('[role="radiogroup"]').nth(1), "Тот же, что в строке 3");
    await settle(page);
    const sent = decisions(previews(calls).at(-1)).answers;
    assert.deepEqual(Object.values(sent).map((a) => a.partition), [[[2], [3, 4]]], "the partition of the pair; the anchor needs no answer of the person");
    assert.deepEqual(await counters(page), countersOf(done.counts), "the counters are the answer of the server, not a sum");
    assert.equal(done.counts.students_pending, 0);
    assert.equal(await page.locator('[data-testid="import-counters"] li[data-testid="import-pending"]').count(), 0, "nothing waits any more: three counters");
    assert.equal(await page.getByRole("button", { name: "Подтвердить импорт" }).isEnabled(), true);
    assert.deepEqual((await page.locator('[data-testid="import-warnings"] li').allInnerTexts()).map(text), issuesOf(done));
    await measure(page, width); await shot(page, "t5c", width);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) t6: a bulk question - one block for all: the options of the server, «Выбрать по одному» is a choice among them; the switches are off the screen`, async () => {
    const base = BULK();
    const { page, errors } = await open(base, { width });
    const card = cards(page).first();
    const q = base.questions[0];
    assert.equal(text(await card.locator("h5").innerText()), q.title);
    assert.deepEqual((await card.locator("label").allInnerTexts()).map(text), q.options.map((o) => text(`${o.label} ${o.hint}`)));
    assert.equal(await card.locator('[role="switch"]').count(), 0, "the switches are off the screen until «Выбрать по одному»");
    assert.deepEqual(await counters(page), countersOf(base.counts));
    await assertPendingCounter(page, base.counts.students_pending, width);
    await measure(page, width); await shot(page, "t6", width);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) t6b / t6c: «Выбрать по одному» - the switches are off, two switched on - the server's line «Выбрано 2 из 5 …», the rows go in the request; «Ещё 1» opens the rest in the flow`, async () => {
    const base = BULK();
    const done = BULK_BY_ONE();
    const { page, calls, errors } = await open(base, { width, after: (d) => ((Object.values(d.answers)[0]?.selected_rows ?? []).length === 2 ? done : null) });
    const q = base.questions[0];
    const card = cards(page).first();
    await pick(card, "Выбрать по одному");
    await settle(page);
    assert.equal(await card.locator('[role="switch"]').count(), 4);
    assert.equal(await card.locator('[role="switch"][aria-checked="true"]').count(), 0);
    assert.equal(await card.locator('[data-testid="import-question-state"]').count(), 0, "no selection yet: the server has no line to say");
    assert.equal(text(await card.getByRole("button", { name: /^Ещё/ }).innerText()), "Ещё 1");
    const item = q.items[0];
    assert.equal(text(await card.locator("li").first().innerText()), `${item.full_name} · ${item.from_groups.join(", ")} → ${item.to_group}`);
    assert.deepEqual(decisions(previews(calls).at(-1)).answers[q.id], { choice: "by_one", selected_rows: [] });
    await measure(page, width); await shot(page, "t6b", width);
    await card.locator('[role="switch"]').nth(0).click();
    await card.locator('[role="switch"]').nth(2).click();
    await settle(page);
    assert.equal(text(await card.locator('[data-testid="import-question-state"]').innerText()), done.questions[0].state_text);
    assert.deepEqual(decisions(previews(calls).at(-1)).answers[q.id], { choice: "by_one", selected_rows: [2, 4] });
    assert.equal(await card.locator('[role="switch"][aria-checked="true"]').count(), 2);
    assert.equal(await cards(page).count(), 1, "the card with the switches stays open while the person works in it");
    assert.deepEqual(await counters(page), countersOf(done.counts));
    assert.equal(await reasons(page).count() > 0, true);
    await measure(page, width); await shot(page, "t6c", width);
    await card.getByRole("button", { name: /^Ещё/ }).click();
    assert.equal(await card.locator('[role="switch"]').count(), q.items.length);
    assert.equal(await card.getByRole("button", { name: /^Ещё/ }).count(), 0);
    await measure(page, width);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) t7: «Считаем теми же учениками: N» - one folded line with its caption (both the server's), nothing opens by itself`, async () => {
    const base = PRESUMED();
    const { page, errors } = await open(base, { width });
    const fold = page.locator('[data-testid="import-presumed"] > button');
    assert.equal(text(await fold.innerText()), base.presumed_texts.title);
    assert.equal(await fold.getAttribute("aria-expanded"), "false");
    assert.equal(await fold.getAttribute("aria-controls"), null, "22.8: aria-controls only on an existing element");
    assert.equal(text(await page.locator('[data-testid="import-presumed"] > p').innerText()), base.presumed_texts.caption);
    assert.equal(await page.locator('[data-testid="import-presumed"] input').count(), 0);
    assert.equal(await page.locator('[data-testid="import-left"]').count(), 0, "no question waits: «Подтвердить импорт» is on");
    assert.equal(await page.locator('[data-testid="import-pending"]').count(), 0);
    assert.equal(await page.getByRole("button", { name: "Подтвердить импорт" }).isEnabled(), true);
    await measure(page, width); await shot(page, "t7", width);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) t7b: opened - the search by name, the explanation, the rows with «Другой ученик» / «Отменить» (aria-pressed); the choice goes in \`overrides\`, the server's words come back`, async () => {
    const base = PRESUMED();
    const switched = PRESUMED_SAMPLE();
    const { page, calls, errors } = await open(base, { width, after: (d) => (d.overrides?.["3"] === "other" ? switched : null) });
    const fold = page.locator('[data-testid="import-presumed"] > button');
    await fold.click();
    assert.equal(await fold.getAttribute("aria-expanded"), "true");
    assert.equal(await page.locator(`[id="${await fold.getAttribute("aria-controls")}"]`).count(), 1);
    const area = page.locator('[data-testid="import-presumed"]');
    assert.equal(await area.getByRole("textbox", { name: "Найти по имени" }).count(), 1);
    assert.ok(text(await area.innerText()).includes(base.presumed_texts.note));
    assert.equal(await area.locator("li").count(), 4);
    const [first, second] = base.presumed;
    assert.equal(text(await area.locator("li").first().innerText()), `${first.full_name} · строка ${first.row} · ${first.group} Другой ученик`);
    const other = area.getByRole("button", { name: `Другой ученик: ${second.full_name}, строка ${second.row}` });
    assert.equal(await other.getAttribute("aria-pressed"), "false");
    await other.click();
    await settle(page);
    assert.deepEqual(decisions(previews(calls).at(-1)).overrides, { 3: "other" });
    assert.equal(await other.getAttribute("aria-pressed"), "true", "22.8: a toggle says its state");
    assert.equal(text(await area.locator("li").nth(1).innerText()), `${second.full_name} · строка ${second.row} · ${second.group} ${switched.presumed[1].state_text} Отменить`);
    await measure(page, width); await shot(page, "t7b", width);
    // the search
    await area.getByRole("textbox", { name: "Найти по имени" }).fill("тимур");
    const found = base.presumed.filter((one) => /тимур/i.test(one.full_name));
    assert.equal(await area.locator("li").count(), found.length);
    await area.getByRole("textbox", { name: "Найти по имени" }).fill("");
    // «Отменить» takes the choice back
    await other.click();
    await settle(page);
    assert.deepEqual(decisions(previews(calls).at(-1)).overrides, {});
    assert.equal(await other.getAttribute("aria-pressed"), "false");
    assert.deepEqual(errors, []);
  });

  test(`(${width}) t7b: more than five rows - «Ещё 1» opens the rest in the flow`, async () => {
    const { page } = await open(PRESUMED_SIX(), { width });
    const area = page.locator('[data-testid="import-presumed"]');
    await area.locator("> button").click();
    assert.equal(await area.locator("li").count(), 5);
    await area.getByRole("button", { name: "Ещё 1" }).click();
    assert.equal(await area.locator("li").count(), 6);
  });

  test(`(${width}) t8: everything on one screen - a bulk question, a card, the line «Считаем теми же», the folded warnings, the reasons; the footer counts what is left`, async () => {
    const base = BULK();
    base.questions.push(IDENTITY().questions[0]);
    const presumed = PRESUMED_SAMPLE();
    base.presumed = presumed.presumed; base.presumed_texts = presumed.presumed_texts;
    base.issues = IDENTITY().issues; base.skipped = BULK_BY_ONE().skipped;
    const { page, errors } = await open(base, { width, height: width === 375 ? 4600 : 3200 });
    const order = await page.locator('[data-testid="import-questions"], [data-testid="import-presumed"], [data-testid="import-warnings-folded"], [data-testid="import-reasons"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
    assert.deepEqual(order, ["import-questions", "import-presumed", "import-warnings-folded", "import-reasons"]);
    assert.equal(text(await page.locator('[data-testid="import-questions"] h4').innerText()), "Нужно ваше решение · 2 вопроса");
    assert.equal(text(await page.locator('[data-testid="import-left"]').innerText()), "Осталось ответить: 2 К следующему вопросу");
    await measure(page, width); await shot(page, "t8", width);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) ib: «identity_bulk» - the same block as the bulk of the second group: the four options of the server; «Решить по одному» opens the ordinary cards and the focus goes to the first of them`, async () => {
    const bulk = IBULK();
    const byOne = IBULK_BY_ONE();
    const q = bulk.questions[0];
    const { page, calls, errors } = await open(bulk, { width, after: (d) => (d.answers?.[q.id]?.choice === "by_one" ? [byOne, bulk] : null) });
    const card = cards(page).first();
    assert.equal(text(await card.locator("h5").innerText()), q.title);
    assert.equal(text(await card.locator("p").first().innerText()), q.question);
    assert.deepEqual((await card.locator("label").allInnerTexts()).map(text), q.options.map((o) => text(`${o.label} ${o.hint}`)));
    assert.equal(await card.locator('[role="switch"]').count(), 0);
    await measure(page, width); await shot(page, "ib", width);
    await pick(card, "Решить по одному");
    await settle(page);
    assert.deepEqual(decisions(previews(calls).at(-1)).answers[q.id], { choice: "by_one" });
    const identity = byOne.questions.filter((one) => one.kind === "identity");
    assert.equal(await cards(page).count(), identity.length, "the ordinary cards stand open");
    assert.equal(text(await cards(page).first().locator("h5").innerText()), identity[0].title);
    assert.equal(text(await folded(page).first().innerText()), `${q.summary.by_one} Изменить`);
    assert.equal(await page.evaluate(() => document.activeElement?.closest('[data-testid="import-question"]')?.querySelector("h5")?.textContent), identity[0].title, "22.8: the focus goes to the first card that appeared");
    assert.equal(text(await page.locator('[data-testid="import-left"]').innerText()), `Осталось ответить: ${identity.length} К следующему вопросу`);
    await measure(page, width); await shot(page, "ib-by-one", width);
    assert.deepEqual(errors, []);
  });
}

// ── the behaviour ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Both cards of the identity sample answered «Нет, это другой ученик» (the options keyed `other`). */
async function answerBoth(page) {
  await pick(cards(page).nth(0), "Нет, это другой ученик");
  await pick(cards(page).nth(1), "Нет, это другой ученик");
  await settle(page);
}

test("the re-count: the same file with `decisions` {plan_token, answers, overrides}; one request after a pause, the stale one is dropped; the first preview carries no decisions", async () => {
  const base = IDENTITY();
  const { page, calls } = await open(base);
  assert.equal(previews(calls).length, 1);
  assert.equal(Q.formField(calls[0], "decisions"), null, "the first preview has no decisions");
  assert.match(String(calls[0].raw), /name="file"/);
  const t0 = Date.now();
  await pick(cards(page).nth(0), "Да, это он");
  await pick(cards(page).nth(0), "Нет, это другой ученик");     // a second answer within the pause: ONE request
  await settle(page);
  assert.ok(Date.now() - t0 >= 380, "the count waits ~400 ms");
  assert.equal(previews(calls).length, 2);
  const sent = decisions(previews(calls)[1]);
  assert.equal(sent.plan_token, base.plan_token);
  assert.deepEqual(sent.answers, { [base.questions[0].id]: { choice: "other" } });
  assert.deepEqual(sent.overrides, {});
  assert.match(String(previews(calls)[1].raw), /name="file"/, "the file goes again");
});

test("a stale answer of the server is dropped: the answer to the first count comes AFTER the second one and does not overwrite it", async () => {
  const base = IDENTITY();
  const slow = BULK();            // the sample the SLOW first answer carries: other counters
  const fresh = IDENTITY_DONE();
  let n = 0;
  const answer = async (request) => {
    if (request.path !== "/auth/org/import/preview") return null;
    const d = Q.decisionsOf(request);
    if (!d) return { json: clone(base) };
    n += 1;
    if (n === 1) { await new Promise((resolve) => setTimeout(resolve, 1500)); return { json: clone(slow) }; }   // the first count is slow
    return { json: Q.carryIds(fresh, base) };
  };
  const { page, calls } = await open(base, { answer });
  await pick(cards(page).nth(0), "Нет, это другой ученик");
  await page.waitForFunction(() => document.querySelector('[data-testid="import-counters"]')?.closest('[aria-busy="true"]'));
  await page.waitForTimeout(600);                                   // the first request is in the air
  await pick(cards(page).nth(1), "Нет, это другой ученик");        // the second answer: the first count is dropped, a new one starts
  await settle(page);
  assert.deepEqual(await counters(page), countersOf(fresh.counts));
  await page.waitForTimeout(1300);                                  // the slow first answer arrives now
  assert.deepEqual(await counters(page), countersOf(fresh.counts), "the stale answer did not overwrite the fresh one");
  assert.equal(previews(calls).length, 3);
});

test("the numbers and lists of the screen are the server's: the counters, the reasons and the warnings change only with its answer", async () => {
  const base = IDENTITY();
  const done = IDENTITY_DONE();
  const { page } = await open(base, { after: () => done });
  const before = await counters(page);
  await pick(cards(page).nth(0), "Нет, это другой ученик");
  // at once nothing is added up: the numbers stand until the server answers
  assert.deepEqual(await counters(page), before);
  await settle(page);
  assert.deepEqual(await counters(page), countersOf(done.counts));
  assert.notDeepEqual(before, await counters(page));
});

test("22.4 a re-count is taken WHOLE: when it carries QUESTIONS_CHANGED too, its new warnings stand and the old ones are gone; ONE line says the data changed", async () => {
  const base = IDENTITY();
  const changed = Q.load("commit_questions_changed");
  const other = TRIPLE_DONE();                            // a state with other warnings than the base has
  const state = { ...IDENTITY_DONE(), issues: [...other.issues, changed.issues[0]] };
  const { page } = await open(base, { after: () => state });
  assert.deepEqual(issuesOf(base), [issuesOf(base)[0]]);
  await pick(cards(page).nth(0), "Нет, это другой ученик");
  await settle(page);
  assert.deepEqual((await page.locator('[data-testid="import-warnings"] li').allInnerTexts()).map(text), issuesOf(other), "the warnings of the new state, not the old ones");
  assert.equal(text(await page.locator('[data-testid="import-changed"]').innerText()), changed.issues[0].message);
  assert.equal(await page.locator('[data-testid="import-changed"]').count(), 1, "one line");
});

test("the sample «commit_questions_pending» AS THE SERVER GAVE IT (a write with no token: code QUESTIONS_CHANGED, «Сначала проверьте файл ещё раз: ответы на вопросы не получены»): the person stays on «Проверка», the server's words in ONE line, nothing is written", async () => {
  const base = IDENTITY();
  const refused = Q.load("commit_questions_pending");
  assert.equal(refused.issues[0].code, "QUESTIONS_CHANGED", "the sample is not made a PENDING here");
  assert.equal(refused.issues[0].message, "Сначала проверьте файл ещё раз: ответы на вопросы не получены");
  const { page, calls } = await open(base, { commit: () => ({ json: refused }) });
  await answerBoth(page);
  await page.getByRole("button", { name: "Подтвердить импорт" }).click();
  await page.waitForSelector('[data-testid="import-changed"]');
  await settle(page);
  assert.equal(calls.filter(isCommit).length, 1);
  assert.equal(await page.locator('[data-testid="import-outcome"]').count(), 0, "not the step «Готово»");
  assert.equal(await page.locator('[data-testid="import-errors"]').count(), 0, "not a defect of the file");
  assert.equal(text(await page.locator('[data-testid="import-changed"]').innerText()), refused.issues[0].message, "the text of the server, as it is");
  assert.equal(await page.locator('[data-testid="import-changed"]').count(), 1);
  assert.match(await body(page), /Проверьте данные перед записью/);
  assert.equal(await page.locator('[data-testid="import-questions"]').count(), 1);
});

test("QUESTIONS_PENDING of the write (the body is ASSEMBLED from the schema and the server's text - see pendingRefusal): the person stays on «Проверка», the server's words in ONE line, the questions of the answer stand, nothing is written", async () => {
  const base = IDENTITY();
  const pending = pendingRefusal(Q.load("commit_questions_pending"));
  const { page, calls } = await open(base, { commit: () => ({ json: pending }) });
  await answerBoth(page);
  await page.getByRole("button", { name: "Подтвердить импорт" }).click();
  await page.waitForSelector('[data-testid="import-changed"]');
  await settle(page);
  assert.equal(calls.filter(isCommit).length, 1);
  assert.equal(Object.keys(decisions(calls.filter(isCommit)[0]).answers).length, 2, "the write carries the same decisions");
  assert.equal(await page.locator('[data-testid="import-outcome"]').count(), 0, "not the step «Готово»");
  assert.equal(await page.locator('[data-testid="import-errors"]').count(), 0, "not a defect of the file");
  assert.equal(text(await page.locator('[data-testid="import-changed"]').innerText()), pending.issues[0].message, "22.7: the text of the server for PENDING too");
  assert.equal(await page.locator('[data-testid="import-changed"]').count(), 1);
  assert.match(await body(page), /Проверьте данные перед записью/);
  assert.equal(await page.locator('[data-testid="import-questions"]').count(), 1);
  assert.equal(await page.locator('[aria-busy="true"]').count(), 0, "22.7: the count is not left running");
});

test("QUESTIONS_CHANGED of the write: ONE line of the server, the actual questions, the answers of the questions that are gone are dropped, a re-count follows from the state the server named", async () => {
  const base = IDENTITY();
  const changed = Q.load("commit_questions_changed");
  const state = { ...clone(changed), ok: true, issues: [] };    // what the count of the new plan answers
  const answer = (request) => {
    if (request.path === "/auth/org/import/preview") {
      const d = Q.decisionsOf(request);
      return { json: d?.plan_token === changed.plan_token ? clone(state) : Q.counted(base, d) };
    }
    if (request.path === "/auth/org/import/commit") return { json: clone(changed) };
    return null;
  };
  const { page, calls } = await open(base, { answer });
  await answerBoth(page);
  await page.getByRole("button", { name: "Подтвердить импорт" }).click();
  await page.waitForSelector('[data-testid="import-changed"]');
  assert.equal(text(await page.locator('[data-testid="import-changed"]').innerText()), changed.issues[0].message);
  assert.equal(await page.locator('[data-testid="import-outcome"]').count(), 0);
  assert.equal(await page.locator('[data-testid="import-changed"]').count(), 1, "one line");
  await settle(page);
  const recount = decisions(previews(calls).at(-1));
  assert.equal(recount.plan_token, changed.plan_token, "22.7: the count starts from the state of the refusal, not from the state before the redraw");
  assert.deepEqual(recount.answers, {}, "the answers to the questions that are gone are not sent again");
  assert.equal(await cards(page).count(), changed.questions.length);
  // the next answer clears the line
  await pick(cards(page).first(), "Нет, это другой ученик");
  assert.equal(await page.locator('[data-testid="import-changed"]').count(), 0);
});

test("22.1 the write the server accepted (`ok = true`) is ALWAYS «Готово» - whatever else the answer says; `onImported` is called once", async () => {
  const base = IDENTITY();
  const { page } = await open(base, { after: (d, b) => (answeredAll(d, b) ? IDENTITY_DONE() : null) });
  await answerBoth(page);
  await page.getByRole("button", { name: "Подтвердить импорт" }).click();
  await page.waitForSelector('[data-testid="import-outcome"]');
  const done = IDENTITY_DONE();
  assert.equal(text(await page.locator('[data-testid="import-outcome"]').innerText()), `Готово: добавлено ${done.counts.students_enrolled}`);
  assert.equal(await page.evaluate(() => window.__imported), 1);

  // an `ok: true` that still carries a waiting row (the answer of the server is the truth: it has written) is «Готово» as well - no own check of the screen
  const odd = await open(base, { commit: (d, r, state) => ({ json: { ...state, ok: true, credentials: [], created_groups: [], issues: [] } }) });
  await answerBoth(odd.page);
  await odd.page.getByRole("button", { name: "Подтвердить импорт" }).click();
  await odd.page.waitForSelector('[data-testid="import-outcome"]');
  assert.equal(await odd.page.evaluate(() => window.__imported), 1);
  assert.equal(await odd.page.locator('[data-testid="import-questions"]').count(), 0);
});

test("22.3 while the write is on its way the answers cannot change: the options are disabled, a forced click sends nothing", async () => {
  const base = IDENTITY();
  const { page, calls } = await open(base, { commit: async () => { await new Promise((resolve) => setTimeout(resolve, 1200)); return { json: { ...IDENTITY_DONE(), ok: true, credentials: [], created_groups: [], issues: [] } }; } });
  // answer the first card only «other»; the second stays open (a note holds it)
  await answerBoth(page);
  // fold the card kept open by its note: it must not matter - what is on screen is locked
  const before = previews(calls).length;
  await page.getByRole("button", { name: "Подтвердить импорт" }).click();
  await page.waitForTimeout(150);
  assert.equal(await page.locator("fieldset[disabled]").count(), 1, "the section of the questions is one disabled fieldset");
  const controls = page.locator('[data-testid="import-questions"] input, [data-testid="import-questions"] button');
  const n = await controls.count();
  assert.ok(n > 0);
  for (let i = 0; i < n; i += 1) assert.equal(await controls.nth(i).isDisabled(), true, `control ${i} is disabled`);
  await page.locator('[data-testid="import-questions"] input').first().click({ force: true, timeout: 500 }).catch(() => {});
  await page.waitForTimeout(700);                      // longer than the pause of a re-count
  assert.equal(previews(calls).length, before, "no answer was given: no new count");
  await page.waitForSelector('[data-testid="import-outcome"]');
});

for (const width of [1280, 375]) test(`(${width}) 22.2 closing the window with answers asks the common confirmation (askConfirm / ConfirmHost) - «Остаться» keeps everything, «Закрыть» closes; without answers it closes at once`, async () => {
  const base = IDENTITY();
  const { page } = await open(base, { width });
  // no answer: the cross closes at once
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => window.__closed === true), true, "no answer, no question");
  await page.evaluate(() => { window.__closed = false; });
  // with an answer: Esc, the cross and the backdrop all ask
  await pick(cards(page).nth(0), "Нет, это другой ученик");
  await settle(page);
  for (const how of ["escape", "backdrop"]) {
    if (how === "escape") await page.keyboard.press("Escape");
    else await page.mouse.click(5, 5);
    const confirm = page.getByTestId("confirm-message");
    await confirm.waitFor({ timeout: 3000 });
    assert.equal(text(await confirm.innerText()), "Ответы на вопросы не сохранятся");
    if (how === "escape" && SHOTS) { await page.waitForTimeout(450); await page.screenshot({ path: `${SHOTS}/close-${width}.png` }); }
    assert.ok((await page.locator('[role="dialog"]').allInnerTexts()).some((t) => text(t).includes("Закрыть без записи?")));
    assert.equal(await page.evaluate(() => window.__closed === true), false, "not closed yet");
    await page.getByRole("button", { name: "Остаться" }).click();
    await page.getByTestId("confirm-message").waitFor({ state: "detached", timeout: 3000 });
    assert.equal(await page.evaluate(() => window.__closed === true), false, "«Остаться»: the window and the answers stay");
    assert.equal(await folded(page).count(), 1);
  }
  await page.keyboard.press("Escape");
  await page.getByTestId("confirm-message").waitFor({ timeout: 3000 });
  await page.getByTestId("confirm-ok").click();
  await page.waitForFunction(() => window.__closed === true);
});

test("22.2 «Назад» → «Далее» with the same file keeps the answers and sends them in the first count; another file drops them", async () => {
  const base = IDENTITY();
  const { page, calls } = await open(base);
  await pick(cards(page).nth(0), "Нет, это другой ученик");
  await settle(page);
  await page.getByRole("button", { name: "Назад" }).click();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.waitForSelector('[data-testid="import-counters"]');
  const again = previews(calls).at(-1);
  assert.deepEqual(decisions(again)?.answers, { [base.questions[0].id]: { choice: "other" } }, "the answer goes in the first preview of the second «Далее»");
  assert.equal(await folded(page).count(), 1, "the answered card is still answered");
  // another file: the answers go
  await page.getByRole("button", { name: "Назад" }).click();
  await page.setInputFiles('input[type="file"]', { name: "other.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("y") });
  await page.getByRole("button", { name: "Далее" }).click();
  await page.waitForSelector('[data-testid="import-counters"]');
  assert.equal(Q.formField(previews(calls).at(-1), "decisions"), null, "another file is another plan: no decisions");
  assert.equal(await folded(page).count(), 0);
});

test("22.7 «Назад» during the pause of a count: the count does not fire behind the person's back", async () => {
  const { page, calls } = await open(IDENTITY());
  await pick(cards(page).nth(0), "Нет, это другой ученик");
  await page.getByRole("button", { name: "Назад" }).click();
  await page.waitForTimeout(800);
  assert.equal(previews(calls).length, 1, "the first preview only: the count of the answer was stopped");
});

test("«К следующему вопросу»: the first card still waiting comes into view and its first option has the focus", async () => {
  const base = manyQuestions(8);
  const { page } = await open(base, { height: 900 });
  for (const i of [0, 1]) { await pick(page.locator(`[data-question-id="${base.questions[i].id}"]`), "Нет, это другой ученик"); await settle(page); }
  assert.equal(text(await page.locator('[data-testid="import-left"] span').innerText()), "Осталось ответить: 6");
  await page.getByRole("button", { name: "К следующему вопросу" }).click();
  await page.waitForTimeout(700);
  const target = await page.evaluate(() => {
    const first = document.querySelector('[data-testid="import-question"][data-answered="false"]');
    const active = document.activeElement;
    const r = first.getBoundingClientRect();
    return { inside: first.contains(active), isRadio: active?.getAttribute("type") === "radio", visible: r.top >= 0 && r.top < window.innerHeight, id: first.getAttribute("data-question-id") };
  });
  assert.equal(target.inside, true);
  assert.equal(target.isRadio, true);
  assert.equal(target.visible, true);
  assert.equal(target.id, base.questions[2].id, "the first question that is not answered");
});

test("keyboard: a group of options is a radiogroup, the arrows move and choose, `checked` follows; the folded lines are real buttons with `aria-expanded` (the warnings, the presumed)", async () => {
  const base = IDENTITY();
  const { page, calls } = await open(base);
  const group = cards(page).first().locator('[role="radiogroup"]').first();
  assert.equal(await group.getAttribute("aria-labelledby") !== null, true, "the group is named by its question");
  const radios = group.getByRole("radio");
  assert.equal(await radios.count(), 2);
  await radios.first().focus();
  await page.keyboard.press("ArrowDown");
  assert.equal(await radios.nth(1).isChecked(), true);
  assert.equal(await radios.first().isChecked(), false);
  await page.keyboard.press("ArrowUp");
  assert.equal(await radios.first().isChecked(), true);
  await settle(page);
  assert.deepEqual(Object.values(decisions(previews(calls).at(-1)).answers).map((a) => a.choice), ["same"], "the keyboard answers like the pointer");
  // the second step by the keyboard
  const step = cards(page).first().locator('[data-testid="import-second-step"]').getByRole("radio");
  await step.first().focus();
  await page.keyboard.press("ArrowDown");
  assert.equal(await step.nth(1).isChecked(), true);
  // a folded line: Enter and Space
  const withPresumed = await open(PRESUMED());
  const fold = withPresumed.page.locator('[data-testid="import-presumed"] > button');
  await fold.focus();
  await withPresumed.page.keyboard.press("Enter");
  assert.equal(await fold.getAttribute("aria-expanded"), "true");
  await withPresumed.page.keyboard.press("Space");
  assert.equal(await fold.getAttribute("aria-expanded"), "false");
});

test("a switch is a `role=switch` with `aria-checked` and the name of its row; Space switches it", async () => {
  const base = BULK();
  const { page } = await open(base);
  await pick(cards(page).first(), "Выбрать по одному");
  await settle(page);
  const first = page.getByRole("switch", { name: new RegExp(base.questions[0].items[0].full_name) });
  assert.equal(await first.getAttribute("aria-checked"), "false");
  await first.focus();
  await page.keyboard.press("Space");
  assert.equal(await first.getAttribute("aria-checked"), "true");
});

test("«Изменить» opens the answered card on its place with the focus on its first option; a new answer folds it again", async () => {
  const base = manyQuestions(3);
  const { page } = await open(base);
  await pick(cards(page).nth(0), "Нет, это другой ученик");
  await settle(page);
  const line = folded(page).first();
  assert.equal(await line.getAttribute("data-question-id"), base.questions[0].id);
  await line.getByRole("button", { name: /Изменить/ }).click();
  assert.equal(await page.locator(`[data-testid="import-question"][data-question-id="${base.questions[0].id}"]`).count(), 1, "open on the same place");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("type")), "radio");
  await pick(page.locator(`[data-question-id="${base.questions[0].id}"]`), "Да, это он");
  assert.equal(await page.locator(`[data-question-id="${base.questions[0].id}"] [data-testid="import-second-step"]`).count(), 1);
});

test("an error of the net while counting: ONE line with «Повторить», the answers stay, «Подтвердить импорт» is off; the retry counts again and the line goes", async () => {
  const base = IDENTITY();
  const done = IDENTITY_DONE();
  let broken = true;
  const answer = (request) => {
    if (request.path !== "/auth/org/import/preview") return null;
    const d = Q.decisionsOf(request);
    if (!d) return { json: clone(base) };
    if (broken) return { status: 503, json: { detail: { code: "UNAVAILABLE", message: "Сервис недоступен" } } };
    return { json: Q.carryIds(done, base) };
  };
  const { page, calls } = await open(base, { answer });
  await pick(cards(page).nth(0), "Нет, это другой ученик");
  await page.waitForSelector('[data-testid="import-recalc-error"]');
  assert.equal(await page.locator('[data-testid="import-recalc-error"]').count(), 1);
  assert.match(text(await page.locator('[data-testid="import-recalc-error"]').innerText()), /^Не удалось пересчитать — ваши ответы сохранены Повторить$/);
  assert.equal(await cards(page).first().getByRole("radio", { checked: true }).count(), 1, "the answer is not lost");
  assert.equal(await page.getByRole("button", { name: "Подтвердить импорт" }).isDisabled(), true);
  assert.equal(await page.locator('[aria-busy="true"]').count(), 0, "22.7: the count is not left «running» after a failure");
  broken = false;
  await page.getByRole("button", { name: "Повторить" }).click();
  await page.waitForSelector('[data-testid="import-recalc-error"]', { state: "detached" });
  await settle(page);
  assert.deepEqual(await counters(page), countersOf(done.counts));
  assert.deepEqual(Object.values(decisions(previews(calls).at(-1)).answers), [{ choice: "other" }], "the retry carries the same answers");
});

test("while the server counts the cards do not move and keep the focus", async () => {
  const base = manyQuestions(3);
  const answer = async (request) => {
    if (request.path !== "/auth/org/import/preview") return null;
    const d = Q.decisionsOf(request);
    if (!d) return { json: clone(base) };
    await new Promise((resolve) => setTimeout(resolve, 700));
    return { json: Q.counted(base, d) };
  };
  const { page } = await open(base, { answer });
  const second = page.locator(`[data-question-id="${base.questions[1].id}"]`);
  const radio = second.getByRole("radio").first();
  await radio.focus();
  await page.keyboard.press("ArrowDown");          // answers the second card (it needs no second step with «other»)
  await page.waitForTimeout(100);                  // the choice is drawn
  const before = await second.boundingBox();
  await page.waitForTimeout(500);                  // the pause is over, the answer of the server is still on its way
  const during = await second.boundingBox();
  assert.deepEqual(during, before, "nothing moved while counting");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("type")), "radio", "the focus stayed");
  await settle(page);
});

test("the samples of the server are the only source: the fake of the test writes no sentence, and the window has no word «остаток»", () => {
  const fake = fs.readFileSync(require("node:path").join(__dirname, "helpers", "import-questions-fake.cjs"), "utf8");
  assert.doesNotMatch(fake.replace(/\/\/.*$/gm, ""), /Выбрано|создадим|Решить|[А-Яа-я]{4,}/, "no Russian sentence in the fake");
  const root = require("node:path").join(__dirname, "..");
  for (const file of ["src/components/import/import-modal.tsx", "src/components/import/import-questions.tsx", "src/lib/import-report.ts", "src/lib/import-questions.ts", "src/lib/use-import-recount.ts"]) {
    const source = fs.readFileSync(require("node:path").join(root, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    assert.doesNotMatch(source, /остат(ок|к)/i, `${file}: no word «остаток» for the person`);
  }
  const payments = fs.readFileSync(require("node:path").join(root, "src/lib/payments-logica.ts"), "utf8");
  const hint = /IMPORT_OPENING_COLUMNS_HINT = "([^"]*)"/.exec(payments)[1];
  assert.doesNotMatch(hint, /остат(ок|к)/i);
});
