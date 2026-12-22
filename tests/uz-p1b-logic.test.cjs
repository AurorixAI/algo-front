// UZ P1-Б, part A: the screen decides by a field, a code, a mode or a kind - never by the words of its own label, so the Uzbek build behaves as the Russian one
// (UZ_SPEC §10).  Every test here runs the real module of src through the build transform (tests/helpers/uz-build.cjs) with the real dictionary.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { load } = require("./helpers/uz-build.cjs");
const { loadDictionary } = require("../i18n/dict.cjs");

const root = path.join(__dirname, "..");
const dict = loadDictionary();
const uzOf = (ru, file) => {
  const found = dict.lookup(ru, file, undefined);
  assert.ok(found && found.uz, `the dictionary has no Uzbek for «${ru}»`);
  return found.uz;
};
const plain = (text) => String(text).replace(/[\u00a0\u202f]/g, " ");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const text = (node) => renderToStaticMarkup(node).replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

// ── А1 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("А1: a package centre shows «Paket narxi» and the unit of a package in the Uzbek build (the price is not «per month»)", () => {
  const G = load("uz")("lib/group-price.ts");
  const label = G.priceLabelOf("lessons");
  assert.equal(label, uzOf("Цена пакета"));
  assert.equal(G.isLessonsPriceLabel(label), true, "the front's own label is known in either build");
  assert.equal(G.isLessonsPriceLabel(G.priceLabelOf("calendar")), false);
  assert.ok(plain(G.formatPrice(500000, label)).endsWith(uzOf("за пакет")), plain(G.formatPrice(500000, label)));
  assert.equal(G.priceColumnLabel(label), uzOf("Цена пакета"));
  assert.ok(plain(G.formatPrice(500000, G.priceLabelOf("calendar"))).endsWith(uzOf("/мес")));
});

test("А1: an answer of the server is read by its `period_mode`, not by the words of its `price_label` (any wording, any language)", () => {
  for (const lang of ["ru", "uz"]) {
    const G = load(lang)("lib/group-price.ts");
    assert.equal(G.priceLabelOfAnswer({ period_mode: "lessons", price_label: "Narx paketi" }), G.priceLabelOf("lessons"), lang);
    assert.equal(G.priceLabelOfAnswer({ period_mode: "calendar", price_label: "Цена пакета" }), G.priceLabelOf("calendar"), lang);
    assert.equal(G.priceLabelOfAnswer({ price_label: "Стоимость пакета" }), "Стоимость пакета", "an older answer without the mode keeps its label");
    assert.equal(G.priceLabelOfAnswer(undefined), G.priceLabelOf("calendar"));
  }
  const G = load("ru")("lib/group-price.ts");
  assert.equal(G.priceColumnLabel(G.priceLabelOfAnswer({ period_mode: "lessons", price_label: "Стоимость пакета" })), "Цена пакета");
  assert.match(plain(G.formatPrice(800000, G.priceLabelOfAnswer({ period_mode: "lessons", price_label: "Стоимость пакета" }))), /за пакет$/);
});

// ── А2 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("А2: the facts of the sheet carry a kind; the block «Сохранённая версия» is split by it in both builds", () => {
  const sheet = { lines: [{ lesson_type: "group" }], percents: { group: "50" }, counted_total: 3, unpaid_total: 2, warnings: { unpaid_students: 1 } };
  for (const lang of ["ru", "uz"]) {
    const require_ = load(lang);
    const P = require_("lib/payroll.ts");
    const L = require_("lib/payroll-logica.ts");
    const facts = P.sheetFacts(sheet, 0, null);
    assert.deepEqual(facts.map((fact) => fact.kind), ["rate", "counted", "unpaid"], lang);
    const split = L.splitSavedFacts(facts);
    assert.equal(split.counted.length, 2, `${lang}: the counted and the unpaid part belong to the saved version`);
    assert.equal(split.rest.length, 1, `${lang}: the rate stays outside`);
    assert.deepEqual(P.sheetFactsParts(sheet, 0, null), facts.map((fact) => fact.text));
    assert.ok(L.savedFactsLine("S", facts).startsWith("S — "), lang);
  }
});

