// MONEY-ISSUED S-Y: the answers of the server for the windows of the new places of the check of the money handed out, in the SHAPE of the server (`recalc_issued.py` block_of: title, lines with now / later / laterFrom / periodText,
// `debts`, total, now, later, laterFrom; `tests/test_money_issued_d2b_pg.py`).  The numbers are the ones of the tests of the server (table 5.2: paid 444 000, the refund 89 000 / 177 000, 21.11 the pause ends).  The screen counts nothing.
const NB = "\u00a0";
const sum = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, NB) + NB + "сум";
const dm = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;

/**
 * One block.  `rows`: `[{ name, debt, now?, later?, laterFrom? }]`; the title is the server's («Появится долг … : деньги уже возвращены (возврат 12.11)» / the split «Сейчас — 0, с 21.11, когда кончится пауза, — N» when ONE day is common).
 * Several days: the row has `periodText`, the block has `laterFrom` null.
 */
function block({ rows, reason = "деньги уже возвращены (возврат 12.11)", tag = "", title = null } = {}) {
  const total = rows.reduce((all, row) => all + row.debt, 0);
  const days = new Set(rows.filter((row) => (row.later ?? 0) > 0).map((row) => row.laterFrom));
  const common = days.size === 1 ? [...days][0] : null;
  const students = rows.length;
  const later = rows.reduce((all, row) => all + (row.later ?? 0), 0);
  const now = rows.reduce((all, row) => all + (row.now ?? row.debt), 0);
  // as the server does (`recalc_issued.issued_block`, UZ-С5): the head is the sum (with «у N учеников» for several); the cause (why the debt appears, and the sentence of the pause when one day is common) exists ONLY when a part of the debt is held
  const head = students > 1 ? `Появится долг ${sum(total)} у ${students}${NB}учеников` : `Появится долг ${sum(total)}`;
  const split = common ? `. Сейчас — ${sum(now)}, с ${dm(common)}, когда кончится пауза, — ${sum(later)}` : "";
  const cause = later > 0 ? `${reason}${split}` : null;
  return {
    title: title ?? (cause ? `${head}: ${cause}` : head),
    titleHead: head,
    titleCause: title ? null : cause,
    lines: rows.map((row, i) => {
      const rowLater = row.later ?? 0, rowNow = row.now ?? row.debt;
      return {
        membershipId: `m${i + 1}${tag}`, sourceMembershipId: `m${i + 1}${tag}`, outflowId: `o${i + 1}${tag}`, studentId: `st${i + 1}`, name: row.name, kind: "refund", kindText: "возврат", date: "2026-11-12", amount: row.debt,
        debt: row.debt, now: rowNow, later: rowLater, laterFrom: rowLater > 0 ? row.laterFrom : null,
        periodText: rowLater > 0 && common === null ? `Сейчас — ${sum(rowNow)}, с ${dm(row.laterFrom)}, когда кончится пауза, — ${sum(rowLater)}` : null,
        reasonText: `Возврат 12.11 больше, чем положено после изменения`,
      };
    }),
    debts: rows.map((row, i) => ({ membershipId: `m${i + 1}${tag}`, debt: row.debt })),
    total, students, text: title ?? (cause ? `${head}: ${cause}` : head), now, later, laterFrom: common,
  };
}
const ONE = (debt = 89000, name = "Каримов Фарход", extra = {}) => block({ rows: [{ name, debt, ...extra }] });
const conflict = (code, message, extra = {}) => ({ status: 409, json: { detail: { code, message, ...extra } } });
const REQUIRED = "Изменение создаёт долг у ученика. Проверьте список и подтвердите его";
const CHANGED = "Список долгов изменился: проверьте новый список и подтвердите его";
// the words of the server (`issued_check.py` NEEDS_RIGHT_TEXT / `recalc_issued.py` NEEDS_MONEY_RIGHT_TEXT): no sum, no name
const NEEDS_RIGHT = (code = "ISSUED_NEEDS_MONEY_RIGHT") => conflict(code, code.startsWith("RECALC") ? "Вернуть этот урок может владелец или администратор с правом на деньги" : "Изменение создаёт долг у ученика — нужно решение владельца или администратора с доступом к деньгам");
const LONG = ["Абдурахманова-Нурматова Мафтуна Шухратовна", "Эргашев-Муртазаев Камолиддин Шухратович (мл.)"];
module.exports = { block, ONE, conflict, REQUIRED, CHANGED, NEEDS_RIGHT, LONG, NB, sum };
