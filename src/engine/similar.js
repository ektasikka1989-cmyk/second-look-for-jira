'use strict';
/**
 * Possible duplicates: two turned-down ideas in the same project whose titles share most of their words.
 * Exact copies (the same title) are folded already (engine/copies.js); this only suggests, never folds or merges.
 * The rule is fixed: at least two shared words, and at least half of all their title words shared.
 */
const { tokenize } = require('./text');

const MIN_SHARED = 2;
const MIN_OVERLAP = 0.5;
const MAX_PER_IDEA = 3;

function termsOf(summary) {
  const terms = new Map();
  for (const t of tokenize(summary)) if (!terms.has(t.term)) terms.set(t.term, t.word);
  return terms;
}

/** { shared: [words], overlap } for two titles, or null when they don't meet the rule. */
function titleMatch(a, b) {
  const ta = termsOf(a);
  const tb = termsOf(b);
  const shared = [...ta.keys()].filter((k) => tb.has(k));
  const union = new Set([...ta.keys(), ...tb.keys()]).size;
  const overlap = union ? shared.length / union : 0;
  if (shared.length < MIN_SHARED || overlap < MIN_OVERLAP) return null;
  return { shared: shared.map((k) => ta.get(k)), overlap };
}

/** Adds row.possibleDuplicates = [{ key, summary, shared }] to each idea (copies are skipped). Returns rows. */
function markPossibleDuplicates(rows) {
  const ideas = rows.filter((r) => !r.copyOf && r.summary);
  for (const r of rows) r.possibleDuplicates = [];
  for (let i = 0; i < ideas.length; i++) {
    for (let j = i + 1; j < ideas.length; j++) {
      const a = ideas[i];
      const b = ideas[j];
      if ((a.project || null) !== (b.project || null)) continue;
      if ((a.copies || []).includes(b.key) || (b.copies || []).includes(a.key)) continue;
      const m = titleMatch(a.summary, b.summary);
      if (!m) continue;
      a.possibleDuplicates.push({ key: b.key, summary: b.summary, shared: m.shared, overlap: m.overlap });
      b.possibleDuplicates.push({ key: a.key, summary: a.summary, shared: m.shared, overlap: m.overlap });
    }
  }
  for (const r of rows) {
    r.possibleDuplicates = r.possibleDuplicates.sort((x, y) => y.overlap - x.overlap || x.key.localeCompare(y.key)).slice(0, MAX_PER_IDEA).map(({ key, summary, shared }) => ({ key, summary, shared }));
  }
  return rows;
}

/** One line for screens and AI answers. */
function duplicateLine(row) {
  const d = (row && row.possibleDuplicates) || [];
  if (!d.length) return null;
  return `May be the same idea as ${d.map((x) => `${x.key} "${x.summary}"`).join(', ')} (the titles share ${d[0].shared.map((w) => `"${w}"`).join(', ')}). Check before reopening both.`;
}

module.exports = { markPossibleDuplicates, titleMatch, duplicateLine, MIN_SHARED, MIN_OVERLAP };
