// TRANSFER-PRORATION (ALGO-37): the statements of the two groups after a transfer in the middle of a personal month, in the shape of the server (`StatementOut`; the examples of the server are in
// `tests/fixtures/transfer-proration/`).  Numbers by hand: 700 000 paid; the cut period 11.11-02.12 holds 9 lessons of 13 -> 485 000 stay in the old group; 700 000 - 485 000 = 215 000 go to the new one.
// The words of `sub` are the server's (written here as a stand-in); the screen shows them as they are (143).
const NB = " ";
const details = (extra = {}) => ({
  segment: null, payment_id: null, receipt_no: null, method: null, created_by_name: null, note: null, allocations: [], writeoff_id: null, refund_id: null, reason: null, recorded_on: null,
  from_group_name: null, from_membership_id: null, to_group_name: null, to_membership_id: null, recalc: null, replaces_receipt_no: null, replaces_amount: null, replaced_by_receipt_no: null, ...extra,
});
const summary = (over) => ({
  debt_amount: 0, due_amount: 0, due_until: null, overdue_days: null, due_lessons: null, debt_lessons: 0, debt_text: null, debt_sub: null, due_text: null, due_sub: null, debt_also_text: null, due_also_text: null,
  state: "paid", state_text: null, charged: 0, paid: 0, transferred_in: 0, written_off: 0, recalculated: 0, refunded: 0, transferred_out: 0, unpaid: 0, advance: 0, paid_until: null, status: "active", reconciles: true, ...over,
});
const SEGMENT = {
  id: "seg:0:2026-11-11", kind: "period", period_from: "2026-11-11", period_to: "2026-12-02", billable_days: 22, days_text: null,
  price: { amount: 700000, source: "group", valid_from: "2026-01-01", group_amount: 700000, reason: null, set_by_name: null, scheduled: null },
  charge: 485000, basis: "lessons", lessons: { in_part: 9, in_period: 13 }, paid: 485000, written_off: 0, recalculated: 0, unpaid: 0, remaining: 0, covered_days: 9, covered_through: "2026-12-02", partial_credit: 0, state: "closed", bucket: "current", parts: [],
};
const CHARGE_SUB = `за 9 уроков из 13 · цена периода 700${NB}000`;
const IN_SUB = `оплачено 700${NB}000 · за 9 уроков из 13 начислено 485${NB}000 · перешло 215${NB}000`;
const NO_PAY_SUB = `оплаты не было · за 9 уроков из 13 начислено 485${NB}000 · долг остаётся в прежней группе`;

