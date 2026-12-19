// READY-1 ALGO-80 46.2 (LESSONS 262 п.3): the STAND of the import screen speaks only with the words and numbers of the server.  Every caption, label and result text of every list the stand makes
// (the lists of the samples, `wide`, `shortList`, `secondList` before and after answers, `reflect` of an answer) must be one of the forms of the server's `src/auth/import_review_texts.py` (head 75f2a1f, the functions
// named below) with the right plural form; the counters of a state follow the answers (the samples s2 -> s4 -> s5: a consent is one more «Будет добавлено»).  No browser: the stand is read as data.
const assert = require("node:assert/strict");
const test = require("node:test");
const Q = require("./helpers/import-matches-fake.cjs");
const { plain } = require("./helpers/server-words.cjs");

// the accusative after a number, `_acc` of the server: 1 ученика / 2 учеников, 21 ученика, 11 учеников
const acc = (n, one, many) => (n % 10 === 1 && n % 100 !== 11 ? one : many);
/** The forms of the server (`import_review_texts.py`): the function that builds each one is named; a form is a function of the text that gives the number it carries or null. */
const SCOPE = [
  [/^Для всех (\d+):$/, "scope_all"],
  [/^Для (\d+) из (\d+):$/, "scope_some"],
  [/^Для (\d+), у кого выбрано «Это он»:$/, "scope_chosen"],
];
const RESULT = [
  ["result_same_students", /^Это ученик центра — новую карточку не создаём$/, null],
  ["result_same_students", /^Это ученики центра \((\d+)\) — новые карточки не создаём$/, () => true],
  ["result_same_rows", /^Считаем эту строку повтором строки выше$/, null],
  ["result_same_rows", /^Считаем эти (\d+) (строка|строки|строк) повторами строк выше$/, () => true],
  ["result_new_students", /^Добавим (\d+) (нового ученика|новых учеников)$/, (n, w) => w === acc(n, "нового ученика", "новых учеников")],
  ["result_add_all", /^Добавим (\d+) (ученика|учеников) и в (группы из файла|«[^»]+»)\. Оплата — за каждую группу отдельно$/, (n, w) => w === acc(n, "ученика", "учеников")],
  ["result_add_none", /^Никого из (\d+) не добавляем в (группы из файла|«[^»]+»)$/, () => true],
];
// REL-5: `_file_groups` + `gname` of the server: one group in all the rows of the action - it is named (the hyphen never breaks; the spaces too in a name up to 12 signs); several - «группы из файла»
const gname = (name) => { const out = name.replaceAll("-", "\u2011"); return name.length <= 12 ? out.replaceAll(" ", "\u00a0") : out; };
const fileGroups = (rows) => { const names = [...new Set(rows.map((row) => gname(row.group)))].sort(); return names.length === 1 ? `«${names[0]}»` : "группы из файла"; };
const LABEL = [/^Это они$/, /^Это одни и те же$/, /^Новые ученики$/, /^Добавить всех (\d+)$/, /^Не добавлять никого$/];

/** S-R 56.1 / 56.2 (LESSONS 262): every number in the words of a state is the number of the rows of that state: the situation's count, the number in its title, the caption of each action, the counters of the tiles. */
function shape(name, state) {
  for (const sit of state.situations ?? []) {
    const rows = state.review.filter((row) => row.situation === sit.key);
    assert.equal(sit.count, rows.length, `${name}: the count of «${sit.key}» is the number of its rows`);
    const inTitle = /(\d+)/.exec(sit.title);
    if (sit.key === "already_here") assert.equal(Number(inTitle[1]), rows.length, `${name}: «${sit.title}»`);
    for (const row of rows) assert.equal(row.situation_title, sit.title, `${name}: row ${row.row} carries the title of its section`);
    for (const a of sit.actions) {
      const caption = /^Для (?:всех )?(\d+)(?: из (\d+))?/.exec(a.scope_text);
      assert.ok(Number(caption[2] ?? caption[1]) <= Math.max(rows.length, 0) || /у кого выбрано/.test(a.scope_text), `${name}: «${a.scope_text}» is not more than the rows of the section`);
      if (sit.key === "second_group") assert.equal(Number(caption[1]), rows.length, `${name}: the buttons of the second group cover all its rows`);
      for (const text of [a.result_text, a.label]) for (const m of plain(text).replace(/«[^»]*»/g, "").matchAll(/\b(\d+)\b/g)) assert.ok(Number(m[1]) <= Object.keys(a.answers).length, `${name}: «${text}»`);
    }
  }
  const c = state.counts;
  assert.equal(c.students_pending, state.review.filter((row) => row.required).length, `${name}: «Нужен ответ» is the rows that wait`);
  if (name.startsWith("written")) {
    const already = state.review.filter((row) => row.situation === "already_here").length;
    assert.deepEqual([c.students_enrolled, c.students_unchanged, c.students_skipped], [0, already, state.skipped.filter((one) => one.kind === "refused").length], `${name}: the tiles of a written file`);
    assert.equal(state.review.length, already, `${name}: every card of the written file is «уже в группе»`);
  }
}

