// PAYROLL-MONTH B1: the answers of the server for the screens of «Основа зарплаты».  The files in tests/fixtures/payrollBasis are the server's OWN answers (artifacts/money1-stage/.cache/payroll-month/
// answers-b1, copied byte for byte; nothing is written by hand).  The world: the centre works on Thursday 26.11.2026 (the clock of a page stands on that day, no shift of dates), teacher Камол Эргашев,
// November: `paid` 718 750, `held` 756 250 (the difference is the two lessons of the student who has not paid).
const fs = require("node:fs");
const path = require("node:path");

const answer = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, "..", "fixtures", "payrollBasis", `${name}.json`), "utf8"));
const WORLD_DAY = "2026-11-26";
const plain = (text) => String(text ?? "").replace(/[\s ]+/g, " ").trim();
const refused = (name) => ({ status: 409, json: answer(name) });

/**
 * The routes of the payroll screens by `state.mode` (`unset` | `paid` | `held`): a centre without a basis refuses every payroll route with 409 `PAYROLL_BASIS_REQUIRED` (the real refusals), `PUT /org/payroll/basis`
 * makes the first choice (the real answers of the first choice; the mode follows it).  `state.puts` lists the bodies of the PUTs; `state.basisFile` is the real answer of `GET /org/payroll/basis` (default: the one of the mode) and
 * `state.putAnswers` maps the chosen basis to the real file a PUT answers with (the later GET then gives the same file).  `extra(request)` answers first.
 * B1 pack 2: `state.putRefused` (a real file) makes the PUT answer 409 with it (`PAYROLL_BASIS_CHANGED`), `state.putFails` the real 422 `POLICY_VALUE_INVALID`; `DELETE /org/payroll/basis/pending` lists its
 * query in `state.deletes` and answers `state.deleteAnswer` (the later GET gives the same file) or 409 `state.deleteRefused`.
 */
function payrollServer(state, extra = null) {
  state.puts = state.puts || [];
  state.deletes = state.deletes || [];
  return (request) => {
    if (extra) { const out = extra(request); if (out) return out; }
    const mode = state.mode;
    const unset = mode === "unset";
    const path = request.path;
    if (path === "/auth/org/payroll/basis/pending" && request.method === "DELETE") {
      state.deletes.push(request.query);
      if (state.deleteRefused) return refused(state.deleteRefused);
      state.basisFile = state.deleteAnswer;
      return { json: answer(state.deleteAnswer) };
    }
    if (path === "/auth/org/payroll/basis") {
      if (request.method === "PUT") {
        state.puts.push(request.body);
        if (state.putFails) return { status: 422, json: answer("unset/put_value_invalid_422") };
        if (state.putRefused) return refused(state.putRefused);
        if (state.putAnswers) { const file = state.putAnswers[request.body.basis]; state.basisFile = file; return { json: answer(file) }; }
        if (unset) { state.mode = request.body.basis; return { json: answer(request.body.basis === "held" ? "unset/first_choice" : "unset/first_choice_corrected") }; }
        return { json: answer(`${mode}/basis`) };
      }
      if (state.basisFails) return { status: 500, json: { detail: "boom" } };
      return { json: answer(state.basisFile || `${mode}/basis`) };
    }
    if (path === "/auth/org/payroll/months/2026-11") return unset ? refused("unset/month_list") : { json: answer(state.sheetSaved ? `${mode}/month_list_with_sheet` : `${mode}/month_list`) };
    if (/^\/auth\/org\/payroll\/sheets\/[^/]+\/export\.xlsx$/.test(path)) return unset ? refused("unset/month_excel") : null;
    if (path === "/auth/org/payroll/months/2026-11/export.xlsx") return unset ? refused("unset/month_excel") : null;
    if (path === "/auth/org/payroll/months/2026-11/calculate") {
      if (unset) return refused("unset/calculate");
      const ids = (request.body && request.body.teacher_ids) || [];
      const kamol = answer(`${mode}/calculate_kamol`);
      const li = answer(`${mode}/calculate_li`);
      const all = [...kamol.sheets, ...li.sheets];
      return { json: { ...kamol, sheets: ids.length ? all.filter((sheet) => ids.includes(sheet.teacher_id)) : all } };
    }
    if (path === "/auth/org/payroll/sheets" && request.method === "POST") return unset ? refused("unset/save_sheet") : { json: answer(`${mode}/sheet_saved`) };
    if (/^\/auth\/org\/payroll\/sheets\/[^/]+$/.test(path) && request.method === "GET") return unset ? refused("unset/sheets_list") : { json: answer(`${mode}/sheet_get`) };
    if (path === "/auth/org/me/payroll/months") return unset ? refused("unset/my_payroll_months") : { json: answer(`${mode}/my_payroll_months`) };
    if (path === "/auth/org/me/payroll/profile") return unset ? refused("unset/my_payroll_month") : null;   // the profile (TEACHER-PAYROLL): a centre without a basis refuses it like the month route
    if (path === "/auth/org/me/payroll") return unset ? refused("unset/my_payroll_month") : { json: answer(`${mode}/my_payroll_month`) };
    if (path === "/auth/org/payroll/settings") return { json: answer("unset/settings") };
    return null;
  };
}

module.exports = { answer, payrollServer, refused, WORLD_DAY, plain };
