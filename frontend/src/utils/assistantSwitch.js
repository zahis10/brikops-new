// Who sees the assistant (Viola) and on which screens — the small, pure part (no React, no network).
// The switch itself lives on the server: feature_flags.assistant_mode of GET /api/config/features, set by the row
// "העוזרת האישית (ויולה)" of the admin page.
//   off    -> nobody
//   admin  -> the platform's super admins only (to try her on a real project before everybody gets her)
//   chosen -> the super admins, and the managers they chose for her: the list is on the server, and the app asks only about its own user (utils/assistantAccess.js)
//   all    -> every signed-in user
// Anything else — a missing value, a value this build does not know — is "off".
export const cleanMode = (value) => (value === 'admin' || value === 'chosen' || value === 'all' ? value : 'off');
// `access` is what the server said about this user (cleanAccess of utils/assistantAccess.js), or nothing: a regular user sees her on "chosen" only when he is one of the chosen.
export const canSee = (mode, user, access) => !!user && (mode === 'all'
  || ((mode === 'admin' || mode === 'chosen') && user.platform_role === 'super_admin')
  || (mode === 'chosen' && !!access && access.chosen === true));

// She lives on the screens of a project: /projects/<id>/<something>.
// (The bare /projects/<id> is only a redirect, or the contractor's own page.)
export const projectIdOf = (pathname) => { const m = /^\/projects\/([^/]+)\/./.exec(pathname || ''); return m ? m[1] : null; };
// Screens of filling in and signing: she stays out of the way there.
const QUIET = [/\/handover\/[^/]+\/sections\//, /\/qc\/floors\/[^/]+\/run\//, /\/safety\/registration/];
export const isQuiet = (pathname) => QUIET.some((re) => re.test(pathname || ''));

// How often the switch is read again while a project screen is open, and the shortest time between two reads.
// When the server cannot be reached, the last value that was read stays in force: she never vanishes because of bad reception,
// and a change of the switch reaches a device as soon as that device can read it again. Until the switch was read once she is hidden.
export const REFRESH_MS = 5 * 60 * 1000;
export const MIN_GAP_MS = 60 * 1000;

// The greeting bubble comes once per entry into a project; this remembers which project was already greeted.
export const greeting = { project: null };
