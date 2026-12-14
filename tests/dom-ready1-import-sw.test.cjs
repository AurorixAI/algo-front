// READY-1 ALGO-80, пачка S-W (SPEC 61.1-61.6 по поправке 62.1-62.6): ответ человека несёт ключ строки, решает СЕРВЕР.  Экран только отправляет `key`, снимает ровно строки из `dropped_rows` (счёт) и `changed_rows` (отказ записи),
// пока идёт запись центра - список только для чтения, подсказка «до N строк на лист» из `max_rows`.  Настоящий ImportModal в настоящем DOM; сервер играет стенд `Q.server` / `Q.writeStand` по договору 62.1-62.3
// (ключ каждого ответа сверяется с `row_key` строки в плане, который сервер считает СЕЙЧАС; во время записи - промежуточный план: часть строк записана и у них новый ключ).
// Числа руками: файл `wide()` = 4 «похожих» (строки 2, 3, 10, 11) + 4 короткие (4, 5, 12, 13) + 1 «одни и те же» (7) + 2 «уже здесь» (8, 9); ключ строки 3 — `ae7e86…`.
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
const HEAD = "Данные в центре изменились, пока окно было открыто.";
const PLAN_ONLY = `${HEAD} Проверьте ответы.`;
const dialog = (page) => page.locator('[role="dialog"]');
const settle = (page) => page.waitForSelector(BUSY, { state: "detached", timeout: 8000 });
const cardOf = (page, n) => page.locator(`[data-testid="import-match"][data-row="${n}"]`);
const commitButton = (page) => page.getByRole("button", { name: COMMIT });
const changedLine = (page) => page.locator('[data-testid="import-changed"]');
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
const counters = async (page) => ({
  added: Number(await page.locator('[data-testid="import-counters"] li b').nth(0).innerText()),
  pending: Number(await page.locator('[data-testid="import-pending"] b').innerText()),
});
const keyOfRow = (plan, n) => plan.review.find((r) => r.row === n).row_key;

