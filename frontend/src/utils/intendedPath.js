// Where a person is taken after he logs in: the address kept in sessionStorage under 'intendedPath' (LoginPage, WaLoginPage and OnboardingPage read it and
// go there). The login wall (ProtectedRoute, App.js) keeps it when it stops someone who is not logged in: a link from WhatsApp that was opened, or a session
// that ended while a page was open.
// #667: a person who logs out on purpose asked for nothing. The page he left was kept all the same — for a moment the wall sees "no user" on that page,
// before the login page comes — and the next person to log in on that device, a contractor after a manager, landed on it instead of on his own first page.
// From the moment someone logs out on purpose nothing is kept, until someone is logged in again or a link to the app is opened.
// No React here. sessionStorage may be missing or closed (a private window): then nothing is kept, and nothing breaks.
const PATH = 'intendedPath';
const SOURCE = 'deepLinkSource';   // TaskDetailPage reads it: the page was reached from outside
let leftOnPurpose = false;

const store = () => { try { return typeof sessionStorage !== 'undefined' ? sessionStorage : null; } catch (_) { return null; } };

// the wall met someone who is not logged in, on `path`: it is remembered for after the login. -> true when it was kept
export const keepIntended = (path) => {
  if (leftOnPurpose || !path) return false;
  const s = store();
  if (!s) return false;
  try { s.setItem(PATH, path); s.setItem(SOURCE, 'external'); return true; } catch (_) { return false; }
};

// "התנתקות" (AuthContext.logout): what was kept is forgotten, and the page that is being left is not kept
export const leaveOnPurpose = () => {
  leftOnPurpose = true;
  const s = store();
  if (!s) return;
  try { s.removeItem(PATH); s.removeItem(SOURCE); } catch (_) { /* nothing was kept */ }
};

// someone is logged in again, or a link to the app was opened: from now on the wall keeps addresses as before
export const someoneArrived = () => { leftOnPurpose = false; };
