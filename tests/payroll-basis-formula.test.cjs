// PAYROLL-MONTH B1, screen Э4: the formula of the client (`marksAmount`, the preview of a line whose «начислить» is changed) agrees with the SERVER in both bases - on the server's OWN answers
// (tests/fixtures/payrollBasis: the world of the walk, November 2026, Камол Эргашев and Сергей Ли).  The server decides what is in the sum; the client repeats the formula only for an unsaved edit.
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const env = require("./helpers/money1-env.cjs");
const R = env.lib("payroll.ts");
const B = env.lib("payroll-basis.ts");

const answer = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "payrollBasis", `${name}.json`), "utf8"));
const sheetsOf = (mode) => [
  ...answer(`${mode}/calculate_kamol`).sheets,
  ...answer(`${mode}/calculate_li`).sheets,
  answer(`${mode}/sheet_saved`),
  answer(`${mode}/sheet_get`),
];
const lineAmount = (sheet, line, include) => R.marksAmount({
  fee: line.fee_overridden ? line.monthly_fee : line.source_fee,
  percentHundredths: R.serverPercentHundredths(line.percent),
  marks: line.marks,
  includeUnpaid: include,
  defaultDivisor: sheet.divisor_default,
  overridden: Boolean(line.fee_overridden),
});

for (const mode of ["paid", "held"]) {
  test(`${mode}: the formula of the client gives the server's amount of EVERY line of every real sheet, and the lines add up to the server's total`, () => {
    for (const sheet of sheetsOf(mode)) {
      assert.equal(sheet.pay_basis, mode);
      assert.ok(sheet.lines.length > 0);
      let sum = 0;
      for (const line of sheet.lines) {
        assert.equal(lineAmount(sheet, line, line.include_unpaid), line.amount, `${sheet.teacher_name}: ${line.student_name}`);
        sum += line.amount;
      }
      assert.equal(sum, sheet.total_amount, `${sheet.teacher_name}: the lines add up`);
      // the screen builds the same numbers from the same lines
      const views = R.buildLineViews(sheet, R.EMPTY_EDITS);
      assert.deepEqual(views.map((view) => view.amount), sheet.lines.map((line) => line.amount));
      assert.equal(R.sheetTotal(sheet, views, R.EMPTY_EDITS), sheet.total_amount);
    }
  });
}

test("the numbers of the world: November of Камол is 718 750 on `paid` and 756 250 on `held`; the difference 37 500 is the two lessons of the student who has not paid (2 × 18 750)", () => {
  const total = (mode) => answer(`${mode}/calculate_kamol`).sheets[0].total_amount;
  assert.deepEqual([total("paid"), total("held")], [718750, 756250]);
  assert.equal(total("held") - total("paid"), 2 * 18750);
});

test("`paid`: «начислить» of the debtor with the CLIENT's formula gives exactly the sum the server gives on `held` (718 750 + 37 500 = 756 250): the two formulas are one", () => {
  const sheet = answer("paid/calculate_kamol").sheets[0];
  const debtor = sheet.lines.find((line) => line.unpaid > 0);
  assert.equal(debtor.unpaid, 2);
  const edits = R.setIncludeEdit(R.EMPTY_EDITS, sheet, R.lineKeyOf(debtor), true);
  const views = R.buildLineViews(sheet, edits);
  assert.equal(R.sheetTotal(sheet, views, edits), answer("held/calculate_kamol").sheets[0].total_amount);
  // and the debtor's line itself: 3 lessons × 18 750 on held = the paid line (1 lesson) + the two unpaid
  const heldDebtor = answer("held/calculate_kamol").sheets[0].lines.find((line) => line.student_name === debtor.student_name);
  assert.equal(views.find((view) => view.line === debtor).amount, heldDebtor.amount);
  assert.equal(R.accruedUnpaid(views), 2);
});

test("`held`: there is nothing unpaid in the real answers (no unpaid mark, 0 unpaid, no «начислить»), and an edit of «начислить» is ignored by the screen (the server refuses it)", () => {
  const sheet = answer("held/calculate_kamol").sheets[0];
  assert.equal(sheet.unpaid_total, 0);
  assert.equal(sheet.warnings.unpaid, 0);
  assert.equal(sheet.lines.filter((line) => line.unpaid !== 0 || line.include_unpaid).length, 0);
  assert.equal(sheet.lines.flatMap((line) => line.marks).filter((mark) => mark.state === "unpaid").length, 0);
  const line = sheet.lines[0];
  const edits = R.setIncludeEdit(R.EMPTY_EDITS, sheet, R.lineKeyOf(line), true);
  const views = R.buildLineViews(sheet, edits);
  assert.deepEqual(views.map((view) => [view.include, view.edited, view.amount]), sheet.lines.map((item) => [false, false, item.amount]));
  assert.equal(R.accruedUnpaid(views), 0);
  assert.equal(R.sheetTotal(sheet, views, edits), sheet.total_amount);
});

test("the facts line under the total says «без оплаты …» on `paid` (2 visits of 1 student) and never on `held`", () => {
  const paid = answer("paid/calculate_kamol").sheets[0];
  const held = answer("held/calculate_kamol").sheets[0];
  assert.ok(R.sheetFactsParts(paid, 0).some((part) => /^без оплаты 2 посещения у 1 ученика/.test(part)));
  assert.deepEqual(R.sheetFactsParts(held, 0).filter((part) => /без оплаты/.test(part)), []);
  // even a (wrong) answer of `held` with unpaid visits would not show it: the month has no such thing
  assert.deepEqual(R.sheetFactsParts({ ...held, unpaid_total: 3 }, 0).filter((part) => /без оплаты/.test(part)), []);
});

test("isHeld is the month's own field: `held` only; an answer without the field is not held; the basis of the settings is not read", () => {
  assert.equal(B.isHeld({ pay_basis: "held" }), true);
  assert.equal(B.isHeld({ pay_basis: "paid" }), false);
  assert.equal(B.isHeld({}), false);
  assert.equal(B.isHeld(null), false);
  // the real list of a month and the real setting after a change «с декабря» say different things, each for itself
  assert.equal(answer("change/month_list_2026-11_after_change").pay_basis, "paid");
  assert.equal(answer("change/basis_after_change").basis, "held");
});

test("the words of the basis are the server's in every answer of a month (list, calculation, sheet, list of sheets, «Моя зарплата»), `paid` / `held` only", () => {
  for (const [mode, words] of [["paid", "за оплаченные уроки"], ["held", "за все проведённые уроки"]]) {
    for (const file of ["month_list", "month_list_with_sheet", "calculate_kamol", "sheet_get", "sheet_saved", "my_payroll_month"]) {
      const body = answer(`${mode}/${file}`);
      assert.equal(body.pay_basis, mode, `${mode}/${file}`);
      assert.equal(body.pay_basis_words, words, `${mode}/${file}`);
    }
    for (const item of [...answer(`${mode}/sheets_list`), ...answer(`${mode}/my_payroll_months`).items]) assert.equal(item.pay_basis, mode);
  }
});
