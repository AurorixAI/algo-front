// READY-1 ALGO-80 step 5: the server of the window of the import, played by the test.  Every text and every counter it answers is a sample of the SERVER (tests/fixtures/logB/c3v_*.json, copied from
// auth-service-rp tests/fixtures/logicb): the fake writes NO text of its own.  What a test decides is WHICH sample the server answers with after the person's answers: `after(decisions, base)` returns that
// sample (or null: the base again).  The generated lists (`shortList`, `longNames`) are made of the rows of the samples: the same words, other names and numbers.
const fs = require("node:fs");
const path = require("node:path");

const FIX = path.join(__dirname, "..", "fixtures", "logB");
const read = (file) => JSON.parse(fs.readFileSync(path.join(FIX, `${file}.json`), "utf8"));
/** A preview / commit sample of the contract: `load("preview_s2_matches")` = c3v_preview_s2_matches.json. */
const load = (name) => read(`c3v_${name}`);
const clone = (value) => JSON.parse(JSON.stringify(value));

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
 * The base as a server that took the answers gives it back: the rows answered show their choice (`chosen`, `chosen_by`, `second.chosen`); a short row with its choice, and a row with a choice and no second step,
 * need no more answer.  The words, the options and the counters are the base's: a test that needs the next state of the plan (a second step opens, the groups change) names the sample in `after`.
 */
function reflect(base, decisions) {
  const out = clone(base);
  for (const row of out.review ?? []) {
    const mine = decisions?.answers?.[String(row.row)];
    if (!mine) continue;
    if (mine.who) { row.chosen = mine.who; row.chosen_by = "answer"; }
    if (mine.second_group && row.second) row.second.chosen = mine.second_group;
    row.required = row.view === "short" ? !row.second?.chosen : !(row.chosen && (!row.second || row.second.chosen));
  }
  return out;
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
  return JSON.parse(text);
}

/** What the server answers to the preview with `decisions`: the sample `after` returns (with the ids of the base), else the base with the answers reflected. */
const counted = (base, decisions, after) => {
  const got = decisions && after ? after(decisions, base) : null;
  return got ? align(clone(got), base) : reflect(base, decisions);
};

/** `answer(request)` for `openPage`; `commit(decisions, request, state)` answers the write (default: the server writes and says `ok`). */
function server(base, { after, commit } = {}) {
  return (request) => {
    if (request.path === "/auth/org/import/preview") return { json: counted(base, decisionsOf(request), after) };
    if (request.path === "/auth/org/import/commit") {
      const decisions = decisionsOf(request);
      const state = counted(base, decisions, after);
      if (commit) return commit(decisions, request, state);
      return { json: { ...state, ok: true, credentials: [], created_groups: [], issues: [] } };
    }
    return null;
  };
}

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
    row.second.options = [{ key: `add:STUDENT_S${i}`, label: tmpl.second.options[0].label }, tmpl.second.options[1]];
    return row;
  });
  const map = (pick) => Object.fromEntries(rows.map((row) => [String(row.row), { who: null, second_group: pick(row) }]));
  const relabel = (text) => text.replace(/\d+/, String(n));
  const before = clone(s2);
  before.review = rows;
  before.situations = [{ ...clone(second), count: n, actions: [
    { label: second.actions[0].label, scope_text: relabel(second.actions[0].scope_text), answers: map(() => "skip") },
    { label: relabel(second.actions[1].label), scope_text: relabel(second.actions[1].scope_text), answers: map((row) => row.second.options[0].key) },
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

module.exports = { load, read, clone, reflect, align, formField, decisionsOf, counted, server, shortList, longNames, NAMES };