for (const width of [1280, 375]) {
  test(`(${width}) 62.5 D / 63.1: чужая запись идёт - список только для чтения (ответы, ключи, токен не меняются); запись кончилась, «Проверить» - сосед записал всё: «уже записано» и «Закрыть», без замечания с номерами и без «Подтвердить», записи нет`, async () => {
    const base = Q.wide();
    const stand = Q.writeStand(base);
    const { page, calls } = await open(stand.answer, { width });
    const firstToken = base.plan_token;
    // строка 3 - «Новый ученик»; массовое «Новые ученики» (строки 2, 3, 10, 11): в памяти «Отменить» для строки 3 лежит её «Новый ученик» с ключом строки 3
    await cardOf(page, 3).getByRole("radio", { name: NEW }).click(); await settle(page);
    await similar(page).getByRole("button", { name: /^Новые ученики/ }).click(); await settle(page);
    assert.equal(await appliedLine(page).count(), 1, "«Отменить» стоит");
    // сосед начал писать тот же файл; человек нажимает «Отменить» - экран ещё не знает
    stand.start();
    await appliedLine(page).getByRole("button", { name: /^Отменить/ }).click(); await settle(page);
    await page.locator('[data-testid="import-commit-busy"]').waitFor();
    assert.equal(await changedLine(page).count(), 0, "пока запись идёт, замечания нет (снятия не применяются)");
    assert.equal(await commitButton(page).isDisabled(), true);
    // список только для чтения: ни одна карточка и ни одна массовая кнопка не нажимается
    assert.ok((await page.locator("fieldset:disabled").count()) >= 1, "весь список заперт");
    assert.equal(await similar(page).getByRole("button", { name: /^Новые ученики/ }).isDisabled(), true, "массовая кнопка заперта");
    const lastRunning = previews(calls).at(-1);
    assert.equal(Q.decisionsOf(lastRunning).answers["3"].key, keyOfRow(base, 3), "ключ ответа строки 3 тот, на котором он дан");
    assert.equal(Q.decisionsOf(lastRunning).plan_token, firstToken, "токен - прежний");
    await shot(page, "read-only-while-writing", width);
    stand.finish();
    await page.locator('[data-testid="import-commit-busy"]').getByRole("button", { name: "Проверить" }).click();
    await page.waitForFunction(() => /всё уже записано/.test(document.querySelector('[data-testid="import-commit-lost"]')?.textContent ?? "")); await settle(page);
    const checked = previews(calls).at(-1);                                  // «Проверить» послал прежние ответы с прежними ключами и прежний токен
    assert.equal(Q.decisionsOf(checked).answers["3"].key, keyOfRow(base, 3));
    assert.equal(Q.decisionsOf(checked).plan_token, firstToken, "токен не менялся во время записи");
    // 63.1: сосед записал всё; записывать нечего, вопросов нет - «уже записано» и «Закрыть» (строки 3 на экране нет: замечания с номером нет), «Подтвердить» нет
    assert.equal(text(await page.locator('[data-testid="import-commit-lost"]').innerText()), "Запись закончилась. Файл проверен заново — всё уже записано.");
    assert.equal(await changedLine(page).count(), 0, "замечания с номером строки, которой на экране нет, - нет");
    assert.equal(await commitButton(page).count(), 0, "«Подтвердить импорт» нет: записывать нечего");
    assert.equal(await page.getByRole("button", { name: /^Закрыть — файл записан/ }).count(), 1, "главная кнопка - «Закрыть»");
    assert.equal(await appliedLine(page).count(), 0, "«Отменить» ушло вместе с ответом");
    assert.equal(commits(calls).length, 0, "ничего не записано: дубля нет");
    await shot(page, "foreign-write-undo-notice", width);
  });

  test(`(${width}) 62.5 E: экран «ошибся» и послал старый ответ (центр изменился, пересчёта не было) - сервер отказал QUESTIONS_CHANGED с changed_rows [3]: его слова и номер, ответ снят, список открыт, новая проверка идёт без него, второй записи нет`, async () => {
    const before = Q.load("preview_s2_matches");
    before.review = before.review.filter((r) => r.row <= 3);
    before.situations = before.situations.filter((one) => one.key === "similar").map((one) => ({ ...one, count: 2 }));
    before.counts = { ...before.counts, students_total: 2, students_pending: 2, students_unchanged: 0, students_existing: 2, students_new: 0, students_enrolled: 0 };
    const neighbour = Q.clone(before);
    neighbour.review.find((r) => r.row === 3).row_key = "the-neighbour-wrote-row-3";
    neighbour.plan_token = "e".repeat(64);
    let moved = false;
    const answer = Q.server(before, { current: () => (moved ? neighbour : before), after: (decisions) => (moved ? Q.exact(Q.reflect(neighbour, decisions)) : null) });
    const { page, calls } = await open(answer, { width });
    await cardOf(page, 3).getByRole("radio", { name: NEW }).click(); await settle(page);
    await cardOf(page, 2).getByRole("radio", { name: NEW }).click(); await settle(page);
    moved = true;                                                              // сосед записал, экран не знает
    await commitButton(page).click();
    await changedLine(page).waitFor(); await settle(page);
    const refusal = Q.read("c3v_commit_questions_changed").issues.find((i) => i.code === "QUESTIONS_CHANGED").message;
    assert.equal(text(await changedLine(page).innerText()), `${text(refusal)} Ответ в строке 3 снят — проверьте его.`, "слова сервера и номер строки из `changed_rows`");
    assert.equal(commits(calls).length, 1, "отказ ничего не записал, второй записи нет");
    assert.equal(Q.decisionsOf(commits(calls)[0]).answers["3"].key, keyOfRow(before, 3), "ушёл ключ строки, на которой дан ответ");
    assert.equal(await cardOf(page, 3).getByRole("radio", { name: NEW }).isChecked(), false, "ответ строки 3 снят");
    assert.equal(await page.locator('[data-testid="import-match-folded"][data-row="2"]').count(), 1, "ответ строки 2 (ключ тот же) остался");
    assert.deepEqual(Object.keys(Q.decisionsOf(previews(calls).at(-1)).answers), ["2"], "новая проверка идёт без снятого ответа");
    assert.equal(Q.decisionsOf(previews(calls).at(-1)).plan_token, neighbour.plan_token, "и с токеном отказа");
    assert.equal(await commitButton(page).isDisabled(), true, "строка 3 ждёт ответа");
    // 63.3: счётчики соответствуют видимым ответам: строка 2 - «Новый ученик» (+1 к добавлению), строка 3 ждёт (нужен ответ 1)
    assert.deepEqual(await counters(page), { added: 1, pending: 1 }, "«Будет добавлено» 1 (строка 2), «Нужен ответ» 1 (строка 3)");
    await shot(page, "questions-changed-numbers", width);
  });
}

