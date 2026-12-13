// ALGO-80 48.11: the words of the server carry a non-breaking hyphen (U+2011) and a non-breaking space (U+00A0): the look does not break «7-Б» and «строка 5».
// A test never compares the words of the server with a literal typed with the plain characters: BOTH sides go through `plain` (what the person reads is the same), or the expected value is taken from the sample itself.
const plain = (s) => String(s ?? "").replace(/[‑‐‒]/g, "-").replace(/[\s  ]+/g, " ").trim();
/** The same without touching the line breaks (for a CSV / a text with lines). */
const norm = (s) => String(s ?? "").replace(/[\u2011\u2010\u2012]/g, "-").replace(/[\u00a0\u202f]/g, " ");
module.exports = { plain, norm };
