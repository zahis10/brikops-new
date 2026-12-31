// "תקין" / "לא תקין" through Viola, in execution control: she prepares the mark, the person approves it, and only then anything is written.
// The two marks are fixed words of the app (the status of an item is 'pass' or 'fail' in every project), so her own rules read them, on the device.
//   markOf(text)                           -> the mark a sentence says, with the parts of the sentence around it; null when it says none
//   markRequest(text, structure, learned)  -> the request of assistantQc.qcRequest with `mark: { status, note }` and `sentence`; null when the sentence is
//                                             not a mark in execution control: it must say "בקרת ביצוע", or order it ("סמני …"). A free wording is left to the model.
//   stageOf(end)                           -> { stage, unit | floor } when her answer leads straight to one stage of one place
//   planOf(mark, data, stageId)            -> what would be written: the items that will be marked and those that will not, or why nothing can be
//   markAnswer(request, end, at, data)     -> her answer: the card that waits for an approval (kind 'mark'), or one sentence with a way to the screen
// Only an item that is not marked yet is ever marked: a mark that a person already gave is never replaced from here. An item that needs a photo and has
// none is left for the screen itself (the server would refuse it), and "לא תקין" needs its reason (the server asks for a note) and exactly one open item.
import { qcRequest } from './assistantQc';

export const MAX_NOTE = 300;
export const MAX_SHOWN = 8;
export const LABEL = { pass: 'תקין', fail: 'לא תקין' };
const EDGE = '(^|[\\s,.:;!()"\'-])';
const END = '(?=$|[\\s,.:;!()"\'-])';
const FAIL = new RegExp(`${EDGE}(?:כ)?לא\\s+תקי(?:ן|נה|נים)${END}`);
const PASS = new RegExp(`${EDGE}(?:כ)?תקי(?:ן|נה|נים)${END}`);
// "תקינות" is left out on purpose: it is also the noun ("תקינות המערכת")
const VERB = new RegExp(`${EDGE}(?:סמני|תסמני|סמן|תסמן|לסמן)${END}`, 'g');
const SEP = /[,:;.\u2013\u2014]|\s-\s|(?:^|\s)(?:כי|בגלל ש|בגלל|מפני ש|הסיבה)(?=\s)/;
const tidy = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const noteOf = (s) => tidy(String(s || '').replace(/^[\s,.:;!\u2013\u2014-]+/, '').replace(/^(?:כי|בגלל ש|בגלל|מפני ש|הסיבה)\s+/, '').replace(/^[\s,.:;-]+/, '')).slice(0, MAX_NOTE);

export const MARK_TEXT = {
  head: 'זה מה שהבנתי',
  nothing: 'שום דבר לא סומן עדיין. אחרי האישור אפתח את המסך של השלב.',
  cancel: 'ביטול',
  failed: 'הסימון לא נשמר. נסה שוב, או סמן במסך של השלב.',
  open: 'לפתוח את המסך של השלב',
  later: 'את הסימון אכין כשיהיה ברור איזה שלב ואיפה: כתוב את המשפט שוב עם השלב והמקום.',
  notHere: 'את הסימון עושים במסך של השלב עצמו',
  missing: 'לא הצלחתי לקרוא את הסעיפים של השלב הזה. אפשר לסמן במסך של השלב.',
  locked: 'השלב הזה כבר נשלח לאישור, ואי אפשר לשנות בו סימון.',
  done: 'כל הסעיפים בשלב הזה כבר סומנו. לא שיניתי כלום.',
  reason: 'כדי לסמן "לא תקין" צריך סיבה. כתוב אותה אחרי "לא תקין", למשל: … לא תקין, חסר סיליקון.',
  many: (n) => `בשלב הזה נשארו ${n} סעיפים פתוחים. "לא תקין" מסמנים במסך של השלב, סעיף אחד בכל פעם.`,
  photo: 'הסעיפים שנשארו דורשים תמונה או הערה, ולכן מסמנים אותם במסך של השלב.',
  wont: 'לא יסומנו, כי הם דורשים תמונה או הערה:',
  more: (n) => (n === 1 ? 'ועוד סעיף אחד' : `ועוד ${n} סעיפים`),
  why: 'הסיבה:',
};

// the mark that a sentence says: { status, before, after } — the sentence before the mark and after it; "לא תקין" is read before "תקין"
export function markOf(text) {
  const s = tidy(text);
  for (const [status, re] of [['fail', FAIL], ['pass', PASS]]) {
    const m = re.exec(s);
    if (m) return { status, before: tidy(s.slice(0, m.index + m[1].length)), after: tidy(s.slice(m.index + m[0].length)) };
  }
  return null;
}

