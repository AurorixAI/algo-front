"use strict";
/**
 * webpack loader of the Uzbek build (ALGO_LANG=uz only; the Russian build has no loader).
 * Runs before SWC over every src/**.ts(x): replaces each Russian message with its Uzbek text, rearranging
 * substitutions and nested tags. A message with no translation becomes ⟦русский текст⟧ (UZ_MARK=0: stays as is;
 * UZ_STRICT=1: the build fails).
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

module.exports = function uzLoader(source) {
  const rel = path.relative(path.resolve(__dirname, ".."), this.resourcePath).split(path.sep).join("/");
  if (!rel.startsWith("src/") || /\.d\.ts$/.test(rel) || !/[\u0400-\u04FF]/.test(source)) return source;
  const dict = dictionary(this);
  const { code, missing } = transform(rel, source, dict.lookup, process.env.UZ_MARK !== "0");
  if (missing && process.env.UZ_STRICT === "1") {
    this.emitError(new Error(`${rel}: ${missing} message(s) without Uzbek text (UZ_STRICT=1)`));
  }
  return code;
};
