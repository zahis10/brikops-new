// #649-fix1 - the screens ask "is this project in a trial?" the way the server asks it. Pure functions, no React, no network.
// Run: cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/projectTrial.test.js
import { trialOf, trialNow, atDeclaredCap, openQuotaRequest, askOnce, forgetAsked, FRESH_MS } from '../projectTrial';

describe('trialOf - what the server says about the project', () => {
  test('a trial is "trialing" in the project answer and "trial" in /billing/me: both are a trial', () => {
    expect(trialOf({ subscription_status: 'trialing' })).toBe(true);
    expect(trialOf({ subscription_status: 'trial' })).toBe(true);
  });
  test.each(['active', 'expired', 'past_due', 'suspended', 'none', 'read_only', 'TRIAL', 'trialing '])('%s is not a trial', (status) => {
    expect(trialOf({ subscription_status: status })).toBe(false);
  });
  test.each([[undefined], [null], [''], ['text'], [7], [[]], [{}], [{ subscription_status: null }], [{ subscription_status: '' }], [{ subscription_status: 1 }], [{ status: 'trialing' }]])(
    'an answer that does not say (%p) decides nothing', (answer) => {
      expect(trialOf(answer)).toBeNull();
    });
});

describe('trialNow - the server answer about the project first, the old way only without one', () => {
  test('the project is in a trial although the user\'s own organization is not (the case of the 11.12 test)', () => {
    expect(trialNow(true, { subscription_status: 'active' })).toBe(true);
    expect(trialNow(true, null)).toBe(true);
    expect(trialNow(true, {})).toBe(true);
  });
  test('the project is not in a trial although the user\'s own organization is', () => {
    expect(trialNow(false, { subscription_status: 'trial' })).toBe(false);
  });
  test('no answer yet, or the server did not answer: exactly what the screen went by before', () => {
    for (const known of [null, undefined]) {
      expect(trialNow(known, { subscription_status: 'trial' })).toBe(true);
      expect(trialNow(known, { subscription_status: 'trialing' })).toBe(false);   // /billing/me never writes it; the old test was === 'trial'
      expect(trialNow(known, { subscription_status: 'active' })).toBe(false);
      expect(trialNow(known, {})).toBe(false);
      expect(trialNow(known, null)).toBe(false);
      expect(trialNow(known, undefined)).toBe(false);
    }
  });
  test('always a plain true or false', () => {
    for (const known of [true, false, null, undefined]) {
      for (const billing of [null, undefined, {}, { subscription_status: 'trial' }, { subscription_status: 'active' }]) {
        expect(typeof trialNow(known, billing)).toBe('boolean');
      }
    }
  });
});

describe('atDeclaredCap - the line "הגעת למגבלה המוצהרת"', () => {
  const before = (total, cap) => cap != null && cap > 0 && total >= cap;   // the line of StructureTab before this batch, as it was
  const totals = [0, 1, 31, 32, 33, 38, 58, 5000];
  const caps = [undefined, null, 0, -1, 1, 32, 38, 58, 5000];
  test('outside a trial: the same answer as before, for every pair', () => {
    for (const total of totals) for (const cap of caps) expect(atDeclaredCap(false, total, cap)).toBe(before(total, cap));
  });
  test('outside a trial it does show at the count and above it', () => {
    expect(atDeclaredCap(false, 38, 38)).toBe(true);
    expect(atDeclaredCap(false, 39, 38)).toBe(true);
    expect(atDeclaredCap(false, 37, 38)).toBe(false);
  });
  test('in a trial it never shows', () => {
    for (const total of totals) for (const cap of caps) expect(atDeclaredCap(true, total, cap)).toBe(false);
  });
});