// ── А3, А4 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test("А3: the automatic reason of a change of the weekly lesson goes to the server in Russian in both builds", () => {
  for (const lang of ["ru", "uz"]) {
    const T = load(lang)("lib/server-texts.ts");
    assert.equal(T.automaticChangeReason(T.changedFieldNames(["startTime", "endTime", "room"])), "Изменены: время занятия, аудиторию", lang);
    assert.equal(T.automaticChangeReason([]), "Изменено постоянное расписание", lang);
  }
  const dialogs = read("src/components/schedule/weekly-lesson-dialogs.tsx");
  assert.match(dialogs, /automaticChangeReason\(changedNames\)/);
  assert.doesNotMatch(dialogs, /Изменены:/, "the Russian reason is not written in the screen any more");
});

test("А4: the reasons and the subject that go to the server are the same Russian text in the Uzbek build", () => {
  const require_ = load("uz");
  assert.equal(require_("lib/dry-run.ts").DRY_RUN_REASON, "Проверка последствий");
  assert.equal(require_("lib/lesson-rules.ts").WAITING_HELD_REASON, "Урок был: отмена не подтверждена");
  assert.equal(require_("lib/lesson-slot-form.ts").LESSON_SUBJECT, "Математика");
  assert.equal(require_("lib/group-price.ts").SYSTEM_PRICE_REASON, "Цена до введения цены группы");
  const keep = JSON.parse(read("i18n/uz/keep.json")).filter((entry) => entry.ctx === "src/lib/server-texts.ts");
  for (const word of ["Проверка последствий", "Урок был: отмена не подтверждена", "Математика", "Цена до введения цены группы", "Урока не было", "Изменены: {0}", "Изменено постоянное расписание"]) {
    assert.ok(keep.some((entry) => entry.ru === word && entry.keep === true && entry.where), `keep with a reason: ${word}`);
  }
});

// ── А5 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("А5: the bare «Урока не было» of the database is told by the Russian constant, shown by its translation; the words of the teacher stay as he wrote them", () => {
  for (const lang of ["ru", "uz"]) {
    const R = load(lang)("lib/lesson-rules.ts");
    const prefix = R.WAITING_REASON_PREFIX;
    assert.equal(R.waitingReasonText({ reason: "Урока не было" }), prefix, `${lang}: the stored bare reason is not said twice`);
    assert.equal(R.waitingReasonText({ reason: "  " }), prefix, lang);
    assert.equal(R.waitingReasonText({ reason: "Отключили свет" }), `${prefix}: Отключили свет`, lang);
  }
  assert.equal(load("uz")("lib/lesson-rules.ts").WAITING_REASON_PREFIX, uzOf("Урока не было", "src/lib/lesson-rules.ts"));
});

test("А5: the reason of the migration (compared with the base) shows the tooltip, not «Причина: …», in the Uzbek build too", () => {
  for (const lang of ["ru", "uz"]) {
    const G = load(lang)("lib/group-price.ts");
    const tip = G.overridePriceTooltip({ amount: 400000, source: "override", valid_from: "2026-10-01", group_amount: 500000, reason: "Цена до введения цены группы" });
    assert.ok(tip.split("\n")[0] === G.SYSTEM_PRICE_REASON_TOOLTIP, `${lang}: ${tip.split("\n")[0]}`);
    const own = G.overridePriceTooltip({ amount: 400000, source: "override", valid_from: "2026-10-01", group_amount: 500000, reason: "Брат и сестра" });
    assert.ok(own.includes("Брат и сестра") && own.split("\n")[0] !== G.SYSTEM_PRICE_REASON_TOOLTIP, lang);
  }
});