/** The words of every action of a state; a text that is not a form of the server is reported with the state's name. */
function misfits(name, state) {
  const bad = [];
  for (const sit of state.situations ?? []) {
    for (const a of sit.actions ?? []) {
      const scope = SCOPE.map(([re]) => re.exec(plain(a.scope_text))).find(Boolean);
      if (!scope) bad.push(`${name}: scope «${a.scope_text}»`);
      else if (/из/.test(plain(a.scope_text)) && Number(scope[1]) >= Number(scope[2])) bad.push(`${name}: «${a.scope_text}» - the server says «Для всех N:» when k = n (scope_some)`);
      const found = RESULT.find(([, re, ok]) => { const m = re.exec(plain(a.result_text)); return m && (!ok || ok(Number(m[1]), m[2])); });
      if (!found) bad.push(`${name}: result «${a.result_text}»`);
      else if (["result_add_all", "result_add_none"].includes(found[0])) {
        // strict: the group named is exactly the one of the rows the action covers (or the general words when they differ)
        const rows = Object.keys(a.answers).map((key) => state.review.find((row) => String(row.row) === key));
        if (rows.some((row) => !row)) bad.push(`${name}: «${a.result_text}» covers a row that is not in the list`);
        else if (!a.result_text.includes(` и в ${fileGroups(rows)}`) && !a.result_text.endsWith(` не добавляем в ${fileGroups(rows)}`)) bad.push(`${name}: «${a.result_text}» names not the group of its rows (${fileGroups(rows)})`);
      }
      if (!LABEL.some((re) => re.test(plain(a.label)))) bad.push(`${name}: label «${a.label}»`);
      const k = /^Добавить всех (\d+)$/.exec(plain(a.label));
      if (k) assert.equal(Number(k[1]), Object.keys(a.answers).length, `${name}: «${a.label}» covers as many rows as it says`);
      // the number of the caption is the number of the rows the map covers
      const first = /^Для (?:всех )?(\d+)/.exec(a.scope_text);
      assert.equal(Number(first[1]), Object.keys(a.answers).length, `${name}: «${a.scope_text}» covers as many rows as it says`);
    }
  }
  return bad;
}

test("46.2 every caption, label and result of the stand's lists is a form of the server's words (with the plural form of its `_acc`)", () => {
  const second = Q.secondList(4);
  const same = second.state({}).situations[0].actions[0];
  const addAll = second.state(same.answers).situations[0].actions[2];
  const wide = Q.wide();
  const some = wide.situations.find((one) => one.key === "similar").actions.find((a) => a.label === "Это они");
  const inherit = Q.inheritList();
  const answered14 = { 14: { who: null, second_group: inherit.before.review.find((r) => r.row === 14).second.options[0].key } };
  const allNew = Object.fromEntries(inherit.before.review.filter((r) => r.situation === "similar").map((r) => [String(r.row), { who: "new", second_group: null }]));
  const states = {
    "s1": Q.load("preview_s1_repeat"), "s2": Q.load("preview_s2_matches"), "s3": Q.load("preview_s3_group_a"), "s4": Q.load("preview_s4_second_all"), "s5": Q.load("preview_s5_answered"),
    "s6": Q.load("preview_s6_default_changed"), "s7": Q.load("preview_s7_second_pending"), "s9": Q.load("preview_s9_lesson"),
    "wide": wide, "wide after «Это они»": Q.reflect(wide, { answers: some.answers }),
    "short 18": Q.shortList(18).before, "short 18 answered": Q.shortList(18).after({ answers: { 21: { who: null, second_group: "skip" } } }),
    "second 4": second.before, "second 4 after «Это они»": second.state(same.answers), "second 4 after «Добавить всех»": second.state(addAll.answers),
    "second 21": Q.secondList(21).before, "second 11": Q.secondList(11).before,
    "inherit 14": inherit.before, "inherit 14 answered": inherit.state(answered14), "inherit 14 left": inherit.state({ ...answered14, ...allNew }),
    "written s5": Q.writtenFile(Q.load("preview_s5_answered")),
  };
  for (const [name, state] of Object.entries(states)) shape(name, state);
  const bad = Object.entries(states).flatMap(([name, state]) => misfits(name, state));
  assert.deepEqual(bad, [], "the stand says what the server does not");
});

