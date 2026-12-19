import { test, expect } from "../support/fixtures";
import { addDays } from "../support/time";
import { dm, fillDate, fillTime, moneyPattern, pickOption, statementRowMenu, toast } from "../support/ui";
import { shot } from "../support/import-ui";
import { PRICE, lessonsWord, moneyWorld, monthEnd, share, weekdayOfDay } from "../support/money-world";

const fmt = (n: number) => moneyPattern(n);
const groupedMoney = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
/** A RegExp from words where every space may be a non-breaking one and a dash may carry word joiners (the screen keeps «долг 308 000 сум» and «23.12–30.12» together). */
const words = (text: string) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s").replace(/–/g, "\u2060?–\u2060?"));

/**
 * REL-1 №9 (`MONEY_ISSUED_THEORY.md` 5.2 + `MONEY_ISSUED_SCREENS_SPEC.md`): the money that was handed back, and the action that makes the student a debtor because of it.
 * The world: the price 800 000 a month («Общий месяц»), lessons Mon / Wed / Fri, the numbers by hand from the stand's day D: with n lesson days in the rest of the month and N in the whole month
 * the share of k lessons is 800 000 x k / N rounded to a thousand (a day of 13 lessons in the month and 5 left: 800 000 x 5 / 13 = 307 692 -> 308 000).
 */
test("9a. the pause is SHORTENED after the money was handed back: the window says the debt with the number → the debt is confirmed → the line of «Решения» @mobile", async ({ signIn }) => {
  const w = await moneyWorld("Пауза-9а", { payFrom: (today) => addDays(today, -3) });
  const { org, student, membership, today, rest, whole, full } = w;
  const n = rest.length;
  // Hand count BEFORE the run (theory 5.2, row 1): the student pays from D-3 the whole rest of the month: F = share(n).  The pause D-3 … the end of the month swallows ALL the lessons: the period
  // begins after it, so nothing is charged and the whole F is free (the product says «можно вернуть» F).  The family takes F back (a refund on D).  Then the pause is ENDED today (it ends
  // yesterday, D-1): the period begins again from D, the n lessons are charged again = F.  Free money 0 -> -F: the growth of the expected debt is F, the refund that is not recognised is F ->
  // the window says «Появится долг F», the sum of the confirmation F (the smaller of the two).
  const F = full;
  expect(F).toBe(share(n, whole));
  await org.pay(student.id, F, {}, w.group.id);
  const pause = await org.owner.api.post<any>(`/auth/org/memberships/${membership}/pauses`, { first_day: addDays(today, -3), last_day: monthEnd(today), reason: "Уехал" });
  const refundable = await org.owner.api.raw("POST", `/auth/org/memberships/${membership}/refunds`, { query: { dry_run: "true" }, body: { amount: 10_000_000, method: "cash", reason: "ученик не придёт" } }).catch((e: any) => e);
  expect(refundable.detail.refundable).toBe(F);
  await org.owner.api.post(`/auth/org/memberships/${membership}/refunds`, { amount: F, method: "cash", reason: "ученик не придёт" });

  const page = await signIn(org.owner);
  await page.goto(`/owner/students/${student.id}?tab=learning`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /^Действия по группе:/ }).click();
  await page.getByRole("menuitem", { name: "Закончить паузу" }).dispatchEvent("click");
  const dialog = page.getByRole("dialog", { name: "Пауза ученика" });
  await dialog.getByTestId("pause-end").click();
  const block = dialog.getByText(new RegExp(`Появится\\sдолг\\s${fmt(F)}\\sсум`));
  await expect(block).toBeVisible({ timeout: 20_000 });
  await expect(dialog.getByText(words(`Возврат ${dm(today)} больше, чем положено после изменения`))).toBeVisible();
  await expect(dialog).toContainText(words(`${dm(today)}–${dm(monthEnd(today))} · ${lessonsWord(n)}`));
  await shot(page, "money-9a", "debt-window");
  const confirm = dialog.getByRole("button", { name: "Закончить паузу и подтвердить долг" });
  await dialog.getByTestId("pause-act-reason").fill("Ошиблись в датах");
  await confirm.click();
  await expect(dialog).toHaveCount(0, { timeout: 20_000 });

  // the data by the owner's roads: the pause ends yesterday; the debt is a line of «Решения» with the confirmed sum
  const pauses = await org.owner.api.get<any[]>(`/auth/org/memberships/${membership}/pauses`);
  expect(pauses.find((p) => p.id === pause.pause.id).last_day).toBe(addDays(today, -1));
  const decisions = await org.owner.api.get<any>("/auth/org/payments/decisions", { from: addDays(today, -1), to: addDays(today, 1) });
  const debtRow = decisions.rows.find((r: any) => r.kind === "debt_confirmed_after_correction");
  expect(debtRow, JSON.stringify(decisions.rows.map((r: any) => r.kind))).toBeTruthy();
  expect([debtRow.debt_before, debtRow.debt_after]).toEqual([0, F]); // «было 0 → стало F»
  expect(debtRow.text).toContain(`пауза ${dm(addDays(today, -3))}–${dm(monthEnd(today))} изменена`);
  await page.goto("/owner/payments/income?tab=decisions");
  const row = page.getByTestId("decision-row").filter({ hasText: "Долг после исправления" });
  await expect(row).toBeVisible();
  await expect(row).toContainText(new RegExp(fmt(F)));
  await row.scrollIntoViewIfNeeded(); // 80.3: the frame shows the block of decisions with the checked line, not the top of «Поступления»
  await shot(page, "money-9a", "decisions");
});