// the ways the rest of the sentence may be divided into a request and a reason, the likeliest first
function divisions(m) {
  if (m.status === 'pass') return [[tidy(`${m.before} ${m.after}`), '']];
  const cut = SEP.exec(m.after);
  const ways = [];
  if (cut) ways.push([tidy(`${m.before} ${m.after.slice(0, cut.index)}`), m.after.slice(cut.index)]);
  ways.push([m.before, m.after], [tidy(`${m.before} ${m.after}`), '']);
  return ways;
}

export function markRequest(text, structure, learned) {
  const m = markOf(text);
  if (!m) return null;
  for (const [body, note] of divisions(m)) {
    VERB.lastIndex = 0;
    const ordered = VERB.test(body);
    const plain = tidy(body.replace(VERB, '$1 '));
    if (!plain) continue;
    const rq = qcRequest(plain, structure, learned) || (ordered ? qcRequest(`בקרת ביצוע ${plain}`, structure, learned) : null);
    if (rq) return { ...rq, sentence: tidy(text), mark: { status: m.status, note: noteOf(note) } };
  }
  return null;
}

// her own address of one stage of one place (assistantQc.place): /projects/<p>/qc/open?stage=<s>&unit=<u> | &floor=<f>
export function stageOf(end) {
  const m = end && end.kind === 'go' && typeof end.url === 'string' ? /\/qc\/open\?stage=([^&]+)&(unit|floor)=([^&]+)$/.exec(end.url) : null;
  if (!m) return null;
  try { return { stage: decodeURIComponent(m[1]), [m[2]]: decodeURIComponent(m[3]) }; } catch (err) { return null; }
}

export function planOf(mark, data, stageId) {
  const run = data && data.run;
  const stage = run && Array.isArray(data.stages) ? data.stages.find((s) => s && s.id === stageId) : null;
  if (!run || typeof run.id !== 'string' || !run.id || !stage || !Array.isArray(stage.items)) return { error: 'missing' };
  const state = run.stage_statuses && typeof run.stage_statuses === 'object' ? run.stage_statuses[stageId] : null;
  if (state === 'pending_review' || state === 'approved') return { error: 'locked' };
  const items = stage.items.filter((i) => i && typeof i.id === 'string' && i.id);
  const open = items.filter((i) => (i.status || 'pending') === 'pending');
  if (!items.length) return { error: 'missing' };
  if (!open.length) return { error: 'done' };
  if (mark.status === 'fail' && open.length > 1) return { error: 'many', count: open.length };
  if (mark.status === 'fail' && !mark.note) return { error: 'reason' };
  const will = [], wont = [];
  for (const i of open) {
    const needs = (i.required_photo && !(Array.isArray(i.photos) && i.photos.length)) || (mark.status === 'pass' && i.required_note && !tidy(i.note));
    (needs ? wont : will).push({ id: i.id, title: tidy(i.title).slice(0, 120) });
  }
  if (!will.length) return { error: 'photo', wont };
  return { runId: run.id, will, wont };
}

// an answer that is not one stage of one place: her question stays her question, and the mark waits for a sentence that says both
export function withoutMark(end) {
  if (!end) return end;
  if (end.kind === 'go') return { ...end, note: [end.note, MARK_TEXT.notHere].filter(Boolean).join('. ') };
  return typeof end.text === 'string' ? { ...end, text: `${end.text} ${MARK_TEXT.later}` } : end;
}

export function markAnswer(request, end, at, data) {
  const toScreen = [{ label: MARK_TEXT.open, url: end.url, where: end.where, note: end.note }];
  const plan = planOf(request.mark, data, at.stage);
  if (plan.error) return { kind: 'pick', text: plan.error === 'many' ? MARK_TEXT.many(plan.count) : MARK_TEXT[plan.error], options: toScreen };
  return {
    kind: 'mark', said: request.sentence, head: MARK_TEXT.head, text: `לסמן "${LABEL[request.mark.status]}": ${end.where}.`,
    status: request.mark.status, note: request.mark.note, runId: plan.runId, will: plan.will, wont: plan.wont, url: end.url, where: end.where, why: end.note || '',
  };
}

// what she says after the marks were written
export function doneNote(done, status, failed) {
  const said = done === 1 ? `סימנתי סעיף אחד כ"${LABEL[status]}"` : `סימנתי ${done} סעיפים כ"${LABEL[status]}"`;
  return failed ? `${said}. ${failed === 1 ? 'סעיף אחד לא נשמר' : `${failed} סעיפים לא נשמרו`}: סמן אותם במסך` : said;
}
