"use strict";
/**
 * webpack loader of the Uzbek build (ALGO_LANG=uz only; the Russian build has no loader).
 * Runs before SWC over every src/**.ts(x): replaces each Russian message with its Uzbek text, rearranging
 * substitutions and nested tags. A message with no translation becomes ⟦русский текст⟧ (option mark: false - stays
 * as is; option strict: true - the build fails). Data marked `keep` and the files of config.json are never touched.
 */
const path = require("path");
const { transform } = require("./core.cjs");
const { loadDictionary, DIR } = require("./dict.cjs");

let cache = null;
function dictionary(loaderCtx) {
  if (!cache) cache = loadDictionary();
  for (const f of cache.files) loaderCtx.addDependency(f);
  loaderCtx.addContextDependency(DIR);
  return cache;
}

// Options (webpack rule): { mark: true  - a message with no Uzbek text becomes ⟦русский текст⟧,
//                           strict: false - a message with no Uzbek text fails the build }
module.exports = function uzLoader(source) {
  const opts = this.getOptions ? this.getOptions() : {};
  const mark = opts.mark !== false;
  const strict = opts.strict === true;
  const rel = path.relative(path.resolve(__dirname, ".."), this.resourcePath).split(path.sep).join("/");
  if (!rel.startsWith("src/") || /\.d\.ts$/.test(rel) || !/[\u0400-\u04FF]/.test(source)) return source;
  const dict = dictionary(this);
  const { code, missing } = transform(rel, source, dict.lookup, mark);
  if (missing && strict) {
    this.emitError(new Error(`${rel}: ${missing} message(s) without Uzbek text (strict)`));
  }
  return code;
};
