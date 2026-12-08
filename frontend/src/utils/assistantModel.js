// When her own rules did not understand a sentence, Viola may ask the AI model which page of the project was meant
// (services/assistantUnderstandService.js). Here: when that is worth asking, and what she does with the answer. Pure functions — no React, no network.
// The model answers with the key of one of the pages she already knows (assistantAsk.PAGES) or with nothing; any other answer is treated as nothing.
// She goes to that page at once — the same place a press on the page's button in her own question would have taken her — and says how she understood.
// Nothing is learned from the model: a lesson of her notebook is made only of what a person told her.
import { PAGES, fallback } from './assistantAsk';
import { pageAddress } from './assistantParser';
import { TEXT } from './assistantGo';
import { LIST_TEXT } from './assistantList';

export const THINKING = 'חושבת…';

// who may use the model: for now the platform's super admins only (on the admin page the model's own switch is "כבוי" or "רק אני")
export const mayAsk = (user) => !!user && user.platform_role === 'super_admin';

// which of her answers are worth a question to the model: she did not understand at all; she was going to ask the person which page was meant;
// or the sentence is a question or an action she cannot do yet ("איפה רואים מי לא עבר הדרכה?") — the page where it is done is the next best thing
export const worthAsking = (a) => !!a && (a.kind === 'unknown' || (a.kind === 'ask' && Array.isArray(a.kinds) && a.kinds.includes('page'))
  || (a.kind === 'say' && a.text === TEXT.cannot));

// #648 — the model reads the whole sentence (assistantReading.js), so it is asked about two more answers of hers: answers a sentence in everyday words gets
// by mistake. "יש משהו פתוח בדירה 3?" is not a new defect ("לפתוח ליקוי בשבילך אלמד בקרוב"), and "מה שלא נסגר אצל אלקטרה" is simply the open ones
// ('לסנן לפי מה ש"לא" עוד לא למדתי'). About these two only a reading that takes her somewhere is used; otherwise her own answer stays.
export const worthReading = (a) => worthAsking(a) || (!!a && (a.kind === 'later' || (a.kind === 'say' && a.text === LIST_TEXT.not)));

// where the key of a page leads from her answer `a` — the same place a press on that page's button in her own question would have led to.
// null when it is not the key of a page she knows, or when her own answer was not one of the three above.
export function pageFor(a, key, projectId) {
  const page = typeof key === 'string' ? PAGES.find((p) => p[0] === key) : null;
  if (!page || !worthAsking(a)) return null;
  const to = a.kind !== 'ask' ? pageAddress({ intent: 'page', page: key, building: null, unit: null, questions: [] }, projectId)
    : a.guess && a.guessPage === key ? a.guess : fallback(a, { kind: 'page', key }, projectId);   // her own guess keeps what it knew (a day of the diary, a place)
  return to ? { url: to.url, where: to.where, note: to.note || null, name: page[2] } : null;
}

// the model named a page -> her "go" answer, with how she understood; null when there is nowhere to go (pageFor)
export function byModel(a, key, projectId) {
  const to = pageFor(a, key, projectId);
  if (!to) return null;
  const said = a.kind === 'ask' && a.said ? `הבנתי ש"${a.said}" זה ${to.name}` : `כך הבנתי: ${to.name}`;
  return { kind: 'go', url: to.url, where: to.where, note: [to.note, said].filter(Boolean).join('. ') };
}
