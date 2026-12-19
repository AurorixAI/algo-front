// READY-1 ALGO-80 step 5 (the mock v9, frames s1-s6): the list «Проверьте совпадения» of the import window in a real DOM - the REAL ImportModal, the server played by the test from the SAMPLES OF THE SERVER
// (tests/fixtures/logB/c3v_*.json, copied from auth-service-rp): every text and every counter on the screen is the server's (the fake writes none of its own).
// Frames at 1280 and 375: nothing to check, one row of comparison, 18 short rows before / after «Добавить всех», the mixed list, the default answer, everything answered, the refusal QUESTIONS_CHANGED,
// the write on its way, the admin without the right to money, long names; the behaviour: the body of the request (`decisions`), the ready maps of the actions, «Отменить», the answers kept, the three refusals,
// «К следующему», the keyboard, a failed count, the words of the screen.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const Q = require("./helpers/import-matches-fake.cjs");
const Fr = require("./helpers/import-frames.cjs");

const ctx = setup(test);
const SHOTS = process.env.R1_IMPORT_SHOTS || "";
const { plain: text } = require("./helpers/server-words.cjs");
const dialog = (page) => page.locator('[role="dialog"]');
const body = async (page) => text(await dialog(page).innerText());
const clone = Q.clone;
const isPreview = (c) => c.path === "/auth/org/import/preview";
const previews = (calls) => calls.filter(isPreview);
const commits = (calls) => calls.filter((c) => c.path === "/auth/org/import/commit");
const decisions = (call) => Q.decisionsOf(call);
const BUSY = '[aria-busy="true"]';
const COMMIT = "Подтвердить импорт";

const S1 = () => Q.load("preview_s1_repeat");
const S2 = () => Q.load("preview_s2_matches");
const S3 = () => Q.load("preview_s3_group_a");
const S4 = () => Q.load("preview_s4_second_all");
const S5 = () => Q.load("preview_s5_answered");
const S6 = () => Q.load("preview_s6_default_changed");
const CHANGED = () => Q.load("commit_questions_changed");
const PENDING = () => Q.load("commit_questions_pending");
const INVALID = () => Q.load("commit_questions_invalid");

/** The human's path: the window, the file, «Далее» - the step «Проверка» with the server's first answer. */
async function open(base, { width = 1280, height = 0, after, commit, answer } = {}) {
  const h = height || (width === 375 ? 4200 : 3200);
  const run = await openPage(ctx.browser, "import.entry.tsx", answer || Q.server(base, { after, commit }), { width, height: h });
  await run.page.evaluate(() => window.mount());
  await run.page.setInputFiles('input[type="file"]', { name: "import.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await run.page.getByRole("button", { name: "Далее" }).click();
  await run.page.waitForSelector('[data-testid="import-counters"], [data-testid="import-errors"]');
  return run;
}
const card = (page, row) => page.locator(`[data-testid="import-match"][data-row="${row}"]`);
const folded = (page, row) => (row ? page.locator(`[data-testid="import-match-folded"][data-row="${row}"]`) : page.locator('[data-testid="import-match-folded"]'));
const shortRow = (page, row) => page.locator(`[data-testid="import-short"][data-row="${row}"]`);
const settle = (page) => page.waitForSelector(BUSY, { state: "detached", timeout: 8000 });
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The option whose words are exactly `label` (the answer of the person is a click on its row). */
const pick = (scope, label) => scope.locator("label").filter({ hasText: new RegExp(`^\\s*${esc(label)}\\s*$`) }).first().click();
const pickShort = (scope, label) => scope.getByRole("radio", { name: new RegExp(`^${esc(label)}( — |$)`) }).click();
const counters = async (page) => (await page.locator('[data-testid="import-counters"] li').allInnerTexts()).map(text);
const shot = async (page, name, width) => { assert.doesNotMatch(await body(page), Q.PLACEHOLDER_WORDS, `${name}-${width}: a raw template of the sample on the screen (39.3)`); if (SHOTS) { await page.mouse.move(0, 0); await page.waitForTimeout(450); await dialog(page).screenshot({ path: `${SHOTS}/${name}-${width}.png` }); } };
const countersOf = (c) => [`${c.students_enrolled} Будет добавлено`, `${c.students_unchanged} Уже в группах`, `${c.students_skipped} Будет пропущено`, ...(c.students_pending > 0 ? [`${c.students_pending} Нужен ответ`] : [])];
const left = async (page) => text(await page.locator('[data-testid="import-left"] span').innerText());
const COMMIT_BUTTON = (page) => page.getByRole("button", { name: COMMIT });
const FOLD = "already_here";
const NEW = "Новый ученик";
/** The rows of a plan of the samples (the numbers and the ids come from the sample): `A` one similar student, `B` two, `T` the twin in the file, `X` / `Y` the short rows. */
const W = (sample = Q.load("preview_s2_matches")) => {
  const r = (pred) => sample.review.find(pred);
  const shorts = sample.review.filter((x) => x.view === "short");
  return { sample, A: r((x) => x.situation === "similar" && x.options.length === 2), B: r((x) => x.situation === "similar" && x.options.length === 3), T: r((x) => x.situation === "similar_row"), X: shorts[0], Y: shorts[1], fold: sample.review.filter((x) => x.situation === FOLD) };
};
const labelOf = (row, key) => row.options.find((o) => o.key === key).label;
/** The person answers every row that waits: «Новый ученик» to the cards, «Не добавлять» to the two short rows. */
async function answerAll(page, w) {
  for (const row of [w.A, w.B, w.T]) { await pick(card(page, row.row), NEW); await settle(page); }
  for (const row of [w.X, w.Y]) { await pickShort(shortRow(page, row.row), "Не добавлять"); await settle(page); }
}
const SKIP_SHORT = (w) => ({ [w.X.row]: { who: null, second_group: "skip" }, [w.Y.row]: { who: null, second_group: "skip" } });

/** Nothing leaves the window sideways, nothing of the list scrolls by itself, the words are 12 px and more, a control is 44 px and more. */
async function measure(page) {
  const bad = await page.evaluate(() => {
    const out = [];
    const scope = document.querySelector('[role="dialog"]');
    const box = scope.getBoundingClientRect();
    scope.querySelectorAll("*").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && (r.right > box.right + 1 || r.left < box.left - 1)) out.push(`out:${el.tagName}.${String(el.className).slice(0, 40)}`);
    });
    if (document.documentElement.scrollWidth > window.innerWidth) out.push("page scrolls sideways");
    const list = scope.querySelector('[data-testid="import-matches"]');
    list?.querySelectorAll("*").forEach((el) => { const o = getComputedStyle(el); if (/(auto|scroll)/.test(o.overflowX + o.overflowY) && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) out.push(`scroll:${el.tagName}.${String(el.className).slice(0, 30)}`); });
    const areas = scope.querySelectorAll('[data-testid="import-matches"], [data-testid="import-counters"], [data-testid="import-left"], [data-testid="import-changed"]');
    areas.forEach((area) => {
      const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!node.textContent.trim()) continue;
        const size = parseFloat(getComputedStyle(node.parentElement).fontSize);
        if (size < 12) out.push(`font:${size}:${node.textContent.trim().slice(0, 30)}`);
      }
      area.querySelectorAll('button, [role="radio"], label').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height < 43.5) out.push(`target:${el.tagName}:${Math.round(r.height)}:${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30)}`);
      });
    });
    return out.slice(0, 8);
  });
  assert.deepEqual(bad, []);
}

