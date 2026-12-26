// The words of the row "מי שחסמתי" of the admin page (utils/assistantBlocked.js).
import { BLOCK_WORDS, blockedLine } from '../assistantBlocked';

describe('the line under "מי שחסמתי"', () => {
  test('nobody, one, several', () => {
    expect(blockedLine(0)).toBe('אף אחד לא חסום');
    expect(blockedLine(1)).toBe('חסום אחד · אצלו ויולה עובדת בלי AI');
    expect(blockedLine(2)).toBe('2 חסומים · אצלם ויולה עובדת בלי AI');
    expect(blockedLine(200)).toBe('200 חסומים · אצלם ויולה עובדת בלי AI');
  });
  test('anything that is not a count of people is nobody', () => {
    [undefined, null, -1, 1.5, '2', NaN, [], {}, true].forEach((bad) => expect(blockedLine(bad)).toBe('אף אחד לא חסום'));
  });
});

describe('the words of the list he blocks from', () => {
  test('every word the list shows is there, and none is empty', () => {
    expect(Object.keys(BLOCK_WORDS).sort()).toEqual(['full', 'hint', 'pick', 'picked', 'title']);
    Object.values(BLOCK_WORDS).forEach((word) => expect(typeof word === 'string' && word.trim().length > 0).toBe(true));
  });
  test('it says that it blocks, and that nothing is sent to the user', () => {
    expect(BLOCK_WORDS.title).toBe('חסימת משתמש');
    expect(BLOCK_WORDS.hint).toContain('שום הודעה לא נשלחת אליו');
    expect([BLOCK_WORDS.pick, BLOCK_WORDS.picked]).toEqual(['חסימה', 'חסום']);
  });
});