test("46.2 the old long caption «(у одного несколько вариантов)» is gone from the stand (the server says «Для 3 из 4:»)", () => {
  const wide = Q.wide();
  assert.deepEqual(wide.situations.find((one) => one.key === "similar").actions.map((a) => a.scope_text), ["Для 3 из 4:", "Для всех 4:"]);
  assert.doesNotMatch(JSON.stringify(wide), /у одного несколько вариантов/);
});

test("46.1 / 46.2 the stand gives the second step after «Это они» on the mixed list (3 rows of comparison): «Добавить всех 3» and «Не добавлять никого» under «Для 3, у кого выбрано «Это он»:», each map keeps the `who` of its row", () => {
  const wide = Q.wide();
  const some = wide.situations.find((one) => one.key === "similar").actions.find((a) => a.label === "Это они");
  assert.equal(Object.keys(some.answers).length, 3);
  const after = Q.reflect(wide, { answers: some.answers });
  const actions = after.situations.find((one) => one.key === "similar").actions;
  const [all, none] = actions.slice(-2);
  assert.deepEqual([all.label, none.label, all.scope_text, none.scope_text], ["Добавить всех 3", "Не добавлять никого", "Для 3, у кого выбрано «Это он»:", "Для 3, у кого выбрано «Это он»:"]);
  assert.deepEqual(Object.keys(all.answers).sort(), Object.keys(some.answers).sort());
  for (const [row, answer] of Object.entries(all.answers)) {
    assert.equal(answer.who, some.answers[row].who, `row ${row}: the consent is tied to the student of the row`);
    assert.match(answer.second_group, /^add:/);
    assert.equal(none.answers[row].second_group, "skip");
  }
  // before the answer the stand offers none of them (nobody has said «Это он»)
  assert.equal(wide.situations.find((one) => one.key === "similar").actions.some((a) => /у кого выбрано/.test(a.scope_text)), false);
});

test("46.2 the counters follow the consents: «Будет добавлено» grows by the number of consents, «Будет пропущено» by the refusals, «Нужен ответ» falls to the rows that wait", () => {
  const list = Q.secondList(4);
  const base = list.state({}).counts;
  const same = list.state({}).situations[0].actions[0];
  const afterSame = list.state(same.answers).counts;
  assert.equal(afterSame.students_enrolled, base.students_enrolled, "«Это они» alone adds nobody: the second question waits");
  const addAll = list.state(same.answers).situations[0].actions[2];
  const added = list.state(addAll.answers).counts;
  assert.equal(added.students_enrolled, base.students_enrolled + 4, "four consents - four more to add");
  assert.equal(added.students_pending, 0);
  const none = list.state(same.answers).situations[0].actions[3];
  const skipped = list.state(none.answers).counts;
  assert.equal(skipped.students_skipped, base.students_skipped + 4);
  assert.equal(skipped.students_enrolled, base.students_enrolled);
  // the pair of REAL samples: s2 -> s5 (three consents: rows 2, 4, 5 add) moves the tile the same way
  const [s2, s5] = [Q.load("preview_s2_matches"), Q.load("preview_s5_answered")];
  assert.equal(s5.counts.students_enrolled - s2.counts.students_enrolled, s5.review.filter((r) => r.second?.chosen && r.second.chosen !== "skip").length, "the sample itself: one more to add per consent");
});

test("55.8 the 503 of the stand are the words of the server (`auth-service-rp` src/core/overload.py @019e40e: BUSY_CODE :38, BUSY_TEXT :39, BUSY_WRITE_TEXT :40, Retry-After 2 :36): the fuse says «nothing written», the pool says «may have been saved» with the same code", () => {
  assert.deepEqual(Q.FUSE_BUSY, { status: 503, headers: { "Retry-After": "2" }, json: { detail: "Сервер занят, повторите через несколько секунд", code: "server_busy", nothing_written: true } });
  assert.equal(Q.POOL_BUSY_WRITE.json.code, "server_busy");
  assert.equal(Q.POOL_BUSY_WRITE.json.detail, "Сервер занят. Действие могло сохраниться — обновите страницу и проверьте, прежде чем повторять");
  assert.notEqual(Q.FUSE_BUSY.json.detail, Q.POOL_BUSY_WRITE.json.detail, "the sentences differ");
  // S-Y 56.5: the screen tells the two apart by the FIELD `nothing_written` of the body of the fuse, not by the sentence (the code is the same)
  assert.equal(Q.FUSE_BUSY.json.nothing_written, true);
  assert.equal("nothing_written" in Q.POOL_BUSY_WRITE.json, false, "the pool says nothing about «nothing written»");
});