/** The words of the screen's own frame: everything else visible in the list is a word of the sample. */
const FRAME_WORDS = ["Проверьте совпадения", "Изменить", "Ещё", "Найти по имени", "Отменить", "Совпадения проверены", "Применено", "Осталось ответить", "К следующему", "Предупреждения", "Повторить", "В файле", "строка", "Нужен ответ", "Будет добавлено", "Уже в группах", "Будет пропущено", "Будут пропущены", "Скачать отчёт"];
const wordsOf = (...samples) => {
  const out = [];
  const take = (value) => { if (typeof value === "string") { if (text(value)) out.push(value); /* an empty `note` / `hint` of the server is no word: it would split the text into letters */ } else if (Array.isArray(value)) value.forEach(take); else if (value && typeof value === "object") Object.values(value).forEach(take); };
  samples.forEach((sample) => { take(sample.review); take(sample.situations); take(sample.issues); take(sample.skipped); });
  return out;
};
/** The text of the list with every word of the server and of the frame taken out: what is left is the numbers and the signs only. */
async function ownText(page, ...samples) {
  let rest = text(await page.locator('[data-testid="import-matches"]').innerText());
  for (const word of [...wordsOf(...samples), ...FRAME_WORDS].sort((a, b) => b.length - a.length)) rest = rest.split(text(word)).join(" ");
  return rest.replace(/[\d\s·:«»—→().,+/-]/g, "");
}

// ── frames ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const afterFirst = (w, next) => (d) => (d.answers?.[String(w.A.row)]?.who ? next : null);

