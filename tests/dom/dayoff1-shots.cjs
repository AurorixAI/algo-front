// DAYOFF-1: `node tests/dom/dayoff1-shots.cjs <out dir>` - the PNGs of the windows of a day off on the server's OWN answers (tests/fixtures/lessonRules/day_off_*), 1280 and 375, ordinary and long names.
// Every shot is checked: no sideways scroll, nothing leaves its box, no console error; the suspicious ones are printed at the end (run with TMPDIR in `artifacts/money1-stage/.cache`).
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const root = path.join(__dirname, "..", "..");
const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
const css = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "algo-css-")), "tw.css");
execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "pipe" });
process.env.DOM_CSS = css;
const { launch, openPage } = require("../helpers/dom-page.cjs");
const { layoutProbe } = require("../helpers/layout-probe.cjs");
const { answer, WORLD_DAY } = require("../helpers/lesson-rules-answers.cjs");

const OWNER = { role: "owner", org_role: "owner" };
const LONG = ["Подготовка к олимпиаде по математике, 9 класс", "Английский язык: продвинутый уровень, вечер", "Г".repeat(32)];   // 45, 44, 32 знака
const longer = (lessons) => (lessons ?? []).map((lesson, index) => ({ ...lesson, groupName: LONG[index % LONG.length] }));
const PREVIEW = /\/days-off\/preview$/;
const VOID = /\/days-off\/[^/]+\/void$/;
const suspicious = [];
const APPLIED = answer("day_off_applied");
const DAY = APPLIED.dayOff;

const server = ({ preview, voidDry, days }) => (r) => {
  if (r.method === "GET" && r.path === "/auth/org/days-off") return { json: days ?? [DAY] };
  if (PREVIEW.test(r.path)) return { json: preview };
  if (VOID.test(r.path)) return { json: voidDry ?? answer("day_off_void_dry_run_period_closed") };
  return null;
};
async function check(page, errors, label, selector = "body") {
  const probe = await page.evaluate(layoutProbe, selector);
  const pageScroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (probe.bad.length || probe.scroll > 0 || pageScroll > 0 || errors.filter((t) => !/404|Failed to load resource/.test(t)).length) suspicious.push(`${label}: ${pageScroll > 0 ? `page scroll ${pageScroll} ` : ""}${probe.bad.length ? `bad ${JSON.stringify(probe.bad).slice(0, 200)} ` : ""}errors`);
}
/** A reason that is long enough to need two lines on a phone, so the line-under-the-line is seen. */
const withReasons = (lessons) => lessons.map((lesson, index) => ({ ...lesson, reason: lesson.reason ?? ["Урок уже начался", "У урока идёт экзамен: сначала снимите экзамен с урока"][index % 2] }));