const membership = (id, group, active, name = "Каримов Фарход") => ({ membership_id: id, student_id: "s1", student_name: name, display_id: "N13-004", group_id: `g-${id}`, group_name: group, teacher_name: "Камол Эргашев", is_active: active });
const chargeRow = (over = {}) => ({
  seq: 1, date: "2026-11-11", type: "charge", title: "Стоимость 11.11–02.12", debit: 485000, credit: 0, outflow: 0, balance_after: null, balance_text: null, text: null, sub: CHARGE_SUB,
  open_amount: 0, open_name: "paid", open_text: "Оплачено", open_sub: null, open_parts: [{ name: "paid", amount: 0, text: "Оплачено" }], voided_at: null, void_reason: null, voided_by_name: null, details: details({ segment: SEGMENT }), ...over,
});
const paymentRow = (withAdvance = true) => ({
  seq: 2, date: "2026-11-11", type: "payment", title: "Оплата № 5", debit: 0, credit: 700000, outflow: 0, balance_after: null, balance_text: null, text: null, sub: null,
  open_amount: null, open_name: null, open_text: null, open_sub: null, open_parts: [], voided_at: null, void_reason: null, voided_by_name: null,
  details: details({ receipt_no: 5, payment_id: "p5", method: "cash", created_by_name: "Рустам Каримов", allocations: [
    { segment_id: SEGMENT.id, period_from: "2026-11-11", period_to: "2026-12-02", amount: 485000, days: 9, bucket: "current", closes: true, label: "", price: 700000, segment_remaining_after: 0 },
    ...(withAdvance ? [{ segment_id: "advance", period_from: null, period_to: null, amount: 215000, days: 0, bucket: "advance", closes: false, label: "", price: null, segment_remaining_after: null }] : []),
  ] }),
});
const transferOut = (group, sub = null) => ({
  seq: 3, date: "2026-12-02", type: "transfer_out", title: `Деньги ученика перешли в группу «${group}»`, debit: 0, credit: 0, outflow: 215000, balance_after: null, balance_text: null, text: null, sub,
  open_amount: null, open_name: null, open_text: null, open_sub: null, open_parts: [], voided_at: null, void_reason: null, voided_by_name: null, details: details({ to_group_name: group, to_membership_id: "m-new" }),
});
const transferIn = (group, sub) => ({
  seq: 1, date: "2026-12-02", type: "transfer_in", title: `Деньги ученика перешли из группы «${group}»`, debit: 0, credit: 215000, outflow: 0, balance_after: null, balance_text: null, text: null, sub,
  open_amount: 215000, open_name: "advance", open_text: `Аванс 215${NB}000 сум`, open_sub: null, open_parts: [{ name: "advance", amount: 215000, text: `Аванс 215${NB}000 сум` }], voided_at: null, void_reason: null, voided_by_name: null, details: details({ from_group_name: group, from_membership_id: "m-old" }),
});

/** The group the student LEFT by a transfer: the cut charge with the server's explanation, the payment laid ONLY on that charge (the rest went by the transfer: the real server sends NO advance line under the payment), the transfer out WITHOUT a quiet line. */
function oldGroup({ names = ["Лицей-А", "Лицей-Б"], student = "Каримов Фарход", outSub = null } = {}) {
  return {
    membership: membership("m-old", names[0], false, student), as_of: "2026-12-02", mode: "calendar", accounting_start: "2026-01-01",
    summary: summary({ charged: 485000, paid: 700000, transferred_out: 215000, status: "left", state: "paid", state_text: "Расчёт закрыт · переведён 02.12" }),
    rows: [chargeRow(), paymentRow(false), transferOut(names[1], outSub)], voided: [], upcoming: [],
  };
}
/** The group the student LEFT (not by a transfer) with money left over: the server sends the advance line under the payment of a closed membership (the example `statement-leave.json`): «остаток». */
function leftGroup(opts = {}) {
  const old = oldGroup(opts);
  return { ...old, rows: [chargeRow(), paymentRow(true)], summary: summary({ charged: 485000, paid: 700000, advance: 215000, status: "left", state_text: "Расчёт закрыт" }) };
}
/** The same group while the student still studies in it: the same payment says «аванс на следующие уроки». */
function activeGroup(opts = {}) {
  const old = oldGroup(opts);
  return { ...old, membership: { ...old.membership, is_active: true }, rows: [chargeRow(), paymentRow(true)], summary: summary({ charged: 485000, paid: 700000, advance: 215000 }) };
}
/** The group the student came to: the transfer in with the server's quiet line. */
function newGroup({ names = ["Лицей-А", "Лицей-Б"], student = "Каримов Фарход", sub = IN_SUB } = {}) {
  return {
    membership: membership("m-new", names[1], true, student), as_of: "2026-12-02", mode: "calendar", accounting_start: "2026-01-01",
    summary: summary({ transferred_in: 215000, advance: 215000, state_text: `Аванс 215${NB}000 сум` }), rows: [transferIn(names[0], sub)], voided: [], upcoming: [],
  };
}
module.exports = { oldGroup, leftGroup, activeGroup, newGroup, chargeRow, CHARGE_SUB, IN_SUB, NO_PAY_SUB, NB };
