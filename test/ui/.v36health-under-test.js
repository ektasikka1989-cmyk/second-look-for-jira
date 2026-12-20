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
    var turnedDownAt5 = (r) => r && (r.decidedOn || r.decidedAt || r.closedOn || r.closedAt) || "";
    var when = (r) => {
      const t = Date.parse(String(turnedDownAt5(r)).slice(0, 10));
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
    module2.exports = { reopenOrder: reopenOrder3, compareIdeas, turnedDownAt: turnedDownAt5, ORDER_TEXT };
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
    function stem(word2) {
      let w = word2;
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
      for (const word2 of words) {
        if (word2.length < 2 || STOPWORDS.has(word2) || /^\d+$/.test(word2)) continue;
        const term = stem(word2);
        if (STOPWORDS.has(term)) continue;
        out.push({ term, concept: conceptFor(term) || conceptFor(word2), word: word2 });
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
    var LABEL2 = {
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
      const out = (state, why, evidence = null) => ({ state, label: LABEL2[state], why, evidence, steps, notes });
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
    module2.exports = { evidenceQuality, waitedForDates, blockerState, howNotFixed, classify, STATES: STATES2, LABEL: LABEL2, isFix, blockerKeysInText, datesIn, statesBlocker, NOT_A_FIX };
  }
});

// src/engine/eligibility.js
var require_eligibility = __commonJS({
  "src/engine/eligibility.js"(exports2, module2) {
    "use strict";
    var { STATES: STATES2, LABEL: LABEL2, evidenceQuality } = require_classify();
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
      const plain = LABEL2[row.state] || row.label || row.state;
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

// src/engine/copies.js
var require_copies = __commonJS({
  "src/engine/copies.js"(exports2, module2) {
    "use strict";
    var norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    var projectOfKey = (k) => String(k || "").split("-")[0];
    var keyNumber = (k) => {
      const n = Number(String(k || "").split("-")[1]);
      return Number.isFinite(n) ? n : Infinity;
    };
    var ideaId2 = (summary, key) => {
      const n = norm(summary);
      return n ? `${projectOfKey(key)}|${n}` : null;
    };
    var firstFiled = (a, b) => keyNumber(a) <= keyNumber(b) ? a : b;
    function groupCopies(list, summaryOf, keyOf) {
      const groups = [];
      const by = /* @__PURE__ */ new Map();
      for (const x of Array.isArray(list) ? list : []) {
        const id = ideaId2(summaryOf(x), keyOf(x));
        const g = id ? by.get(id) : null;
        if (g) {
          g.items.push(x);
          continue;
        }
        const ng = { items: [x] };
        groups.push(ng);
        if (id) by.set(id, ng);
      }
      return groups.map(({ items }) => {
        const main = items.reduce((a, b) => firstFiled(keyOf(a), keyOf(b)) === keyOf(a) ? a : b);
        return { ...main, copies: items.filter((x) => x !== main).map(keyOf) };
      });
    }
    function markCopies(rows) {
      const main = /* @__PURE__ */ new Map();
      for (const r of rows) {
        const id = ideaId2(r.summary, r.key);
        if (id) main.set(id, main.has(id) ? firstFiled(main.get(id), r.key) : r.key);
      }
      for (const r of rows) {
        const id = ideaId2(r.summary, r.key);
        r.copyOf = id && main.get(id) !== r.key ? main.get(id) : null;
      }
      return rows;
    }
    module2.exports = { groupCopies, markCopies, norm, ideaId: ideaId2, keyNumber, projectOfKey };
  }
});

// src/frontend/health.jsx
var health_exports = {};
__export(health_exports, {
  DataReadiness: () => DataReadiness,
  HealthCheck: () => HealthCheck,
  ReadinessFigures: () => ReadinessFigures,
  pageChecks: () => pageChecks
});
module.exports = __toCommonJS(health_exports);
var import_react9 = __toESM(require("react"));
var import_react10 = require("@forge/react");
var import_bridge2 = require("@forge/bridge");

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
var surface = { backgroundColor: "elevation.surface", borderColor: "color.border", borderStyle: "solid", borderWidth: "border.width", borderRadius: "border.radius.200" };
var introBox = (0, import_react4.xcss)({ paddingBlockEnd: "space.100" });
var heroBox = (0, import_react4.xcss)({ backgroundColor: "color.background.accent.blue.subtlest", borderLeftWidth: "4px", borderLeftStyle: "solid", borderLeftColor: "color.border.accent.blue", borderRadius: "border.radius.200", paddingBlock: "space.200", paddingInline: "space.250" });
var aiBox = (0, import_react4.xcss)({ ...surface, padding: "space.200" });
var statBase = { ...surface, paddingBlock: "space.150", paddingInline: "space.200", flexGrow: 1, flexBasis: "150px", minWidth: "140px" };
var statBox = (0, import_react4.xcss)(statBase);
var panelBox = (0, import_react4.xcss)({ ...surface, padding: "space.300" });
var Panel = ({ children }) => /* @__PURE__ */ import_react3.default.createElement(import_react4.Box, { xcss: panelBox }, children);
var STATE_NAMES = {
  "blocker-may-be-gone": "Blocker may be gone",
  "worth-checking": "Worth checking",
  "still-applies": "Still applies",
  inconclusive: "No reason written"
};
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

// src/frontend/plan.jsx
var import_react7 = __toESM(require("react"));
var import_react8 = require("@forge/react");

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
var MONTHS2 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var shortDate = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : `${d.getUTCDate()} ${MONTHS2[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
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
var assessOf = byState((st) => ({ borderColor: st.edge, borderStyle: "solid", borderWidth: "border.width", borderRadius: "border.radius.200", padding: "space.150", backgroundColor: "elevation.surface" }));
var spotBox = (0, import_react6.xcss)({ backgroundColor: "color.background.neutral.subtle", borderRadius: "border.radius.200", padding: "space.200" });
var distinctIdeas = (rows) => asList(rows).filter((r) => !r.copyOf);
var notesBox = (0, import_react6.xcss)({ backgroundColor: "color.background.neutral.subtle", borderRadius: "border.radius", padding: "space.100" });
var markedDone = (r, outcomes) => (0, import_eligibility.markedDoneIn)(r, outcomes || {});
var startHere = (rows, outcomes = {}) => {
  const list = (0, import_order2.reopenOrder)(asList(rows)).filter((r) => (0, import_eligibility.isRevisitCandidate)({ ...r, copyOf: null }, outcomes || {}) && !markedDone(r, outcomes));
  return list.find((r) => r.state === "blocker-may-be-gone") || list.find((r) => r.state === "worth-checking") || null;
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

// src/frontend/health.jsx
var import_order4 = __toESM(require_order());
var import_copies = __toESM(require_copies());
var LABEL = { "blocker-may-be-gone": "Blocker may be gone", "worth-checking": "Worth checking", "still-applies": "Still applies", inconclusive: "No reason written" };
var pageChecks = (rows, sampleKey, outcomes = {}) => {
  const all = asList(rows);
  const list = distinctIdeas(all);
  const out = [];
  {
    const named = all.filter((r) => (0, import_copies.ideaId)(r.summary, r.key));
    const distinct = new Set(named.map((r) => (0, import_copies.ideaId)(r.summary, r.key))).size + (all.length - named.length);
    const tiles = STATES.map((st) => ({ label: st.label, n: list.filter((r) => r.state === st.key).length }));
    const sum = tiles.reduce((n, x) => n + x.n, 0);
    out.push({ name: "Ideas tab tiles count each idea once", pass: sum === distinct, output: [
      `Tiles: ${tiles.map((x) => `${x.label} ${x.n}`).join(", ")} (total ${sum}). Distinct ideas: ${distinct}. Turned-down work items listed: ${all.length}, copies included.`,
      sum === distinct ? `${all.length - list.length} copy work item(s) folded into their idea.` : "The tiles count copies of the same idea more than once."
    ] });
  }
  try {
    const recs = recommend(list, outcomes);
    const live = list.filter((r) => !markedDone(r, outcomes));
    const markedKeys = list.filter((r) => markedDone(r, outcomes) && (r.state === "blocker-may-be-gone" || r.state === "worth-checking")).map((r) => r.key);
    const high = recs.filter((r) => r.priority === "High");
    const med = recs.filter((r) => r.priority === "Medium");
    const t = (r) => {
      const v = Date.parse(String((0, import_order4.turnedDownAt)(r)).slice(0, 10));
      return Number.isNaN(v) ? Infinity : v;
    };
    const goneRows = live.filter((r) => r.state === "blocker-may-be-gone");
    const distinct = (rs) => new Set(rs.map((r) => (0, import_copies.ideaId)(r.summary, r.key) || r.key)).size;
    const order = high.map((h) => goneRows.find((g) => g.key === h.key)).filter(Boolean);
    const highOnce = distinct(order) === order.length;
    const copies = high.reduce((n, h) => n + asList(h.copies).length, 0);
    const oldestFirst = order.every((r, i) => i === 0 || t(order[i - 1]) <= t(r));
    const highFirst = recs.slice(0, high.length).every((r) => r.priority === "High");
    const pass = high.length === distinct(goneRows) && med.length === distinct(live.filter((r) => r.state === "worth-checking")) && highOnce && recs.every((r) => r.rank) && oldestFirst && highFirst;
    out.push({ name: "Recommendations (this week\u2019s plan)", pass, output: [
      `${recs.length} step(s): ${high.length} High, ${med.length} Medium, ${recs.length - high.length - med.length} Low. Ready ideas ${oldestFirst ? "are" : "are NOT"} oldest first; ${recs.every((r) => r.rank) ? "every row has" : "some rows lack"} a rank reason.`,
      `${highOnce ? "Each idea appears once" : "The same idea appears more than once"}${copies ? `; ${copies} copy work item(s) folded into their idea's row` : ""}.${markedKeys.length ? ` Left out because they are marked in Activity: ${markedKeys.join(", ")}.` : ""}`,
      ...recs.slice(0, 3).map((r, i) => `#${i + 1} ${r.priority}: ${r.title}. Why this rank: ${r.rank || "missing"}`)
    ] });
  } catch (e) {
    out.push({ name: "Recommendations (this week\u2019s plan)", pass: false, output: [`Error: ${e.message}`] });
  }
  try {
    const cd = chartData(list);
    const sum = cd.byState.reduce((n, x) => n + x.count, 0);
    const match = cd.byState.every((x) => x.count === list.filter((r) => LABEL[r.state] === x.label).length);
    const people = talkTo(recommend(list));
    const sameTalk = cd.groupBy !== "person" || people.length === cd.groupsWithReady.length && people.every((p) => cd.groupsWithReady.includes(p));
    out.push({ name: "Insights charts", pass: sum === list.length && match && sameTalk, output: [
      `Pie: ${cd.byState.map((x) => `${x.label} ${x.count}`).join(", ") || "empty"} (total ${sum} of ${list.length}).`,
      `Turned down by month: ${cd.monthCount} month(s).`,
      cd.groupBy === "person" ? cd.groupCount > cd.groupNames.length ? `"Who wrote the reasons" chart: ${cd.groupCount} people wrote a reason, and the chart shows the ${cd.groupNames.length} with the most ideas ready: ${cd.groupNames.join(", ")}.` : `"Who wrote the reasons" chart: all ${cd.groupCount} people who wrote a reason: ${cd.groupNames.join(", ") || "none"}.` : `"Ideas ready by project" chart: ${cd.groupCount} project(s): ${cd.groupNames.join(", ") || "none"}.`,
      ...cd.groupBy === "person" ? [`${people.length} of them wrote the reason for an idea in Blocker may be gone: ${people.join(", ") || "none"}. These are Recommendations' "people to talk to", and they ${sameTalk ? "match" : "do NOT match"} the blue bars.`] : []
    ] });
  } catch (e) {
    out.push({ name: "Insights charts", pass: false, output: [`Error: ${e.message}`] });
  }
  const openCount = (st) => list.filter((r) => r.state === st && !markedDone(r, outcomes)).length;
  const top = startHere(list, outcomes);
  const first = recommend(list, outcomes).find((r) => r.key);
  const agree = !top || !first || first.key === top.key || asList(first.copies).includes(top.key);
  out.push({ name: "Start here pick on the page", pass: (!openCount("blocker-may-be-gone") || !!top && top.state === "blocker-may-be-gone") && agree, output: [
    top ? `The page shows ${top.key} "${top.summary}" (${LABEL[top.state]}).${sampleKey ? ` ${top.key === sampleKey ? "Same idea the checks above used." : `The checks above used ${sampleKey}; the page may be showing saved results.`}` : ""}` : "No idea is ready or worth checking, so the card is not shown.",
    first ? `Recommendations #1 is ${first.key}: ${agree ? "the same idea, because both use one order (ready first, turned down longest ago first, skipping ideas marked in Activity)" : "a DIFFERENT idea"}.` : "Recommendations has no idea to reopen or check."
  ] });
  return out;
};
var word = (c) => c.notChecked ? "NOT CHECKED" : c.pass ? "PASS" : "FAIL";
var lines = (list) => asList(list).flatMap((f) => [`${word(f)}  ${f.name}`, ...asList(f.output).map((o) => `      ${o}`)]);
var checkRow = (c, i) => /* @__PURE__ */ import_react9.default.createElement(import_react10.Inline, { key: `${c.name}-${i}`, space: "space.100", alignBlock: "center", shouldWrap: true }, /* @__PURE__ */ import_react9.default.createElement(import_react10.Lozenge, { appearance: c.notChecked ? "default" : c.pass ? "success" : "removed" }, c.notChecked ? "Not checked" : c.pass ? "Pass" : "Fail"), /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, null, c.name), c.problems && c.problems.length ? /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, { size: "small", color: "color.text.subtle" }, c.problems.join(", ")) : null);
var featureRow = (f, i) => /* @__PURE__ */ import_react9.default.createElement(import_react10.Stack, { key: `${f.name}-${i}`, space: "space.025" }, checkRow(f, i), asList(f.output).slice(0, 2).map((o, j) => /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, { key: j, size: "small", color: "color.text.subtle" }, o)));
var LEVEL = { good: { tone: "success", text: "Ready" }, some: { tone: "moved", text: "Partly ready" }, low: { tone: "moved", text: "Not much to check yet" } };
var ReadinessFigures = ({ r }) => r ? /* @__PURE__ */ import_react9.default.createElement(import_react10.Stack, { space: "space.100" }, /* @__PURE__ */ import_react9.default.createElement(import_react10.Inline, { space: "space.100", alignBlock: "center", shouldWrap: true }, /* @__PURE__ */ import_react9.default.createElement(import_react10.Lozenge, { appearance: (LEVEL[r.level] || LEVEL.low).tone }, (LEVEL[r.level] || LEVEL.low).text), r.sample ? /* @__PURE__ */ import_react9.default.createElement(import_react10.Lozenge, { appearance: "inprogress" }, r.sample === r.examined ? "Sample data" : `${r.sample} sample ideas`) : null), /* @__PURE__ */ import_react9.default.createElement(import_react10.Stack, { space: "space.050" }, /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, null, `Ideas closed without being done: ${r.examined}`), /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, null, `With a written reason: ${r.withReason} (${r.percent.withReason}%)`), /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, null, `With a blocker Second Look can check: ${r.withBlocker} (${r.percent.withBlocker}%)`), /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, null, `Blocker finished after the "no": ${r.doneAfter} (${r.percent.doneAfter}%)`)), asList(r.meaning).map((m, i) => /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, { key: i, size: "small", color: "color.text.subtle" }, m))) : null;
var DataReadiness = ({ projects }) => {
  const options = [{ label: "All projects I can see", value: "" }, ...asList(projects, "values").filter((p) => p && p.key).map((p) => ({ label: `${p.name || p.key} (${p.key})`, value: p.key }))];
  const [project, setProject] = (0, import_react9.useState)(options[0]);
  const [busy, setBusy] = (0, import_react9.useState)(false);
  const [res, setRes] = (0, import_react9.useState)(null);
  const [error, setError] = (0, import_react9.useState)(null);
  const current = (0, import_react9.useRef)("");
  const choose = (o) => {
    const next = o || options[0];
    current.current = next.value || "";
    setProject(next);
    setRes(null);
    setError(null);
    setBusy(false);
  };
  const run = async () => {
    const key = project && project.value || "";
    current.current = key;
    setBusy(true);
    setError(null);
    setRes(null);
    try {
      const r = await call("dataReadiness", { projectKey: key }, 6e4);
      if (current.current === key) setRes(r);
    } catch (e) {
      if (current.current === key) setError(e);
    }
    if (current.current === key) setBusy(false);
  };
  return /* @__PURE__ */ import_react9.default.createElement(Panel, null, /* @__PURE__ */ import_react9.default.createElement(import_react10.Stack, { space: "space.200" }, /* @__PURE__ */ import_react9.default.createElement(import_react10.Inline, { space: "space.100", alignBlock: "center" }, /* @__PURE__ */ import_react9.default.createElement(import_react10.Icon, { glyph: "graph-bar", label: "", color: "color.icon.discovery" }), /* @__PURE__ */ import_react9.default.createElement(import_react10.Heading, { size: "small" }, "Data readiness")), /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, null, "Second Look can only check ideas where someone wrote down why, and named or linked what was blocking them. This counts how much of your history it can check. It only reads."), /* @__PURE__ */ import_react9.default.createElement(import_react10.Stack, { space: "space.075" }, /* @__PURE__ */ import_react9.default.createElement(import_react10.Label, { labelFor: "readiness-project" }, "Space to count"), /* @__PURE__ */ import_react9.default.createElement(import_react10.Select, { inputId: "readiness-project", options, value: project, onChange: choose })), /* @__PURE__ */ import_react9.default.createElement(import_react10.Inline, { space: "space.100", alignBlock: "center" }, /* @__PURE__ */ import_react9.default.createElement(import_react10.Button, { onClick: run, isDisabled: busy }, `Count ideas in ${project && project.value ? project.value : "all spaces"}`), busy ? /* @__PURE__ */ import_react9.default.createElement(import_react10.Spinner, null) : null), error ? /* @__PURE__ */ import_react9.default.createElement(ErrorNote, { error }) : null, /* @__PURE__ */ import_react9.default.createElement(ReadinessFigures, { r: res })));
};
var HealthCheck = ({ projects }) => {
  const options = [{ label: "All projects I can see", value: "" }, ...asList(projects, "values").filter((p) => p && p.key).map((p) => ({ label: `${p.name || p.key} (${p.key})`, value: p.key }))];
  const [project, setProject] = (0, import_react9.useState)(options[0]);
  const [busy, setBusy] = (0, import_react9.useState)("");
  const [res, setRes] = (0, import_react9.useState)(null);
  const [error, setError] = (0, import_react9.useState)(null);
  const run = async () => {
    setBusy("Testing the rules and the page features\u2026");
    setError(null);
    setRes(null);
    const projectKey = project && project.value || void 0;
    let on;
    try {
      on = await import_bridge2.rovo.isEnabled();
    } catch (e) {
      on = void 0;
    }
    try {
      const core = await call("healthCheck", { projectKey }, 6e4);
      setBusy("Trying the Rovo actions and MCP tools\u2026");
      let acts = { features: [] };
      try {
        acts = await call("healthCheck", { part: "actions", sample: core.sample }, 6e4);
      } catch (e) {
        acts = { features: [{ name: "Rovo actions and MCP tools", pass: false, output: [`Error: ${e.message}`] }] };
      }
      let page = [];
      try {
        const q = await call("secondLook", { projectKey: projectKey || "" }, 6e4);
        const a = await call("activity").catch(() => null);
        page = pageChecks(q && q.rows, core.sample && core.sample.key, a && a.outcomes || {});
      } catch (e) {
        page = [{ name: "Recommendations and Insights", pass: false, output: [`Error: ${e.message}`] }];
      }
      const extra = [...asList(acts.features), ...page];
      const passed = core.passed + extra.filter((f) => f.pass === true).length;
      const total = core.total + extra.filter((f) => !f.notChecked).length;
      const notChecked = (core.notChecked || 0) + extra.filter((f) => f.notChecked).length;
      const failedNames = [...asList(core.rules), ...asList(core.live), ...asList(core.features), ...extra].filter((f) => !f.notChecked && f.pass !== true).map((f) => f.name);
      const text = String(core.text || "").replace(/^Rovo on this site: .*$/m, `Rovo on this site: ${on === void 0 ? "could not tell" : on ? "yes" : "no"}`).replace(/^Result: .*$/m, `Result: ${passed} of ${total} checks passed`).replace(/^Failed: .*$/m, `Failed: ${failedNames.length ? `${failedNames.length} (${failedNames.join("; ")})` : "none"}`).replace(/^Not checked from inside the app: .*$/m, `Not checked from inside the app: ${notChecked}`).replace("[MORE FEATURES]", lines(extra).join("\n"));
      setRes({ ...core, features: [...asList(core.features), ...extra], passed, total, notChecked, failedNames, text });
    } catch (e) {
      setError(e);
    }
    setBusy("");
  };
  const ok = res && res.passed === res.total && !asList(res.errors).length;
  return /* @__PURE__ */ import_react9.default.createElement(Panel, null, /* @__PURE__ */ import_react9.default.createElement(import_react10.Stack, { space: "space.200" }, /* @__PURE__ */ import_react9.default.createElement(import_react10.Inline, { space: "space.100", alignBlock: "center" }, /* @__PURE__ */ import_react9.default.createElement(import_react10.Icon, { glyph: "check-circle", label: "", color: "color.icon.success" }), /* @__PURE__ */ import_react9.default.createElement(import_react10.Heading, { size: "small" }, "Health check")), /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, null, "Tests the evidence rules, then tries every feature on your real data: Start here, the work item panel, Check an idea, Recommendations, Insights, Activity, the Rovo actions and the MCP tools. It only reads: nothing in Jira changes."), /* @__PURE__ */ import_react9.default.createElement(import_react10.Stack, { space: "space.075" }, /* @__PURE__ */ import_react9.default.createElement(import_react10.Label, { labelFor: "health-project" }, "Step 1: choose the space to check"), /* @__PURE__ */ import_react9.default.createElement(import_react10.Select, { inputId: "health-project", options, value: project, onChange: (o) => setProject(o || options[0]) }), /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, { size: "small", color: "color.text.subtle" }, `Will check: ${project && project.value ? project.label : "every space you can see"}`)), /* @__PURE__ */ import_react9.default.createElement(import_react10.Inline, { space: "space.100", alignBlock: "center", shouldWrap: true }, /* @__PURE__ */ import_react9.default.createElement(import_react10.Button, { appearance: "primary", iconBefore: "check-circle", onClick: run, isDisabled: !!busy }, `Step 2: Run health check on ${project && project.value ? project.value : "all spaces"}`), busy ? /* @__PURE__ */ import_react9.default.createElement(import_react10.Spinner, null) : null, busy ? /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, { size: "small", color: "color.text.subtle" }, busy) : null), error ? /* @__PURE__ */ import_react9.default.createElement(ErrorNote, { error }) : null, res ? /* @__PURE__ */ import_react9.default.createElement(import_react10.Stack, { space: "space.150" }, /* @__PURE__ */ import_react9.default.createElement(import_react10.Inline, { space: "space.100", alignBlock: "center", shouldWrap: true }, /* @__PURE__ */ import_react9.default.createElement(import_react10.Lozenge, { appearance: ok ? "success" : "moved", isBold: true }, ok ? "All good" : "Needs a look"), /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, { weight: "semibold" }, `${res.passed} of ${res.total} checks passed${asList(res.failedNames).length ? `, ${asList(res.failedNames).length} failed` : ""}${res.notChecked ? `, ${res.notChecked} not checked from inside the app` : ""}`), /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, { size: "small", color: "color.text.subtle" }, `Version ${res.version}${res.forgeVersion ? ` (Forge deployment ${res.forgeVersion})` : ""}, ${res.ideas !== void 0 ? res.ideas : res.scanned} distinct ideas from ${res.scanned} closed items in ${res.projectKey}`)), asList(res.failedNames).length ? /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, { color: "color.text.danger" }, `Failed: ${asList(res.failedNames).join("; ")}. The details are in the list below.`) : null, res.readiness ? /* @__PURE__ */ import_react9.default.createElement(import_react10.Stack, { space: "space.075" }, /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, { weight: "semibold" }, "Data readiness"), /* @__PURE__ */ import_react9.default.createElement(ReadinessFigures, { r: res.readiness })) : null, /* @__PURE__ */ import_react9.default.createElement(import_react10.Stack, { space: "space.075" }, /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, { weight: "semibold" }, "Rule and matching self-test"), asList(res.rules).map(checkRow)), /* @__PURE__ */ import_react9.default.createElement(import_react10.Stack, { space: "space.075" }, /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, { weight: "semibold" }, "Checks on your real data"), asList(res.live).length ? asList(res.live).map(checkRow) : /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, { color: "color.text.subtle" }, "Could not read your data. See the errors in the report.")), /* @__PURE__ */ import_react9.default.createElement(import_react10.Stack, { space: "space.100" }, /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, { weight: "semibold" }, `Features${res.sample ? `, tried on ${res.sample.key}` : ""}`), asList(res.features).map(featureRow)), /* @__PURE__ */ import_react9.default.createElement(import_react10.Stack, { space: "space.050" }, /* @__PURE__ */ import_react9.default.createElement(import_react10.Label, { labelFor: "health-report" }, "Report to copy"), /* @__PURE__ */ import_react9.default.createElement(import_react10.TextArea, { id: "health-report", value: res.text, isReadOnly: true, minimumRows: 10, resize: "vertical" }), /* @__PURE__ */ import_react9.default.createElement(import_react10.Text, { size: "small", color: "color.text.subtle" }, "Click in the box, press Ctrl+A, then Ctrl+C, and paste it into the chat."))) : null));
};
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  DataReadiness,
  HealthCheck,
  ReadinessFigures,
  pageChecks
});
