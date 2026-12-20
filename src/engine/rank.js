'use strict';
/**
 * Ranking: given a new idea (summary + description) and a set of closed, not-done
 * Jira issues, score each old issue and explain why it matched.
 *
 * Score = BM25 on stemmed terms + a smaller BM25 on shared "concepts"
 * (so "SAML login" finds "Okta single sign-on"), with the summary weighted higher.
 */
const { tokenize, CONCEPT_LABEL } = require('./text');

const K1 = 1.2;
const B = 0.75;
const SUMMARY_BOOST = 2.5;
const CONCEPT_WEIGHT = 0.6;
const SINGLE_WORD_MIN = 5;

function bag(tokens, key, weight, into) {
  for (const t of tokens) {
    const k = key(t);
    if (!k) continue;
    into.set(k, (into.get(k) || 0) + weight);
  }
  return into;
}

/** Build the per-document term bags. doc = { summary, text } */
function docBags(doc) {
  const sumTok = tokenize(doc.summary);
  const bodyTok = tokenize(doc.text);
  const terms = new Map();
  const concepts = new Map();
  bag(sumTok, (t) => t.term, SUMMARY_BOOST, terms);
  bag(bodyTok, (t) => t.term, 1, terms);
  bag(sumTok, (t) => t.concept, SUMMARY_BOOST, concepts);
  bag(bodyTok, (t) => t.concept, 1, concepts);
  const words = new Map(); // term -> an original word, for explanations
  const termConcept = new Map();
  for (const t of sumTok.concat(bodyTok)) {
    if (!words.has(t.term)) words.set(t.term, t.word);
    if (t.concept) termConcept.set(t.term, t.concept);
  }
  let len = 0;
  for (const v of terms.values()) len += v;
  return { terms, concepts, words, termConcept, len };
}

function bm25Part(qMap, dMap, df, n, len, avg) {
  let score = 0;
  const hits = [];
  for (const [k] of qMap) {
    const tf = dMap.get(k);
    if (!tf) continue;
    const d = df.get(k) || 0;
    const idf = Math.log(1 + (n - d + 0.5) / (d + 0.5));
    const s = idf * ((tf * (K1 + 1)) / (tf + K1 * (1 - B + (B * len) / avg)));
    score += s;
    hits.push({ key: k, s });
  }
  return { score, hits };
}

/**
 * @param {{summary:string, text:string}} query
 * @param {Array<{key:string, summary:string, text:string}>} docs
 * @param {{limit?:number, minScore?:number}} opts
 */
function rank(query, docs, opts = {}) {
  const limit = opts.limit || 5;
  const prepared = docs.map((d) => ({ doc: d, ...docBags(d) }));
  const n = prepared.length || 1;
  const avg = prepared.reduce((a, p) => a + p.len, 0) / n || 1;
  const dfT = new Map();
  const dfC = new Map();
  for (const p of prepared) {
    for (const k of p.terms.keys()) dfT.set(k, (dfT.get(k) || 0) + 1);
    for (const k of p.concepts.keys()) dfC.set(k, (dfC.get(k) || 0) + 1);
  }
  const q = docBags({ summary: query.summary, text: query.text || '' });

  const results = prepared.map((p) => {
    const t = bm25Part(q.terms, p.terms, dfT, n, p.len, avg);
    const c = bm25Part(q.concepts, p.concepts, dfC, n, p.len, avg);
    const score = t.score + CONCEPT_WEIGHT * c.score;
    // Explanations: the strongest shared words, then shared concepts not already covered.
    const why = [];
    const seen = new Set();
    for (const h of t.hits.sort((a, b) => b.s - a.s)) {
      const raw = q.words.get(h.key) || h.key;
      const w = CONCEPT_LABEL[raw] || raw;
      if (seen.has(w)) continue;
      seen.add(w);
      why.push({ kind: 'word', label: w });
      if (why.length >= 4) break;
    }
    for (const h of c.hits.sort((a, b) => b.s - a.s)) {
      if (why.length >= 6) break;
      // Only call it a topic match if no exact word already explains it.
      if (t.hits.some((x) => q.termConcept.get(x.key) === h.key)) continue;
      const label = CONCEPT_LABEL[h.key] || h.key;
      if (seen.has(label)) continue;
      seen.add(label);
      why.push({ kind: 'topic', label });
    }
    // A lone shared word that many past ideas also use ("app", "mobile") says little; a rare one ("reorder") says a lot.
    const top = t.hits[0];
    const commonWord = !!top && (dfT.get(top.key) || 0) > Math.max(2, n * 0.05);
    return { key: p.doc.key, score, why, shared: why.length, commonWord };
  });

  const max = Math.max(0.0001, ...results.map((r) => r.score));
  const minScore = opts.minScore == null ? 1.5 : opts.minScore;
  return results
    .filter((r) => r.score >= minScore)
    // One plain shared word on its own (like "app" or "mobile") is not a match, unless it scores strongly.
    // A shared topic ("Alexa" and "smart speaker" are both voice assistants) still counts.
    .filter((r) => !(r.why.length === 1 && r.why[0].kind === 'word' && r.score < SINGLE_WORD_MIN && r.commonWord))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ shared, commonWord, ...r }) => ({ ...r, confidence: shared >= 2 ? confidenceLabel(r.score, max) : 'Possibly related' }));
}

/** One shared word ("office", "pricing") is never enough to call it the same idea. */
function confidenceLabel(score, max) {
  if (score >= 9) return 'Strong match';
  if (score >= 5) return 'Likely related';
  return 'Possibly related';
}

module.exports = { rank };