for (const width of [1280, 375]) {
  test(`(${width}) s1: the same file again - no title, no «Нужен ответ», ONE folded line «Уже в этой группе: N — повторно не добавляем»; 80.2: nothing to add - the main button is «Закрыть»`, async () => {
    const base = S1();
    const { page, errors } = await open(base, { width });
    assert.equal(await page.locator('[data-testid="import-matches"]').count(), 1);
    assert.ok(!(await body(page)).includes("Проверьте совпадения"), "nothing to check: no title");
    assert.ok(!(await body(page)).includes("Нужен ответ"), "no fourth counter");
    assert.deepEqual(await counters(page), countersOf(base.counts));
    assert.equal(text(await page.locator('[data-testid="import-already"]').innerText()), base.situations[0].title);
    assert.equal(await page.locator('[data-testid="import-already"] button[aria-expanded]').getAttribute("aria-expanded"), "false");
    assert.equal(await page.locator('[data-testid="import-match"]').count(), 0, "the rows are inside the fold");
    assert.equal(await page.locator('[data-testid="import-left"]').count(), 0);
    assert.equal(await COMMIT_BUTTON(page).count(), 0, "80.2: nothing to add - no «Подтвердить импорт»");
    assert.equal(await page.getByRole("button", { name: "Закрыть", exact: true }).filter({ hasText: "Закрыть" }).isDisabled(), false, "the main button is «Закрыть» and works");
    await measure(page); await shot(page, "s1", width);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) s2: the list - the groups of the server with their counts and notes, the ready actions, the cards, the short rows, the fold of the default; the footer counts what is left; the write is off`, async () => {
    const base = S2();
    const w = W(base);
    const { page, errors } = await open(base, { width });
    // S-Z 5: the heading line is gone (the window is titled, the group is bold); the area keeps its name for the reader
    assert.equal(await page.locator("h4", { hasText: "Проверьте совпадения" }).count(), 0);
    assert.equal(await page.locator('[data-testid="import-matches"]').getAttribute("aria-label"), "Проверьте совпадения");
    assert.deepEqual(await counters(page), countersOf(base.counts));
    assert.equal(await page.locator('[data-testid="import-counters"] li[data-testid="import-pending"]').count(), 1);
    const listed = base.situations.filter((x) => x.key !== FOLD);
    const groups = page.locator('[data-testid="import-group"]');
    assert.equal(await groups.count(), listed.length);
    for (const [i, one] of listed.entries()) {
      const group = groups.nth(i);
      assert.equal(text(await group.locator("h5").first().innerText()), `${one.title} · ${one.count}`);
      if (one.note) assert.ok((await group.innerText()).includes(one.note));
      assert.ok(one.actions.every((a) => Object.keys(a.answers).length <= 2), "the sample's maps cover 1-2 rows");
      assert.equal(await group.locator('[data-testid="import-actions"]').count(), 0, `${one.key}: no mass buttons over a map of 1-2 rows (39.4)`);
    }
    assert.equal(text(await page.locator('[data-testid="import-already"]').innerText()), base.situations.find((x) => x.key === FOLD).title);
    // the card of a row: the name, «строка N · группа», «В файле» and every «В центре …» line, the options of the server
    for (const row of [w.A, w.B, w.T]) {
      const c = card(page, row.row);
      const t = text(await c.innerText());
      assert.ok(t.includes(row.full_name) && t.includes(`строка ${row.row} · ${row.group}`), `${row.row}: header`);
      assert.ok(t.includes(text(`В файле ${row.file_line}`)), `${row.row}: file line`);
      for (const similar of row.similar) assert.ok(t.includes(text(`${similar.label} ${similar.text}`)), `${row.row}: ${similar.label}`);
      assert.deepEqual((await c.locator("label").allInnerTexts()).map(text), row.options.map((o) => text(o.hint ? `${o.label} ${o.hint}` : o.label)), "the options of the server, with the `hint` of an option under its label");
      assert.equal(await c.locator('input[type="radio"]:checked').count(), 0, "nothing is chosen");
      assert.equal(await c.locator("[data-testid='import-result']").count(), 0, "no result line before an answer");
    }
    for (const row of [w.X, w.Y]) {
      const r = shortRow(page, row.row);
      const t = text(await r.innerText());
      assert.ok(t.includes(row.full_name) && t.includes(text(row.file_line)));
      assert.deepEqual((await r.getByRole("radio").allInnerTexts()).map(text), row.second.options.map((o) => o.label));
      assert.equal(await r.locator('[role="radio"][aria-checked="true"]').count(), 0);
    }
    assert.equal(await left(page), `Осталось ответить: ${base.counts.students_pending}`);
    assert.equal(await COMMIT_BUTTON(page).isDisabled(), true);
    assert.equal(await ownText(page, base), "", "no word of the screen's own besides the frame");
    await measure(page); await shot(page, "s2", width);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) s3: «Это он» opens the second choice INSIDE the card; the footer and the counters are the server's`, async () => {
    const base = S2();
    const w = W(base);
    const s3 = S3();
    const { page, calls } = await open(base, { width, after: afterFirst(w, s3) });
    await pick(card(page, w.A.row), labelOf(w.A, w.A.options[0].key));
    await settle(page);
    assert.deepEqual(Q.plainAnswers(decisions(previews(calls).at(-1)).answers), { [w.A.row]: { who: w.A.options[0].key, second_group: null } });
    const row = s3.review.find((r) => r.row === w.A.row);
    const second = card(page, w.A.row).locator('[data-testid="import-second"]');
    assert.equal(text(await second.locator("p").innerText()), text(row.second.question));
    assert.deepEqual((await second.locator("label").allInnerTexts()).map(text), row.second.options.map((o) => o.label));
    assert.equal(await card(page, w.A.row).locator('input[type="radio"]:checked').count(), 1, "the first choice stays, the second waits");
    assert.equal(await left(page), `Осталось ответить: ${s3.counts.students_pending}`);
    assert.deepEqual(await counters(page), countersOf(s3.counts));
    await measure(page); await shot(page, "s3", width);
  });

  test(`(${width}) s4: the group «Уже ходят в другие группы»: the map of the server goes in as it is; ONE line with the server's result_text and «Отменить»; the choice of the rows shows; «Отменить» gives the former answers back`, async () => {
    const base = Q.wide();
    const w = W(base);
    const action = base.situations.find((x) => x.key === "second_group").actions.find((a) => a.label.startsWith("Добавить всех"));
    assert.ok(Object.keys(action.answers).length >= 3, "the map covers 3 rows and more: the buttons are there (39.4)");
    const { page, calls } = await open(base, { width });
    await page.locator('[data-testid="import-group"][data-situation="second_group"]').getByRole("button", { name: action.label }).click();
    await settle(page);
    assert.deepEqual(decisions(previews(calls).at(-1)).answers, action.answers, "the answers of the request are the map of the server, nothing else");
    assert.equal(text(await page.locator('[data-testid="import-applied"]').innerText()), text(`${action.result_text} Отменить`));
    for (const row of base.review.filter((r) => r.view === "short")) assert.equal(await shortRow(page, row.row).locator('[role="radio"][aria-checked="true"]').innerText(), row.second.options[0].label);
    assert.deepEqual(await counters(page), countersOf(Q.reflect(base, { answers: action.answers }).counts), "the counters are the recounted plan's");
    await measure(page); await shot(page, "s4", width);
    await page.getByRole("button", { name: "Отменить" }).click();
    await settle(page);
    assert.deepEqual(decisions(previews(calls).at(-1)).answers, {}, "the former answers (none) are back");
    assert.equal(await page.locator('[data-testid="import-applied"]').count(), 0);
    assert.equal(await shortRow(page, w.X.row).locator('[role="radio"][aria-checked="true"]').count(), 0);
  });

  test(`(${width}) s5: everything answered - the list folds to «Совпадения проверены: N · Изменить», the button is on; «Изменить» opens the groups with the answered rows as lines`, async () => {
    const base = S5();
    const { page } = await open(base, { width });
    const n = base.review.filter((r) => r.situation !== FOLD).length;
    const line = page.locator('[data-testid="import-matches-checked"]');
    assert.equal(text(await line.innerText()), `Совпадения проверены: ${n} Изменить`);
    assert.equal(await page.locator('[data-testid="import-group"]').count(), 0);
    assert.equal(await page.locator('[data-testid="import-left"]').count(), 0);
    assert.ok(!(await body(page)).includes("Нужен ответ"));
    assert.equal(await COMMIT_BUTTON(page).isDisabled(), false);
    await measure(page); await shot(page, "s5", width);
    await line.getByRole("button", { name: "Изменить" }).click();
    assert.equal(await page.locator('[data-testid="import-group"]').count(), base.situations.filter((x) => x.key !== FOLD).length);
    const lines = base.review.filter((r) => r.view === "compare" && r.situation !== FOLD && !r.required && r.chosen_by === "answer" && r.summary);
    assert.deepEqual((await folded(page).locator("span").allInnerTexts()).map(text), lines.map((r) => text(r.summary)), "the answered cards are lines with the server's summaries");
    assert.equal(await folded(page).getByRole("button", { name: /Изменить/ }).count(), lines.length);
    await measure(page);
  });

  test(`(${width}) s6: the default answer - «Уже в этой группе» opens with the server's note, a search by name and the rows with «Это он» chosen; a changed one shows the server's result`, async () => {
    const base = S1();
    const [first, second] = base.review;
    const s6 = S6();
    const { page, calls } = await open(base, { width, after: (d) => (d.answers?.[String(second.row)]?.who === "new" ? s6 : null) });
    const fold = page.locator('[data-testid="import-already"]');
    await fold.getByRole("button", { expanded: false }).click();
    assert.ok((await fold.innerText()).includes(base.situations[0].note));
    assert.equal(await fold.getByPlaceholder("Найти по имени").count(), 1);
    assert.equal(await fold.locator('[data-testid="import-match"]').count(), base.review.length);
    for (const row of base.review) {
      assert.equal(await card(page, row.row).locator('input[type="radio"]:checked').evaluate((el) => el.closest("label").innerText.trim()), labelOf(row, row.chosen), `${row.row}: the default answer is chosen`);
      assert.equal(await card(page, row.row).locator("[data-testid='import-result']").count(), 0, "the default needs no result line");
    }
    assert.equal(await COMMIT_BUTTON(page).count(), 0, "the default needs no answer; 80.2: nothing to add - «Закрыть», not «Подтвердить импорт»");
    assert.equal(await page.getByRole("button", { name: "Закрыть", exact: true }).filter({ hasText: "Закрыть" }).isDisabled(), false);
    await fold.getByPlaceholder("Найти по имени").fill(second.full_name.split(" ")[0].toLowerCase());
    assert.equal(await fold.locator('[data-testid="import-match"]').count(), 1);
    await pick(card(page, second.row), NEW);
    await settle(page);
    assert.deepEqual(Q.plainAnswers(decisions(previews(calls).at(-1)).answers), { [second.row]: { who: "new", second_group: null } });
    // the server counted the answer «Новый ученик»: the row leaves the fold (the group is «Уже в этой группе: 1») and stands in its own group as one line of the server's words; «Изменить» opens its card with the server's result
    const answered = s6.review.find((r) => r.row === second.row);
    assert.equal(await fold.locator('[data-testid="import-match"]').count(), 0, "the row left the fold");
    assert.equal(text(await page.locator('[data-testid="import-matches-checked"]').innerText()), "Совпадения проверены: 1 Изменить", "the only row of the group is answered: the list folds");
    await page.locator('[data-testid="import-matches-checked"]').getByRole("button", { name: "Изменить" }).click();
    const line = page.locator(`[data-testid="import-match-folded"][data-row="${second.row}"]`);
    assert.equal(text(await line.innerText()), text(`${answered.summary} Изменить`));
    await line.getByRole("button", { name: "Изменить" }).click();
    assert.equal(text(await card(page, second.row).locator("[data-testid='import-result']").innerText()), answered.result);
    assert.equal(first.row !== second.row, true);
    await fold.getByPlaceholder("Найти по имени").fill("");
    await measure(page); await shot(page, "s6", width);
  });

  test(`(${width}) nothing to check: no title, no «Нужен ответ», no list; only the counters and the reasons`, async () => {
    const clean = Fr.frames().p1;
    const base = { ...clone(clean), review: [], situations: [], plan_token: "d".repeat(64) };
    const { page } = await open(base, { width });
    assert.equal(await page.locator('[data-testid="import-matches"]').count(), 0);
    const t = await body(page);
    assert.ok(!t.includes("Проверьте совпадения") && !t.includes("Нужен ответ") && !t.includes("Осталось ответить"));
    assert.deepEqual(await counters(page), countersOf(base.counts));
    assert.equal(await COMMIT_BUTTON(page).isDisabled(), false);
    await measure(page); await shot(page, "n1", width);
  });

  test(`(${width}) one row with a comparison (the sample of chain 3, server 75f2a1f: the group has no seats): the row keeps its place and the words of the server «Не добавляем — нет мест…»; nothing waits for an answer (43.1)`, async () => {
    const base = Q.read("c3_preview_ok");
    const { page } = await open(base, { width });
    assert.equal(await page.locator('[data-testid="import-matches-checked"]').count(), 0, "the row without a choice is not «checked»: the list stays open and says why the row is not added");
    assert.equal(await page.locator('[data-testid="import-match"]').count(), 0, "48.1: no card of choice while nothing is needed");
    assert.equal(await page.locator('[data-testid="import-group"]').count(), 1);
    const line = page.locator('[data-testid="import-match-folded"]');
    assert.equal(text(await line.innerText()), text(`${base.review[0].summary} Ответить`), "the row is ONE folded line of the server's words with «Ответить»");
    await line.getByRole("button", { name: "Ответить" }).click();
    assert.equal(text(await page.locator('[data-testid="import-result"]').innerText()), base.review[0].result, "opened: the words of the server about the outcome stand on the card");
    assert.equal(await page.locator('[data-testid="import-left"]').count(), 0, "no answer is needed");
    assert.equal(await COMMIT_BUTTON(page).isDisabled(), false);
    await measure(page); await shot(page, "one", width);
  });

  test(`(${width}) 18 short rows: «Для всех 18:» + two buttons of one rank, six rows and «Ещё 12»; «Добавить всех 18» fills every row, the line of the server's words keeps «Отменить», the write opens`, async () => {
    const list = Q.shortList(18);
    const { page, calls } = await open(list.before, { width, after: list.after });
    const group = page.locator('[data-testid="import-group"]');
    assert.equal(text(await group.locator("h5").first().innerText()), `${list.before.situations[0].title} · 18`);
    assert.equal(await group.locator('[data-testid="import-short"]').count(), 6);
    assert.equal(text(await group.locator('[data-testid="import-more"]').innerText()), "Ещё 12");
    const [skipAll, addAll] = list.before.situations[0].actions;
    assert.equal(text(await group.locator('[data-testid="import-actions"] p').innerText()), skipAll.scope_text);
    assert.deepEqual((await group.locator('[data-testid="import-actions"] button').evaluateAll((els) => els.map((e) => e.getAttribute("data-variant")))), ["secondary", "secondary"], "neither is the main one");
    const boxes = await group.locator('[data-testid="import-actions"] button').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width) }; }));
    if (width === 1280) assert.ok(Math.abs(boxes[0].y - boxes[1].y) <= 1, `one row ${JSON.stringify(boxes)}`);
    await measure(page); await shot(page, "s2-18", width);
    await group.getByRole("button", { name: addAll.label }).click();
    await settle(page);
    assert.deepEqual(decisions(previews(calls).at(-1)).answers, addAll.answers);
    assert.equal(text(await page.locator('[data-testid="import-applied"]').innerText()), text(`${addAll.result_text} Отменить`));
    // 37.4: the long group of short rows stays folded AFTER the mass answer too: six rows and «Ещё 12» (the screen was 2600 px high with all 18)
    assert.equal(await group.locator('[data-testid="import-short"]').count(), 6);
    assert.equal(text(await group.locator('[data-testid="import-more"]').innerText()), "Ещё 12");
    assert.equal(await group.locator('[role="radio"][aria-checked="true"]').count(), 6, "the six shown carry the choice");
    assert.equal(await page.locator('[data-testid="import-left"]').count(), 0, "nothing is left to answer");
    assert.equal(await COMMIT_BUTTON(page).isDisabled(), false);
    assert.deepEqual(await counters(page), countersOf(list.after({ answers: addAll.answers }).counts));
    await measure(page); await shot(page, "s4-18", width);
    await group.locator('[data-testid="import-more"]').click();
    assert.equal(await group.locator('[data-testid="import-short"]').count(), 18);
    assert.equal(await group.locator('[role="radio"][aria-checked="true"]').count(), 18);
    await page.evaluate(() => window.scrollTo(0, 0));
    await COMMIT_BUTTON(page).click();
    await page.waitForSelector('[data-testid="import-outcome"]');
    assert.equal(await page.evaluate(() => window.__imported), 1);
  });

  test(`(${width}) the mixed list: «Для 3 из 4 (у одного несколько вариантов):» over «Это они» and «Для всех 4:» over «Новые ученики»; the row with several options is left to the person; the rows answered speak with the recounted words`, async () => {
    const base = Q.wide();
    const w = W(base);
    const { page, calls } = await open(base, { width });
    const similar = page.locator('[data-testid="import-group"][data-situation="similar"]');
    const some = base.situations.find((x) => x.key === "similar").actions.find((a) => a.label === "Это они");
    await shot(page, "mixed-before", width);
    assert.deepEqual((await similar.locator('[data-testid="import-actions"] p').allInnerTexts()).map(text), base.situations.find((x) => x.key === "similar").actions.map((a) => a.scope_text));
    await similar.getByRole("button", { name: "Это они" }).click();
    await settle(page);
    assert.deepEqual(decisions(previews(calls).at(-1)).answers, some.answers, "only the row that has this option");
    assert.equal(await card(page, w.A.row).locator('input[type="radio"]:checked').evaluate((el) => el.closest("label").innerText.trim()), labelOf(w.A, w.A.options[0].key));
    assert.equal(await card(page, w.B.row).locator('input[type="radio"]:checked').count(), 0, "the row with several options is untouched");
    const recounted = Q.reflect(base, { answers: some.answers });
    for (const n of Object.keys(some.answers)) {
      const row = recounted.review.find((r) => r.row === Number(n));
      assert.equal(await card(page, Number(n)).locator("[data-testid='import-second']").count(), 1, `${n}: the second step of the recount is there`);
      assert.equal(text(await card(page, Number(n)).locator("[data-testid='import-second'] p").innerText()), text(row.second.question));
    }
    // 46.1: on THIS list (3 rows of comparison with «Это он» and the second question waiting, short rows, a row of the file) the second step is offered: «Добавить всех 3» / «Не добавлять никого» under ONE caption
    const asked = Object.keys(some.answers);
    assert.equal(asked.length, 3);
    const lines = similar.locator('[data-testid="import-actions-row"]');
    assert.equal(await lines.count(), 2, "«Для всех 4:» and «Для 3, у кого выбрано «Это он»:» - two captions, two rows");
    assert.deepEqual((await lines.nth(1).locator("button").allInnerTexts()).map(text), ["Добавить всех 3", "Не добавлять никого"]);
    assert.equal(text(await lines.nth(1).locator("p").innerText()), "Для 3, у кого выбрано «Это он»:");
    assert.equal(await page.locator('[data-testid="import-short"]').count(), 4, "the short rows are on the list too");
    await measure(page); await shot(page, "mixed", width);
    // «Добавить всех 3»: each row keeps its «Это он» and gets the consent; the tile «Будет добавлено» grows by 3
    const before = await counters(page);
    await similar.getByRole("button", { name: "Добавить всех 3" }).click(); await settle(page);
    const sent = decisions(previews(calls).at(-1)).answers;
    for (const n of asked) { assert.equal(sent[n].who, some.answers[n].who); assert.match(sent[n].second_group, /^add:/); }
    const after = await counters(page);
    assert.equal(Number(after[0].split(" ")[0]), Number(before[0].split(" ")[0]) + 3, `«Будет добавлено» ${before[0]} -> ${after[0]}`);
    await shot(page, "mixed-all-added", width);
  });

  test(`(${width}) 43.1 s9-lesson: the group of rows 2-3 is at a lesson - the rows STAY in the list, are asked as usual, and say the server's words «Не добавляем — идёт урок…»; only the row that truly waits is counted`, async () => {
    const base = Q.load("preview_s9_lesson");
    const { page } = await open(base, { width });
    const lesson = base.review.filter((r) => /идёт урок/.test(r.result));
    assert.deepEqual(lesson.map((r) => r.row), [2, 3]);
    for (const row of lesson) {
      assert.equal(await folded(page, row.row).count(), 1, `row ${row.row} stays in the list as a folded line (48.1)`);
      assert.ok(text(await folded(page, row.row).innerText()).includes(text(row.summary)), "the summary of the server (48.10)");
      await folded(page, row.row).getByRole("button", { name: /^Ответить/ }).click();
      assert.equal(text(await card(page, row.row).locator('[data-testid="import-result"]').innerText()), text(row.result), "the words of the server");
      assert.equal(await card(page, row.row).locator('input[type="radio"]').count(), row.options.length, "«Ответить» opens the card: the options are there");
    }
    assert.equal(await left(page), "Осталось ответить: 1", "rows 2-3 need no answer; row 7 does");
    assert.deepEqual(await counters(page), countersOf(base.counts));
    assert.equal(await COMMIT_BUTTON(page).isDisabled(), true);
    await measure(page); await shot(page, "s9-lesson", width);
  });

  test(`(${width}) 39.1 QUESTIONS_CHANGED, nothing waits after the count: the list is OPEN (no «Совпадения проверены»), the saved answers are on it, the count goes at once and the button waits for it; pressed again - the write with the NEW plan_token`, async () => {
    const base = S2();
    const w = W(base);
    const changed = Q.align(CHANGED(), base);
    const done = Q.align(S5(), base);
    const next = { ...clone(done), plan_token: "c".repeat(64) };
    const run = changedServer(base, w, changed, () => clone(next), 700);
    const { page, calls } = await open(base, { width, answer: run.answer });
    await answerAll(page, w);
    assert.equal(await COMMIT_BUTTON(page).isDisabled(), false);
    await COMMIT_BUTTON(page).click();
    await page.waitForSelector('[data-testid="import-changed"]');
    assert.equal(text(await page.locator('[data-testid="import-changed"]').innerText()), changed.issues.find((i) => i.code === "QUESTIONS_CHANGED").message);
    assert.equal(await page.locator('[data-testid="import-outcome"]').count(), 0, "nothing was written: the person stays on the list");
    assert.equal(await page.locator('[data-testid="import-errors"]').count(), 0, "the refusal of the answers is not a defect of the file");
    // the count of the saved answers is on its way (held 700 ms): the list is open, the answers are on it, the button waits
    assert.equal(await page.locator('[data-testid="import-counting"]').count(), 1, "the count is on its way at once");
    assert.equal(await page.locator('[data-testid="import-matches-checked"]').count(), 0, "no «Совпадения проверены» after a refusal");
    assert.ok((await page.locator('[data-testid="import-group"]').count()) >= 3, "the list is open");
    for (const row of [w.A, w.B, w.T]) assert.equal(await card(page, row.row).locator('input[type="radio"]:checked').evaluate((el) => el.closest("label").innerText.trim()), NEW, `${row.row}: the saved answer is on the card`);
    for (const row of [w.X, w.Y]) assert.equal(await shortRow(page, row.row).locator('[role="radio"][aria-checked="true"]').innerText(), "Не добавлять", `${row.row}: the saved answer is on the row`);
    assert.equal(await COMMIT_BUTTON(page).isDisabled(), true, "the write waits for the count");
    await measure(page); await shot(page, "changed", width);
    await settle(page);
    const again = decisions(previews(calls).at(-1));
    assert.equal(again.plan_token, changed.plan_token, "the count is for the plan the server just named");
    assert.deepEqual(Q.plainAnswers(again.answers), { [w.A.row]: { who: "new", second_group: null }, [w.B.row]: { who: "new", second_group: null }, [w.T.row]: { who: "new", second_group: null }, ...SKIP_SHORT(w) }, "every option is still there: every answer stays");
    assert.equal(await page.locator('[data-testid="import-matches-checked"]').count(), 0, "after the count too: the open list is the look at the list");
    assert.ok((await page.locator('[data-testid="import-group"]').count()) >= 3);
    assert.equal(await page.locator('[data-testid="import-left"]').count(), 0, "nothing waits");
    assert.equal(await COMMIT_BUTTON(page).isDisabled(), false, "the count came, nothing waits: the button is on");
    await COMMIT_BUTTON(page).click();
    await page.waitForSelector('[data-testid="import-outcome"]');
    assert.equal(commits(calls).length, 2);
    assert.equal(decisions(commits(calls).at(-1)).plan_token, next.plan_token, "the write goes with the plan_token of the new count");
  });

  test(`(${width}) 39.1 QUESTIONS_CHANGED, rows wait after the count: the list is open, «Осталось ответить: N» is the recount's, the button is off`, async () => {
    const base = S2();
    const w = W(base);
    const changed = Q.align(CHANGED(), base);
    const waiting = Q.align(S4(), base);
    const run = changedServer(base, w, changed, () => clone(waiting), 300);
    const { page, calls } = await open(base, { width, answer: run.answer });
    await answerAll(page, w);
    await COMMIT_BUTTON(page).click();
    await page.waitForSelector('[data-testid="import-changed"]');
    await settle(page);
    assert.equal(await page.locator('[data-testid="import-matches-checked"]').count(), 0);
    assert.equal(await COMMIT_BUTTON(page).isDisabled(), true);
    assert.equal(await left(page), `Осталось ответить: ${waiting.counts.students_pending}`);
    assert.deepEqual(await counters(page), countersOf(waiting.counts));
    assert.equal(commits(calls).length, 1, "nothing more was written");
  });
}

