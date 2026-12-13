// READY-1 ALGO-80 step 4 (Э-Б): the questions of the import window in a real DOM - the REAL ImportModal, the server played by the test from the samples of the contract (c3q_*.json).
// Every frame of the approved mock v7 (artifacts/design-import): t1, t1b, t2, t4, t5, t5b, t6, t6b, t6c, t7, t7b, t8 + identity_bulk (ib) at 1280 and 375; the behaviour: the re-count with `decisions`
// (the body of the request), the stale answer, QUESTIONS_PENDING / QUESTIONS_CHANGED, «К следующему вопросу», the keyboard, a failed re-count.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const Q = require("./helpers/import-questions-fake.cjs");

const ctx = setup(test);
const SHOTS = process.env.R1_IMPORT_SHOTS || "";
const text = (s) => String(s ?? "").replace(/[\s ]+/g, " ").trim();
const dialog = (page) => page.locator('[role="dialog"]');
const body = async (page) => text(await dialog(page).innerText());
const clone = (value) => JSON.parse(JSON.stringify(value));
const isPreview = (c) => c.path === "/auth/org/import/preview";
const isCommit = (c) => c.path === "/auth/org/import/commit";
const NEXT = "[aria-busy=\"true\"]";

/** The human's path: the window, the file, «Далее» - the step «Проверка» with the server's first answer. */
async function open(base, { width = 1280, height = 0, answer, commit, states } = {}) {
  const h = height || (width === 375 ? 3600 : 2600);
  const run = await openPage(ctx.browser, "import.entry.tsx", answer || Q.server(base, { commit, states }), { width, height: h });
  await run.page.evaluate(() => window.mount());
  await run.page.setInputFiles('input[type="file"]', { name: "import.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await run.page.getByRole("button", { name: "Далее" }).click();
  await run.page.waitForSelector('[data-testid="import-counters"], [data-testid="import-errors"]');
  return run;
}
const cards = (page) => page.locator('[data-testid="import-question"]');
const folded = (page) => page.locator('[data-testid="import-question-folded"]');
const counters = async (page) => (await page.locator('[data-testid="import-counters"] li').allInnerTexts()).map(text);
/** Waits until the screen has its server's answer to the last answer (the count is no longer busy). */
async function settle(page) { await page.waitForSelector(NEXT, { state: "detached", timeout: 8000 }); }
async function pick(scope, label) { await scope.locator("label", { hasText: label }).first().click(); }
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
    const areas = scope.querySelectorAll('[data-testid="import-questions"], [data-testid="import-presumed"], [data-testid="import-warnings-folded"], [data-testid="import-left"], [data-testid="import-changed"], [data-testid="import-recalc-error"]');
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

// ── the bases of the frames ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const IDENTITY = () => Q.load("preview_identity");
/** More questions of the same kinds (t4): copies with their own id and name. */
function manyQuestions(n) {
  const base = IDENTITY();
  const one = base.questions[0]; const two = base.questions[1];
  const names = ["Бахтиёр Абдуллаев", "Мадина Хасанова", "Севинч Орипова", "Тимур Алиев", "Нодира Рахимова", "Фаррух Назаров", "Жамшид Султонов", "Гулнора Эшмуродова"];
  base.questions = names.slice(0, n).map((name, i) => {
    const q = clone(i % 3 === 2 ? two : one);
    q.id = `${q.id.slice(0, 10)}-${i}`; q.title = name; q.subtitle = `строка ${16 + i * 3}`; q.rows = [16 + i * 3];
    for (const [k, v] of Object.entries(q.summary)) q.summary[k] = v.replace(/^[^—]+/, `${name} `);
    return q;
  });
  base.counts.students_pending = n; base.counts.students_enrolled = 23 - 3;
  return base;
}
const PAIR = () => Q.load("preview_file_pair");
const TRIPLE = () => Q.load("preview_file_triple");
const BULK = () => Q.load("preview_second_group_bulk");
const PRESUMED = () => { const base = Q.load("preview_presumed"); for (const one of base.presumed) one.state_text = ""; return base; };
const IBULK = () => Q.load("preview_identity_bulk");
/** t8: everything on one screen. */
function everything() {
  const base = BULK();
  const identity = IDENTITY().questions[0];
  base.questions.push(identity);
  const presumed = PRESUMED();
  base.presumed = presumed.presumed; base.presumed_texts = presumed.presumed_texts;
  base.issues = IDENTITY().issues; base.skipped = IDENTITY().skipped;
  base.counts.students_pending = 19;
  return base;
}

for (const width of [1280, 375]) {
  test(`(${width}) t1b: a card before the answer - the comparison, the question, two options as rows, no second step; the footer says what is left; «Подтвердить импорт» is off`, async () => {
    const { page, errors } = await open(IDENTITY(), { width });
    assert.equal(text(await page.locator('[data-testid="import-questions"] h4').innerText()), "Нужно ваше решение · 2 вопроса");
    const first = cards(page).first();
    assert.equal(await first.locator("h5").innerText(), "Джамшид Каримов");
    const compare = text(await first.locator("dl").innerText());
    assert.equal(compare, "В файле Математика 7 · +998 90 123 45 67 · 7 класс В центре Математика 8 · телефон не указан · 8 класс · добавлен 12.09.2026");
    assert.equal(text(await first.locator("p").first().innerText()), "Это один и тот же ученик?");
    assert.deepEqual((await first.locator("label").allInnerTexts()).map(text), ["Да, это он", "Нет, это другой ученик Создадим для него новую карточку"]);
    assert.equal(await first.locator('[data-testid="import-second-step"]').count(), 0);
    assert.equal(await page.getByRole("radio", { checked: true }).count(), 0, "no answer is chosen for the person");
    assert.equal(text(await page.locator('[data-testid="import-left"]').innerText()), "Осталось ответить: 2 К следующему вопросу");
    assert.equal(await page.getByRole("button", { name: "Подтвердить импорт" }).isDisabled(), true);
    assert.deepEqual(await counters(page), ["16 Будет добавлено", "4 Уже в группах", "2 Будет пропущено"]);
    await measure(page, width); await shot(page, "t1b", width);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) t1: «Да, это он» opens the second step INSIDE the same card; the warnings are folded to one line while a question waits`, async () => {
    const base = manyQuestions(3);
    const { page, calls, errors } = await open(base, { width });
    // the first card is answered «other» and folds on its place (t1: «… — это он, добавим …» is a folded line with «Изменить»)
    await pick(cards(page).nth(0), "Нет, это другой ученик");
    await settle(page);
    assert.equal(await folded(page).count(), 1);
    assert.match(text(await folded(page).first().innerText()), /другой ученик, создадим новую карточку Изменить$/);
    // the second card: «Да, это он» -> the second step appears in the same card, the card does not fold
    const open2 = cards(page).first();
    await pick(open2, "Да, это он");
    assert.equal(await open2.locator('[data-testid="import-second-step"]').count(), 1);
    assert.equal(text(await open2.locator('[data-testid="import-second-step"] p').first().innerText()), "Он уже ходит в «Математика 8». Добавить его и в «Математика 7»?");
    assert.deepEqual((await open2.locator('[data-testid="import-second-step"] label').allInnerTexts()).map(text), ["Да — будет ходить в обе группы и платить за обе", "Нет — оставить только в «Математика 8»"]);
    await settle(page);
    // still unanswered at the server (the second step is not taken): the card stays open, the count is the server's
    assert.equal(await cards(page).first().getAttribute("data-answered"), "false");
    // warnings: one folded line (the count is the number of lines), closed by default, `aria-expanded`
    const fold = page.locator('[data-testid="import-warnings-folded"] button');
    assert.equal(text(await fold.innerText()), "Предупреждения: 1");
    assert.equal(await fold.getAttribute("aria-expanded"), "false");
    assert.equal(await page.locator('[data-testid="import-warnings"]').count(), 0);
    await fold.click();
    assert.equal(await fold.getAttribute("aria-expanded"), "true");
    assert.match(text(await page.locator('[data-testid="import-warnings"]').innerText()), /у группы нет цены/);
    await fold.click();
    assert.equal(await page.locator('[data-testid="import-warnings"]').count(), 0);
    await measure(page, width); await shot(page, "t1", width);
    assert.equal(previews(calls).length >= 3, true);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) t2: all answered - the cards are folded lines with the server's summary and «Изменить»; the warnings open as the one yellow notice; the button is on`, async () => {
    const base = IDENTITY();
    const { page, calls, errors } = await open(base, { width });
    const one = `[data-question-id="${base.questions[0].id}"]`;
    const two = `[data-question-id="${base.questions[1].id}"]`;
    await pick(page.locator(one), "Да, это он");
    await pick(page.locator(one), "Да — будет ходить в обе группы и платить за обе");
    await pick(page.locator(two), "Нет, это другой ученик");
    await settle(page);
    assert.equal(await page.getByRole("button", { name: "Подтвердить импорт" }).isEnabled(), true);
    assert.equal(await page.locator('[data-testid="import-left"]').count(), 0);
    assert.equal(await page.locator('[data-testid="import-warnings-folded"]').count(), 0, "nothing waits: the warnings are open");
    assert.match(text(await page.locator('[data-testid="import-warnings"]').innerText()), /Математика 7: у группы нет цены/);
    assert.deepEqual(await counters(page), ["18 Будет добавлено", "4 Уже в группах", "2 Будет пропущено"], "the counters are the server's: 16 + 2 answered");
    // the card with a note under its answer (two students with one name) stays open for reading; the next click elsewhere folds it
    assert.equal(await page.locator(`${two}[data-testid="import-question"]`).count(), 1);
    await page.locator('[data-testid="import-questions"] h4').click();
    assert.deepEqual((await folded(page).allInnerTexts()).map(text), [
      "Джамшид Каримов — это он, будет ходить в обе группы Изменить",
      "Мадина Юсупова — другой ученик, создадим новую карточку Изменить",
    ]);
    assert.equal(await cards(page).count(), 0);
    const last = decisions(previews(calls).at(-1));
    assert.deepEqual(last.answers, { [base.questions[0].id]: { choice: "same", second_step: "add" }, [base.questions[1].id]: { choice: "other" } });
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

  test(`(${width}) t5: a pair in the file - two options; «Да, один ученик» sends the partition [[2,3]], the server's summary folds the card`, async () => {
    const { page, calls, errors } = await open(PAIR(), { width });
    const card = cards(page).first();
    assert.equal(text(await card.locator("h5").innerText()), "Иванов Иван указан в файле дважды");
    assert.deepEqual((await card.locator("label").allInnerTexts()).map(text), ["Да, один ученик", "Нет, это разные ученики Создадим обоих"]);
    await measure(page, width); await shot(page, "t5", width);
    await pick(card, "Нет, это разные ученики");
    await settle(page);
    const sent = decisions(previews(calls).at(-1));
    assert.deepEqual(Object.values(sent.answers), [{ partition: [[2], [3]] }]);
    assert.match(text(await folded(page).first().innerText()), /^Иванов Иван — разные ученики, создадим обоих Изменить$/);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) t5b: one name in three rows - a choice per row from the second, the result in words from the server; the partition is built from the choices`, async () => {
    const answered = Q.load("preview_file_triple_answered").questions[0];
    const base = TRIPLE();
    const { page, calls, errors } = await open(base, { width, states: { [base.questions[0].id]: answered.state_text } });
    const card = cards(page).first();
    assert.equal(text(await card.locator("h5").innerText()), "Иванов Иван указан в файле 3 раза");
    assert.equal(text(await card.locator("dl").innerText()), "Строка 2 7-Б · +998 90 123 45 67 Строка 5 7-Б · телефона нет Строка 9 8-А · +998 93 111 22 33");
    const groups = await card.locator('[role="radiogroup"]').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, " ").trim()));
    assert.deepEqual(groups, ["Тот же, что в строке 2 Другой ученик", "Тот же, что в строке 2 Другой ученик Тот же, что в строке 5"]);
    await pick(card.locator('[role="radiogroup"]').nth(0), "Тот же, что в строке 2");
    await settle(page);
    const afterHalf = decisions(previews(calls).at(-1));
    assert.deepEqual(afterHalf?.answers ?? {}, {}, "not every row is chosen yet: no partition is sent");
    await pick(card.locator('[role="radiogroup"]').nth(1), "Другой ученик");
    await settle(page);
    const sent = decisions(previews(calls).at(-1));
    assert.deepEqual(Object.values(sent.answers), [{ partition: [[2, 5], [9]] }]);
    // the card is answered at the server and stays open for the person to read the result (the choices per row)
    assert.equal(text(await page.locator('[data-testid="import-question-state"]').innerText()), "Строки 2 и 5 — один ученик, строка 9 — другой: создадим двух учеников");
    await measure(page, width); await shot(page, "t5b", width);
    // «Изменить» appears when the person goes on (another answer or «К следующему вопросу»)
    assert.deepEqual(errors, []);
  });

  test(`(${width}) t5b: the third row may join the second («Тот же, что в строке 5») - [[2],[5,9]]`, async () => {
    const { page, calls } = await open(TRIPLE(), { width });
    const card = cards(page).first();
    await pick(card.locator('[role="radiogroup"]').nth(0), "Другой ученик");
    await pick(card.locator('[role="radiogroup"]').nth(1), "Тот же, что в строке 5");
    await settle(page);
    assert.deepEqual(Object.values(decisions(previews(calls).at(-1)).answers), [{ partition: [[2], [5, 9]] }]);
  });

  test(`(${width}) t6: a bulk question - one block for all: three options, «Выбрать по одному» is a choice among them`, async () => {
    const { page, errors } = await open(BULK(), { width });
    const card = cards(page).first();
    assert.equal(text(await card.locator("h5").innerText()), "18 учеников из файла уже ходят в другие группы");
    assert.deepEqual((await card.locator("label").allInnerTexts()).map(text), ["Да, всех — каждый будет ходить в обе группы и платить за обе", "Нет, никого не добавлять", "Выбрать по одному"]);
    assert.equal(await card.locator('[role="switch"]').count(), 0, "the switches are off the screen until «Выбрать по одному»");
    assert.deepEqual(await counters(page), ["3 Будет добавлено", "0 Уже в группах", "1 Будет пропущено"]);
    await measure(page, width); await shot(page, "t6", width);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) t6b / t6c: «Выбрать по одному» - the switches are off, «Выбрано 0 из 18» is the server's line; three switched on - «Выбрано 3 из 18», the rows go in the request; «Ещё 14» opens the rest in the flow`, async () => {
    const { page, calls, errors } = await open(BULK(), { width });
    const card = cards(page).first();
    await pick(card, "Выбрать по одному");
    await settle(page);
    assert.equal(await card.locator('[role="switch"]').count(), 4);
    assert.equal(await card.locator('[role="switch"][aria-checked="true"]').count(), 0);
    assert.equal(text(await card.locator('[data-testid="import-question-state"]').innerText()), "Выбрано 0 из 18");
    assert.equal(text(await card.getByRole("button", { name: /^Ещё/ }).innerText()), "Ещё 14");
    assert.equal(text(await card.locator("li").first().innerText()), "Азиз Рахимов · Физика 9 → Английский 9");
    assert.deepEqual(decisions(previews(calls).at(-1)).answers[BULK().questions[0].id], { choice: "by_one", selected_rows: [] });
    await measure(page, width); await shot(page, "t6b", width);
    await card.locator('[role="switch"]').nth(0).click();
    await card.locator('[role="switch"]').nth(1).click();
    await card.locator('[role="switch"]').nth(3).click();
    await settle(page);
    assert.equal(text(await card.locator('[data-testid="import-question-state"]').innerText()), "Выбрано 3 из 18");
    assert.deepEqual(decisions(previews(calls).at(-1)).answers[BULK().questions[0].id], { choice: "by_one", selected_rows: [4, 5, 7] });
    assert.equal(await card.locator('[role="switch"][aria-checked="true"]').count(), 3);
    assert.equal(await cards(page).count(), 1, "the card with the switches stays open while the person works in it");
    await measure(page, width); await shot(page, "t6c", width);
    await card.getByRole("button", { name: /^Ещё/ }).click();
    assert.equal(await card.locator('[role="switch"]').count(), 18);
    assert.equal(await card.getByRole("button", { name: /^Ещё/ }).count(), 0);
    await measure(page, width);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) t7: «Считаем теми же учениками: N» - one folded line with its caption (both the server's), nothing opens by itself`, async () => {
    const { page, errors } = await open(PRESUMED(), { width });
    const fold = page.locator('[data-testid="import-presumed"] > button');
    assert.equal(text(await fold.innerText()), "Считаем теми же учениками: 6");
    assert.equal(await fold.getAttribute("aria-expanded"), "false");
    assert.equal(text(await page.locator('[data-testid="import-presumed"] > p').innerText()), "совпало имя, они уже в этой группе");
    assert.equal(await page.locator('[data-testid="import-presumed"] input').count(), 0);
    assert.equal(await page.locator('[data-testid="import-left"]').count(), 0, "no question waits: «Подтвердить импорт» is on");
    assert.equal(await page.getByRole("button", { name: "Подтвердить импорт" }).isEnabled(), true);
    await measure(page, width); await shot(page, "t7", width);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) t7b: opened - the search by name, the explanation, the rows with «Другой ученик» / «Отменить»; the choice goes in \`overrides\`, the server's words «— создадим новую карточку» come back; «Ещё 1»`, async () => {
    const { page, calls, errors } = await open(PRESUMED(), { width });
    const fold = page.locator('[data-testid="import-presumed"] > button');
    await fold.click();
    assert.equal(await fold.getAttribute("aria-expanded"), "true");
    const area = page.locator('[data-testid="import-presumed"]');
    assert.equal(await area.getByRole("textbox", { name: "Найти по имени" }).count(), 1);
    assert.match(text(await area.innerText()), /Если это другой ученик — отметьте его, создадим новую карточку/);
    assert.equal(await area.locator("li").count(), 5);
    assert.equal(text(await area.locator("li").first().innerText()), "Али Каримов · строка 12 · Математика 7 Другой ученик");
    await area.getByRole("button", { name: /Другой ученик: Лола Юсупова/ }).click();
    await settle(page);
    assert.deepEqual(decisions(previews(calls).at(-1)).overrides, { 13: "other" });
    assert.equal(text(await area.locator("li").nth(1).innerText()), "Лола Юсупова · строка 13 · Математика 7 — создадим новую карточку Отменить");
    await measure(page, width); await shot(page, "t7b", width);
    // the search
    await area.getByRole("textbox", { name: "Найти по имени" }).fill("назаров");
    assert.deepEqual((await area.locator("li").allInnerTexts()).map(text), ["Саид Назаров · строка 15 · Математика 7 Другой ученик"]);
    await area.getByRole("textbox", { name: "Найти по имени" }).fill("");
    // «Ещё 1» opens the rest in the flow
    await area.getByRole("button", { name: "Ещё 1" }).click();
    assert.equal(await area.locator("li").count(), 6);
    // «Отменить» takes the choice back
    await area.getByRole("button", { name: /Отменить: Лола Юсупова/ }).click();
    await settle(page);
    assert.deepEqual(decisions(previews(calls).at(-1)).overrides, {});
    assert.deepEqual(errors, []);
  });

  test(`(${width}) t8: everything on one screen - a bulk question, a card, the line «Считаем теми же», the folded warnings, the reasons; the footer counts what is left`, async () => {
    const { page, errors } = await open(everything(), { width, height: width === 375 ? 4600 : 3200 });
    const order = await page.locator('[data-testid="import-questions"], [data-testid="import-presumed"], [data-testid="import-warnings-folded"], [data-testid="import-reasons"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
    assert.deepEqual(order, ["import-questions", "import-presumed", "import-warnings-folded", "import-reasons"]);
    assert.equal(text(await page.locator('[data-testid="import-questions"] h4').innerText()), "Нужно ваше решение · 2 вопроса");
    assert.equal(text(await page.locator('[data-testid="import-left"]').innerText()), "Осталось ответить: 2 К следующему вопросу");
    await measure(page, width); await shot(page, "t8", width);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) ib: «identity_bulk» - the same block as the bulk of the second group: four options; «Решить по одному» opens the ordinary cards`, async () => {
    const bulk = IBULK();
    const q = bulk.questions[0];
    const single = clone(IDENTITY().questions[0]);
    // the server's answer to «Решить по одному»: the bulk is answered (its own summary), the ordinary cards of the same students stand in its place
    const answer = (request) => {
      if (request.path !== "/auth/org/import/preview") return null;
      const d = Q.decisionsOf(request);
      if (d?.answers?.[q.id]?.choice === "by_one") {
        const out = clone(bulk);
        out.questions = [{ ...clone(q), answered: true }, single];
        out.counts.students_pending = 1;
        return { json: out };
      }
      return { json: clone(bulk) };
    };
    const { page, calls, errors } = await open(bulk, { width, answer });
    const card = cards(page).first();
    assert.equal(text(await card.locator("h5").innerText()), "12 учеников из файла совпали по имени с учениками центра из других групп");
    assert.equal(text(await card.locator("p").first().innerText()), "Это одни и те же ученики?");
    assert.deepEqual((await card.locator("label").allInnerTexts()).map(text), [
      "Да, это они — будут ходить в обе группы и платить за обе", "Да, это они — в группы из файла не добавлять",
      "Нет, это другие ученики — создадим новые карточки", "Решить по одному"]);
    assert.equal(await card.locator('[role="switch"]').count(), 0);
    await measure(page, width); await shot(page, "ib", width);
    await pick(card, "Решить по одному");
    await settle(page);
    assert.deepEqual(decisions(previews(calls).at(-1)).answers[q.id], { choice: "by_one" });
    assert.equal(await cards(page).count(), 1, "the ordinary card stands open");
    assert.equal(text(await cards(page).first().locator("h5").innerText()), "Джамшид Каримов");
    assert.equal(text(await folded(page).first().innerText()), "Решим по одному Изменить");
    await measure(page, width);
    assert.deepEqual(errors, []);
  });
}

// ── the behaviour ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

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
  let n = 0;
  const answer = async (request) => {
    if (request.path !== "/auth/org/import/preview") return null;
    const d = Q.decisionsOf(request);
    if (!d) return { json: clone(base) };
    n += 1;
    const mine = n;
    if (mine === 1) await new Promise((resolve) => setTimeout(resolve, 1500));   // the first count is slow
    const out = Q.counted(base, d);
    out.counts.students_enrolled = mine === 1 ? 901 : 902;
    return { json: out };
  };
  const { page, calls } = await open(base, { answer });
  await pick(cards(page).nth(0), "Нет, это другой ученик");
  await page.waitForFunction(() => document.querySelector('[data-testid="import-counters"]')?.closest('[aria-busy="true"]'));
  await page.waitForTimeout(600);                                   // the first request is in the air
  await pick(cards(page).nth(1), "Нет, это другой ученик");        // the second answer: the first count is dropped, a new one starts
  await settle(page);
  assert.deepEqual((await counters(page))[0], "902 Будет добавлено");
  await page.waitForTimeout(1300);                                  // the slow first answer arrives now
  assert.deepEqual((await counters(page))[0], "902 Будет добавлено", "the stale answer did not overwrite the fresh one");
  assert.equal(previews(calls).length, 3);
});

test("the numbers and lists of the screen are the server's: the counters, the reasons and the warnings change only with its answer", async () => {
  const base = IDENTITY();
  const { page } = await open(base);
  const before = await counters(page);
  await pick(cards(page).nth(0), "Нет, это другой ученик");
  // at once nothing is added up: the numbers stand until the server answers
  assert.deepEqual(await counters(page), before);
  await settle(page);
  assert.deepEqual(await counters(page), ["17 Будет добавлено", "4 Уже в группах", "2 Будет пропущено"]);
  assert.equal(text(await page.locator('[data-testid="import-reason"] summary').first().innerText()), "Физика 9 — идёт урок, загрузите файл после урока · 2 ученика");
});

test("QUESTIONS_PENDING of the write: the person stays on «Проверка», the questions of the answer stand, nothing is written", async () => {
  const base = IDENTITY();
  const pending = Q.load("commit_questions_pending");
  const { page, calls } = await open(base, { commit: () => ({ json: pending }) });
  await pick(cards(page).nth(0), "Нет, это другой ученик");
  await pick(cards(page).nth(1), "Нет, это другой ученик");
  await settle(page);
  await page.getByRole("button", { name: "Подтвердить импорт" }).click();
  await page.waitForTimeout(300);
  await settle(page);
  assert.equal(calls.filter(isCommit).length, 1);
  assert.deepEqual(Object.keys(decisions(calls.filter(isCommit)[0]).answers).length, 2, "the write carries the same decisions");
  assert.equal(await page.locator('[data-testid="import-outcome"]').count(), 0, "not the step «Готово»");
  assert.equal(await page.locator('[data-testid="import-errors"]').count(), 0, "not a defect of the file");
  assert.equal(await page.locator('[data-testid="import-changed"]').count(), 0, "PENDING has no line of its own");
  assert.match(await body(page), /Проверьте данные перед записью/);
  assert.equal(await page.locator('[data-testid="import-questions"]').count(), 1);
});

test("QUESTIONS_CHANGED of the write: ONE line «Данные в центре изменились — ответьте ещё раз», the actual questions, the answers of the questions that are gone are dropped, a re-count follows", async () => {
  const base = IDENTITY();
  const changed = Q.load("commit_questions_changed");
  // the data changed: the second question has another id now
  changed.questions[1].id = "f".repeat(64);
  const { page, calls } = await open(base, { commit: () => ({ json: changed }) });
  await pick(cards(page).nth(0), "Нет, это другой ученик");
  await pick(cards(page).nth(1), "Нет, это другой ученик");
  await settle(page);
  await page.getByRole("button", { name: "Подтвердить импорт" }).click();
  await page.waitForSelector('[data-testid="import-changed"]');
  assert.equal(text(await page.locator('[data-testid="import-changed"]').innerText()), "Данные в центре изменились — ответьте ещё раз");
  assert.equal(await page.locator('[data-testid="import-outcome"]').count(), 0);
  assert.equal(await page.locator('[data-testid="import-changed"]').count(), 1, "one line");
  await settle(page);
  const recount = decisions(previews(calls).at(-1));
  assert.deepEqual(Object.keys(recount.answers), [base.questions[0].id], "the answer to the question that is gone is not sent again");
  // the next answer clears the line
  await pick(cards(page).first(), "Нет, это другой ученик");
  assert.equal(await page.locator('[data-testid="import-changed"]').count(), 0);
});

test("the write with all answered and the server writing: the step «Готово»; a result with rows still waiting is NOT «Готово»", async () => {
  const base = IDENTITY();
  const { page } = await open(base);
  await pick(cards(page).nth(0), "Нет, это другой ученик");
  await pick(cards(page).nth(1), "Нет, это другой ученик");
  await settle(page);
  await page.getByRole("button", { name: "Подтвердить импорт" }).click();
  await page.waitForSelector('[data-testid="import-outcome"]');
  assert.match(text(await page.locator('[data-testid="import-outcome"]').innerText()), /^Добавлено \d+ из \d+/);

  // a (wrong) ok:true with `students_pending` > 0 never opens «Готово»
  const odd = await open(base, { commit: (d, r, state) => ({ json: { ...state, ok: true, credentials: [], created_groups: [], issues: [], counts: { ...state.counts, students_pending: 2 } } }) });
  await pick(cards(odd.page).nth(0), "Нет, это другой ученик");
  await pick(cards(odd.page).nth(1), "Нет, это другой ученик");
  await settle(odd.page);
  await odd.page.getByRole("button", { name: "Подтвердить импорт" }).click();
  await odd.page.waitForTimeout(500);
  assert.equal(await odd.page.locator('[data-testid="import-outcome"]').count(), 0);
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
  const { page } = await open(BULK());
  await pick(cards(page).first(), "Выбрать по одному");
  await settle(page);
  const first = page.getByRole("switch", { name: /Азиз Рахимов/ });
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

test("an error of the net while counting: ONE line with «Повторить», the answers stay, «Подтвердить импорт» is off; the retry counts again", async () => {
  const base = IDENTITY();
  let broken = true;
  const answer = (request) => {
    if (request.path !== "/auth/org/import/preview") return null;
    const d = Q.decisionsOf(request);
    if (!d) return { json: clone(base) };
    if (broken) return { status: 503, json: { detail: { code: "UNAVAILABLE", message: "Сервис недоступен" } } };
    return { json: Q.counted(base, d) };
  };
  const { page, calls } = await open(base, { answer });
  await pick(cards(page).nth(0), "Нет, это другой ученик");
  await page.waitForSelector('[data-testid="import-recalc-error"]');
  assert.equal(await page.locator('[data-testid="import-recalc-error"]').count(), 1);
  assert.match(text(await page.locator('[data-testid="import-recalc-error"]').innerText()), /^Не удалось пересчитать — ваши ответы сохранены Повторить$/);
  assert.equal(await cards(page).first().getByRole("radio", { checked: true }).count(), 1, "the answer is not lost");
  assert.equal(await page.getByRole("button", { name: "Подтвердить импорт" }).isDisabled(), true);
  broken = false;
  await page.getByRole("button", { name: "Повторить" }).click();
  await page.waitForSelector('[data-testid="import-recalc-error"]', { state: "detached" });
  await settle(page);
  assert.deepEqual((await counters(page))[0], "17 Будет добавлено");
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
