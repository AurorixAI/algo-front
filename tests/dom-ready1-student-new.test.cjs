// READY-1 ALGO-80 (SPEC 25): the page «Новый ученик» in a real DOM - the REAL page.  The page has NO check of «is there such a student already» (that is only in the import of Excel): it asks the
// server nothing about matches, shows no line about them, and the button of the creation is on as soon as the form is filled.  What stays: the failed link of the diagnostic after the student was
// created says so, right ABOVE the main button, and the main button («Создать ссылку ещё раз») repeats ONLY the link (the student is not created twice); the fields are closed (ALGO-80 Б2).
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");

const ctx = setup(test);
const SHOTS = process.env.R1_STUDENT_SHOTS || "";
const text = (s) => String(s ?? "").replace(/[\s ]+/g, " ").trim();
const NAME = "Джамшид Каримов";
const PHONE = "+998 90 123 45 67";
const FAILED = "Ученик создан, но ссылку на диагностику создать не удалось";

/** The server of the test: the student is created, the link of the diagnostic answers as `link()` says. */
async function open({ link, width = 1280 } = {}) {
  const { page, calls, errors } = await openPage(ctx.browser, "student-new.entry.tsx", (r) => {
    if (r.path === "/auth/org/students" && r.method === "POST") return { json: { id: "s-new", full_name: NAME } };
    if (r.path === "/auth/org/diagnostics" && r.method === "POST") return link ? link() : { json: { code: "ABC123", expires_at: null } };
    return null;
  }, { width, height: width === 375 ? 1700 : 1500 });
  await page.evaluate(() => window.mount());
  return { page, calls, errors };
}
const created = (calls) => calls.filter((c) => c.path === "/auth/org/students" && c.method === "POST");
const links = (calls) => calls.filter((c) => c.path === "/auth/org/diagnostics" && c.method === "POST");
const button = (page) => page.getByRole("button", { name: "Создать и получить ссылку" });
const again = (page) => page.getByRole("button", { name: "Создать ссылку ещё раз" });
/** After the failed link: the line stands directly above the main button (nothing between them, a small gap), both in the view, and no «Повторить» is left at the top. */
async function assertLineAboveMainButton(page) {
  const facts = await page.evaluate(() => {
    const notice = document.querySelector('[data-testid="student-link-failed"]');
    const main = [...document.querySelectorAll("#root button")].find((b) => /Создать ссылку ещё раз/.test(b.textContent));
    const n = notice.getBoundingClientRect(); const m = main.getBoundingClientRect();
    return { next: notice.nextElementSibling === main, gap: Math.round(m.top - n.bottom), noticeButtons: notice.querySelectorAll("button").length, repeats: [...document.querySelectorAll("#root button")].filter((b) => /^Повторить$/.test(b.textContent.trim())).length, below: n.bottom <= m.top };
  });
  assert.deepEqual({ next: facts.next, below: facts.below, noticeButtons: facts.noticeButtons, repeats: facts.repeats }, { next: true, below: true, noticeButtons: 0, repeats: 0 }, JSON.stringify(facts));
  assert.ok(facts.gap >= 0 && facts.gap <= 24, `a small gap between the line and the button: ${facts.gap}`);
}
/** The student exists: every field of the form is closed. */
async function assertFieldsClosed(page) {
  assert.equal(await page.getByLabel("Имя и фамилия").isDisabled(), true);
  assert.equal(await page.getByLabel("Телефон ученика").isDisabled(), true);
  assert.equal(await page.getByRole("combobox", { name: /Класс обучения/ }).isDisabled(), true);
  assert.equal(await page.locator('input[name="level"]').evaluateAll((els) => els.every((e) => e.disabled)), true, "the level radios");
  assert.equal(await page.locator("#admin-student-kommentariy").isDisabled(), true);
}
async function fill(page) {
  await page.getByLabel("Телефон ученика").fill(PHONE);
  await page.getByRole("combobox", { name: /Класс обучения/ }).click();
  await page.getByRole("option", { name: "7 класс" }).click();
  await page.getByLabel("Имя и фамилия").pressSequentially(NAME, { delay: 15 });
}
async function shot(page, name, width) { if (SHOTS) { await page.waitForTimeout(400); await page.locator("#root").screenshot({ path: `${SHOTS}/${name}-${width}.png` }); } }
/** Text is 12 px and more, a target is 44 px and more, nothing leaves the width. */
async function measure(page) {
  const bad = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll("#root *").forEach((el) => {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (own && parseFloat(getComputedStyle(el).fontSize) < 12) out.push(`font ${el.tagName} ${getComputedStyle(el).fontSize}`);
      const r = el.getBoundingClientRect();
      if (r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1)) out.push(`outside ${el.tagName}`);
    });
    document.querySelectorAll("#root button").forEach((el) => { if (/Создать ссылку ещё раз|Создать и получить ссылку/.test(el.textContent) && el.getBoundingClientRect().height < 43.5) out.push("target of the main button"); });
    if (document.documentElement.scrollWidth > window.innerWidth) out.push("page scrolls sideways");
    return out.slice(0, 8);
  });
  assert.deepEqual(bad, []);
}