test("55.1 the stand of a long write: while it is on a preview carries `import_running: true` over the plan of before the write; after its end the file is «уже в группе» (nothing to add); a second write during it is the 409 of the server", () => {
  const stand = Q.writeStand(Q.load("preview_s5_answered"));
  const preview = { path: "/auth/org/import/preview", method: "POST", raw: "" };
  assert.notEqual(stand.answer(preview).json.import_running, true);
  stand.start();
  const running = stand.answer(preview).json;
  assert.equal(running.import_running, true);
  assert.ok(running.counts.students_enrolled > 0, "the plan of before the write: the rows are not written yet");
  const second = stand.answer({ path: "/auth/org/import/commit", method: "POST", raw: "" });
  assert.equal(second.status, 409);
  assert.equal(second.json.detail.code, "IMPORT_IN_PROGRESS");
  stand.finish();
  const done = stand.answer(preview).json;
  assert.notEqual(done.import_running, true);
  assert.equal(done.counts.students_enrolled, 0, "after the write: «уже в группе»");
});

test("56.2 the file after its write is made of the SAME file as before it: the sample s5 (4 to add, 3 in the groups, 1 skipped) -> 0 / 7 / 1, the rows of the section are those of the file, the repeat stays the skipped one", () => {
  const before = Q.load("preview_s5_answered");
  const after = Q.writtenFile(before);
  assert.deepEqual([before.counts.students_enrolled, before.counts.students_unchanged, before.counts.students_skipped], [4, 3, 1]);
  assert.deepEqual([after.counts.students_enrolled, after.counts.students_unchanged, after.counts.students_skipped], [0, 7, 1], "counted by hand: 3 + the 4 written, the repeat");
  assert.deepEqual(after.review.map((r) => r.row), [2, 3, 4, 5, 6, 8, 9], "the cards of the file; row 7 is the repeat of row 6, not a card");
  assert.equal(after.situations[0].title, "Уже в этой группе: 7 — повторно не добавляем");
  assert.equal(after.counts.students_total, before.counts.students_total, "one file");
  assert.notEqual(after.plan_token, before.plan_token, "the plan of a written file is another plan");
  assert.deepEqual(after.skipped.filter((one) => one.kind === "refused").map((one) => one.row), [7]);
});

test("56.1 the stand of the leaving row: the section of 5 rows says 5, after the leading rows are new the section of 4 says 4 everywhere; the row of the second group is gone from `review` and from every map", () => {
  const inherit = Q.inheritList();
  const section = (state) => state.situations.find((one) => one.key === "second_group");
  assert.equal(section(inherit.before).count, 5);
  assert.deepEqual(section(inherit.before).actions.map((a) => [a.scope_text, a.label]), [["Для всех 5:", "Не добавлять никого"], ["Для всех 5:", "Добавить всех 5"]]);
  const answers = { 14: { who: null, second_group: inherit.before.review.find((r) => r.row === 14).second.options[0].key }, 3: { who: "new", second_group: null } };
  const left = inherit.state(answers);
  assert.equal(left.review.some((r) => r.row === 14), false);
  assert.deepEqual(section(left).actions.map((a) => [a.scope_text, a.label, a.result_text]), [["Для всех 4:", "Не добавлять никого", "Никого из 4 не добавляем в «7‑Б»"], ["Для всех 4:", "Добавить всех 4", "Добавим 4 учеников и в «7‑Б». Оплата — за каждую группу отдельно"]]);
  for (const a of section(left).actions) assert.equal(Object.keys(a.answers).includes("14"), false);
  assert.equal(left.counts.students_total, inherit.before.counts.students_total - 1, "a row that left is no row of the file");
});

test("REL-5 the words of the stand for the group: one group in all the rows - it is named with the non-breaking hyphen (short name: no break in spaces too); several groups - «группы из файла»", () => {
  const rows = (...groups) => groups.map((group) => ({ group }));
  assert.equal(Q.WORDS.addAll(30, rows("Группа Б", "Группа Б")), "Добавим 30 учеников и в «Группа\u00a0Б». Оплата — за каждую группу отдельно");
  assert.equal(Q.WORDS.addNone(30, rows("Группа Б")), "Никого из 30 не добавляем в «Группа\u00a0Б»");
  assert.equal(Q.WORDS.addAll(2, rows("7-Б")), "Добавим 2 учеников и в «7\u2011Б». Оплата — за каждую группу отдельно");
  assert.equal(Q.WORDS.addNone(21, rows("IELTS Intensive 7.0")), "Никого из 21 не добавляем в «IELTS Intensive 7.0»");
  assert.equal(Q.WORDS.addAll(3, rows("7-Б", "8-В", "7-Б")), "Добавим 3 учеников и в группы из файла. Оплата — за каждую группу отдельно");
  assert.equal(Q.WORDS.addNone(3, rows("7-Б", "8-В")), "Никого из 3 не добавляем в группы из файла");
});
