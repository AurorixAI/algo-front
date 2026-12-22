"use strict";
/**
 * The one reader of the screens' source for the Uzbek build (UZ_SPEC §7).
 * `extract.mjs`, `check.mjs` and `loader.cjs` all use `scan()`, so what is counted is exactly what is replaced.
 *
 * A «message» is a Russian text the person sees: a string, a template (`У ${n} учеников` -> `У {0} учеников`),
 * a JSX element's children (`<p>У вас {n} уроков</p>` -> `У вас {0} уроков`), a JSX attribute, a plural call
 * (`pluralRu(n, "урок", "урока", "уроков")` -> `урок|урока|уроков`).
 * A «blocker» is a Cyrillic text the build cannot translate in place: a regex, a comparison, a concatenation,
 * a string method's argument, a type, a key. They are listed in `handled.json` with a decision.
 */
const fs = require("fs");
const path = require("path");
const ts = require("typescript");

let OPTS = null;
/** i18n/config.json (files left out of the Uzbek build) and i18n/handled.json (decisions on the blockers). */
function options() {
  if (!OPTS) {
    const read = (name, fallback) => {
      try { return JSON.parse(fs.readFileSync(path.join(__dirname, name), "utf8")); } catch (e) { return fallback; }
    };
    const config = read("config.json", { exclude: [], requiredKeep: [] });
    const handled = read("handled.json", []);
    OPTS = {
      config,
      handled,
      exclude: new Set(config.exclude.map((e) => e.file)),
      translate: new Set(handled.filter((h) => h.decision === "translate").map((h) => `${h.file}|${h.kind}|${h.ru}`)),
    };
  }
  return OPTS;
}

const CYR = /[\u0400-\u04FF]/;
const STRING_METHODS = new Set([
  "includes", "startsWith", "endsWith", "indexOf", "lastIndexOf", "replace", "replaceAll", "split", "match",
  "matchAll", "search", "localeCompare", "concat", "padStart", "padEnd", "normalize",
]);
const PLURAL_CALLS = new Set(["pluralRu"]);
const ENTITIES = {
  nbsp: "\u00a0", mdash: "\u2014", ndash: "\u2013", laquo: "\u00ab", raquo: "\u00bb", amp: "&", lt: "<", gt: ">",
  quot: '"', apos: "'", hellip: "\u2026", times: "\u00d7", rarr: "\u2192", larr: "\u2190", middot: "\u00b7",
  bull: "\u2022", minus: "\u2212", thinsp: "\u2009", ensp: "\u2002", emsp: "\u2003", copy: "\u00a9", check: "\u2713",
};

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, name) => {
    if (name[0] === "#") {
      const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    return Object.prototype.hasOwnProperty.call(ENTITIES, name) ? ENTITIES[name] : whole;
  });
}

/** The text a JSX text child really is (React's rule: lines trimmed, line breaks dropped). */
function cleanJsxText(text) {
  const lines = text.split(/\r\n|\n|\r/);
  let lastNonEmpty = 0;
  for (let i = 0; i < lines.length; i += 1) if (/[^ \t]/.test(lines[i])) lastNonEmpty = i;
  let out = "";
  for (let i = 0; i < lines.length; i += 1) {
    let line = lines[i].replace(/\t/g, " ");
    if (i !== 0) line = line.replace(/^ +/, "");
    if (i !== lines.length - 1) line = line.replace(/ +$/, "");
    if (line) {
      if (i !== lastNonEmpty) line += " ";
      out += line;
    }
  }
  return decodeEntities(out);
}

