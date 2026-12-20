'use strict';
// v40: colour by state, a tidier card, and two small report fixes. Nothing about the rules or writes changed.
const fs = require('fs');
const path = require('path');
const Module = require('module');
const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
let fails = 0;
let count = 0;
const ok = (c, m) => { count++; console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// Design tokens: each state has a soft tint and a coloured edge from Atlassian's accent tokens, never green.
const srcD = read('src', 'frontend', 'design.js');
const names = [];
const body = srcD.replace(/^export (const|function) (\w+)/gm, (all, kw, name) => { names.push(name); return `${kw} ${name}`; });
const mod = new Module('design');
mod._compile(`${body}\nmodule.exports = { ${names.join(', ')} };`, 'design.js');
const d = mod.exports;
const tints = d.STATE_ORDER.map((k) => d.STATE[k].tint);
const edges = d.STATE_ORDER.map((k) => d.STATE[k].edge);
ok(tints.every((t) => /^color\.background\.accent\.(blue|gray|yellow|purple)\.subtlest$/.test(t)) && new Set(tints).size === 4, `states: four different soft tints (${tints.join(', ')})`);
ok(edges.every((t) => /^color\.border\.accent\.(blue|gray|yellow|purple)$/.test(t)) && new Set(edges).size === 4, 'states: four different coloured edges');
ok(!tints.concat(edges).some((t) => /green/.test(t)), 'states: no green anywhere, because no state is a guarantee');
ok(d.STATE_ORDER.every((k) => d.STATE[k].tint.split('.')[3] === d.STATE[k].edge.split('.')[3]), "states: each state's tint and edge are the same colour");

// The card and tiles use those tokens; the state name is still written on every card.
const sl = read('src', 'frontend', 'secondlook.jsx');
const ui = read('src', 'frontend', 'ui.jsx');
const page = read('src', 'frontend', 'page.jsx');
ok(/cardOf\[row\.state\]/.test(sl) && /borderInlineStartColor: st\.edge/.test(sl) && /<StateTag state=\{row\.state\} \/>/.test(sl), 'card: coloured left edge by state, and the state lozenge with its name stays');
ok(/nowOf\[row\.state\]/.test(sl) && /assessOf\[row\.state\]/.test(sl), "card: the afterwards box and the assessment take the state's colour");
ok(/tint: STATE\[k\]\.tint, edge: STATE\[k\]\.edge/.test(sl) && /statBoxOf\(tint, edge\)/.test(ui), 'counters: each state count sits on its own tint');
ok(/elevation\.surface\.sunken/.test(page) && (page.match(/<Stage>/g) || []).length === 5, 'page: all five tabs sit on a soft grey stage');
ok(/heroBox/.test(ui) && /color\.background\.accent\.blue\.subtlest/.test(ui), 'page: the header has a soft blue band');
ok(/full && \(row\.closedHow \|\| row\.outcome\)/.test(sl) && /full && closer/.test(sl) && /full=\{details \|\| spotlight\}/.test(sl), 'card: how it was closed and who closed it show with Review evidence and on the suggested card, not on every card');

// C-01: the newest read always wins (the behaviour itself is checked in test/ui/v40race.test.js).
ok(/const mine = \+\+latest\.current/.test(sl) && /if \(!current\(\)\) return;\n\s+\/\/ Read-only/.test(sl), 'C-01: a slow read that finishes after a newer one is dropped');

// Health report: words, not internal keys, and no "by unknown".
const h = read('src', 'service', 'health.js');
ok(!/verdict "\$\{r\.verdict\}"/.test(h) && /verdictWords\(r\.verdict\)/.test(h), 'health: the find-prior-art answer is said in words, not as its internal key');
ok(!/Closed in Jira by \$\{r\.closedInJiraBy \|\| 'unknown'\}/.test(h) && /Jira did not record who closed it/.test(h), 'health: an imported item says Jira did not record who closed it, not "by unknown"');

// Nothing else moved: scopes and version.
const m = read('manifest.yml');
const scopes = (m.match(/^\s+-\s+'?([a-z:-]+)'?\s*$/gm) || []).map((s) => s.trim().replace(/^-\s+'?|'?$/g, '')).filter((s) => /:/.test(s));
ok(JSON.stringify(scopes.sort()) === JSON.stringify(['read:jira-user', 'read:jira-work', 'storage:app', 'write:jira-work']), 'manifest: the same four scopes');
ok(require('../src/version').APP_VERSION === '2.31.0' && JSON.parse(read('package.json')).version === '2.31.0', 'version: 2.31.0 in the app and package.json');

console.log(fails ? `v40: ${fails} of ${count} FAILED` : `v40: all passed (${count} checks)`);
process.exit(fails ? 1 : 0);
