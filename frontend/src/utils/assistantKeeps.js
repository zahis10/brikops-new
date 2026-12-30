// A sentence Viola failed on is kept — to improve her — only of somebody who agreed to a consent text that says so (the step after the oversight).
// The server decides by its own records, whatever the app sent (assistant_router.py: _may_keep). Here is only what the app does with the server's
// answers, so that a sentence of somebody who did not agree to the keeping never leaves the device for it:
//   - GET /api/assistant/access and POST /api/assistant/consent say `keeps`: his consent is to a text that says a sentence she failed on is kept;
//   - somebody who agreed before that text is not asked again (Zahi: "לאשר פעם אחת שימוש וזהו"): his sentences go to the model as before, and of a
//     miss of his only its kind is reported. In "פרטיות ו-AI" he may agree to the keeping as well (components/assistant/AssistantConsent.jsx).
// Pure functions — no React, no network, nothing kept on the device.

// what the server said: he agreed, and to a text that says so. Anything that is not exactly `true` is "no".
export const keepsOf = (answer) => !!answer && typeof answer === 'object' && !Array.isArray(answer) && answer.consent === true && answer.keeps === true;

// the whole miss of a regular user may leave the device: the model is open to him, he agreed, and his consent says that it is kept
export const mayKeep = (access, keeps) => !!access && access.model === true && access.consent === true && keeps === true;