function sectionOf(file) {
  const parts = file.replace(/\\/g, "/").replace(/^src\//, "").split("/");
  if (parts[0] === "app") return parts.length > 2 ? `app-${parts[1].replace(/[\[\]()]/g, "")}` : "app-root";
  if (parts[0] === "components") return parts.length > 2 ? `components-${parts[1]}` : "components";
  return parts[0];
}

function lineOf(sf, pos) {
  return sf.getLineAndCharacterOfPosition(pos).line + 1;
}

function skipWrappers(node) {
  let cur = node;
  while (cur.parent && (ts.isParenthesizedExpression(cur.parent) || ts.isAsExpression(cur.parent)
    || ts.isNonNullExpression(cur.parent) || ts.isSatisfiesExpression(cur.parent) || ts.isTypeAssertionExpression(cur.parent))) {
    cur = cur.parent;
  }
  return cur;
}

/** Why this Cyrillic text cannot be translated in place (or null: it is a message). */
function blockerKind(node) {
  for (let a = node.parent; a; a = a.parent) {
    if (ts.isLiteralTypeNode(a) || ts.isTypeNode(a)) return "тип";
    if (ts.isImportDeclaration(a) || ts.isExportDeclaration(a)) return "импорт";
  }
  const cur = skipWrappers(node);
  const p = cur.parent;
  if (!p) return null;
  if (ts.isBinaryExpression(p)) {
    const op = p.operatorToken.kind;
    if ([ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken,
      ts.SyntaxKind.ExclamationEqualsToken, ts.SyntaxKind.LessThanToken, ts.SyntaxKind.GreaterThanToken,
      ts.SyntaxKind.LessThanEqualsToken, ts.SyntaxKind.GreaterThanEqualsToken].includes(op)) return "сравнение";
    if (op === ts.SyntaxKind.PlusToken || op === ts.SyntaxKind.PlusEqualsToken) return "склейка";
    if (op === ts.SyntaxKind.InKeyword) return "ключ";
    return null;
  }
  if (ts.isCaseClause(p)) return "сравнение";
  if (ts.isElementAccessExpression(p) && p.argumentExpression === cur) return "ключ";
  if (ts.isComputedPropertyName(p)) return "ключ";
  if ((ts.isPropertyAssignment(p) || ts.isPropertyDeclaration(p) || ts.isEnumMember(p) || ts.isMethodDeclaration(p)
    || ts.isPropertySignature(p)) && p.name === cur) return "ключ";
  if (ts.isPropertyAccessExpression(p) && p.expression === cur && STRING_METHODS.has(p.name.text)) return "метод строки";
  if (ts.isCallExpression(p) && p.arguments.includes(cur) && ts.isPropertyAccessExpression(p.expression)
    && STRING_METHODS.has(p.expression.name.text)) {
    // the replacement of replace() is a message; the thing looked for is not
    const name = p.expression.name.text;
    if ((name === "replace" || name === "replaceAll") && p.arguments.indexOf(cur) >= 1) return null;
    return "метод строки";
  }
  if ((ts.isCallExpression(p) || ts.isNewExpression(p)) && p.arguments && p.arguments.includes(cur)
    && ts.isIdentifier(p.expression) && p.expression.text === "RegExp") return "регулярка";
  if (ts.isTaggedTemplateExpression(p) && p.template === cur) return "тег-шаблон";
  return null;
}

function whereOf(node) {
  const cur = skipWrappers(node);
  const p = cur.parent;
  const callName = (call) => {
    const e = call.expression;
    return ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : "вызов";
  };
  let where = "выражение";
  if (!p) return where;
  if (ts.isPropertyAssignment(p)) where = `поле ${p.name.getText()}`;
  else if (ts.isCallExpression(p)) where = `вызов ${callName(p)}`;
  else if (ts.isVariableDeclaration(p)) where = `константа ${p.name.getText()}`;
  else if (ts.isReturnStatement(p)) where = "возврат";
  else if (ts.isConditionalExpression(p) || ts.isBinaryExpression(p)) {
    const q = skipWrappers(p).parent;
    where = q && ts.isJsxExpression(q) ? "выражение в разметке" : "условие";
  } else if (ts.isArrayLiteralExpression(p)) where = "список";
  else if (ts.isJsxExpression(p)) where = "выражение в разметке";
  else if (ts.isThrowStatement(p) || ts.isNewExpression(p)) where = "ошибка";
  return where;
}

function tagWhere(tag) {
  const name = tag.replace(/^.*\./, "");
  if (/^h[1-6]$/.test(name) || /Title|Heading/.test(name)) return "заголовок";
  if (name === "button" || /Button/.test(name)) return "кнопка";
  if (name === "label" || /Label/.test(name)) return "подпись";
  if (name === "a" || name === "Link") return "ссылка";
  if (name === "th") return "заголовок колонки";
  if (name === "option") return "пункт списка";
  return `текст <${name}>`;
}

/**
 * @returns {{messages: object[], blockers: object[], items: object[]}}
 * Every message has: kind, ru, line, where, plus what the loader needs (range, slots).
 */
function scan(file, text) {
  const opts = options();
  const relName = file.replace(/\\/g, "/");
  if (opts.exclude.has(relName)) return { messages: [], blockers: [], items: [] };
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, /\.tsx$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const items = [];
  const blockers = [];
  const rel = file.replace(/\\/g, "/");
  const snippet = (pos) => text.slice(text.lastIndexOf("\n", pos) + 1, text.indexOf("\n", pos) === -1 ? text.length : text.indexOf("\n", pos)).trim().slice(0, 140);

  const addBlocker = (kind, ru, node) => {
    const start = node.getStart(sf);
    blockers.push({ file: rel, line: lineOf(sf, start), kind, ru, code: snippet(start) });
  };
  const bad = (ru) => /\{\d+\}/.test(ru);
  // A comparison with our OWN label is translated together with the label (decision "translate" in handled.json).
  const blocked = (kind, ru) => (kind && opts.translate.has(`${rel}|${kind}|${ru}`) ? null : kind);

  function visit(node) {
    // --- plural call with literal forms
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && PLURAL_CALLS.has(node.expression.text)) {
      const args = node.arguments;
      let forms = null;
      let range = null;
      let arrayForm = false;
      if (args.length === 2 && ts.isArrayLiteralExpression(args[1]) && args[1].elements.length === 3
        && args[1].elements.every((e) => ts.isStringLiteralLike(e))) {
        forms = args[1].elements.map((e) => e.text); range = [args[1].getStart(sf), args[1].end]; arrayForm = true;
      } else if (args.length === 4 && args.slice(1).every((e) => ts.isStringLiteralLike(e))) {
        forms = args.slice(1).map((e) => e.text); range = [args[1].getStart(sf), args[3].end];
      }
      if (forms && forms.some((f) => CYR.test(f))) {
        items.push({ kind: "plural", ru: forms.join("|"), start: range[0], end: range[1], line: lineOf(sf, range[0]), where: "число и слово", forms, arrayForm, slots: [] });
        visit(node.expression); visit(args[0]);
        return;
      }
    }
    // --- regex
    if (ts.isRegularExpressionLiteral(node)) {
      if (CYR.test(node.text)) addBlocker("регулярка", node.text, node);
      return;
    }
    // --- JSX element / fragment
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) {
      const children = node.children;
      const parts = [];
      const slots = [];
      let cyr = false;
      const owned = new Set();
      for (const child of children) {
        if (ts.isJsxText(child)) {
          const t = cleanJsxText(text.slice(child.pos, child.end));
          if (t) parts.push({ t }); if (CYR.test(t)) cyr = true;
        } else if (ts.isJsxExpression(child) && !child.expression) {
          // comment only: nothing
        } else if (ts.isJsxExpression(child) && child.expression && !child.dotDotDotToken
          && (ts.isStringLiteral(child.expression) || ts.isNoSubstitutionTemplateLiteral(child.expression))
          && !blockerKind(child.expression)) {
          const t = child.expression.text;
          parts.push({ t }); if (CYR.test(t)) cyr = true;
        } else {
          parts.push({ slot: slots.length }); slots.push(child); owned.add(child);
        }
      }
      if (cyr) {
        let ru = "";
        for (const p of parts) ru += p.t !== undefined ? p.t : `{${p.slot}}`;
        const tagNode = ts.isJsxElement(node) ? node.openingElement.tagName.getText(sf) : "";
        const start = children.pos;
        const end = children.end;
        if (parts.some((p) => p.t !== undefined && bad(p.t))) addBlocker("скобки", ru, node);
        else {
          items.push({
            kind: "jsx", ru, start, end, line: lineOf(sf, node.getStart(sf)), where: tagNode ? tagWhere(tagNode) : "текст <>",
            slots: slots.map((s) => ({ start: s.pos, end: s.end, src: s.getText(sf).replace(/\s+/g, " ").slice(0, 80) })),
          });
        }
        if (ts.isJsxElement(node)) {
          node.openingElement.attributes.forEachChild(visit);
        }
        for (const s of slots) visit(s);
        return;
      }
    }
    // --- JSX attribute with a plain string
    if (ts.isJsxAttribute(node) && node.initializer && ts.isStringLiteral(node.initializer)) {
      const lit = node.initializer;
      if (CYR.test(lit.text)) {
        const raw = lit.getText(sf);
        items.push({
          kind: "attr", ru: decodeEntities(lit.text), start: lit.getStart(sf), end: lit.end, line: lineOf(sf, lit.getStart(sf)),
          where: `атрибут ${node.name.getText(sf)}`, slots: [], rawHasEntity: /&/.test(raw),
        });
      }
      return;
    }
    // --- template with substitutions
    if (ts.isTemplateExpression(node)) {
      const statics = [node.head.text, ...node.templateSpans.map((s) => s.literal.text)];
      if (statics.some((s) => CYR.test(s))) {
        let ru = statics[0];
        node.templateSpans.forEach((span, i) => { ru += `{${i}}` + statics[i + 1]; });
        const bk = blocked(blockerKind(node), ru);
        if (bk) addBlocker(bk, ru, node);
        else if (statics.some(bad)) addBlocker("скобки", ru, node);
        else {
          items.push({
            kind: "template", ru, start: node.getStart(sf), end: node.end, line: lineOf(sf, node.getStart(sf)), where: whereOf(node),
            slots: node.templateSpans.map((s) => ({ start: s.expression.getStart(sf), end: s.expression.end, src: s.expression.getText(sf).replace(/\s+/g, " ").slice(0, 80) })),
          });
        }
      }
      node.templateSpans.forEach((s) => visit(s.expression));
      return;
    }
    // --- plain strings
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (CYR.test(node.text)) {
        const bk = blocked(blockerKind(node), node.text);
        if (bk) addBlocker(bk, node.text, node);
        else if (bad(node.text)) addBlocker("скобки", node.text, node);
        else {
          items.push({ kind: "string", ru: node.text, start: node.getStart(sf), end: node.end, line: lineOf(sf, node.getStart(sf)), where: whereOf(node), slots: [] });
        }
      }
      return;
    }
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (ts.isIdentifier(node) && CYR.test(node.text)) { addBlocker("ключ (идентификатор)", node.text, node); return; }
    ts.forEachChild(node, visit);
  }
  visit(sf);

  const file0 = rel;
  const messages = items.map((it) => ({
    kind: it.kind, ru: it.ru, file: file0, line: it.line, where: it.where, section: sectionOf(file0),
    slots: it.slots.map((s) => s.src),
  }));
  items.sort((a, b) => a.start - b.start || b.end - a.end);
  return { messages, blockers, items };
}

