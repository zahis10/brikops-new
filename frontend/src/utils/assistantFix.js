// "לא נכון": Viola went to a page the AI model named, and the person says it was the wrong one. That is a correction, and she learns from it:
//   - at once she stops guessing that sentence: the model is never asked about it again;
//   - she asks what was meant — her own question, with the pages as buttons — and the page that is pointed at she remembers for that very sentence;
//   - the next time the same sentence is said she goes there by herself. As long as she was not told a page, she asks the person again.
// A correction ("fix") is a pair: [the sentence, the key of a page | 'none' = the page is not known yet]. It is kept on this device, for this user — like
// her notebook (assistantNotebook.js), in a place of its own. A name of a page is the same in every project, so a correction goes with the user to every project.
// Her own rules always come first: a correction counts only for a sentence they still do not understand (assistantModel.worthAsking).
// Pure functions and a small store — no React, no network. Nothing here can break the window: when the device does not let the app keep anything
// (private mode), she remembers until the app is closed.
import { PAGES } from './assistantAsk';
import { pageFor } from './assistantModel';

const KEY = 'brikops_viola_fixes_v1';
const MAX = 200;        // corrections of one user; the oldest go first
const MAX_KEY = 300;    // a sentence to her is never longer
export const NONE = 'none';
export const TEXT = {
  sorry: 'סליחה, טעיתי.',
  kept: 'אזכור את זה. בפעם הבאה אקח אותך לשם ישר.',
  used: 'כמו שתיקנת אותי.',
};

// the same sentence, however it was typed: small letters, one space between the words, no marks around or between them
export const sentenceKey = (text) => String(text == null ? '' : text).toLowerCase().replace(/[\s"'`׳״.,!?…]+/g, ' ').trim().slice(0, MAX_KEY);

let memory = {};
const isFix = (f) => Array.isArray(f) && f.length === 2 && typeof f[0] === 'string' && !!f[0] && f[0].length <= MAX_KEY && (f[1] === NONE || PAGES.some((p) => p[0] === f[1]));
const read = () => { try { const v = JSON.parse(window.localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (e) { return memory; } };
const write = (all) => { memory = all; try { window.localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* kept until the app is closed */ } };
const mine = (all, userId) => { const id = userId || '-'; const m = Object.prototype.hasOwnProperty.call(all, id) ? all[id] : null; return Array.isArray(m) ? m.filter(isFix) : []; };

// everything this user corrected her on. What is kept on the device is read as data only: anything that is not such a pair is dropped.
export const readFixes = (userId) => mine(read(), userId);

// one answer per sentence: a new correction replaces the one before it. Anything that is not a page she knows (or 'none') is not kept.
export function keepFix(userId, text, page) {
  const fix = [sentenceKey(text), page];
  if (!isFix(fix)) return;
  const all = read();
  write({ ...all, [userId || '-']: mine(all, userId).filter((f) => f[0] !== fix[0]).concat([fix]).slice(-MAX) });
}

// what she was told about this sentence: the key of a page, 'none' (it was wrong, and the page is not known yet), or null — she was never corrected on it
export function fixOf(fixes, text) {
  const key = sentenceKey(text);
  const fix = key ? (fixes || []).find((f) => isFix(f) && f[0] === key) : null;
  return fix ? fix[1] : null;
}

// her question about a sentence she was corrected on — which page was meant: her own question when she has one (the word it quotes, the buildings it
// offers); otherwise the pages alone. She offers no guess of her own: about this sentence she does not guess any more.
// `fixing`: the page that is pointed at is remembered for the sentence.
export function askPage(a) {
  const hers = !!a && a.kind === 'ask' && Array.isArray(a.kinds) && a.kinds.includes('page');
  const base = hers ? a : { said: null, guess: null, guessPage: null, kinds: ['page'], buildings: [], hasPage: false, span: null, place: { building: null, unit: null } };
  return { ...base, kind: 'ask', guess: null, guessPage: null, fixing: true };
}

// the same question right after "לא נכון": it opens with "סליחה, טעיתי."
export const wrongQuestion = (a) => ({ ...askPage(a), wrong: true });

// she goes by a correction: where that page's button would have led to, and she says why. null when the page is not known ('none'), or there is nowhere to go.
export function byFix(a, page, projectId) {
  const to = page === NONE ? null : pageFor(a, page, projectId);
  return to ? { kind: 'go', url: to.url, where: to.where, note: [to.note, TEXT.used].filter(Boolean).join('. ') } : null;
}
