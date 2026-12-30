// What the server says about THIS user and the assistant (GET /api/assistant/access), and what the app does with it. Pure functions — no React, no network.
// The answer is { chosen, model, consent }: is he one of the managers the super admin chose for her (the row "המנהלים שבחרתי" of the admin page); is the
// AI model open to him; did he agree to what is sent to it (components/assistant/AssistantConsent.jsx). Anything that is not exactly `true` is "no": a broken
// answer never opens anything. The server decides by itself every time — these functions only choose what the app shows and which address it asks.
// #676b: the model and the consent are the user's own, chosen or not. Since the model's switch may stand on "כולם" (#676a) the server opens the model to
// people who are not on the list — and closes it for the ones the super admin blocked: for them `model` is simply not true. `chosen` still decides who
// SEES her while her own switch stands on "נבחרים" (utils/assistantSwitch.js).
// The text of AssistantConsent.jsx is number 2 since it also says what is kept to improve her; the server holds the same number. A consent to text 1
// still stands for sending a sentence to the model — nobody is asked again — and only a consent to text 2 lets a sentence be kept (assistantKeeps.js).
export const CONSENT_VERSION = 2;

export const cleanAccess = (data) => (data && typeof data === 'object' && !Array.isArray(data)
  ? { chosen: data.chosen === true, model: data.model === true, consent: data.consent === true }
  : null);

// Whose access is asked about at all: a signed-in user who is not a super admin — they see her by the switch alone, and ask the model through their own
// address, as before — and only while the switch may show her to regular users.
export const asksAccess = (mode, user) => !!user && user.platform_role !== 'super_admin' && (mode === 'chosen' || mode === 'all');

// The consent text comes before her window: the model is open to him, he did not agree yet, and he did not say "לא עכשיו" since the app was opened.
export const needsConsent = (access, later) => !!access && access.model === true && access.consent !== true && !later;

// A sentence of a regular user — a chosen manager, or on "כולם" anybody — goes to the model only when the model is open to him and he agreed.
export const mayAskAsChosen = (access) => !!access && access.model === true && access.consent === true;

// The model's address: the super admins' own, as it always was — or the one of the regular users (`chosen` = this user may ask there: mayAskAsChosen).
export const understandPath = (chosen) => (chosen === true ? '/assistant/understand' : '/admin/assistant/understand');