// ---------------------------------------------------------------- loader side

const APOS = /['\u2019\u2018\u0060\u00b4]/;

/** Split a translated text into [{t}|{slot}] pieces. */
function pieces(uz) {
  const out = [];
  const re = /\{(\d+)\}/g;
  let last = 0;
  let m;
  while ((m = re.exec(uz))) {
    if (m.index > last) out.push({ t: uz.slice(last, m.index) });
    out.push({ slot: Number(m[1]) });
    last = m.index + m[0].length;
  }
  if (last < uz.length) out.push({ t: uz.slice(last) });
  return out;
}

function placeholderList(s) {
  return (s.match(/\{\d+\}/g) || []).sort();
}

function sameSlots(ru, uz) {
  const a = placeholderList(ru).join(",");
  const b = placeholderList(uz).join(",");
  return a === b;
}

function escTemplate(t) {
  return t.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
}

/**
 * Rewrite one file for the Uzbek build.
 * lookup(ru, file, where) -> {uz, keep} | null.  `mark` wraps a missing translation in ⟦ ⟧.
 */
function transform(file, text, lookup, mark) {
  const { items } = scan(file, text);
  if (!items.length) return { code: text, replaced: 0, missing: 0 };
  let replaced = 0;
  let missing = 0;

  function directChildren(list, s, e) {
    const out = [];
    let lastEnd = -1;
    for (const it of list) {
      if (it.start >= s && it.end <= e && it.start >= lastEnd) { out.push(it); lastEnd = it.end; }
    }
    return out;
  }

  function renderSpan(s, e) {
    let out = "";
    let pos = s;
    for (const it of directChildren(items, s, e)) {
      out += text.slice(pos, it.start) + renderItem(it);
      pos = it.end;
    }
    return out + text.slice(pos, e);
  }

  function slotSource(it, i) {
    const s = it.slots[i];
    return renderSpan(s.start, s.end);
  }

  function translated(it) {
    const hit = lookup(it.ru, file, it.where);
    if (hit && hit.keep) return { uz: it.ru, keep: true };
    if (hit && hit.uz) { replaced += 1; return { uz: hit.uz }; }
    missing += 1;
    if (!mark) return { uz: it.ru, keep: true };
    if (it.kind === "plural") return { uz: it.forms.map((f) => `\u27e6${f}\u27e7`).join("|") };
    return { uz: `\u27e6${it.ru}\u27e7` };
  }

  function renderItem(it) {
    const tr = translated(it);
    if (tr.keep) return renderOriginal(it);
    const uz = tr.uz;
    if (it.kind === "string") return JSON.stringify(uz);
    if (it.kind === "attr") {
      return /["&\n\\]/.test(uz) ? `{${JSON.stringify(uz)}}` : `"${uz}"`;
    }
    if (it.kind === "plural") {
      let forms = uz.split("|");
      if (forms.length === 1) forms = [forms[0], forms[0], forms[0]];
      const q = forms.map((f) => JSON.stringify(f));
      return it.arrayForm ? `[${q.join(", ")}]` : q.join(", ");
    }
    if (it.kind === "template") {
      let out = "`";
      for (const p of pieces(uz)) out += p.t !== undefined ? escTemplate(p.t) : "${" + slotSource(it, p.slot) + "}";
      return out + "`";
    }
    if (it.kind === "jsx") {
      let out = "";
      for (const p of pieces(uz)) {
        if (p.t !== undefined) out += /[{}<>&]|^\s*$/.test(p.t) ? `{${JSON.stringify(p.t)}}` : p.t;
        else out += slotSource(it, p.slot);
      }
      return out;
    }
    throw new Error("unknown kind " + it.kind);
  }

  function renderOriginal(it) {
    // The text stays as written, but nested messages inside its slots are still translated.
    if (it.kind === "string" || it.kind === "attr" || it.kind === "plural") return text.slice(it.start, it.end);
    if (it.kind === "template" || it.kind === "jsx") {
      let out = "";
      let pos = it.start;
      for (let i = 0; i < it.slots.length; i += 1) {
        out += text.slice(pos, it.slots[i].start) + slotSource(it, i);
        pos = it.slots[i].end;
      }
      return out + text.slice(pos, it.end);
    }
    return text.slice(it.start, it.end);
  }

  const code = renderSpan(0, text.length);
  return { code, replaced, missing };
}

module.exports = { options, CYR, scan, transform, sectionOf, pieces, sameSlots, placeholderList, APOS, cleanJsxText };
