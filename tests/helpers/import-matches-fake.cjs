// READY-1 ALGO-80 step 5: the server of the window of the import, played by the test.  Every text and every counter it answers is a sample of the SERVER (tests/fixtures/logB/c3v_*.json, copied from
// auth-service-rp tests/fixtures/logicb): the fake writes NO text of its own.  What a test decides is WHICH sample the server answers with after the person's answers: `after(decisions, base)` returns that
// sample (or null: the base again).  The generated lists (`shortList`, `longNames`) are made of the rows of the samples: the same words, other names and numbers.
const fs = require("node:fs");
const path = require("node:path");

const FIX = path.join(__dirname, "..", "fixtures", "logB");
/**
 * 39.3: some samples of the server carry placeholders for what the generator of the sample does not know (`ADDED_ON`, `PLAN_TOKEN`, `STUDENT_ID`, `TEACHER_EMAIL`); the stand puts plausible values in them (the same placeholder = the same value,
 * so a key stays a key), so that no snapshot and no DOM shows a raw template.  `PLACEHOLDER_WORDS` is the list a test looks for.
 */
const PLACEHOLDER_RE = /ADDED_ON|PLAN_TOKEN|STUDENT_[A-Z0-9]+|TEACHER_EMAIL/g;
const PLACEHOLDER_WORDS = new RegExp(PLACEHOLDER_RE.source);
const HEX = "0123456789abcdef";
const hexOf = (seed, n) => { let x = 0; for (const c of seed) x = (x * 131 + c.charCodeAt(0)) >>> 0; let out = ""; for (let i = 0; i < n; i += 1) { x = (x * 1103515245 + 12345) >>> 0; out += HEX[(x >>> 16) & 15]; } return out; };
const uuidOf = (seed) => { const h = hexOf(seed, 32); return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`; };
const plausible = (word) => (word === "ADDED_ON" ? "01.09.2026" : word === "PLAN_TOKEN" ? hexOf(word, 64) : word === "TEACHER_EMAIL" ? "teacher@example.uz" : uuidOf(word));
const filled = (text) => text.replace(PLACEHOLDER_RE, plausible);
const read = (file) => JSON.parse(filled(fs.readFileSync(path.join(FIX, `${file}.json`), "utf8")));
const clone = (value) => JSON.parse(JSON.stringify(value));
/**
 * SPEC 62.3: the server puts `key` (= the `row_key` of the row) into every answer of its ready maps (`situations[].actions[].answers[row]`); the screen copies it as it is.  The samples were made before the contract:
 * the samples now carry the key (server 43f92c6, byte for byte); `withKeys` only puts it again into the LISTS the stand generates (other rows, other numbers) and at every answer, from the rows of THAT answer.
 */
function withKeys(plan) {
  const keys = new Map((plan.review ?? []).map((row) => [String(row.row), row.row_key]));
  for (const situation of plan.situations ?? []) for (const action of situation.actions ?? []) for (const [row, answer] of Object.entries(action.answers ?? {})) answer.key = keys.get(row) ?? "";
  return plan;
}
/** A preview / commit sample of the contract: `load("preview_s2_matches")` = c3v_preview_s2_matches.json. */
const load = (name) => read(`c3v_${name}`);

/** A field of a multipart body written down by `dom-page.cjs` (`record.raw`). */
function formField(record, name) {
  const raw = record.raw || "";
  const at = raw.indexOf(`name="${name}"`);
  if (at < 0) return null;
  const start = raw.indexOf("\r\n\r\n", at) + 4;
  return raw.slice(start, raw.indexOf("\r\n--", start));
}
const decisionsOf = (record) => { const text = formField(record, "decisions"); return text ? JSON.parse(text) : null; };

/**
 * The base as a server that took the answers gives it back.  A row with an answer of the person speaks with the REAL words of the samples of the server for that kind of answer (`s3` «Это он» opens the second step, `s5` the answered rows,
 * `s6` «Новый ученик»): never the words of the state BEFORE the answer (39.2: a static reply to a count is forbidden).  The ids of the options of a row stay the base's; the counter «Нужен ответ» is the number of the rows that wait.
 */
function reflect(base, decisions) {
  const out = clone(base);
  const s3 = load("preview_s3_group_a").review.find((r) => r.row === 2);
  const s5 = load("preview_s5_answered").review;
  const s6 = load("preview_s6_default_changed").review.find((r) => r.row === 3);
  const speak = (row, from) => {
    const own = (text) => text.split(`${from.full_name} · строка\u00a0${from.row}`).join(`${row.full_name} · строка\u00a0${row.row}`);
    row.summary = own(from.summary);
    row.result = from.result;
  };
  for (const row of out.review ?? []) {
    const mine = decisions?.answers?.[String(row.row)];
    if (!mine) continue;
    if (row.view === "short") {
      if (mine.second_group && row.second) { row.second.chosen = mine.second_group; row.required = false; row.result = load("preview_s4_second_all").review.find((r) => r.row === 4).result; }
      continue;
    }
    if (!mine.who) continue;
    row.chosen = mine.who; row.chosen_by = "answer";
    if (mine.who === "new") speak(row, s6);
    else if (mine.who.startsWith("row:")) speak(row, s5.find((r) => r.row === 7));
    else if (row.options.length === 2 && !row.second) { speak(row, s3); row.second = { ...clone(s3.second), chosen: null }; }
    else if (row.second) speak(row, s3);
    else speak(row, s5.find((r) => r.row === 3));
    if (mine.second_group && row.second) { row.second.chosen = mine.second_group; speak(row, s5.find((r) => r.row === 2)); row.result = s5.find((r) => r.row === 2).result; }
    row.required = !(row.chosen && (!row.second || row.second.chosen));
  }
  if (out.counts && decisions?.answers) {
    out.counts = { ...out.counts, ...secondCounts(out.review, base.counts, base.review) };
    withSecondStep(out);
  }
  return out;
}

/**
 * 46.2: the counters follow the answers the way the server's do (samples s2 -> s4 -> s5: a second group «Добавить» is one more to add, «Не добавлять» one more skipped; the counter «Нужен ответ» is the rows that wait).
 * `base` = the counters of the plan with no answer of the person.
 */
function secondCounts(review, base, planReview = []) {
  const rows = (review ?? []).filter((row) => row.second?.chosen);
  // S-X 63.3: a row the person answered «Новый ученик» (no second group to ask) is one more to add and one more new (the sample s6: enrolled 1, new 1).  «Это он — из группы …» is not counted here: whether he is in the group of the file already
  // (then he is «уже в группах») the stand does not know - the samples of the server (s3-s5) carry the numbers of those answers.
  // (a sample that already holds the answer - s6 - has it in its own counters: only the answers given by THIS request are added)
  const fresh = (review ?? []).filter((row) => row.view === "compare" && row.chosen_by === "answer" && !row.required && !row.second && row.chosen === "new"
    && !planReview.some((was) => was.row === row.row && was.chosen_by === "answer" && was.chosen === "new"));
  return {
    students_pending: (review ?? []).filter((row) => row.required).length,
    students_enrolled: base.students_enrolled + rows.filter((row) => row.second.chosen !== "skip").length + fresh.length,
    students_new: (base.students_new ?? 0) + fresh.length,
    students_skipped: base.students_skipped + rows.filter((row) => row.second.chosen === "skip").length,
  };
}

/**
 * 41.2 / 46.1: the actions of the second step of the server (`import_review_view.py` `situations()`): over the rows with the answer «Это он» that wait for the second answer the situation carries
 * «Добавить всех k» and «Не добавлять никого» under «Для k, у кого выбрано «Это он»:»; none such rows - none of them.  The first-step actions stay as the base has them.
 */
function withSecondStep(out) {
  for (const sit of out.situations ?? []) {
    if (sit.key !== "similar" && sit.key !== "similar_row") continue;
    sit.actions = (sit.actions ?? []).filter((a) => !/у кого выбрано «Это он»/.test(a.scope_text));
    const asked = (out.review ?? []).filter((row) => row.situation === sit.key && row.chosen && row.chosen.startsWith("student:") && row.second && row.second.chosen == null);
    if (!asked.length) continue;
    const k = asked.length;
    const map = (pick) => Object.fromEntries(asked.map((row) => [String(row.row), { who: row.chosen, second_group: pick(row) }]));
    sit.actions.push(
      { label: `Добавить всех ${k}`, scope_text: `Для ${k}, у кого выбрано «Это он»:`, result_text: WORDS.addAll(k, asked), answers: map((row) => row.second.options[0].key) },
      { label: "Не добавлять никого", scope_text: `Для ${k}, у кого выбрано «Это он»:`, result_text: WORDS.addNone(k, asked), answers: map(() => "skip") },
    );
  }
}

/**
 * The samples of the server are generated apart: the same row has other ids of students in each of them (the real server keeps the id of a student while the data does not change).  `align` gives the sample the ids
 * of the base by the row and the place of the option, so that a state of the same plan reads as the same plan; the words and the numbers stay the sample's.
 */
function align(sample, base) {
  const map = new Map();
  const pair = (a, b) => { if (a !== b && /^(student:|add:)/.test(a) && /^(student:|add:)/.test(b)) map.set(a.replace(/^(student|add):/, ""), b.replace(/^(student|add):/, "")); };
  for (const row of sample.review ?? []) {
    const mine = (base.review ?? []).find((r) => r.row === row.row);
    if (!mine) continue;
    row.options.forEach((o, i) => { if (mine.options[i]) pair(o.key, mine.options[i].key); });
    (row.second?.options ?? []).forEach((o, i) => { if (mine.second?.options[i]) pair(o.key, mine.second.options[i].key); });
  }
  let text = JSON.stringify(sample);
  for (const [from, to] of map) text = text.split(from).join(to);
  const aligned = JSON.parse(text);
  // 51.1: the same plan = the same `row_key` of a row (the samples are generated apart: each has the keys of its own run); a test that needs a CHANGED row says so (`exact`, or sets the key)
  for (const row of aligned.review ?? []) { const mine = (base.review ?? []).find((r) => r.row === row.row); if (mine?.row_key !== undefined) row.row_key = mine.row_key; }
  return aligned;
}

/** A sample the stand gives AS IT IS (no alignment with the base: its ids, its `row_key` and its `plan_token` are the server's of that state - a plan that changed in the centre). */
const exact = (sample) => Object.assign(clone(sample), { keepAsIs: true });

/** What the server answers to the preview with `decisions`: the sample `after` returns (with the ids of the base), else the base with the answers reflected. */
const counted = (base, decisions, after) => {
  const got = decisions && after ? after(decisions, base) : null;
  if (got?.keepAsIs) { const out = clone(got); delete out.keepAsIs; return withKeys(out); }
  if (!got) return withKeys(reflect(base, decisions));
  const out = align(clone(got), base);
  out.plan_token = base.plan_token;       // a recount of the same file in the same centre: the same plan
  return withKeys(out);
};

/**
 * SPEC 62.1 (the one rule of the server for a preview and a write): every answer carries the `key` of the row it was given on; a key that is not the `row_key` of the row in the plan the server counts NOW
 * (`plan`) is stale: the preview does not count that answer and names its row in `dropped_rows`, the write refuses with `QUESTIONS_CHANGED` and `changed_rows`; an answer of a row the plan does not list is not counted and not named
 * (the question went away by the person's own answer); an answer WITHOUT `key` is 422.  Returns the answers that stand, the stale rows (sorted) and whether a key is missing.
 */
function judge(decisions, plan) {
  const valid = {};
  const stale = [];
  let missing = false;
  const byRow = new Map((plan.review ?? []).map((row) => [String(row.row), row]));
  for (const [row, answer] of Object.entries(decisions?.answers ?? {})) {
    if (typeof answer.key !== "string") { missing = true; continue; }
    const there = byRow.get(row);
    if (!there) continue;
    if (answer.key !== (there.row_key ?? "")) stale.push(Number(row)); else valid[row] = answer;
  }
  return { valid, stale: stale.sort((a, b) => a - b), missing };
}
const NO_KEY = { status: 422, json: { detail: [{ loc: ["body", "decisions", "answers"], msg: "key is required", type: "missing" }] } };

/** The refusal of a write the server gives for answers of another version of a row (or another token): the plan counted for the answers that stand, the words of the sample `c3v_commit_questions_changed`, `changed_rows`. */
function changedRefusal(state, rows) {
  const words = read("c3v_commit_questions_changed").issues.find((issue) => issue.code === "QUESTIONS_CHANGED");
  return { ...clone(state), ok: false, credentials: [], created_groups: [], issues: [...(state.issues ?? []).filter((issue) => issue.code !== "QUESTIONS_CHANGED"), words], changed_rows: rows };
}

/**
 * `answer(request)` for `openPage`; `commit(decisions, request, state)` answers the write (default: the server writes and says `ok`).
 * The stand plays the contract 62.1-62.3: `current()` is the plan the server counts NOW (default: the base) - the keys of the answers are judged against ITS rows (`judge`); a preview carries `dropped_rows`, a write with a stale key
 * is refused (`changedRefusal`).  `limits`: the number the road `/auth/org/import/limits` says as `max_rows` (absent: the road is not there).
 */
function server(base, { after, commit, current, limits } = {}) {
  const now = () => (current ? current() : base);
  return (request) => {
    if (request.path === "/auth/org/import/limits") return { json: limits === undefined ? {} : { max_rows: limits } };
    if (request.path === "/auth/org/import/preview") {
      const decisions = decisionsOf(request);
      const seen = judge(decisions, now());
      if (seen.missing) return NO_KEY;
      const out = counted(base, decisions && { ...decisions, answers: seen.valid }, after);
      out.dropped_rows = seen.stale;
      return { json: out };
    }
    if (request.path === "/auth/org/import/commit") {
      const decisions = decisionsOf(request);
      const seen = judge(decisions, now());
      if (seen.missing) return NO_KEY;
      const otherToken = Boolean(current && decisions?.plan_token && decisions.plan_token !== now().plan_token);
      const state = counted(base, decisions && { ...decisions, answers: seen.valid }, after);
      if (seen.stale.length > 0 || otherToken) return { json: changedRefusal(current ? withKeys(clone(now())) : state, seen.stale) };
      if (commit) return commit(decisions, request, state);
      return { json: { ...state, ok: true, credentials: [], created_groups: [], issues: [] } };
    }
    return null;
  };
}

/**
 * S-Q 55.1 / 55.7 / 55.8: the words of the two 503 of the server that look alike (`auth-service-rp` `src/core/overload.py` @019e40e):
 *  - the FUSE (`ConcurrencyFuse._refuse`, :274-290) refuses a request BEFORE its route runs: nothing was written; body `{"detail": BUSY_TEXT, "code": "server_busy"}` + `Retry-After: 2` (BUSY_TEXT :39);
 *  - the POOL (`pool_timeout_handler`, :345-357) answers a WRITE with the same code but `BUSY_WRITE_TEXT` (:40): «Действие могло сохраниться» - the write may have gone through.
 * The import write is under the fuse (a middleware of the whole app; only the probes of the container are outside it).
 */
const FUSE_BUSY = { status: 503, headers: { "Retry-After": "2" }, json: { detail: "Сервер занят, повторите через несколько секунд", code: "server_busy", nothing_written: true } };
const POOL_BUSY_WRITE = { status: 503, headers: { "Retry-After": "2" }, json: { detail: "Сервер занят. Действие могло сохраниться — обновите страницу и проверьте, прежде чем повторять", code: "server_busy" } };

/**
 * S-Q 55.1: the server of a LONG write.  `phase`: `idle` (nothing is on) -> `running` (the write of the centre is on: a preview says `import_running: true` over the plan of before, another write is refused with the 409 of the server)
 * -> `done` (the write ended: a preview is the file looked at after it, `done` = «уже в группе»).  The test moves the phases (`start`, `finish`); `commit(stand, request)` answers a write (null = the default: the server writes and says `ok`).
 */
function writeStand(base, done = writtenFile(base), { commit } = {}) {
  const middle = intermediatePlan(base, done);
  const servers = { idle: server(base), running: server(middle), done: server(done) };
  const stand = { phase: "idle", commits: 0, middle, start() { stand.phase = "running"; }, finish() { stand.phase = "done"; } };
  stand.answer = (request) => {
    if (request.path === "/auth/org/import/commit") {
      stand.commits += 1;
      const own = commit ? commit(stand, request) : null;
      if (own) return own;
      if (stand.phase === "running") return { status: 409, json: { detail: read("x_import_in_progress").body.detail } };
      const state = stand.phase === "done" ? done : base;
      return { json: { ...clone(state), ok: true, credentials: [], created_groups: [], issues: [] } };
    }
    if (request.path === "/auth/org/import/preview") {
      const out = servers[stand.phase](request);
      return stand.phase === "running" ? { json: { ...out.json, import_running: true } } : out;
    }
    return null;
  };
  return stand;
}

/**
 * LESSONS 271 п.3: a write of the server goes ROW BY ROW - while it is on, a preview shows the plan HALF WRITTEN: the first half of the cards of the file is «уже в группе» (the key of those rows is new), the second half is as before; the token of the
 * plan is another.  (Not «the plan of before + a sign».)  `done` = the file after the whole write (`writtenFile`).
 */
function intermediatePlan(base, done) {
  const out = clone(base);
  const written = new Map((done.review ?? []).map((row) => [row.row, row]));
  const rows = out.review.map((row) => row.row).filter((n) => written.has(n));
  const first = new Set(rows.slice(0, Math.ceil(rows.length / 2)));
  out.review = out.review.map((row) => (first.has(row.row) ? clone(written.get(row.row)) : row));
  out.plan_token = hexOf(`half${base.plan_token}`, 64);
  return withKeys(out);
}

/** The words of the server for a count (`import_review_texts.py` of the server, the `result_text` of its actions): the samples show them for 1-2 rows, the stand needs them for N. */
const accusative = (n, one, many) => (n % 10 === 1 && n % 100 !== 11 ? one : many);
/** `gname` of the server (`import_review_texts.py`): the hyphen never breaks the line; the spaces too, in a name up to 12 signs. */
const gname = (name) => { const out = name.replaceAll("-", "\u2011"); return name.length <= 12 ? out.replaceAll(" ", "\u00a0") : out; };
/** `_file_groups` of the server (REL-5): the one group every row of the action has is named; several groups - the general words. */
const fileGroups = (rows) => { const names = [...new Set(rows.map((row) => gname(row.group)))].sort(); return names.length === 1 ? `«${names[0]}»` : "группы из файла"; };
const WORDS = {
  same: (n) => (n === 1 ? "Это ученик центра — новую карточку не создаём" : `Это ученики центра (${n}) — новые карточки не создаём`),
  fresh: (n) => `Добавим ${n} ${accusative(n, "нового ученика", "новых учеников")}`,
  addAll: (n, rows) => `Добавим ${n} ${accusative(n, "ученика", "учеников")} и в ${fileGroups(rows)}. Оплата — за каждую группу отдельно`,
  addNone: (n, rows) => `Никого из ${n} не добавляем в ${fileGroups(rows)}`,
};
const NAMES = ["Анвар Каримов", "Лола Юсупова", "Тимур Рашидов", "Саид Назаров", "Дильноза Ахмедова", "Жасур Тургунов", "Мадина Хасанова", "Бекзод Алиев", "Зарина Мирзаева", "Рустам Исмаилов", "Нигора Сатторова", "Улугбек Холматов", "Малика Эргашева", "Сардор Бобоев", "Феруза Камилова", "Азиз Норматов", "Шахноза Расулова", "Отабек Садиков"];

/**
 * `n` rows of the second group («Физика 9 → Английский 9») made of the short row of the sample `s2` and the ready actions of its situation: the maps are the server's shape (a row -> `{who: null, second_group}`),
 * the labels are the sample's with the number of the rows.  `before` = nobody answered; `after(answers)` = the state the server gives for the answers: the rows with an answer are chosen and need nothing more.
 */
function shortList(n) {
  const s2 = load("preview_s2_matches");
  const tmpl = s2.review.find((row) => row.view === "short");
  const second = s2.situations.find((one) => one.key === "second_group");
  const rows = Array.from({ length: n }, (_, i) => {
    const row = clone(tmpl);
    row.row = 21 + i;
    row.full_name = NAMES[i % NAMES.length];
    row.second.options = [{ key: `add:${uuidOf(`S${i}`)}`, label: tmpl.second.options[0].label }, tmpl.second.options[1]];
    return row;
  });
  const map = (pick) => Object.fromEntries(rows.map((row) => [String(row.row), { who: null, second_group: pick(row) }]));
  const relabel = (text) => text.replace(/\d+/, String(n));
  const before = clone(s2);
  before.review = rows;
  before.situations = [{ ...clone(second), count: n, actions: [
    { label: second.actions[0].label, scope_text: relabel(second.actions[0].scope_text), result_text: WORDS.addNone(n, rows), answers: map(() => "skip") },
    { label: relabel(second.actions[1].label), scope_text: relabel(second.actions[1].scope_text), result_text: WORDS.addAll(n, rows), answers: map((row) => row.second.options[0].key) },
  ] }];
  before.counts = { ...before.counts, students_total: n, students_pending: n, students_existing: n, students_unchanged: 0, students_enrolled: 0 };
  const after = (decisions) => {
    const out = clone(before);
    for (const row of out.review) {
      const mine = decisions.answers?.[String(row.row)];
      if (mine?.second_group) { row.second.chosen = mine.second_group; row.required = false; }
    }
    const left = out.review.filter((row) => row.required).length;
    const added = out.review.filter((row) => row.second.chosen && row.second.chosen !== "skip").length;
    out.counts = { ...out.counts, students_pending: left, students_enrolled: added, students_skipped: n - left - added };
    return out;
  };
  return { before, after, map };
}


/**
 * 39.4: the buttons «Для всех N» stand only over groups where the ready map of an action covers 3 rows and more; the samples of the server cover 1-2, so the lists that need buttons are made of the sample `s2` with more rows:
 * two more cards of the first kind (one similar student: «Это они» covers 3 of 4) and two more short rows (the second group: 4).  The maps and the captions follow the server's shape (a row -> `{who, second_group}`, «Для 3 из 4 (у одного несколько вариантов):»).
 */
function wide() {
  const out = load("preview_s2_matches");
  const first = out.review.find((row) => row.situation === "similar" && row.options.length === 2);
  const short = out.review.find((row) => row.view === "short");
  const extra = [];
  [["Тимур Азимов", 10], ["Дильшод Хамидов", 11]].forEach(([name, n]) => {
    const row = clone(first);
    row.row = n; row.full_name = name; row.file_line = `+998 9${n} 222 33 44 · 7 класс`;
    row.options[0].key = `student:${uuidOf(`A${n}`)}`;
    extra.push(row);
  });
  [["Севара Жураева", 12], ["Хуршид Олимов", 13]].forEach(([name, n]) => {
    const row = clone(short);
    row.row = n; row.full_name = name;
    row.second.options[0].key = `add:${uuidOf(`X${n}`)}`;
    extra.push(row);
  });
  out.review = [...out.review, ...extra].sort((a, b) => a.row - b.row);
  const similar = out.review.filter((row) => row.situation === "similar");
  const seconds = out.review.filter((row) => row.situation === "second_group");
  const one = similar.filter((row) => row.options.length === 2);
  const group = (key) => out.situations.find((x) => x.key === key);
  const map = (rows, pick) => Object.fromEntries(rows.map((row) => [String(row.row), pick(row)]));
  const sim = group("similar");
  sim.count = similar.length;
  sim.actions = [
    { label: sim.actions[0].label, scope_text: `Для ${one.length} из ${similar.length}:`, result_text: WORDS.same(one.length), answers: map(one, (row) => ({ who: row.options[0].key, second_group: null })) },
    { label: sim.actions[1].label, scope_text: `Для всех ${similar.length}:`, result_text: WORDS.fresh(similar.length), answers: map(similar, () => ({ who: "new", second_group: null })) },
  ];
  const sec = group("second_group");
  sec.count = seconds.length;
  sec.actions = [
    { label: sec.actions[0].label, scope_text: `Для всех ${seconds.length}:`, result_text: WORDS.addNone(seconds.length, seconds), answers: map(seconds, () => ({ who: null, second_group: "skip" })) },
    { label: sec.actions[1].label.replace(/\d+/, String(seconds.length)), scope_text: `Для всех ${seconds.length}:`, result_text: WORDS.addAll(seconds.length, seconds), answers: map(seconds, (row) => ({ who: null, second_group: row.second.options[0].key })) },
  ];
  out.counts = { ...out.counts, students_pending: out.review.filter((row) => row.required).length, students_total: out.counts.students_total + extra.length };
  return out;
}

/**
 * 41.2-41.3: `n` rows of the kind «Это он или новый ученик?» (the first card of the sample `s2`) and the server that counts them the way the samples `s2` -> `s7_second_pending` -> `s5_answered` show: «Это он» opens the second question
 * («Он уже ходит в … Добавить и в …?»), its answer closes the row; the situation `similar` carries «Это они» / «Новые ученики» (for all) and, while some rows with «Это он» wait for the second answer, the two actions of the second step
 * (`Для N, у кого выбрано «Это он»:`, the map keeps the `who` of each row and puts its `second_group`).  The words are the samples' (the row's `result` / `summary` / `second`), the numbers and the plural forms follow the server's `import_review_texts.py`.
 */
function secondList(n) {
  const s2 = load("preview_s2_matches"), s7 = load("preview_s7_second_pending"), s5 = load("preview_s5_answered"), s6 = load("preview_s6_default_changed");
  const tmpl = s2.review.find((row) => row.situation === "similar" && row.options.length === 2);
  const pending = s7.review.find((row) => row.row === 2), answered = s5.review.find((row) => row.row === 2), fresh = s6.review.find((row) => row.row === 3);
  // S-V5: in the sample s7 only ONE of the two rows is of the class of its card, so the server offers there only the buttons that apply to it («Для 1 из 2») and «Это они» is in s2 only: the words of the buttons are taken from both
  const words = Object.fromEntries([...s2.situations.find((one) => one.key === "similar").actions, ...s7.situations.find((one) => one.key === "similar").actions].map((a) => [a.label.replace(/\d+/, "N"), a]));
  const rows = Array.from({ length: n }, (_, i) => {
    const row = clone(tmpl);
    row.row = 2 + i; row.full_name = NAMES[i % NAMES.length]; row.file_line = `+998 90 ${100 + i} 45 67 · 7 класс`;
    row.options[0].key = `student:${uuidOf(`W${i}`)}`;
    return row;
  });
  const own = (text, row, from) => text.split(`${from.full_name} · строка\u00a0${from.row}`).join(`${row.full_name} · строка\u00a0${row.row}`);
  const state = (answers) => {
    const out = clone(s2);
    out.review = rows.map((base) => {
      const row = clone(base), mine = answers?.[String(row.row)];
      if (!mine?.who) return row;
      row.chosen = mine.who; row.chosen_by = "answer";
      if (mine.who === "new") { row.required = false; row.result = fresh.result; row.summary = own(fresh.summary, row, fresh); return row; }
      const id = row.options[0].key.replace("student:", "");
      row.second = { ...clone(pending.second), chosen: mine.second_group ?? null, options: [{ ...pending.second.options[0], key: `add:${id}` }, pending.second.options[1]] };
      row.required = !row.second.chosen;
      const from = row.second.chosen ? answered : pending;
      row.result = from.result; row.summary = own(from.summary, row, from);
      return row;
    });
    const waiting = out.review.filter((row) => row.second && !row.second.chosen);
    const map = (list, pick) => Object.fromEntries(list.map((row) => [String(row.row), pick(row)]));
    const actions = [
      { label: words["Это они"].label, scope_text: `Для всех ${n}:`, result_text: WORDS.same(n), answers: map(rows, (row) => ({ who: row.options[0].key, second_group: null })) },
      { label: words["Новые ученики"].label, scope_text: `Для всех ${n}:`, result_text: WORDS.fresh(n), answers: map(rows, () => ({ who: "new", second_group: null })) },
    ];
    if (waiting.length) {
      const k = waiting.length;
      actions.push(
        { label: words["Добавить всех N"].label.replace(/\d+/, String(k)), scope_text: `Для ${k}, у кого выбрано «Это он»:`, result_text: WORDS.addAll(k, waiting), answers: map(waiting, (row) => ({ who: row.chosen, second_group: row.second.options[0].key })) },
        { label: words["Не добавлять никого"].label, scope_text: `Для ${k}, у кого выбрано «Это он»:`, result_text: WORDS.addNone(k, waiting), answers: map(waiting, (row) => ({ who: row.chosen, second_group: "skip" })) },
      );
    }
    out.situations = [{ ...clone(s2.situations.find((one) => one.key === "similar")), count: n, actions }];
    out.counts = { ...out.counts, students_total: n, ...secondCounts(out.review, s2.counts) };
    return out;
  };
  return { rows, before: state({}), after: (decisions) => state(decisions.answers), state };
}

/**
 * S-R 56.1: the file in which a row of the second group INHERITS from a row above it (`import_review_view.py` `card`, `rt.inherited_note`): row 14 «Юсупова Мадина» (7‑Б → 8‑В) is the same person as the row 3 of the
 * sample `s2` and has the answer of that row.  The person answers row 14 «Добавить»; then the row 3 is answered «Новый ученик» (alone or with «Новые ученики» for the section): the person of row 10 is a new student,
 * nobody asks about a second group any more - the row LEAVES the list.  The server's words for what stays are made with the same functions as for the sample `s2`: the section «Уже ходят в другие группы» of 2 rows says
 * «Для всех 2:», «Добавить всех 2», «Никого из 2 не добавляем…» - every number is the number of the rows of the section.  The counters follow the rule of the samples s4-s6 (a «Новый ученик» is one more to add and one more new;
 * a second group «Добавить» one more to add, «Не добавлять» one more skipped; «Нужен ответ» = the rows that wait; a row that left is no row of the file).  NOT a sample of the real server (none has a row that leaves):
 * made by hand by those rules - the report of the pack says so.
 */
function inheritList() {
  const s2 = wide();      // 4 + 4 rows: the buttons «Для всех N» stand only over 3 rows and more (39.4)
  const before = clone(s2);
  const nb = " ";
  const short = clone(s2.review.find((row) => row.view === "short"));
  const id = uuidOf("inherit-14");
  Object.assign(short, {
    row: 14, row_key: hexOf("inherit-14", 20), full_name: "Юсупова Мадина", group: "8-В", file_line: "7‑Б → 8‑В",
    note: `Это Юсупова Мадина — по строке${nb}3 (уже в «7‑Б»). Если другой — измените строку${nb}3`,
    result: "Выберите, добавлять ли в «8‑В»",
  });
  short.second = { chosen: null, question: "Он уже ходит в «7‑Б». Добавить и в «8‑В»?", options: [{ key: `add:${id}`, label: "Добавить" }, { key: "skip", label: "Не добавлять" }] };
  before.review = [...s2.review, short].sort((a, b) => a.row - b.row);
  const sit = (key) => before.situations.find((one) => one.key === key);
  const rebuild = (out) => {
    const seconds = out.review.filter((row) => row.situation === "second_group");
    const group = out.situations.find((one) => one.key === "second_group");
    group.count = seconds.length;
    const map = (pick) => Object.fromEntries(seconds.map((row) => [String(row.row), { who: null, second_group: pick(row) }]));
    group.actions = [
      { label: "Не добавлять никого", scope_text: `Для всех ${seconds.length}:`, result_text: WORDS.addNone(seconds.length, seconds), answers: map(() => "skip") },
      { label: `Добавить всех ${seconds.length}`, scope_text: `Для всех ${seconds.length}:`, result_text: WORDS.addAll(seconds.length, seconds), answers: map((row) => row.second.options[0].key) },
    ];
  };
  rebuild(before);
  sit("second_group").note = s2.situations.find((one) => one.key === "second_group").note;
  before.counts = { ...s2.counts, students_total: s2.counts.students_total + 1, students_existing: s2.counts.students_existing + 1, students_pending: s2.counts.students_pending + 1 };
  const state = (answers) => {
    const mine = answers ?? {};
    const own = clone(mine); delete own["14"];
    const out = reflect(before, { answers: own });
    const leadNew = mine["3"]?.who === "new";
    const tenth = out.review.find((row) => row.row === 14);
    if (leadNew) out.review = out.review.filter((row) => row.row !== 14);
    else if (mine["14"]?.second_group) {
      tenth.second.chosen = mine["14"].second_group; tenth.required = false;
      tenth.result = tenth.second.chosen === "skip" ? "Не добавляем — остаётся в «7‑Б»" : "Добавим в «8‑В». Платить будет за каждую группу";
      tenth.summary = `Юсупова Мадина · строка${nb}14 — ${tenth.result}`;
    }
    rebuild(out);
    const news = out.review.filter((row) => row.chosen === "new").length;
    const seconds = out.review.filter((row) => row.second?.chosen);
    out.counts = { ...before.counts,
      students_total: before.counts.students_total - (leadNew ? 1 : 0), students_existing: before.counts.students_existing - (leadNew ? 1 : 0),
      students_new: before.counts.students_new + news, students_enrolled: before.counts.students_enrolled + news + seconds.filter((row) => row.second.chosen !== "skip").length,
      students_skipped: seconds.filter((row) => row.second.chosen === "skip").length, students_pending: out.review.filter((row) => row.required).length };
    return out;
  };
  return { before, state };
}

/**
 * S-R 56.2: the same file checked AFTER its write (every row is in its group now), made of the base the write was started with - never another file.  The rule (the samples `s1` and `s5`): a card of the file that was to be
 * added or was in the group already is «уже в этой группе» (the situation `already_here`, the words of the sample `s1`); a repeat of a row (`row:K`) stays a skipped one; a student that was to be created has a row of the file
 * that is not a card in the base (the row `K` of the repeat) - it is a card now.  The counters: «Будет добавлено» 0, «Уже в группах» = the rows of the section, «Будет пропущено» as before, «Нужен ответ» 0.
 * For the sample `s5` that is 0 / 7 / 1 (3 + 4 and the repeat), counted by hand.
 */
function writtenFile(base) {
  const s1 = load("preview_s1_repeat");
  const tmpl = s1.review[0];
  const repeats = base.review.filter((row) => (row.chosen ?? "").startsWith("row:"));
  const cards = base.review.filter((row) => !(row.chosen ?? "").startsWith("row:")).map((row) => ({ row: row.row, name: row.full_name, group: row.group, key: row.options?.[0]?.key?.startsWith("student:") ? row.options[0].key : null }));
  for (const rep of repeats) {
    const lead = Number(rep.chosen.slice(4));
    if (!cards.some((card) => card.row === lead)) cards.push({ row: lead, name: rep.full_name, group: base.students_preview?.find((one) => one.name === rep.full_name)?.group ?? rep.group, key: null });
  }
  cards.sort((a, b) => a.row - b.row);
  const n = cards.length;
  const title = s1.situations[0].title.replace(/\d+/, String(n));
  const out = clone(s1);
  out.plan_token = hexOf(`written${base.plan_token}`, 64);
  out.review = cards.map((card) => {
    const row = clone(tmpl);
    const key = card.key ?? `student:${uuidOf(`written-${card.row}`)}`;
    Object.assign(row, { row: card.row, row_key: hexOf(`written-${card.row}`, 20), full_name: card.name, group: card.group, chosen: key, situation_title: title,
      summary: `${card.name} · строка${" "}${card.row} — уже в группе, повторно не добавляем`, similar: [{ label: tmpl.similar[0].label, text: tmpl.similar[0].text.replace("7‑Б", card.group.replace("-", "‑")) }] });
    row.options = [{ ...tmpl.options[0], key }, tmpl.options[1]];
    return row;
  });
  out.situations = [{ ...clone(s1.situations[0]), count: n, title }];
  const refused = (base.skipped ?? []).filter((one) => one.kind === "refused");
  out.skipped = [...cards.map((card) => ({ ...clone(s1.skipped[0]), row: card.row, group: card.group, student: card.name })), ...refused].sort((a, b) => a.row - b.row);
  out.issues = clone(base.issues ?? []);
  out.counts = { ...base.counts, students_enrolled: 0, students_new: 0, students_pending: 0, students_existing: n, students_unchanged: n, students_skipped: refused.length, students_total: base.counts.students_total };
  return out;
}

/** The sample `s2` with the long names of the real life (a student of 40+ signs, a group of 40+, a phone in the line of the file). */
function longNames() {
  const out = load("preview_s2_matches");
  const LONG_NAME = "Абдурахмонов-Каримходжаев Шахзод Мухаммадали угли";
  const LONG_GROUP = "Подготовка к международным экзаменам по математике, углублённый курс, поток 11-Б";
  out.review[0].full_name = LONG_NAME;
  out.review[0].group = LONG_GROUP;
  out.review[0].file_line = "+998 90 123 45 67 / +998 71 200 30 40 · 7 класс";
  out.review[1].full_name = "Мирзаахмедова Дильноза Азизжоновна";
  out.review[2].full_name = LONG_NAME;
  out.review[2].file_line = `${LONG_GROUP} → Английский язык для школьников, начальный уровень, группа вечерняя`;
  return out;
}

/**
 * 51.7: a list of `n` rows of comparison (every row is a card): the row of the sample `s2` repeated with its own name, ids and `row_key`; the first `answeredFirst` rows need no answer (the default of the server is chosen),
 * the others wait.  The server answers the recounts by `reflect` (the sample words for the answer given).
 */
function cardsList(n, { answeredFirst = 0 } = {}) {
  const s2 = load("preview_s2_matches");
  const tmpl = s2.review.find((row) => row.row === 2);
  const rows = Array.from({ length: n }, (_, i) => {
    const row = clone(tmpl);
    row.row = 2 + i;
    row.full_name = `${NAMES[i % NAMES.length]} ${i + 1}`;
    row.options = [{ ...tmpl.options[0], key: `student:${uuidOf(`C${i}`)}` }, tmpl.options[1]];
    row.row_key = `card-${i}`;
    if (i < answeredFirst) { row.chosen = row.options[0].key; row.chosen_by = "default"; row.required = false; }
    return row;
  });
  const out = clone(s2);
  out.review = rows;
  out.situations = [{ ...clone(s2.situations.find((one) => one.key === "similar")), count: n, actions: [] }];
  out.counts = { ...out.counts, students_total: n, students_pending: n - answeredFirst, students_existing: n, students_unchanged: 0, students_enrolled: 0, students_new: 0 };
  return out;
}

/** The generated lists give the ready maps their keys (62.3) - as the samples do (`load`). */
const keyed = {
  wide: () => withKeys(wide()),
  cardsList: (...args) => withKeys(cardsList(...args)),
  shortList: (n) => { const one = shortList(n); return { ...one, before: withKeys(one.before), after: (decisions) => withKeys(one.after(decisions)) }; },
  secondList: (n) => { const one = secondList(n); return { ...one, before: withKeys(one.before), after: (decisions) => withKeys(one.after(decisions)), state: (answers) => withKeys(one.state(answers)) }; },
  inheritList: () => { const one = inheritList(); return { ...one, before: withKeys(one.before), state: (answers) => withKeys(one.state(answers)) }; },
};
/** The answers of a request without the keys: the legacy checks of «what was answered»; the keys are judged by the stand itself (`judge`) at EVERY request and by the tests of S-W. */
const plainAnswers = (answers) => Object.fromEntries(Object.entries(answers ?? {}).map(([row, answer]) => { const { key, ...rest } = answer; return [row, rest]; }));
module.exports = { plainAnswers, intermediatePlan, changedRefusal, withKeys, judge, writtenFile, FUSE_BUSY, POOL_BUSY_WRITE, writeStand, exact, WORDS, PLACEHOLDER_WORDS, uuidOf, load, read, clone, reflect, align, formField, decisionsOf, counted, server, longNames, NAMES, ...keyed };
