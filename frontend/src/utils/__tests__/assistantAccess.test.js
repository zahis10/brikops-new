// The managers the super admin chose for the assistant: what the app does with the server's answer about its own user (utils/assistantAccess.js),
// and who sees her on each value of her switch (utils/assistantSwitch.js). #676b: the model may be open to somebody who is not chosen.
import { CONSENT_VERSION, cleanAccess, asksAccess, needsConsent, mayAskAsChosen, understandPath } from '../assistantAccess';
import { cleanMode, canSee } from '../assistantSwitch';

const admin = { id: 'u-admin', platform_role: 'super_admin' };
const manager = { id: 'u-1', platform_role: 'none' };
const NO = { chosen: false, model: false, consent: false };
const CHOSEN = { chosen: true, model: false, consent: false };
const OFFERED = { chosen: true, model: true, consent: false };
const AGREED = { chosen: true, model: true, consent: true };
const OPEN = { chosen: false, model: true, consent: false };          // the model's switch on "כולם": open to him, and he did not agree yet
const OPEN_AGREED = { chosen: false, model: true, consent: true };
const BLOCKED = { chosen: false, model: false, consent: true };       // he agreed, and then the super admin blocked him

describe('the answer of the server about this user', () => {
  test('only exactly true opens something', () => {
    expect(cleanAccess({ chosen: true, model: true, consent: true })).toEqual(AGREED);
    expect(cleanAccess({ chosen: true, model: true, consent: false, consent_version: 1 })).toEqual(OFFERED);
    expect(cleanAccess({ chosen: true })).toEqual(CHOSEN);
    expect(cleanAccess({})).toEqual(NO);
    expect(cleanAccess({ chosen: 'true', model: 1, consent: 'yes' })).toEqual(NO);
    expect(cleanAccess({ chosen: 1, model: 'true', consent: 1 })).toEqual(NO);
  });
  test('the model and the consent are his own, chosen or not', () => {
    expect(cleanAccess({ chosen: false, model: true, consent: true })).toEqual(OPEN_AGREED);
    expect(cleanAccess({ model: true, consent: true })).toEqual(OPEN_AGREED);
    expect(cleanAccess({ chosen: 1, model: true, consent: true })).toEqual(OPEN_AGREED);
    expect(cleanAccess({ chosen: false, model: true })).toEqual(OPEN);
    expect(cleanAccess({ chosen: false, model: false, consent: true, consent_version: 1 })).toEqual(BLOCKED);
    expect(cleanAccess({ chosen: true, model: false, consent: true })).toEqual({ chosen: true, model: false, consent: true });
  });
  test('an answer that is not an object is no answer', () => {
    [undefined, null, '', 'chosen', 0, 1, true, [], [{ chosen: true }]].forEach((bad) => expect(cleanAccess(bad)).toBeNull());
  });
  test('the number of the consent text is a whole number', () => {
    expect(Number.isInteger(CONSENT_VERSION) && CONSENT_VERSION >= 1).toBe(true);
  });
});

describe('her switch with "chosen"', () => {
  test('the values the app knows', () => {
    expect(['off', 'admin', 'chosen', 'all'].map(cleanMode)).toEqual(['off', 'admin', 'chosen', 'all']);
    expect(['Chosen', 'chosen ', 'CHOSEN', 'selected', ['chosen'], { mode: 'chosen' }].map(cleanMode)).toEqual(Array(6).fill('off'));
  });
  test('a super admin sees her on "chosen", with or without an answer about him', () => {
    expect([canSee('chosen', admin), canSee('chosen', admin, null), canSee('chosen', admin, NO)]).toEqual([true, true, true]);
  });
  test('a regular user sees her on "chosen" only when he is one of the chosen', () => {
    expect([canSee('chosen', manager, AGREED), canSee('chosen', manager, OFFERED), canSee('chosen', manager, CHOSEN)]).toEqual([true, true, true]);
    expect([canSee('chosen', manager), canSee('chosen', manager, null), canSee('chosen', manager, NO), canSee('chosen', manager, {}), canSee('chosen', manager, { chosen: 'true' })]).toEqual(Array(5).fill(false));
    expect([canSee('chosen', null, AGREED), canSee('chosen', undefined, AGREED)]).toEqual([false, false]);
    expect([canSee('chosen', manager, OPEN), canSee('chosen', manager, OPEN_AGREED), canSee('chosen', manager, BLOCKED)]).toEqual([false, false, false]);   // an open model does not show her: her own switch does
  });
  test('being chosen changes nothing on the other values', () => {
    expect([canSee('off', manager, AGREED), canSee('admin', manager, AGREED), canSee('weird', manager, AGREED)]).toEqual([false, false, false]);
    expect([canSee('all', manager, NO), canSee('all', manager), canSee('admin', admin, NO), canSee('off', admin, AGREED)]).toEqual([true, true, true, false]);
    expect([canSee('all', manager, OPEN), canSee('all', manager, BLOCKED)]).toEqual([true, true]);   // a blocked user keeps her, without the model
  });
});

describe('who is asked about, and what follows', () => {
  test('the server is asked only for a regular user, and only while the switch may show her to regular users', () => {
    expect(['off', 'admin', 'chosen', 'all'].map((mode) => asksAccess(mode, manager))).toEqual([false, false, true, true]);
    expect(['off', 'admin', 'chosen', 'all'].map((mode) => asksAccess(mode, admin))).toEqual([false, false, false, false]);
    expect([asksAccess('chosen', null), asksAccess('chosen', undefined)]).toEqual([false, false]);
  });
  test('the consent text comes first only when the model is open to him and he did not agree', () => {
    expect([needsConsent(OFFERED, false), needsConsent(OFFERED), needsConsent(OFFERED, true)]).toEqual([true, true, false]);
    expect([needsConsent(AGREED, false), needsConsent(CHOSEN, false), needsConsent(NO, false), needsConsent(null, false), needsConsent(undefined)]).toEqual(Array(5).fill(false));
    expect([needsConsent(OPEN, false), needsConsent(OPEN), needsConsent(OPEN, true)]).toEqual([true, true, false]);     // on "כולם": the same text, for somebody who is not chosen
    expect([needsConsent(OPEN_AGREED, false), needsConsent(BLOCKED, false)]).toEqual([false, false]);
  });
  test('a sentence goes to the model only for somebody the model is open to, who agreed', () => {
    expect(mayAskAsChosen(AGREED)).toBe(true);
    expect([mayAskAsChosen(OPEN_AGREED), mayAskAsChosen(OPEN), mayAskAsChosen(BLOCKED)]).toEqual([true, false, false]);
    expect([OFFERED, CHOSEN, NO, null, undefined, {}, { model: true, consent: 'true' }, { model: 1, consent: true }].map(mayAskAsChosen)).toEqual(Array(8).fill(false));
  });
  test('the two addresses of the model', () => {
    expect(understandPath(true)).toBe('/assistant/understand');
    expect([understandPath(false), understandPath(undefined), understandPath(null), understandPath('yes'), understandPath(1)]).toEqual(Array(5).fill('/admin/assistant/understand'));
  });
});
