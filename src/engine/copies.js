'use strict';
// Real backlogs hold the same idea twice (two people filed it, or the sample was loaded twice).
// One rule everywhere: the same wording in the same project is the same idea. The work item filed first
// (the lowest key number) is the idea; the others are its copies. Items in different projects stay separate.
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const projectOfKey = (k) => String(k || '').split('-')[0];
const keyNumber = (k) => { const n = Number(String(k || '').split('-')[1]); return Number.isFinite(n) ? n : Infinity; };
/** The idea a work item belongs to, or null when it has no summary (then it is its own idea). */
const ideaId = (summary, key) => { const n = norm(summary); return n ? `${projectOfKey(key)}|${n}` : null; };
/** Of two keys, the one filed first. */
const firstFiled = (a, b) => (keyNumber(a) <= keyNumber(b) ? a : b);

/** One entry per idea, in the order each idea first appears. The entry is the work item filed first;
    `copies` holds the keys of the others. */
function groupCopies(list, summaryOf, keyOf) {
  const groups = [];
  const by = new Map();
  for (const x of Array.isArray(list) ? list : []) {
    const id = ideaId(summaryOf(x), keyOf(x));
    const g = id ? by.get(id) : null;
    if (g) { g.items.push(x); continue; }
    const ng = { items: [x] };
    groups.push(ng);
    if (id) by.set(id, ng);
  }
  return groups.map(({ items }) => {
    const main = items.reduce((a, b) => (firstFiled(keyOf(a), keyOf(b)) === keyOf(a) ? a : b));
    return { ...main, copies: items.filter((x) => x !== main).map(keyOf) };
  });
}

/** Marks rows in place: copyOf is the key of the idea's first-filed work item, or null for the idea itself. */
function markCopies(rows) {
  const main = new Map();
  for (const r of rows) {
    const id = ideaId(r.summary, r.key);
    if (id) main.set(id, main.has(id) ? firstFiled(main.get(id), r.key) : r.key);
  }
  for (const r of rows) {
    const id = ideaId(r.summary, r.key);
    r.copyOf = id && main.get(id) !== r.key ? main.get(id) : null;
  }
  return rows;
}

module.exports = { groupCopies, markCopies, norm, ideaId, keyNumber, projectOfKey };