/** The server of the refusal: answers everything while the person answers (all five rows answered = the sample `s5`), refuses the first write with `changed`, then counts the plan as `then()` after `hold` ms. */
function changedServer(base, w, changed, then, hold) {
  let refused = false;
  const done = Q.align(S5(), base);
  return {
    answer: async (request) => {
      if (request.path === "/auth/org/import/commit") {
        if (!refused) { refused = true; return { json: clone(changed) }; }
        return { json: { ...then(), ok: true, credentials: [], created_groups: [], issues: [] } };
      }
      if (request.path === "/auth/org/import/preview") {
        const d = Q.decisionsOf(request);
        if (!d) return { json: clone(base) };
        if (refused) { await new Promise((resolve) => setTimeout(resolve, hold)); return { json: then() }; }
        return { json: [w.A, w.B, w.T, w.X, w.Y].every((r) => d.answers?.[String(r.row)]) ? { ...clone(done), plan_token: base.plan_token } : Q.reflect(base, d) };       // a recount of the same plan: the same token (51.1: another token between two answers is a change in the centre)
      }
      return null;
    },
  };
}

/** A server that, after it refused the write with `refusal`, counts the plan as the refusal's list says (the data changed / the answers did not fit): the preview answers `first` before the write and `refusal` after it. */
function refusing(first, refusal, after) {
  let refused = false;
  // S-X3 (70.2.4): a COUNT never carries `QUESTIONS_*` (only the refusal of a write does): the count after the refusal is the same list as a count - ok, without the refusal's issue and without `changed_rows`
  const counted = (list) => { const out = clone(list); out.ok = true; out.issues = (out.issues ?? []).filter((issue) => !String(issue.code ?? "").startsWith("QUESTIONS_")); delete out.changed_rows; return out; };
  return {
    answer: (request) => {
      if (request.path === "/auth/org/import/commit") { refused = true; return { json: clone(refusal) }; }
      if (request.path === "/auth/org/import/preview") { const d = Q.decisionsOf(request); return { json: refused ? counted(refusal) : Q.counted(first, d, after) }; }
      return null;
    },
  };
}

