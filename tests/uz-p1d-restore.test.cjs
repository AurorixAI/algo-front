// UZ P1-Д, section 15: the rebuilds that b855dbee took back (an old test pinned the source line) are back, and the old checks of the source are replaced by checks of what a person sees.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { launch, openPage } = require("./helpers/dom-page.cjs");
const { load } = require("./helpers/uz-build.cjs");

const root = path.join(__dirname, "..");
const plain = (text) => String(text).replace(/[\u00a0\u202f]/g, " ");

// ── «в «другой группе»» of the drawer ─────────────────────────────────────────────────────────────────────────────
test("the tag of a student in the drawer: the name of the group, «в «другой группе»» when it is not known, «без группы» - one phrase per case, in both builds", () => {
  const ru = load("ru")("lib/transfer-source.ts");
  assert.equal(ru.studentGroupTag(true, "9-А"), "в «9-А»");
  assert.equal(ru.studentGroupTag(true, undefined), "в «другой группе»");
  assert.equal(ru.studentGroupTag(true, ""), "в «другой группе»");
  assert.equal(ru.studentGroupTag(false, "9-А"), "без группы");
  assert.equal(ru.studentGroupTag(false, undefined), "без группы");
  const PAIRS = { "в «другой группе»": "boshqa guruhda", "без группы": "guruhsiz" };
  const uz = load("uz", PAIRS)("lib/transfer-source.ts");
  assert.equal(uz.studentGroupTag(true, undefined), "boshqa guruhda", "no quotes, no name made of a word");
  assert.equal(uz.studentGroupTag(false, undefined), "guruhsiz");
  assert.ok(uz.studentGroupTag(true, "9-А").includes("9-А") && !uz.studentGroupTag(true, "9-А").includes("boshqa"), "the known name stays in its own phrase");
});

// ── «У N учеников суммы и дни начисления те же» ───────────────────────────────────────────────────────────────────
test("«У N учеников суммы и дни начисления те же»: one template, the count word is the helper's; the Uzbek build has no leftover Russian word of the sentence", () => {
  const ru = load("ru")("lib/regime-preview.ts");
  for (const [n, words] of [[1, "1 ученика"], [2, "2 учеников"], [5, "5 учеников"], [11, "11 учеников"], [21, "21 ученика"]]) {
    assert.equal(ru.unchangedLine(n), `У ${words} суммы и дни начисления те же`);
  }
  const uz = load("uz", { "У {0} суммы и дни начисления те же": "{0} oʻquvchining summalari va hisoblash kunlari oʻzgarmaydi" })("lib/regime-preview.ts");
  const said = uz.unchangedLine(5);
  assert.ok(said.includes("oʻzgarmaydi") && !/суммы|дни/.test(said), said);
});

// ── the main button of the window of an excuse ───────────────────────────────────────────────────────────────────
test("the main button of the window of an excuse: подтвердить/отклонить × 1/3/21 (and with a debt) are the whole phrases of `excuseDecisionLabel`", () => {
  const D = load("ru")("lib/excuse-decision.ts");
  const I = load("ru")("lib/issued-debt.ts");
  const table = [
    ["confirmed", 1, "Подтвердить пропуск"], ["confirmed", 3, "Подтвердить 3 пропуска"], ["confirmed", 21, "Подтвердить 21 пропуск"],
    ["rejected", 1, "Отклонить пропуск"], ["rejected", 3, "Отклонить 3 пропуска"], ["rejected", 21, "Отклонить 21 пропуск"],
  ];
  for (const [decision, count, label] of table) assert.equal(D.excuseDecisionLabel(decision, count), label, `${decision} × ${count}`);
  const block = { debts: [{}] };
  assert.equal(I.labelWithDebt(D.excuseDecisionLabel("confirmed", 1), block, undefined, true), "Подтвердить пропуск и долг");
  assert.equal(I.labelWithDebt(D.excuseDecisionLabel("rejected", 3), block, undefined, false), "Отклонить 3 пропуска и подтвердить долг");
  assert.equal(I.labelWithDebt(D.excuseDecisionLabel("rejected", 3), null), "Отклонить 3 пропуска");
  // Uzbek: the button is a whole phrase per case; no half-translated pieces
  const uz = load("uz")("lib/excuse-decision.ts");
  for (const [decision, count] of [["confirmed", 1], ["confirmed", 3], ["rejected", 21]]) {
    const said = uz.excuseDecisionLabel(decision, count);
    assert.doesNotMatch(said.replace(/[⟦⟧]/g, ""), /[А-Яа-яЁё]/, `${decision} × ${count}: ${said}`);
  }
});

test("the window of an excuse takes its main button whole from `excuseDecisionLabel`: in the Uzbek code of the dialog no verb is put into a template of the count", () => {
  const { transform } = require("../i18n/core.cjs");
  const { loadDictionary } = require("../i18n/dict.cjs");
  const rel = "src/components/attendance/excuse-decision-dialog.tsx";
  const code = transform(rel, fs.readFileSync(path.join(root, rel), "utf8"), loadDictionary().lookup, true).code;
  assert.match(code, /const decisionLabel = excuseDecisionLabel\(decision, count\);/);
  assert.doesNotMatch(code, /\bverb\b/, "no verb of the button is built in the dialog");
  assert.doesNotMatch(code, /excusesWord/, "no plural tail of the count is built in the dialog");
});

// ── the retry of the page of a group ─────────────────────────────────────────────────────────────────────────────
let browser;
test.before(async () => {
  const css = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "algo-css-")), "tw.css");
  execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "ignore" });
  process.env.DOM_CSS = css;
  browser = await launch();
});
test.after(async () => { await browser.close(); });

const OWNER = { role: "owner", org_role: "owner" };
const SHOWN = (text) => [...document.querySelectorAll("body *")].some((node) => node.children.length === 0 && node.textContent.includes(text) && node.getBoundingClientRect().width > 0);
for (const [status, retry, words] of [[403, 0, "Oʻqituvchi emas"], [503, 1, "Xizmat ishlamayapti"], [503, 1, "Нет доступа к сервису"]]) {
  test(`the page of a group that was refused with ${status}: «Повторить» ${retry ? "is" : "is not"} there (the status decides, not the words of the message: «${words}»)`, async () => {
    const { page } = await openPage(browser, "paydue.entry.tsx", (request) => (request.path.startsWith("/auth/org/groups/g1") ? { status, json: { detail: words } } : null), { width: 1280, height: 800 });
    await page.evaluate((user) => window.mount("group", user), OWNER);
    await page.waitForFunction(SHOWN, "Не удалось загрузить группу", { timeout: 8000, polling: 50 });
    assert.equal(await page.getByRole("button", { name: "Повторить" }).count(), retry);
    assert.equal(await page.getByRole("link", { name: "К группам" }).count(), 1, "the way back stays");
    await page.close();
  });
}
