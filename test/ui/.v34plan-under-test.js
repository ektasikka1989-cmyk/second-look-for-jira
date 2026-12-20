var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/engine/order.js
var require_order = __commonJS({
  "src/engine/order.js"(exports2, module2) {
    "use strict";
    var RANK = { "blocker-may-be-gone": 0, "worth-checking": 1, "still-applies": 2, inconclusive: 3 };
    var ORDER_TEXT = "Ideas whose blocker may be gone come first, then ideas worth checking. Inside each group, the idea turned down longest ago comes first, because it has waited longest.";
    var turnedDownAt4 = (r) => r && (r.decidedOn || r.decidedAt || r.closedOn || r.closedAt) || "";
    var when = (r) => {
      const t = Date.parse(String(turnedDownAt4(r)).slice(0, 10));
      return Number.isNaN(t) ? Infinity : t;
    };
    var keyNo = (r) => {
      const m = String(r && r.key || "").match(/-(\d+)$/);
      return m ? Number(m[1]) : Infinity;
    };
    var rankOf = (r) => r && r.state in RANK ? RANK[r.state] : 4;
    function compareIdeas(a, b) {
      const x = when(a);
      const y = when(b);
      return rankOf(a) - rankOf(b) || (x === y ? 0 : x < y ? -1 : 1) || keyNo(a) - keyNo(b) || String(a.key || "").localeCompare(String(b.key || ""));
    }
    var reopenOrder3 = (rows) => [...Array.isArray(rows) ? rows : []].sort(compareIdeas);
    module2.exports = { reopenOrder: reopenOrder3, compareIdeas, turnedDownAt: turnedDownAt4, ORDER_TEXT };
  }
});

