// READY-1 ALGO-80, пачка S-X (SPEC 63.1, 63.3, 63.4, 63.6): ОДНО правило «записывать нечего и вопросов нет» на всех путях назад к экрану (после 409, после обрыва, после чужой записи), счётчики плиток по видимым ответам,
// шаг загрузки на телефоне, вопрос «Закрыть без записи?» только из-за ответов, которые человек видит.  Настоящий ImportModal в настоящем DOM; сервер играет стенд `Q.writeStand` / `Q.server` по договору 62.1-62.3.
// Кадры (R1_IMPORT_SHOTS): `upload-step`-ы на обеих ширинах.  Числа руками: файл `wide()` = 4 «похожих» (2, 3, 10, 11) + 4 короткие (4, 5, 12, 13) + 1 «одни и те же» (7) + 2 «уже здесь» (8, 9); после записи соседа - 0 / 11 / 0.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const Q = require("./helpers/import-matches-fake.cjs");
const { plain: text } = require("./helpers/server-words.cjs");

const ctx = setup(test);
const SHOTS = process.env.R1_IMPORT_SHOTS || "";
const BUSY = '[aria-busy="true"]';
const COMMIT = "Подтвердить импорт";
const dialog = (page) => page.locator('[role="dialog"]');
const settle = (page) => page.waitForSelector(BUSY, { state: "detached", timeout: 8000 });
const cardOf = (page, n) => page.locator(`[data-testid="import-match"][data-row="${n}"]`);
const commitButton = (page) => page.getByRole("button", { name: COMMIT });
const appliedLine = (page) => page.locator('[data-testid="import-applied"]');
const similar = (page) => page.locator('[data-testid="import-group"][data-situation="similar"]');
const previews = (calls) => calls.filter((c) => c.path === "/auth/org/import/preview");
const commits = (calls) => calls.filter((c) => c.path === "/auth/org/import/commit");
const NEW = /^Новый ученик/;
const shot = async (page, name, width) => { if (SHOTS) { await page.mouse.move(0, 0); await page.waitForTimeout(450); await dialog(page).screenshot({ path: `${SHOTS}/${name}-${width}.png` }); } };
async function open(answer, { width = 1280, upload = false } = {}) {
  const run = await openPage(ctx.browser, "import.entry.tsx", answer, { width, height: width === 375 ? 5200 : 3600 });
  run.page.setDefaultTimeout(15000);
  await run.page.evaluate(() => window.mount());
  if (upload) return run;
  await run.page.setInputFiles('input[type="file"]', { name: "import.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await run.page.getByRole("button", { name: "Далее" }).click();
  await run.page.waitForSelector('[data-testid="import-counters"], [data-testid="import-errors"]');
  return run;
}

for (const width of [1280, 375]) {
  test(`(${width}) 63.1 чужая запись закончилась, человек сам нажал «Отменить» (счёт) - сервер: всё уже записано (0 / 11 / 0): «уже записано» и «Закрыть», без замечания с номерами и без «Подтвердить»; ответ снят, записи нет`, async () => {
    const base = Q.wide();
    const stand = Q.writeStand(base);
    const { page, calls } = await open(stand.answer, { width });
    await cardOf(page, 3).getByRole("radio", { name: NEW }).click(); await settle(page);
    await similar(page).getByRole("button", { name: /^Новые ученики/ }).click(); await settle(page);
    // сосед записал весь файл и закончил, экран об этом не знает; человек нажимает «Отменить» - счёт идёт уже по записанному файлу
    stand.start(); stand.finish();
    await appliedLine(page).getByRole("button", { name: /^Отменить/ }).click();
    await page.waitForFunction(() => /всё уже записано/.test(document.querySelector('[data-testid="import-commit-lost"]')?.textContent ?? ""));
    await settle(page);
    assert.equal(text(await page.locator('[data-testid="import-commit-lost"]').innerText()), "Запись закончилась. Файл проверен заново — всё уже записано.");
    assert.equal(await page.locator('[data-testid="import-changed"]').count(), 0, "замечания с номером строки, которой на экране нет, - нет");
    assert.equal(await commitButton(page).count(), 0, "«Подтвердить импорт» нет");
    assert.equal(await page.getByRole("button", { name: /^Закрыть — файл записан/ }).count(), 1, "главная кнопка - «Закрыть»");
    assert.equal(await appliedLine(page).count(), 0);
    assert.equal(commits(calls).length, 0, "ничего не записано: дубля нет");
    assert.equal(await page.locator('[data-testid="import-counters"] li b').nth(1).innerText(), "11", "«Уже в группах» - числа сервера");
    await shot(page, "foreign-write-recount-done", width);
  });
}

test("63.3 стенд: ответ «Новый ученик» - ещё один к добавлению (образец s6: enrolled 1, new 1); нужен ответ - строки, которые ждут; число «Уже в группах» не трогается", () => {
  const base = Q.wide();
  const key = (n) => base.review.find((r) => r.row === n).row_key;
  const answered = Q.reflect(base, { answers: { 2: { who: "new", second_group: null, key: key(2) } } });
  assert.equal(answered.counts.students_enrolled, base.counts.students_enrolled + 1, "ответ строки 2 - один к добавлению");
  assert.equal(answered.counts.students_new, base.counts.students_new + 1);
  assert.equal(answered.counts.students_pending, base.counts.students_pending - 1);
  assert.equal(answered.counts.students_unchanged, base.counts.students_unchanged);
  assert.equal(answered.review.filter((r) => r.required).length, answered.counts.students_pending, "«Нужен ответ» = строки, которые ждут");
  const nobody = Q.reflect(base, { answers: {} });
  assert.deepEqual(nobody.counts, base.counts, "без ответов числа плана");
});

test("63.6 «Закрыть без записи?» спрашивает только из-за ответов, которые человек видит: ответ строки, которая перестала быть вопросом (в памяти он только чтобы уйти серверу), вопроса не вызывает; видимый ответ - вызывает", async () => {
  const list = Q.inheritList();
  // ответ «Добавить» в короткой строке 14: она выходит из списка (сервер её не называет), больше ответов нет
  const gone = () => { const out = list.state({}); out.review = out.review.filter((row) => row.row !== 14); return Q.exact(out); };
  const { page } = await open(Q.server(list.before, { after: (decisions) => (decisions.answers["14"] ? gone() : null) }));
  await page.locator('[data-testid="import-short"][data-row="14"]').getByRole("radio", { name: /^Добавить/ }).click(); await settle(page);
  assert.equal(await page.locator('[data-testid="import-short"][data-row="14"]').count(), 0, "строка 14 вышла из списка");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  assert.equal(await page.getByText("Закрыть без записи?").count(), 0, "вопроса нет: на экране нет ни одного ответа");
  assert.equal(await page.evaluate(() => window.__closed === true), true, "окно закрылось");
  await page.close();
  // видимый ответ: вопрос стоит
  const base = Q.load("preview_s2_matches");
  const other = await open(Q.server(base));
  await cardOf(other.page, 3).getByRole("radio", { name: NEW }).click(); await settle(other.page);
  await other.page.keyboard.press("Escape");
  await other.page.getByText("Закрыть без записи?").waitFor();
  assert.equal(await other.page.evaluate(() => window.__closed === true), false, "окно ждёт ответа человека");
  await other.page.close();
});

test("63.4 шаг загрузки на телефоне: заголовок «Шаг 1 — скачайте шаблон» в одну строку, кнопка «Скачать .xlsx» под текстом во всю ширину карточки; на 1280 кнопка справа от текста, как была", async () => {
  const rect = async (page) => { await page.getByText("Шаг 1 — скачайте шаблон").waitFor(); return page.evaluate(() => {
    const head = [...document.querySelectorAll("p")].find((p) => /Шаг 1/.test(p.textContent));
    const button = [...document.querySelectorAll("button")].find((b) => /Скачать \.xlsx/.test(b.textContent));
    const card = head.closest("div.rounded-2xl");
    const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
    return { head: box(head), button: box(button), card: box(card), line: parseFloat(getComputedStyle(head).lineHeight) };
  }); };
  const phone = await open(Q.server(Q.load("preview_s5_answered")), { width: 375, upload: true });
  const m = await rect(phone.page);
  assert.ok(m.head.h <= m.line * 1.2, `заголовок в одну строку (${m.head.h} при строке ${m.line})`);
  assert.ok(m.button.y >= m.head.bottom, "кнопка под текстом");
  assert.ok(m.button.w >= m.card.w - 40, `кнопка во всю ширину карточки (${m.button.w} из ${m.card.w})`);
  await shot(phone.page, "upload-step", 375);
  await phone.page.close();
  const wide = await open(Q.server(Q.load("preview_s5_answered")), { width: 1280, upload: true });
  const d = await rect(wide.page);
  assert.ok(d.button.x >= d.head.right - 1, "на 1280 кнопка справа от текста");
  assert.ok(d.button.w < 200, `и по размеру своя (${d.button.w})`);
  await shot(wide.page, "upload-step", 1280);
  await wide.page.close();
});
