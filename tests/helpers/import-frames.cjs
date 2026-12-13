// READY-1 ALGO-80 step 3: the answers of the server for the frames of the approved mock (artifacts/design-import) that the samples of the server do NOT cover (a clean file, everyone already in, a failure, no right to money, a file error).
// The counters satisfy `total = enrolled + unchanged + skipped`; every text is copied from the server's own tables (auth-service-rp `import_ops.py`: REASON_TEXT, OPENINGS_IGNORED_TEXT, DUPLICATE_ACTIVE_GROUP, the warnings of a group). The frames the samples cover (a write with refusals, a repeat, a preview with a warning) are the samples themselves.
const NAMES = ["Анвар Каримов", "Лола Юсупова", "Тимур Рашидов", "Саид Назаров", "Дильноза Ахмедова", "Жасур Тургунов", "Мадина Хасанова", "Бекзод Алиев", "Зарина Мирзаева", "Рустам Исмаилов", "Нигора Сатторова", "Улугбек Холматов", "Малика Эргашева", "Сардор Бобоев", "Феруза Камилова", "Азиз Норматов", "Шахноза Расулова", "Отабек Садиков", "Гулнора Мансурова", "Илхом Давлатов", "Камола Абдуллаева", "Фаррух Негматов", "Севара Жураева", "Хуршид Олимов"];
const FULL = "нет мест (лимит 20, занято 20)";
const LESSON = "идёт урок, загрузите файл после урока";
const OTHER = "ученик уже состоит в группе «Математика 8»; перевод выполните вручную — при переводе переносятся оплаты";
const FAIL = "сбой при обработке, загрузите файл ещё раз — уже добавленные ученики пропустятся";
let next = 2;
const reset = () => { next = 2; };
/** `n` rows of the sheet with the code, kind and reason of the server; the message is the whole sentence (the CSV). */
function rows(group, code, kind, reason, n, names = NAMES) {
  const out = [];
  for (let i = 0; i < n; i += 1, next += 1) out.push({ sheet: "Ученики", row: next, code, kind, reason, message: `${group}: ${reason}`, student: names[(next - 2) % names.length], group });
  return out;
}
const counts = (enrolled, unchanged, skipped, failed = 0, openings = 0) => ({ teachers_new: 0, teachers_existing: 0, groups_new: 0, groups_existing: 2, students_new: enrolled, students_existing: unchanged, openings, students_total: enrolled + unchanged + skipped, students_enrolled: enrolled, students_unchanged: unchanged, students_skipped: skipped, students_failed: failed });
const commit = (c, skipped = [], extra = {}) => ({ ok: true, counts: c, issues: [], credentials: [], skipped, ...extra });
const preview = (c, skipped = [], issues = [], extra = {}) => ({ ok: !issues.some((i) => i.level === "error"), counts: c, issues, skipped, teachers_preview: [], groups_preview: [], students_preview: [], ...extra });
const warn = (message, code, row = 0) => ({ sheet: "Ученики", row, level: "warning", message, code });

