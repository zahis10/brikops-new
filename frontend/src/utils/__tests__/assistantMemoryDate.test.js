// Her memory: when a line was written (assistantMemoryDate.js). Every moment here is built from a day of THIS device, so the suite passes in any zone.
import { momentOf, writtenOn, WRITTEN } from '../assistantMemoryDate';
import { tidyMemory } from '../assistantMemory';

const at = (y, m, d, h = 9, mi = 30) => new Date(y, m - 1, d, h, mi).getTime();
const NOW = new Date(2026, 11, 29, 16, 0);   // Tuesday, 29.12.2026, four in the afternoon

describe('her memory — when a line was written', () => {
  test('the moment of the server is read as it is written, by its own zone', () => {
    const T = Date.UTC(2026, 11, 29, 13, 47, 5);
    expect(momentOf('2026-12-29T13:47:05.123456+00:00')).toBe(T);   // the server's own form
    expect(momentOf('2026-12-29T13:47:05+00:00')).toBe(T);          // … when the second is whole
    expect(momentOf('2026-12-29T13:47:05.123Z')).toBe(T);
    expect(momentOf('2026-12-29T15:47:05+02:00')).toBe(T);
    expect(momentOf('2026-12-29T10:17:05-03:30')).toBe(T);
    expect(momentOf('2026-12-29T13:47Z')).toBe(Date.UTC(2026, 11, 29, 13, 47, 0));
    expect(momentOf('2028-02-29T00:00:00+00:00')).toBe(Date.UTC(2028, 1, 29));   // a leap day is a day
  });
  test('what is not a moment is not read', () => {
    const bad = [null, undefined, 5, 1798552025000, {}, [], '', 'אתמול', '2026-12-29', '2026-12-29T13:47:05', '2026-12-29 13:47:05+00:00', '2026-13-01T00:00:00+00:00',
      '2026-02-30T00:00:00+00:00', '2027-02-29T00:00:00+00:00', '2026-12-00T00:00:00+00:00', '2026-12-29T24:00:00+00:00', '2026-12-29T13:60:00+00:00', '2026-12-29T13:47:60+00:00',
      '1999-12-29T13:47:05+00:00', ' 2026-12-29T13:47:05+00:00', '2026-12-29T13:47:05+00:00 ', '2026-12-29T13:47:05+0000', '2026-12-29T13:47:05.+00:00', `2026-12-29T13:47:05.${'1'.repeat(10)}+00:00`,
      '<b>2026-12-29T13:47:05+00:00</b>', ['2026-12-29T13:47:05+00:00']];   // the last: a list that only reads like a moment
    for (const x of bad) expect([x, momentOf(x)]).toEqual([x, null]);
  });
  test('today and yesterday in a word; before that, the day and the date', () => {
    expect(writtenOn(at(2026, 12, 29, 15, 59), NOW)).toBe('נרשם היום');
    expect(writtenOn(at(2026, 12, 29, 0, 1), NOW)).toBe('נרשם היום');           // the day opens at midnight of the device …
    expect(writtenOn(at(2026, 12, 28, 23, 59), NOW)).toBe('נרשם אתמול');        // … and a minute before it is yesterday
    expect(writtenOn(at(2026, 12, 28, 0, 0), NOW)).toBe('נרשם אתמול');
    expect(writtenOn(at(2026, 12, 27), NOW)).toBe('נרשם ביום ראשון, 27.12');
    expect(writtenOn(at(2026, 12, 26), NOW)).toBe('נרשם בשבת, 26.12');
    expect(writtenOn(at(2026, 12, 25), NOW)).toBe('נרשם ביום שישי, 25.12');
    expect(writtenOn(at(2026, 12, 24), NOW)).toBe('נרשם ביום חמישי, 24.12');
    expect(writtenOn(at(2026, 12, 23), NOW)).toBe('נרשם ביום רביעי, 23.12');
    expect(writtenOn(at(2026, 12, 22), NOW)).toBe('נרשם ביום שלישי, 22.12');
    expect(writtenOn(at(2026, 12, 21), NOW)).toBe('נרשם ביום שני, 21.12');
    expect(writtenOn(at(2026, 3, 5), NOW)).toBe('נרשם ביום חמישי, 5.3');
    expect([WRITTEN.today, WRITTEN.yesterday, WRITTEN.on('יום שני', '21.12')]).toEqual(['נרשם היום', 'נרשם אתמול', 'נרשם ביום שני, 21.12']);
  });
  test('a line of another year carries its year', () => {
    expect(writtenOn(at(2025, 12, 29), NOW)).toBe('נרשם ביום שני, 29.12.2025');
    expect(writtenOn(at(2026, 12, 30), new Date(2027, 0, 2, 8, 0))).toBe('נרשם ביום רביעי, 30.12.2026');
    expect(writtenOn(at(2026, 12, 31, 23, 0), new Date(2027, 0, 1, 8, 0))).toBe('נרשם אתמול');   // yesterday is yesterday, also across the year
  });
  test('a clock that is a little off never names a day that has not come; and no moment, no words', () => {
    expect(writtenOn(at(2026, 12, 29, 16, 5), NOW)).toBe('נרשם היום');
    expect(writtenOn(at(2026, 12, 30, 2, 0), NOW)).toBe('נרשם היום');
    for (const none of [null, undefined, '', '2026-12-29T13:47:05+00:00', NaN, Infinity, {}]) expect([none, writtenOn(none, NOW)]).toEqual([none, null]);
    for (const none of [null, undefined, 'x', 5, new Date('x')]) expect(writtenOn(at(2026, 12, 27), none)).toBeNull();
  });
  test('a line of the server keeps its moment; a line with no moment, or a broken one, is still a line', () => {
    const line = (id, text, when) => ({ id, text, at: when, project_id: 'P' });
    const rows = tidyMemory({ lines: [line('mem-0000-0003', 'הטייח מתחיל ביום ראשון', '2026-12-29T13:47:05.123456+00:00'), { id: 'mem-0000-0002', text: 'אין חניה באתר' }, line('mem-0000-0001', 'הפרויקט בשלב גמרים', 'אתמול')] });
    expect(rows).toEqual([{ id: 'mem-0000-0003', text: 'הטייח מתחיל ביום ראשון', at: Date.UTC(2026, 11, 29, 13, 47, 5) }, { id: 'mem-0000-0002', text: 'אין חניה באתר' }, { id: 'mem-0000-0001', text: 'הפרויקט בשלב גמרים' }]);
    expect(rows.map((r) => writtenOn(r.at, new Date(rows[0].at + 60 * 1000)))).toEqual(['נרשם היום', null, null]);
  });
});