test("the refusal QUESTIONS_CHANGED with a changed list (51.1, 62.5: the rows named in `changed_rows`): the rows the server names - the one whose option is gone and the one whose second step is gone - lose their answers WHOLE, the rows of the same key stay", async () => {
  const base = S2();
  const w = W(base);
  const changed = Q.align(CHANGED(), base);
  const rowB = changed.review.find((r) => r.row === w.B.row);
  const goneKey = w.B.options[1].key;
  rowB.options = rowB.options.filter((o) => o.key !== goneKey);
  rowB.row_key = "another-classification-of-B";                                         // the server counts the row otherwise now
  changed.review.find((r) => r.row === w.A.row).row_key = "another-classification-of-A";
  changed.changed_rows = [w.A.row, w.B.row].sort((x, y) => x - y);                   // 62.1: the SERVER names the rows whose answer is of another version of the row
  const second = Q.align(S3(), base).review.find((r) => r.row === w.A.row).second;
  // the plan as the server counts it: «Это он» opens the second step of the first row, the rest follows the answers
  const run = refusing(base, changed, (d, b) => {
    const out = Q.reflect(b, d);
    const a = out.review.find((r) => r.row === w.A.row);
    if (d.answers?.[String(w.A.row)]?.who) { a.second = { ...clone(second), chosen: d.answers[String(w.A.row)].second_group ?? null }; a.required = !a.second.chosen; }
    return out;
  });
  const { page, calls } = await open(base, { answer: run.answer });
  await pick(card(page, w.A.row), labelOf(w.A, w.A.options[0].key)); await settle(page);
  await pick(card(page, w.A.row).locator('[data-testid="import-second"]'), "Не добавлять"); await settle(page);
  await pick(card(page, w.B.row), labelOf(w.B, goneKey)); await settle(page);
  await pick(card(page, w.T.row), NEW); await settle(page);
  for (const row of [w.X, w.Y]) { await pickShort(shortRow(page, row.row), "Не добавлять"); await settle(page); }
  assert.equal(await COMMIT_BUTTON(page).isDisabled(), false);
  await COMMIT_BUTTON(page).click();
  await page.waitForSelector('[data-testid="import-changed"]');
  await settle(page);
  const skip = SKIP_SHORT(w);
  assert.deepEqual(Q.plainAnswers(decisions(previews(calls).at(-1)).answers), { [w.T.row]: { who: "new", second_group: null }, ...skip }, "the two rows the server counts otherwise lose the whole answer; the others stay");
  assert.deepEqual(await page.locator('[data-testid="import-match"]').evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-row")))), [w.A.row, w.B.row, w.T.row], "the list is the server's");
  assert.equal(await COMMIT_BUTTON(page).isDisabled(), true);
});

test("QUESTIONS_INVALID: the server's line, its list, nothing written; the answers wait again", async () => {
  const invalid = INVALID();
  const run = refusing(S5(), invalid);
  const { page, calls } = await open(S5(), { answer: run.answer });
  await COMMIT_BUTTON(page).click();
  await page.waitForSelector('[data-testid="import-changed"]');
  assert.equal(text(await page.locator('[data-testid="import-changed"]').innerText()), text(invalid.issues.find((i) => i.code === "QUESTIONS_INVALID").message));
  assert.equal(await page.locator('[data-testid="import-outcome"]').count(), 0);
  const w = W(invalid);
  assert.equal(await page.locator('[data-testid="import-match"]').count(), 3, "the list of the server: the cards that need an answer");
  assert.equal(await page.locator('[data-testid="import-short"]').count(), 2);
  assert.equal(commits(calls).length, 1);
  await settle(page);
  assert.equal(await COMMIT_BUTTON(page).isDisabled(), true, "the answers wait again");
  assert.equal(await left(page), `Осталось ответить: ${invalid.counts.students_pending}`);
  assert.ok(w.A);
});

test("QUESTIONS_PENDING: the server's line, its list; the person is taken to the FIRST row without an answer (the focus is in it)", async () => {
  const pending = PENDING();
  const run = refusing(S5(), pending);
  const { page } = await open(S5(), { height: 900, answer: run.answer });
  await COMMIT_BUTTON(page).click();
  await page.waitForSelector('[data-testid="import-changed"]');
  assert.equal(text(await page.locator('[data-testid="import-changed"]').innerText()), pending.issues.find((i) => i.code === "QUESTIONS_PENDING").message);
  await page.waitForTimeout(900);
  const where = await page.evaluate(() => { const a = document.activeElement; return { row: a?.closest("[data-row]")?.getAttribute("data-row") ?? null, tag: a?.tagName }; });
  assert.equal(where.row, String(pending.review.find((r) => r.required).row), `focus in the first row that waits: ${JSON.stringify(where)}`);
});

// ── behaviour ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("the answer goes as {plan_token, answers {row: {who, second_group}}}; the first preview of a file has no decisions; a second answer within the pause restarts the count (ONE request)", async () => {
  const base = S2();
  const w = W(base);
  const { page, calls } = await open(base, { after: afterFirst(w, S3()) });
  assert.equal(Q.formField(previews(calls)[0], "decisions"), null, "the first preview carries no decisions");
  await pick(card(page, w.A.row), NEW);
  await pick(card(page, w.A.row), labelOf(w.A, w.A.options[0].key));
  await page.waitForSelector(BUSY);
  await settle(page);
  assert.equal(previews(calls).length, 2, "one request after the pause");
  assert.deepEqual({ ...decisions(previews(calls).at(-1)), answers: Q.plainAnswers(decisions(previews(calls).at(-1)).answers) }, { plan_token: base.plan_token, answers: { [w.A.row]: { who: w.A.options[0].key, second_group: null } } });
});