// ── А6 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("А6: a request whose lesson is running says «now», one whose lesson is over says «past» - by the minutes, not by the words", () => {
  for (const lang of ["ru", "uz"]) {
    const S = load(lang)("lib/substitutions.ts");
    const running = { status: "pending", overdue: true, minutesToStart: -30, lesson: { date: "2026-12-14", startTime: "10:00", endTime: "11:30" } };
    const over = { ...running, minutesToStart: -200 };
    assert.equal(S.lessonIsOver(running), false, lang);
    assert.equal(S.lessonIsOver(over), true, lang);
    assert.equal(S.deadlineOf(running).tone, "now", lang);
    assert.equal(S.deadlineOf(running).text, S.startedLabel(running), lang);
    assert.equal(S.deadlineOf(over).tone, "past", lang);
  }
});

// ── А7 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("А7: a missing time is told by the empty field; the word of the room is not doubled («5-xona-xona») in either build", () => {
  for (const lang of ["ru", "uz"]) {
    const F = load(lang)("lib/lesson-slot-form.ts");
    assert.equal(F.timeIsMissing({ startTime: "", endTime: "11:00" }), true, lang);
    assert.equal(F.timeIsMissing({ startTime: "10:00", endTime: "" }), true, lang);
    assert.equal(F.timeIsMissing({ startTime: "10:00", endTime: "09:00" }), false, lang);
    assert.equal(F.isTimeRequiredText(`Du: ${F.START_REQUIRED_TEXT}`), true, `${lang}: the text of the day-by-day problem`);
    assert.equal(F.isTimeRequiredText(F.END_REQUIRED_TEXT), true, lang);
    assert.equal(F.isTimeRequiredText(F.END_BEFORE_START_TEXT), false, lang);
    const room = (value) => F.roomWithPrefix(value);
    assert.equal(room("12"), room("5-xona").replace("5", "12"), `${lang}: «5-xona» is the room 5`);
    assert.equal(room("5-xona"), room("xona 5"), lang);
    assert.equal(room("кабинет 5"), room("5"), lang);
    assert.ok(!/xona.*xona/i.test(room("5-xona")), `${lang}: ${room("5-xona")}`);
    assert.equal(room("Актовый зал"), "Актовый зал", lang);
  }
  assert.equal(load("ru")("lib/lesson-slot-form.ts").roomWithPrefix("5-xona"), "каб. 5");
});

// ── А8 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("А8: the tiles of the diagnostics filter by their own key, not by their label", () => {
  const page = read("src/app/admin/diagnostics/page.tsx");
  assert.doesNotMatch(page, /filterKey/);
  for (const key of ["all", "awaiting_start", "in_progress", "completed"]) assert.match(page, new RegExp(`\\{ key: "${key}", label: `));
  assert.equal((page.match(/stat\.key/g) || []).length, 3, "set the filter, mark the chosen tile, mark its label");
  const { transform } = require("../i18n/core.cjs");
  const uzCode = transform("src/app/admin/diagnostics/page.tsx", page, dict.lookup, true).code;
  assert.match(uzCode, /setFilter\(stat\.key\)/);
  assert.doesNotMatch(uzCode, /label === /, "no comparison with a label is left in the Uzbek code");
});

// ── А9 ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("А9: the way out of a window is «Не отменять» when the caller says the main button takes something back - in both builds", () => {
  for (const lang of ["ru", "uz"]) {
    const { ModalActions } = load(lang)("components/ui/modal-actions.tsx");
    const noop = () => {};
    const undo = text(React.createElement(ModalActions, { primary: "Отменить оплату", undoes: true, onPrimary: noop, onCancel: noop }));
    const plainOne = text(React.createElement(ModalActions, { primary: "Отменить оплату", onPrimary: noop, onCancel: noop }));
    const other = text(React.createElement(ModalActions, { primary: "Сохранить", onPrimary: noop, onCancel: noop }));
    assert.ok(undo.includes(lang === "ru" ? "Не отменять" : uzOf("Не отменять")), `${lang}: ${undo}`);
    assert.ok(plainOne.includes(lang === "ru" ? "Отмена" : uzOf("Отмена")) && !plainOne.includes(lang === "ru" ? "Не отменять" : uzOf("Не отменять")), `${lang}: the words of the label decide nothing: ${plainOne}`);
    assert.ok(other.includes(lang === "ru" ? "Отмена" : uzOf("Отмена")), lang);
  }
});

