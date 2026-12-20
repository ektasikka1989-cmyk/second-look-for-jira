'use strict';
/**
 * Text helpers for Second Look: turning Jira text into comparable "concepts".
 * No AI and no paid services: plain normalisation, light stemming and a
 * hand-made list of words that mean the same thing.
 */

const STOPWORDS = new Set((
  'a about above after again against all also am an and any are as at be because been before being below ' +
  'between both but by can could did do does doing down during each few for from further had has have having he ' +
  'her here hers him his how i if in into is it its itself just let me more most my no nor not of off on once only ' +
  'or other our ours out over own same she should so some such than that the their theirs them then there these they ' +
  'this those through to too under until up very was we were what when where which while who whom why will with would ' +
  'you your yours add adding added allow allows make makes making need needs needed want wants new support supports ' +
  'feature please use using used get gets able ability should could would via per etc like e g ie eg team teams user users ' +
  'customer customers work item items ticket tickets issue issues request requests option options way ways'
).split(/\s+/));

// Multi-word phrases are joined before tokenising so they survive as one token.
const PHRASES = [
  ['single sign on', 'sso'], ['single sign-on', 'sso'], ['sign in with', 'sso'], ['log in with', 'sso'],
  ['login with', 'sso'], ['one click login', 'sso'], ['one-click login', 'sso'], ['google workspace', 'sso'], ['google account', 'sso'], ['microsoft account', 'sso'], ['company account', 'sso'], ['identity provider', 'idp'], ['two factor', 'mfa'], ['two-factor', 'mfa'], ['2fa', 'mfa'],
  ['multi factor', 'mfa'], ['multi-factor', 'mfa'], ['dark mode', 'darkmode'], ['dark theme', 'darkmode'],
  ['night mode', 'darkmode'], ['push notification', 'pushnotif'], ['push notifications', 'pushnotif'],
  ['screen reader', 'screenreader'], ['machine learning', 'ml'], ['artificial intelligence', 'ai'],
  ['chat bot', 'chatbot'], ['real time', 'realtime'], ['real-time', 'realtime'], ['white label', 'whitelabel'],
  ['white-label', 'whitelabel'], ['self hosted', 'selfhost'], ['self-hosted', 'selfhost'], ['on prem', 'selfhost'],
  ['on-prem', 'selfhost'], ['on premise', 'selfhost'], ['on-premise', 'selfhost'], ['on premises', 'selfhost'],
  ['data retention', 'retention'], ['right to be forgotten', 'erasure'], ['e-mail', 'email'], ['e mail', 'email'],
  ['sign up', 'signup'], ['sign-up', 'signup'], ['check out', 'checkout'], ['buy now pay later', 'bnpl'],
  ['pay later', 'bnpl'], ['public api', 'publicapi'], ['open api', 'publicapi'], ['rate limit', 'ratelimit'],
  ['rate limiting', 'ratelimit'], ['off line', 'offline'], ['no internet', 'offline'], ['without internet', 'offline'],
  ['low bandwidth', 'offline'], ['web hook', 'webhook'], ['web hooks', 'webhook'], ['ms teams', 'msteams'],
  ['microsoft teams', 'msteams'], ['google sheets', 'spreadsheet'], ['excel export', 'export spreadsheet'],
  ['key value', 'kv'], ['user interface', 'ui'], ['read only', 'readonly'], ['read-only', 'readonly'],
];

