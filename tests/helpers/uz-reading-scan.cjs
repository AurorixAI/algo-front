// The scan of the UZ guard (LESSONS 352, 355): the places of `src` that READ a text, found by the TREE of the parser, not by lines of text.  Used by `tests/uz-c4-guard.test.cjs`.
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.join(__dirname, "..", "..");
const CYR = /[А-Яа-яЁё]/;
const READERS = new Set(["test", "exec", "match", "matchAll", "search", "includes", "startsWith", "endsWith", "indexOf", "lastIndexOf", "split", "replace", "replaceAll"]);
const CUTTERS = new Set(["split", "indexOf", "lastIndexOf", "includes", "startsWith", "endsWith"]);
const SIGNS = new Set([": ", " · ", " — ", " – ", " - ", ":", "·", "—", "–"]);
const LABEL_WORD = /(label|name|title|text|month|period|sentence|reason|message|line|caption)/i;
const DIGIT_ONLY = /^\^?\\d$/;          // `/\d/` and `/^\d/`: «there is a digit in the label» (a shape check such as `/^\d{4}-\d{2}$/` of a key is not a decision about words)

function sources() {
  const files = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
    }
  })(path.join(root, "src"));
  return files.sort();
}

const isLiteral = (node) => Boolean(node) && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node));
const hasCyrillic = (node) => Boolean(node) && ((isLiteral(node) && CYR.test(node.text))
  || (ts.isRegularExpressionLiteral(node) && CYR.test(node.text))
  || (ts.isTemplateExpression(node) && CYR.test(node.getText().replace(/\$\{[^}]*\}/g, ""))));
const cyrillicArray = (node) => Boolean(node) && ts.isArrayLiteralExpression(node) && node.elements.some(hasCyrillic);

/** The places of ONE source that read a text, as `{ kind, file, line }` (the line is the first line of the node, trimmed). */
function scanSource(name, text) {
  const found = [];
  const tree = ts.createSourceFile(name, text, ts.ScriptTarget.ES2020, true, name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lines = text.split("\n");
  const add = (node, kind) => {
    const at = tree.getLineAndCharacterOfPosition(node.getStart()).line;
    found.push({ kind, file: name, line: lines[at].trim().slice(0, 170) });
  };
  (function visit(node) {
    if (ts.isRegularExpressionLiteral(node) && CYR.test(node.text)) add(node, "regex");
    if (ts.isNewExpression(node) && node.expression.getText() === "RegExp" && node.arguments?.some(hasCyrillic)) add(node, "regex");
    if (ts.isBinaryExpression(node) && /^(===|!==|==|!=)$/.test(node.operatorToken.getText()) && (hasCyrillic(node.left) || hasCyrillic(node.right))) add(node, "compare");
    if (ts.isCaseClause(node) && hasCyrillic(node.expression)) add(node, "case");
    if (ts.isElementAccessExpression(node) && hasCyrillic(node.argumentExpression)) add(node, "key");
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const name = node.expression.name.text;
      const first = node.arguments[0];
      if (READERS.has(name) && (hasCyrillic(first) || (name === "includes" && cyrillicArray(node.expression.expression)))) add(node, "call");
      else if (CUTTERS.has(name) && isLiteral(first) && SIGNS.has(first.text)) add(node, "sign");
      else if (name === "split" && first && ts.isRegularExpressionLiteral(first) && /[:·—–]/.test(first.text) && !CYR.test(first.text)) add(node, "sign");
      else if (name === "test" && ts.isRegularExpressionLiteral(node.expression.expression) && DIGIT_ONLY.test(node.expression.expression.text.replace(/^\/|\/[a-z]*$/g, "")) && first && LABEL_WORD.test(first.getText())) add(node, "digit");
    }
    ts.forEachChild(node, visit);
  })(tree);
  return found;
}

/** Every place of `src`. */
const scan = () => {
  const seen = new Set();          // one entry per LINE and list: a regular expression and the call that uses it on one line are one place
  return sources().flatMap((file) => scanSource(path.relative(root, file), fs.readFileSync(file, "utf8"))).filter((hit) => {
    const id = `${hit.file}\u0000${hit.line}\u0000${hit.kind === "sign" ? "sign" : "read"}`;
    return seen.has(id) ? false : (seen.add(id), true);
  });
};


module.exports = { root, scan, scanSource, sources };
