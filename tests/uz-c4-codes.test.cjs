// UZ-С4 А (LESSONS 352 / 351): the SAME answer of the server in Russian and in Uzbek leads the screen down the SAME branch.
// The samples in `fixtures/uz-c4/<name>.<lang>.json` are the REAL answers of the routes of the server (tests/test_uz_c4_*_pg.py write them with C4_DUMP); the words differ, the codes and fields do not.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const transpile = (source) => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX } }).outputText;
require.extensions[".ts"] = (mod, filename) => mod._compile(transpile(fs.readFileSync(filename, "utf8")), filename);
require.extensions[".tsx"] = (mod, filename) => mod._compile(transpile(fs.readFileSync(filename, "utf8")), filename);
const lib = (name) => require(path.join(root, "src/lib", name));
const sample = (name, lang) => JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/uz-c4", `${name}.${lang}.json`), "utf8"));
const LANGS = ["ru", "uz"];
const CYR = /[А-Яа-яЁё]/;

/** What `api()` makes of an error answer: status, the message of the detail, its code, the detail itself (src/lib/error-body.ts). */
function failureOf(status, body) {
  const detail = body.detail;
  const message = typeof detail === "string" ? detail : detail?.message ?? "";
  const code = (typeof detail === "object" && detail?.code) || body.code;
  return Object.assign(new Error(message), { status, code, detail: typeof detail === "object" ? detail : undefined });
}

test("А3 NOBODY_CAME: the QUESTION is a field; the title is not repeated in either language, the other road is the server's", () => {
  const A = lib("attendance-ops.ts");
  const questions = {};
  for (const lang of LANGS) {
    const failure = A.lessonFailure(failureOf(409, sample("nobody_came", lang)), "finish", "x");
    assert.equal(failure.kind, "nobody_came", lang);
    assert.ok(failure.question && failure.text.endsWith(failure.question), lang);
    const ask = A.nobodyCameQuestion(failure.question);
    assert.equal(ask.title, "Никто не пришёл?");
    assert.ok(ask.message.startsWith(failure.question.charAt(0).toUpperCase()), lang);
    assert.ok(!ask.message.includes("\n\n"), `${lang}: the server's question names the other road itself - ours is not added`);
    questions[lang] = failure.question;
  }
  assert.ok(CYR.test(questions.ru) && !CYR.test(questions.uz), "the Uzbek question is Uzbek");
  const uzMessage = A.nobodyCameQuestion(questions.uz).message;
  assert.ok(!uzMessage.includes("Hech kim kelmadi"), "the Uzbek title («Hech kim kelmadi.») is not repeated in the text");
});

test("А6 EXCUSE_REASON_REQUIRED: the code decides in both languages; a refusal of another length has none", () => {
  const A = lib("attendance-ops.ts");
  for (const lang of LANGS) assert.equal(A.isExcuseReasonRequired(failureOf(400, sample("excuse_reason", lang))), true, lang);
  assert.equal(A.isExcuseReasonRequired(failureOf(400, { detail: "Причина должна содержать от 3 до 300 символов" })), false);
  assert.equal(A.isExcuseReasonRequired(new Error("Укажите причину уважительного пропуска")), false, "the same words with no code are not read");
});

test("А8 STUDENT_ALREADY_ARCHIVED / STUDENT_NOT_ARCHIVED: the card is out of date by the code, in both languages", () => {
  const S = lib("student-archive.ts");
  for (const lang of LANGS) {
    assert.equal(S.isStaleArchiveConflict("archive", failureOf(409, sample("archive_already", lang))), true, lang);
    assert.equal(S.isStaleArchiveConflict("restore", failureOf(409, sample("archive_not_archived", lang))), true, lang);
    assert.equal(S.isStaleArchiveConflict("restore", failureOf(409, sample("archive_already", lang))), false, `${lang}: the code of the other action`);
  }
});

