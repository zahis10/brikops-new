// One safety list (#677): the regular defects that are marked "בטיחות", as the safety page asks for them and shows them (utils/safetyFlagged.js).
import { OPEN_STATUSES, MAX_SHOWN, FIRST_SHOWN, flaggedParams, tidyFlagged, shownOf, STATUS_HE, PRIORITY_HE, PRIORITY_COLOR, flaggedLine, dayOf, backToSafety } from '../safetyFlagged';

const task = (id, more = {}) => ({ id, title: 'ליקוי ' + id, status: 'open', priority: 'high', is_safety: true, ...more });

describe('what is asked of the server', () => {
  test('the open defects of this project that are marked, and no more than fifty', () => {
    expect(flaggedParams('P1')).toEqual({ project_id: 'P1', is_safety: true, status_in: 'open,assigned,reopened,in_progress,pending_contractor_proof,pending_manager_approval,returned_to_contractor,waiting_verify', limit: 50 });
    expect(MAX_SHOWN).toBe(50);
  });
  test('a closed defect is not an open one', () => {
    expect(OPEN_STATUSES).toHaveLength(8);
    ['closed', 'approved', 'cancelled', ''].forEach((s) => expect(OPEN_STATUSES.includes(s)).toBe(false));
  });
  test('every open status and every priority has its word — the words of the defects page — and every priority its colour', () => {
    expect(Object.keys(STATUS_HE).sort()).toEqual([...OPEN_STATUSES].sort());
    expect(STATUS_HE).toEqual({
      open: 'פתוח', assigned: 'שויך', reopened: 'נפתח מחדש', in_progress: 'בביצוע', pending_contractor_proof: 'ממתין להוכחת קבלן',
      pending_manager_approval: 'ממתין לאישור מנהל', returned_to_contractor: 'הוחזר לקבלן', waiting_verify: 'ממתין לאימות',
    });
    expect(PRIORITY_HE).toEqual({ critical: 'קריטי', high: 'גבוה', medium: 'בינוני', low: 'נמוך' });
    expect(PRIORITY_COLOR).toEqual({ critical: 'bg-red-100 text-red-800', high: 'bg-amber-100 text-amber-800', medium: 'bg-blue-100 text-blue-800', low: 'bg-blue-100 text-blue-800' });
  });
});

describe('what is kept of the answer', () => {
  test('the defects as they came, and the count of the server', () => {
    const items = [task('a'), task('b', { status: 'in_progress' })];
    expect(tidyFlagged({ items, total: 2 })).toEqual({ items, total: 2 });
    expect(tidyFlagged({ items, total: 7 })).toEqual({ items, total: 7 });       // there are more than are shown
    expect(tidyFlagged({ items, total: 1 }).total).toBe(2);                      // never less than what is shown
    expect(tidyFlagged({ items }).total).toBe(2);
    expect(tidyFlagged({ items, total: '9' }).total).toBe(2);
  });
  test('only defects that are really marked and really open', () => {
    const got = tidyFlagged({ items: [task('a'), task('b', { is_safety: false }), task('c', { status: 'closed' }), task('d', { is_safety: 'true' }), task('', {}), null, 'x', task('e', { status: 'approved' })], total: 8 });
    expect(got.items.map((t) => t.id)).toEqual(['a']);
    expect(got.total).toBe(1);                                                   // something was dropped: the server's count is not trusted
  });
  test('an answer that is not a list is an empty one', () => {
    [undefined, null, '', 5, [], {}, { items: 'x' }, { items: null, total: 3 }].forEach((bad) => expect(tidyFlagged(bad)).toEqual({ items: [], total: 0 }));
  });
  test('no more than fifty are kept', () => {
    const many = Array.from({ length: 60 }, (_, i) => task('t' + i));
    const got = tidyFlagged({ items: many, total: 60 });
    expect(got.items).toHaveLength(50);
    expect(got.total).toBe(50);
  });
});

describe('the rows that are on the screen', () => {
  const five = ['a', 'b', 'c', 'd', 'e'].map((id) => task(id));
  test('the first three, and all of them once it was opened', () => {
    expect(FIRST_SHOWN).toBe(3);
    expect(shownOf(five, false).map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(shownOf(five, true)).toHaveLength(5);
    expect(shownOf(five.slice(0, 2), false)).toHaveLength(2);
    [undefined, null, 'x', 5, {}].forEach((bad) => expect(shownOf(bad, true)).toEqual([]));
  });
});

describe('the words', () => {
  test('how many are open', () => {
    expect(flaggedLine(1)).toBe('אחד פתוח');
    expect(flaggedLine(2)).toBe('2 פתוחים');
    expect(flaggedLine(57)).toBe('57 פתוחים');
    [0, -1, 1.5, '2', null, undefined, NaN].forEach((bad) => expect(flaggedLine(bad)).toBe(''));
  });
  test('the day a defect was opened', () => {
    expect(dayOf('2026-12-26T07:54:10+00:00')).toBe('2026-12-26');
    expect(dayOf('2026-12-26')).toBe('2026-12-26');
    ['', '26.12.2026', null, undefined, 5, 'yesterday', 'on 2026-12-26', ['2026-12-26']].forEach((bad) => expect(dayOf(bad)).toBe(''));
  });
  test('back leads to the same tab of the safety page', () => {
    expect(backToSafety('P1')).toBe('/projects/P1/safety?tab=documents');
  });
});