(async () => {
  const browser = await launch();
  const only = process.env.SHOTS_ONLY ? new RegExp(process.env.SHOTS_ONLY) : null;
  for (const width of [1280, 375]) {
    const size = { width, height: width === 375 ? 1500 : 1000 };   // tall on a phone: the whole window is in the picture, not its first screen
    const shot = async (page, name) => { await page.waitForTimeout(450); await page.screenshot({ path: path.join(out, `DAYOFF1-${name}-${width}.png`), fullPage: true }); };
    const open = async (srv) => {
      const run = await openPage(browser, "lesson-rules.entry.tsx", srv, { ...size, today: WORLD_DAY });
      await run.page.evaluate((user) => window.mount("days-off", user), OWNER);
      await run.page.waitForSelector('[data-testid="days-off-panel"]');
      return run;
    };
    const give = async (preview, name, label) => {
      if (only && !only.test(name)) return;
      const { page, errors } = await open(server({ preview }));
      await page.waitForSelector('[data-testid="days-off-list"]');
      await page.click('[data-testid="day-off-new"]');
      await page.waitForSelector('[data-testid="day-off-plan-text"]');
      await check(page, errors, `${label} ${width}`);
      await shot(page, name);
      await page.close();
    };
    const KEPT = answer("day_off_preview_kept_converted_cancel_with_money_text");
    const blocked = withReasons(KEPT.blocked);
    await give({ ...KEPT, blocked }, "1-give-three-blocks-ordinary", "1 ordinary");
    await give({ ...KEPT, blocked: longer(blocked), cancellable: longer(KEPT.cancellable), convertible: longer(KEPT.convertible), keptCentre: longer(KEPT.keptCentre) }, "1-give-three-blocks-long", "1 long");
    await give(answer("day_off_preview_kept_without_recalculation"), "2-give-kept-only-no-recalc", "2 kept only");
    await give(answer("day_off_preview_short_money_text"), "2-give-no-kept", "2 no kept");
    // the server's own answers after the pack of fixes (when the file is there): the list of the waiting one-off lessons and the kept ones
    for (const name of fs.readdirSync(path.join(root, "tests", "fixtures", "lessonRules")).filter((file) => /^day_off_preview_.*waiting.*\.json$/.test(file))) {
      const tag = name.replace(/^day_off_preview_|\.json$/g, "");
      const preview = answer(name.replace(/\.json$/, ""));
      await give(preview, `8-give-${tag}-ordinary`, `8 ${tag}`);
      await give({ ...preview, cancellable: longer(preview.cancellable), blocked: longer(preview.blocked), convertible: longer(preview.convertible), keptCentre: longer(preview.keptCentre), keptWaiting: longer(preview.keptWaiting) }, `8-give-${tag}-long`, `8 ${tag} long`);
    }
    // 9: ALL the blocks at once: the waiting one-off lessons (`keptWaiting`) among the others, in the order of the spec
    {
      const waitingRow = answer("day_off_preview_kept_waiting_only_remaining").keptWaiting;
      const all = { ...KEPT, blocked, keptWaiting: [...waitingRow, { ...waitingRow[0], lessonId: "w2", date: "2026-11-24" }] };
      await give(all, "9-give-all-blocks-ordinary", "9 all ordinary");
      await give({ ...all, blocked: longer(blocked), cancellable: longer(KEPT.cancellable), convertible: longer(KEPT.convertible), keptCentre: longer(KEPT.keptCentre), keptWaiting: longer(all.keptWaiting) }, "9-give-all-blocks-long", "9 all long");
    }
    // 3: the cancellation of a day off with a closed month
    for (const [tag, long] of [["ordinary", false], ["long", true]]) {
      if (only && !only.test("3-void")) continue;
      const dry = answer("day_off_void_dry_run_period_closed");
      const { page, errors } = await open(server({ preview: KEPT, voidDry: long ? { ...dry, kept: longer(dry.kept) } : dry }));
      await page.waitForSelector('[data-testid="days-off-list"]');
      await page.click("text=Отменить выходной >> nth=0");
      await page.waitForSelector('[data-testid="day-off-kept"]');
      await check(page, errors, `3 ${tag} ${width}`);
      await shot(page, `3-void-period-closed-${tag}`);
      await page.close();
    }
    // 7: the list - past live and cancelled days off in two folded sections, then open
    if (!only || only.test("7-list")) {
      const days = [
        DAY,
        { ...DAY, id: "p1", reason: "Хайит прошлой недели, перенос занятий", dateFrom: "2026-11-24", dateTo: "2026-11-25", active: true },
        { ...DAY, id: "p2", reason: "Навруз", dateFrom: "2026-11-02", dateTo: "2026-11-02", active: true },
        { ...DAY, id: "c1", reason: "Отменённый праздник", dateFrom: "2026-11-10", dateTo: "2026-11-10", active: false, voidedAt: "2026-11-11T07:00:00" },
        { ...DAY, id: "c2", reason: "Ошибочно назначенный день", dateFrom: "2026-10-28", dateTo: "2026-10-29", active: false, voidedAt: "2026-10-27T07:00:00" },
      ];
      const { page, errors } = await open(server({ preview: KEPT, days }));
      await page.waitForSelector('[data-testid="days-off-past"]');
      await check(page, errors, `7 folded ${width}`);
      await shot(page, "7-list-folded");
      await page.click('[data-testid="days-off-past"] summary');
      await page.click('[data-testid="days-off-cancelled"] summary');
      await check(page, errors, `7 open ${width}`);
      await shot(page, "7-list-past-live");
      await page.close();
    }
  }
  await browser.close();
  console.log(suspicious.length ? `SUSPICIOUS (${suspicious.length}):\n${suspicious.join("\n")}` : "no suspicious shot");
})();