test("А11 MONEY_ACCESS_DENIED: a role without the money right gets OUR bare words in both languages, so the card replaces them", () => {
  const I = lib("issued-debt.ts");
  for (const lang of LANGS) {
    const failure = failureOf(403, sample("money_denied", lang));
    assert.equal(I.isIssuedNeedsRight(failure), true, lang);
    assert.equal(I.refusalWords(failure), I.MONEY_BARE_TEXT, lang);
  }
  // the card (the DOM tests `dom-sy-money` / `ledger-freeze-front` draw it): the refusal «bare» is OUR constant, nothing else
  const block = fs.readFileSync(path.join(root, "src/components/money/issued-debt-block.tsx"), "utf8");
  assert.match(block, /const bare = !verbatim && message === MONEY_BARE_TEXT;/);
  assert.doesNotMatch(block, /нет доступа к оплатам/i);
  assert.equal(I.refusalWords({ status: 403, code: "ISSUED_NEEDS_MONEY_RIGHT", message: "Слова сервера об этом действии" }), "Слова сервера об этом действии", "a refusal with words of its own stays in them");
});

test("А4 «Оплата с»: the reason of the day is the field day_reason in both languages; the sentence of a return has none", () => {
  const P = lib("pay-from.ts");
  const T = lib("enrol-terms.ts");
  for (const lang of LANGS) {
    const def = P.normalizePayFromDefault(sample("pay_from_default", lang));
    assert.ok(def.day_reason && def.text.endsWith(def.day_reason), lang);
    assert.equal(T.payFromReason(def), def.day_reason, lang);
    const billing = P.normalizeBilling(sample("pay_from_add", lang));
    assert.ok(billing.day_reason && billing.text.endsWith(billing.day_reason), lang);
    const day = { student_id: "s1", billing: sample("pay_from_add", lang) };
    assert.equal(P.returnSentencesOfBulk({ students: [day] }).size, 0, `${lang}: a sentence about the day is not a sentence of a return`);
    const ret = { student_id: "s2", billing: { ...sample("pay_from_add", lang), day_reason: null, text: "Возврат в том же периоде: ноябрь уже в счёте и заново не считается." } };
    assert.deepEqual([...P.returnSentencesOfBulk({ students: [day, ret] }).keys()], ["s2"], lang);
  }
});

test("А5 «Моя зарплата»: the line under the numbers is the field summary_line (the chip already says «Предварительно»)", () => {
  const P = lib("my-payroll-profile.ts");
  const lines = {};
  for (const lang of LANGS) {
    const raw = sample("profile_going", lang);
    const profile = P.normalizeProfile(raw);
    assert.equal(profile.preliminary, true, lang);
    assert.equal(profile.summaryLine, raw.summary_line, lang);
    lines[lang] = P.summaryLine({ ...profile, note: null });          // the `note` of the server (what can change) wins when it is there
    assert.equal(lines[lang], raw.summary_line, lang);
    assert.equal(P.summaryLine(profile), raw.note, `${lang}: the note of the server first`);
  }
  assert.equal(lines.ru, "Сумма может измениться до сохранения зарплаты");
  assert.ok(!CYR.test(lines.uz) && lines.uz !== lines.ru);
});

test("А7 a MOVED lesson: the reason alone is `movedReasons` of the server - the same line in both languages, the Uzbek wrapper is not cut by its words", () => {
  const C = lib("schedule-card-actions.ts");
  const out = {};
  for (const lang of LANGS) {
    const answer = sample("attendance_moved", lang);
    const [key] = Object.keys(answer.movedReasons);
    const stored = answer.cancellationReasons[key];
    const lines = C.movedAwayLines({ movedToText: "чт, 29.10, 16:00", reason: stored, movedReason: answer.movedReasons[key] });
    assert.equal(lines.title, "Урок перенесён на чт, 29.10, 16:00", lang);
    assert.equal(lines.reason, "Перенос по просьбе центра", `${lang}: the reason alone, not said twice`);
    assert.deepEqual(C.sheetNotes({ moved: true, movedToText: "чт, 29.10, 16:00", reason: stored, movedReason: answer.movedReasons[key], cancelled: true }), ["Урок перенесён на чт, 29.10, 16:00", "Причина: Перенос по просьбе центра"], lang);
    out[lang] = stored;
  }
  assert.notEqual(out.ru, out.uz, "the stored wrapper really differs in the two languages");
});

