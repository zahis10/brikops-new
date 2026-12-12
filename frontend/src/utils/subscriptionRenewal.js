// What the block "תשלום באשראי" of the organization's billing page does for a subscription that is already paid (#650-d).
// Two pure functions: no React, no network, nothing kept in the browser.
//   sub   data.subscription of GET /billing/org/{id}
//   now   a Date; the moment of the call when it is not given

// true when the page's own card "חידוש אוטומטי פעיל" shows: the subscription is active, was not cancelled, is paid until a date that is
// still ahead, and the server charges it by itself (auto_renew). For such a subscription the page shows no pay button.
export function hasActiveAutoRenew(sub, now = new Date()) {
  const until = sub?.paid_until || sub?.access_until;   // the same reading as that card (OrgBillingPage.js, the state cards)
  if (!until) return false;
  return sub?.subscription_status === 'active' && !sub?.cancelled_at && sub?.auto_renew === true && new Date(until) > now;
}

// The date an active subscription is paid until, as a Date, when that date is still ahead; otherwise null.
// A payment made now starts counting from that date (the sentence "לאחר תשלום ... המנוי יהיה בתוקף עד ..." adds one month to it),
// so the page says so before the press. Only paid_until counts here, as in that sentence.
export function paidAheadUntil(sub, now = new Date()) {
  if (sub?.subscription_status !== 'active' || !sub?.paid_until) return null;
  const until = new Date(sub.paid_until);
  return until > now ? until : null;
}
