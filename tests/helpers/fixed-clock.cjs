// The «today» of the screen tests (FRONT-CLOCK, 01.12): the data of the tests lives in one world (November 2026), so the clock of every test file and of every page stands in it, and
// the real date of the machine does not matter - a test that passed on 30.11 failed on 01.12 only because the month of its data became a past one.
// `node --require tests/helpers/fixed-clock.cjs --test ...` (package.json, test:display): `Date` of the test process is shifted so that its «now» is TEST_TODAY at 12:00 of Tashkent;
// the clock keeps running (timers, timeouts and measured times are not touched). A test that needs another day sets its own (`openPage(..., { today })`, page-harness `setNow`).
// FRONT_TEST_TODAY=YYYY-MM-DD picks another day of the world for a probe; `FRONT_TEST_TODAY=real` leaves the real clock.
const WORLD_TODAY = "2026-11-27";
const day = process.env.FRONT_TEST_TODAY || WORLD_TODAY;
const NOON_TASHKENT = "T07:00:00Z";

// ONE shifted Date for the node process and for the page (dom-page.cjs sends this function to the browser: it must stay self-contained).  It runs in `globalThis` (= `window` in a page).
// The plain behaviour of `Date.now` is kept in every way a test can touch it: assignment, `Object.defineProperty(Date, "now", ...)`, `t.mock.method(Date, "now")` (reads the
// descriptor, defines, restores by defining or deleting) and `delete Date.now` give the value back as written, a restored or deleted `now` is the shifted one again.
function shiftDate(moment) {
  const RealDate = Date;
  const offset = RealDate.parse(moment) - RealDate.now();
  const shifted = () => RealDate.now() + offset;
  let readNow = () => shifted;   // what `Date.now` reads as: the shifted function until a test puts its own
  globalThis.Date = new Proxy(RealDate, {
    construct(target, args, newTarget) { return args.length === 0 ? Reflect.construct(target, [shifted()], newTarget) : Reflect.construct(target, args, newTarget); },
    apply(target) { return new target(shifted()).toString(); },
    get(target, key) { return key === "now" ? readNow() : Reflect.get(target, key, target); },
    set(target, key, value) { if (key === "now") { readNow = () => value; return true; } return Reflect.set(target, key, value, target); },
    defineProperty(target, key, descriptor) {
      if (key !== "now") return Reflect.defineProperty(target, key, descriptor);
      if (descriptor.get) { const getter = descriptor.get; readNow = () => getter.call(globalThis.Date); } else if ("value" in descriptor) { const value = descriptor.value; readNow = () => value; }
      return true;
    },
    deleteProperty(target, key) { if (key === "now") { readNow = () => shifted; return true; } return Reflect.deleteProperty(target, key); },
    getOwnPropertyDescriptor(target, key) {
      const own = Reflect.getOwnPropertyDescriptor(target, key);
      return key === "now" && own ? { value: readNow(), writable: true, enumerable: own.enumerable, configurable: true } : own;
    },
  });
}

/**
 * Runs `fn` with the REAL Date of the machine.  Playwright notes the moment of every `page.clock` call by the Date of THIS process and plays it in the browser, whose Date is real: with the
 * shifted Date the page thinks that it has been open for all the days between the world day and today, and from 2^31 ms (24.8 days: 22.12.2026 for the world day 27.11) its timers overflow
 * and never fire - every debounce of every page with a day of its own stands still.
 */
const REAL_DATE = globalThis.__frontRealDate ?? (globalThis.__frontRealDate = Date);
async function withRealClock(fn) {
  const shifted = globalThis.Date;
  globalThis.Date = REAL_DATE;
  try { return await fn(); } finally { globalThis.Date = shifted; }
}

/** Every method of `page.clock` that writes down a moment works by the real clock (once for the class: every page of the process). */
function realClockOf(page) {
  const proto = Object.getPrototypeOf(page.clock);
  if (proto.__frontRealClock) return;
  proto.__frontRealClock = true;
  for (const name of ["install", "setFixedTime", "setSystemTime", "pauseAt", "resume", "runFor", "fastForward"]) {
    const original = proto[name];
    if (typeof original === "function") proto[name] = function patched(...args) { return withRealClock(() => original.apply(this, args)); };
  }
}

if (day !== "real" && !globalThis.__frontClockPinned) {
  globalThis.__frontClockPinned = true;
  shiftDate(`${day}${NOON_TASHKENT}`);
}
module.exports = { WORLD_TODAY: day === "real" ? null : day, shiftDate, realClockOf };