test("А9: the windows that take an action back pass `undoes` (the way out «Не отменять» stays where it was)", () => {
  const sites = [
    ["src/components/groups/lesson-action-sheet.tsx", /undoes=\{mode === "cancel"\}/],
    ["src/components/substitutions/bulk-dialog.tsx", /undoes=\{kind === "cancel"\}/],
    ["src/components/substitutions/decision-dialog.tsx", /undoes=\{kind === "cancel"\}/],
    ["src/components/groups/undo-decision-dialog.tsx", /\bundoes\b/],
    ["src/components/payments/record-void-modal.tsx", /undoes=\{\(target\?\.tone \?\? "danger"\) === "danger"\}/],
    ["src/app/teacher/exams/[id]/page.tsx", /undoes=\{!isPrintDelivery\}/],
  ];
  for (const [file, pattern] of sites) assert.match(read(file), pattern, file);
});

// ── А10 ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("А10: the label of the button that agrees to the debt: the caller says whether the action confirms itself", () => {
  const block = { debts: [] };
  for (const lang of ["ru", "uz"]) {
    const I = load(lang)("lib/issued-debt.ts");
    assert.equal(I.labelWithDebt("Сохранить", null), I.labelWithDebt("Сохранить", null, "Сохранить", true), "no debt - the plain label");
    const saves = I.labelWithDebt("Сохранить", block);
    const confirms = I.labelWithDebt("Подтвердить пропуск", block, undefined, true);
    assert.ok(saves.replace(/[⟦⟧]/g, "").includes("Сохранить") || lang === "uz", `${lang}: ${saves}`);
    assert.notEqual(saves.replace(/Сохранить/, ""), confirms.replace(/Подтвердить пропуск/, ""), `${lang}: two different whole phrases`);
  }
  const I = load("ru")("lib/issued-debt.ts");
  assert.equal(I.labelWithDebt("Сохранить", block), "Сохранить и подтвердить долг");
  assert.equal(I.labelWithDebt("Сохранить", block, "Подтвердить пропуск"), "Подтвердить пропуск и подтвердить долг", "without the sign the words decide nothing");
  assert.equal(I.labelWithDebt("Подтвердить пропуск", block, undefined, true), "Подтвердить пропуск и долг");
  assert.equal(I.labelWithDebt("Отклонить пропуск", block), "Отклонить пропуск и подтвердить долг");
});

// ── А11 ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("А11: «Аванс N» is said once when a state or its sub-line carries the term «аванс» / «oldindan toʻl…»; the sum alone does not hide it", () => {
  const NB = "\u00a0";
  for (const lang of ["ru", "uz"]) {
    const L = load(lang)("lib/payments-ledger.ts");
    const named = lang === "ru" ? `Аванс 21${NB}000${NB}сум` : `Oldindan toʻlov 21${NB}000${NB}soʻm`;
    assert.equal(L.statementAdvanceLine({ advance: 21000, state: "paid", state_text: named }), null, `${lang}: the state names the advance`);
    assert.equal(L.statementAdvanceLine({ advance: 600000, state: "paid", state_text: "Оплачено до 31.12", state_sub: lang === "ru" ? "аванс 600 000 сум" : "oldindan toʻlov 600 000 soʻm" }), null, `${lang}: the sub-line names it`);
    const forward = L.statementAdvanceLine({ advance: 98000, state: "paid", state_text: lang === "ru" ? "Оплачено до 31.12" : "31.12 gacha toʻlangan", state_sub: lang === "ru" ? "вперёд оплачено 98 000 сум" : "oldindan toʻlangan: 98 000 soʻm" });
    assert.ok(forward && plain(forward).includes("98 000"), `${lang}: the sum in a sub-line without the term does not hide the line: ${forward}`);
    assert.equal(L.statementAdvanceLine({ advance: 0, state_text: "x" }), null);
    assert.notEqual(L.statementAdvanceLine({ advance: 21000, state_text: "Авансовый платёж" }), null, "a word that only looks alike does not count");
  }
});

