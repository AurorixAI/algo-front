// TEACHER-PAYROLL step 2 (screens): the answers of the server for «Сообщить о неточности».  `tests/fixtures/remarks/s2-examples.json` is the REAL answers of the server (35 records, copied byte for byte from
// artifacts/money1-stage/.cache/teacher-payroll/s2-examples.json): the profile with / without remarks, the owner's list, the row of the month with `open_remarks` and `remark_only`, the signal over the months, every
// refusal.  Every other answer of a test is one of these records with a stated change.  The world day is 02.12.2026 (the day of the frames): November is the PREVIOUS month, a remark may be written about it.
const fs = require("node:fs");
const path = require("node:path");
const { clone, months, myPayrollServer, plain, TODAY } = require("./my-payroll-answers.cjs");

const EXAMPLES = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "fixtures", "remarks", "s2-examples.json"), "utf8"));
/** The body of a real record (a clone: a test may change it). */
const body = (name) => clone(EXAMPLES[name].body);
const record = (name) => clone(EXAMPLES[name]);
/** The refusal of a real record as the route gives it. */
const refusal = (name) => ({ status: EXAMPLES[name].status, json: clone(EXAMPLES[name].body) });

const KAMOL = "72337a44-93ef-5d04-936f-47acabb9c295";
const LI = "35d14d79-6820-5baa-b60c-bde54783c925";
const TIMUR = "8bdf7c7b-8d48-5b32-ae4d-fc0042e32b93";
const MATH = "fc465957-95de-5bb8-882b-131130fedc11";

/** The profile of the teacher with no remark yet (10 left today), with one open remark (8 left: one about a lesson, one «Урока нет в списке»), with one of them closed. */
const profiles = {
  none: () => body("teacher_profile_before_any_remark"),
  open: () => body("teacher_profile_with_open_remarks"),
  resolved: () => body("teacher_profile_with_resolved_remark"),
  other: () => body("teacher_B_profile_remarks_of_B_only"),
};

/**
 * The teacher's server: the list of months, the profile (`state.profiles` by month), and `POST /auth/org/me/payroll/remarks`: `state.create(request, n)` -> `{ status, json }` (default: the real 201 of a remark about the
 * lesson of the request).  Every POST is in `state.posts` (`{ key, body }`).
 */
function teacherServer(state = {}) {
  state.posts = state.posts || [];
  const base = myPayrollServer(state);
  return (request) => {
    if (request.path === "/auth/org/me/payroll/remarks" && request.method === "POST") {
      state.posts.push({ key: request.headers["idempotency-key"], body: request.body });
      if (state.create) return state.create(request, state.posts.length);
      const created = body("create_201_about_a_lesson");
      return { status: 201, json: Object.assign(created, { month: request.body.month, text: request.body.text, group_id: request.body.group_id ?? null, date: request.body.date ?? null, lesson_id: request.body.lesson_id ?? null }) };
    }
    return base(request);
  };
}

/**
 * The owner's server for the month 2026-11: the list of rows (the real record `owner_month_list_row_open_remarks`: Камол Эргашев with 2 open remarks, Сергей Ли), `state.remarks` (the owner's items of Камол,
 * the real `owner_list_of_teacher_A`), the signal over the months (`state.otherMonths`: months of other days that hold open remarks).  The counters FOLLOW the remarks: «Разобрано» changes what the next read says,
 * the way the server does.  `state.timur`: the row of the author with no lessons and no sheet (`remark_only`, the real `owner_month_row_remark_only`).
 */
function ownerServer(state = {}) {
  state.resolves = state.resolves || [];
  state.remarks = state.remarks || body("owner_list_of_teacher_A").items;
  state.otherMonths = state.otherMonths || [];
  state.count = state.count || {};
  const open = () => state.remarks.filter((item) => item.status === "open").length;
  const overview = () => {
    const answer = body("owner_month_list_row_open_remarks");
    answer.month_open = false;   // the world day is 02.12: November has ended
    answer.teachers[0].open_remarks = open();
    if (state.timur) answer.teachers.push(clone(EXAMPLES.owner_month_row_remark_only.body[0]));
    return answer;
  };
  return async (request) => {
    const p = request.path;
    state.count[p] = (state.count[p] || 0) + 1;
    if (state.fail && state.fail(p, state.count[p], request)) return { status: 500, json: { detail: { message: "Сервис не отвечает" } } };
    if (p === "/auth/org/payroll/months/2026-11") return { json: overview() };
    if (p === "/auth/org/payroll-periods") return { json: { month: "2026-11", items: [] } };
    if (p === "/auth/org/payroll/changed-months") return { json: { items: [] } };
    if (p === "/auth/org/payroll/remark-months") {
      const own = open() > 0 ? [{ month: "2026-11", open: open() }] : [];
      return { json: { items: [...own, ...state.otherMonths] } };
    }
    if (p === "/auth/org/payroll/remarks" && request.method === "GET") {
      return { json: { month: "2026-11", teacher_id: KAMOL, teacher_name: "Камол Эргашев", open_count: open(), items: clone(state.remarks) } };
    }
    const resolve = /^\/auth\/org\/payroll\/remarks\/([^/]+)\/resolve$/.exec(p);
    if (resolve && request.method === "POST") {
      state.resolves.push({ id: resolve[1], body: request.body });
      if (state.resolve) { const out = await state.resolve(request, state.resolves.length); if (out) return out; }
      const item = state.remarks.find((entry) => entry.id === resolve[1]);
      if (!item) return refusal("refuse_404_REMARK_NOT_FOUND");
      Object.assign(item, { status: "resolved", reply: request.body && request.body.reply ? request.body.reply : null, resolved_on: TODAY });
      return { json: clone(item) };
    }
    return null;
  };
}

module.exports = { EXAMPLES, body, record, refusal, profiles, teacherServer, ownerServer, KAMOL, LI, TIMUR, MATH, TODAY, months, clone, plain };
