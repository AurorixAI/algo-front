// READY-1 ALGO-80 step 3: the window of the import in a real DOM - the REAL ImportModal, the server answered by the test (the contract of 12.11).
// Every frame of the approved mock (artifacts/design-import): d1, d1b, d2, d2-open, d3, d4, d5, p1-p4 at 1280 and 375; the long names; nothing leaves the window.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const Fr = require("./helpers/import-frames.cjs");

const ctx = setup(test);
const SHOTS = process.env.R1_IMPORT_SHOTS || "";
const FRAMES = Fr.frames();
const LONG = Fr.longFrames();
const SAMPLE = (name) => JSON.parse(fs.readFileSync(require("node:path").join(__dirname, "fixtures", "logB", `${name}.json`), "utf8"));
const { plain: text, norm } = require("./helpers/server-words.cjs");

/** The human's path: open the window, choose the file, «Далее» (the preview), and for a done frame «Подтвердить импорт». */
async function run(frame, { to, width = 1280, previewOf = null }) {
  const previewAnswer = previewOf ?? (to === "done" ? FRAMES.p1 : frame);
  const { page, calls, errors } = await openPage(ctx.browser, "import.entry.tsx", (r) => {
    if (r.path === "/auth/org/import/limits") return { json: {} };      // S-W 62.6: the road of the limits says no number: no hint

    if (r.path === "/auth/org/import/preview") return { json: previewAnswer };
    if (r.path === "/auth/org/import/commit") return { json: frame };
    return null;
  }, { width, height: width === 375 ? 2000 : 1500 });
  await page.evaluate(() => window.mount());
  await page.setInputFiles('input[type="file"]', { name: "import.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await page.getByRole("button", { name: "Далее" }).click();
  await page.waitForSelector('[data-testid="import-counters"], [data-testid="import-errors"]');
  if (to === "done" || to === "refused") {
    await page.getByRole("button", { name: "Подтвердить импорт" }).click();
    await page.waitForSelector(to === "done" ? '[data-testid="import-outcome"]' : '[data-testid="import-errors"]');
  }
  return { page, calls, errors };
}
const dialog = (page) => page.locator('[role="dialog"]');
const body = async (page) => text(await dialog(page).innerText());
const reasons = (page) => page.locator('[data-testid="import-reason"] summary');
async function shot(page, name, width) { if (SHOTS) await page.mouse.move(0, 0); if (SHOTS) await dialog(page).screenshot({ path: `${SHOTS}/${name}-${width}.png` }); }
/** Nothing leaves the window sideways; the list of reasons has no scroll of its own. */
async function fits(page) {
  const bad = await page.evaluate(() => {
    const box = document.querySelector('[role="dialog"]').getBoundingClientRect();
    const out = [];
    document.querySelectorAll('[role="dialog"] *').forEach((el) => { const r = el.getBoundingClientRect(); if (r.width > 0 && (r.right > box.right + 1 || r.left < box.left - 1)) out.push(`${el.tagName}.${String(el.className).slice(0, 40)}`); });
    document.querySelectorAll('[data-testid="import-reasons"] *').forEach((el) => { const o = getComputedStyle(el); if (/(auto|scroll)/.test(o.overflowX + o.overflowY)) out.push(`scroll:${el.tagName}`); });
    if (document.documentElement.scrollWidth > window.innerWidth) out.push("page scrolls sideways");
    return out.slice(0, 5);
  });
  assert.deepEqual(bad, []);
}
const toneOf = (page) => page.locator('[data-testid="import-outcome"]').getAttribute("data-variant");

for (const width of [1280, 375]) {
  test(`(${width}) Д1: all added - a green plate, the second line is the openings, no list, no table`, async () => {
    const { page, errors } = await run(FRAMES.d1, { to: "done", width });
    assert.equal(await toneOf(page), "success");
    assert.equal(text(await page.locator('[data-testid="import-outcome"]').innerText()), "Готово: добавлено 24 Оплата или долг из файла внесены: 5 учеников");
    assert.equal(await page.locator('[data-testid="import-reasons"]').count(), 0);
    assert.equal(await page.locator("table").count(), 0);
    await fits(page); await shot(page, "d1", width);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) Д1б: new ones added, some were already in - still green, «Уже в своих группах: 4»; the informational rows make no list`, async () => {
    const { page } = await run(FRAMES.d1b, { to: "done", width });
    assert.equal(await toneOf(page), "success");
    assert.equal(text(await page.locator('[data-testid="import-outcome"]').innerText()), "Готово: добавлено 20 Уже в своих группах: 4");
    assert.equal(await page.locator('[data-testid="import-reasons"]').count(), 0);
    await fits(page); await shot(page, "d1b", width);
  });

  test(`(${width}) Д2: not all added (the server's write with refusals) - a yellow plate, the list «Не добавлены» is folded, the created group is named; opening a line shows the rows`, async () => {
    const { page } = await run(SAMPLE("c3_commit_ok"), { to: "done", width });
    assert.equal(await toneOf(page), "warning");
    assert.equal(text(await page.locator('[data-testid="import-outcome"]').innerText()), "Добавлено 2 из 7 Не добавлено: 5");
    const lines = await reasons(page).allInnerTexts();
    assert.deepEqual(lines.map(text), [
      "9-А — нет мест (лимит 3, занято 3) · 1 ученик",
      "6-Д — нет мест (лимит 2, занято 2) · 2 ученика",
      "5-В — группа в архиве · 1 ученик",
      "6-Д — строка повторяется в файле · 1 ученик",
    ]);
    assert.ok((await body(page)).includes("Не добавлены"));
    assert.match(await body(page), /Созданы группы: «6-Д»/);
    assert.deepEqual(await reasons(page).evaluateAll((els) => els.map((e) => e.getAttribute("aria-expanded"))), ["false", "false", "false", "false"]);
    assert.equal(await page.locator('[data-testid="import-reason"]:nth-child(1)').evaluate((e) => e.open), false);
    await fits(page); await shot(page, "d2", width);
    // the keyboard opens a line: aria-expanded follows; inside - «строка {n} — {ученик}»
    await reasons(page).first().focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector('[data-testid="import-reason"] summary').getAttribute("aria-expanded") === "true");
    assert.match(text(await page.locator('[data-testid="import-reason"]').first().innerText()), /строка 2 — Бобоев Али/);
    await fits(page); await shot(page, "d2-open", width);
  });

  test(`(${width}) Д3: nobody added (the server's repeat of the file) - «Никто не добавлен», «Уже в своих группах: 2 · не добавлено: 5», the reasons grouped by (group, reason), the «already in» rows are not in the list`, async () => {
    const { page } = await run(SAMPLE("c3_commit_repeat"), { to: "done", width });
    assert.equal(await toneOf(page), "warning");
    assert.equal(text(await page.locator('[data-testid="import-outcome"]').innerText()), "Никто не добавлен Уже в своих группах: 2 · не добавлено: 5");
    assert.deepEqual((await reasons(page).allInnerTexts()).map(text), [
      "9-А — нет мест (лимит 3, занято 3) · 1 ученик",
      "6-Д — нет мест (лимит 2, занято 2) · 2 ученика",
      "5-В — группа в архиве · 1 ученик",
      "6-Д — строка повторяется в файле · 1 ученик",
    ]);
    assert.doesNotMatch(await body(page), /уже в этой группе/, "the informational rows make no line");
    await fits(page); await shot(page, "d3", width);
  });

  test(`(${width}) Д4: all already in - a GREY plate with «i», not green, not yellow, no list`, async () => {
    const { page } = await run(FRAMES.d4, { to: "done", width });
    assert.equal(await toneOf(page), "neutral");
    assert.equal(text(await page.locator('[data-testid="import-outcome"]').innerText()), "Новых записей нет Все 24 ученика уже в своих группах");
    assert.equal(await page.locator('[data-testid="import-reasons"]').count(), 0);
    assert.equal(await page.locator('[data-testid="import-outcome"] svg').count(), 1);
    await fits(page); await shot(page, "d4", width);
  });

  test(`(${width}) Д5: a failure - ONE yellow plate «из них 2 — из-за сбоя», the failure is the FIRST line of the list and counts rows`, async () => {
    const { page } = await run(FRAMES.d5, { to: "done", width });
    assert.equal(await toneOf(page), "warning");
    assert.equal(text(await page.locator('[data-testid="import-outcome"]').innerText()), "Добавлено 18 из 24 Уже в своих группах: 2 · не добавлено: 4, из них 2 — из-за сбоя");
    assert.deepEqual((await reasons(page).allInnerTexts()).map(text), [
      "Сбой при обработке · 2 строки. Загрузите файл ещё раз — уже добавленные ученики пропустятся",
      "Математика 7 — нет мест (лимит 20, занято 20) · 1 ученик",
      "Физика 9 — идёт урок, загрузите файл после урока · 1 ученик",
    ]);
    assert.equal(await page.locator('[data-testid="import-outcome"]').count(), 1, "one plate, no second red block");
    assert.equal(await page.locator('[role="alert"]').count(), 0);
    await fits(page); await shot(page, "d5", width);
  });

  test(`(${width}) П1: a clean file - ONE row of three counters, the calm lines, no green «Ошибок нет», no count of warnings in the footer, the button is active`, async () => {
    const { page } = await run(FRAMES.p1, { to: "review", width });
    const cells = await page.locator('[data-testid="import-counters"] li').allInnerTexts();
    assert.deepEqual(cells.map(text), ["24 Будет добавлено", "0 Уже в группах", "0 Будет пропущено"]);
    const b = await body(page);
    // the dead calm line is gone: the preview does not list the groups it will create by itself (the server says it in a warning, see below)
    assert.doesNotMatch(b, /Будут созданы группы/);
    assert.equal(await page.locator('[data-testid="import-groups-new"]').count(), 0);
    assert.match(b, /С оплатой или долгом из файла: 5 учеников/);
    assert.doesNotMatch(b, /Ошибок нет|предупрежден|Пропущено и почему|Лист/);
    assert.equal(await page.locator('[data-testid="import-error-count"]').count(), 0);
    assert.equal(await page.getByRole("button", { name: "Подтвердить импорт" }).isEnabled(), true);
    assert.equal(await page.locator('[data-testid="import-warnings"]').count(), 0);
    // three equal columns
    const widths = await page.locator('[data-testid="import-counters"] li').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
    assert.ok(Math.max(...widths) - Math.min(...widths) <= 1, `equal columns ${widths}`);
    await fits(page); await shot(page, "p1", width);
  });

  test(`(${width}) П2: ONE yellow notice with the warning in the words of the server, the rows to skip in the list «Будут пропущены» (the server's preview after the answers)`, async () => {
    // the server's own words of the tables (REASON_TEXT, the warning of a group); the server has no ready sample of this preview after its change of the answers (SPEC 35), so it is made like the other frames of the mock
    Fr.reset();
    const sample = Fr.preview(Fr.counts(2, 0, 3), [...Fr.rows("7-Б", "SECOND_GROUP_DECLINED", "refused", "вы решили не добавлять: уже ходит в «9-А»", 2), ...Fr.rows("7-Б", "SECOND_GROUP_DECLINED", "refused", "вы решили не добавлять: уже ходит в «8-В»", 1)], [Fr.warn("7-Б: у группы нет цены — оплата не считается, пока цена не задана", "GROUP_NO_PRICE")]);
    const { page } = await run(sample, { to: "review", width });
    assert.deepEqual((await page.locator('[data-testid="import-counters"] li').allInnerTexts()).map(text), ["2 Будет добавлено", "0 Уже в группах", "3 Будет пропущено"]);
    assert.equal(await page.locator('[data-testid="import-warnings"]').count(), 1);
    assert.deepEqual((await page.locator('[data-testid="import-warnings"] li').allInnerTexts()).map(text), ["7-Б: у группы нет цены — оплата не считается, пока цена не задана"]);
    assert.deepEqual((await reasons(page).allInnerTexts()).map(text), [
      "7-Б — вы решили не добавлять: уже ходит в «9-А» · 2 ученика",
      "7-Б — вы решили не добавлять: уже ходит в «8-В» · 1 ученик",
    ]);
    assert.ok((await body(page)).includes("Будут пропущены"));
    assert.equal(await page.getByRole("button", { name: "Скачать отчёт" }).count(), 1);
    await fits(page); await shot(page, "p2", width);
  });

  test(`(${width}) П3: no right to money, openings in the file - the server's warning in the notice, the calm line of the openings is NOT shown, the button is active`, async () => {
    const { page } = await run(FRAMES.p3, { to: "review", width });
    assert.match(text(await page.locator('[data-testid="import-warnings"]').innerText()), /^Оплата и долг из файла не будут записаны: у вас нет права на деньги\./);
    assert.equal(await page.locator('[data-testid="import-openings"]').count(), 0);
    assert.equal(await page.getByRole("button", { name: "Подтвердить импорт" }).isEnabled(), true);
    await fits(page); await shot(page, "p3", width);
  });

  test(`(${width}) П4: a file error - ONE red block with the title and the line «лист, строка · поле: текст»; counters and lists are hidden; the commit is off; «1 ошибка» on the left`, async () => {
    const { page } = await run(FRAMES.p4, { to: "review", width });
    const block = page.locator('[data-testid="import-errors"]');
    assert.equal(await block.getAttribute("role"), "alert");
    assert.equal(text(await block.innerText()), "Исправьте файл и загрузите снова Ученики, строка 5 · Группа: В центре несколько активных групп с названием «Математика 7». Переименуйте одну из них или отправьте лишнюю в архив.");
    assert.equal(await page.locator('[data-testid="import-counters"]').count(), 0);
    assert.equal(await page.getByRole("button", { name: "Подтвердить импорт" }).isDisabled(), true);
    assert.equal(text(await page.locator('[data-testid="import-error-count"]').innerText()), "1 ошибка");
    await fits(page); await shot(page, "p4", width);
  });

  test(`(${width}) long names: the plate, the lines of the list, the warnings (more than five: the first five and «ещё 3») stay inside the window`, async () => {
    for (const [name, frame, to] of [["ld3", LONG.ld3, "done"], ["ld5", LONG.ld5, "done"], ["lp2", LONG.lp2, "review"]]) {
      const { page } = await run(frame, { to, width });
      if (name === "lp2") {
        assert.equal(await page.locator('[data-testid="import-warnings"] li').count(), 5);
        assert.equal(text(await page.getByRole("button", { name: "ещё 3" }).innerText()), "ещё 3");
        await fits(page); await shot(page, "lp2", width);
        await page.getByRole("button", { name: "ещё 3" }).click();
        assert.equal(await page.locator('[data-testid="import-warnings"] li').count(), 8);
        assert.match(text(await page.locator('[data-testid="import-warnings"] li').nth(7).innerText()), /^Строка 8: Телефон «908» не распознан/);
        assert.match(text(await page.locator('[data-testid="import-warnings"] li').first().innerText()), /^Подготовка к международным.*нет цены/, "a group-level warning has no «Строка»");
      } else {
        await reasons(page).first().click();
        await fits(page); await shot(page, name, width);
      }
    }
  });
}

test("the retry after a refused commit: ONE red block (the file errors with the title «не прошёл повторную проверку»), no second red line; the commit is off", async () => {
  const refused = { ok: false, counts: FRAMES.p4.counts, issues: FRAMES.p4.issues, credentials: [], skipped: [] };
  const { page } = await run(refused, { to: "refused", width: 1280, previewOf: FRAMES.p1 });
  const block = page.locator('[data-testid="import-errors"]');
  assert.match(text(await block.innerText()), /^Файл не прошёл повторную проверку — исправьте его и загрузите снова Ученики, строка 5 · Группа: В центре несколько активных групп/);
  assert.equal(await page.locator('[role="alert"]').count(), 1, "one red block, not two");
  assert.equal(await page.locator('[data-variant="error"]').count(), 1);
  assert.equal(await page.getByRole("button", { name: "Подтвердить импорт" }).isDisabled(), true);
  assert.equal(await page.locator('[data-testid="import-error-count"]').count(), 1);
});

test("the same warning of several rows is ONE line «{текст} · строки 3, 4, 5»; one row keeps «Строка n:»; a warning of a group stays as it is; the line is not lost on 375", async () => {
  const same = "Телефон не распознан — введите его текстом, например +998901234567";
  const frame = Fr.preview(Fr.counts(15, 0, 0), [], [
    Fr.warn("Математика 7: у группы нет цены — оплата не считается, пока цена не задана", "GROUP_NO_PRICE"),
    ...[3, 4, 5].map((n) => Fr.warn(same, "PHONE_UNREADABLE", n)),
    Fr.warn("Класс не указан — взят класс группы", "CLASS_FROM_GROUP", 6),
    Fr.warn(same, "PHONE_UNREADABLE", 9),
  ]);
  for (const width of [1280, 375]) {
    const { page } = await run(frame, { to: "review", width });
    assert.deepEqual((await page.locator('[data-testid="import-warnings"] li').allInnerTexts()).map(text), [
      "Математика 7: у группы нет цены — оплата не считается, пока цена не задана",
      `${same} · строки 3, 4, 5, 9`,
      "Строка 6: Класс не указан — взят класс группы",
    ]);
    await fits(page); await shot(page, "p2-folded", width);
    await page.close();
  }
});

test("refused rows (ROW_REFUSED, SECOND_GROUP_DECLINED of the frozen contract) are reasons in the list, not a «Сбой при обработке»; the counts of the server stand", async () => {
  Fr.reset();
  const fixture = Fr.commit(Fr.counts(1, 0, 2), [...Fr.rows("7-Б", "SECOND_GROUP_DECLINED", "refused", "вы решили не добавлять: уже ходит в «8-В»", 1), ...Fr.rows("7-Б", "ROW_REFUSED", "refused", "Долг на начало: укажите и сумму, и дату долга", 1)]);
  assert.deepEqual(fixture.skipped.map((row) => [row.code, row.kind]), [["SECOND_GROUP_DECLINED", "refused"], ["ROW_REFUSED", "refused"]]);
  const { page } = await run(fixture, { to: "done", width: 1280 });
  assert.deepEqual((await reasons(page).allInnerTexts()).map(text), [
    "7-Б — вы решили не добавлять: уже ходит в «8-В» · 1 ученик",
    "7-Б — Долг на начало: укажите и сумму, и дату долга · 1 ученик",
  ]);
  assert.doesNotMatch(await body(page), /Сбой при обработке/);
  assert.equal(text(await page.locator('[data-testid="import-outcome"]').innerText()), "Добавлено 1 из 3 Не добавлено: 2");
  assert.equal(await toneOf(page), "warning");
});

test("the CSV of the report is made from the server's whole sentence and carries the informational rows", async () => {
  const { page } = await run(SAMPLE("c3_commit_repeat"), { to: "done", width: 1280 });
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Скачать отчёт" }).click()]);
  const file = await download.path();
  const csv = norm(fs.readFileSync(file, "utf8"));
  assert.equal(csv.split("\r\n").length, 1 + 7 + 1, "head + 5 refused + 2 informational + the closing line");
  assert.match(csv, /В группе «9-А» нет мест: лимит 3, занято 3/);
  assert.match(csv, /Ученики;3;Каримова Лола;6-Д;Уже в этой группе/);
});