/**
 * 9b: the payment is CANCELLED after the money was handed back (theory 5.2, row 3).
 * Hand count BEFORE the run: n lesson days are left, l1 is the first of them (D or later).  Two payments on D: A = share(n-1) (the lessons after the first) and B = share(n) - share(n-1) (the first lesson);
 * the pause D … l1 swallows the first lesson, so the period of the n-1 lessons is held and charged (share(n-1) = A in the waiting account): free = A + B - A = B, the product allows B back (a refund of B on D).
 * Free money 0.  The cancel of the payment B: the cover A + B - B(refund) - B(cancelled) = A - B, the charge A -> free -B: the growth of the expected debt B; the refund that is not recognised
 * (the judge of D sees only the payment A: free 0 -> the whole refund B is over) = B -> the sum of the confirmation = min(B, B) = B.
 * The window says «Появится долг B сум: … (возврат D). Сейчас — 0, с l1+1, когда кончится пауза, — B сум».
 */
test("9b. the payment is CANCELLED after the money was handed back: the window says the debt with the number → confirmed → «Оплата отменена» and the debt line in «Решения» @mobile", async ({ signIn }) => {
  const w = await moneyWorld("Отмена-9б");
  const { org, student, membership, today, rest, whole } = w;
  const n = rest.length;
  const A = share(n - 1, whole);
  const B = share(n, whole) - A;
  expect(B).toBeGreaterThan(0);
  const l1 = rest[0];
  await org.pay(student.id, A, {}, w.group.id);
  const paymentB = await org.pay(student.id, B, {}, w.group.id);
  await org.owner.api.post(`/auth/org/memberships/${membership}/pauses`, { first_day: today, last_day: l1, reason: "Уехал" });
  const allowed = await org.owner.api.raw("POST", `/auth/org/memberships/${membership}/refunds`, { query: { dry_run: "true" }, body: { amount: 10_000_000, method: "cash", reason: "ученик не придёт" } }).catch((e: any) => e);
  expect(allowed.detail.refundable).toBe(B);
  await org.owner.api.post(`/auth/org/memberships/${membership}/refunds`, { amount: B, method: "cash", reason: "ученик не придёт" });

  const page = await signIn(org.owner);
  await page.goto(`/owner/payments/statement/${membership}`);
  const row = page.getByTestId("statement-row-payment").filter({ hasText: new RegExp(fmt(B)) });
  await page.waitForLoadState("networkidle"); // the statement still loads: a menu opened meanwhile is closed by the re-render
  const cancelItem = page.getByRole("menuitem", { name: "Отменить оплату", exact: true });
  await expect(async () => {
    if (!(await cancelItem.isVisible())) await statementRowMenu(row).click();
    await expect(cancelItem).toBeVisible({ timeout: 1500 });
    await cancelItem.click({ timeout: 3000 }); // the click is inside the retry: a re-render that detaches the menu opens it again
  }).toPass({ timeout: 20_000 });
  const dialog = page.getByRole("dialog", { name: "Отменить оплату?" });
  await dialog.getByLabel(/^Причина/).fill("Внесена по ошибке");
  // S-Z 3: the sentence of the server is shown in two parts - the debt in bold, the cause under it with a capital letter (the words are the same)
  await expect(dialog.getByTestId("issued-debt-title")).toHaveText(words(`Появится долг ${groupedMoney(B)} сум`), { timeout: 20_000 });
  await expect(dialog.getByTestId("issued-debt-title-rest")).toHaveText(words(`Деньги уже возвращены (возврат ${dm(today)}). Сейчас — 0, с ${dm(addDays(l1, 1))}, когда кончится пауза, — ${groupedMoney(B)} сум`));
  // S-Z 2: the header of the window names the student - the block does not
  await expect(dialog.getByTestId("issued-debt-student")).toHaveCount(0);
  await shot(page, "money-9b", "debt-window");
  await dialog.getByRole("button", { name: "Отменить оплату и подтвердить долг" }).click();
  await expect(toast(page, "Оплата отменена")).toBeVisible();

  // the data by the owner's roads: the payment is cancelled, the debt is a line of «Решения» with the confirmed sum B (0 -> B)
  const journal = await org.owner.api.get<any>(`/auth/org/memberships/${membership}/statement`);
  expect(journal.summary.refunded).toBe(B);
  const decisions = await org.owner.api.get<any>("/auth/org/payments/decisions", { from: addDays(today, -1), to: addDays(today, 1) });
  expect(decisions.rows.map((r: any) => r.kind).sort()).toEqual(expect.arrayContaining(["debt_confirmed_after_correction", "payment_void", "payment_refund"]));
  const debtRow = decisions.rows.find((r: any) => r.kind === "debt_confirmed_after_correction");
  expect([debtRow.debt_before, debtRow.debt_after]).toEqual([0, B]);
  await page.goto("/owner/payments/income?tab=decisions");
  await expect(page.getByTestId("decision-kind").filter({ hasText: /^Оплата отменена$/ })).toBeVisible();
  const debtLine = page.getByTestId("decision-row").filter({ hasText: "Долг после исправления" });
  await expect(debtLine).toContainText(new RegExp(fmt(B)));
  await debtLine.scrollIntoViewIfNeeded(); // 80.3
  await shot(page, "money-9b", "decisions");
});

