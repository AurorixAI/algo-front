// Reads src and writes i18n/messages.json (for the translator) and prints the counts.
//   node i18n/extract.mjs            -> writes i18n/messages.json and i18n/blockers.json
// The same scan as the loader and the guard (core.cjs), so the list is exactly what the build replaces.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const core = require("./core.cjs");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function sourceFiles(dir = path.join(root, "src")) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full));
    else if (/\.tsx?$/.test(name) && !/\.d\.ts$/.test(name)) out.push(full);
  }
  return out;
}

export function scanAll() {
  const messages = [];
  const blockers = [];
  for (const full of sourceFiles()) {
    const rel = path.relative(root, full).split(path.sep).join("/");
    const r = core.scan(rel, readFileSync(full, "utf8"));
    messages.push(...r.messages);
    blockers.push(...r.blockers);
  }
  return { messages, blockers };
}

export function groupMessages(messages) {
  const map = new Map();
  for (const m of messages) {
    const key = `${m.ru}\u0000${m.section}`;
    let g = map.get(key);
    if (!g) {
      g = { ru: m.ru, kinds: [], section: m.section, where: [], at: [] };
      map.set(key, g);
    }
    if (!g.kinds.includes(m.kind)) g.kinds.push(m.kind);
    if (!g.where.includes(m.where)) g.where.push(m.where);
    g.at.push({ file: m.file, line: m.line, kind: m.kind, where: m.where, ...(m.slots.length ? { slots: m.slots } : {}) });
  }
  return [...map.values()].sort((a, b) => a.section.localeCompare(b.section) || a.ru.localeCompare(b.ru));
}

function count(list, pick) {
  const out = {};
  for (const x of list) out[pick(x)] = (out[pick(x)] || 0) + 1;
  return Object.fromEntries(Object.entries(out).sort());
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { messages, blockers } = scanAll();
  const grouped = groupMessages(messages);
  const summary = {
    occurrences: messages.length,
    unique: new Set(messages.map((m) => m.ru)).size,
    uniqueBySection: grouped.length,
    byKind: count(messages, (m) => m.kind),
    bySection: count(messages, (m) => m.section),
    blockersByKind: count(blockers, (b) => b.kind),
  };
  writeFileSync(path.join(root, "i18n/messages.json"), JSON.stringify({ summary, messages: grouped }, null, 1) + "\n");
  writeFileSync(path.join(root, "i18n/blockers.json"), JSON.stringify(blockers, null, 1) + "\n");
  console.log(JSON.stringify(summary, null, 1));
}
