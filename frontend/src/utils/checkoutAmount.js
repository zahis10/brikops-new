// The amount on the green pay button of the organization's billing page, and in the sentence above it (#650-a).
// The button already SENDS the plan that is ticked (billingService.checkout(orgId, cycle, selectedPlan || 'standard')), and the server prices the
// payment by it (billing.get_billable_amount: a custom price set by the admin first, then the founders plan at its fixed price, then the
// calculation by apartments). The screen went on showing the amount of the organization's current plan whatever card was ticked.
// A pure function: no React, no network, nothing kept in the browser.
//   selectedPlan   what PlanSelector ticked: 'founder' | 'standard' | null while nothing is ticked
//   plans          the answer of GET /billing/plans-available; plans.founder.price is the price of the founders plan as the server says it
//   sub            data.subscription of GET /billing/org/{id}
//   -> the number to show
export function checkoutAmount(selectedPlan, plans, sub) {
  const current = sub?.billable_amount ?? sub?.total_monthly ?? 0;   // exactly what the button and the sentence showed until now
  if (selectedPlan !== 'founder') return current;
  if (sub?.billable_source === 'override') return current;   // a custom price wins on the server whatever plan is ticked
  const price = plans?.founder?.price;
  return typeof price === 'number' && Number.isFinite(price) && price > 0 ? price : current;   // no price from the server: no number is invented
}
