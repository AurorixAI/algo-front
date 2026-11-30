// LESSON-TAILS Э8: the head of a column of the journal of a group - at most TWO chips by the weight (the action → the state → the kind → who held it → the other exceptions of the pay → «исправлен» → «задним числом»),
// the usual money of an extra lesson («входит в зарплату») is not a chip of the head.  The server's own answer (journal_admin_no_money / journal_teacher), cut to SEVEN columns, the extra lesson of 14.11 led by a substitute.
// 1280 / 1024 / 375: no more than two chips, no chip wraps into two lines, nothing leaves its box.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup, ADMIN } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { answer, WORLD_DAY, WORLD_TEACHER_ID, plain } = require("./helpers/lesson-rules-answers.cjs");

const ctx = setup(test);
const noise = (errors) => errors.filter((text) => !/404|Failed to load resource|409|422|500/.test(text));
const STUDENTS = answer("dry_run_confirm_centre").added.lines.map((d, index) => {
  const [last, first] = d.name.split(" ");
  return { id: d.studentId, first_name: first, last_name: last, full_name: d.name, class_level: 7, status: "active", display_id: `AL7-00${index + 1}`, student_phone: null, joined_at: "2026-09-01", last_theta: null, last_level: null };
});

/** The real answer cut to the lessons of `keys` (by date): every map of the answer keeps its own entries of these lessons. */
function cut(journal, dates) {
  const keep = (map) => (map ? Object.fromEntries(Object.entries(map).filter(([key]) => dates.some((date) => key.startsWith(`${date}_`)))) : map);
  const out = { ...journal, lessons: journal.lessons.filter((l) => dates.includes(l.date)) };
  for (const field of ["records", "statuses", "cancellationReasons", "cancellationKinds", "rosterStudentIds", "versions", "lessonTeachers", "backdated", "corrections", "substitutionRequests", "excuses"]) if (field in journal) out[field] = keep(journal[field]);
  return out;
}
const DATES = ["2026-11-04", "2026-11-09", "2026-11-14", "2026-11-16", "2026-11-17", "2026-11-18", "2026-11-23"];
const extraKeyOf = (journal, date) => { const lesson = journal.lessons.find((l) => l.date === date); return `${lesson.date}_${lesson.id}`; };

/** `backdated`: the extra lesson of 14.11 is also «оформлен задним числом» (the real answer has it); without it - the situation of the snapshot M23P. */
function sevenColumns(base, { backdated = false } = {}) {
  const journal = cut(base, DATES);
  const key = extraKeyOf(journal, "2026-11-14");
  if (!backdated) delete journal.backdated[key];
  const regular = journal.lessonTeachers[extraKeyOf(journal, "2026-11-09")];
  journal.lessonTeachers[key] = { ...regular, isSubstitution: true, teacherId: "11111111-1111-4111-8111-111111111111", teacherName: "Валиев Р." };
  return { journal, key };
}
const serve = (journal) => (request) => (/\/attendance$/.test(request.path) ? { json: journal } : null);

async function open(journal, width, who, adminMode) {
  const run = await openPage(ctx.browser, "lesson-rules.entry.tsx", serve(journal), { width, height: width === 375 ? 800 : 900, today: WORLD_DAY });
  await run.page.evaluate(([user, props]) => window.mount("journal", user, props), [who, { groupId: journal.groupId, students: STUDENTS, adminMode }]);
  await run.page.waitForSelector(`th[data-lesson-key="${journal.lessons[0].date}_${journal.lessons[0].id}"]`);
  return run;
}
/** The chips of the head of a column: the marks (span.ring-1), the teacher (violet), «исправлен» / «задним числом» (hints with a border), and apart «ещё N». */
const headFacts = (page, key) => page.evaluate((lessonKey) => {
  const th = document.querySelector(`th[data-lesson-key="${lessonKey}"]`);
  const text = (el) => el.textContent.replace(/\s+/g, " ").trim();
  const marks = [...th.querySelectorAll("span.ring-1")].map(text);
  const teacher = [...th.querySelectorAll("div.bg-violet-50")].map(text);
  const hints = [...th.querySelectorAll('[class*="border-amber-200"], [class*="border-sky-200"]')].map(text);
  const more = th.querySelector('[data-testid="journal-more-chips"]');
  const all = [...th.querySelectorAll("span.ring-1, div.bg-violet-50, [class*='border-amber-200'], [class*='border-sky-200'], [data-testid='journal-more-chips'] > *")];
  const wrapped = all.filter((el) => el.getBoundingClientRect().height >= 28).map(text);   // a chip is one line of 10 px text: ~20 px; two lines are 30 px and more
  return { chips: [...marks, ...teacher, ...hints], more: more ? text(more) : null, wrapped, width: Math.round(th.getBoundingClientRect().width), text: text(th) };
}, key);