test("62.5 F: отказ QUESTIONS_CHANGED только из-за токена (changed_rows пуст) - слова сервера без номеров, ответы остаются", async () => {
  const before = Q.load("preview_s5_answered");
  const moved = Q.clone(before);
  moved.plan_token = "f".repeat(64);
  let flip = false;
  const answer = Q.server(before, { current: () => (flip ? moved : before), after: () => (flip ? Q.exact(moved) : null) });
  const { page, calls } = await open(answer);
  flip = true;
  await commitButton(page).click();
  await changedLine(page).waitFor(); await settle(page);
  const refusal = Q.read("c3v_commit_questions_changed").issues.find((i) => i.code === "QUESTIONS_CHANGED").message;
  assert.equal(text(await changedLine(page).innerText()), text(refusal), "ни одной строки не названо - слова сервера как есть");
  assert.equal(commits(calls).length, 1);
});

test("62.5 G: чужая запись закончилась, пересчёт после ответа: сервер назвал строку 3 в `dropped_rows` - ответ строки 3 снят, замечание с номером, ответ строки 2 остался, токен и ключи пересчитаны только по списку сервера", async () => {
  const before = Q.load("preview_s2_matches");
  const neighbour = Q.clone(before);
  neighbour.review.find((r) => r.row === 3).row_key = "a-key-after-the-write-of-the-neighbour";
  let wrote = false;
  const answer = Q.server(before, { current: () => (wrote ? neighbour : before), after: (decisions) => (wrote ? Q.exact(Q.reflect(neighbour, decisions)) : null) });
  const { page, calls } = await open(answer);
  await cardOf(page, 3).getByRole("radio", { name: NEW }).click(); await settle(page);
  wrote = true;
  await cardOf(page, 2).getByRole("radio", { name: NEW }).click(); await settle(page);
  await changedLine(page).waitFor();
  assert.equal(text(await changedLine(page).innerText()), `${HEAD} Ответ в строке 3 снят — проверьте его.`);
  assert.equal(await cardOf(page, 3).getByRole("radio", { name: NEW }).isChecked(), false);
  assert.equal(await page.locator('[data-testid="import-match-folded"][data-row="2"]').count(), 1);
  assert.deepEqual(Object.keys(Q.decisionsOf(previews(calls).at(-1)).answers), ["2"]);
});

test("62.5 H: сменился токен плана БЕЗ снятых строк (умолчание строки без ответа) - слова «Проверьте ответы» без номеров, «Отменить» уходит", async () => {
  const list = Q.secondList(4);
  const same = list.state({}).situations[0].actions[0];
  let moved = false;
  const answer = Q.server(list.before, { after: (decisions) => (moved ? Q.exact({ ...list.state(decisions.answers), plan_token: "h".repeat(64) }) : null) });
  const { page } = await open(answer);
  moved = true;
  await similar(page).getByRole("button", { name: same.label }).click();
  await changedLine(page).waitFor();
  assert.equal(text(await changedLine(page).innerText()), PLAN_ONLY);
  assert.equal(await appliedLine(page).count(), 0);
});

