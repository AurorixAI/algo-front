// Loads src/*.ts the way the Uzbek build sees it: through i18n/core.cjs with the real dictionary (strings, templates, plurals replaced).
// `load(lang)` clears the cache of src, sets the language of the build and returns `require` for files of src.
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const { transform } = require("../../i18n/core.cjs");
const { loadDictionary } = require("../../i18n/dict.cjs");

const root = path.join(__dirname, "..", "..");
const dictionary = loadDictionary();
let lang = "ru";

require.extensions[".ts"] = require.extensions[".tsx"] = (mod, filename) => {
  let code = fs.readFileSync(filename, "utf8");
  const rel = path.relative(root, filename).split(path.sep).join("/");
  if (lang === "uz" && rel.startsWith("src/")) code = transform(rel, code, dictionary.lookup, true).code;
  const out = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  mod._compile(out, filename);
};
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  return resolveFilename.call(this, request.startsWith("@/") ? path.join(root, "src", request.slice(2)) : request, ...rest);
};

function load(next) {
  lang = next;
  process.env.NEXT_PUBLIC_ALGO_LANG = next;
  for (const key of Object.keys(require.cache)) if (key.startsWith(path.join(root, "src") + path.sep)) delete require.cache[key];
  return (file) => require(path.join(root, "src", file));
}

module.exports = { load };