// Groups of words that mean (roughly) the same thing. The first entry names the concept.
const CONCEPTS = [
  ['sso', 'saml', 'okta', 'idp', 'oidc', 'openid', 'azuread', 'entra', 'federat', 'adfs'],
  ['mfa', 'otp', 'totp', 'authenticator', 'yubikey', 'webauthn', 'passkey'],
  ['auth', 'authent', 'login', 'logon', 'signin', 'password', 'credential'],
  ['mobile', 'ios', 'android', 'iphone', 'ipad', 'tablet', 'phone', 'smartphone'],
  ['export', 'download', 'csv', 'spreadsheet', 'xlsx', 'excel'],
  ['pdf', 'printabl', 'print'],
  ['darkmode', 'theme', 'theming', 'night'],
  ['notif', 'notification', 'alert', 'pushnotif', 'reminder', 'digest'],
  ['payment', 'pay', 'billing', 'invoic', 'checkout', 'stripe', 'paypal', 'upi', 'bnpl', 'instal', 'subscription'],
  ['search', 'find', 'lookup', 'filter', 'autocomplet'],
  ['offline', 'sync', 'cache'],
  ['ai', 'ml', 'chatbot', 'llm', 'gpt', 'assistant', 'copilot', 'genai', 'model'],
  ['calendar', 'schedul', 'booking', 'appointment'],
  ['slack', 'msteams', 'discord', 'chatops'],
  ['report', 'dashboard', 'analytic', 'chart', 'metric', 'kpi', 'insight'],
  ['locali', 'i18n', 'translat', 'language', 'multilingu', 'hindi', 'spanish', 'french', 'german', 'rtl', 'arabic'],
  ['perform', 'speed', 'latency', 'slow', 'fast', 'faster', 'load'],
  ['privacy', 'gdpr', 'consent', 'retention', 'erasure', 'dpdp', 'pii', 'cooki', 'purg'],
  ['access', 'a11y', 'screenreader', 'wcag', 'contrast', 'keyboard'],
  ['selfhost', 'datacent', 'docker', 'kubernet', 'k8s', 'helm', 'onpremis'],
  ['voice', 'alexa', 'siri', 'speaker', 'speech', 'dictat'],
  ['whitelabel', 'brand', 'logo', 'custom domain'],
  ['publicapi', 'api', 'webhook', 'integrat', 'sdk', 'graphql', 'rest', 'programmat', 'pull', 'endpoint'],
  ['gamif', 'leaderboard', 'badg', 'point', 'rank', 'reward', 'motivat', 'incentiv', 'scoreboard'],
  ['enterpris', 'corporat', 'b2b', 'larg'],
  ['ratelimit', 'throttl', 'quota'],
  ['chat', 'messag', 'livechat', 'inbox'],
  ['email', 'newslett', 'mailchimp', 'smtp'],
  ['map', 'gps', 'locat', 'geofenc', 'track'],
  ['video', 'stream', 'webinar', 'screencast'],
  ['upload', 'attach', 'file', 'storag', 's3', 'drive'],
  ['vendor', 'contract', 'licens', 'procur', 'supplier', 'renew'],
  ['secur', 'pentest', 'vulnerab', 'encrypt', 'audit'],
  ['cost', 'budget', 'expens', 'pric', 'fund'],
  ['signup', 'onboard', 'register', 'registr', 'trial', 'invit'],
  ['migrat', 'upgrad', 'deprecat', 'legacy', 'sunset'],
];

// Friendly names for the "why this matched" chips.
const CONCEPT_LABEL = {
  sso: 'single sign-on', mfa: 'two-step login', auth: 'login', mobile: 'mobile', export: 'export / spreadsheet',
  pdf: 'PDF', darkmode: 'dark theme', notif: 'notifications', payment: 'payments', search: 'search',
  offline: 'offline use', ai: 'AI', calendar: 'scheduling', slack: 'chat apps', report: 'reports',
  locali: 'languages', perform: 'speed', privacy: 'privacy / data retention', access: 'accessibility',
  selfhost: 'self-hosting', whitelabel: 'branding', publicapi: 'API / integrations', ratelimit: 'rate limits',
  chat: 'chat', email: 'email', map: 'location tracking', video: 'video', upload: 'files', vendor: 'vendors / contracts',
  secur: 'security', cost: 'cost', signup: 'sign-up / onboarding', migrat: 'migration', gamif: 'gamification', enterpris: 'enterprise customers', voice: 'voice',
};

