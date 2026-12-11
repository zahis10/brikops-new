// #650-a - the pay button of the organization's billing page shows the amount of the plan that is ticked. A pure function, no React, no network.
// Run: cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/checkoutAmount.test.js
import { checkoutAmount } from '../checkoutAmount';

// what the button and the sentence above it showed until this batch (OrgBillingPage.js, lines 1222 and 1260 before it)
const before = (sub) => sub?.billable_amount ?? sub?.total_monthly ?? 0;

// the answer of GET /billing/plans-available as the server writes it
const PLANS = {
  founder: { available: true, reason: null, slots_remaining: 30, price: 499, duration_months: 6, max_projects: 1 },
  standard: { license_first: 450, license_additional: 450, price_per_unit: 15 },
  founder_expiry_warning: false,
  founder_days_remaining: null,
};
// the organization of the 11.12 report: a trial, one project of 78 apartments, 450 + 15 x 78 = 1,620
const TRIAL_78 = { subscription_status: 'trial', billable_amount: 1620, billable_source: 'calculated', total_monthly: 1620 };

const SUBS = [
  undefined, null, {}, TRIAL_78,
  { billable_amount: 1620 }, { total_monthly: 1620 }, { billable_amount: 0, total_monthly: 1620 }, { billable_amount: null, total_monthly: 900 },
  { billable_amount: 499, billable_source: 'founder_plan', total_monthly: 1620 }, { billable_amount: 410, billable_source: 'override', total_monthly: 410 },
  { billable_amount: 0, billable_source: 'calculated', total_monthly: 0 },
];

describe('the case of the 11.12 report - a trial with 78 apartments', () => {
  test('the founders plan is ticked: 499, not 1,620', () => {
    expect(checkoutAmount('founder', PLANS, TRIAL_78)).toBe(499);
  });
  test('the regular plan is ticked: 1,620 as before', () => {
    expect(checkoutAmount('standard', PLANS, TRIAL_78)).toBe(1620);
  });
  test('nothing is ticked yet: 1,620 as before', () => {
    expect(checkoutAmount(null, PLANS, TRIAL_78)).toBe(1620);
    expect(checkoutAmount(undefined, PLANS, TRIAL_78)).toBe(1620);
  });
  test('the answer about the plans has not arrived yet: 1,620, and 499 once it is here', () => {
    expect(checkoutAmount('founder', null, TRIAL_78)).toBe(1620);
    expect(checkoutAmount('founder', PLANS, TRIAL_78)).toBe(499);
  });
});

describe('every plan but the founders plan: exactly what the screen showed until now', () => {
  test.each([[null], [undefined], ['standard'], [''], [false], [0]])('ticked = %p', (ticked) => {
    for (const sub of SUBS) {
      for (const plans of [PLANS, null, undefined, {}]) {
        expect(checkoutAmount(ticked, plans, sub)).toBe(before(sub));
      }
    }
  });
  test('the old reading itself: billable_amount first, total_monthly only when it is missing, 0 when both are', () => {
    expect(checkoutAmount(null, PLANS, { billable_amount: 1620, total_monthly: 7 })).toBe(1620);
    expect(checkoutAmount(null, PLANS, { total_monthly: 1620 })).toBe(1620);
    expect(checkoutAmount(null, PLANS, { billable_amount: null, total_monthly: 900 })).toBe(900);
    expect(checkoutAmount(null, PLANS, { billable_amount: 0, total_monthly: 1620 })).toBe(0);   // a 0 from the server is an amount, as before
    expect(checkoutAmount(null, PLANS, {})).toBe(0);
    expect(checkoutAmount(null, PLANS, null)).toBe(0);
    expect(checkoutAmount(null, PLANS, undefined)).toBe(0);
  });
});