for (const width of [1280, 375]) {
  test(`(${width}) n1: the page as it is - no check of a match: no request, no line, the button is on once the form is filled`, async () => {
    const { page, calls, errors } = await open({ width });
    await fill(page);
    assert.equal(await button(page).isEnabled(), true, "the button needs nothing but the form");
    await page.waitForTimeout(1200);          // longer than any pause of a lookup
    assert.equal(calls.filter((c) => /students\/matches/.test(c.path)).length, 0, "the page asks the server nothing about matches");
    assert.equal(await page.locator('[data-testid="student-match"], [data-testid="student-match-phone-shared"], [data-testid="student-create-why"]').count(), 0);
    assert.doesNotMatch(text(await page.locator("#root").innerText()), /уже есть в центре|совпад|Открыть карточку|тот же ученик/);
    await measure(page); await shot(page, "n1", width);
    // the creation sends the form as it is: no `confirm_other`
    await button(page).click();
    await page.getByText("Диагностика готова!").waitFor();
    assert.equal(created(calls).length, 1);
    assert.equal("confirm_other" in created(calls)[0].body, false);
    assert.equal(links(calls).length, 1);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) n3: the student is created, the link is not - the line «Ученик создан, но ссылку … не удалось» stands directly ABOVE the main button, the button says «Создать ссылку ещё раз» and makes ONLY the link, the fields are closed, no «Повторить» at the top`, async () => {
    let fails = 1;
    const { page, calls, errors } = await open({ width, link: () => (fails-- > 0 ? { status: 503, json: { detail: { code: "UNAVAILABLE", message: "Сервис недоступен" } } } : { json: { code: "ABC123", expires_at: null } }) });
    await fill(page);
    await button(page).click();
    const notice = page.locator('[data-testid="student-link-failed"]');
    await notice.waitFor();
    assert.equal(text(await notice.innerText()), FAILED);
    assert.doesNotMatch(text(await page.locator("#root").innerText()), /Ошибка при создании ученика/, "not the lie «the student was not created»");
    assert.equal(await button(page).count(), 0, "the first caption of the main button is gone");
    assert.equal(await again(page).isEnabled(), true, "the main button is on: it makes the link");
    await assertLineAboveMainButton(page);
    await assertFieldsClosed(page);
    assert.equal(created(calls).length, 1);
    assert.equal(await notice.isVisible() && await again(page).isVisible(), true, "the line and the button are in view right after the press, without scrolling");
    await measure(page); await shot(page, "n3", width);
    await again(page).click();
    await page.getByText("Диагностика готова!").waitFor();
    assert.equal(created(calls).length, 1, "the student was created ONCE");
    assert.equal(links(calls).length, 2, "the link was tried twice");
    assert.equal(links(calls)[1].body.student_id, "s-new", "the retry is for the student that was created");
    assert.deepEqual(errors.filter((e) => !/status of 503/.test(e)), [], "only the 503 of the link, which this test makes on purpose");
  });
}

test("a second failure of the link keeps the same line and the same button, the fields stay closed, still without a second student; «Добавить ещё» after success starts a clean form", async () => {
  const { page, calls } = await open({ link: () => ({ status: 503, json: { detail: { code: "UNAVAILABLE", message: "Сервис недоступен" } } }) });
  await fill(page);
  await button(page).click();
  const notice = page.locator('[data-testid="student-link-failed"]');
  await notice.waitFor();
  await again(page).click();
  await page.waitForTimeout(500);
  assert.equal(await notice.count(), 1);
  assert.equal(await again(page).isEnabled(), true, "the same main button after the second failure");
  await assertFieldsClosed(page);
  assert.equal(created(calls).length, 1);
  assert.equal(links(calls).length, 2);
});

test("the page has no part of the old check: no component, no helper, no `confirm_other`, no request of matches in the code of the screen", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const root = path.join(__dirname, "..");
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const src = walk(path.join(root, "src")).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => fs.readFileSync(f, "utf8")).join("\n");
  for (const gone of [/confirm_other/, /getStudentMatches/, /StudentMatchBlock/, /studentMatchView/, /STUDENT_NAME_MATCH/, /students\/matches/, /interface StudentMatches/]) assert.doesNotMatch(src, gone, String(gone));
  assert.equal(fs.existsSync(path.join(root, "src/components/students/student-match-block.tsx")), false);
  assert.equal(fs.existsSync(path.join(root, "src/lib/student-match.ts")), false);
  const e2e = walk(path.join(root, "e2e")).filter((f) => /\.(ts|mjs)$/.test(f) && !/node_modules|playwright-report/.test(f)).map((f) => fs.readFileSync(f, "utf8")).join("\n");
  assert.doesNotMatch(e2e, /confirm_other/, "the helpers of the end-to-end set send no `confirm_other`");
  // the shared RadioCard stays: the window of the import and the choice of the level use it
  assert.match(src, /import \{ RadioCard \} from "@\/components\/ui\/radio-card"/);
});