const CONCEPT_OF = new Map();
for (const group of CONCEPTS) {
  for (const w of group) CONCEPT_OF.set(w, group[0]);
}

/** Very small English stemmer: enough to match "exporting"/"exports"/"exported". */
function stem(word) {
  let w = word;
  if (w.length <= 3) return w;
  const rules = [
    ['ational', 'ate'], ['ization', 'ize'], ['isation', 'ize'], ['iveness', 'ive'], ['fulness', 'ful'],
    ['ousness', 'ous'], ['ations', 'ate'], ['ation', 'ate'], ['ments', ''], ['ment', ''], ['ings', ''], ['ing', ''],
    ['ies', 'y'], ['ied', 'y'], ['edly', ''], ['ed', ''], ['ers', ''], ['er', ''], ['es', ''], ['ly', ''], ['s', ''],
  ];
  for (const [suf, rep] of rules) {
    if (w.endsWith(suf) && w.length - suf.length >= 3) {
      w = w.slice(0, w.length - suf.length) + rep;
      break;
    }
  }
  return w;
}

/** Map a stemmed token to its concept, matching on prefix for the stemmed concept words. */
function conceptFor(token) {
  if (CONCEPT_OF.has(token)) return CONCEPT_OF.get(token);
  for (const [w, c] of CONCEPT_OF) {
    if (w.length >= 4 && token.startsWith(w)) return c;
  }
  return null;
}

/** Flatten Atlassian Document Format (ADF) or a plain string to text. */
function adfToText(node) {
  if (node == null) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(adfToText).join(' ');
  let out = '';
  // (v39) Code and quoted blocks keep a plain-text marker (``` / `x` / "> "), so the decision rules can tell a
  // keyword in code or a quotation from a sentence someone wrote. Word matching ignores these characters.
  if (node.type === 'codeBlock') return `\n\`\`\`\n${(node.content || []).map(adfToText).join(' ')}\n\`\`\`\n`;
  if (node.type === 'blockquote') return `${(node.content || []).map(adfToText).join(' ').split('\n').map((l) => (l.trim() ? `> ${l}` : l)).join('\n')}\n`;
  if (node.type === 'text' && node.text && (node.marks || []).some((m) => m && m.type === 'code')) return `\`${node.text}\``;
  if (node.type === 'text' && node.text) out += node.text;
  if (node.type === 'hardBreak') out += '\n';
  if (node.type === 'mention' && node.attrs) out += ' ' + (node.attrs.text || '') + ' ';
  if (node.content) {
    const sep = ['paragraph', 'heading', 'listItem', 'blockquote', 'codeBlock'].includes(node.type) ? '\n' : ' ';
    out += node.content.map(adfToText).join(' ') + sep;
  }
  return out;
}

/**
 * Turn text into tokens. Each token keeps the original word so we can explain matches.
 * Returns [{ term, concept, word }].
 */
function tokenize(text) {
  let t = ' ' + String(text || '').toLowerCase().replace(/[’']/g, '') + ' ';
  for (const [from, to] of PHRASES) {
    t = t.split(' ' + from + ' ').join(' ' + to + ' ').split(' ' + from + '.').join(' ' + to + ' ');
  }
  const words = t.replace(/[^a-z0-9\s-]/g, ' ').replace(/-/g, ' ').split(/\s+/).filter(Boolean);
  const out = [];
  for (const word of words) {
    if (word.length < 2 || STOPWORDS.has(word) || /^\d+$/.test(word)) continue;
    const term = stem(word);
    if (STOPWORDS.has(term)) continue;
    out.push({ term, concept: conceptFor(term) || conceptFor(word), word });
  }
  return out;
}

/** Split text into sentences (rough but good enough for comments). */
function sentences(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"(])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

module.exports = { CONCEPT_LABEL, tokenize, stem, adfToText, sentences, conceptFor, STOPWORDS };
