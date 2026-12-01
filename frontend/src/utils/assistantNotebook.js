// Viola's notebook — what a person taught her — as it is kept for now: on this device, for this user.
// (Keeping it on the server, for the whole team of the project, is a later step; the lessons themselves will not change.)
//   a name of a page is the user's own, and goes with him to every project;  a name of a building belongs to the project it was taught in.
// Nothing here can break the window: when the device does not let the app keep anything (private mode), she remembers until the app is closed.
import { addLesson, removeLesson } from './assistantParser';

const KEY = 'brikops_viola_notebook_v1';
const MAX = 200;   // lessons per list; the oldest go first
let memory = {};
const isLesson = (l) => !!l && typeof l.phrase === 'string' && ((l.kind === 'page' && typeof l.value === 'string') || (l.kind === 'building' && l.id != null));
const list = (v) => (Array.isArray(v) ? v.filter(isLesson) : []);
const read = () => { try { const v = JSON.parse(window.localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (e) { return memory; } };
const write = (all) => { memory = all; try { window.localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* kept until the app is closed */ } };
const mine = (all, userId) => { const m = all[userId || '-']; return m && typeof m === 'object' ? m : {}; };
const sites = (m) => (m.sites && typeof m.sites === 'object' ? m.sites : {});

// everything she was taught that counts on this project: the user's names of pages + this project's names of buildings
export function readNotebook(userId, projectId) { const m = mine(read(), userId); return list(m.pages).concat(list(sites(m)[projectId])); }

// one meaning per phrase: a new lesson replaces whatever the same words meant before
export function keepLesson(userId, projectId, lesson) {
  if (!isLesson(lesson)) return;
  const all = read(), m = mine(all, userId), s = sites(m);
  const pages = removeLesson(list(m.pages), lesson.phrase), here = removeLesson(list(s[projectId]), lesson.phrase);
  const next = lesson.kind === 'page' ? { pages: addLesson(pages, lesson).slice(-MAX), here } : { pages, here: addLesson(here, lesson).slice(-MAX) };
  write({ ...all, [userId || '-']: { ...m, pages: next.pages, sites: { ...s, [projectId]: next.here } } });
}

// "that was wrong": she forgets what these words meant
export function dropLessons(userId, projectId, phrases) {
  const all = read(), m = mine(all, userId), s = sites(m);
  let pages = list(m.pages), here = list(s[projectId]);
  for (const p of phrases || []) { pages = removeLesson(pages, p); here = removeLesson(here, p); }
  write({ ...all, [userId || '-']: { ...m, pages, sites: { ...s, [projectId]: here } } });
}
