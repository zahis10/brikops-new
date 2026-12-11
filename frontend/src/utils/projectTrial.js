// The screens around the declared apartment count ask ONE question the way the server asks it: is THIS PROJECT in a trial? (#649-fix1)
// The server decides it by the subscription of the project's organization (trial_units.py, declared_units_router.py). The screens used to decide
// it by the subscription of the user who is logged in (GET /billing/me), so a user of another organization - or of none - saw the wrong path.
// Pure functions only: no React, no network, nothing kept in the browser. The hook that asks the server is hooks/useProjectTrial.js.

// What GET /api/billing/project/{id} says about the project: its `subscription_status` is the status of the project's organization, and a trial is
// written there as 'trialing' (GET /billing/me writes the same state as 'trial'; both are read here).
//   -> true: in a trial | false: any other status | null: the answer does not say (nothing is decided from it)
export function trialOf(answer) {
  const status = answer && typeof answer === 'object' ? answer.subscription_status : null;
  if (typeof status !== 'string' || !status) return null;
  return status === 'trialing' || status === 'trial';
}

// What a screen goes by: the server's answer about the project when there is one, and until then (or when the server did not answer) what the
// screen went by before this batch - the status of the logged-in user's own organization.
export function trialNow(known, billing) {
  if (known === true || known === false) return known;
  return !!billing && billing.subscription_status === 'trial';
}

// The line "X/Y דירות - הגעת למגבלה המוצהרת": outside a trial exactly as it was (a declared count above 0 that the apartments have reached).
// In a trial it is not shown: there the count is not a limit, it goes up by itself (#649).
export function atDeclaredCap(isTrial, total, cap) {
  return !isTrial && cap != null && cap > 0 && total >= cap;
}

// A request to the admin that is still waiting is worth showing only while it asks for MORE than the project already has. Once the declared count
// reached the number that was asked for (in a trial it goes up by itself), the request has nothing left to ask.
//   -> the request itself | null when there is none or it asks for no more than `cap`
const numberOf = (value) => (value == null || value === '' ? NaN : Number(value));
export function openQuotaRequest(request, cap) {
  if (!request || typeof request !== 'object') return null;
  const asked = numberOf(request.requested_total_units);
  const has = numberOf(cap);
  if (!Number.isFinite(asked)) return request;   // a request that does not say a number is shown as it was
  if (!Number.isFinite(has) || has <= 0) return request;   // and so is every request while the declared count is not known
  return asked > has ? request : null;
}

// Three parts of one page ask the same question at the same moment (the page, its structure tab, the add-building window): one call serves them.
// An answer is reused for FRESH_MS and no longer, so a window that opens later asks again and sees a trial that started or ended meanwhile.
// A call that failed is forgotten at once: the next one asks again.
export const FRESH_MS = 10000;
const asked = new Map();   // projectId -> { at, promise }
export function askOnce(projectId, ask, now = Date.now()) {
  const kept = asked.get(projectId);
  if (kept && now - kept.at >= 0 && now - kept.at < FRESH_MS) return kept.promise;
  const promise = Promise.resolve().then(() => ask(projectId));
  const entry = { at: now, promise };
  asked.set(projectId, entry);
  promise.catch(() => { if (asked.get(projectId) === entry) asked.delete(projectId); });
  return promise;
}
export const forgetAsked = () => asked.clear();   // for the tests