function frames() {
  reset();
  const d1 = commit(counts(24, 0, 0, 0, 5));
  reset();
  const d1b = commit(counts(20, 4, 0), rows("Математика 7", "ALREADY_IN_GROUP", "info", "ученик уже в этой группе", 4));
  reset();
  const d2 = commit(counts(18, 4, 2), [...rows("Математика 7", "GROUP_FULL", "refused", FULL, 1), ...rows("Физика 9", "LESSON_IN_PROGRESS", "refused", LESSON, 1), ...rows("Математика 7", "ALREADY_IN_GROUP", "info", "ученик уже в этой группе", 4)]);
  reset();
  const d3 = commit(counts(0, 0, 24), [...rows("Математика 7", "GROUP_FULL", "refused", FULL, 14), ...rows("Алгебра 8", "IN_OTHER_GROUP", "refused", OTHER, 6), ...rows("Физика 9", "LESSON_IN_PROGRESS", "refused", LESSON, 4)]);
  reset();
  const d4 = commit(counts(0, 24, 0), rows("Математика 7", "ALREADY_IN_GROUP", "info", "ученик уже в этой группе", 24));
  reset();
  const d5 = commit(counts(18, 2, 4, 2), [...rows("Математика 7", "ROW_ERROR", "failed", FAIL, 2), ...rows("Математика 7", "GROUP_FULL", "refused", FULL, 1), ...rows("Физика 9", "LESSON_IN_PROGRESS", "refused", LESSON, 1), ...rows("Математика 7", "ALREADY_IN_GROUP", "info", "ученик уже в этой группе", 2)]);
  reset();
  const p1 = preview(counts(24, 0, 0, 0, 5), [], [], { groups_preview: [{ name: "Химия 8", class_level: 8, teacher_email: "t@x.uz", action: "create" }, { name: "Химия 9", class_level: 9, teacher_email: "t@x.uz", action: "create" }, { name: "Физика 9", class_level: 9, teacher_email: "t@x.uz", action: "existing" }] });
  reset();
  const p2 = preview(counts(15, 4, 5), [...rows("Физика 9", "LESSON_IN_PROGRESS", "refused", LESSON, 5), ...rows("Математика 7", "ALREADY_IN_GROUP", "info", "ученик уже в этой группе", 4)], [
    warn("Математика 7: у группы нет цены — оплата не считается, пока цена не задана", "GROUP_NO_PRICE"),
    warn("Математика 8: в группе мест без предела, в файле 20 — действует без предела", "GROUP_SEATS_DIFFER"),
  ]);
  reset();
  const p3 = preview(counts(24, 0, 0, 0, 5), [], [warn("Оплата и долг из файла не будут записаны: у вас нет права на деньги. Их может внести владелец или администратор с доступом к деньгам — в карточках учеников или в таблице «Остатки на начало». Повторная загрузка файла их не запишет.", "OPENINGS_IGNORED")]);
  const p4 = preview(counts(0, 0, 0), [], [{ sheet: "Ученики", row: 5, level: "error", field: "Группа", message: "В центре несколько активных групп с названием «Математика 7». Переименуйте одну из них или отправьте лишнюю в архив.", code: "GROUP_AMBIGUOUS" }]);
  return { d1, d1b, d2, d3, d4, d5, p1, p2, p3, p4 };
}

const LONG_GROUP = "Подготовка к международным экзаменам по математике, углублённый курс, поток 11-Б";
const LONG_STUDENT = ["Абдурахмонов-Каримходжаев Шахзод Мухаммадали угли", "Мирзаахмедова Дильноза Азизжоновна"];
function longFrames() {
  reset();
  const d3 = commit(counts(0, 0, 24), [...rows(LONG_GROUP, "GROUP_FULL", "refused", FULL, 14, LONG_STUDENT), ...rows("Алгебра и начала анализа, 8-А", "IN_OTHER_GROUP", "refused", "ученик уже состоит в группе «" + LONG_GROUP + "»; перевод выполните вручную — при переводе переносятся оплаты", 6, LONG_STUDENT), ...rows("Физика 9", "LESSON_IN_PROGRESS", "refused", LESSON, 4, LONG_STUDENT)]);
  reset();
  const d5 = commit(counts(18, 2, 4, 2), [...rows(LONG_GROUP, "ROW_ERROR", "failed", FAIL, 2, LONG_STUDENT), ...rows(LONG_GROUP, "GROUP_FULL", "refused", FULL, 2, LONG_STUDENT)]);
  reset();
  const p2 = preview(counts(15, 4, 5), rows(LONG_GROUP, "LESSON_IN_PROGRESS", "refused", LESSON, 5, LONG_STUDENT), [
    warn(`${LONG_GROUP}: у группы нет цены — оплата не считается, пока цена не задана`, "GROUP_NO_PRICE"),
    warn(`${LONG_GROUP}: в группе мест без предела, в файле 20 — действует без предела`, "GROUP_SEATS_DIFFER"),
    ...[3, 4, 5, 6, 7, 8].map((n) => warn(`Телефон «90${n}» не распознан — введите его текстом, например +998901234567`, "PHONE_UNREADABLE", n)),
  ]);
  return { ld3: d3, ld5: d5, lp2: p2 };
}
module.exports = { frames, longFrames, counts, commit, preview, rows, reset, warn, NAMES, FULL, LESSON, OTHER, FAIL };