test("a twin row of the file: «Тот же, что строка N» and «Новый ученик» go as `who` (`row:N` is the server's key)", async () => {
  const w = W();
  const { page, calls } = await open(w.sample);
  const key = w.T.options.find((o) => o.key.startsWith("row:")).key;
  await pick(card(page, w.T.row), labelOf(w.T, key));
  await settle(page);
  assert.deepEqual(Q.plainAnswers(decisions(previews(calls).at(-1)).answers), { [w.T.row]: { who: key, second_group: null } });
  // the server counted the answer: the row is answered and folds to its line with the server's words; «Изменить» opens the card with the answer chosen
  assert.ok(text(await folded(page, w.T.row).innerText()).includes("тот же, что строка 6"), "the folded line carries the server's words");
  await folded(page, w.T.row).getByRole("button", { name: /Изменить/ }).click();
  assert.equal(await card(page, w.T.row).locator('input[type="radio"]:checked').evaluate((el) => el.closest("label").innerText.trim()), labelOf(w.T, key));
});

test("a hint of an option stands under its words (the server's `hint`)", async () => {
  const base = S2();
  const w = W(base);
  base.review.find((r) => r.row === w.A.row).options[0].hint = "Подсказка сервера";
  const { page } = await open(base);
  assert.equal(text(await card(page, w.A.row).locator("label").first().innerText()), `${w.A.options[0].label} Подсказка сервера`);
});

test("a short row: the two words of the server go as `second_group` with `who` null; the choice stays on screen", async () => {
  const w = W();
  const { page, calls } = await open(w.sample);
  const [add, skip] = w.X.second.options;
  await pickShort(shortRow(page, w.X.row), skip.label);
  await settle(page);
  assert.deepEqual(Q.plainAnswers(decisions(previews(calls).at(-1)).answers), { [w.X.row]: { who: null, second_group: skip.key } });
  assert.equal(await shortRow(page, w.X.row).locator('[role="radio"][aria-checked="true"]').innerText(), skip.label);
  await pickShort(shortRow(page, w.X.row), add.label);
  await settle(page);
  assert.deepEqual(Q.plainAnswers(decisions(previews(calls).at(-1)).answers), { [w.X.row]: { who: null, second_group: add.key } });
});

test("«Отменить» gives back the FORMER answers of the rows of the action, not an empty list: an answer given before stays", async () => {
  const w = W(Q.wide());
  const { page, calls } = await open(w.sample);
  const skip = w.X.second.options[1];
  await pickShort(shortRow(page, w.X.row), skip.label); await settle(page);
  await page.getByRole("button", { name: /Добавить всех/ }).click(); await settle(page);
  assert.equal(await shortRow(page, w.X.row).locator('[role="radio"][aria-checked="true"]').innerText(), w.X.second.options[0].label);
  await page.getByRole("button", { name: "Отменить" }).click(); await settle(page);
  assert.deepEqual(Q.plainAnswers(decisions(previews(calls).at(-1)).answers), { [w.X.row]: { who: null, second_group: skip.key } });
  assert.equal(await shortRow(page, w.X.row).locator('[role="radio"][aria-checked="true"]').innerText(), skip.label);
  assert.equal(await shortRow(page, w.Y.row).locator('[role="radio"][aria-checked="true"]').count(), 0);
});

test("the line of the applied action goes away at the next answer of the person (the action is no longer the last thing done)", async () => {
  const w = W(Q.wide());
  const { page } = await open(w.sample);
  await page.getByRole("button", { name: "Не добавлять никого" }).click(); await settle(page);
  assert.equal(await page.locator('[data-testid="import-applied"]').count(), 1);
  await pick(card(page, w.A.row), NEW); await settle(page);
  assert.equal(await page.locator('[data-testid="import-applied"]').count(), 0);
});

test("the write is off while a row waits for an answer or the server is counting; it opens when the server says nothing waits", async () => {
  const w = W();
  const { page } = await open(w.sample);
  assert.equal(await COMMIT_BUTTON(page).isDisabled(), true);
  await pick(card(page, w.A.row), NEW); await settle(page);
  await pick(card(page, w.B.row), NEW); await settle(page);
  await pick(card(page, w.T.row), NEW); await settle(page);
  assert.equal(await COMMIT_BUTTON(page).isDisabled(), true, "two short rows still wait");
  await pickShort(shortRow(page, w.X.row), "Не добавлять"); await settle(page);
  await pickShort(shortRow(page, w.Y.row), "Не добавлять");
  assert.equal(await COMMIT_BUTTON(page).isDisabled(), true, "the server is counting");
  await settle(page);
  assert.equal(await COMMIT_BUTTON(page).isDisabled(), false);
  assert.equal(await page.locator('[data-testid="import-left"]').count(), 0);
});

test("the write is ALWAYS «Готово» when the server accepted it (`ok = true`); `onImported` is called once", async () => {
  const { page } = await open(S6());
  await COMMIT_BUTTON(page).click();
  await page.waitForSelector('[data-testid="import-outcome"]');
  assert.equal(text(await page.locator('[data-testid="import-outcome"]').innerText()), `Готово: добавлено ${S6().counts.students_enrolled} Уже в своих группах: ${S6().counts.students_unchanged}`);
  assert.equal(await page.evaluate(() => window.__imported), 1);
});

const slowWrite = async (d, r, state) => { await new Promise((resolve) => setTimeout(resolve, 1500)); return { json: { ...state, ok: true, credentials: [], created_groups: [], issues: [] } }; };