// ── А12 ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("А12: the items of a 422 list are chosen by the server's mark `ours: true`; Cyrillic is the fallback for a server that marks none", () => {
  const E = load("uz")("lib/error-body.ts");
  const uzbek = E.parseErrorBody({ detail: [{ loc: ["body", "a"], msg: "Ism juda qisqa", type: "value_error", ours: true }, { loc: ["body", "b"], msg: "Field required", type: "missing" }] });
  assert.equal(E.errorMessageOf(uzbek, "fallback", 422), "Ism juda qisqa");
  const english = E.parseErrorBody({ detail: [{ loc: ["body", "b"], msg: "Field required", type: "missing" }] });
  assert.notEqual(E.errorMessageOf(english, "fallback", 422), "Field required", "a framework text is not for people");
  const old = E.parseErrorBody({ detail: [{ loc: ["body", "a"], msg: "Имя слишком короткое", type: "value_error" }, { loc: ["body", "b"], msg: "Field required", type: "missing" }] });
  assert.equal(E.errorMessageOf(old, "fallback", 422), "Имя слишком короткое");
  const both = E.parseErrorBody({ detail: [{ loc: ["body", "a"], msg: "Имя слишком короткое", type: "value_error", ours: true }, { loc: ["body", "c"], msg: "Тест кириллицей", type: "x" }] });
  assert.equal(E.errorMessageOf(both, "fallback", 422), "Имя слишком короткое", "with marks, the mark decides");
});

// ── А13 ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("А13/В5: the number of the paper in the toast of a refund is «В-n» in both languages (as on the printed receipt); the server's `receipt_label` is not read", () => {
  for (const lang of ["ru", "uz"]) {
    const P = load(lang)("lib/payments.ts");
    const said = P.refundDoneText(12, "V-12").replace(/[⟦⟧]/g, "");     // an extra argument (the old second one) changes nothing
    assert.ok(said.endsWith(" · В-12"), `${lang}: ${said}`);
    assert.ok(!said.includes("V-12"), lang);
    assert.ok(!P.refundDoneText(12).includes("⟦"), `${lang}: the dictionary has the phrase`);
    assert.ok(P.refundDoneText(null).length > 0 && !P.refundDoneText(null).includes("·"), lang);
  }
  assert.equal(load("ru")("lib/payments.ts").refundDoneText(12), "Аванс возвращён · В-12");
  assert.equal(load("ru")("lib/payments.ts").refundDoneText(null), "Аванс возвращён");
});

// ── А14 ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("А14: the line of a forgiveness in the recalculation block is told by `kind`, in both builds; the word of the label decides nothing (UZ-С5)", () => {
  for (const lang of ["ru", "uz"]) {
    const C = load(lang)("lib/paytails-contract.ts");
    const answer = { recalc: { lines: [{ label: "Kechirildi", text: "A → B", kind: "forgiven" }, { label: "Noyabr", text: "C → D" }], more: 0 } };
    const block = C.recalcOf(answer);
    assert.deepEqual(block.lines.map((line) => line.isForgiven), [true, false], lang);
    assert.equal(C.recalcOf({ recalc: { lines: [{ label: "Прощено", text: "x", kind: "charge" }] } }).lines[0].isForgiven, false, `${lang}: kind beats the word`);
  }
  assert.equal(load("ru")("lib/paytails-contract.ts").recalcOf({ recalc: { lines: [{ label: "Прощено", text: "x" }] } }).lines[0].isForgiven, false, "UZ-С5: no kind - not a forgiveness by the word of the label; the line is shown whole");
});

