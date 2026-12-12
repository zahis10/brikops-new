// #650-d - an active subscription that renews by itself sees no pay button; one that does not is told what the payment is for.
// Two pure functions, no React, no network.
// Run: cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/subscriptionRenewal.test.js
import { hasActiveAutoRenew, paidAheadUntil } from '../subscriptionRenewal';

const NOW = new Date('2026-12-12T10:00:00.000Z');
const AHEAD = '2027-01-12T09:00:00+00:00';   // a month ahead, written the way the server writes dates
const PAST = '2026-12-01T09:00:00+00:00';

// the subscription part of GET /billing/org/{id} for an organization that paid by card and renews by itself
const AUTO = { subscription_status: 'active', paid_until: AHEAD, auto_renew: true, cancelled_at: null, billable_amount: 499 };
// an active subscription that is not charged by itself (set by the admin, for example)
const MANUAL = { ...AUTO, auto_renew: false };
// a subscription whose renewal was cancelled and whose access is still running
const CANCELLED = { ...AUTO, auto_renew: false, cancelled_at: '2026-12-10T08:00:00+00:00', expires_at: AHEAD };

// the test of the page's own card "חידוש אוטומטי פעיל", letter for letter (OrgBillingPage.js, the state cards: subPaidUntil, paidUntilDate,
// isActive and isAutoRenewing). With a paid-until date the two answers must be equal: no button exactly when that card shows.
const cardShows = (sub, subStatus, now) => {
  const subPaidUntil = sub?.paid_until || sub?.access_until;
  const paidUntilDate = subPaidUntil ? new Date(subPaidUntil) : null;
  const isActive = subStatus === 'active' && !sub?.cancelled_at && paidUntilDate && paidUntilDate > now;
  return !!(isActive && sub?.auto_renew === true);
};

describe('hasActiveAutoRenew - no pay button', () => {
  test('active, paid ahead, renews by itself: true', () => {
    expect(hasActiveAutoRenew(AUTO, NOW)).toBe(true);
  });
  test('active without automatic renewal: false - the button stays', () => {
    expect(hasActiveAutoRenew(MANUAL, NOW)).toBe(false);
  });
  test('a cancelled renewal whose access is still running: false - the button stays', () => {
    expect(hasActiveAutoRenew(CANCELLED, NOW)).toBe(false);
    expect(hasActiveAutoRenew({ ...AUTO, cancelled_at: '2026-12-10T08:00:00+00:00' }, NOW)).toBe(false);
  });
  test.each([['trial'], ['expired'], ['past_due'], ['none'], ['suspended'], ['Active'], [''], [null], [undefined]])('status %p: false', (status) => {
    expect(hasActiveAutoRenew({ ...AUTO, subscription_status: status }, NOW)).toBe(false);
  });
  test('only the exact value true of auto_renew counts', () => {
    for (const v of [false, null, undefined, 'true', 1, 'yes', {}]) {
      expect(hasActiveAutoRenew({ ...AUTO, auto_renew: v }, NOW)).toBe(false);
    }
  });
  test('the paid-until date has passed, is this very moment, is missing or is not a date: false', () => {
    expect(hasActiveAutoRenew({ ...AUTO, paid_until: PAST }, NOW)).toBe(false);
    expect(hasActiveAutoRenew({ ...AUTO, paid_until: NOW.toISOString() }, NOW)).toBe(false);
    expect(hasActiveAutoRenew({ ...AUTO, paid_until: null }, NOW)).toBe(false);
    expect(hasActiveAutoRenew({ ...AUTO, paid_until: '' }, NOW)).toBe(false);
    expect(hasActiveAutoRenew({ ...AUTO, paid_until: 'soon' }, NOW)).toBe(false);
    const none = { ...AUTO };
    delete none.paid_until;
    expect(hasActiveAutoRenew(none, NOW)).toBe(false);
  });
  test('one millisecond ahead is ahead', () => {
    expect(hasActiveAutoRenew({ ...AUTO, paid_until: new Date(NOW.getTime() + 1).toISOString() }, NOW)).toBe(true);
  });
  test('access_until is read only when paid_until is missing, as the card reads it', () => {
    expect(hasActiveAutoRenew({ ...AUTO, paid_until: null, access_until: AHEAD }, NOW)).toBe(true);
    expect(hasActiveAutoRenew({ ...AUTO, paid_until: PAST, access_until: AHEAD }, NOW)).toBe(false);
    expect(hasActiveAutoRenew({ ...AUTO, paid_until: AHEAD, access_until: PAST }, NOW)).toBe(true);
  });
  test('no subscription data: false', () => {
    for (const sub of [undefined, null, {}]) expect(hasActiveAutoRenew(sub, NOW)).toBe(false);
  });
  test('equal to the test of the card "חידוש אוטומטי פעיל" on every combination', () => {
    let n = 0;
    for (const status of ['active', 'trial', 'expired', 'past_due', 'none', 'suspended']) {
      for (const auto_renew of [true, false, undefined, 'true']) {
        for (const cancelled_at of [null, undefined, '2026-12-10T08:00:00+00:00']) {
          for (const paid_until of [AHEAD, PAST, null, undefined]) {
            for (const access_until of [undefined, AHEAD, PAST]) {
              const sub = { subscription_status: status, auto_renew, cancelled_at, paid_until, access_until };
              expect(hasActiveAutoRenew(sub, NOW)).toBe(cardShows(sub, sub.subscription_status || 'none', NOW));
              n += 1;
            }
          }
        }
      }
    }
    expect(n).toBe(864);
  });
});