test("while the write is on its way the list cannot change: every control is disabled, a forced click sends nothing", async () => {
  const w = W();
  const { page, calls } = await open(w.sample, { commit: slowWrite });
  await answerAll(page, w);
  const before = previews(calls).length;
  await COMMIT_BUTTON(page).click();
  await page.waitForTimeout(200);
  assert.equal(await page.locator("fieldset[disabled]").count(), 1, "the list is one disabled fieldset");
  const controls = page.locator('[data-testid="import-matches"] input, [data-testid="import-matches"] button');
  const n = await controls.count();
  assert.ok(n > 0);
  for (let i = 0; i < n; i += 1) assert.equal(await controls.nth(i).isDisabled(), true, `control ${i} is disabled`);
  await shot(page, "writing", 1280);
  await controls.first().click({ force: true, timeout: 500 }).catch(() => {});
  await page.waitForTimeout(700);
  assert.equal(previews(calls).length, before, "no answer was given: no new count");
  await page.waitForSelector('[data-testid="import-outcome"]');
});

test("the writing frame at 375: the list is locked and the screen is still whole", async () => {
  const w = W();
  const { page } = await open(w.sample, { width: 375, commit: slowWrite });
  await answerAll(page, w);
  await COMMIT_BUTTON(page).click();
  await page.waitForTimeout(200);
  assert.equal(await page.locator("fieldset[disabled]").count(), 1);
  await measure(page); await shot(page, "writing", 375);
  await page.waitForSelector('[data-testid="import-outcome"]');
});

for (const width of [1280, 375]) test(`(${width}) closing the window with answers asks the common confirmation - «Остаться» keeps everything, «Закрыть» closes; without answers it closes at once`, async () => {
  const w = W();
  const { page } = await open(w.sample, { width, after: () => w.sample });   // the server leaves the rows as they are: the answered card stays a card (a counted one folds to its line - the other tests)
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => window.__closed === true), true, "no answer, no question");
  await page.evaluate(() => { window.__closed = false; });
  await pick(card(page, w.A.row), NEW); await settle(page);
  for (const how of ["escape", "backdrop"]) {
    if (how === "escape") await page.keyboard.press("Escape"); else await page.mouse.click(5, 5);
    const confirm = page.getByTestId("confirm-message");
    await confirm.waitFor({ timeout: 3000 });
    assert.equal(text(await confirm.innerText()), "Ответы на вопросы не сохранятся");
    assert.equal(await page.evaluate(() => window.__closed === true), false, "not closed yet");
    await page.getByRole("button", { name: "Остаться" }).click();
    await page.getByTestId("confirm-message").waitFor({ state: "detached", timeout: 3000 });
    assert.equal(await page.evaluate(() => window.__closed === true), false, "«Остаться»: the window and the answers stay");
    assert.equal(await card(page, w.A.row).locator('input[type="radio"]:checked').count(), 1);
  }
  await page.keyboard.press("Escape");
  await page.getByTestId("confirm-message").waitFor({ timeout: 3000 });
  await page.getByTestId("confirm-ok").click();
  await page.waitForFunction(() => window.__closed === true);
});

test("«Назад» → «Далее» with the same file keeps the answers and sends them in the first count; another file drops them; «Назад» during the pause stops the count", async () => {
  const w = W();
  const { page, calls } = await open(w.sample);
  await pick(card(page, w.A.row), NEW);
  await page.getByRole("button", { name: "Назад" }).click();
  await page.waitForTimeout(800);
  assert.equal(previews(calls).length, 1, "the count of the answer was stopped: no request behind the person's back");
  await page.getByRole("button", { name: "Далее" }).click();
  await page.waitForSelector('[data-testid="import-counters"]');
  assert.deepEqual(Q.plainAnswers(decisions(previews(calls).at(-1)).answers), { [w.A.row]: { who: "new", second_group: null } }, "the answer goes in the first preview of the second «Далее»");
  await page.getByRole("button", { name: "Назад" }).click();
  await page.setInputFiles('input[type="file"]', { name: "other.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("y") });
  await page.getByRole("button", { name: "Далее" }).click();
  await page.waitForSelector('[data-testid="import-counters"]');
  assert.equal(Q.formField(previews(calls).at(-1), "decisions"), null, "another file is another plan: no decisions");
});

test("«К следующему»: the first row still waiting comes into view and its first control has the focus; a row behind «Ещё N» opens its list first", async () => {
  const list = Q.shortList(18);
  const { page } = await open(list.before, { height: 900, after: list.after });
  for (let row = 21; row <= 26; row += 1) { await pickShort(shortRow(page, row), "Не добавлять"); await settle(page); }
  assert.equal(await left(page), "Осталось ответить: 12");
  assert.equal(await page.locator('[data-testid="import-short"]').count(), 6);
  await page.getByRole("button", { name: "К следующему" }).click();
  await page.waitForTimeout(700);
  assert.equal(await page.locator('[data-testid="import-short"]').count(), 18, "the rest of the list opened");
  const target = await page.evaluate(() => { const a = document.activeElement; const row = a?.closest("[data-row]"); const r = row?.getBoundingClientRect(); return { row: row?.getAttribute("data-row"), inView: r ? r.top >= 0 && r.bottom <= window.innerHeight : false }; });
  assert.equal(target.row, "27", `the focus is in the first row that waits: ${JSON.stringify(target)}`);
  assert.equal(target.inView, true, "and it is in view");
});

test("keyboard: Tab goes to the first option, the arrows move AND choose inside a group of options and inside a short row; the focus is visible", async () => {
  const w = W();
  const { page, calls } = await open(w.sample, { after: () => w.sample });   // the rows stay cards: the keyboard is the subject, not the fold of a counted row
  await card(page, w.A.row).locator('input[type="radio"]').first().focus();
  await page.keyboard.press("ArrowDown");
  await settle(page);
  assert.deepEqual(Q.plainAnswers(decisions(previews(calls).at(-1)).answers), { [w.A.row]: { who: "new", second_group: null } }, "ArrowDown chose the next option of the group");
  assert.equal(await card(page, w.A.row).locator('input[type="radio"]:checked').evaluate((el) => el.closest("label").innerText.trim()), NEW);
  await page.keyboard.press("ArrowUp");
  await settle(page);
  assert.equal(await card(page, w.A.row).locator('input[type="radio"]:focus-visible').count(), 1, "the focused option is :focus-visible");
  const [add, skip] = w.X.second.options;
  await shortRow(page, w.X.row).getByRole("radio", { name: new RegExp(`^${esc(add.label)} — `) }).focus();
  await page.keyboard.press("ArrowRight");
  await settle(page);
  assert.deepEqual(Q.plainAnswers({ r: decisions(previews(calls).at(-1)).answers[String(w.X.row)] }).r, { who: null, second_group: skip.key });
  assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), skip.label, "the focus moved with the choice");
  assert.ok((await page.locator('[role="radiogroup"]').count()) >= 5);
});

test("«Изменить» opens the answered card on its place with the focus inside it; the folded line is a real button with the name of its row", async () => {
  const base = S5();
  const { page } = await open(base);
  await page.locator('[data-testid="import-matches-checked"]').getByRole("button", { name: "Изменить" }).click();
  const row = base.review.find((r) => r.view === "compare" && r.situation !== FOLD && r.summary && !r.required);
  const button = page.getByRole("button", { name: `Изменить — ${row.full_name}, строка ${row.row}` });
  assert.equal(await button.count(), 1);
  await button.click();
  assert.equal(await card(page, row.row).count(), 1, "the card is open on its place");
  assert.equal(await page.evaluate(() => document.activeElement?.closest("[data-row]")?.getAttribute("data-row")), String(row.row));
});

