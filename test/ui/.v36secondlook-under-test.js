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
    var turnedDownAt3 = (r) => r && (r.decidedOn || r.decidedAt || r.closedOn || r.closedAt) || "";
    var when = (r) => {
      const t = Date.parse(String(turnedDownAt3(r)).slice(0, 10));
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
    var reopenOrder2 = (rows) => [...Array.isArray(rows) ? rows : []].sort(compareIdeas);
    module2.exports = { reopenOrder: reopenOrder2, compareIdeas, turnedDownAt: turnedDownAt3, ORDER_TEXT };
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
    var MONTHS3 = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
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
      for (const m of text.matchAll(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (20\d\d)\b/g)) out.push({ text: m[0], index: m.index, at: new Date(Date.UTC(+m[2], MONTHS3[m[1].toLowerCase()] + 1, 1)) });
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

// src/frontend/secondlook.jsx
var secondlook_exports = {};
__export(secondlook_exports, {
  CheckFirst: () => CheckFirst,
  DecisionTimeline: () => DecisionTimeline,
  PossibleDuplicate: () => PossibleDuplicate,
  QueueCard: () => QueueCard,
  STATES: () => STATES,
  SampleLoader: () => SampleLoader,
  SecondLook: () => SecondLook,
  StateTag: () => StateTag,
  bestProject: () => bestProject,
  dayInZone: () => dayInZone,
  distinctIdeas: () => distinctIdeas,
  markedDone: () => markedDone,
  noteTimes: () => noteTimes,
  nowLine: () => nowLine,
  perProjectIdeas: () => perProjectIdeas,
  projectOptions: () => projectOptions,
  scanSummary: () => scanSummary,
  shortDate: () => shortDate,
  startHere: () => startHere,
  waitText: () => waitText,
  whyThisOne: () => whyThisOne,
  zoneLabel: () => zoneLabel,
  zoneNote: () => zoneNote
});
module.exports = __toCommonJS(secondlook_exports);
var import_react5 = __toESM(require("react"));
var import_react6 = require("@forge/react");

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
var stateOf = (s) => STATE[s] || STATE["still-applies"];
var canWrite = (s) => !!(STATE[s] && STATE[s].writes);
var SOURCE = {
  jira: "From Jira",
  rules: "Fixed rules, not AI",
  you: "Your decision"
};
var PAGE_SIZE = 10;
var FILTERS = [
  { value: "open", label: "Blocker may be gone or Worth checking" },
  { value: "blocker-may-be-gone", label: "Blocker may be gone" },
  { value: "worth-checking", label: "Worth checking" },
  { value: "still-applies", label: "Still applies" },
  { value: "inconclusive", label: "No reason written" },
  { value: "all", label: "All four states" }
];
var SORTS = [
  { value: "queue", label: "Queue order (state, then longest wait)" },
  { value: "newest", label: "Turned down most recently" },
  { value: "oldest", label: "Turned down longest ago" },
  { value: "key", label: "Work item key" }
];
var DATA = [
  { value: "all", label: "Real work and sample data" },
  { value: "live", label: "Real work only" },
  { value: "sample", label: "Sample data only" }
];
var DEFAULT_VIEW = { q: "", filter: "open", sort: "queue", data: "all" };
var isDefaultView = (v) => !v || !String(v.q || "").trim() && v.filter === DEFAULT_VIEW.filter && v.sort === DEFAULT_VIEW.sort && (v.data || "all") === "all";
var byData = (rows, data) => (Array.isArray(rows) ? rows : []).filter((r) => data === "live" ? !r.sample : data === "sample" ? !!r.sample : true);
var lower = (s) => String(s || "").toLowerCase();
var dayOf = (r) => {
  const t = new Date(r.decidedOn || r.decidedAt || r.closedOn || r.closedAt || "").getTime();
  return Number.isNaN(t) ? null : t;
};
var keyNum = (k) => {
  const m = String(k || "").match(/^([A-Z][A-Z0-9_]*)-(\d+)$/);
  return m ? [m[1], Number(m[2])] : [String(k || ""), 0];
};
var viewRows = (rows, view) => {
  const v = { ...DEFAULT_VIEW, ...view || {} };
  const words = lower(v.q).split(/\s+/).filter(Boolean);
  let out = (Array.isArray(rows) ? rows : []).filter((r) => {
    if (v.filter === "open") {
      if (r.state !== "blocker-may-be-gone" && r.state !== "worth-checking") return false;
    } else if (v.filter !== "all" && r.state !== v.filter) return false;
    if (!words.length) return true;
    const hay = lower([r.key, r.project, r.summary, r.reason, r.reasonBy, r.reasonWho, r.evidence && r.evidence.key, r.evidence && r.evidence.summary, ...Array.isArray(r.copies) ? r.copies : [], ...Array.isArray(r.links) ? r.links.map((l) => l && l.key) : []].join(" "));
    return words.every((w) => hay.includes(w));
  });
  if (v.sort === "newest" || v.sort === "oldest") {
    const dir = v.sort === "newest" ? -1 : 1;
    out = out.map((r, i) => ({ r, i, d: dayOf(r) })).sort((a, b) => (a.d === null) - (b.d === null) || (a.d === null ? 0 : dir * (a.d - b.d)) || a.i - b.i).map((x) => x.r);
  } else if (v.sort === "key") {
    out = out.slice().sort((a, b) => {
      const [pa, na] = keyNum(a.key);
      const [pb, nb] = keyNum(b.key);
      return pa.localeCompare(pb) || na - nb;
    });
  }
  return out;
};
var stateCounts = (rows) => {
  const c = Object.fromEntries(STATE_ORDER.map((k) => [k, 0]));
  for (const r of Array.isArray(rows) ? rows : []) if (Object.prototype.hasOwnProperty.call(c, r.state)) c[r.state] += 1;
  return c;
};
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
var whyNotListed = (view, allRows, scanned) => {
  const v = { ...DEFAULT_VIEW, ...view || {} };
  const q = String(v.q || "").trim();
  if (!q) return null;
  const all = Array.isArray(allRows) ? allRows : [];
  const anyState = viewRows(all, { ...v, filter: "all", data: "all" });
  if (anyState.length) {
    const inData = byData(anyState, v.data);
    if (!inData.length) return `"${q}" matches ${anyState.length} idea${anyState.length === 1 ? "" : "s"} in ${v.data === "live" ? "sample data" : "real work"}, which the data choice hides.`;
    const r = inData[0];
    const label = STATE[r.state] && STATE[r.state].name || r.state;
    if (r.copyOf) return `${r.key} is a copy of ${r.copyOf} (the same words in the same project), so it is listed under ${r.copyOf}.`;
    return `"${q}" matches ${r.key}, which is ${label}; the state filter hides it. Choose All four states to see it.`;
  }
  const isKey = /^[A-Z][A-Z0-9_]+-\d+$/i.test(q);
  return isKey ? `${q.toUpperCase()} is not among the ${scanned || 0} turned-down items this scan read. It may be finished work, open, in another project than the one picked, past the scan's limit, or not visible to you. Look it up to see what Jira says.` : `Nothing among the ${scanned || 0} turned-down items this scan read matches "${q}".`;
};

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
var Eyebrow = ({ children, color = "color.text.subtlest" }) => /* @__PURE__ */ import_react3.default.createElement(import_react4.Text, { size: "small", weight: "bold", color }, String(children).toUpperCase());
var panelBox = (0, import_react4.xcss)({ ...surface, padding: "space.300" });
var Panel = ({ children }) => /* @__PURE__ */ import_react3.default.createElement(import_react4.Box, { xcss: panelBox }, children);
var STATE_NAMES = {
  "blocker-may-be-gone": "Blocker may be gone",
  "worth-checking": "Worth checking",
  "still-applies": "Still applies",
  inconclusive: "No reason written"
};
var STATE_COLORS = [
  // (v33) The same colours as the state lozenges: blue, grey, yellow, purple. No green, because no state is a guarantee.
  { key: "Blocker may be gone", value: "#1D7AFC" },
  { key: "Worth checking", value: "#8590A2" },
  { key: "Still applies", value: "#E2B203" },
  { key: "No reason written", value: "#8270DB" }
];
var ORDER = Object.values(STATE_NAMES);
var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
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
var ChartBox = ({ children }) => /* @__PURE__ */ import_react3.default.createElement(import_react4.Box, { xcss: chartBox }, children);
var nameOf = (s) => STATE_NAMES[s] || STATE_NAMES["still-applies"];
var personOf = (r) => String(r.reasonWho || r.reasonBy || "").split(",")[0].trim() || null;
var chartData = (rows) => {
  const list = Array.isArray(rows) ? rows : [];
  const byState2 = ORDER.map((label) => ({ label, count: list.filter((r) => nameOf(r.state) === label).length })).filter((x) => x.count);
  const months = /* @__PURE__ */ new Map();
  for (const r of list) {
    const d = new Date((0, import_order.turnedDownAt)(r) || "");
    if (Number.isNaN(d.getTime())) continue;
    const sortKey = d.getUTCFullYear() * 12 + d.getUTCMonth();
    const label = `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`;
    if (!months.has(sortKey)) months.set(sortKey, { label, counts: {} });
    const m = months.get(sortKey);
    m.counts[nameOf(r.state)] = (m.counts[nameOf(r.state)] || 0) + 1;
  }
  const byMonth = [];
  [...months.keys()].sort((a, b) => a - b).forEach((k) => {
    const m = months.get(k);
    ORDER.forEach((st) => {
      if (m.counts[st]) byMonth.push({ month: m.label, count: m.counts[st], status: st });
    });
  });
  const projects = new Set(list.map((r) => r.project || String(r.key || "").split("-")[0]));
  const groupOf = projects.size > 1 ? (r) => r.project || String(r.key || "").split("-")[0] : personOf;
  const groups = /* @__PURE__ */ new Map();
  const byPerson = projects.size <= 1;
  for (const r of list) {
    if (byPerson && r.state === "inconclusive") continue;
    const g = groupOf(r);
    if (!g) continue;
    if (!groups.has(g)) groups.set(g, {});
    const c = groups.get(g);
    c[nameOf(r.state)] = (c[nameOf(r.state)] || 0) + 1;
  }
  const ready = (c) => (c["Blocker may be gone"] || 0) * 100 + (c["Worth checking"] || 0) * 10 + Object.values(c).reduce((a, b) => a + b, 0);
  const byGroup = [];
  const ranked = [...groups.entries()].sort((a, b) => ready(b[1]) - ready(a[1]) || String(a[0]).localeCompare(String(b[0])));
  const shownGroups = ranked.slice(0, 8);
  shownGroups.forEach(([g, c]) => {
    ORDER.forEach((st) => {
      if (c[st]) byGroup.push({ group: g, count: c[st], status: st });
    });
  });
  return {
    byState: byState2,
    byMonth,
    byGroup,
    groupBy: projects.size > 1 ? "project" : "person",
    monthCount: months.size,
    groupNames: shownGroups.map(([g]) => g),
    groupCount: ranked.length,
    groupsWithReady: ranked.filter(([, c]) => c["Blocker may be gone"]).map(([g]) => g)
  };
};
var Overview = ({ rows }) => {
  const d = chartData(rows);
  if (!d.byState.length) return null;
  const total = d.byState.reduce((a, b) => a + b.count, 0);
  return /* @__PURE__ */ import_react3.default.createElement(import_react4.Inline, { space: "space.150", shouldWrap: true, alignBlock: "stretch" }, /* @__PURE__ */ import_react3.default.createElement(ChartBox, null, /* @__PURE__ */ import_react3.default.createElement(
    import_react4.PieChart,
    {
      title: `Where your ${total} turned-down ideas stand`,
      subtitle: "Each slice is a number of ideas",
      data: d.byState,
      colorAccessor: "label",
      labelAccessor: "label",
      valueAccessor: "count",
      colorPalette: STATE_COLORS,
      showMarkLabels: true,
      height: 280,
      showBorder: false,
      hideMenu: true
    }
  )), d.monthCount > 1 ? /* @__PURE__ */ import_react3.default.createElement(ChartBox, null, /* @__PURE__ */ import_react3.default.createElement(
    import_react4.StackBarChart,
    {
      title: "When they were turned down",
      subtitle: "Coloured by each idea's state today",
      data: d.byMonth,
      xAccessor: "month",
      yAccessor: "count",
      colorAccessor: "status",
      colorPalette: STATE_COLORS,
      height: 280,
      showBorder: false,
      hideMenu: true
    }
  )) : null, d.byGroup.length ? /* @__PURE__ */ import_react3.default.createElement(ChartBox, null, /* @__PURE__ */ import_react3.default.createElement(
    import_react4.HorizontalStackBarChart,
    {
      title: d.groupBy === "project" ? "Blocker may be gone, by project" : "Who wrote the reasons",
      subtitle: d.groupBy === "project" ? "Blue bars are Blocker may be gone. A longer blue bar means more ideas ready." : d.groupCount > d.groupNames.length ? `The ${d.groupNames.length} people with the most Blocker may be gone, of ${d.groupCount} who wrote a reason. The blue bars are Blocker may be gone. Ideas with no reason written are not counted.` : `All ${d.groupCount} people who wrote a reason. A longer blue bar means more ideas ready. The blue bars are Blocker may be gone. Ideas with no reason written are not counted.`,
      data: d.byGroup,
      xAccessor: "group",
      yAccessor: "count",
      colorAccessor: "status",
      colorPalette: STATE_COLORS,
      height: 280,
      plotMarginRight: "space.300",
      showBorder: false,
      hideMenu: true
    }
  )) : null);
};

// src/frontend/secondlook.jsx
var import_order2 = __toESM(require_order());
var import_eligibility = __toESM(require_eligibility());
var import_timeline = __toESM(require_timeline());
var noTeamRules = (r) => !r || !asList(r.resolutions).length && !asList(r.labels).length && !asList(r.ignoreResolutions).length;
var CheckFirst = ({ text, checked, onChange, id }) => /* @__PURE__ */ import_react5.default.createElement(import_react6.SectionMessage, { appearance: "warning", title: "Check this in Jira first" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.075" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, null, text), /* @__PURE__ */ import_react5.default.createElement(import_react6.Checkbox, { id, label: "I checked this in Jira", isChecked: checked, onChange: (e) => onChange(!!(e && e.target ? e.target.checked : !checked)) })));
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
var StateTag = ({ state }) => {
  const st = stateOf(state);
  return /* @__PURE__ */ import_react5.default.createElement(import_react6.Tooltip, { content: st.meaning }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Lozenge, { appearance: st.lozenge }, st.name));
};
var LOOK = Object.fromEntries(STATES.map((s) => [s.key, s]));
var MONTHS2 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var shortDate = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : `${d.getUTCDate()} ${MONTHS2[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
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
var minutesAgo = (iso) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 6e4));
  return m < 1 ? "just now" : m === 1 ? "1 minute ago" : m < 60 ? `${m} minutes ago` : `${Math.round(m / 60)} hours ago`;
};
var scanSummary = (scan) => {
  if (!scan || !scan.turnedDownFound) return null;
  const bits = [`Scan: ${scan.checked} of ${scan.turnedDownFound} turned-down item${scan.turnedDownFound === 1 ? "" : "s"} checked`];
  if (scan.notChecked) bits.push(`${scan.notChecked} not checked because of the scan limit`);
  const h = scan.history || null;
  if (h) {
    if (h["not-read"]) bits.push(`${h["not-read"]} whose change history was not read (past the per-scan limit)`);
    if (h.partial) bits.push(`${h.partial} with change history only partly read`);
    if (h.failed) bits.push(`${h.failed} whose change history could not be read`);
  } else if (scan.historyPartial) bits.push(`${scan.historyPartial} without full change history`);
  if (scan.commentsPartial) bits.push(`${scan.commentsPartial} with comments not all read`);
  const cut = scan.searchLimitReached ? " Jira has more turned-down work than one scan reads, so this is a partial scan: pick one project to see all of its older work." : "";
  return `${bits.join(" \xB7 ")}. Items you can't open in Jira are not counted.${cut}`;
};
var projectOptions = (projects, allowAll) => [
  ...allowAll ? [{ label: "All projects I can see", value: "" }] : [],
  ...asList(projects, "values").filter((p) => p && p.key).map((p) => ({ label: `${p.name || p.key} (${p.key})`, value: p.key }))
];
var Posted = ({ row, posted }) => {
  const browse = useBrowse();
  const [task, setTask] = (0, import_react5.useState)(null);
  const [preview, setPreview] = (0, import_react5.useState)(null);
  const [busy, setBusy] = (0, import_react5.useState)(false);
  const [error, setError] = (0, import_react5.useState)(null);
  const [checkedIt, setCheckedIt] = (0, import_react5.useState)(false);
  const look = async () => {
    setBusy(true);
    setError(null);
    try {
      setPreview(await call("followUpPreview", { key: row.key }));
    } catch (e) {
      setError(e);
    }
    setBusy(false);
  };
  const make = async () => {
    setBusy(true);
    setError(null);
    try {
      setTask(await call("followUp", { key: row.key, proposalId: preview.proposalId, payloadHash: preview.payloadHash, confirmedWeak: checkedIt }));
      setPreview(null);
    } catch (e) {
      setError(e);
    }
    setBusy(false);
  };
  const retryLink = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await call("retryFollowUpLink", { key: row.key });
      setTask({ ...task, linked: r.linked, note: r.note, tries: (task.tries || 0) + 1 });
    } catch (e) {
      setError(e);
    }
    setBusy(false);
  };
  const p = preview && preview.preview;
  const commentId = posted && posted.commentId;
  return /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.150" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.SectionMessage, { appearance: "success", title: posted && posted.alreadyPosted ? `Already posted on ${row.key}` : `Note posted on ${row.key}` }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.100" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, null, posted && posted.alreadyPosted ? `This exact note was already on ${row.key}, so it was not posted again.` : `Your note is now a comment on ${row.key}, posted as you. It is recorded in Activity.`), commentId ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Link, { href: `${browse(row.key)}?focusedCommentId=${encodeURIComponent(commentId)}`, openNewTab: true }, "Open the comment in Jira") : /* @__PURE__ */ import_react5.default.createElement(import_react6.Link, { href: browse(row.key), openNewTab: true }, `Open ${row.key} in Jira`))), /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.100" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Heading, { size: "xsmall" }, "Follow-up task (optional)"), task && task.key && task.linked !== false ? /* @__PURE__ */ import_react5.default.createElement(import_react6.SectionMessage, { appearance: "success", title: task.created ? `Follow-up task ${task.key} created` : `Follow-up task ${task.key} already existed` }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, null, /* @__PURE__ */ import_react5.default.createElement(import_react6.Link, { href: browse(task.key), openNewTab: true }, task.key), ` is linked to ${row.key} (relates to), with the original reason and what changed in its description.`)) : null, task && task.key && task.linked === false ? /* @__PURE__ */ import_react5.default.createElement(import_react6.SectionMessage, { appearance: "warning", title: `${task.key} was created, but the link is pending` }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.100" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, null, /* @__PURE__ */ import_react5.default.createElement(import_react6.Link, { href: browse(task.key), openNewTab: true }, task.key), ` exists, but it is not linked to ${row.key} yet. Retrying is safe: it only adds the approved relates-to link between these two items, and never creates another task.`), task.tries ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { weight: "semibold" }, `Tried again${task.tries > 1 ? ` (${task.tries} times)` : ""}: still not linked. You can link them in Jira instead: open ${task.key}, then Link work item.`) : null, /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { space: "space.100", alignBlock: "center" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Button, { isDisabled: busy, onClick: retryLink }, busy ? "Linking\u2026" : "Retry the link")))) : null, task && task.key ? null : p ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.075" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { weight: "semibold" }, `Confirming creates a new work item in project ${p.project}, as you:`), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small" }, `Project: ${p.project}`), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small" }, `Work type: ${p.issueType}`), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small" }, `Summary: ${p.title}`), asList(p.description).length ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Box, { xcss: quote2 }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.050" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", weight: "semibold" }, "Description"), asList(p.description).map((l, i) => /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { key: i, size: "small" }, String(l || " "))))) : null, p.label ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small" }, `Label: ${p.label}`) : null, /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small" }, `Link: ${p.linkTo} relates to the new item${p.linkType ? ` (${p.linkType})` : ""}`), p.existing ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small" }, `A follow-up task already exists (${p.existing}), so confirming returns it instead of creating another.`) : null, preview.checkFirst ? /* @__PURE__ */ import_react5.default.createElement(CheckFirst, { id: `check-task-${row.key}`, text: preview.checkFirst, checked: checkedIt, onChange: setCheckedIt }) : null, /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { space: "space.100", alignBlock: "center" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Button, { appearance: "primary", isDisabled: busy || !!preview.checkFirst && !checkedIt, onClick: make }, busy ? "Creating\u2026" : "Create this task"), /* @__PURE__ */ import_react5.default.createElement(import_react6.Button, { appearance: "subtle", isDisabled: busy, onClick: () => setPreview(null) }, "Cancel"))) : /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { space: "space.100", alignBlock: "center" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Button, { isDisabled: busy, onClick: look }, busy ? "Preparing\u2026" : "Create a follow-up task"), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, "You'll see exactly what will be created before anything is made.")), error ? /* @__PURE__ */ import_react5.default.createElement(ErrorNote, { error, title: task && task.key ? "The link wasn't added" : "The task wasn't created" }) : null));
};
var Reconsider = ({ row, onClose }) => {
  const [text, setText] = (0, import_react5.useState)(row.draft || "");
  const [prepared, setPrepared] = (0, import_react5.useState)(null);
  const [busy, setBusy] = (0, import_react5.useState)(false);
  const [done, setDone] = (0, import_react5.useState)(null);
  const [error, setError] = (0, import_react5.useState)(null);
  const [checkedIt, setCheckedIt] = (0, import_react5.useState)(false);
  const prepare = async () => {
    setBusy(true);
    setError(null);
    try {
      setPrepared(await call("prepareReconsider", { key: row.key, text }));
      setCheckedIt(false);
    } catch (e) {
      setError(e);
    }
    setBusy(false);
  };
  const post = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await call("postReconsider", { key: row.key, text: prepared.text, proposalId: prepared.proposalId, confirmedWeak: checkedIt });
      setDone(r && typeof r === "object" ? r : { ok: true });
    } catch (e) {
      setError(e);
    }
    setBusy(false);
  };
  if (done) return /* @__PURE__ */ import_react5.default.createElement(Posted, { row, posted: done });
  if (prepared) {
    const weak = prepared.checkFirst;
    return /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.100" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", weight: "semibold" }, `This exact note will be posted on ${row.key}, as you`), /* @__PURE__ */ import_react5.default.createElement(import_react6.Box, { xcss: quote2 }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.050" }, String(prepared.text || "").split("\n").map((l, i) => /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { key: i }, l || " ")))), /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.025" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small" }, `Where: a comment on ${row.key}`), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small" }, "Posted as: you, with your Jira account"), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small" }, `Who sees it: anyone who can view ${row.key}. Jira notifies watchers by your site's notification settings.`), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small" }, "When you press Post: Second Look checks the evidence again first. If anything changed, nothing is posted."), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small" }, "Afterwards: the note is recorded in Activity. You can then create a follow-up task."), prepared.evidenceQuality ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small" }, `Evidence: ${prepared.evidenceQuality}`) : null), weak ? /* @__PURE__ */ import_react5.default.createElement(CheckFirst, { id: `check-note-${row.key}`, text: weak, checked: checkedIt, onChange: setCheckedIt }) : null, /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { space: "space.100", alignBlock: "center" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Button, { appearance: "primary", isDisabled: busy || !!weak && !checkedIt, onClick: post }, busy ? "Posting\u2026" : `Post as comment on ${row.key}`), /* @__PURE__ */ import_react5.default.createElement(import_react6.Button, { appearance: "subtle", isDisabled: busy, onClick: () => {
      setPrepared(null);
      setError(null);
    } }, "Edit")), error ? /* @__PURE__ */ import_react5.default.createElement(ErrorNote, { error, title: "The comment wasn't posted" }) : null, error && /expired|prepare (it|the change) again/i.test(String(error.message || error)) ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, null, /* @__PURE__ */ import_react5.default.createElement(import_react6.Button, { isDisabled: busy, onClick: prepare }, busy ? "Checking\u2026" : "Prepare again")) : null);
  }
  return /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.100" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Label, { labelFor: `draft-${row.key}` }, `Draft note for the people on ${row.key} (edit it as you like)`), /* @__PURE__ */ import_react5.default.createElement(import_react6.TextArea, { id: `draft-${row.key}`, value: text, minimumRows: 7, resize: "vertical", onChange: (e) => setText(e.target.value) }), /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { space: "space.100", alignBlock: "center" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Button, { appearance: "primary", isDisabled: busy || text.trim().length < 10, onClick: prepare }, busy ? "Checking\u2026" : "Prepare to post"), /* @__PURE__ */ import_react5.default.createElement(import_react6.Button, { appearance: "subtle", isDisabled: busy, onClick: onClose }, "Cancel")), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, "Prepare re-checks Jira and shows the exact note and where it goes. Nothing is posted until you press Post."), error ? /* @__PURE__ */ import_react5.default.createElement(ErrorNote, { error, title: "The note wasn't prepared" }) : null);
};
var gap = (fromIso, toIso) => {
  const a = new Date(fromIso);
  const b = new Date(toIso);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) || b < a) return null;
  const days = Math.round((b - a) / 864e5);
  if (days < 1) return "the same day";
  if (days < 45) return `${days} day${days === 1 ? "" : "s"} later`;
  const months = Math.round(days / 30.4);
  return months < 18 ? `${months} months later` : `${Math.round(months / 12)} years later`;
};
var waitText = (row) => {
  const ev = row && row.evidence;
  if (!ev || ev.kind !== "link" || row.sample) return null;
  const from = turnedDownDay(row);
  const to = finishedDay(ev);
  return from && to ? gap(from, to) : null;
};
var turnedDownDay = (row) => (0, import_order2.turnedDownAt)(row) || null;
var closedDay = (row) => row.closedOn || row.closedAt || null;
var finishedDay = (ev) => ev ? ev.resolvedOn || ev.resolved || null : null;
var nowLine = (ev) => {
  if (!ev) return null;
  if (ev.kind === "cancelled") {
    const how = String(ev.how || "");
    const label = how.match(/label "([^"]+)"/);
    const as = how.match(/^closed as (.+)$/);
    return `Closed without being done${label ? ` (label "${label[1]}")` : as ? ` (closed as ${as[1]})` : ""}`;
  }
  if (ev.kind === "open-link") return "Not done yet";
  if (ev.kind === "link-no-resolution") return "Marked done, but Jira doesn't say it was fixed";
  const done = shortDate(finishedDay(ev));
  return done ? `Finished on ${done}` : "Finished in Jira";
};
var Timeline = ({ row, full = false }) => {
  const ev = row.evidence;
  const from = turnedDownDay(row);
  const to = ev && (ev.kind === "link" || ev.kind === "condition") ? finishedDay(ev) : null;
  const said = shortDate(from);
  const done = shortDate(to);
  const wait = waitText(row);
  if (!said || !done) return null;
  const foot = [row.timeZone ? `Dates in ${zoneLabel(row.timeZone)}` : null, row.sample ? "sample data: the reason dates are made up, and the blocker was finished when the sample was loaded" : null].filter(Boolean).join(" \xB7 ");
  return /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.050" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { space: "space.100", alignBlock: "center", shouldWrap: true }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Icon, { glyph: "calendar", label: "", color: "color.icon.subtle" }), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", weight: "semibold" }, `Turned down ${said}`), /* @__PURE__ */ import_react5.default.createElement(import_react6.Icon, { glyph: "arrow-right", label: "", color: "color.icon.subtle" }), wait ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, wait) : null, wait ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Icon, { glyph: "arrow-right", label: "", color: "color.icon.subtle" }) : null, /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", weight: "semibold" }, `${ev.kind === "link" ? "Blocker done" : "Related work finished"} ${done}`)), foot && (full || row.sample) ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtlest" }, `${full ? foot : foot.replace(/^Dates in [^·]*· /, "")}.`) : null);
};
var BeforeNow = ({ row, full = false }) => {
  const browse = useBrowse();
  const ev = row.evidence;
  const when = shortDate(turnedDownDay(row));
  const byLine = row.reasonSource === "text" ? [row.reasonBy ? `The reason names ${row.reasonBy}` : null, row.reasonDateFromText && (row.reasonWrittenOn || row.reasonOn) ? `dated ${shortDate(row.reasonWrittenOn || row.reasonOn)} in the text` : null, row.reasonPostedBy || row.reasonPostedOn ? `posted in Jira${row.reasonPostedBy ? ` by ${row.reasonPostedBy}` : ""}${row.reasonPostedOn ? ` on ${shortDate(row.reasonPostedOn)}` : ""}` : null].filter(Boolean).join(" \xB7 ") : [row.reasonBy ? `Reason written by ${row.reasonBy}` : null, row.reasonBy ? shortDate(row.reasonWrittenOn || row.reasonOn) : null].filter(Boolean).join(" \xB7 ");
  const closer = row.closedBy && (!row.reasonBy || !String(row.closedBy).toLowerCase().startsWith(String(row.reasonWho || row.reasonBy).toLowerCase())) ? `Closed in Jira by ${row.closedBy}${closedDay(row) ? ` on ${shortDate(closedDay(row))}` : ""}` : null;
  const tone = nowOf[row.state] || beforeBox;
  return /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { space: "space.150", shouldWrap: true, alignBlock: "stretch" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Box, { xcss: beforeBox }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.075" }, /* @__PURE__ */ import_react5.default.createElement(Eyebrow, null, `Original decision \xB7 ${SOURCE.jira}`), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, null, row.reason ? `"${row.reason}"` : "No reason was written down."), full && (row.closedHow || row.outcome) ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, `How it was closed: ${row.closedHow || `closed as ${row.outcome}`}${row.jira ? `. In Jira: status ${row.jira.status || "none"}, resolution ${row.jira.resolution || "none"}` : ""}`) : null, byLine ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, byLine) : null, full && closer ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, closer) : null)), /* @__PURE__ */ import_react5.default.createElement(import_react6.Box, { xcss: tone }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.075" }, /* @__PURE__ */ import_react5.default.createElement(Eyebrow, null, `What happened afterwards \xB7 ${SOURCE.jira}`), ev && ev.key ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.050" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { weight: "semibold" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Link, { href: browse(ev.key), openNewTab: true }, ev.key), ` ${ev.summary || ""}`), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, nowLine(ev))) : ev && ev.sentence ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, null, ev.sentence) : /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { color: "color.text.subtle" }, "Second Look found nothing in Jira since the decision that bears on the reason."), row.evidenceQuality && (row.state === "blocker-may-be-gone" || row.state === "worth-checking") ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, `Evidence: ${row.evidenceQuality}`) : null, ev && ev.kind === "comment" && ev.commentId ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Link, { href: `${browse(row.key)}?focusedCommentId=${encodeURIComponent(ev.commentId)}`, openNewTab: true }, "Open the comment in Jira") : null)));
};
var dotTone = { created: "color.icon.subtle", reason: "color.icon.subtle", posted: "color.icon.subtle", closed: "color.icon.danger", comment: "color.icon.discovery", blocker: "color.icon.success", checked: "color.icon.information" };
var dotGlyph = { created: "add", reason: "comment", posted: "comment", closed: "cross-circle", comment: "comment", blocker: "check-circle", checked: "search" };
var DecisionTimeline = ({ row }) => {
  const browse = useBrowse();
  const events = (0, import_timeline.decisionTimeline)(row, { checkedOn: row.checkedOn || null });
  if (events.length < 2) return null;
  return /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.050" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", weight: "semibold" }, "Decision timeline"), events.map((e, i) => /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { key: i, space: "space.100", alignBlock: "center", shouldWrap: true }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Icon, { glyph: dotGlyph[e.kind] || "calendar", label: "", color: dotTone[e.kind] || "color.icon.subtle", size: "small" }), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, shortDate(e.day)), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small" }, e.text), e.kind === "comment" && e.commentId ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Link, { href: `${browse(row.key)}?focusedCommentId=${encodeURIComponent(e.commentId)}`, openNewTab: true }, "Open") : null, e.kind === "blocker" && e.key ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Link, { href: browse(e.key), openNewTab: true }, "Open") : null)));
};
var PossibleDuplicate = ({ row }) => {
  const browse = useBrowse();
  const d = asList(row.possibleDuplicates);
  if (!d.length) return null;
  return /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { space: "space.050", alignBlock: "center", shouldWrap: true }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Icon, { glyph: "copy", label: "", color: "color.icon.warning", size: "small" }), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, "May be the same idea as"), d.map((x, i) => /* @__PURE__ */ import_react5.default.createElement(import_react6.Link, { key: x.key, href: browse(x.key), openNewTab: true }, `${x.key}${i < d.length - 1 ? "," : ""}`)), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, `(titles share ${asList(d[0].shared).map((w) => `"${w}"`).join(", ")}). Check before reopening both.`));
};
var assessOf = byState((st) => ({ borderColor: st.edge, borderStyle: "solid", borderWidth: "border.width", borderRadius: "border.radius.200", padding: "space.150", backgroundColor: "elevation.surface" }));
var QueueCard = ({ row, extra, spotlight }) => {
  const browse = useBrowse();
  const [drafting, setDrafting] = (0, import_react5.useState)(false);
  const [details, setDetails] = (0, import_react5.useState)(false);
  const ev = row.evidence;
  const wait = waitText(row);
  const st = stateOf(row.state);
  const writable = canWrite(row.state) && !!row.draft;
  return /* @__PURE__ */ import_react5.default.createElement(import_react6.Box, { xcss: cardOf[row.state] || cardOf["still-applies"] }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.200" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.075" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { space: "space.100", alignBlock: "center", shouldWrap: true }, /* @__PURE__ */ import_react5.default.createElement(StateTag, { state: row.state }), /* @__PURE__ */ import_react5.default.createElement(import_react6.Link, { href: browse(row.key), openNewTab: true }, row.key), row.project ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtlest" }, `Project ${row.project}`) : null, row.sample ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtlest" }, "Sample data") : null), /* @__PURE__ */ import_react5.default.createElement(import_react6.Heading, { size: "small" }, row.summary), asList(row.copies).length ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, `Same idea also filed as ${asList(row.copies).join(", ")}`) : null, /* @__PURE__ */ import_react5.default.createElement(PossibleDuplicate, { row })), /* @__PURE__ */ import_react5.default.createElement(BeforeNow, { row, full: details || spotlight }), /* @__PURE__ */ import_react5.default.createElement(Timeline, { row, full: details || spotlight }), /* @__PURE__ */ import_react5.default.createElement(import_react6.Box, { xcss: assessOf[row.state] || assessOf["still-applies"] }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.075" }, /* @__PURE__ */ import_react5.default.createElement(Eyebrow, null, `Second Look's assessment \xB7 ${SOURCE.rules}`), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, null, /* @__PURE__ */ import_react5.default.createElement(import_react6.Strong, null, `${st.name}. `), st.meaning), spotlight && row.state === "blocker-may-be-gone" && ev && ev.key ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, null, `Why it qualifies: ${row.key} was turned down because of ${ev.key}. ${ev.sentence || `${ev.key} is now done.`}${wait ? ` That happened ${wait}.` : ""}`) : row.why ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small" }, row.why) : null, asList(row.notes).map((n, i) => /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { key: i, size: "small", color: "color.text.warning" }, n)), spotlight || details ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, `What Second Look can't tell: ${st.uncertain}`) : null)), details ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.100" }, asList(row.steps).length ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.050" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", weight: "semibold" }, "How the rules reached this state"), asList(row.steps).map((x, i) => /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { key: i, size: "small" }, `${i + 1}. ${x}`))) : null, /* @__PURE__ */ import_react5.default.createElement(DecisionTimeline, { row })) : null, drafting ? /* @__PURE__ */ import_react5.default.createElement(Reconsider, { row, onClose: () => setDrafting(false) }) : /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.075" }, /* @__PURE__ */ import_react5.default.createElement(Eyebrow, null, `Next step \xB7 ${SOURCE.you}`), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, row.noteSentOn ? `A note from Second Look went on ${row.key} on ${shortDate(row.noteSentOn)}. Wait for the answer, then mark the outcome in Activity.` : st.next), /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { space: "space.100", alignBlock: "center", shouldWrap: true }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Button, { appearance: writable ? "default" : "primary", onClick: () => setDetails(!details) }, details ? "Hide evidence" : "Review evidence"), writable ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Button, { appearance: row.noteSentOn ? "default" : "primary", onClick: () => setDrafting(true) }, row.noteSentOn ? "Prepare another note" : "Prepare a reconsideration note") : null, /* @__PURE__ */ import_react5.default.createElement(import_react6.Link, { href: browse(row.key), openNewTab: true }, `Open ${row.key} in Jira`), /* @__PURE__ */ import_react5.default.createElement(AskAI, { label: `Ask Rovo about ${row.key}`, prompt: canWrite(row.state) ? `Look at ${row.key}. Why was it turned down, and what has changed since? Suggest the smallest first version we could build now, and who to ask.` : `Why was ${row.key} turned down, and does that reason still hold today?` }), asList(extra)), !canWrite(row.state) && details ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtlest" }, `Notes and follow-up tasks are offered only for Blocker may be gone and Worth checking. Second Look's server refuses them for ${st.name} too.`) : null)));
};
var KeyLookup = ({ issueKey }) => {
  const [res, setRes] = (0, import_react5.useState)(null);
  const [busy, setBusy] = (0, import_react5.useState)(false);
  const [err, setErr] = (0, import_react5.useState)(null);
  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      setRes(await call("lookupKey", { key: issueKey }));
    } catch (e) {
      setErr(e);
    }
    setBusy(false);
  };
  if (res) return /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, null, res.text);
  return /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { space: "space.100", alignBlock: "center" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Button, { onClick: go, isDisabled: busy }, `Look up ${issueKey} in Jira`), busy ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Spinner, { label: "Looking it up" }) : null, err ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { color: "color.text.danger" }, `It couldn't be looked up: ${err.message || err}`) : null);
};
var Cards = ({ rows, belowTop = false }) => {
  const [n, setN] = (0, import_react5.useState)(PAGE_SIZE);
  (0, import_react5.useEffect)(() => {
    setN(PAGE_SIZE);
  }, [rows.length]);
  const shown = rows.slice(0, n);
  return /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.200" }, shown.map((r) => /* @__PURE__ */ import_react5.default.createElement(QueueCard, { key: r.key, row: r })), rows.length > n ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { space: "space.100", alignBlock: "center" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Button, { onClick: () => setN(n + PAGE_SIZE) }, `Show ${Math.min(PAGE_SIZE, rows.length - n)} more`), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, `Showing the first ${shown.length} of the ${rows.length} in this list${belowTop ? ", below the suggested idea" : ""}`)) : null);
};
var Others = ({ rows }) => {
  const browse = useBrowse();
  const [open, setOpen] = (0, import_react5.useState)(false);
  if (!rows.length) return null;
  const still = rows.filter((r) => r.state === "still-applies").length;
  const none = rows.length - still;
  const parts = [still ? `${still} Still applies` : null, none ? `${none} No reason written` : null].filter(Boolean).join(" and ");
  return /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.100" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { space: "space.100", alignBlock: "center", shouldWrap: true }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { color: "color.text.subtle" }, `Also checked: ${parts}. These need no action now.`), /* @__PURE__ */ import_react5.default.createElement(import_react6.Button, { appearance: "subtle", spacing: "compact", onClick: () => setOpen(!open) }, open ? "Hide" : `Show all ${rows.length}`)), open ? /* @__PURE__ */ import_react5.default.createElement(
    import_react6.DynamicTable,
    {
      head: { cells: [{ key: "v", content: "State" }, { key: "k", content: "Work item" }, { key: "s", content: "Idea" }] },
      rows: rows.map((r) => ({ key: r.key, cells: [
        { key: "v", content: /* @__PURE__ */ import_react5.default.createElement(import_react6.Lozenge, { appearance: stateOf(r.state).lozenge }, stateOf(r.state).name) },
        { key: "k", content: /* @__PURE__ */ import_react5.default.createElement(import_react6.Link, { href: browse(r.key), openNewTab: true }, r.key) },
        { key: "s", content: r.summary }
      ] }))
    }
  ) : null, open && none ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, "Writing a reason when you close work lets Second Look check it later.") : null);
};
var SampleLoader = ({ projects, onLoaded, compact }) => {
  const [project, setProject] = (0, import_react5.useState)(null);
  const [facts, setFacts] = (0, import_react5.useState)(null);
  const [confirmed, setConfirmed] = (0, import_react5.useState)(false);
  const [nonEmptyOk, setNonEmptyOk] = (0, import_react5.useState)(false);
  const [progress, setProgress] = (0, import_react5.useState)(null);
  const [busy, setBusy] = (0, import_react5.useState)(false);
  const [error, setError] = (0, import_react5.useState)(null);
  const running = (0, import_react5.useRef)(false);
  const [needProject, setNeedProject] = (0, import_react5.useState)(false);
  const target = async (p, includeExisting) => {
    try {
      setFacts(await call("sampleTarget", { projectKey: p.value, includeExisting }));
    } catch (e) {
      setError(e);
    }
  };
  const choose = async (p) => {
    setProject(p);
    setFacts(null);
    setConfirmed(false);
    setNonEmptyOk(false);
    setError(null);
    setProgress(null);
    if (!p) return;
    await target(p, false);
  };
  const tickNonEmpty = async (on) => {
    setNonEmptyOk(on);
    if (on && project) await target(project, true);
  };
  const others = facts ? facts.otherItems : 0;
  const blocked = facts && facts.blocked;
  const ready = !!(project && facts && facts.confirmId && confirmed && (!others || nonEmptyOk) && !blocked);
  const load = async () => {
    if (running.current) return;
    if (!project) {
      setNeedProject(true);
      return;
    }
    if (!ready) return;
    setNeedProject(false);
    running.current = true;
    setBusy(true);
    setError(null);
    setProgress({ done: 0, total: facts.adds.items, next: 0, notes: [] });
    let start = 0;
    let runId = null;
    try {
      while (start !== null) {
        const r = await call("loadGraveyard", start === 0 ? { projectKey: project.value, start, confirmId: facts.confirmId } : { projectKey: project.value, start, runId }, 6e4);
        setProgress(r);
        runId = r.runId;
        start = r.next;
      }
      if (onLoaded) onLoaded(project);
    } catch (e) {
      setError(e);
      setConfirmed(false);
      await target(project, nonEmptyOk);
    }
    running.current = false;
    setBusy(false);
  };
  const finished = progress && progress.next === null && !busy;
  const adds = facts && facts.adds;
  return /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.150" }, !compact ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Heading, { size: "small" }, "Sample data") : null, /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, null, "Adds 28 ideas a made-up team turned down, each with its reason, plus the 13 pieces of work they were waiting on. This creates real work items, so use an empty test project. It loads only once per project."), /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { space: "space.100", alignBlock: "center", shouldWrap: true }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Box, { xcss: (0, import_react6.xcss)({ minWidth: "300px" }) }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Select, { inputId: compact ? "sampleproject-empty" : "sampleproject", placeholder: "Choose an empty test project", value: project, onChange: choose, options: projectOptions(projects, false), isDisabled: busy })), /* @__PURE__ */ import_react5.default.createElement(import_react6.Button, { appearance: "primary", isDisabled: busy || !ready, onClick: load }, busy ? "Loading\u2026" : "Load sample data")), needProject && !project ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { color: "color.text.danger" }, "Choose an empty test project first.") : null, blocked === "already-loaded" && !progress ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { color: "color.text.danger" }, `${facts.project} already has sample data, so it won't be loaded again. Choose a new empty project.`) : null, blocked === "other-run" ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { color: "color.text.danger" }, `Someone else is loading sample data into ${facts.project}. Choose another empty project.`) : null, blocked === "not-empty" ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { color: "color.text.danger" }, `${facts.project} has a lot of work of its own. Choose an empty test project.`) : null, facts && !blocked && !progress ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.075" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small" }, `${facts.project} has ${others} work item${others === 1 ? "" : "s"} of its own. Loading adds ${adds.items} work items with the label "second-look-demo", about ${adds.comments} comments and about ${adds.links} links, as you. It closes only the items it creates, and changes nothing else.${facts.resume ? " Your earlier load here stopped part way; this carries it on." : ""}`), /* @__PURE__ */ import_react5.default.createElement(import_react6.Checkbox, { id: "sample-confirm", label: `Yes, add sample data to ${facts.project}`, isChecked: confirmed, onChange: (e) => setConfirmed(!!(e && e.target ? e.target.checked : !confirmed)) }), others ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Checkbox, { id: "sample-nonempty", label: `${facts.project} is not empty: add the sample next to its ${others} work item${others === 1 ? "" : "s"} anyway`, isChecked: nonEmptyOk, onChange: (e) => tickNonEmpty(!!(e && e.target ? e.target.checked : !nonEmptyOk)) }) : null) : null, progress ? /* @__PURE__ */ import_react5.default.createElement(import_react6.ProgressBar, { value: progress.total ? progress.done / progress.total : 0, ariaLabel: "Loading sample data", appearance: finished ? "success" : "default" }) : null, asList(progress && progress.notes).length ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small" }, asList(progress.notes).join(" ")) : null, finished && !error ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small" }, "Done. It loads only once per project, so this project won't get a second copy.") : null, error ? /* @__PURE__ */ import_react5.default.createElement(ErrorNote, { error }) : null);
};
var spotBox = (0, import_react6.xcss)({ backgroundColor: "color.background.neutral.subtle", borderRadius: "border.radius.200", padding: "space.200" });
var whyThisOne = (row, rows, outcomes = {}) => {
  if (!row) return null;
  const same = asList(rows).filter((r) => r.state === row.state && !markedDone(r, outcomes));
  const skipped = asList(rows).filter((r) => markedDone(r, outcomes) && (r.state === "blocker-may-be-gone" || r.state === "worth-checking"));
  const day = shortDate(turnedDownDay(row));
  const group = row.state === "blocker-may-be-gone" ? "ideas in Blocker may be gone" : "ideas in Worth checking";
  const lead = same.length > 1 ? `Of the ${same.length} ${group}, it was turned down longest ago${day ? ` (${day})` : ""}, so it has waited longest.` : `It is the only one of the ${group}${day ? `, turned down ${day}` : ""}.`;
  const marked = skipped.length ? ` Left out because you marked ${skipped.length === 1 ? "it" : "them"} in Activity: ${skipped.map((r) => r.key).join(", ")}.` : "";
  return `Why this one: ${lead}${marked} Recommendations lists ideas in the same order.`;
};
var Spotlight = ({ row, rows, justLoaded, outcomes }) => /* @__PURE__ */ import_react5.default.createElement(import_react6.Box, { xcss: spotBox }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.150" }, justLoaded ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { weight: "semibold" }, "Sample data loaded. The idea below has waited longest.") : null, /* @__PURE__ */ import_react5.default.createElement(import_react6.Heading, { size: "small" }, row.state === "blocker-may-be-gone" ? "Suggested first: Blocker may be gone, waited longest" : "Suggested first: Worth checking, waited longest"), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, whyThisOne(row, rows, outcomes)), /* @__PURE__ */ import_react5.default.createElement(QueueCard, { row, spotlight: true }), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, `Also on every work item: open ${row.key} and look in the right column for Second Look.`)));
var distinctIdeas = (rows) => asList(rows).filter((r) => !r.copyOf);
var perProjectIdeas = (rows) => asList(rows).filter((r) => !r.copyOf || String(r.copyOf).split("-")[0] !== String(r.key || "").split("-")[0]);
var notesBox = (0, import_react6.xcss)({ backgroundColor: "color.background.neutral.subtle", borderRadius: "border.radius", padding: "space.100" });
var PageNotes = ({ notes }) => {
  const list = notes.filter(Boolean);
  if (!list.length) return null;
  return /* @__PURE__ */ import_react5.default.createElement(import_react6.Box, { xcss: notesBox }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.050" }, list.map((n) => /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { key: n, space: "space.075", alignBlock: "start" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Icon, { glyph: "info", label: "", size: "small", color: "color.icon.subtle" }), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, n)))));
};
var leftOut = (data, allRows, rows) => {
  const blockers = data && data.blockersLeftOut || 0;
  const copies = allRows.length - rows.length;
  const parts = [blockers ? `${blockers} item${blockers === 1 ? "" : "s"} that block${blockers === 1 ? "s" : ""} another idea` : null, copies ? `${copies} cop${copies === 1 ? "y" : "ies"} of an idea filed twice` : null].filter(Boolean);
  return parts.length ? `Not counted as ideas: ${parts.join(" and ")}.` : null;
};
var projectOf = (r) => r.project || String(r.key || "").split("-")[0];
var noteTimes = (entries) => {
  const out = {};
  asList(entries).forEach((e) => {
    if (e && e.type === "note" && e.key && e.at && (!out[e.key] || e.at > out[e.key])) out[e.key] = e.at;
  });
  return out;
};
var markedDone = (r, outcomes) => (0, import_eligibility.markedDoneIn)(r, outcomes || {});
var startHere = (rows, outcomes = {}) => {
  const list = (0, import_order2.reopenOrder)(asList(rows)).filter((r) => (0, import_eligibility.isRevisitCandidate)({ ...r, copyOf: null }, outcomes || {}) && !markedDone(r, outcomes));
  return list.find((r) => r.state === "blocker-may-be-gone") || list.find((r) => r.state === "worth-checking") || null;
};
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
var SecondLook = ({ projects, focus }) => {
  const [project, setProject] = (0, import_react5.useState)({ label: "All projects I can see", value: "" });
  const [data, setData] = (0, import_react5.useState)(null);
  const [busy, setBusy] = (0, import_react5.useState)(false);
  const [error, setError] = (0, import_react5.useState)(null);
  const [charts, setCharts] = (0, import_react5.useState)(false);
  const [scanOpen, setScanOpen] = (0, import_react5.useState)(false);
  const [view, setView] = (0, import_react5.useState)(DEFAULT_VIEW);
  const [justLoaded, setJustLoaded] = (0, import_react5.useState)(false);
  const [searchKey, setSearchKey] = (0, import_react5.useState)(0);
  const [sent, setSent] = (0, import_react5.useState)({});
  const [marks, setMarks] = (0, import_react5.useState)({});
  const picked = (0, import_react5.useRef)(false);
  const latest = (0, import_react5.useRef)(0);
  const load = async (refresh, key = project.value) => {
    const mine = ++latest.current;
    const current = () => mine === latest.current;
    setBusy(true);
    setError(null);
    try {
      const d = await call("secondLook", { projectKey: key, refresh: !!refresh }, 6e4);
      if (!current()) return;
      call("activity").then((a) => {
        if (!current()) return;
        setMarks(a && a.outcomes || {});
        setSent(noteTimes(a && a.entries));
      }).catch(() => {
        if (!current()) return;
        setMarks({});
        setSent({});
      });
      setData(d);
      if (!key && !picked.current) {
        picked.current = true;
        const best = bestProject(perProjectIdeas(d && d.rows));
        const p = best && asList(projects, "values").find((x) => x && x.key === best);
        if (best) setProject({ label: p ? `${p.name || p.key} (${p.key})` : best, value: best });
      }
    } catch (e) {
      if (!current()) return;
      setError(e);
    }
    if (current()) setBusy(false);
  };
  (0, import_react5.useEffect)(() => {
    setData(null);
    load(false);
  }, [project.value]);
  const choose = (p) => {
    picked.current = true;
    setJustLoaded(false);
    setProject(p);
  };
  (0, import_react5.useEffect)(() => {
    if (!focus || !focus.value) return;
    picked.current = true;
    setJustLoaded(true);
    if (focus.value === project.value) load(true, focus.value);
    else setProject({ label: focus.label, value: focus.value });
  }, [focus && focus.n]);
  const checkedOn = data && data.checkedAt ? dayInZone(data.checkedAt, data.timeZone) : null;
  const allRows = asList(data && data.rows).map((r) => {
    const at = sent[r.key];
    const x = at ? { ...r, noteSentOn: dayInZone(at, data.timeZone || "UTC") } : r;
    return checkedOn ? { ...x, checkedOn } : x;
  });
  const rows = byData((0, import_order2.reopenOrder)(distinctIdeas(allRows)), view.data);
  const counts = stateCounts(rows);
  const top = startHere(rows, marks);
  const plainView = isDefaultView(view);
  const listed = viewRows(rows, view).filter((r) => !(plainView && top && r === top));
  const rest = rows.filter((r) => !canWrite(r.state));
  const afterLoad = (p) => {
    setJustLoaded(true);
    if (p && p.value !== project.value) {
      picked.current = true;
      setProject(p);
    } else load(true, p ? p.value : project.value);
  };
  const where = project.value ? ` in ${project.value}` : "";
  const filterOptions = FILTERS.map((f) => ({ value: f.value, label: `${f.label} (${f.value === "all" ? rows.length : f.value === "open" ? counts["blocker-may-be-gone"] + counts["worth-checking"] : counts[f.value]})` }));
  const pickOf = (opts, v) => opts.find((o) => o.value === v) || opts[0];
  return /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.300" }, /* @__PURE__ */ import_react5.default.createElement(
    TabIntro,
    {
      title: "Ideas to reopen",
      text: `Work your team turned down${where}, re-checked against what has happened in Jira since. Each idea gets one of four states from fixed rules, with the evidence.`
    }
  ), /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { space: "space.100", alignBlock: "center", shouldWrap: true }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Box, { xcss: (0, import_react6.xcss)({ minWidth: "260px" }) }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Select, { inputId: "slproject", value: project, onChange: choose, options: projectOptions(projects, true) })), /* @__PURE__ */ import_react5.default.createElement(import_react6.Button, { iconBefore: "refresh", isDisabled: busy, onClick: () => load(true) }, "Refresh"), busy && data ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { space: "space.050", alignBlock: "center" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Spinner, { size: "small", label: "Re-reading Jira" }), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small" }, "Re-reading Jira\u2026")) : null, data && data.checkedAt && !busy ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtlest" }, `Checked ${minutesAgo(data.checkedAt)}, ${data.fromCache ? "saved copy" : "live from Jira"}`) : null, data && data.checkedAt ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Button, { appearance: "subtle", spacing: "compact", onClick: () => setScanOpen(!scanOpen) }, scanOpen ? "Hide scan details" : "Scan details") : null), data && !scanOpen && data.scan && (data.scan.notChecked || data.scan.historyPartial || data.scan.commentsPartial || data.scan.searchLimitReached) ? /* @__PURE__ */ import_react5.default.createElement(import_react6.SectionMessage, { appearance: "warning", title: data.scan.searchLimitReached ? "This is a partial scan" : "Some evidence is incomplete" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, null, scanSummary(data.scan))) : null, data && scanOpen ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.050" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, `${data.fromCache ? "Saved copy; Refresh reads Jira again. " : ""}${data.scanned || 0} turned-down items read${data.scan && data.scan.searchLimitReached ? " (partial scan)" : ""} \xB7 ${rows.length} distinct idea${rows.length === 1 ? "" : "s"}${view.data === "live" ? ", real work only" : view.data === "sample" ? ", sample data only" : ""}`), scanSummary(data.scan) ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, scanSummary(data.scan)) : null, /* @__PURE__ */ import_react5.default.createElement(PageNotes, { notes: [
    leftOut(data, allRows, rows),
    data.timeZone && allRows.length ? zoneNote(data.timeZone) : null,
    data.rules && !noTeamRules(data.rules) ? data.rules.text : null
  ] })) : null, error ? /* @__PURE__ */ import_react5.default.createElement(ErrorNote, { error, title: "Second Look couldn't read the turned-down work" }) : null, busy && !data ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { space: "space.100", alignBlock: "center" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Spinner, { label: "Loading" }), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, null, "Reading closed work and checking what changed\u2026")) : null, data && !rows.length && !busy ? /* @__PURE__ */ import_react5.default.createElement(Panel, null, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.200" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Heading, { size: "medium" }, "No turned-down ideas here yet"), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, null, `Second Look reads work closed as won't do, declined, cancelled or rejected${project.value ? ` in ${project.label}` : ""}, and there's none yet. To see how it works, load a small sample into an empty project. It takes about a minute.`), /* @__PURE__ */ import_react5.default.createElement(SampleLoader, { projects, onLoaded: afterLoad, compact: true }))) : null, /* @__PURE__ */ import_react5.default.createElement(PageNotes, { notes: [
    // (v36) Say so whenever any idea here is sample data, not only when all are.
    rows.some((r) => r.sample) ? rows.every((r) => r.sample) ? "Sample data: these ideas were made by Load sample data to show how Second Look works. They are not your team's real history." : `Sample data: ${rows.filter((r) => r.sample).length} of the ${rows.length} ideas here were made by Load sample data to show how Second Look works. They are not your team's real history.` : null
  ] }), rows.length ? /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.300" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.100" }, /* @__PURE__ */ import_react5.default.createElement(Stats, { items: STATE_ORDER.map((k) => ({ value: counts[k], label: STATE[k].name, lozenge: STATE[k].lozenge, tint: STATE[k].tint, edge: STATE[k].edge, zeroText: "None in this project" })) }), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtlest" }, `Counts cover all ${rows.length} idea${rows.length === 1 ? "" : "s"} on this page. An idea filed more than once counts once.`)), top && plainView ? /* @__PURE__ */ import_react5.default.createElement(Spotlight, { row: top, rows, justLoaded, outcomes: marks }) : null, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.150" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { space: "space.150", alignBlock: "end", shouldWrap: true }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Box, { xcss: (0, import_react6.xcss)({ minWidth: "240px", flexGrow: 1 }) }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.050" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Label, { labelFor: "sl-search" }, "Search"), /* @__PURE__ */ import_react5.default.createElement(import_react6.Textfield, { key: `sl-search-${searchKey}`, id: "sl-search", name: "sl-search", defaultValue: view.q, placeholder: "Key, summary, reason or person", onChange: (e) => {
    const q = e.target.value;
    setView((v) => ({ ...v, q }));
  } }))), /* @__PURE__ */ import_react5.default.createElement(import_react6.Box, { xcss: (0, import_react6.xcss)({ minWidth: "260px" }) }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.050" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Label, { labelFor: "sl-state" }, "State"), /* @__PURE__ */ import_react5.default.createElement(import_react6.Select, { inputId: "sl-state", value: pickOf(filterOptions, view.filter), options: filterOptions, onChange: (o) => setView({ ...view, filter: o.value }) }))), /* @__PURE__ */ import_react5.default.createElement(import_react6.Box, { xcss: (0, import_react6.xcss)({ minWidth: "220px" }) }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.050" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Label, { labelFor: "sl-data" }, "Data"), /* @__PURE__ */ import_react5.default.createElement(import_react6.Select, { inputId: "sl-data", value: pickOf(DATA, view.data || "all"), options: DATA, onChange: (o) => setView({ ...view, data: o.value }) }))), /* @__PURE__ */ import_react5.default.createElement(import_react6.Box, { xcss: (0, import_react6.xcss)({ minWidth: "240px" }) }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.050" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Label, { labelFor: "sl-sort" }, "Sort by"), /* @__PURE__ */ import_react5.default.createElement(import_react6.Select, { inputId: "sl-sort", value: pickOf(SORTS, view.sort), options: SORTS, onChange: (o) => setView({ ...view, sort: o.value }) }))), /* @__PURE__ */ import_react5.default.createElement(import_react6.Button, { appearance: "subtle", isDisabled: plainView, onClick: () => {
    setView(DEFAULT_VIEW);
    setSearchKey((n) => n + 1);
  } }, "Reset filters")), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, { size: "small", color: "color.text.subtle" }, `${listed.length + (plainView && top ? 1 : 0)} of ${rows.length} ideas match these filters${plainView && top ? ": the suggested one above and the list below" : ""}.`)), listed.length ? /* @__PURE__ */ import_react5.default.createElement(Cards, { rows: listed, belowTop: !!(plainView && top) }) : !(plainView && top) ? /* @__PURE__ */ import_react5.default.createElement(Panel, null, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.100" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Heading, { size: "small" }, "No ideas match these filters"), /* @__PURE__ */ import_react5.default.createElement(import_react6.Text, null, whyNotListed(view, allRows, data && data.scanned) || "Try other words, or show all four states."), /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { space: "space.100", shouldWrap: true }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Button, { onClick: () => {
    setView(DEFAULT_VIEW);
    setSearchKey((n) => n + 1);
  } }, "Reset filters"), /^[A-Z][A-Z0-9_]+-\d+$/i.test(String(view.q || "").trim()) ? /* @__PURE__ */ import_react5.default.createElement(KeyLookup, { issueKey: String(view.q).trim().toUpperCase() }) : null))) : null, plainView ? /* @__PURE__ */ import_react5.default.createElement(Others, { rows: rest }) : null, /* @__PURE__ */ import_react5.default.createElement(import_react6.Stack, { space: "space.100" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Inline, { space: "space.100", alignBlock: "center" }, /* @__PURE__ */ import_react5.default.createElement(import_react6.Heading, { size: "xsmall" }, "Charts"), /* @__PURE__ */ import_react5.default.createElement(import_react6.Button, { appearance: "subtle", spacing: "compact", onClick: () => setCharts(!charts) }, charts ? "Hide charts" : "Show charts")), charts ? /* @__PURE__ */ import_react5.default.createElement(Overview, { rows }) : null), /* @__PURE__ */ import_react5.default.createElement(AiPanel, null, /* @__PURE__ */ import_react5.default.createElement(AskAI, { label: "What should we reconsider first?", prompt: project.value ? `Which ideas we turned down in project ${project.value} (project key ${project.value}) are worth reopening? Use only project ${project.value}. Show the top 5 in Second Look's order with the proof for each.` : "Which ideas we turned down across all projects I can see (scope: all projects) are worth reopening? Show the top 5 in Second Look's order with the proof for each." }), top ? /* @__PURE__ */ import_react5.default.createElement(AskAI, { label: `Why was ${top.key} turned down?`, prompt: `Why was ${top.key} turned down, and does that reason still hold today?` }) : null, top ? /* @__PURE__ */ import_react5.default.createElement(AskAI, { label: `Prepare a note for ${top.key}`, prompt: `Draft a note to reopen ${top.key}. Quote the original reason and what changed. Don't post it until I say yes.` }) : null)) : null);
};
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  CheckFirst,
  DecisionTimeline,
  PossibleDuplicate,
  QueueCard,
  STATES,
  SampleLoader,
  SecondLook,
  StateTag,
  bestProject,
  dayInZone,
  distinctIdeas,
  markedDone,
  noteTimes,
  nowLine,
  perProjectIdeas,
  projectOptions,
  scanSummary,
  shortDate,
  startHere,
  waitText,
  whyThisOne,
  zoneLabel,
  zoneNote
});