describe('the founders plan is ticked', () => {
  test('the price is the one the server says in plans.founder.price', () => {
    expect(checkoutAmount('founder', { founder: { price: 499 } }, TRIAL_78)).toBe(499);
    expect(checkoutAmount('founder', { founder: { price: 520 } }, TRIAL_78)).toBe(520);
    expect(checkoutAmount('founder', { founder: { price: 499.5 } }, TRIAL_78)).toBe(499.5);
  });
  test('whatever the calculation by apartments says - more, less, nothing, or no subscription data at all', () => {
    expect(checkoutAmount('founder', PLANS, { billable_amount: 7050, billable_source: 'calculated' })).toBe(499);
    expect(checkoutAmount('founder', PLANS, { billable_amount: 465, billable_source: 'calculated' })).toBe(499);
    expect(checkoutAmount('founder', PLANS, { billable_amount: 0, billable_source: 'calculated', total_monthly: 0 })).toBe(499);
    expect(checkoutAmount('founder', PLANS, { billable_amount: 499, billable_source: 'founder_plan' })).toBe(499);
    expect(checkoutAmount('founder', PLANS, { total_monthly: 1620 })).toBe(499);
    expect(checkoutAmount('founder', PLANS, {})).toBe(499);
    expect(checkoutAmount('founder', PLANS, null)).toBe(499);
    expect(checkoutAmount('founder', PLANS, undefined)).toBe(499);
  });
  test('a custom price set by the admin wins, as it does on the server', () => {
    expect(checkoutAmount('founder', PLANS, { billable_amount: 410, billable_source: 'override', total_monthly: 410 })).toBe(410);
    expect(checkoutAmount('founder', PLANS, { billable_amount: 2000, billable_source: 'override' })).toBe(2000);
    expect(checkoutAmount('founder', PLANS, { billable_amount: 1, billable_source: 'override' })).toBe(1);
  });
  test('only the source "override" is a custom price', () => {
    for (const source of ['calculated', 'founder_plan', '', null, undefined, 'OVERRIDE', 'manual_override', true]) {
      expect(checkoutAmount('founder', PLANS, { billable_amount: 1620, billable_source: source })).toBe(499);
    }
  });
  test.each([
    [null], [undefined], [{}], [{ founder: null }], [{ founder: {} }], [{ founder: { price: null } }], [{ founder: { price: '499' } }],
    [{ founder: { price: 0 } }], [{ founder: { price: -499 } }], [{ founder: { price: NaN } }], [{ founder: { price: Infinity } }],
    [{ founder: { price: true } }], [{ standard: { price: 499 } }], [{ price: 499 }],
  ])('no usable price from the server (%p): the amount shown until now stays, no number is invented', (plans) => {
    for (const sub of SUBS) {
      expect(checkoutAmount('founder', plans, sub)).toBe(before(sub));
    }
  });
  test('only the exact value PlanSelector sends counts as the founders plan', () => {
    for (const ticked of ['Founder', 'FOUNDER', 'founder ', ' founder', 'founder_6m', 'founders', true, 1, {}, []]) {
      expect(checkoutAmount(ticked, PLANS, TRIAL_78)).toBe(1620);
    }
  });
});

describe('the function itself', () => {
  test('changes nothing in what it is given', () => {
    const plans = JSON.parse(JSON.stringify(PLANS));
    const sub = JSON.parse(JSON.stringify(TRIAL_78));
    for (const ticked of ['founder', 'standard', null]) checkoutAmount(ticked, plans, sub);
    expect(plans).toEqual(PLANS);
    expect(sub).toEqual(TRIAL_78);
  });
  test('a number in, a number out - the button calls toLocaleString() on it', () => {
    for (const ticked of ['founder', 'standard', null, undefined]) {
      for (const sub of SUBS) {
        for (const plans of [PLANS, null, {}]) {
          const amount = checkoutAmount(ticked, plans, sub);
          expect(typeof amount).toBe('number');
          expect(Number.isFinite(amount)).toBe(true);
        }
      }
    }
  });
  test('the same answer on every call', () => {
    for (let i = 0; i < 3; i += 1) {
      expect(checkoutAmount('founder', PLANS, TRIAL_78)).toBe(499);
      expect(checkoutAmount('standard', PLANS, TRIAL_78)).toBe(1620);
    }
  });
});
