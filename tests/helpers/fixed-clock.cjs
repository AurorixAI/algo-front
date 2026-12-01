// The «today» of the screen tests (FRONT-CLOCK, 01.12): the data of the tests lives in one world (November 2026), so the clock of every test file and of every page stands in it, and
// the real date of the machine does not matter - a test that passed on 30.11 failed on 01.12 only because the month of its data became a past one.
// `node --require tests/helpers/fixed-clock.cjs --test ...` (package.json, test:display): `Date` of the test process is shifted so that its «now» is TEST_TODAY at 12:00 of Tashkent;
// the clock keeps running (timers, timeouts and measured times are not touched). A test that needs another day sets its own (`openPage(..., { today })`, page-harness `setNow`).
// FRONT_TEST_TODAY=YYYY-MM-DD picks another day of the world for a probe; `FRONT_TEST_TODAY=real` leaves the real clock.
const WORLD_TODAY = "2026-11-27";
const day = process.env.FRONT_TEST_TODAY || WORLD_TODAY;
const NOON_TASHKENT = "T07:00:00Z";

if (day !== "real" && !globalThis.__frontClockPinned) {
  globalThis.__frontClockPinned = true;
  const RealDate = Date;
  const offset = RealDate.parse(`${day}${NOON_TASHKENT}`) - RealDate.now();
  const shifted = () => RealDate.now() + offset;
  let nowFn = shifted;   // a test may put its own `Date.now` (and give it back): the assignment is kept, as on the plain Date
  globalThis.Date = new Proxy(RealDate, {
    construct(target, args, newTarget) { return args.length === 0 ? Reflect.construct(target, [shifted()], newTarget) : Reflect.construct(target, args, newTarget); },
    apply(target) { return new target(shifted()).toString(); },
    get(target, key) { return key === "now" ? nowFn : Reflect.get(target, key, target); },
    set(target, key, value) { if (key === "now") { nowFn = value; return true; } return Reflect.set(target, key, value, target); },
  });
}
module.exports = { WORLD_TODAY: day === "real" ? null : day };