test("А2 REASON_REQUIRED: whether the words ASK for the reason is the flag reasonAsked, in both languages", () => {
  const L = lib("payments-logica.ts");
  for (const lang of LANGS) {
    const failure = L.logicaError(failureOf(422, sample("reason_required", lang)));
    assert.equal(failure.code, "REASON_REQUIRED", lang);
    assert.equal(failure.reasonAsked, true, lang);
    assert.equal(L.reasonRefusalText(failure.message, true, failure.reasonAsked), failure.message, `${lang}: the request is not made twice`);
  }
  assert.equal(L.reasonRefusalText("Причина нужна", true, false), "Причина нужна. Укажите причину ниже.");
});

test("А10 the stale calculation of the regime: the notice carries the words of the server; the screen has no second line of its own", () => {
  const dialog = fs.readFileSync(path.join(root, "src/components/settings/regime-change-dialog.tsx"), "utf8");
  assert.doesNotMatch(dialog, /includes\("устарел"\)|STALE_LINE|regime-stale-line/);
  assert.match(dialog, /errorCode === REGIME_STALE_CODE/);
});

test("А12 «пакет»: a label of the server in any language is not read for a package; the MODE of the answer decides", () => {
  const G = lib("group-price.ts");
  for (const [label, mode, isPackage] of [["Цена пакета", "lessons", true], ["Paket narxi", "lessons", true], ["Цена в месяц", "calendar", false], ["Oylik narx", "calendar", false]]) {
    assert.equal(G.isLessonsPriceLabel(G.priceLabelOfAnswer({ period_mode: mode, price_label: label })), isPackage, `${mode} ${label}`);
  }
  assert.equal(G.isLessonsPriceLabel("Пакет уроков"), false, "words with «пакет» in them are not read");
});

test("А13 an error of the auth service: the server's MARK decides whose text it is, not the alphabet", () => {
  const S = lib("store.ts");
  const text = "Markaz faol emas. ALGO bilan bogʻlaning";
  assert.equal(S.accessProblemOf({ status: 403, message: text, fromServer: true }), text);
  assert.equal(S.accessProblemOf({ status: 403, message: "Центр не активен" }), S.ACCESS_CLOSED_TEXT);
});

test("А14 «Поступления»: the Uzbek answers of the server do not break the screen (the lines are left as the server wrote them)", () => {
  const I = lib("payments-income-v2.ts");
  const uz = sample("income_overview", "uz");
  const view = I.deltaView(uz);
  assert.equal(view.text, uz.delta_text, "the Uzbek sentence is not folded with a Russian hint: it is already complete");
  for (const line of String(sample("income_journal", "uz").rows.find((item) => item.allocation_text)?.allocation_text ?? "").split(" · ")) {
    assert.equal(I.humanDestinationLine(line), line.trim(), `an Uzbek line is not touched: ${line}`);
  }
});

test("А15 report-refresh: the coded refusals of the exam service say the time themselves, in any language; the sentence is not read for them", () => {
  const R = lib("report-refresh.ts");
  for (const message of ["Отчёт по этому экзамену уже обновлялся совсем недавно. Повторное обновление будет доступно примерно через 7 мин. Текущий отчёт можно открыть без повторного формирования.", "Hisobot yaqinda yangilangan. Qayta yangilash taxminan 7 daqiqadan keyin mumkin."]) {
    assert.equal(R.reportRefusalNotice({ code: "REPORT_COOLDOWN", status: 409, message, retryAfter: 420 }), message);
  }
  assert.equal(R.reportRefusalNotice({ code: "REPORT_IN_PROGRESS", status: 409, message: "Hisobot hozir shakllantirilmoqda.", retryAfter: 15 }), "Hisobot hozir shakllantirilmoqda.");
  assert.equal(R.reportRefusalNotice({ status: 503, message: "Отчёт сейчас недоступен.", retryAfter: 120 }), "Отчёт сейчас недоступен. Повторите через 2 мин.", "an answer with no code: as before");
});