/**
 * 9c: the MAKE-UP of a cancelled lesson after the money was handed back (theory 5.2, row 14).  Needs the exam service on the stand (the cancel of a lesson asks it: `E2E_EXAM=1`).
 * Hand count BEFORE the run: the centre cancels the LAST lesson L of the month ahead («по вине центра») with the recalculation on: the deduction d = 800 000 / N rounded to a thousand
 * (800 000 / 13 = 61 538 -> 62 000); the charge F - d, free money d: the product allows d back (a refund of d on D) -> free 0.  The make-up of the lesson L LIFTS the deduction: the charge F again,
 * free -d: the growth of the expected debt is d, the refund not recognised is d -> «Появится долг d сум» (now d: the debt of today grows by d at once).  Confirmed: a lesson of the one-off added,
 * a line «Долг после исправления» 0 -> d in «Решения».
 */
test("9c. the MAKE-UP of a cancelled lesson after the money was handed back: the window says the debt with the number → «Добавить и подтвердить долг» → the lesson is added, the debt line in «Решения» @exam @mobile", async ({ signIn }) => {
  const w = await moneyWorld("Отработка-9в");
  const { org, student, membership, today, rest, whole, full } = w;
  const n = rest.length;
  await org.setPaymentSettings({ centre_cancel_recalc: true });
  await org.pay(student.id, full, {}, w.group.id);
  const L = rest[n - 1];
  expect(L > today).toBe(true);
  const d = Math.round(PRICE / whole / 1000) * 1000;
  await org.owner.api.post(`/auth/org/groups/${w.group.id}/attendance`, { lessonDate: L, lessonId: w.lessonIds[weekdayOfDay(L)], status: "cancelled", records: {}, cancellationReason: "Преподаватель заболел", cancellationKind: "centre" });
  const allowed = await org.owner.api.raw("POST", `/auth/org/memberships/${membership}/refunds`, { query: { dry_run: "true" }, body: { amount: 10_000_000, method: "cash", reason: "ученик не придёт" } }).catch((e: any) => e);
  expect(allowed.detail.refundable).toBe(d);
  await org.owner.api.post(`/auth/org/memberships/${membership}/refunds`, { amount: d, method: "cash", reason: "ученик не придёт" });

  const page = await signIn(org.owner);
  await page.goto(`/owner/groups/${w.group.id}?tab=schedule`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Добавить в расписание" }).click();
  const dialog = page.getByRole("dialog", { name: "Добавить в расписание" });
  await dialog.getByText("Разовое занятие").click();
  await dialog.getByTestId("weekly-add-purpose-makeup").click();
  await pickOption(page, dialog.getByTestId("weekly-add-makeup-target"), new RegExp(dm(L)));
  // the day of the make-up is counted from the group's schedule, not from the weekday of the run: the first day AFTER today with no lesson of the group, before L;
  // if every day between is a lesson day (the run is the eve of L, e.g. Sun -> Mon..Fri with one lesson left), the next day at a free hour (the lessons of the world are at 23:00)
  let makeUpDay = addDays(today, 1);
  while (makeUpDay < L && w.lessonIds[weekdayOfDay(makeUpDay)]) makeUpDay = addDays(makeUpDay, 1);
  if (makeUpDay >= L) makeUpDay = addDays(today, 1);
  const sameDayAsLesson = Boolean(w.lessonIds[weekdayOfDay(makeUpDay)]);
  await fillDate(dialog.getByLabel("Дата занятия"), makeUpDay);
  if (sameDayAsLesson) {
    await fillTime(dialog.getByLabel("Начало"), "12:00");
    await fillTime(dialog.getByLabel("Окончание"), "12:45");
  }
  await expect(dialog.getByText(/Появится\sдолг/)).toBeVisible({ timeout: 20_000 });
  await expect(dialog.getByText(words(`Возврат ${dm(today)} больше, чем положено после изменения`))).toBeVisible();
  // S-Z 2: the make-up window names no student in its header - the block names the one student (first line under the title)
  await expect(dialog.getByTestId("issued-debt-student")).toBeVisible();
  await shot(page, "money-9c", "debt-window");
  await dialog.getByRole("button", { name: "Добавить и подтвердить долг" }).click();
  await expect(dialog).toHaveCount(0, { timeout: 20_000 });

  // the data by the owner's roads: the debt is a line of «Решения» with the sum d (0 -> d)
  const decisions = await org.owner.api.get<any>("/auth/org/payments/decisions", { from: addDays(today, -1), to: addDays(today, 1) });
  const debtRow = decisions.rows.find((r: any) => r.kind === "debt_confirmed_after_correction");
  expect(debtRow, JSON.stringify(decisions.rows.map((r: any) => r.kind))).toBeTruthy();
  expect([debtRow.debt_before, debtRow.debt_after]).toEqual([0, d]);
  const statement = await org.owner.api.get<any>(`/auth/org/memberships/${membership}/statement`);
  expect(statement.summary.charged).toBe(full); // the deduction is lifted: the charge is the whole rest of the month again
  expect(statement.summary.refunded).toBe(d);
  await page.goto("/owner/payments/income?tab=decisions");
  const debtLine = page.getByTestId("decision-row").filter({ hasText: "Долг после исправления" });
  await expect(debtLine).toContainText(new RegExp(fmt(d)));
  await debtLine.scrollIntoViewIfNeeded(); // 80.3
  await shot(page, "money-9c", "decisions");
});

/**
 * 9d: the window «Вернуть деньги» on a PAUSE: the three lines of the server's numbers (decision of the owner 15.12, approved with the pictures 19.12).
 * Hand count BEFORE the run: the student has paid F = share(n) (the rest of the month, n lessons); the pause D … l1 (l1 = the first lesson day) swallows the first lesson; the other n-1 lessons
 * (l2 … ln) stay and are paid by the same money:
 *   «На счёте ученика — F сум»
 *   «Останется на (n-1) урока после паузы, l2–ln — share(n-1) сум. Ученик на них ещё придёт.»
 *   «Можно вернуть — F - share(n-1) сум»   (the limit of the field)
 * With the day of the run 19.12 (n = 5, N = 13): 308 000 / 4 урока, 23.12–30.12 — 246 000 / 62 000.
 * The ZERO case (a pause that holds no lesson: D … the day before l1, only when l1 is after D): «Останется на n уроков после паузы, l1–ln — F сум…», «Можно вернуть — 0 сум.
 * Если ученик уйдёт из группы, вернётся вся сумма.», no field and no button of the refund.
 */
async function openRefund(page: import("@playwright/test").Page, studentId: string) {
  await page.goto(`/owner/students/${studentId}`);
  await page.getByRole("tab", { name: "Оплаты" }).click();
  await page.getByRole("button", { name: /^Действия по оплате:/ }).click();
  await page.getByRole("menuitem", { name: "Вернуть аванс" }).click();
  return page.getByRole("dialog", { name: "Вернуть деньги" });
}

test("9d. «Вернуть деньги» on a pause shows the three lines of numbers: on the account → what stays → what can be given back @mobile", async ({ signIn }) => {
  const w = await moneyWorld("Возврат-9г");
  const { org, student, membership, today, rest, whole, full } = w;
  const n = rest.length;
  const kept = share(n - 1, whole);
  const free = full - kept;
  await org.pay(student.id, full, {}, w.group.id);
  await org.owner.api.post(`/auth/org/memberships/${membership}/pauses`, { first_day: today, last_day: rest[0], reason: "Уехал" });

  const page = await signIn(org.owner);
  const dialog = await openRefund(page, student.id);
  await expect(dialog.getByTestId("refund-account")).toHaveText(words(`На счёте ученика — ${groupedMoney(full)} сум`));
  await expect(dialog.getByTestId("refund-kept-line")).toHaveText(words(`Останется на ${lessonsWord(n - 1)} после паузы, ${dm(rest[1])}–${dm(rest[n - 1])} — ${groupedMoney(kept)} сум. Ученик на них ещё придёт.`));
  await expect(dialog.getByTestId("refund-kept")).toContainText(words(`Можно вернуть — ${groupedMoney(free)}`));
  await expect(dialog.getByTestId("refund-refundable")).toHaveText(words(`${groupedMoney(free)} сум`));
  await shot(page, "money-9d", "three-lines");
});

test("9d-0. «Вернуть деньги» on a pause that holds no lesson: the zero case says «Можно вернуть — 0 сум» and gives no field @mobile", async ({ signIn }) => {
  const w = await moneyWorld("Возврат-9г0");
  const { org, student, membership, today, rest, full } = w;
  test.skip(rest[0] === today, "a pause that holds no lesson cannot be made on a lesson day (the zero case needs the stand on a day without a lesson: E2E_CLOCK_AT)");
  const n = rest.length;
  await org.pay(student.id, full, {}, w.group.id);
  await org.owner.api.post(`/auth/org/memberships/${membership}/pauses`, { first_day: today, last_day: addDays(rest[0], -1), reason: "Уехал" });

  const page = await signIn(org.owner);
  const dialog = await openRefund(page, student.id);
  await expect(dialog.getByTestId("refund-account")).toHaveText(words(`На счёте ученика — ${groupedMoney(full)} сум`));
  await expect(dialog.getByTestId("refund-kept-line")).toHaveText(words(`Останется на ${lessonsWord(n)} после паузы, ${dm(rest[0])}–${dm(rest[n - 1])} — ${groupedMoney(full)} сум. Ученик на них ещё придёт.`));
  await expect(dialog.getByTestId("refund-kept")).toContainText(words("Можно вернуть — 0 сум"));
  await expect(dialog.getByTestId("refund-zero-note")).toHaveText("Если ученик уйдёт из группы, вернётся вся сумма.");
  await expect(dialog.locator("#refund-amount")).toHaveCount(0); // no field and no button of the refund
  await expect(dialog.getByRole("button", { name: /^Вернуть\s/ })).toHaveCount(0);
  await shot(page, "money-9d0", "zero");
});