// ── А15 ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("А15: the sentence about the one-off decision keeps the estimate inside it without cutting the text by its words", () => {
  for (const lang of ["ru", "uz"]) {
    const O = load(lang)("lib/one-off.ts");
    const item = { moneyEstimate: { amount: 38000 } };
    const lines = O.decisionPayLines(item, "pay");
    const line = O.decisionNoSheetLine("2026-11", item, "pay", lines, "2026-12-15");
    assert.ok(plain(line).includes("(≈ 38 000"), `${lang}: ${line}`);
    assert.equal(O.decisionNoSheetLine("2026-11", item, "skip", [], "2026-12-15"), O.decisionNoSheetText("2026-11", "skip", "2026-12-15"), lang);
    const noRate = { moneyEstimate: { amount: null, reason: "RATE_MISSING" } };
    const withReason = O.decisionNoSheetLine("2026-11", noRate, "pay", O.decisionPayLines(noRate, "pay"), "2026-12-15");
    assert.ok(withReason.startsWith(O.decisionNoSheetText("2026-11", "pay", "2026-12-15")) && withReason.length > O.decisionNoSheetText("2026-11", "pay", "2026-12-15").length, lang);
  }
  const O = load("ru")("lib/one-off.ts");
  assert.equal(plain(O.decisionNoSheetLine("2026-11", { moneyEstimate: { amount: 38000 } }, "pay", ["Преподавателю ≈ 38 000 сум"], "2026-12-15")), "Зарплата за ноябрь ещё не сохранена: урок войдёт в неё при сохранении (≈ 38 000 сум).");
});

test("А15: the archive window says what the cancellation does to money in its own two parts, whatever the sentence of the server is", () => {
  for (const lang of ["ru", "uz"]) {
    const A = load(lang)("lib/group-archive.ts");
    const { ArchiveDialogBody } = load(lang)("components/groups/group-archive-dialog.tsx");
    const draw = (cancelConsequence) => {
      const impact = { groupId: "g", groupName: "7-А", status: "active", canArchive: false, blockers: [{ code: "MISSED_LESSONS", count: 1, cancelConsequence, lessons: [{ lessonId: "l", lessonDate: "2026-10-19" }] }] };
      return renderToStaticMarkup(React.createElement(ArchiveDialogBody, {
        impact, view: A.archiveDialogView(impact, false), loadError: null, cancelMissed: false, reason: "", reasonProblem: null, busy: false, error: null,
        onRetry() {}, onCancelMissed() {}, onReason() {}, onTransfer() {}, onArchiveStudent() {},
      }));
    };
    const markup = draw("Если отменить эти уроки при архивации, ученикам перерасчёта не будет. Если уроки были — сначала отметьте посещаемость");
    assert.ok(markup.includes(A.MISSED_CANCEL_PARTS.effect) && markup.includes(A.MISSED_CANCEL_PARTS.advice), lang);
    assert.equal(markup.includes("Если отменить эти уроки"), false, lang);
    assert.equal(draw(undefined), markup, `${lang}: an answer without the sentence draws the same window`);
    if (lang === "uz") assert.doesNotMatch(markup.replace("7-А", ""), /[А-Яа-яЁё]/);
  }
});

test("А15: our own lost connection is told by the status 0", () => {
  const S = load("uz")("lib/support.ts");
  assert.equal(S.lostReason(Object.assign(new Error("Aloqa yoʻq"), { status: 0 })), S.lostReason(Object.assign(new Error("Не удалось подключиться к сервису."), { status: 0 })));
});

// ── А16 ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("А16: the names of the downloaded files are messages of the screen (not data): no `keep` for them, the Russian name stays", () => {
  const keep = JSON.parse(read("i18n/uz/lib.json")).filter((entry) => entry.keep && /^(Выписка_|Зарплата_)/.test(entry.ru));
  assert.deepEqual(keep, [], "the Uzbek build names its files in Uzbek");
  const R = load("ru");
  assert.equal(R("lib/payroll.ts").monthFileName("2026-10"), "Зарплата_2026-10.xlsx");
  assert.equal(R("lib/payroll.ts").sheetFileName("Камол Эргашев", "2026-10"), "Зарплата_Камол_Эргашев_2026-10.xlsx");
});