test("62.5 I: свой ответ убрал вопрос (строка 14 ушла из списка, сервер её не называет) - ни замечания, ни отказа; ответ уходит на сервер дальше с тем же ключом", async () => {
  const list = Q.inheritList();
  const { page, calls } = await open(Q.server(list.before, { after: (decisions) => (Object.keys(decisions.answers).length ? list.state(decisions.answers) : null) }));
  await page.locator('[data-testid="import-short"][data-row="14"]').getByRole("radio", { name: /^Добавить/ }).click(); await settle(page);
  await similar(page).getByRole("button", { name: /^Новые ученики/ }).click(); await settle(page);
  assert.equal(await page.locator('[data-testid="import-short"][data-row="14"]').count(), 0, "строка 14 вышла из списка");
  assert.equal(await changedLine(page).count(), 0, "замечания нет: сменить ключ строки ответом человек не может");
  const last = Q.decisionsOf(previews(calls).at(-1));
  assert.equal(last.answers["14"].key, keyOfRow(list.before, 14), "ответ строки 14 уходит дальше с ключом, на котором он дан (сервер его не называет и молча не считает)");
  assert.equal(previews(calls).length, 3, "лишних счетов нет");
});

for (const width of [1280, 375]) {
  test(`(${width}) 62.6 подсказка «до N строк на лист»: число сервера (ручка читается через getImportMaxRows) стоит на шаге загрузки ДО выбора файла`, async () => {
    const { page, calls } = await open(Q.server(Q.load("preview_s5_answered"), { limits: 1000 }), { width, upload: true });
    await page.waitForFunction(() => /строк\sна\sлист/.test(document.querySelector('[data-testid="import-limits"]')?.textContent ?? ""));
    assert.equal(text(await page.locator('[data-testid="import-limits"]').innerText()), "Только .xlsx, до 5 МБ, до 1 000 строк на лист");
    assert.equal(calls.filter((c) => c.path === "/auth/org/import/limits").length, 1, "одна ручка, один запрос");
    await shot(page, "rows-limit-hint", width);
    await page.close();
  });
}

test("62.6 ручки пределов нет (404) или в ответе нет `max_rows`: подсказки нет, ошибки нет", async () => {
  const { page } = await open(Q.server(Q.load("preview_s5_answered")), { upload: true });
  await page.waitForTimeout(400);
  assert.equal(text(await page.locator('[data-testid="import-limits"]').innerText()), "Только .xlsx, до 5 МБ");
  assert.equal(await page.locator('[role="alert"]').count(), 0);
  await page.close();
  const other = await open((request) => (request.path === "/auth/org/import/limits" ? { json: { other: 1 } } : null), { upload: true });
  await other.page.waitForTimeout(400);
  assert.equal(text(await other.page.locator('[data-testid="import-limits"]').innerText()), "Только .xlsx, до 5 МБ");
  await other.page.close();
});

test("62.1-62.3 стенд: ответ без `key` - 422; устаревший ключ - `dropped_rows` в счёте и QUESTIONS_CHANGED с `changed_rows` в записи; в готовых картах `key` = row_key строки", () => {
  const base = Q.load("preview_s2_matches");
  const answer = Q.server(base);
  const asRequest = (path, decisions) => ({ path, raw: `name="decisions"\r\n\r\n${JSON.stringify(decisions)}\r\n--` });
  assert.equal(answer(asRequest("/auth/org/import/preview", { plan_token: "", answers: { 3: { who: "new", second_group: null } } })).status, 422);
  const stale = answer(asRequest("/auth/org/import/preview", { plan_token: "", answers: { 3: { who: "new", second_group: null, key: "old" } } })).json;
  assert.deepEqual(stale.dropped_rows, [3]);
  const refused = answer(asRequest("/auth/org/import/commit", { plan_token: "", answers: { 3: { who: "new", second_group: null, key: "old" } } })).json;
  assert.equal(refused.ok, false);
  assert.deepEqual(refused.changed_rows, [3]);
  assert.ok(refused.issues.some((i) => i.code === "QUESTIONS_CHANGED"));
  for (const sit of base.situations) for (const action of sit.actions) for (const [row, one] of Object.entries(action.answers)) assert.equal(one.key, base.review.find((r) => String(r.row) === row).row_key, `карта «${action.label}», строка ${row}`);
});
