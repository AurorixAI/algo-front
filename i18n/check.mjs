// The guard of the Uzbek build (CI). Exit 1 on an error; warnings are the sections not yet translated.
//   node i18n/check.mjs            untranslated messages are a warning
//   UZ_STRICT=1 node i18n/check.mjs  untranslated messages are an error
import { createRequire } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scanAll, groupMessages } from "./extract.mjs";

const require = createRequire(import.meta.url);
const core = require("./core.cjs");
const { loadDictionary } = require("./dict.cjs");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const strict = process.env.UZ_STRICT === "1";

const errors = [];
const warnings = [];
const { messages, blockers } = scanAll();
const dict = loadDictionary();

// 1. blockers: every one must be listed in handled.json with a decision.
const handled = JSON.parse(readFileSync(path.join(root, "i18n/handled.json"), "utf8"));
const handledKey = (e) => `${e.file}|${e.kind}|${e.ru}`;
// 0. data that must not be translated: the keep entries and the left-out files named in config.json exist.
const config = JSON.parse(readFileSync(path.join(root, "i18n/config.json"), "utf8"));
for (const k of config.requiredKeep) {
  if (!dict.entries.some((e) => e.keep && e.ru === k.ru && e.ctx === k.ctx)) errors.push(`required keep entry missing: «${k.ru}» ${k.ctx}`);
}
for (const x of config.exclude) {
  if (!existsSync(path.join(root, x.file))) warnings.push(`excluded file does not exist: ${x.file}`);
}
const known = new Map(handled.map((e) => [handledKey(e), e]));
for (const b of blockers) {
  const h = known.get(handledKey(b));
  if (!h) errors.push(`blocker not listed: ${b.file}:${b.line} [${b.kind}] ${b.ru.slice(0, 60)}`);
  else if (!["keep", "translate"].includes(h.decision) || !h.reason) errors.push(`handled entry without a decision or reason: ${handledKey(b).slice(0, 100)}`);
}
const seen = new Set(blockers.map(handledKey));
// "translate": the compared label is translated together with its other side, so the dictionary may not give the
// same Russian text two different Uzbek texts.
for (const h of handled.filter((x) => x.decision === "translate")) {
  const variants = new Set(dict.entries.filter((e) => e.ru === h.ru).map((e) => e.uz));
  if (variants.size > 1) errors.push(`«${h.ru}» is compared in ${h.file} but has ${variants.size} different Uzbek texts`);
}
// "keep" is for a person's input, the text of the task bank and an old text of the server only.
for (const h of handled) if (h.decision !== "translate" && !seen.has(handledKey(h))) warnings.push(`handled entry no longer in the source: ${handledKey(h).slice(0, 100)}`);

// 2. the dictionary against the source.
const ruSet = new Map();
for (const m of messages) ruSet.set(m.ru, m);
const apos = /['\u2019\u2018`\u00b4]/;
for (const e of dict.entries) {
  const where = `uz/${e.section}.json «${String(e.ru).slice(0, 50)}»`;
  if (!ruSet.has(e.ru)) { warnings.push(`${where}: not in the source any more`); continue; }
  if (e.keep) continue;
  if (e.ctx && !existsSync(path.join(root, e.ctx.split("#")[0]))) errors.push(`${where}: ctx file does not exist`);
  if (typeof e.uz !== "string" || !e.uz) { errors.push(`${where}: no uz`); continue; }
  if (!["draft", "edited", "approved"].includes(e.status)) errors.push(`${where}: status`);
  if (/^\s/.test(e.ru) !== /^\s/.test(e.uz) || /\s$/.test(e.ru) !== /\s$/.test(e.uz)) errors.push(`${where}: spaces at the edges differ from the Russian`);
  if (core.CYR.test(e.uz)) errors.push(`${where}: Cyrillic in uz`);
  if (apos.test(e.uz)) errors.push(`${where}: wrong apostrophe (use U+02BB after o/g, U+02BC elsewhere)`);
  if (/[oOgG]\u02bc/.test(e.uz)) errors.push(`${where}: o/g + U+02BC (must be U+02BB)`);
  if (/[^oOgG]\u02bb/.test(e.uz)) errors.push(`${where}: U+02BB after a letter other than o/g`);
  const plural = ruSet.get(e.ru).kind === "plural";
  if (plural) {
    const n = e.uz.split("|").length;
    if (n !== 1 && n !== 3) errors.push(`${where}: plural needs 1 or 3 forms`);
  } else {
    if (!core.sameSlots(e.ru, e.uz)) errors.push(`${where}: substitutions differ`);
    const stripped = e.uz.replace(/\{\d+\}/g, "");
    if (/[{}<>`$\\]/.test(stripped)) errors.push(`${where}: a bracket or a code character in uz`);
  }
}

// 3. messages with no translation.
const missingBySection = {};
for (const m of messages) {
  const hit = dict.lookup(m.ru, m.file, m.where);
  if (!hit) missingBySection[m.section] = (missingBySection[m.section] || 0) + 1;
}
const missingTotal = Object.values(missingBySection).reduce((a, b) => a + b, 0);
if (strict && missingTotal) errors.push(`${missingTotal} messages without a translation (UZ_STRICT=1)`);
else if (missingTotal) warnings.push(`${missingTotal} messages (of ${messages.length}) without a translation in ${Object.keys(missingBySection).length} sections`);

for (const w of warnings) console.log("warn:  " + w);
for (const e of errors) console.log("ERROR: " + e);
console.log(`i18n check: messages ${messages.length}, blockers ${blockers.length}, dictionary ${dict.entries.length}, errors ${errors.length}, warnings ${warnings.length}`);
process.exit(errors.length ? 1 : 0);
