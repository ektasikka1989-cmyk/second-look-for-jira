'use strict';
/**
 * Team rules for what counts as "turned down", set by a Jira admin on the Setup tab and kept in the app's own storage.
 * The built-in list stays; an admin can add resolution names and labels their team uses, and stop counting a
 * built-in resolution name. The rules apply to the whole request that loaded them (AsyncLocalStorage), so two people
 * on two requests never see each other's half-loaded rules.
 */
const { AsyncLocalStorage } = require('async_hooks');
const crypto = require('crypto');

const store = new AsyncLocalStorage();
const EMPTY = Object.freeze({ resolutions: [], labels: [], ignoreResolutions: [] });
const LABEL_RE = /^[A-Za-z0-9_.:-]{1,50}$/;
const MAX_EACH = 20;

const clean = (s) => String(s || '').replace(/[\u0000-\u001f"\\]/g, '').replace(/\s+/g, ' ').trim();

/** Tidies what an admin typed: trimmed, de-duplicated (ignoring case), at most 20 of each. Returns { rules, problems }. */
function normalizeRules(input) {
  const src = input || {};
  const problems = [];
  const list = (v) => (Array.isArray(v) ? v : String(v || '').split(/[,\n]/));
  const uniq = (arr) => {
    const seen = new Set();
    return arr.filter((x) => { const k = x.toLowerCase(); if (!x || seen.has(k)) return false; seen.add(k); return true; });
  };
  const names = (v, what) => {
    const out = uniq(list(v).map(clean).filter(Boolean));
    const bad = out.filter((x) => x.length > 60);
    if (bad.length) problems.push(`${what} names can be at most 60 characters: ${bad.join(', ')}`);
    const ok = out.filter((x) => x.length <= 60);
    if (ok.length > MAX_EACH) problems.push(`Only the first ${MAX_EACH} ${what} names were kept.`);
    return ok.slice(0, MAX_EACH);
  };
  const labels = uniq(list(src.labels).map((x) => String(x || '').trim()).filter(Boolean));
  const badLabels = labels.filter((l) => !LABEL_RE.test(l));
  if (badLabels.length) problems.push(`Labels can only use letters, numbers and . _ : - (no spaces): ${badLabels.join(', ')}`);
  const goodLabels = labels.filter((l) => LABEL_RE.test(l));
  if (goodLabels.length > MAX_EACH) problems.push(`Only the first ${MAX_EACH} labels were kept.`);
  return {
    rules: { resolutions: names(src.resolutions, 'resolution'), labels: goodLabels.slice(0, MAX_EACH), ignoreResolutions: names(src.ignoreResolutions, 'ignored resolution') },
    problems,
  };
}

/** The rules for this request, or the empty set (built-in list only). */
function current() {
  return store.getStore() || EMPTY;
}

/** Runs fn with these rules in force for everything it calls. */
function run(rules, fn) {
  return store.run(rules && typeof rules === 'object' ? { ...EMPTY, ...rules } : EMPTY, fn);
}

/** A short fingerprint of the rules, so a saved scan made under other rules is never shown as current. */
function rulesHash(rules) {
  const r = rules || current();
  return crypto.createHash('sha256').update(JSON.stringify([r.resolutions, r.labels, r.ignoreResolutions].map((a) => (a || []).map((x) => x.toLowerCase()).sort()))).digest('hex').slice(0, 12);
}

const isEmpty = (r) => !r || (!(r.resolutions || []).length && !(r.labels || []).length && !(r.ignoreResolutions || []).length);

/** One sentence for screens and the write-up. */
function rulesText(r) {
  if (isEmpty(r)) return 'Using the built-in list only.';
  const parts = [];
  if (r.resolutions.length) parts.push(`also counts the resolution${r.resolutions.length === 1 ? '' : 's'} ${r.resolutions.map((x) => `"${x}"`).join(', ')}`);
  if (r.labels.length) parts.push(`also counts the label${r.labels.length === 1 ? '' : 's'} ${r.labels.map((x) => `"${x}"`).join(', ')}`);
  if (r.ignoreResolutions.length) parts.push(`no longer counts ${r.ignoreResolutions.map((x) => `"${x}"`).join(', ')}`);
  return `Your admin's rules: Second Look ${parts.join('; ')}.`;
}

module.exports = { normalizeRules, current, run, rulesHash, rulesText, isEmpty, EMPTY, LABEL_RE };