// src/engine/text.js
var require_text = __commonJS({
  "src/engine/text.js"(exports2, module2) {
    "use strict";
    var STOPWORDS = new Set("a about above after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its itself just let me more most my no nor not of off on once only or other our ours out over own same she should so some such than that the their theirs them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours add adding added allow allows make makes making need needs needed want wants new support supports feature please use using used get gets able ability should could would via per etc like e g ie eg team teams user users customer customers work item items ticket tickets issue issues request requests option options way ways".split(/\s+/));
    var PHRASES = [
      ["single sign on", "sso"],
      ["single sign-on", "sso"],
      ["sign in with", "sso"],
      ["log in with", "sso"],
      ["login with", "sso"],
      ["one click login", "sso"],
      ["one-click login", "sso"],
      ["google workspace", "sso"],
      ["google account", "sso"],
      ["microsoft account", "sso"],
      ["company account", "sso"],
      ["identity provider", "idp"],
      ["two factor", "mfa"],
      ["two-factor", "mfa"],
      ["2fa", "mfa"],
      ["multi factor", "mfa"],
      ["multi-factor", "mfa"],
      ["dark mode", "darkmode"],
      ["dark theme", "darkmode"],
      ["night mode", "darkmode"],
      ["push notification", "pushnotif"],
      ["push notifications", "pushnotif"],
      ["screen reader", "screenreader"],
      ["machine learning", "ml"],
      ["artificial intelligence", "ai"],
      ["chat bot", "chatbot"],
      ["real time", "realtime"],
      ["real-time", "realtime"],
      ["white label", "whitelabel"],
      ["white-label", "whitelabel"],
      ["self hosted", "selfhost"],
      ["self-hosted", "selfhost"],
      ["on prem", "selfhost"],
      ["on-prem", "selfhost"],
      ["on premise", "selfhost"],
      ["on-premise", "selfhost"],
      ["on premises", "selfhost"],
      ["data retention", "retention"],
      ["right to be forgotten", "erasure"],
      ["e-mail", "email"],
      ["e mail", "email"],
      ["sign up", "signup"],
      ["sign-up", "signup"],
      ["check out", "checkout"],
      ["buy now pay later", "bnpl"],
      ["pay later", "bnpl"],
      ["public api", "publicapi"],
      ["open api", "publicapi"],
      ["rate limit", "ratelimit"],
      ["rate limiting", "ratelimit"],
      ["off line", "offline"],
      ["no internet", "offline"],
      ["without internet", "offline"],
      ["low bandwidth", "offline"],
      ["web hook", "webhook"],
      ["web hooks", "webhook"],
      ["ms teams", "msteams"],
      ["microsoft teams", "msteams"],
      ["google sheets", "spreadsheet"],
      ["excel export", "export spreadsheet"],
      ["key value", "kv"],
      ["user interface", "ui"],
      ["read only", "readonly"],
      ["read-only", "readonly"]
    ];
    var CONCEPTS = [
      ["sso", "saml", "okta", "idp", "oidc", "openid", "azuread", "entra", "federat", "adfs"],
      ["mfa", "otp", "totp", "authenticator", "yubikey", "webauthn", "passkey"],
      ["auth", "authent", "login", "logon", "signin", "password", "credential"],
      ["mobile", "ios", "android", "iphone", "ipad", "tablet", "phone", "smartphone"],
      ["export", "download", "csv", "spreadsheet", "xlsx", "excel"],
      ["pdf", "printabl", "print"],
      ["darkmode", "theme", "theming", "night"],
      ["notif", "notification", "alert", "pushnotif", "reminder", "digest"],
      ["payment", "pay", "billing", "invoic", "checkout", "stripe", "paypal", "upi", "bnpl", "instal", "subscription"],
      ["search", "find", "lookup", "filter", "autocomplet"],
      ["offline", "sync", "cache"],
      ["ai", "ml", "chatbot", "llm", "gpt", "assistant", "copilot", "genai", "model"],
      ["calendar", "schedul", "booking", "appointment"],
      ["slack", "msteams", "discord", "chatops"],
      ["report", "dashboard", "analytic", "chart", "metric", "kpi", "insight"],
      ["locali", "i18n", "translat", "language", "multilingu", "hindi", "spanish", "french", "german", "rtl", "arabic"],
      ["perform", "speed", "latency", "slow", "fast", "faster", "load"],
      ["privacy", "gdpr", "consent", "retention", "erasure", "dpdp", "pii", "cooki", "purg"],
      ["access", "a11y", "screenreader", "wcag", "contrast", "keyboard"],
      ["selfhost", "datacent", "docker", "kubernet", "k8s", "helm", "onpremis"],
      ["voice", "alexa", "siri", "speaker", "speech", "dictat"],
      ["whitelabel", "brand", "logo", "custom domain"],
      ["publicapi", "api", "webhook", "integrat", "sdk", "graphql", "rest", "programmat", "pull", "endpoint"],
      ["gamif", "leaderboard", "badg", "point", "rank", "reward", "motivat", "incentiv", "scoreboard"],
      ["enterpris", "corporat", "b2b", "larg"],
      ["ratelimit", "throttl", "quota"],
      ["chat", "messag", "livechat", "inbox"],
      ["email", "newslett", "mailchimp", "smtp"],
      ["map", "gps", "locat", "geofenc", "track"],
      ["video", "stream", "webinar", "screencast"],
      ["upload", "attach", "file", "storag", "s3", "drive"],
      ["vendor", "contract", "licens", "procur", "supplier", "renew"],
      ["secur", "pentest", "vulnerab", "encrypt", "audit"],
      ["cost", "budget", "expens", "pric", "fund"],
      ["signup", "onboard", "register", "registr", "trial", "invit"],
      ["migrat", "upgrad", "deprecat", "legacy", "sunset"]
    ];
    var CONCEPT_LABEL = {
      sso: "single sign-on",
      mfa: "two-step login",
      auth: "login",
      mobile: "mobile",
      export: "export / spreadsheet",
      pdf: "PDF",
      darkmode: "dark theme",
      notif: "notifications",
      payment: "payments",
      search: "search",
      offline: "offline use",
      ai: "AI",
      calendar: "scheduling",
      slack: "chat apps",
      report: "reports",
      locali: "languages",
      perform: "speed",
      privacy: "privacy / data retention",
      access: "accessibility",
      selfhost: "self-hosting",
      whitelabel: "branding",
      publicapi: "API / integrations",
      ratelimit: "rate limits",
      chat: "chat",
      email: "email",
      map: "location tracking",
      video: "video",
      upload: "files",
      vendor: "vendors / contracts",
      secur: "security",
      cost: "cost",
      signup: "sign-up / onboarding",
      migrat: "migration",
      gamif: "gamification",
      enterpris: "enterprise customers",
      voice: "voice"
    };
    var CONCEPT_OF = /* @__PURE__ */ new Map();
    for (const group of CONCEPTS) {
      for (const w of group) CONCEPT_OF.set(w, group[0]);
    }
    function stem(word) {
      let w = word;
      if (w.length <= 3) return w;
      const rules = [
        ["ational", "ate"],
        ["ization", "ize"],
        ["isation", "ize"],
        ["iveness", "ive"],
        ["fulness", "ful"],
        ["ousness", "ous"],
        ["ations", "ate"],
        ["ation", "ate"],
        ["ments", ""],
        ["ment", ""],
        ["ings", ""],
        ["ing", ""],
        ["ies", "y"],
        ["ied", "y"],
        ["edly", ""],
        ["ed", ""],
        ["ers", ""],
        ["er", ""],
        ["es", ""],
        ["ly", ""],
        ["s", ""]
      ];
      for (const [suf, rep] of rules) {
        if (w.endsWith(suf) && w.length - suf.length >= 3) {
          w = w.slice(0, w.length - suf.length) + rep;
          break;
        }
      }
      return w;
    }
    function conceptFor(token) {
      if (CONCEPT_OF.has(token)) return CONCEPT_OF.get(token);
      for (const [w, c] of CONCEPT_OF) {
        if (w.length >= 4 && token.startsWith(w)) return c;
      }
      return null;
    }
    function adfToText(node) {
      if (node == null) return "";
      if (typeof node === "string") return node;
      if (Array.isArray(node)) return node.map(adfToText).join(" ");
      let out = "";
      if (node.type === "codeBlock") return `
\`\`\`
${(node.content || []).map(adfToText).join(" ")}
\`\`\`
`;
      if (node.type === "blockquote") return `${(node.content || []).map(adfToText).join(" ").split("\n").map((l) => l.trim() ? `> ${l}` : l).join("\n")}
`;
      if (node.type === "text" && node.text && (node.marks || []).some((m) => m && m.type === "code")) return `\`${node.text}\``;
      if (node.type === "text" && node.text) out += node.text;
      if (node.type === "hardBreak") out += "\n";
      if (node.type === "mention" && node.attrs) out += " " + (node.attrs.text || "") + " ";
      if (node.content) {
        const sep = ["paragraph", "heading", "listItem", "blockquote", "codeBlock"].includes(node.type) ? "\n" : " ";
        out += node.content.map(adfToText).join(" ") + sep;
      }
      return out;
    }
    function tokenize(text) {
      let t = " " + String(text || "").toLowerCase().replace(/[’']/g, "") + " ";
      for (const [from, to] of PHRASES) {
        t = t.split(" " + from + " ").join(" " + to + " ").split(" " + from + ".").join(" " + to + " ");
      }
      const words = t.replace(/[^a-z0-9\s-]/g, " ").replace(/-/g, " ").split(/\s+/).filter(Boolean);
      const out = [];
      for (const word of words) {
        if (word.length < 2 || STOPWORDS.has(word) || /^\d+$/.test(word)) continue;
        const term = stem(word);
        if (STOPWORDS.has(term)) continue;
        out.push({ term, concept: conceptFor(term) || conceptFor(word), word });
      }
      return out;
    }
    function sentences(text) {
      return String(text || "").replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=[A-Z0-9"(])/).map((s) => s.trim()).filter(Boolean);
    }
    module2.exports = { CONCEPT_LABEL, tokenize, stem, adfToText, sentences, conceptFor, STOPWORDS };
  }
});

// src/engine/classify.js
var require_classify = __commonJS({
  "src/engine/classify.js"(exports2, module2) {
    "use strict";
    var { sentences } = require_text();
    var STATES2 = {
      GONE: "blocker-may-be-gone",
      CHECK: "worth-checking",
      STILL: "still-applies",
      NONE: "inconclusive"
    };
    var LABEL = {
      [STATES2.GONE]: "Blocker may be gone",
      [STATES2.CHECK]: "Worth checking",
      [STATES2.STILL]: "Still applies",
      [STATES2.NONE]: "No reason written"
    };
    var NOT_A_FIX = /cancel|reject|won'?t|duplicate|obsolete|declin|not do|abandon/i;
    var NOT_A_FIX_LABELS = ["wont-do", "wontdo", "rejected", "declined", "cancelled", "not-doing", "duplicate", "obsolete"];
    var BLOCKER_CUES = [
      /\bbecause\b/i,
      /\bblock(ed|er|s)?\b/i,
      /\b(can'?t|cannot|couldn'?t|unable)\b/i,
      /\bwon'?t\b/i,
      /\brequire[sd]?\b/i,
      /\b(fail(s|ed)?|lack(s|ing)?|missing|no (budget|owner|capacity|headcount|demand))\b/i,
      /\btoo (expensive|costly|slow|risky|complex|much)\b/i,
      /\b(until|unless|pending|waiting (on|for)|depends on)\b/i,
      /\b(legal|security|compliance|regulat\w*|licen[cs]\w*|contract|budget|cost)\b/i,
      /\bout of (scope|disk|budget)\b/i,
      /\bonly \d/i,
      /\brisk\b/i,
      /\bdon'?t have\b/i
    ];
    var REVISIT = /\b(temporar\w*|until|pending|revisit|postpone\w*|next quarter|once\b.*\b(ships?|lands?|is done|is ready)|when\b.*\b(done|ready|ships?|lands?))\b/i;
    var LATER_SIGNAL = /\b(blocker|resolved|fixed|unblocked)\b/i;
    var KEY = /\b[A-Z][A-Z0-9]+-\d+\b/g;
    var KEY_CUE = /\b(blocked (by|on)|waiting (on|for)|depends on|until|once|after|pending|needs?|requires?)\b/i;
    var SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var MONTHS2 = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
    function datesIn(text) {
      const out = [];
      for (const m of text.matchAll(/\b(20\d\d)-(\d\d)-(\d\d)\b/g)) {
        const y = +m[1];
        const mo = +m[2] - 1;
        const d = +m[3];
        const day = new Date(Date.UTC(y, mo, d));
        if (mo < 0 || mo > 11 || day.getUTCMonth() !== mo || day.getUTCDate() !== d) continue;
        out.push({ text: `${d} ${SHORT_MONTHS[mo]} ${y}`, raw: m[0], index: m.index, at: new Date(Date.UTC(y, mo, d + 1)) });
      }
      for (const m of text.matchAll(/\bQ([1-4]) (20\d\d)\b/gi)) out.push({ text: m[0], index: m.index, at: new Date(Date.UTC(+m[2], +m[1] * 3, 1)) });
      for (const m of text.matchAll(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (20\d\d)\b/g)) out.push({ text: m[0], index: m.index, at: new Date(Date.UTC(+m[2], MONTHS2[m[1].toLowerCase()] + 1, 1)) });
      return out;
    }
    var WAITED_FOR = /\b(until|till|revisit\w*|reconsider\w*|look (?:at (?:it|this) )?again|wait\w*|after|once|re-?evaluat\w*|re-?check\w*|re-?open\w*|postpon\w*|defer\w*|not before|no earlier than|earliest|come back|pick (?:it|this) up|next (?:year|quarter))\b/i;
    function sentenceAt(text, index) {
      const start = Math.max(text.lastIndexOf(".", index - 1), text.lastIndexOf("!", index - 1), text.lastIndexOf("?", index - 1), text.lastIndexOf("\n", index - 1)) + 1;
      const ends = [".", "!", "?", "\n"].map((c) => text.indexOf(c, index)).filter((i) => i >= 0);
      return text.slice(start, ends.length ? Math.min(...ends) + 1 : text.length).trim();
    }
    function waitedForDates(text) {
      return datesIn(text).map((d) => ({ ...d, phrase: d.raw ? sentenceAt(text, d.index).split(d.raw).join(d.text) : sentenceAt(text, d.index) })).filter((d) => WAITED_FOR.test(d.phrase));
    }
    var NEGATED = /\b(not|never|no longer|isn'?t|wasn'?t|aren'?t|hasn'?t|haven'?t|hadn'?t|won'?t|doesn'?t|didn'?t|nothing|neither|nor|yet to be|still (?:open|blocked|broken|failing|waiting|pending))\b|n't\b/i;
    var signalSentence = (t) => sentences(t).find((x) => LATER_SIGNAL.test(x) && !NEGATED.test(x)) || null;
    var statesBlocker = (text) => BLOCKER_CUES.some((re) => re.test(text));
    function blockerKeysInText(text) {
      const keys = /* @__PURE__ */ new Set();
      for (const s of sentences(text)) {
        const cue = s.match(KEY_CUE);
        if (cue) for (const k of s.slice(cue.index).match(KEY) || []) keys.add(k);
      }
      return [...keys];
    }
    function howNotFixed(b) {
      const tag = (b.labels || []).find((l) => NOT_A_FIX_LABELS.includes(String(l).toLowerCase()));
      if (b.resolution && NOT_A_FIX.test(b.resolution)) return `closed as ${b.resolution}`;
      if (tag) return b.resolution || b.done ? `marked ${b.resolution || "Done"} in Jira but carries the label "${tag}", meaning it was closed without being done` : `closed with the label "${tag}"`;
      return "closed without being done";
    }
    function blockerState(b) {
      if (!b.done) return "not done";
      if (isFix(b)) return `done, ${b.resolution}`;
      if (!b.resolution && !(b.labels || []).some((l) => NOT_A_FIX_LABELS.includes(String(l).toLowerCase()))) return "done, no resolution";
      return howNotFixed(b);
    }
    var isFix = (b) => b.done && !!b.resolution && !NOT_A_FIX.test(b.resolution) && !(b.labels || []).some((l) => NOT_A_FIX_LABELS.includes(String(l).toLowerCase()));
    function classify({ rationale, blockers = [], laterComments = [], conditionMatch = null, now = /* @__PURE__ */ new Date(), decidedAt: decidedAtIn = null }) {
      const steps = [];
      const notes = [];
      const out = (state, why, evidence = null) => ({ state, label: LABEL[state], why, evidence, steps, notes });
      const hidden = blockers.filter((b) => b.accessible === false);
      if (hidden.length) notes.push(`${hidden.map((b) => b.key).join(", ")} is linked as a blocker but you can't see it, so it was not used.`);
      const seen = blockers.filter((b) => b.accessible !== false);
      const text = rationale ? String(rationale.text || "").trim() : "";
      if (!text) {
        steps.push("No reason was written down before it was closed.");
        return out(STATES2.NONE, "Nobody wrote down why this was stopped.");
      }
      if (text.length < 40) {
        steps.push(`The only reason is too short to check: "${text}"`);
        return out(STATES2.NONE, `The reason is too short to check: "${text}"`);
      }
      steps.push(`Reason: "${text}"`);
      if (seen.length) steps.push(`Checked ${seen.length} blocking item${seen.length === 1 ? "" : "s"}: ${seen.map((b) => `${b.key} (${blockerState(b)})`).join(", ")}.`);
      const decidedAt = decidedAtIn && !Number.isNaN(new Date(decidedAtIn).getTime()) ? new Date(decidedAtIn).getTime() : NaN;
      const doneBefore = (b) => !Number.isNaN(decidedAt) && b.resolved && new Date(b.resolved).getTime() <= decidedAt;
      const timed = (b) => !Number.isNaN(decidedAt) && !!b.resolved && !Number.isNaN(new Date(b.resolved).getTime());
      const early = seen.filter((b) => isFix(b) && doneBefore(b));
      if (early.length) steps.push(`${early.map((b) => b.key).join(", ")} was already done before this was turned down, so it is not what changed.`);
      const untimed = seen.find((b) => isFix(b) && !timed(b));
      const fixed = seen.find((b) => isFix(b) && timed(b) && !doneBefore(b));
      if (fixed) {
        steps.push(`${fixed.key} is done with resolution "${fixed.resolution}", which is a fix, not a cancellation.`);
        return out(STATES2.GONE, `${fixed.key} "${fixed.summary}" was blocking this, and it is now done.`, {
          kind: "link",
          key: fixed.key,
          summary: fixed.summary,
          resolved: fixed.resolved || null,
          resolution: fixed.resolution || null,
          sentence: `${fixed.key} "${fixed.summary}" is now done, with the resolution "${fixed.resolution}".`
        });
      }
      if (untimed) {
        steps.push(`${untimed.key} is done with resolution "${untimed.resolution}", but ${Number.isNaN(decidedAt) ? "when this was turned down is unknown" : "Jira shows no date for when it was done"}, so it can't be shown to have changed since.`);
        return out(STATES2.CHECK, `${untimed.key} "${untimed.summary}" was blocking this and is now done, but Jira's dates can't show it was done after the "no". Check it.`, { kind: "link-no-date", key: untimed.key, summary: untimed.summary, resolved: untimed.resolved || null, resolution: untimed.resolution || null, sentence: `${untimed.key} "${untimed.summary}" is done, with the resolution "${untimed.resolution}"; its timing could not be checked.` });
      }
      const notFixed = seen.filter((b) => b.done && b.resolution && !isFix(b));
      if (notFixed.length) steps.push(`${notFixed.map((b) => `${b.key} was ${howNotFixed(b)}`).join("; ")}, so it does not count as a fix.`);
      const incidental = datesIn(text).filter((d) => d.at <= now && !WAITED_FOR.test(sentenceAt(text, d.index)));
      if (incidental.length) steps.push(`${incidental.map((d) => d.text).join(", ")} is mentioned in passing, not as a date to wait for, so it is not evidence.`);
      const past = waitedForDates(text).filter((d) => d.at <= now);
      if (past.length) {
        steps.push(`The reason says to wait for ${past[0].text}, which has passed: "${past[0].phrase}"`);
        return out(STATES2.CHECK, `The reason mentions ${past[0].text}, and that date has passed.`, { kind: "date", sentence: `${past[0].text} has passed.`, phrase: past[0].phrase });
      }
      const open = seen.filter((b) => !b.done);
      if (REVISIT.test(text) && open.length) {
        steps.push(`It said to wait, and ${open[0].key} is linked but not done yet.`);
        return out(STATES2.CHECK, `It was waiting on ${open[0].key} "${open[0].summary}", which is still in progress.`, { kind: "open-link", key: open[0].key, summary: open[0].summary, sentence: `${open[0].key} "${open[0].summary}" is not done yet.` });
      }
      const negatedLater = laterComments.filter((c) => LATER_SIGNAL.test(c.text || "") && !signalSentence(c.text || ""));
      if (negatedLater.length) steps.push(`${negatedLater.length} later comment${negatedLater.length === 1 ? "" : "s"} mention a fix only to say it hasn't happened, so ${negatedLater.length === 1 ? "it is" : "they are"} not evidence.`);
      const later = laterComments.find((c) => signalSentence(c.text || ""));
      if (later) {
        const s = signalSentence(later.text);
        steps.push(`A comment after it was closed says: "${s}"`);
        return out(STATES2.CHECK, `${later.who || "Someone"} commented after it was closed: "${s}"`, { kind: "comment", sentence: s, who: later.who || null, when: later.when || null, commentId: later.id || null });
      }
      const noRes = seen.find((b) => b.done && !b.resolution && !(b.labels || []).some((l) => NOT_A_FIX_LABELS.includes(String(l).toLowerCase())));
      if (noRes) {
        steps.push(`${noRes.key} is done but has no resolution, so it may or may not have been fixed.`);
        return out(STATES2.CHECK, `${noRes.key} "${noRes.summary}" is marked done, but Jira doesn't say whether it was fixed.`, { kind: "link-no-resolution", key: noRes.key, summary: noRes.summary, sentence: `${noRes.key} is done, with no resolution recorded.` });
      }
      if (conditionMatch && conditionMatch.key) {
        steps.push(`Finished work matches the condition they wrote: ${conditionMatch.key} "${conditionMatch.summary}".`);
        return out(STATES2.CHECK, `They wrote a condition for a second look, and ${conditionMatch.key} "${conditionMatch.summary}" was finished since.`, { kind: "condition", ...conditionMatch });
      }
      if (statesBlocker(text)) {
        steps.push("No sign in Jira that the blocker changed.");
        const dropped = seen.filter((b) => b.done && !isFix(b));
        if (dropped.length) {
          const b = dropped[0];
          const how = howNotFixed(b);
          const sentence = `${b.key} "${b.summary}" was ${how}, so the blocker was never removed.`;
          return out(STATES2.STILL, sentence, { kind: "cancelled", key: b.key, summary: b.summary, resolution: b.resolution || null, how, sentence });
        }
        return out(STATES2.STILL, "The reason names a blocker, and nothing in Jira shows it changed.");
      }
      const droppedLink = seen.filter((b) => b.done && !isFix(b));
      if (droppedLink.length) {
        const b = droppedLink[0];
        const how = howNotFixed(b);
        steps.push("The reason does not name a blocker, but a work item linked as blocking it is in Jira.");
        const sentence = `${b.key} "${b.summary}" blocks this in Jira and was ${how}, so the blocker was never removed.`;
        return out(STATES2.STILL, sentence, { kind: "cancelled", key: b.key, summary: b.summary, resolution: b.resolution || null, how, sentence });
      }
      steps.push("The reason does not say what was in the way.");
      return out(STATES2.NONE, "The reason doesn't say what was in the way, so there's nothing to re-check.");
    }
    function evidenceQuality(row) {
      const r = row || {};
      const e = r.evidence || {};
      const partial = r.historyPartial || r.commentsPartial ? " (history only partly read)" : "";
      if (r.state === STATES2.NONE) return `No reason to check${partial}`;
      if (e.kind === "link" && r.state === STATES2.GONE) return `Jira link to a finished fix${partial}`;
      if (e.kind === "cancelled") return `Jira link to a blocker closed without a fix${partial}`;
      if (e.kind === "link-no-resolution" || e.kind === "open-link") return `Jira status only${partial}`;
      if (e.kind === "comment") return `Written comment only${partial}`;
      if (e.kind === "date" || e.kind === "condition") return `Date or condition only${partial}`;
      return `No change found in Jira${partial}`;
    }
    module2.exports = { evidenceQuality, waitedForDates, blockerState, howNotFixed, classify, STATES: STATES2, LABEL, isFix, blockerKeysInText, datesIn, statesBlocker, NOT_A_FIX };
  }
});

// src/engine/eligibility.js
var require_eligibility = __commonJS({
  "src/engine/eligibility.js"(exports2, module2) {
    "use strict";
    var { STATES: STATES2, LABEL, evidenceQuality } = require_classify();
    var STRONG = "Jira link to a finished fix";
    function weakEvidence(row) {
      if (!row || !WRITABLE.has(row.state)) return null;
      const q = row.evidenceQuality || evidenceQuality(row);
      if (q === STRONG) return null;
      return `This rests on "${q}", not on a Jira link to a finished fix. Check it in Jira before you write.`;
    }
    var WRITABLE = /* @__PURE__ */ new Set([STATES2.GONE, STATES2.CHECK]);
    function isEligibleForWrite(row) {
      if (!row || !row.state) {
        return { ok: false, verdict: null, verdictInPlainWords: null, why: "Its history could not be read, so Second Look will not write about it." };
      }
      const plain = LABEL[row.state] || row.label || row.state;
      if (!WRITABLE.has(row.state)) {
        const why = row.state === STATES2.NONE ? "No reason was written down when it was closed, so there is nothing to re-check. Ask whoever closed it why first." : `The reason still appears to apply: ${row.why || "nothing in Jira shows it changed."}`;
        return { ok: false, verdict: row.state, verdictInPlainWords: plain, why, evidence: row.evidence || null };
      }
      return { ok: true, verdict: row.state, verdictInPlainWords: plain, why: row.why || null, evidence: row.evidence || null, asQuestion: row.state === STATES2.CHECK, weak: weakEvidence(row) };
    }
    function refusalText(key, e) {
      return `Second Look won't write on ${key}: its verdict is ${e.verdictInPlainWords || "unknown"}. ${e.why}`.trim();
    }
    var DONE_MARKS = /* @__PURE__ */ new Set(["reopened", "turned-down-again"]);
    function markedDoneIn2(row, marks = {}) {
      return !!row && (DONE_MARKS.has(marks[row.key]) || !!row.copyOf && DONE_MARKS.has(marks[row.copyOf]));
    }
    function isRevisitCandidate2(row, marks = {}) {
      return !!row && WRITABLE.has(row.state) && !row.copyOf && !markedDoneIn2(row, marks);
    }
    module2.exports = { isEligibleForWrite, refusalText, weakEvidence, WRITABLE, isRevisitCandidate: isRevisitCandidate2, markedDoneIn: markedDoneIn2, DONE_MARKS };
  }
});

// src/engine/timeline.js
var require_timeline = __commonJS({
  "src/engine/timeline.js"(exports2, module2) {
    "use strict";
    var ORDER2 = { created: 0, reason: 1, posted: 2, closed: 3, comment: 4, blocker: 5, checked: 6 };
    var DAY = /^\d{4}-\d{2}-\d{2}$/;
    function decisionTimeline2(row, { checkedOn = null } = {}) {
      const r = row || {};
      const ev = r.evidence || {};
      const out = [];
      const add = (day, kind, text, extra = {}) => {
        if (day && DAY.test(String(day))) out.push({ day: String(day), kind, text, ...extra });
      };
      add(r.createdOn, "created", `${r.key} was filed`);
      if (r.reason && r.reasonSource === "text") {
        add(r.reasonOn, "reason", `Reason dated in the comment text${r.reasonBy ? `, which names ${r.reasonBy}` : ""}${r.reasonDateFromText ? "" : " (date from Jira)"}`);
        if (r.reasonPostedOn && r.reasonPostedOn !== r.reasonOn) add(r.reasonPostedOn, "posted", `Reason comment posted in Jira${r.reasonPostedBy ? ` by ${r.reasonPostedBy}` : ""}`);
      } else if (r.reason) add(r.reasonOn, "reason", `Reason written${r.reasonBy ? ` by ${r.reasonBy}` : ""} (Jira comment)`);
      add(r.closedOn, "closed", `${r.closedHow ? r.closedHow.charAt(0).toUpperCase() + r.closedHow.slice(1) : "Closed"}${r.closedBy ? ` by ${r.closedBy}` : ""}`);
      for (const c of r.laterComments || []) {
        const isEvidence = ev.kind === "comment" && ev.commentId && ev.commentId === c.commentId;
        add(c.on, "comment", `${c.who || "Someone"} commented after it was closed${isEvidence ? " (this is the evidence)" : ""}`, { commentId: c.commentId || null });
      }
      if ((ev.kind === "link" || ev.kind === "condition") && ev.key) add(ev.resolvedOn, "blocker", `${ev.key} "${ev.summary || ""}" was finished`.replace(' ""', ""), { key: ev.key });
      add(checkedOn, "checked", "Second Look checked it");
      return out.sort((a, b) => a.day.localeCompare(b.day) || ORDER2[a.kind] - ORDER2[b.kind]);
    }
    var timelineLines = (row, opts) => decisionTimeline2(row, opts).map((e) => `${e.day}: ${e.text}`);
    module2.exports = { decisionTimeline: decisionTimeline2, timelineLines };
  }
});

// src/frontend/plan.jsx
var plan_exports = {};
__export(plan_exports, {
  Activity: () => Activity,
  Recommendations: () => Recommendations,
  notesSent: () => notesSent,
  recommend: () => recommend,
  settled: () => settled,
  talkTo: () => talkTo
});
module.exports = __toCommonJS(plan_exports);
var import_react7 = __toESM(require("react"));
var import_react8 = require("@forge/react");

// src/frontend/common.jsx
var import_react = __toESM(require("react"));

// src/frontend/design.js
var STATE = {
  "blocker-may-be-gone": {
    key: "blocker-may-be-gone",
    name: "Blocker may be gone",
    // Blue, not green: it is a lead to review, never a guarantee that the idea should be reopened.
    lozenge: "inprogress",
    tint: "color.background.accent.blue.subtlest",
    edge: "color.border.accent.blue",
    meaning: "The work named as the blocker is now finished in Jira.",
    uncertain: "Second Look can't tell whether the idea is still wanted, or whether reasons that were never written down still apply.",
    next: "Review the evidence, then decide whether to ask the team to reconsider.",
    writes: true
  },
  "worth-checking": {
    key: "worth-checking",
    name: "Worth checking",
    lozenge: "default",
    tint: "color.background.accent.gray.subtlest",
    edge: "color.border.accent.gray",
    meaning: "Something changed, such as a date passing or a comment saying things moved on, but Jira does not show the blocker is gone.",
    uncertain: "This is a reason to ask, not proof. Ask the person who wrote the reason whether it still holds.",
    next: "Ask the person who wrote the reason. You can prepare a note for them.",
    writes: true
  },
  "still-applies": {
    key: "still-applies",
    name: "Still applies",
    lozenge: "moved",
    tint: "color.background.accent.yellow.subtlest",
    edge: "color.border.accent.yellow",
    meaning: "The reason names a blocker, and nothing in Jira shows that it changed.",
    uncertain: "Second Look only sees Jira. Work tracked somewhere else won't show here.",
    next: "Nothing to do now. Second Look checks again on every refresh.",
    writes: false
  },
  inconclusive: {
    key: "inconclusive",
    name: "No reason written",
    lozenge: "new",
    tint: "color.background.accent.purple.subtlest",
    edge: "color.border.accent.purple",
    meaning: "It was closed without a usable reason, so there is nothing to re-check.",
    uncertain: "Second Look won't guess a reason.",
    next: "Ask the person who closed it to add one line on why.",
    writes: false
  }
};
var STATE_ORDER = ["blocker-may-be-gone", "worth-checking", "still-applies", "inconclusive"];
var FORGE_PREFIX = /^(?:There was an error invoking the function\s*-\s*|Error:\s*)+/i;
var looksRaw = (m) => /\n\s+at\s|\bat\s+\S+\s+\(|[{}[\]<>]|TypeError|ReferenceError|SyntaxError|Cannot read prop|undefined is not|ECONN|ETIMEDOUT|status code|stack/i.test(m);
var KINDS = {
  timeout: { title: "Second Look didn't answer in time", means: "The request may or may not have finished.", todo: "Reload the page. If you were posting or creating something, check Activity before you try again, so it is not done twice.", retry: "check" },
  "no-user": { title: "Second Look couldn't confirm who you are", means: "Nothing was changed.", todo: "Reload the page. If it keeps happening, sign out of Jira and sign in again.", retry: "safe" },
  permission: { title: "You don't have access to this", means: "Second Look works with your own Jira permissions, so it can only see and change what you can.", todo: "Ask a Jira admin or the project admin for access.", retry: "no" },
  rate: { title: "Jira is limiting requests right now", means: "Nothing was changed.", todo: "Wait a minute, then try again.", retry: "safe" },
  storage: { title: "Second Look's storage didn't answer", means: "Second Look stopped instead of guessing. Nothing was changed.", todo: "Try again in a minute.", retry: "safe" },
  changed: { title: "Something changed since you looked", means: "Second Look stopped so it never acts on out-of-date information. Nothing was changed.", todo: "Reload, review what is shown now, and start again.", retry: "safe" },
  expired: { title: "This approval has expired", means: "Approvals last a short time so an old screen is never used to change Jira. Nothing was changed.", todo: "Prepare it again and confirm the new version.", retry: "safe" },
  duplicate: { title: "This is already done or in progress", means: "Second Look did not do it a second time.", todo: "Wait a few seconds, reload, and check Activity before trying again.", retry: "check" },
  "check-first": { title: "Confirm that you checked the evidence", means: "The evidence for this is weak, so it needs your tick first. Nothing was changed.", todo: "Read the evidence in Jira, tick the box, then confirm.", retry: "safe" },
  refused: { title: "Second Look refused this change", means: "The state of this idea does not allow it, or the request was not valid. Nothing was changed.", todo: "Reload to see the current state.", retry: "no" },
  jira: { title: "Jira didn't answer", means: "Second Look could not read or change Jira just now.", todo: "Try again in a minute. If it keeps happening, run the health check on the Setup tab.", retry: "safe" },
  unknown: { title: "Something went wrong", means: "Nothing was changed unless you see a confirmation on screen.", todo: "Try again. If it keeps happening, run the health check on the Setup tab.", retry: "check" }
};
var BY_CODE = {
  "no-user": "no-user",
  "not-owner": "permission",
  "wrong-user": "permission",
  "project-unreadable": "permission",
  storage: "storage",
  "rules-unavailable": "storage",
  "rules-storage": "storage",
  "link-storage": "storage",
  "rules-changed": "changed",
  changed: "changed",
  "preview-changed": "changed",
  "evidence-changed": "changed",
  "confirm-stale": "changed",
  "became-weak": "changed",
  expired: "expired",
  "confirm-expired": "expired",
  "no-approval": "expired",
  used: "duplicate",
  "confirm-used": "duplicate",
  "already-loaded": "duplicate",
  busy: "duplicate",
  "link-busy": "duplicate",
  fenced: "duplicate",
  lock: "duplicate",
  "check-first": "check-first",
  "not-confirmed": "check-first",
  unsure: "refused",
  confirm: "refused",
  "bad-key": "refused",
  "bad-id": "refused",
  "bad-kind": "refused",
  "wrong-issue": "refused",
  "wrong-kind": "refused",
  "no-evidence": "refused",
  "no-preview": "refused",
  "not-empty": "refused",
  "bad-scope": "refused",
  "too-many": "refused",
  both: "refused",
  "no-key": "refused",
  "no-run": "refused",
  "no-run-id": "refused",
  "bad-run": "refused",
  "bad-start": "refused",
  "link-failed": "jira"
};
var BY_TEXT = [
  [/took too long|timed? ?out/i, "timeout"],
  [/couldn't tell who is asking|who you are/i, "no-user"],
  [/\b429\b|rate.?limit|too many requests/i, "rate"],
  [/only a jira admin|can't open|cannot open|don't have (permission|access)|not allowed|\b40[13]\b|permission/i, "permission"],
  [/couldn't read your team's rules|storage/i, "storage"],
  [/changed (after|since)|has changed|out of date|no longer matches|reload the setup tab/i, "changed"],
  [/expired/i, "expired"],
  [/already (posted|created|loaded|been used|in progress|linked)|in progress|another (person|load|request)/i, "duplicate"],
  [/tick|checked this in jira/i, "check-first"],
  [/\b5\d\d\b|jira (is )?unavailable|couldn't (read|reach) jira/i, "jira"]
];
var explainError = (error) => {
  const code = error && typeof error === "object" ? error.code : null;
  const raw = String(error && typeof error === "object" ? error.message || "" : error || "").replace(FORGE_PREFIX, "").trim();
  const kindName = code && BY_CODE[code] || (BY_TEXT.find(([re]) => re.test(raw)) || [])[1] || "unknown";
  const kind = KINDS[kindName];
  const plain = raw && !looksRaw(raw) && raw.length <= 400 ? raw : null;
  return { kind: kindName, title: kind.title, what: plain || kind.title + ".", means: kind.means, todo: kind.todo, retry: kind.retry };
};
var ERROR_KINDS = Object.keys(KINDS);

// src/frontend/common.jsx
var import_bridge = require("@forge/bridge");
var import_react2 = require("@forge/react");
var card = (0, import_react2.xcss)({
  borderColor: "color.border",
  borderStyle: "solid",
  borderWidth: "border.width",
  borderRadius: "border.radius.200",
  padding: "space.150"
});
var quote = (0, import_react2.xcss)({ backgroundColor: "color.background.neutral", borderRadius: "border.radius", padding: "space.100" });
var tile = (0, import_react2.xcss)({ backgroundColor: "color.background.neutral", borderRadius: "border.radius.200", padding: "space.200", minWidth: "150px" });
var AGENT = { type: "forge", agentName: "Second Look Investigator", agentKey: "prior-art-librarian" };
var useRovo = () => {
  const [on, setOn] = (0, import_react.useState)(false);
  (0, import_react.useEffect)(() => {
    import_bridge.rovo.isEnabled().then((v) => setOn(!!v)).catch(() => setOn(false));
  }, []);
  return on;
};
var AskAI = ({ label, prompt }) => {
  const on = useRovo();
  const [err, setErr] = (0, import_react.useState)(null);
  if (!on) return null;
  return /* @__PURE__ */ import_react.default.createElement(import_react2.Stack, { space: "space.050" }, /* @__PURE__ */ import_react.default.createElement(import_react2.Button, { appearance: "default", iconBefore: "lightbulb", spacing: "compact", onClick: () => import_bridge.rovo.open({ ...AGENT, prompt }).catch(setErr) }, label), err ? /* @__PURE__ */ import_react.default.createElement(import_react2.Text, { size: "small", color: "color.text.danger" }, "Rovo chat couldn't open here.") : null);
};
var useBrowse = () => {
  const ctx = (0, import_react2.useProductContext)();
  const base = ctx && ctx.siteUrl || "";
  return (key) => `${base}/browse/${key}`;
};
var call = (name, payload, ms = 25e3) => Promise.race([
  (0, import_bridge.invoke)(name, payload),
  new Promise((_, reject) => setTimeout(() => reject(new Error(`Second Look took too long to answer (${name}). Try reloading the page.`)), ms))
]);
var asList = (x, key) => Array.isArray(x) ? x : x && key && Array.isArray(x[key]) ? x[key] : [];
var ErrorBoundary = class extends import_react.default.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    const where = this.props.name ? `The ${this.props.name} part hit a problem` : null;
    return /* @__PURE__ */ import_react.default.createElement(ErrorNote, { error: this.state.error, title: where });
  }
};
var ErrorNote = ({ error, title }) => {
  const e = explainError(error);
  return /* @__PURE__ */ import_react.default.createElement(import_react2.SectionMessage, { appearance: e.kind === "duplicate" || e.kind === "changed" || e.kind === "expired" || e.kind === "check-first" ? "warning" : "error", title: title || e.title }, /* @__PURE__ */ import_react.default.createElement(import_react2.Stack, { space: "space.050" }, /* @__PURE__ */ import_react.default.createElement(import_react2.Text, null, e.what), /* @__PURE__ */ import_react.default.createElement(import_react2.Text, { size: "small" }, `What this means: ${e.means}`), /* @__PURE__ */ import_react.default.createElement(import_react2.Text, { size: "small" }, `What to do: ${e.todo}`)));
};

// src/frontend/ui.jsx
var import_react3 = __toESM(require("react"));
var import_react4 = require("@forge/react");
var import_order = __toESM(require_order());
var STEPS = {
  reopen: [
    { glyph: "search", title: "Finds turned-down ideas", text: "Reads work your team closed as won't do, declined, cancelled or rejected, with the reason someone wrote." },
    { glyph: "check-circle", title: "Re-checks each reason", text: "Matches each reason to Jira work finished since, and gives one of four states with the evidence." },
    { glyph: "lightbulb", title: "You decide what happens next", text: "You can prepare a note to the people who wrote the reason and a follow-up task. Each is posted as you, only after you confirm it." }
  ],
  plan: [
    { glyph: "check-circle", title: "Blocker may be gone comes first", text: "Ideas whose blocker is finished in Jira go on top, the longest-waiting first." },
    { glyph: "person", title: "Names who to talk to", text: "Each line says who turned the idea down, so you know whom to send a short note." },
    { glyph: "list-bulleted", title: "Then checks and tidying", text: "Next come ideas that are Worth checking, then closed items with No reason written." }
  ],
  check: [
    { glyph: "edit", title: "You describe the idea", text: "Type it in your own words, or pick an example. No special keywords needed." },
    { glyph: "search", title: "It finds similar no\u2019s", text: "Matches your words, and common synonyms, against work your team closed without doing." },
    { glyph: "check-circle", title: "It re-checks each reason", text: "For every match it quotes why it was turned down and whether that blocker is now done." }
  ],
  activity: [
    { glyph: "comment", title: "Every change to Jira is logged", text: "Notes posted, follow-up tasks created and links added, from a button or through Rovo." },
    { glyph: "person", title: "Who and how", text: "Each line shows the person, the date, and whether it came from a button or through Rovo." },
    { glyph: "check-circle", title: "Mark what happened", text: "Mark each idea Reopened, Turned down again or Later, so you can see what Second Look led to." },
    { glyph: "lock-locked", title: "Private by default", text: "You only see entries about work items you are allowed to open in Jira." }
  ],
  setup: [
    { glyph: "add", title: "Load the sample", text: "Creates 28 turned-down ideas and the 13 pieces of work they waited on, in an empty project you choose." },
    { glyph: "refresh", title: "Open Ideas to reopen", text: "Pick that project to see each idea's state, with the evidence." },
    { glyph: "settings", title: "Choose the panel\u2019s reach", text: "Decide whether the work item panel looks in the same project or every project." },
    { glyph: "check-circle", title: "Run the health check", text: "Tests the rules and your real results, and gives you a report to copy." }
  ]
};
var surface = { backgroundColor: "elevation.surface", borderColor: "color.border", borderStyle: "solid", borderWidth: "border.width", borderRadius: "border.radius.200" };
var introBox = (0, import_react4.xcss)({ paddingBlockEnd: "space.100" });
var TabIntro = ({ title, text, steps = STEPS.reopen }) => {
  const [open, setOpen] = (0, import_react3.useState)(false);
  return /* @__PURE__ */ import_react3.default.createElement(import_react4.Box, { xcss: introBox }, /* @__PURE__ */ import_react3.default.createElement(import_react4.Stack, { space: "space.100" }, /* @__PURE__ */ import_react3.default.createElement(import_react4.Inline, { space: "space.150", alignBlock: "center", spread: "space-between", shouldWrap: true }, /* @__PURE__ */ import_react3.default.createElement(import_react4.Stack, { space: "space.050" }, /* @__PURE__ */ import_react3.default.createElement(import_react4.Heading, { size: "medium" }, title), /* @__PURE__ */ import_react3.default.createElement(import_react4.Text, { color: "color.text.subtle" }, text)), /* @__PURE__ */ import_react3.default.createElement(import_react4.Button, { appearance: "subtle", spacing: "compact", onClick: () => setOpen(!open) }, open ? "Hide how it works" : "How it works")), open ? /* @__PURE__ */ import_react3.default.createElement(import_react4.Stack, { space: "space.075" }, steps.map((st, i) => /* @__PURE__ */ import_react3.default.createElement(import_react4.Text, { key: st.title, size: "small" }, /* @__PURE__ */ import_react3.default.createElement(import_react4.Strong, null, `${i + 1}. ${st.title}. `), st.text))) : null));
};
var heroBox = (0, import_react4.xcss)({ backgroundColor: "color.background.accent.blue.subtlest", borderLeftWidth: "4px", borderLeftStyle: "solid", borderLeftColor: "color.border.accent.blue", borderRadius: "border.radius.200", paddingBlock: "space.200", paddingInline: "space.250" });
var aiBox = (0, import_react4.xcss)({ ...surface, padding: "space.200" });
var AiPanel = ({ title = "Ask Rovo", text, children }) => /* @__PURE__ */ import_react3.default.createElement(import_react4.Box, { xcss: aiBox }, /* @__PURE__ */ import_react3.default.createElement(import_react4.Stack, { space: "space.100" }, /* @__PURE__ */ import_react3.default.createElement(import_react4.Heading, { size: "xsmall" }, title), /* @__PURE__ */ import_react3.default.createElement(import_react4.Text, { size: "small", color: "color.text.subtle" }, text || "Rovo answers from what Second Look found. It can prepare a note or a task, but nothing changes in Jira until you approve it."), /* @__PURE__ */ import_react3.default.createElement(import_react4.Inline, { space: "space.100", alignBlock: "center", shouldWrap: true }, children)));
var statBase = { ...surface, paddingBlock: "space.150", paddingInline: "space.200", flexGrow: 1, flexBasis: "150px", minWidth: "140px" };
var statBox = (0, import_react4.xcss)(statBase);
var statTinted = {};
var statBoxOf = (tint, edge) => {
  if (!tint || !edge) return statBox;
  const k = `${tint}|${edge}`;
  if (!statTinted[k]) statTinted[k] = (0, import_react4.xcss)({ ...statBase, backgroundColor: tint, borderInlineStartWidth: "4px", borderInlineStartColor: edge });
  return statTinted[k];
};
var Stat = ({ value, label, zeroText, lozenge, tint, edge }) => {
  const zero = Number(value) === 0;
  return /* @__PURE__ */ import_react3.default.createElement(import_react4.Box, { xcss: statBoxOf(tint, edge) }, /* @__PURE__ */ import_react3.default.createElement(import_react4.Stack, { space: "space.050" }, /* @__PURE__ */ import_react3.default.createElement(import_react4.Heading, { size: tint ? "large" : "medium" }, String(value)), lozenge ? /* @__PURE__ */ import_react3.default.createElement(import_react4.Inline, null, /* @__PURE__ */ import_react3.default.createElement(import_react4.Lozenge, { appearance: lozenge }, label)) : /* @__PURE__ */ import_react3.default.createElement(import_react4.Text, { size: "small", color: "color.text.subtle" }, label), zero ? /* @__PURE__ */ import_react3.default.createElement(import_react4.Text, { size: "small", color: "color.text.subtlest" }, zeroText || "None right now") : null));
};
var Stats = ({ items }) => /* @__PURE__ */ import_react3.default.createElement(import_react4.Inline, { space: "space.150", shouldWrap: true }, items.map((s) => /* @__PURE__ */ import_react3.default.createElement(Stat, { key: s.label, ...s })));
var panelBox = (0, import_react4.xcss)({ ...surface, padding: "space.300" });
var Panel = ({ children }) => /* @__PURE__ */ import_react3.default.createElement(import_react4.Box, { xcss: panelBox }, children);
var STATE_NAMES = {
  "blocker-may-be-gone": "Blocker may be gone",
  "worth-checking": "Worth checking",
  "still-applies": "Still applies",
  inconclusive: "No reason written"
};
var ORDER = Object.values(STATE_NAMES);
var chartBox = (0, import_react4.xcss)({
  backgroundColor: "elevation.surface",
  borderColor: "color.border",
  borderStyle: "solid",
  borderWidth: "border.width",
  borderRadius: "border.radius.200",
  padding: "space.150",
  flexGrow: 1,
  flexBasis: "320px",
  minWidth: "280px"
});

// src/frontend/secondlook.jsx
var import_react5 = __toESM(require("react"));
var import_react6 = require("@forge/react");
var import_order2 = __toESM(require_order());
var import_eligibility = __toESM(require_eligibility());
var import_timeline = __toESM(require_timeline());
var cardBase = {
  borderColor: "color.border",
  borderStyle: "solid",
  borderWidth: "border.width",
  borderRadius: "border.radius.200",
  padding: "space.200",
  backgroundColor: "elevation.surface.raised",
  boxShadow: "elevation.shadow.raised"
};
var byState = (make) => Object.fromEntries(STATE_ORDER.map((k) => [k, (0, import_react6.xcss)(make(STATE[k]))]));
var cardOf = byState((st) => ({ ...cardBase, borderInlineStartWidth: "4px", borderInlineStartColor: st.edge }));
var quote2 = (0, import_react6.xcss)({ backgroundColor: "color.background.neutral", borderRadius: "border.radius", padding: "space.150" });
var halfBase = { flexGrow: 1, flexBasis: "260px", minWidth: "220px", borderRadius: "border.radius.200", padding: "space.150" };
var beforeBox = (0, import_react6.xcss)({ ...halfBase, backgroundColor: "color.background.neutral.subtle" });
var nowOf = byState((st) => ({ ...halfBase, backgroundColor: st.tint }));
var STATES = STATE_ORDER.map((k) => ({ key: k, label: STATE[k].name, lozenge: STATE[k].lozenge, blurb: STATE[k].meaning }));
var LOOK = Object.fromEntries(STATES.map((s) => [s.key, s]));
var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var shortDate = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
var zoneLabel = (tz) => {
  const z = String(tz || "").trim();
  if (!z || z === "UTC" || z === "Etc/UTC") return "UTC";
  const city = z.split("/").pop().replace(/_/g, " ");
  return `${city} time (${z})`;
};
var dayInZone = (iso, tz) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz || "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d).map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}`;
  } catch (e) {
    return d.toISOString().slice(0, 10);
  }
};
var zoneNote = (tz) => `Dates are in your Jira time zone, ${zoneLabel(tz)}. You can change it in your Atlassian account settings.`;
var projectOptions = (projects, allowAll) => [
  ...allowAll ? [{ label: "All projects I can see", value: "" }] : [],
  ...asList(projects, "values").filter((p) => p && p.key).map((p) => ({ label: `${p.name || p.key} (${p.key})`, value: p.key }))
];
var assessOf = byState((st) => ({ borderColor: st.edge, borderStyle: "solid", borderWidth: "border.width", borderRadius: "border.radius.200", padding: "space.150", backgroundColor: "elevation.surface" }));
var spotBox = (0, import_react6.xcss)({ backgroundColor: "color.background.neutral.subtle", borderRadius: "border.radius.200", padding: "space.200" });
var perProjectIdeas = (rows) => asList(rows).filter((r) => !r.copyOf || String(r.copyOf).split("-")[0] !== String(r.key || "").split("-")[0]);
var notesBox = (0, import_react6.xcss)({ backgroundColor: "color.background.neutral.subtle", borderRadius: "border.radius", padding: "space.100" });
var projectOf = (r) => r.project || String(r.key || "").split("-")[0];
var bestProject = (rows) => {
  const by = /* @__PURE__ */ new Map();
  for (const r of asList(rows)) {
    const p = projectOf(r);
    if (!p) continue;
    const c = by.get(p) || { gone: 0, all: 0, newest: 0 };
    c.all += 1;
    if (r.state === "blocker-may-be-gone") {
      c.gone += 1;
      c.newest = Math.max(c.newest, new Date(r.evidence && r.evidence.resolved || 0).getTime() || 0);
    }
    by.set(p, c);
  }
  if (by.size < 2) return null;
  return [...by.entries()].sort((a, b) => b[1].gone - a[1].gone || b[1].newest - a[1].newest || b[1].all - a[1].all)[0][0];
};

// src/frontend/plan.jsx
var import_order3 = __toESM(require_order());
var rowBox = (0, import_react8.xcss)({
  backgroundColor: "elevation.surface",
  borderColor: "color.border",
  borderStyle: "solid",
  borderWidth: "border.width",
  borderRadius: "border.radius.200",
  padding: "space.200"
});
var firstName = (s) => String(s || "").split(",")[0].trim();
var monthsWaiting = (iso) => {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : Math.max(0, Math.round((Date.now() - t) / (30.4 * 864e5)));
};
var same = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
var ideaOf = (r) => r.copyOf !== void 0 ? r.copyOf || r.key : `${String(r.key || "").split("-")[0]}|${same(r.summary) || r.key}`;
var oneEach = (rows) => {
  const seen = /* @__PURE__ */ new Map();
  const out = [];
  for (const r of rows) {
    const k = ideaOf(r);
    const g = seen.get(k);
    if (g) {
      if (!r.copyOf && g.copyOf) {
        const x2 = { ...r, copyKeys: [g.key, ...g.copyKeys] };
        out[out.indexOf(g)] = x2;
        seen.set(k, x2);
      } else g.copyKeys.push(r.key);
      continue;
    }
    const x = { ...r, copyKeys: [] };
    out.push(x);
    seen.set(k, x);
  }
  return out;
};
var copyText = (r) => r.copyKeys.length ? ` The same idea was also filed as ${r.copyKeys.join(", ")}.` : "";
var talkTo = (recs) => [...new Set(asList(recs).filter((r) => r.priority === "High" && r.who).map((r) => r.who))];
var settled = (rows, outcomes) => {
  const marks = outcomes || {};
  const done = (k) => marks[k] === "reopened" || marks[k] === "turned-down-again";
  return asList(rows).filter((r) => done(r.key) || r.copyOf && done(r.copyOf));
};
var sentOf = (r, sent, tz) => {
  const at = (sent || {})[r.key] || r.copyOf && (sent || {})[r.copyOf];
  return at ? shortDate(dayInZone(at, tz || "UTC")) : null;
};
var notesSent = (entries) => {
  const out = {};
  asList(entries).forEach((e) => {
    if (e && e.type === "note" && e.key && e.at && (!out[e.key] || e.at > out[e.key])) out[e.key] = e.at;
  });
  return out;
};
var recommend = (rows, outcomes, sent = {}, timeZone = null) => {
  const skip = new Set(settled(rows, outcomes).map((r) => r.key));
  const list = (0, import_order3.reopenOrder)(asList(rows).filter((r) => !skip.has(r.key)));
  const out = [];
  const gone = oneEach(list.filter((r) => r.state === "blocker-may-be-gone"));
  gone.forEach((r, j) => {
    const who = firstName(r.reasonWho || r.reasonBy);
    const ev = r.evidence || {};
    const wait = monthsWaiting((0, import_order3.turnedDownAt)(r));
    const order = gone.length === 1 ? "it is the only idea in Blocker may be gone" : j === 0 ? `it has waited longest of the ${gone.length} ideas in Blocker may be gone` : `it comes after ${gone[j - 1].key}, which was turned down earlier`;
    const startNote = gone.length > 1 && j === 0 ? " It is also the suggested idea on the Ideas to reopen tab." : "";
    out.push({
      id: `reopen-${r.key}`,
      priority: "High",
      glyph: "refresh",
      key: r.key,
      title: `Ask to reconsider ${r.key}: ${r.summary}`,
      why: `${ev.key ? `${ev.key} "${ev.summary}" is done` : "What blocked it is done"}${wait ? `, after ${wait} month${wait === 1 ? "" : "s"} waiting` : ""}.${copyText(r)}`,
      copies: r.copyKeys,
      rank: `High because it is Blocker may be gone: what blocked it is finished in Jira, and ${order}.${startNote}`,
      who: who || null,
      // (v34) A note already went out from Second Look: the next step is the answer, not a second note.
      sentOn: sentOf(r, sent, timeZone),
      next: sentOf(r, sent, timeZone) ? `Your note went on ${r.key} on ${sentOf(r, sent, timeZone)}. Wait for ${who || "an answer"}${who ? "'s answer" : ""}, then mark the outcome in Activity.` : who ? `Send ${who} a short note asking to reopen it.` : "Send the team a short note asking to reopen it.",
      // (v35) After a note went out, the AI button follows up instead of offering a second note.
      ai: sentOf(r, sent, timeZone) ? `Has anyone answered on ${r.key} since my reconsideration note on ${sentOf(r, sent, timeZone)}? Summarise any reply, and tell me what to do next. Don't post anything.` : `Draft a short, friendly note to ${who || "the person who wrote the reason"} asking to reopen ${r.key}. Quote the original reason and say what changed. Use Second Look's draft as the base. Don't post it until I say yes.`
    });
  });
  oneEach(list.filter((r) => r.state === "worth-checking")).forEach((r) => {
    const who = firstName(r.reasonWho || r.reasonBy);
    out.push({
      id: `check-${r.key}`,
      priority: "Medium",
      glyph: "calendar",
      key: r.key,
      title: `Check ${r.key}: ${r.summary}`,
      why: `${r.evidence && r.evidence.sentence || r.why}${copyText(r)}`,
      copies: r.copyKeys,
      rank: "Medium because it is Worth checking: something changed, but it is not proof the blocker is gone, so it comes after Blocker may be gone.",
      next: who ? `Ask ${who} whether the reason still holds.` : "Ask the team whether the reason still holds.",
      ai: `For ${r.key}, what exactly should I ask ${who || "the person who wrote the reason"} to find out whether the reason still holds? Keep it to two questions.`
    });
  });
  const none = list.filter((r) => r.state === "inconclusive");
  if (none.length) {
    out.push({
      id: "hygiene-reasons",
      priority: "Low",
      glyph: "comment",
      key: null,
      title: `Add a reason to ${none.length} closed idea${none.length === 1 ? "" : "s"}`,
      why: `${none.length === 1 ? "It was" : "They were"} closed with no reason written down, so Second Look can't re-check ${none.length === 1 ? "it" : "them"} later.`,
      rank: "Low because it is tidying up: nothing can be re-checked until a reason is written.",
      next: "Ask the people who closed them to add one line on why.",
      ai: "Which of our turned-down ideas have no reason written down, and who closed them? Draft a one-line ask for each person."
    });
  }
  const still = list.filter((r) => r.state === "still-applies");
  if (still.length) {
    out.push({
      id: "watch-still",
      priority: "Low",
      glyph: "clock",
      key: null,
      title: `Keep ${still.length} idea${still.length === 1 ? "" : "s"} parked`,
      why: "Their reason still holds today. Second Look will flag each one as soon as what blocked it is done.",
      rank: "Low because the reason still holds today, so there is nothing to act on yet.",
      next: "Nothing to do now.",
      ai: null
    });
  }
  return out;
};
var distinctOf = (rows) => asList(rows).filter((r) => !r.copyOf);
var TONE = { High: "inprogress", Medium: "inprogress", Low: "default" };
var Recommendations = ({ projects, focus, visit = 0 }) => {
  const browse = useBrowse();
  const [project, setProject] = (0, import_react7.useState)({ label: "All projects I can see", value: "" });
  const [data, setData] = (0, import_react7.useState)(null);
  const [error, setError] = (0, import_react7.useState)(null);
  const [all, setAll] = (0, import_react7.useState)(false);
  const [outcomes, setOutcomes] = (0, import_react7.useState)({});
  const [sent, setSent] = (0, import_react7.useState)({});
  const picked = (0, import_react7.useRef)(false);
  const readMarks = () => call("activity").then((a) => {
    setOutcomes(a && a.outcomes || {});
    setSent(notesSent(a && a.entries));
  }).catch(() => {
    setOutcomes({});
    setSent({});
  });
  const load = (refresh, key = project.value) => {
    setError(null);
    readMarks();
    call("secondLook", { projectKey: key, refresh: !!refresh }, 6e4).then((d) => {
      if (!key && !picked.current) {
        picked.current = true;
        const best = bestProject(perProjectIdeas(d && d.rows));
        const p = best && asList(projects, "values").find((x) => x && x.key === best);
        if (best) {
          setProject({ label: p ? `${p.name || p.key} (${p.key})` : best, value: best });
          return;
        }
      }
      setData(d);
    }).catch(setError);
  };
  (0, import_react7.useEffect)(() => {
    setData(null);
    load(false);
  }, [project.value]);
  (0, import_react7.useEffect)(() => {
    if (visit) readMarks();
  }, [visit]);
  (0, import_react7.useEffect)(() => {
    if (!focus || !focus.value) return;
    picked.current = true;
    if (focus.value === project.value) load(true, focus.value);
    else setProject({ label: focus.label, value: focus.value });
  }, [focus && focus.n]);
  const choose = (p) => {
    picked.current = true;
    setProject(p);
  };
  const scopeWords = project.value ? `in project ${project.value} (project key ${project.value}, use only this project)` : "across all projects I can see (scope: all projects)";
  const picker = /* @__PURE__ */ import_react7.default.createElement(import_react8.Inline, { space: "space.100", alignBlock: "center", shouldWrap: true }, /* @__PURE__ */ import_react7.default.createElement(import_react8.Box, { xcss: (0, import_react8.xcss)({ minWidth: "260px" }) }, /* @__PURE__ */ import_react7.default.createElement(import_react8.Select, { inputId: "planproject", value: project, onChange: choose, options: projectOptions(projects, true) })), /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, { size: "small", color: "color.text.subtle" }, project.value ? `The plan for ${project.value} only.` : "The plan across every project you can see."));
  if (error) return /* @__PURE__ */ import_react7.default.createElement(import_react8.Stack, { space: "space.200" }, picker, /* @__PURE__ */ import_react7.default.createElement(ErrorNote, { error, title: "The plan couldn't be worked out" }));
  if (!data) return /* @__PURE__ */ import_react7.default.createElement(import_react8.Stack, { space: "space.200" }, picker, /* @__PURE__ */ import_react7.default.createElement(import_react8.Inline, { space: "space.100", alignBlock: "center" }, /* @__PURE__ */ import_react7.default.createElement(import_react8.Spinner, null), /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, null, "Working out this week's plan\u2026")));
  const recs = recommend(data.rows, outcomes, sent, data.timeZone);
  const marked = settled(distinctOf(data.rows), outcomes);
  const markedLine = marked.length ? `Left out because you marked them in Activity: ${marked.map((r) => `${r.key} (${outcomes[r.key] === "reopened" || r.copyOf && outcomes[r.copyOf] === "reopened" ? "Reopened" : "Turned down again"})`).join(", ")}.` : null;
  const shown = all ? recs : recs.slice(0, 6);
  const high = recs.filter((r) => r.priority === "High").length;
  if (!recs.length) {
    return /* @__PURE__ */ import_react7.default.createElement(import_react8.Stack, { space: "space.200" }, picker, /* @__PURE__ */ import_react7.default.createElement(Panel, null, /* @__PURE__ */ import_react7.default.createElement(import_react8.Stack, { space: "space.100" }, /* @__PURE__ */ import_react7.default.createElement(import_react8.Heading, { size: "medium" }, "No recommendations yet"), /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, null, "Once there's turned-down work to re-check, this page ranks what to do first. Load the sample data on the Setup tab to try it."), /* @__PURE__ */ import_react7.default.createElement(import_react8.Inline, null, /* @__PURE__ */ import_react7.default.createElement(import_react8.Button, { iconBefore: "refresh", onClick: () => load(true) }, "Update plan")))));
  }
  return /* @__PURE__ */ import_react7.default.createElement(import_react8.Stack, { space: "space.300" }, /* @__PURE__ */ import_react7.default.createElement(TabIntro, { tone: "purple", glyph: "lightbulb", title: "This week's plan", text: "What to do first, ranked by fixed rules: ideas whose blocker is done come first, oldest wait first, then ideas to check with someone, then tidying up.", steps: STEPS.plan }), picker, markedLine ? /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, { size: "small", color: "color.text.subtle" }, markedLine) : null, /* @__PURE__ */ import_react7.default.createElement(import_react8.Inline, { space: "space.150", alignBlock: "center", shouldWrap: true }, /* @__PURE__ */ import_react7.default.createElement(import_react8.Button, { iconBefore: "refresh", onClick: () => load(true) }, "Update plan"), /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, { size: "small", color: "color.text.subtle" }, "High: Blocker may be gone. Medium: Worth checking. Low: Still applies or No reason written. Fixed rules, not an AI score.")), /* @__PURE__ */ import_react7.default.createElement(Stats, { items: [
    { value: high, label: "High priority: Blocker may be gone" },
    { value: recs.filter((r) => r.priority === "Medium").length, label: "Medium priority: Worth checking" },
    { value: talkTo(recs).length, label: "people to ask about the High priority ideas" }
  ] }), /* @__PURE__ */ import_react7.default.createElement(AiPanel, { text: "Rovo explains the plan and can prepare notes. Nothing is posted until you approve it." }, /* @__PURE__ */ import_react7.default.createElement(AskAI, { primary: true, label: "Plan my week", prompt: `What should we reopen this week ${scopeWords}? Show the top 5 turned-down ideas worth reopening in Second Look's order, the proof for each, and who wrote each reason.` }), /* @__PURE__ */ import_react7.default.createElement(AskAI, { label: "Who should I talk to first?", prompt: `Of the ideas our team turned down ${scopeWords} whose blocker is now done, who wrote the reason for each one? Group them by person, so I know who to talk to first.` })), /* @__PURE__ */ import_react7.default.createElement(import_react8.Stack, { space: "space.150" }, shown.map((r, i) => /* @__PURE__ */ import_react7.default.createElement(import_react8.Box, { key: r.id, xcss: rowBox }, /* @__PURE__ */ import_react7.default.createElement(import_react8.Stack, { space: "space.100" }, /* @__PURE__ */ import_react7.default.createElement(import_react8.Inline, { space: "space.100", alignBlock: "center", shouldWrap: true }, /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, { weight: "bold", color: "color.text.subtlest" }, `#${i + 1}`), /* @__PURE__ */ import_react7.default.createElement(import_react8.Lozenge, { appearance: TONE[r.priority], isBold: r.priority === "High" }, `${r.priority} priority`), /* @__PURE__ */ import_react7.default.createElement(import_react8.Icon, { glyph: r.glyph, label: "", color: "color.icon.subtle" }), /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, { weight: "semibold" }, r.title)), /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, null, r.why), r.rank ? /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, { size: "small", color: "color.text.subtle" }, `Why this rank: ${r.rank}`) : null, /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, { size: "small", color: "color.text.subtle" }, `Next step: ${r.next}`), r.key || r.ai ? /* @__PURE__ */ import_react7.default.createElement(import_react8.Inline, { space: "space.100", alignBlock: "center", shouldWrap: true }, r.key ? /* @__PURE__ */ import_react7.default.createElement(import_react8.Link, { href: browse(r.key), openNewTab: true }, `Open ${r.key}`) : null, r.ai ? /* @__PURE__ */ import_react7.default.createElement(AskAI, { label: r.priority === "High" ? r.sentOn ? "Ask Rovo for any answer" : "Ask Rovo to prepare the note" : "Ask Rovo", prompt: r.ai }) : null) : null)))), recs.length > 6 ? /* @__PURE__ */ import_react7.default.createElement(import_react8.Inline, null, /* @__PURE__ */ import_react7.default.createElement(import_react8.Button, { onClick: () => setAll(!all) }, all ? "Show only the top 6" : `Show all ${recs.length}`)) : null);
};
var WHAT = {
  note: { label: "Note posted", line: (e) => `Comment posted on ${e.key}` },
  followup: { label: "Follow-up created", line: (e) => `Follow-up task ${e.newKey || ""} created from ${e.key}`.replace("  ", " ") },
  link: { label: "Link added", line: (e) => `${e.newKey || "A work item"} linked to ${e.key} (relates to)` }
};
var TYPE_FILTER = [
  { value: "", label: "All changes" },
  { value: "note", label: "Notes posted" },
  { value: "followup", label: "Follow-up tasks created" },
  { value: "link", label: "Links added" }
];
var OUTCOME_CHOICES = [
  { value: "reopened", label: "Reopened" },
  { value: "turned-down-again", label: "Turned down again" },
  { value: "later", label: "Later" }
];
var Activity = ({ onGo, visit = 0 }) => {
  const browse = useBrowse();
  const [data, setData] = (0, import_react7.useState)(null);
  const [error, setError] = (0, import_react7.useState)(null);
  const [marks, setMarks] = (0, import_react7.useState)({});
  const [markError, setMarkError] = (0, import_react7.useState)(null);
  const [type, setType] = (0, import_react7.useState)("");
  const load = () => {
    setError(null);
    call("activity").then((d) => {
      setData(d);
      setMarks(d && d.outcomes || {});
    }).catch(setError);
  };
  (0, import_react7.useEffect)(load, []);
  (0, import_react7.useEffect)(() => {
    if (visit) call("activity").then((d) => {
      setData(d);
      setMarks(d && d.outcomes || {});
    }).catch(() => null);
  }, [visit]);
  const mark = (key, outcome) => {
    const next = marks[key] === outcome ? null : outcome;
    setMarkError(null);
    setMarks({ ...marks, [key]: next });
    call("setOutcome", { key, outcome: next }).catch((e) => {
      setMarks(marks);
      setMarkError(e);
    });
  };
  if (error) return /* @__PURE__ */ import_react7.default.createElement(import_react8.Stack, { space: "space.150" }, /* @__PURE__ */ import_react7.default.createElement(ErrorNote, { error, title: "The activity log couldn't be read" }), /* @__PURE__ */ import_react7.default.createElement(import_react8.Inline, null, /* @__PURE__ */ import_react7.default.createElement(import_react8.Button, { onClick: load }, "Try again")));
  if (!data) return /* @__PURE__ */ import_react7.default.createElement(import_react8.Inline, { space: "space.100", alignBlock: "center" }, /* @__PURE__ */ import_react7.default.createElement(import_react8.Spinner, { label: "Loading" }), /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, null, "Reading the activity log\u2026"));
  const all = asList(data.entries);
  const entries = type ? all.filter((e) => e.type === type) : all;
  const firstOf = /* @__PURE__ */ new Set();
  const showMark = entries.map((e) => {
    if (firstOf.has(e.key)) return false;
    firstOf.add(e.key);
    return true;
  });
  const countOf = (t) => all.filter((e) => e.type === t).length;
  return /* @__PURE__ */ import_react7.default.createElement(import_react8.Stack, { space: "space.300" }, /* @__PURE__ */ import_react7.default.createElement(TabIntro, { title: "Activity", text: "Every change Second Look made in Jira: notes posted, follow-up tasks created and links added, with who made it, when, and whether it came from a button or through Rovo. This list covers every project on this site, and you only see entries about work you can open. Each entry names its project.", steps: STEPS.activity }), all.length ? /* @__PURE__ */ import_react7.default.createElement(import_react8.Stack, { space: "space.100" }, /* @__PURE__ */ import_react7.default.createElement(Stats, { items: [
    { value: countOf("note"), label: "notes posted" },
    { value: countOf("followup"), label: "follow-up tasks created" },
    { value: countOf("link"), label: "links added" },
    { value: Object.values(marks).filter((m) => m === "reopened").length, label: "ideas marked Reopened", zeroText: "Mark an idea Reopened below" }
  ] }), /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, { size: "small", color: "color.text.subtlest" }, `Counted from the ${all.length} most recent entr${all.length === 1 ? "y" : "ies"} you can see. The log keeps the last 100 changes on this site.`)) : null, /* @__PURE__ */ import_react7.default.createElement(import_react8.Inline, { space: "space.150", alignBlock: "end", shouldWrap: true }, all.length ? /* @__PURE__ */ import_react7.default.createElement(import_react8.Box, { xcss: (0, import_react8.xcss)({ minWidth: "240px" }) }, /* @__PURE__ */ import_react7.default.createElement(import_react8.Stack, { space: "space.050" }, /* @__PURE__ */ import_react7.default.createElement(import_react8.Label, { labelFor: "activity-type" }, "Show"), /* @__PURE__ */ import_react7.default.createElement(import_react8.Select, { inputId: "activity-type", value: TYPE_FILTER.find((o) => o.value === type), options: TYPE_FILTER, onChange: (o) => setType(o.value) }))) : null, /* @__PURE__ */ import_react7.default.createElement(import_react8.Button, { iconBefore: "refresh", onClick: load }, "Reload"), all.length && data.timeZone ? /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, { size: "small", color: "color.text.subtle" }, zoneNote(data.timeZone)) : null), !all.length ? /* @__PURE__ */ import_react7.default.createElement(Panel, null, /* @__PURE__ */ import_react7.default.createElement(import_react8.Stack, { space: "space.150" }, /* @__PURE__ */ import_react7.default.createElement(import_react8.Heading, { size: "small" }, "No activity yet"), /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, null, "When someone posts a reconsideration note, creates a follow-up task or adds a link, it shows here with who did it, when, and whether it came from a button or through Rovo."), /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, null, "To try it: open Ideas to reopen, press Prepare a reconsideration note on the suggested card, then Post."), onGo ? /* @__PURE__ */ import_react7.default.createElement(import_react8.Inline, { space: "space.100", shouldWrap: true }, /* @__PURE__ */ import_react7.default.createElement(import_react8.Button, { appearance: "primary", onClick: () => onGo(0) }, "Go to Ideas to reopen"), /* @__PURE__ */ import_react7.default.createElement(import_react8.Button, { onClick: () => onGo(4) }, "Load sample data")) : null)) : !entries.length ? /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, { color: "color.text.subtle" }, "No changes of this kind yet.") : null, markError ? /* @__PURE__ */ import_react7.default.createElement(ErrorNote, { error: markError, title: "The outcome wasn't saved" }) : null, /* @__PURE__ */ import_react7.default.createElement(import_react8.Stack, { space: "space.100" }, entries.map((e, i) => /* @__PURE__ */ import_react7.default.createElement(import_react8.Box, { key: `${e.at}-${i}`, xcss: rowBox }, /* @__PURE__ */ import_react7.default.createElement(import_react8.Stack, { space: "space.100" }, /* @__PURE__ */ import_react7.default.createElement(import_react8.Inline, { space: "space.150", alignBlock: "center", spread: "space-between", shouldWrap: true }, /* @__PURE__ */ import_react7.default.createElement(import_react8.Stack, { space: "space.025" }, /* @__PURE__ */ import_react7.default.createElement(import_react8.Inline, { space: "space.075", alignBlock: "center", shouldWrap: true }, /* @__PURE__ */ import_react7.default.createElement(import_react8.Lozenge, { appearance: "default" }, WHAT[e.type] ? WHAT[e.type].label : e.type), /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, { weight: "semibold" }, WHAT[e.type] ? WHAT[e.type].line(e) : e.type)), /* @__PURE__ */ import_react7.default.createElement(import_react8.Inline, { space: "space.075", alignBlock: "center", shouldWrap: true }, /* @__PURE__ */ import_react7.default.createElement(import_react8.Lozenge, { appearance: "default" }, `Project ${String(e.key || "").split("-")[0]}`), /* @__PURE__ */ import_react7.default.createElement(import_react8.Link, { href: browse(e.key), openNewTab: true }, e.key), e.newKey ? /* @__PURE__ */ import_react7.default.createElement(import_react8.Link, { href: browse(e.newKey), openNewTab: true }, e.newKey) : null, /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, { size: "small", color: "color.text.subtle" }, e.summary))), /* @__PURE__ */ import_react7.default.createElement(import_react8.Inline, { space: "space.075", alignBlock: "center" }, e.by ? /* @__PURE__ */ import_react7.default.createElement(import_react8.User, { accountId: e.by }) : /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, { size: "small" }, "Person not recorded"), /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, { size: "small", color: "color.text.subtle" }, e.via === "ai" ? "through Rovo" : "from a button"), /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, { size: "small", color: "color.text.subtlest" }, shortDate(dayInZone(e.at, data.timeZone))))), showMark[i] ? /* @__PURE__ */ import_react7.default.createElement(import_react8.Inline, { space: "space.075", alignBlock: "center", shouldWrap: true }, /* @__PURE__ */ import_react7.default.createElement(import_react8.Text, { size: "small", color: "color.text.subtle" }, `What happened to ${e.key} afterwards? (marked by a person, not by Second Look)`), OUTCOME_CHOICES.map((o) => /* @__PURE__ */ import_react7.default.createElement(import_react8.Button, { key: o.value, spacing: "compact", appearance: marks[e.key] === o.value ? "primary" : "default", isSelected: marks[e.key] === o.value, onClick: () => mark(e.key, o.value) }, o.label))) : null)))));
};
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  Activity,
  Recommendations,
  notesSent,
  recommend,
  settled,
  talkTo
});
