// UZ P1-Э step 5: the choice of the language (UZ_SPEC §10 п. 4-5): the address, the middleware's answer, the settling in the guard.
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
require.extensions[".ts"] = (mod, filename) => {
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, filename);
};
const root = path.join(__dirname, "..");
const S = require(path.join(root, "src/lib/lang-switch.ts"));
const Sync = require(path.join(root, "src/lib/lang-sync.ts"));

test("the address of the same page in another language keeps the rest of the query and the hash", () => {
  assert.equal(S.switchAddress({ pathname: "/owner/payments", search: "?tab=debts&lang=ru", hash: "#x" }, "uz"), "/owner/payments?tab=debts&lang=uz#x");
  assert.equal(S.switchAddress({ pathname: "/login", search: "" }, "uz"), "/login?lang=uz");
  assert.equal(S.switchAddress({ pathname: "/login", search: "?lang_default=uz&redirect=%2Fowner" }, "ru"), "/login?redirect=%2Fowner&lang=ru");
});

test("middleware: ?lang= sets the cookie and goes back without the parameter; junk sets nothing", () => {
  assert.deepEqual(S.langParamAnswer({ pathname: "/login", search: "?lang=uz" }, undefined), { redirectTo: "/login", setCookie: "uz" });
  assert.deepEqual(S.langParamAnswer({ pathname: "/login", search: "?lang=uz" }, "ru"), { redirectTo: "/login", setCookie: "uz" });
  assert.deepEqual(S.langParamAnswer({ pathname: "/owner", search: "?tab=a&lang=ru" }, "uz"), { redirectTo: "/owner?tab=a", setCookie: "ru" });
  assert.deepEqual(S.langParamAnswer({ pathname: "/login", search: "?lang=en" }, "uz"), { redirectTo: "/login", setCookie: null });
  assert.equal(S.langParamAnswer({ pathname: "/login", search: "?redirect=%2Fx" }, "uz"), null);
});

test("a link of a centre (?lang_default=) counts only while there is no cookie", () => {
  assert.deepEqual(S.langParamAnswer({ pathname: "/e/AB12", search: "?lang_default=uz" }, undefined), { redirectTo: "/e/AB12", setCookie: "uz" });
  assert.deepEqual(S.langParamAnswer({ pathname: "/e/AB12", search: "?lang_default=uz" }, "ru"), { redirectTo: "/e/AB12", setCookie: null });
  assert.deepEqual(S.langParamAnswer({ pathname: "/e/AB12", search: "?lang_default=uz&lang=ru" }, undefined), { redirectTo: "/e/AB12", setCookie: "ru" });
});

test("the profile against the cookie: the profile wins; a cookie that is already right does nothing (no loop); en is ru", () => {
  assert.equal(S.profileSyncTarget("uz", "ru"), "uz");
  assert.equal(S.profileSyncTarget("ru", "uz"), "ru");
  assert.equal(S.profileSyncTarget("uz", "uz"), null);
  assert.equal(S.profileSyncTarget("en", undefined), null);
  assert.equal(S.profileSyncTarget("en", "uz"), "ru");
  assert.equal(S.profileSyncTarget(undefined, undefined), null);
});

const env = (over = {}) => {
  const store = new Map(over.stored ? [["algo_lang_choice", over.stored]] : []);
  const saved = [];
  return {
    saved, store,
    env: {
      enabled: true, profileLanguage: "ru", cookieString: over.cookie ?? "a=1; algo_lang=ru", location: { pathname: "/owner/groups", search: "?x=1" },
      storage: { getItem: (k) => store.get(k) ?? null, removeItem: (k) => store.delete(k) },
      saveProfile: async (l) => { if (over.refuse) throw new Error("no"); saved.push(l); },
      ...over.env,
    },
  };
};

test("settling: the choice made before the sign-in goes to the profile once and is erased; the cookie is already right", async () => {
  const w = env({ stored: "uz", cookie: "algo_lang=uz" });
  assert.equal(await Sync.settleLanguage(w.env), null);
  assert.deepEqual(w.saved, ["uz"]);
  assert.equal(w.store.size, 0);
});

test("settling: a refused save leaves the profile; the page then follows the profile", async () => {
  const w = env({ stored: "uz", cookie: "algo_lang=uz", refuse: true });
  assert.equal(await Sync.settleLanguage(w.env), "/owner/groups?x=1&lang=ru");
  assert.equal(w.store.size, 0);
});

test("settling: a cookie with no explicit choice does not change the profile; the profile wins", async () => {
  const w = env({ cookie: "algo_lang=uz", env: { profileLanguage: "ru" } });
  assert.equal(await Sync.settleLanguage(w.env), "/owner/groups?x=1&lang=ru");
  assert.deepEqual(w.saved, []);
});

test("settling: off until the language choice is on", async () => {
  const w = env({ cookie: "algo_lang=uz", env: { enabled: false } });
  assert.equal(await Sync.settleLanguage(w.env), null);
});