describe('paidAheadUntil - the date in the line "המנוי בתוקף עד ..."', () => {
  test('active and paid ahead: that date, with or without automatic renewal, cancelled or not', () => {
    for (const sub of [MANUAL, CANCELLED, AUTO]) {
      const d = paidAheadUntil(sub, NOW);
      expect(d instanceof Date).toBe(true);
      expect(d.getTime()).toBe(new Date(AHEAD).getTime());
    }
  });
  test.each([['trial'], ['expired'], ['past_due'], ['none'], ['suspended'], ['Active'], [''], [null], [undefined]])('status %p: null', (status) => {
    expect(paidAheadUntil({ ...MANUAL, subscription_status: status }, NOW)).toBeNull();
  });
  test('the paid-until date has passed, is this very moment, is missing or is not a date: null', () => {
    expect(paidAheadUntil({ ...MANUAL, paid_until: PAST }, NOW)).toBeNull();
    expect(paidAheadUntil({ ...MANUAL, paid_until: NOW.toISOString() }, NOW)).toBeNull();
    expect(paidAheadUntil({ ...MANUAL, paid_until: null }, NOW)).toBeNull();
    expect(paidAheadUntil({ ...MANUAL, paid_until: '' }, NOW)).toBeNull();
    expect(paidAheadUntil({ ...MANUAL, paid_until: 'soon' }, NOW)).toBeNull();
  });
  test('only paid_until counts, as in the sentence under it: access_until alone gives null', () => {
    expect(paidAheadUntil({ ...MANUAL, paid_until: null, access_until: AHEAD }, NOW)).toBeNull();
    expect(paidAheadUntil({ ...MANUAL, paid_until: PAST, access_until: AHEAD }, NOW)).toBeNull();
  });
  test('no subscription data: null', () => {
    for (const sub of [undefined, null, {}]) expect(paidAheadUntil(sub, NOW)).toBeNull();
  });
});

describe('the two functions themselves', () => {
  test('change nothing in what they are given', () => {
    const sub = { subscription_status: 'active', paid_until: AHEAD, auto_renew: true, cancelled_at: null };
    hasActiveAutoRenew(sub, NOW);
    paidAheadUntil(sub, NOW);
    expect(sub).toEqual({ subscription_status: 'active', paid_until: AHEAD, auto_renew: true, cancelled_at: null });
    expect(NOW.toISOString()).toBe('2026-12-12T10:00:00.000Z');
  });
  test('without a second argument they go by the moment of the call', () => {
    const ahead = new Date(Date.now() + 86400000).toISOString();
    const past = new Date(Date.now() - 86400000).toISOString();
    expect(hasActiveAutoRenew({ ...AUTO, paid_until: ahead })).toBe(true);
    expect(hasActiveAutoRenew({ ...AUTO, paid_until: past })).toBe(false);
    expect(paidAheadUntil({ ...MANUAL, paid_until: ahead }).toISOString()).toBe(ahead);
    expect(paidAheadUntil({ ...MANUAL, paid_until: past })).toBeNull();
  });
  test('a boolean out of the first, a Date or null out of the second, the same answer on every call', () => {
    for (let i = 0; i < 3; i += 1) {
      for (const sub of [AUTO, MANUAL, CANCELLED, null, {}]) {
        expect(typeof hasActiveAutoRenew(sub, NOW)).toBe('boolean');
        const d = paidAheadUntil(sub, NOW);
        expect(d === null || d instanceof Date).toBe(true);
      }
      expect(hasActiveAutoRenew(AUTO, NOW)).toBe(true);
      expect(paidAheadUntil(MANUAL, NOW).getTime()).toBe(new Date(AHEAD).getTime());
    }
  });
});
