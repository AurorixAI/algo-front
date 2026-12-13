// READY-1 ALGO-80 48.1-48.8 (the screen after the second pass of the critic): a row the server does not need an answer to is ONE folded line with «Ответить» (and opens by itself when another row refers to it);
// the same rule for the counting states; the closing of the write that is already written; the names of repeated buttons for a screen reader; the hyphen of a group is not broken.
// The REAL ImportModal in a real DOM; the server is played from the samples of the server (the stand never words anything itself, LESSONS 262).
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const Q = require("./helpers/import-matches-fake.cjs");

const ctx = setup(test);
const SHOTS = process.env.R1_IMPORT_SHOTS || "";
const { plain: text } = require("./helpers/server-words.cjs");
const dialog = (page) => page.locator('[role="dialog"]');
const BUSY = '[aria-busy="true"]';
const COMMIT = "Подтвердить импорт";
const settle = (page) => page.waitForSelector(BUSY, { state: "detached", timeout: 8000 });
const shot = async (page, name, width) => { if (SHOTS) { await page.mouse.move(0, 0); await page.waitForTimeout(450); await dialog(page).screenshot({ path: `${SHOTS}/${name}-${width}.png` }); } };
const card = (page, row) => page.locator(`[data-testid="import-match"][data-row="${row}"]`);
const folded = (page, row) => page.locator(`[data-testid="import-match-folded"][data-row="${row}"]`);
const clone = Q.clone;
async function open(base, { width = 1280, answer } = {}) {
  const run = await openPage(ctx.browser, "import.entry.tsx", answer || (typeof base === "function" ? base : Q.server(base)), { width, height: width === 375 ? 5200 : 3600 });
  await run.page.evaluate(() => window.mount());
  await run.page.setInputFiles('input[type="file"]', { name: "import.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await run.page.getByRole("button", { name: "Далее" }).click();
  await run.page.waitForSelector('[data-testid="import-counters"], [data-testid="import-errors"]');
  return run;
}

/**
 * The sample s9_lesson (rows 2-3: the group is at a lesson, no answer needed; row 7 of the group 8-В asks «Тот же, что строка N») with the one change the sample generator cannot make: row 7 refers to row 2 (a row of the file
 * that is in the list), not to row 6.  What the server does when the row is answered with that reference is its own code (import_people.py:441-443 `needed`, import_review_view.py:160 `required = ... or st.row in r.needed`): the row 2
 * becomes `required` again until it is answered; the stand repeats that and nothing else (words of the samples).
 */
function linked() {
  const base = Q.load("preview_s9_lesson");
  const seven = base.review.find((r) => r.row === 7);
  seven.options[0] = { ...seven.options[0], key: "row:2", label: "Тот же, что строка 2" };
  seven.similar = [{ label: "Строка 2", text: seven.similar[0].text }];
  base.situations.find((s) => s.key === "similar_row").actions[0].answers = { 7: { who: "row:2", second_group: null } };
  const after = (decisions) => {
    const out = Q.reflect(base, decisions);
    if (decisions?.answers?.["7"]?.who === "row:2") {
      const two = out.review.find((r) => r.row === 2);
      if (!decisions.answers["2"]) two.required = true;
    }
    return out;
  };
  return { base, after };
}

for (const width of [1280, 375]) {
  test(`(${width}) 48.1 a row that needs no answer (group at a lesson) is ONE folded line: the server's words and «Ответить»; it is not dropped, not counted, and opens by «Ответить»`, async () => {
    const base = Q.load("preview_s9_lesson");
    const { page } = await open(base, { width });
    for (const n of [2, 3]) {
      const row = base.review.find((r) => r.row === n);
      assert.equal(await card(page, n).count(), 0, `row ${n}: no card of three choices while nothing is needed`);
      const line = folded(page, n);
      assert.equal(text(await line.innerText()), text(`${row.summary} Ответить`), "48.10: the server's own `summary` of the optional row (not glued by the screen)");
      await line.getByRole("button", { name: `Ответить — ${row.full_name}, строка ${n}`, exact: true }).waitFor();
    }
    assert.equal(text(await page.locator('[data-testid="import-left"] span').innerText()), "Осталось ответить: 1", "the folded rows are not asked");
    assert.equal(await folded(page, 7).count(), 0, "row 7 waits for the answer: open");
    await shot(page, "optional-folded", width);
    await folded(page, 2).getByRole("button", { name: /^Ответить/ }).click();
    assert.equal(await card(page, 2).locator('input[type="radio"]').count(), 2, "«Ответить» opens the card with its options");
    assert.equal(await folded(page, 2).count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.closest("[data-row]")?.getAttribute("data-row")), "2", "the focus is inside the opened card");
    assert.equal(await folded(page, 3).count(), 1, "the other row stays folded");
    await shot(page, "optional-open", width);
  });

  test(`(${width}) 48.1 a row that needs no answer and is REFERRED to («Тот же, что строка 2») becomes required: it opens by itself and enters «Осталось ответить»; the reference is withdrawn - it folds again`, async () => {
    const { base, after } = linked();
    const { page } = await open(base, { width, answer: Q.server(base, { after }) });
    assert.equal(await folded(page, 2).count(), 1, "before: folded");
    assert.equal(text(await page.locator('[data-testid="import-left"] span').innerText()), "Осталось ответить: 1");
    await card(page, 7).locator("label").filter({ hasText: /^\s*Тот же, что строка 2\s*$/ }).first().click();
    await settle(page);
    assert.equal(await folded(page, 2).count(), 0, "after the reference the row is not folded");
    assert.equal(await card(page, 2).getAttribute("data-required"), "true", "the server made it required");
    assert.equal(await card(page, 2).locator('input[type="radio"]').count(), 2);
    assert.equal(await folded(page, 7).count(), 1, "the row that refers is answered and folded");
    assert.equal(text(await page.locator('[data-testid="import-left"] span').innerText()), "Осталось ответить: 1", "the row 2 is the one that waits now");
    assert.equal(await page.getByRole("button", { name: COMMIT }).isDisabled(), true);
    await shot(page, "optional-required", width);
    await card(page, 2).locator("label").filter({ hasText: /^\s*Новый ученик\s*$/ }).first().click();
    await settle(page);
    assert.equal(await page.locator('[data-testid="import-left"]').count(), 0, "both answered: nothing waits");
  });

  test(`(${width}) 48.7 repeated buttons have names of their own (by roles and names); the visible words are the same`, async () => {
    for (const [what, sample] of [["s2", Q.load("preview_s2_matches")], ["wide", Q.wide()], ["s9", Q.load("preview_s9_lesson")]]) {
      const { page } = await open(sample, { width });
      const names = await page.evaluate(() => {
        const out = [];
        document.querySelectorAll('[role="dialog"] button, [role="dialog"] [role="radio"]:not(input), [role="dialog"] [role="radiogroup"]').forEach((el) => {
          if (el.closest('[aria-hidden="true"]')) return;
          out.push((el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim());
        });
        return out;
      });
      const seen = new Map();
      for (const n of names) seen.set(n, (seen.get(n) || 0) + 1);
      assert.deepEqual([...seen].filter(([, k]) => k > 1).map(([n]) => n), [], `${what}: no two buttons / groups with one name`);
      await page.close();
    }
    const s2 = Q.load("preview_s2_matches");
    const { page } = await open(s2, { width });
    const short = s2.review.find((r) => r.view === "short");
    const radios = page.getByRole("radio", { name: `Добавить — ${short.full_name}`, exact: true });
    assert.equal(await radios.count(), 1);
    assert.equal(text(await radios.innerText()), "Добавить", "the visible words stay");
    assert.equal(await page.getByRole("radio", { name: `Не добавлять — ${short.full_name}`, exact: true }).count(), 1);
    await page.close();
    // the undo of an action: «Отменить — <the words of the action>»
    const w = Q.wide();
    const run = await open(w, { width, answer: Q.server(w) });
    const act = w.situations.find((s) => s.key === "similar").actions[1];
    await run.page.getByRole("button", { name: new RegExp(`^${act.label} — `) }).first().click();
    await settle(run.page);
    const undo = run.page.getByRole("button", { name: `Отменить — ${act.result_text}`, exact: true });
    assert.equal(await undo.count(), 1);
    assert.equal(text(await undo.innerText()), "Отменить");
  });

  test(`(${width}) 48.8 the group in «строка N · 7-Б» does not break at the hyphen; the long name still wraps inside the window`, async () => {
    const base = Q.load("preview_s2_matches");
    const { page } = await open(base, { width });
    const row = base.review.find((r) => r.view === "compare" && r.group.includes("-"));
    const mark = card(page, row.row).locator(".whitespace-nowrap");
    assert.equal(text(await mark.first().innerText()), row.group, "the group of the card is one unbreakable piece");
    const long = Q.longNames();
    const run = await open(long, { width });
    const overflow = await run.page.evaluate(() => { const d = document.querySelector('[role="dialog"]'); return d.scrollWidth - d.clientWidth; });
    assert.ok(overflow <= 1, `the long group name leaves nothing sideways (${overflow})`);
  });
}

/** The server of three rows of comparison (secondList) that refuses the write with QUESTIONS_CHANGED and counts slowly: the same rule of the look while it counts. */
for (const width of [1280, 375]) {
  test(`(${width}) 48.5 ONE look while the server counts - after an answer AND after the refusal of the write: the tiles are dimmed, the mass buttons stand on the list and are off (with the reason)`, async () => {
    const list = Q.secondList(3);
    const changed = Q.read("c3v_commit_questions_changed");
    let release = null, hold = null, refused = false;
    const inner = Q.server(list.before, { after: list.after });
    const answer = async (request) => {
      if (request.path === "/auth/org/import/commit" && !refused) {
        refused = true;
        const answers = Q.decisionsOf(request).answers;
        return { json: { ...clone(list.state(answers)), ok: false, plan_token: changed.plan_token, issues: changed.issues } };
      }
      if (hold && request.path === "/auth/org/import/preview" && Q.decisionsOf(request)) await hold;
      return inner(request);
    };
    const { page } = await open(answer, { width });
    const rule = async (what) => {
      await page.waitForTimeout(400);
      assert.equal(await page.locator(BUSY).count(), 1, `${what}: the tiles are marked busy`);
      assert.ok(Number(await page.locator(`${BUSY}`).evaluate((el) => getComputedStyle(el).opacity)) < 1, `${what}: and dimmed`);
      const buttons = page.locator('[data-testid="import-group"][data-situation="similar"] [data-testid="import-actions"] button');
      assert.ok((await buttons.count()) >= 1, `${what}: the mass buttons are on the list`);
      for (const b of await buttons.all()) { assert.equal(await b.isVisible(), true); assert.equal(await b.isDisabled(), true, `${what}: and off`); }
      assert.equal(text(await page.locator('[data-testid="import-actions-reason"]').innerText()), "Проверяем ваши ответы…", `${what}: with the reason`);
    };
    await page.getByRole("button", { name: /^Новые ученики — / }).click(); await settle(page);
    hold = new Promise((resolve) => { release = resolve; });
    // the answers are all there; the write is refused, the recount of the saved answers is held
    await page.getByRole("button", { name: COMMIT }).click();
    await page.waitForSelector('[data-testid="import-changed"]');
    await rule("after the refusal");
    await shot(page, "changed-counting", width);
    release(); await settle(page);
    assert.equal(await page.locator('[data-testid="import-actions-reason"]').count(), 0, "the count came: the buttons work again");
  });
}

for (const width of [1280, 375]) {
  test(`(${width}) 48.3 / 48.4 / 47.1: the written file - «Закрыть» is the main button of the footer, no «Подтвердить импорт», no reason, nothing but the text in the notice; the busy import is an informing notice; the second look is «Проверяем…»`, async () => {
    const base = Q.load("preview_s5_answered");
    const writeThat = (first, again, gate) => {
      const server = Q.server(base), repeat = Q.server(again);
      let previews = 0;
      return async (request) => {
        if (request.path === "/auth/org/import/commit") return first;
        if (request.path === "/auth/org/import/preview") { previews += 1; if (previews >= 2) { if (gate) await gate; return repeat(request); } }
        return server(request);
      };
    };
    let release; const held = new Promise((resolve) => { release = resolve; });
    const { page } = await open(writeThat({ abort: true }, Q.load("preview_s1_repeat"), held), { width });
    await page.getByRole("button", { name: COMMIT }).click();
    await page.waitForSelector('[data-testid="import-commit-lost"]');
    assert.equal(await page.getByRole("button", { name: "Проверяем…" }).count(), 1, "47.1: the second look says «Проверяем…» on the button");
    assert.equal(await page.getByRole("button", { name: "Записываем…" }).count(), 0);
    release();
    await page.waitForFunction(() => document.querySelector('[data-testid="import-commit-lost"]')?.textContent.includes("всё уже записано"));
    const line = page.locator('[data-testid="import-commit-lost"]');
    assert.equal(text(await line.innerText()), "Связь прервалась во время записи. Файл проверен заново — всё уже записано.", "only the text in the notice");
    assert.equal(await line.locator("button").count(), 0);
    assert.equal(await page.getByRole("button", { name: COMMIT }).count(), 0, "no disabled «Подтвердить импорт»");
    assert.equal(await page.locator('[data-testid="import-commit-reason"]').count(), 0, "no reason «Записывать нечего…»");
    await page.getByRole("button", { name: "Закрыть — файл записан", exact: true }).click();
    assert.equal(await page.evaluate(() => window.__closed === true), true);
    assert.equal(await page.evaluate(() => window.__imported), 1);

    const words = Q.read("x_import_in_progress").body.detail;
    const busy = await open(writeThat({ status: 409, json: { detail: words } }, base), { width });
    await busy.page.getByRole("button", { name: COMMIT }).click();
    const notice = busy.page.locator('[data-testid="import-commit-busy"]');
    await notice.waitFor();
    assert.equal(await notice.getAttribute("data-variant"), "info", "48.4: informing, like the cut line");
  });
}

test("48.2 the line of the result of a mass action has its own vertical padding (not against the frame) and no hanging word", async () => {
  for (const width of [1280, 375]) {
    const list = Q.secondList(3);
    const { page } = await open(Q.server(list.before, { after: list.after }), { width });
    const same = list.before.situations[0].actions[0];
    await page.getByRole("button", { name: new RegExp(`^${same.label} — `) }).click();
    await settle(page);
    const line = page.locator('[data-testid="import-applied"]');
    const pad = await line.evaluate((el) => { const c = getComputedStyle(el.querySelector("span")); return [parseFloat(c.paddingTop), parseFloat(c.paddingBottom), c.textWrap]; });
    assert.ok(pad[0] >= 8 && pad[1] >= 8, `${width}: vertical padding ${pad}`);
    assert.equal(pad[2], "pretty");
    await page.close();
  }
});
