'use strict';
/**
 * One way to turn a Jira time into a day, used by every screen, the draft note, the health check
 * and the Rovo and MCP answers, so the same work item never shows two different dates.
 * The day is taken in the viewer's Jira time zone (the one Jira itself shows them), not the
 * server's or the browser's.
 */
const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 'YYYY-MM-DD' for a Jira time, in time zone `tz`. A plain day ('2026-01-20') is kept as written. */
function dayIn(iso, tz) {
  if (!iso) return null;
  const s = String(iso).trim();
  if (DAY.test(s)) return s;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
    const get = (t) => (parts.find((p) => p.type === t) || {}).value;
    return `${get('year')}-${get('month')}-${get('day')}`;
  } catch (e) {
    return d.toISOString().slice(0, 10); // an unknown time zone name: fall back to UTC
  }
}

/** The day a person wrote in a comment ("2026-01-20" or "20 Jan 2026"), exactly as written. */
function writtenDay(text) {
  const s = String(text || '').trim();
  if (DAY.test(s)) return s;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; // parsed as a local day, so read it back locally
}

const split = (day) => { const m = DAY.exec(String(day || '')); return m ? { y: +m[1], mo: +m[2] - 1, d: +m[3] } : null; };
/** '16 December 2026' */
const longDay = (day) => { const p = split(day); return p ? `${p.d} ${LONG[p.mo]} ${p.y}` : null; };
/** '16 Dec 2026' */
const shortDay = (day) => { const p = split(day); return p ? `${p.d} ${SHORT[p.mo]} ${p.y}` : null; };

module.exports = { writtenDay, dayIn, longDay, shortDay };