describe('openQuotaRequest - a waiting request is shown only while it asks for more than the project has', () => {
  const request = (n) => ({ id: 'r1', requested_total_units: n, created_at: '2026-12-11T18:49:00+00:00', reason: 'בניין 4' });
  test('asks for more than the declared count: shown, the same object', () => {
    const r = request(48);
    expect(openQuotaRequest(r, 32)).toBe(r);
    expect(openQuotaRequest(r, 47)).toBe(r);
  });
  test('the count already reached the number that was asked for, or passed it: not shown', () => {
    expect(openQuotaRequest(request(48), 48)).toBeNull();
    expect(openQuotaRequest(request(48), 58)).toBeNull();
  });
  test('no request: nothing to show', () => {
    expect(openQuotaRequest(null, 32)).toBeNull();
    expect(openQuotaRequest(undefined, 32)).toBeNull();
    expect(openQuotaRequest('text', 32)).toBeNull();
  });
  test('a number that arrives as text is still a number', () => {
    expect(openQuotaRequest(request('48'), 58)).toBeNull();
    const r = request('48');
    expect(openQuotaRequest(r, '32')).toBe(r);
  });
  test('when one of the two numbers is not known the request is shown as before', () => {
    for (const n of [undefined, null, '', 'abc', NaN]) {
      const noNumber = request(n);
      expect(openQuotaRequest(noNumber, 32)).toBe(noNumber);
    }
    const r = request(48);
    for (const cap of [undefined, null, '', 0, -3, 'abc', NaN]) expect(openQuotaRequest(r, cap)).toBe(r);
  });
});

describe('askOnce - one call serves the parts of a page that ask at the same moment', () => {
  beforeEach(() => forgetAsked());
  const counter = (answer) => {
    const calls = [];
    const ask = (projectId) => { calls.push(projectId); return Promise.resolve(answer); };
    return { calls, ask };
  };
  test('three askers at the same moment: one call, the same answer to all', async () => {
    const { calls, ask } = counter({ subscription_status: 'trialing' });
    const a = askOnce('p1', ask, 1000);
    const b = askOnce('p1', ask, 1001);
    const c = askOnce('p1', ask, 1000 + FRESH_MS - 1);
    expect(b).toBe(a);
    expect(c).toBe(a);
    expect(await a).toEqual({ subscription_status: 'trialing' });
    expect(calls).toEqual(['p1']);
  });
  test('an asker that comes later asks again', async () => {
    const { calls, ask } = counter({});
    await askOnce('p1', ask, 1000);
    await askOnce('p1', ask, 1000 + FRESH_MS);
    expect(calls).toEqual(['p1', 'p1']);
  });
  test('each project has its own call', async () => {
    const { calls, ask } = counter({});
    await Promise.all([askOnce('p1', ask, 1000), askOnce('p2', ask, 1000)]);
    expect(calls).toEqual(['p1', 'p2']);
  });
  test('a call that failed is forgotten: the next asker asks again, and the failure reaches the one who asked', async () => {
    const calls = [];
    const failing = (projectId) => { calls.push(projectId); return Promise.reject(new Error('403')); };
    await expect(askOnce('p1', failing, 1000)).rejects.toThrow('403');
    const { calls: calls2, ask } = counter({ subscription_status: 'active' });
    expect(await askOnce('p1', ask, 1001)).toEqual({ subscription_status: 'active' });
    expect(calls).toEqual(['p1']);
    expect(calls2).toEqual(['p1']);
  });
  test('an asker that throws at once is a failure like any other, not an exception at the caller', async () => {
    const thrower = () => { throw new Error('no network'); };
    const promise = askOnce('p1', thrower, 1000);
    await expect(promise).rejects.toThrow('no network');
  });
  test('a clock that went backwards does not keep an old answer for ever', async () => {
    const { calls, ask } = counter({});
    await askOnce('p1', ask, 50000);
    await askOnce('p1', ask, 1000);
    expect(calls).toEqual(['p1', 'p1']);
  });
  test('the default clock is the real one', async () => {
    const { calls, ask } = counter({});
    await askOnce('p1', ask);
    await askOnce('p1', ask);
    expect(calls).toEqual(['p1']);
  });
});
