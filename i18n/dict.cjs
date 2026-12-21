"use strict";
// The Uzbek dictionary: i18n/uz/<section>.json, each a list of
//   { ru, uz, ctx?, where?, status: "draft" | "edited" | "approved", keep?: true }
// `ctx` is a file path (src/...) or `src/file#where` (the `where` of messages.json): the entry is used only there (the same Russian word meaning something else elsewhere).
// `keep: true` — data that is not translated (it goes to the server as is).
const fs = require("fs");
const path = require("path");

const DIR = path.join(__dirname, "uz");

function loadDictionary(dir = DIR) {
  const entries = [];
  const files = [];
  if (fs.existsSync(dir)) {
    for (const name of fs.readdirSync(dir).sort()) {
      if (!name.endsWith(".json")) continue;
      const full = path.join(dir, name);
      files.push(full);
      const list = JSON.parse(fs.readFileSync(full, "utf8"));
      for (const e of list) entries.push({ ...e, section: name.replace(/\.json$/, "") });
    }
  }
  const byRu = new Map();
  for (const e of entries) {
    if (!byRu.has(e.ru)) byRu.set(e.ru, []);
    byRu.get(e.ru).push(e);
  }
  // ctx: "src/file.tsx#where" (exact place) beats "src/file.tsx" beats no ctx.
  const lookup = (ru, file, where) => {
    const list = byRu.get(ru);
    if (!list) return null;
    return list.find((e) => where && e.ctx === `${file}#${where}`) || list.find((e) => e.ctx === file) || list.find((e) => !e.ctx) || null;
  };
  return { entries, files, lookup };
}

module.exports = { loadDictionary, DIR };
