// Tests of "a sentence she failed on is kept only by consent" (utils/assistantKeeps.js, and forUser of utils/assistantMiss.js with its third argument):
// what the app reads of the server's answers, and what leaves the device of a regular user.
// Run in the plain Node environment:
//   cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/assistantKeeps.test.js
import { keepsOf, mayKeep } from '../assistantKeeps';
import { CONSENT_VERSION, cleanAccess } from '../assistantAccess';
import { wrongMiss, missAfter, forUser, MISS_WORDS } from '../assistantMiss';

const SAID = 'מה פתוח באינסטלציה בבניין A';
const PLACE = { kind: 'go', url: '/projects/P/tasks?statusChip=open', where: 'רשימת הליקויים: פתוחים' };
const ADMIN = { id: 'a', platform_role: 'super_admin' }, MANAGER = { id: 'u', platform_role: 'none' };
const wrong = wrongMiss(SAID, PLACE), silent = missAfter(SAID, { failed: 'late', waited: 5000 }, PLACE);

describe('what the server said', () => {
  test('he agreed, and to a text that says a sentence she failed on is kept', () => {
    expect(keepsOf({ chosen: false, model: true, consent: true, consent_version: 2, keeps: true })).toBe(true);
    expect(keepsOf({ ok: true, consent: true, consent_version: 2, keeps: true })).toBe(true);   // the answer to "מסכים"
  });

  test('he agreed before that text, or took his consent back: no', () => {
    expect(keepsOf({ chosen: false, model: true, consent: true, consent_version: 2, keeps: false })).toBe(false);
    expect(keepsOf({ chosen: false, model: true, consent: true })).toBe(false);                  // a server of before this step says nothing of it
    expect(keepsOf({ ok: true, consent: false, consent_version: 2, keeps: false })).toBe(false);
    expect(keepsOf({ consent: false, keeps: true })).toBe(false);                                // keeping without a consent is not a thing
  });

  test('anything that is not exactly true is "no"', () => {
    for (const keeps of ['true', 1, 'yes', {}, [], null, undefined]) expect(keepsOf({ consent: true, keeps })).toBe(false);
    for (const consent of ['true', 1, null, undefined]) expect(keepsOf({ consent, keeps: true })).toBe(false);
    for (const nothing of [null, undefined, '', 'keeps', 0, 1, true, [], [{ consent: true, keeps: true }]]) expect(keepsOf(nothing)).toBe(false);
  });

  test('the text of today is number 2, and what the app keeps of the access is as before', () => {
    expect(CONSENT_VERSION).toBe(2);
    expect(cleanAccess({ chosen: false, model: true, consent: true, consent_version: 2, keeps: true })).toEqual({ chosen: false, model: true, consent: true });
  });
});

describe('the whole miss of a regular user may leave the device', () => {
  const OPEN = { chosen: false, model: true, consent: true };

  test('the model is open to him, he agreed, and his consent says that it is kept', () => {
    expect(mayKeep(OPEN, true)).toBe(true);
    expect(mayKeep({ ...OPEN, chosen: true }, true)).toBe(true);
  });

  test('not when one of the three is missing', () => {
    expect(mayKeep(OPEN, false)).toBe(false);
    expect(mayKeep({ ...OPEN, consent: false }, true)).toBe(false);                               // he took his consent back
    expect(mayKeep({ ...OPEN, model: false }, true)).toBe(false);                                 // blocked, or the model is switched off
    for (const keeps of ['true', 1, null, undefined, {}]) expect(mayKeep(OPEN, keeps)).toBe(false);
    for (const nothing of [null, undefined, {}, 'open']) expect(mayKeep(nothing, true)).toBe(false);
  });
});

describe('what leaves the device', () => {
  test('of a user whose consent says so: the whole miss', () => {
    expect(forUser(wrong, MANAGER, true)).toBe(wrong);
    expect(forUser(silent, MANAGER, true)).toBe(silent);
  });

  test('of a user whose consent does not: the kind alone, as before — never a sentence', () => {
    for (const keeps of [false, undefined, null, 'true', 1, {}]) {
      expect(forUser(wrong, MANAGER, keeps)).toEqual({ kind: 'wrong' });
      expect(forUser(silent, MANAGER, keeps)).toEqual({ kind: 'silent', why: 'late' });
      expect(JSON.stringify(forUser(silent, MANAGER, keeps))).not.toMatch(/אינסטלציה|text|did/);
    }
  });

  test('a super admin is as before, and what is not a miss is nothing', () => {
    expect(forUser(wrong, ADMIN)).toBe(wrong);
    expect(forUser(wrong, ADMIN, false)).toBe(wrong);
    for (const nothing of [null, undefined, {}, { kind: 'other', text: SAID }]) expect(forUser(nothing, MANAGER, true)).toBeNull();
  });

  test('the admin card says whose sentences it shows', () => {
    expect(MISS_WORDS.about).toContain('רק של מי שהסכים לכך');
    expect(MISS_WORDS.about).toContain('נמחק אחרי 30 יום');
    expect(MISS_WORDS.about).not.toContain('בינתיים');
  });
});