for (const width of [1280, 1024, 375]) {
  test(`Э8 (${width}): the journal with SEVEN columns: no head has more than two chips, no chip is in two lines; the extra lesson of a substitute is «Дополнительный» + «Замена: …» without «ещё 1» (the real answer of the administrator without the right)`, async () => {
    const { journal, key } = sevenColumns(answer("journal_admin_no_money"));
    assert.equal(journal.lessons.length, 7);
    const extra = journal.lessons.find((l) => `${l.date}_${l.id}` === key);
    assert.deepEqual([extra.purposeLabel, extra.money, extra.moneyLabel], ["Дополнительный", "paid", "входит в зарплату"], "the situation of the snapshot M23P: kind + money in the salary + a substitute");
    const { page, errors } = await open(journal, width, ADMIN, true);
    const facts = {};
    for (const lesson of journal.lessons) {
      const k = `${lesson.date}_${lesson.id}`;
      facts[k] = await headFacts(page, k);
      assert.ok(facts[k].chips.length <= 2, `${k}: at most two chips, got ${JSON.stringify(facts[k].chips)}`);
      assert.deepEqual(facts[k].wrapped, [], `${k}: no chip is broken into two lines`);
    }
    assert.deepEqual(facts[key].chips.sort(), ["Замена: Валиев Р.", "Дополнительный"].sort(), "the kind and who held it");
    assert.equal(facts[key].more, null, "no «ещё 1»");
    assert.ok(!/входит в зарплату/.test(facts[key].text), "the usual money is not in the head");
    // the exception of the pay stays: 17.11 is an extra lesson that is NOT in the salary
    const other = facts[extraKeyOf(journal, "2026-11-17")];
    assert.deepEqual(other.chips.sort(), ["Дополнительный", "не входит в зарплату"].sort(), "the exception of the pay is a chip of the head");
    const probe = await page.evaluate(layoutProbe, "body");
    assert.equal(probe.scroll > 0, false, "the table scrolls inside its own box, the page does not");
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

test("Э8: the same extra lesson that is ALSO «оформлен задним числом»: the kind and who held it stay in the head, the date goes behind «ещё 1» (one hint, with its words)", async () => {
  const { journal, key } = sevenColumns(answer("journal_admin_no_money"), { backdated: true });
  const { page } = await open(journal, 1280, ADMIN, true);
  const facts = await headFacts(page, key);
  assert.deepEqual(facts.chips.sort(), ["Замена: Валиев Р.", "Дополнительный"].sort());
  assert.match(facts.more, /^ещё 1/);
  assert.match(facts.more, /Оформлен задним числом/, "the hint carries the words of what did not fit");
  assert.ok(!/входит в зарплату/.test(facts.text));
  await page.close();
});

test("Э8: the teacher of the group has no «включён в зарплату» of the extra lesson in the head of the column (the real answer journal_teacher)", async () => {
  const base = answer("journal_teacher");
  const paid = base.lessons.find((l) => l.money === "paid");
  assert.equal(paid.moneyLabel, "включён в зарплату");
  const journal = cut(base, DATES);
  const { page } = await open(journal, 1280, { id: WORLD_TEACHER_ID, role: "teacher", org_role: "teacher" }, false);
  const key = extraKeyOf(journal, "2026-11-14");
  const facts = await headFacts(page, key);
  assert.ok(!/включён в зарплату|входит в зарплату/.test(facts.text), facts.text);
  assert.ok(facts.chips.includes("Дополнительный"));
  await page.close();
});

// ── ЭФ4 / ЭФ8: the money outweighs the kind and who held it; ONE order of lines in the head of every column ──
test("ЭФ4: «Дополнительный» + «Замена» + «не входит в зарплату»: the money and the kind are seen, «Замена: …» is behind «ещё 1» (the hint names it)", async () => {
  const { journal, key } = sevenColumns(answer("journal_admin_no_money"));
  const extra = journal.lessons.find((l) => `${l.date}_${l.id}` === key);
  extra.money = "none"; extra.moneyLabel = "не входит в зарплату";
  const { page } = await open(journal, 1280, ADMIN, true);
  const facts = await headFacts(page, key);
  assert.deepEqual(facts.chips, ["не входит в зарплату", "Дополнительный"], "the money first, then the kind");
  assert.match(facts.more, /^ещё 1/);
  assert.match(facts.more, /Замена: Валиев Р\./, "the hint carries the words of what did not fit");
  await page.close();
});

for (const width of [1280, 375]) {
  test(`ЭФ8 (${width}): every head has ONE order of lines - the date, the time, the STATE of the lesson, then the chips by their weight (the marks, who held it, «исправлен», «задним числом»), «ещё N` + "»", async () => {
    const { journal, key } = sevenColumns(answer("journal_admin_no_money"), { backdated: true });
    const extra = journal.lessons.find((l) => `${l.date}_${l.id}` === key);
    extra.money = "none"; extra.moneyLabel = "не входит в зарплату";
    const { page } = await open(journal, width, ADMIN, true);
    const order = await page.evaluate((lessonKey) => {
      const th = document.querySelector(`th[data-lesson-key="${lessonKey}"]`);
      const top = (el) => Math.round(el.getBoundingClientRect().top) * 10000 + Math.round(el.getBoundingClientRect().left);   // the line first, then the place in the line (two chips may share a line)
      const at = (needle) => { const el = [...th.querySelectorAll("div, span")].filter((n) => n.children.length === 0 && n.textContent.trim().startsWith(needle) && (needle === "ещё" || !n.closest('[data-testid="journal-more-chips"]'))).pop(); return el ? top(el) : null; };
      return { date: top(th.querySelector(".font-bold")), state: at("Завершён"), money: at("не входит в зарплату"), kind: at("Дополнительный"), teacher: at("Замена: Валиев"), backdated: at("Оформлен задним числом"), more: at("ещё") };
    }, key);
    // the state stands under the date and the time and ABOVE every chip, in every column
    assert.ok(order.date < order.state && order.state < order.money, JSON.stringify(order));
    assert.ok(order.money < order.kind, "the marks in the order the plan chose (money, kind)");
    assert.equal(order.teacher, null, "«Замена» did not fit - it is behind «ещё»");
    assert.ok(order.more === null || order.kind < order.more);
    // the same on every other column: the state is above the first chip of the column
    const all = await page.evaluate(() => [...document.querySelectorAll("th[data-lesson-key]")].map((th) => {
      const state = [...th.querySelectorAll("div")].find((n) => /^(Завершён|Не отмечен|Не состоялся|Не завершён|Идёт урок|Отмена ждёт подтверждения|Запланирован)/.test(n.textContent.trim()) && n.children.length === 0);
      const chip = th.querySelector("span.ring-1, div.bg-violet-50");
      return [th.dataset.lessonKey, state ? Math.round(state.getBoundingClientRect().top) : null, chip ? Math.round(chip.getBoundingClientRect().top) : null];
    }));
    for (const [k, state, chip] of all) assert.ok(state !== null && (chip === null || state < chip), `${k}: the state ${state} is above the first chip ${chip}`);
    await page.close();
  });
}

// ── ЭФ9: the pinned column «Ученик» covers what scrolls under it ──
for (const width of [1280, 375]) {
  test(`ЭФ9 (${width}): scrolled sideways, the pinned cell of «Ученик» (head and rows) is on top and opaque: at every point of it the topmost element is the cell itself, never the text of a column`, async () => {
    const { journal } = sevenColumns(answer("journal_admin_no_money"), { backdated: true });
    const { page } = await open(journal, width, ADMIN, true);
    const result = await page.evaluate(async () => {
      const box = document.querySelector("th[data-lesson-key]").closest(".overflow-x-auto");
      const cells = [document.querySelector("thead th"), document.querySelector("tbody td")];
      const bad = [];
      const colours = cells.map((cell) => getComputedStyle(cell).backgroundColor);
      for (const left of [0, 40, 120, 260, 400, 9999]) {
        box.scrollLeft = left;
        await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
        for (const cell of cells) {
          const r = cell.getBoundingClientRect();
          for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9, 0.97]) for (const fy of [0.1, 0.3, 0.5, 0.7, 0.9]) {
            const top = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy);
            if (!top || !cell.contains(top)) bad.push([left, cell.tagName, fx, fy, top && (top.textContent || "").trim().slice(0, 20)]);
          }
        }
      }
      return { bad, colours, scrolled: box.scrollLeft > 0 };
    });
    assert.equal(result.scrolled, true, "the table really scrolls");
    assert.deepEqual(result.bad, [], "nothing of the columns shows through the pinned cell");
    for (const colour of result.colours) assert.ok(!/rgba\(.*, 0\)|transparent/.test(colour), `the pinned cell is opaque: ${colour}`);
    await page.close();
  });
}
