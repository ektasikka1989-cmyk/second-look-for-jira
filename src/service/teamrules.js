'use strict';
/**
 * The admin's rules for what counts as "turned down" (see engine/rules.js), kept in the app's own storage.
 * Anyone can read them, because everyone's results depend on them. Only a Jira admin can change them: the app
 * asks Jira, as the person pressing Save, whether they have the "Administer Jira" permission. If Jira can't
 * answer, nothing is saved (fail closed).
 */
const { route } = require('@forge/api');
const { kvs } = require('@forge/kvs');
const svc = require('./jira');
const rules = require('../engine/rules');

const KEY = 'settings:turned-down-rules';

const unavailable = () => Object.assign(new Error("Second Look couldn't read your team's rules for what counts as turned down, so it stopped instead of using different rules. Nothing was changed. Try again in a minute."), { code: 'rules-unavailable', refusal: true, status: 503 });
const writeFailed = () => Object.assign(new Error("Second Look couldn't save the rules to its storage, so nothing was saved. Try again in a minute."), { code: 'rules-storage', refusal: true, status: 503 });
let saveStaleMs = 2 * 60 * 1000;

/**
 * (v31) Three different answers, never mixed up: no rules configured (the built-in list applies, as documented),
 * rules loaded, or storage unavailable. Unavailable throws: the built-in list is never used in place of saved
 * rules that couldn't be read.
 */
async function load() {
  let saved;
  try {
    saved = await kvs.get(KEY);
  } catch (e) {
    throw unavailable();
  }
  if (!saved || !saved.rules) return { state: 'none', rules: rules.EMPTY, updatedAt: null };
  return { state: 'loaded', rules: rules.normalizeRules(saved.rules).rules, updatedAt: saved.updatedAt || null };
}

/**
 * The create-only version key. If it is already there, either another save is running right now (refused) or
 * an earlier save took it and then failed to write the rules (the rules still show the old version). That one
 * is taken over once, atomically, after a short wait, so a failed save can't block saving for good.
 */
async function takeVersionLock(k) {
  try {
    await kvs.set(k, { at: Date.now() }, { keyPolicy: 'FAIL_IF_EXISTS', ttl: { value: 1, unit: 'DAYS' } });
    return;
  } catch (e) { /* taken, or storage failed: read it to tell which */ }
  let held;
  try { held = await kvs.get(k); } catch (e) { throw unavailable(); }
  if (!held) throw writeFailed();
  if (Date.now() - (held.at || 0) < saveStaleMs) throw Object.assign(new Error('Someone else is saving these rules right now, so nothing was saved. Reload the Setup tab and try again.'), { refusal: true, code: 'rules-changed' });
  try {
    await kvs.set(`${k}:takeover:${held.at || 0}`, { at: Date.now() }, { keyPolicy: 'FAIL_IF_EXISTS', ttl: { value: 1, unit: 'DAYS' } });
  } catch (e) {
    throw Object.assign(new Error('Someone else is saving these rules right now, so nothing was saved. Reload the Setup tab and try again.'), { refusal: true, code: 'rules-changed' });
  }
  try { await kvs.set(k, { at: Date.now() }, { ttl: { value: 1, unit: 'DAYS' } }); } catch (e) { throw writeFailed(); }
}

/** (v37) This site's real resolutions, read from Jira, and what each one means to Second Look under the current rules.
    Read-only. null when Jira could not be read, so the page can say so instead of showing a made-up list. */
async function resolutionsHere(who, current) {
  try {
    const list = await svc.jira(who, route`/rest/api/3/resolution`);
    if (!Array.isArray(list)) return null;
    const { outcomeOf } = require('../engine/decision');
    const r = current || (await load()).rules;
    return list.map((x) => ({ id: x.id, name: x.name, means: outcomeOf({ resolution: { name: x.name }, status: { name: 'Done', statusCategory: { key: 'done' } }, labels: [] }, r).outcome }));
  } catch (e) {
    return null;
  }
}

/** True only when Jira says this person has Administer Jira. Any error or unclear answer is false. */
async function isJiraAdmin(who) {
  try {
    const r = await svc.jira(who, route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
    return !!(r && r.permissions && r.permissions.ADMINISTER && r.permissions.ADMINISTER.havePermission === true);
  } catch (e) {
    return false;
  }
}

/** What the Setup tab shows: the rules, the sentence that sums them up, the built-in list, and whether you may edit. */
async function view(who) {
  const [{ rules: r, updatedAt, state }, canEdit, siteResolutions] = await Promise.all([load(), isJiraAdmin(who), resolutionsHere(who, null)]);
  const { DEAD_RESOLUTIONS } = require('../engine/decision');
  return { rules: r, state, text: rules.rulesText(r), updatedAt, canEdit, builtIn: { resolutions: DEAD_RESOLUTIONS, labels: ['wont-do', 'rejected', 'declined', 'cancelled', 'not-doing'] }, siteResolutions };
}

async function save(who, input) {
  if (!(await isJiraAdmin(who))) {
    throw Object.assign(new Error('Only a Jira admin can change what counts as turned down. Nothing was saved.'), { refusal: true });
  }
  const { baseUpdatedAt = null, ...fields } = input || {};
  const { rules: r, problems } = rules.normalizeRules(fields);
  if (problems.length) throw Object.assign(new Error(`Nothing was saved. ${problems.join(' ')}`), { refusal: true });
  // Two admins saving at once must not silently overwrite each other: a save names the version it started
  // from, and only one save can move on from each version (an atomic create-only key per version).
  let current;
  try { current = await kvs.get(KEY); } catch (e) { throw unavailable(); }
  const currentAt = (current && current.updatedAt) || null;
  if ((baseUpdatedAt || null) !== currentAt) {
    throw Object.assign(new Error('Someone changed these rules after you opened them, so nothing was saved. Reload the Setup tab and try again.'), { refusal: true, code: 'rules-changed' });
  }
  const lockK = `${KEY}:after:${currentAt || 'none'}`;
  await takeVersionLock(lockK);
  const updatedAt = new Date(Math.max(Date.now(), currentAt ? Date.parse(currentAt) + 1 : 0)).toISOString();
  try {
    await kvs.set(KEY, { rules: r, updatedAt });
  } catch (e) {
    // The rules weren't written: give the version key back so the next save isn't blocked.
    await kvs.delete(lockK).catch(() => null);
    throw writeFailed();
  }
  return { ok: true, rules: r, text: rules.rulesText(r), updatedAt };
}

module.exports = { load, save, view, isJiraAdmin, resolutionsHere, KEY, _setSaveStaleMs: (ms) => { saveStaleMs = ms; } };
