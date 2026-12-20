'use strict';
// The team's activity log: what Second Look did, who pressed it, and whether it came from a button or the AI.
// Stores only work item keys, account ids and times. When read, it is filtered through Jira as the viewer,
// so nobody sees an entry about work they can't open.
const { kvs } = require('@forge/kvs');

const K = 'activity:log';
const KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;
const TYPES = new Set(['note', 'followup', 'link']);

async function record({ type, key, newKey = null, by = null, via = 'button' }) {
  if (!TYPES.has(type) || !KEY_RE.test(String(key || ''))) return;
  try {
    const list = (await kvs.get(K)) || [];
    list.push({ type, key, newKey: KEY_RE.test(String(newKey || '')) ? newKey : null, by: by ? String(by).slice(0, 128) : null, via: via === 'ai' ? 'ai' : 'button', at: new Date().toISOString() });
    await kvs.set(K, list.slice(-100));
  } catch (e) {
    // The log is a nice-to-have: never let it stop the real action.
  }
}

// What happened after Second Look raised an idea, marked by a person: reopened, turned down again, or later.
const OUT = 'activity:outcomes';
const OUTCOMES = new Set(['reopened', 'turned-down-again', 'later']);

/** Saves an outcome on a work item, only if the person pressing the button can open that item in Jira. */
async function setOutcome(who, svc, { key, outcome, by = null }) {
  key = String(key || '').toUpperCase();
  if (!KEY_RE.test(key)) throw new Error('Bad work item key');
  if (outcome !== null && !OUTCOMES.has(outcome)) throw new Error('Unknown outcome');
  const found = await svc.search(who, `key = "${key}"`, ['summary'], 1).catch(() => []);
  if (!Array.isArray(found) || !found.some((i) => i && i.key === key)) throw new Error("You can't open that work item, so its outcome wasn't saved.");
  const all = (await kvs.get(OUT).catch(() => null)) || {};
  if (outcome === null) delete all[key];
  else all[key] = { outcome, by: by ? String(by).slice(0, 128) : null, at: new Date().toISOString() };
  const keys = Object.keys(all);
  if (keys.length > 300) keys.sort((a, b) => String(all[a].at).localeCompare(String(all[b].at))).slice(0, keys.length - 300).forEach((k) => delete all[k]);
  await kvs.set(OUT, all);
  return { key, outcome };
}

async function read(who, svc) {
  const list = ((await kvs.get(K).catch(() => null)) || []).slice().reverse();
  const marks = (await kvs.get(OUT).catch(() => null)) || {};
  if (!list.length) return { entries: [], outcomes: {} };
  const keys = [...new Set(list.flatMap((e) => [e.key, e.newKey]).filter((k) => KEY_RE.test(String(k || ''))))];
  const found = await svc.search(who, `key in (${keys.map((k) => `"${k}"`).join(', ')})`, ['summary'], keys.length).catch(() => []);
  const seen = new Map((Array.isArray(found) ? found : []).filter((i) => i && i.key).map((i) => [i.key, (i.fields && i.fields.summary) || '']));
  const entries = list
    .filter((e) => seen.has(e.key))
    .map((e) => ({ ...e, summary: seen.get(e.key), newKey: e.newKey && seen.has(e.newKey) ? e.newKey : null }));
  const outcomes = Object.fromEntries(Object.entries(marks).filter(([k]) => seen.has(k)).map(([k, v]) => [k, v.outcome]));
  return { entries, outcomes };
}

module.exports = { record, read, setOutcome, OUTCOMES };