test("an error of the net while counting: ONE line with «Повторить», the answers stay, «Подтвердить импорт» is off; the retry counts again and the line goes", async () => {
  const w = W();
  let fail = false;
  const { page, calls } = await open(w.sample, { answer: (request) => {
    if (request.path === "/auth/org/import/preview") {
      if (fail && Q.decisionsOf(request)) return { status: 500, json: { detail: { code: "X", message: "Сервер не отвечает" } } };
      return { json: w.sample };
    }
    return null;
  } });
  fail = true;
  const skip = w.X.second.options[1];
  await pickShort(shortRow(page, w.X.row), skip.label);
  await page.waitForSelector('[data-testid="import-recalc-error"]');
  assert.equal(await shortRow(page, w.X.row).locator('[role="radio"][aria-checked="true"]').innerText(), skip.label, "the answer stays");
  assert.equal(await COMMIT_BUTTON(page).isDisabled(), true);
  fail = false;
  await page.getByRole("button", { name: "Повторить" }).click();
  await page.waitForSelector('[data-testid="import-recalc-error"]', { state: "detached" });
  assert.deepEqual(Q.plainAnswers(decisions(previews(calls).at(-1)).answers), { [w.X.row]: { who: null, second_group: skip.key } });
});

test("spec 85 an error of the count: the REAL 503 with a code keeps «Повторить»; a refusal for a reason (422 with words) says the server's words, NO «Повторить», the button stays off", async () => {
  for (const [name, answer, retry, words] of [
    ["503 db_timeout", { status: 503, json: { detail: { code: "db_timeout", message: "База не ответила" } } }, 1, "Не удалось пересчитать — ваши ответы сохранены"],
    ["422 words", { status: 422, json: { detail: { code: "IMPORT_PLAN_STALE", message: "Файл изменился, загрузите его заново" } } }, 0, "Файл изменился, загрузите его заново"],
  ]) {
    const w = W();
    let fail = false;
    const { page } = await open(w.sample, { answer: (request) => {
      if (request.path === "/auth/org/import/preview") return fail && Q.decisionsOf(request) ? answer : { json: w.sample };
      return null;
    } });
    fail = true;
    await pickShort(shortRow(page, w.X.row), w.X.second.options[1].label);
    await page.waitForSelector('[data-testid="import-recalc-error"]');
    assert.equal(text(await page.locator('[data-testid="import-recalc-error"]').innerText()).replace(/\s*Повторить$/, ""), words, name);
    assert.equal(await page.getByRole("button", { name: "Повторить" }).count(), retry, name);
    assert.equal(await COMMIT_BUTTON(page).isDisabled(), true, name);
    await page.close();
  }
});

test("the write is NOT sent before the preview for the present answers has come: answer, press at once - no request of the write, the reason in words; after the preview it opens", async () => {
  const base = S1();
  const row = base.review[1];
  const { page, calls } = await open(base, { after: (d) => (d.answers?.[String(row.row)]?.who === "new" ? S6() : null) });
  await page.locator('[data-testid="import-already"] button[aria-expanded]').click();
  await pick(card(page, row.row), NEW);
  // 80.2: the file had nothing to add, so the button was «Закрыть»; while the server counts the answer it stays that button, off - it does not turn into the working «Подтвердить импорт» before the count
  const closeButton = page.getByRole("button", { name: "Закрыть", exact: true }).filter({ hasText: "Закрыть" });
  await closeButton.click({ force: true, timeout: 1000 }).catch(() => {});
  assert.equal(commits(calls).length, 0, "no request of the write");
  assert.equal(await closeButton.isDisabled(), true, "the button that was, off");
  assert.equal(await COMMIT_BUTTON(page).count(), 0, "no flash of the other button");
  assert.equal(await page.evaluate(() => window.__closed === true), false, "the window did not close either");
  assert.equal(text(await page.locator('[data-testid="import-counting"]').innerText()), "Проверяем ваши ответы — запись откроется после проверки");
  await settle(page);
  assert.equal(await page.locator('[data-testid="import-counting"]').count(), 0);
  assert.equal(await COMMIT_BUTTON(page).isDisabled(), false);
  assert.equal(commits(calls).length, 0);
});

test("an answer of the person is NEVER overwritten by the server's `chosen`: the server shows the row as not chosen, the answer stays on screen and goes in the next request; defaults are not sent", async () => {
  const w = W();
  const { page, calls } = await open(w.sample, { after: () => w.sample });
  await pick(card(page, w.A.row), NEW); await settle(page);
  assert.equal(await card(page, w.A.row).locator('input[type="radio"]:checked').evaluate((el) => el.closest("label").innerText.trim()), NEW, "the answer stays after the count");
  await pickShort(shortRow(page, w.X.row), w.X.second.options[1].label); await settle(page);
  assert.deepEqual(Q.plainAnswers(decisions(previews(calls).at(-1)).answers), { [w.A.row]: { who: "new", second_group: null }, [w.X.row]: { who: null, second_group: w.X.second.options[1].key } }, "both answers go; the default rows of the fold are not in it");
  assert.equal(decisions(previews(calls).at(-1)).plan_token, w.sample.plan_token);
});

test("a stale answer of the server is dropped: the answer to the first count comes AFTER the second one and does not overwrite it", async () => {
  const w = W();
  let n = 0;
  const { page, calls } = await open(w.sample, { answer: async (request) => {
    if (request.path !== "/auth/org/import/preview") return null;
    const d = Q.decisionsOf(request);
    if (!d) return { json: w.sample };
    n += 1;
    if (n === 1) { await new Promise((resolve) => setTimeout(resolve, 900)); return { json: S5() }; }
    return { json: w.sample };
  } });
  await pickShort(shortRow(page, w.X.row), "Не добавлять");
  await page.waitForTimeout(600);
  await pickShort(shortRow(page, w.Y.row), "Не добавлять");
  await page.waitForTimeout(1800);
  assert.equal(await page.locator('[data-testid="import-matches-checked"]').count(), 0, "the stale answer (everything answered) was never drawn");
  assert.equal(await left(page), `Осталось ответить: ${w.sample.counts.students_pending}`);
  assert.ok(previews(calls).length >= 2);
});

test("the numbers and lists of the screen are the server's: the counters, the reasons and the warnings change only with its answer", async () => {
  const base = S2();
  const w = W(base);
  const { page } = await open(base, { after: afterFirst(w, S3()) });
  const before = await counters(page);
  await pick(card(page, w.A.row), labelOf(w.A, w.A.options[0].key));
  // 39.2: the three counters of the plan wait for the server; «Нужен ответ» and «Осталось ответить» are ONE number (the rows that wait, the row just answered is being checked)
  assert.deepEqual((await counters(page)).slice(0, 3), before.slice(0, 3), "the counters of the plan do not move before the server's answer");
  assert.equal(await left(page), `Осталось ответить: ${S2().counts.students_pending - 1}`);
  assert.equal((await counters(page))[3], `${S2().counts.students_pending - 1} Нужен ответ`, "the tile and the footer are one number");
  await settle(page);
  assert.deepEqual(await counters(page), countersOf(S3().counts));
});

test("the admin without the right to money: the list as the server sent it, the warning of the server in the folded line «Предупреждения: 1» while rows wait", async () => {
  const base = S2();
  base.issues = [...Fr.frames().p3.issues];
  const { page } = await open(base);
  assert.equal(text(await page.locator('[data-testid="import-warnings-folded"]').innerText()), "Предупреждения: 1");
  await page.locator('[data-testid="import-warnings-folded"] button').click();
  assert.equal(text(await page.locator('[data-testid="import-warnings"]').innerText()).includes("у вас нет права на деньги"), true);
  assert.equal(await page.locator('[data-testid="import-match"]').count(), 3);
  await shot(page, "p3-list", 1280);
});

for (const width of [1280, 375]) test(`(${width}) long names (40+ signs), a phone in the line of the file and a long group do not break the rows`, async () => {
  const base = Q.longNames();
  const { page } = await open(base, { width });
  assert.ok((await body(page)).includes("Абдурахмонов-Каримходжаев Шахзод Мухаммадали угли"));
  await measure(page); await shot(page, "long", width);
});

test("the words on the list are the server's: with every word of the samples and of the frame taken out nothing is left (no own sentence of a rule)", async () => {
  for (const [name, base] of [["s2", S2()], ["s3", S3()], ["s4", S4()], ["s1", S1()]]) {
    const { page } = await open(base);
    if (name === "s1") await page.locator('[data-testid="import-already"] button[aria-expanded]').click();
    assert.equal(await ownText(page, base), "", `${name}: the screen wrote words of its own`);
  }
});
