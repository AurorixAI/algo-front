// ALGO-72 А11: the lines under the error of «Изменить постоянное расписание» (`weekly-lesson-dialogs.tsx`) had the line itself for a React key: two refused lessons with the SAME words made two siblings with one key (React warns,
// and may drop a line).  Two lessons of the group on one weekday, the same change goes to both, the server refuses both with the same words: BOTH lines are on the screen and the page logs no warning about keys.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup, plain } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");

const ctx = setup(test);
const WORDS = "Кабинет 12 занят в это время.";
const lesson = (id, day, start, end) => ({ id, groupId: "g1", groupName: "7-А Алгебра", classLevel: 7, dayOfWeek: day, startTime: start, endTime: end, room: "", format: "offline", color: "blue", topic: "" });
const MAIN = lesson("w1", 3, "10:00", "11:00");
const FRIDAYS = [lesson("w2", 5, "09:00", "10:00"), lesson("w3", 5, "15:00", "16:00")];

for (const width of [1280, 375]) {
  test(`(${width}) А11: two refused lessons with the same words - both lines are on the screen, no warning about keys`, async () => {
    const run = await openPage(ctx.browser, "weekly-edit.entry.tsx", (request) => {
      if (request.method === "PUT" && request.path === "/auth/org/schedule/lessons/w1/recurrence") return { json: { id: "w1", dayOfWeek: 3, startTime: "10:30", endTime: "11:30" } };
      if (request.method === "PUT" && /\/lessons\/w[23]\/recurrence$/.test(request.path)) return { status: 409, json: { detail: { code: "ROOM_BUSY", message: WORDS } } };
      return null;
    }, { width, height: width === 375 ? 812 : 900 });
    await run.page.evaluate(([main, siblings]) => window.mount(main, siblings), [MAIN, FRIDAYS]);
    const dialog = run.page.getByRole("dialog");
    await dialog.waitFor();
    // the change: the start and the end of the lesson; then both Fridays are ticked («Применить также к другим дням группы»)
    await dialog.locator("#sched-edit-nachalo").fill("10:30");
    await dialog.locator("#sched-edit-okonchanie").fill("11:30");
    await dialog.getByRole("checkbox").first().waitFor();
    assert.equal(await dialog.getByRole("checkbox").count(), 2, "the two Fridays are offered");
    await dialog.getByRole("checkbox").nth(0).check();
    await dialog.getByRole("checkbox").nth(1).check();
    await dialog.getByRole("button", { name: "Изменить расписание" }).click();
    const error = run.page.locator('[role="alert"]').filter({ hasText: "Пт" });
    await error.waitFor();
    const lines = (await error.locator("p").allInnerTexts()).map(plain).filter((line) => line.includes(WORDS));
    assert.equal(lines.length, 2, `both lines are there: ${lines.join(" | ")}`);
    assert.deepEqual(run.errors.filter((text) => /same key|unique "key"|Encountered two children/i.test(text)), [], "no warning about keys");
    await run.page.close();
  });
}
