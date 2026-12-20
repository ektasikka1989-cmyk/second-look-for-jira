'use strict';
/**
 * Which project a request is about. A scoped request never widens to every project:
 * a missing or malformed key fails closed with a plain message instead.
 */
const PROJECT_RE = /^[A-Z][A-Z0-9_]{1,30}$/;
const ALL = 'all_accessible_projects';

const clean = (v) => (v === undefined || v === null ? '' : String(v).trim());

/**
 * For the weekly review (find-revisit-candidates).
 * scope "project" (or no scope) needs a valid project key, from the input or the Jira context.
 * scope "all_accessible_projects" is the only way to look across every project the person can see.
 * Returns { mode: 'project', projectKey } | { mode: 'all' } | { error, code }.
 */
function reviewScope(payload = {}) {
  const scope = clean(payload.scope).toLowerCase();
  const given = clean(payload.projectKey);
  const fromContext = clean(payload.context && payload.context.jira && payload.context.jira.projectKey);
  if (scope && scope !== 'project' && scope !== ALL && scope !== 'all') {
    return { code: 'bad-scope', error: `"${clean(payload.scope).slice(0, 40)}" is not a scope Second Look knows. Use project (with a project key) or ${ALL}.` };
  }
  if (scope === ALL || scope === 'all') {
    if (given) return { code: 'both', error: `You asked for all projects and for ${given.slice(0, 40)} at once. Ask for one project, or for all projects you can see.` };
    return { mode: 'all' };
  }
  if (given) {
    if (!PROJECT_RE.test(given)) return { code: 'bad-key', error: `"${given.slice(0, 40)}" isn't a valid project key. A key looks like ABC or SLJD.` };
    return { mode: 'project', projectKey: given };
  }
  if (fromContext && PROJECT_RE.test(fromContext)) return { mode: 'project', projectKey: fromContext };
  return { code: 'no-key', error: 'Which project should I review? Give a project key such as ABC, or ask for all projects you can see.' };
}

/** For searches where every visible project is a fair default (Check an idea, find-prior-art): no key means all, a bad key fails. */
function optionalScope(raw) {
  const given = clean(raw);
  if (!given) return { mode: 'all' };
  if (!PROJECT_RE.test(given)) return { code: 'bad-key', error: `"${given.slice(0, 40)}" isn't a valid project key. A key looks like ABC or SLJD.` };
  return { mode: 'project', projectKey: given };
}

/** Plain words for the effective scope, shown in every answer. */
const scopeText = (s) => (s && s.mode === 'project' ? `project ${s.projectKey} only` : 'all projects you can see');

module.exports = { reviewScope, optionalScope, scopeText, PROJECT_RE, ALL };
