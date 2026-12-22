// UZ P0 (screens): the new fields of the server decide (`kind` of a recalc line, `outcomeCode` of a substitution record); a record without them is read the old way.
// For each place: with the field / without it / OTHER text with the same field (proves the text no longer decides).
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
const P = lib("paytails-contract.ts");
const O = lib("substitution-outcome.ts");
const S = lib("substitutions.ts");

const recalc = (line) => ({ recalc: { lines: [line], more: 0 } });

test("paytails-contract.ts:44 isForgiven: `kind` decides; without it the label «Прощено» decides nothing (UZ-С5: no fallback on the words)", () => {
  const forgiven = (line) => P.recalcOf(recalc(line)).lines[0].isForgiven;
  assert.equal(forgiven({ label: "Прощено", text: "Прощено: 600 000 → 415 000 сум", kind: "forgiven" }), true);
  assert.equal(forgiven({ label: "Kechirildi", text: "Kechirildi: 600 000 → 415 000 so'm", kind: "forgiven" }), true);   // another text, same kind
  assert.equal(forgiven({ label: "Прощено", text: "Прощено: 600 000 → 415 000 сум" }), false);                           // no kind: the words are not read (the server always sends the kind); the line is shown whole
  assert.equal(forgiven({ label: "Начислено", text: "Начислено: 1 → 2 сум" }), false);
  assert.equal(forgiven({ label: "Kechirildi", text: "x" }), false);                                                     // no kind, no Russian label: not forgiven
  assert.equal(forgiven({ label: "Прощено", text: "x", kind: "other" }), false);                                         // a kind the screen does not know: the label does not decide
});

const record = (extra) => ({ origin: "system", trigger: null, comment: "Заменяющий Петров Б. больше не ведёт уроки.", ...extra });

test("substitution-outcome.ts systemReasonOf: `outcomeCode` decides, and only it (UZ-С4: no reading of the comment)", () => {
  assert.equal(O.systemReasonOf(record({ outcomeCode: "substitute_left" })).label, O.SYSTEM_REASON_LEFT);
  assert.equal(O.systemReasonOf(record({ outcomeCode: "day_off_voided" })).label, O.SYSTEM_REASON_DAY_OFF);
  assert.equal(O.systemReasonOf(record({ outcomeCode: "other" })).label, O.SYSTEM_REASON_OTHER);
  // another text with the same code
  assert.equal(O.systemReasonOf(record({ outcomeCode: "substitute_left", comment: "Almashtiruvchi endi dars bermaydi." })).label, O.SYSTEM_REASON_LEFT);
  assert.equal(O.systemReasonOf(record({ outcomeCode: "day_off_voided", comment: "Dam olish kuni bekor qilindi." })).label, O.SYSTEM_REASON_DAY_OFF);
  // the code wins over a text that says another thing
  assert.equal(O.systemReasonOf(record({ outcomeCode: "other" })).label, O.SYSTEM_REASON_OTHER);
  // no code (no event is known): the plain words, whatever the sentence says and in whatever language
  assert.equal(O.systemReasonOf(record({})).label, O.SYSTEM_REASON_OTHER);
  assert.equal(O.systemReasonOf(record({ outcomeCode: null, comment: "Выходной «Праздник» отменён." })).label, O.SYSTEM_REASON_OTHER);
  assert.equal(O.systemReasonOf(record({ outcomeCode: null, comment: "Almashtiruvchi endi dars bermaydi." })).label, O.SYSTEM_REASON_OTHER);
  // a request of a teacher and a record with a trigger stay null
  assert.equal(O.systemReasonOf({ origin: "teacher", trigger: null, comment: "x", outcomeCode: "substitute_left" }), null);
  assert.equal(O.systemReasonOf(record({ trigger: "day_off", outcomeCode: "substitute_left" })), null);
});

test("substitutions.ts:266 alreadyDecidedText: the code decides, not the start of the server's sentence", () => {
  const closed = (decision) => ({ status: "closed", decision });
  // GROUP_TEACHER_CHANGED: the server's text as it is, whatever the language
  assert.equal(S.alreadyDecidedText(closed({ closedReason: "GROUP_TEACHER_CHANGED", closedReasonText: "Запрос закрыт: группу передали" })), "Запрос закрыт: группу передали");
  assert.equal(S.alreadyDecidedText(closed({ closedReason: "GROUP_TEACHER_CHANGED", closedReasonText: "Guruh topshirildi" })), "Guruh topshirildi");
  // another code: a prefix and a lower case, even when the sentence of the server happens to be Latin
  assert.equal(S.alreadyDecidedText(closed({ closedReason: "GROUP_ARCHIVED" })), "Запрос закрыт: группа закрыта");
  assert.equal(S.alreadyDecidedText(closed({ closedReason: "GROUP_ARCHIVED", closedReasonText: "Guruh yopildi" })), "Запрос закрыт: guruh yopildi");
  // the screen's own bare «Запрос закрыт» gets no second prefix (as before)
  assert.equal(S.alreadyDecidedText(closed({})), "Запрос закрыт");
  assert.equal(S.alreadyDecidedText({ status: "withdrawn" }), "Учитель отозвал запрос");
});
