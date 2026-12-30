// One question to the AI model, through our own server: what did this sentence ask for?
// The answer: { page, reading } — the key of a page (a short word the app itself knows) or null, and, from a server that has it (#648), the model's reading of
// the whole sentence (utils/assistantReading.js checks it: it is used as data only) or null. Any failure — no reception, the model is off, the cap of the month,
// too many questions, a slow answer — is simply "no answer": Viola goes on by herself, exactly as she did before there was a model.
// The oversight (utils/assistantMiss.js): "no answer" also says how it failed (`failed`) and how long she waited (`waited`) — nothing else of it is used.
// Server: POST /api/admin/assistant/understand { text, buildings? } -> { page, reading, source } — the super admins' address; a manager the super admin chose, who agreed
// to it (utils/assistantAccess.js), asks the same question at POST /api/assistant/understand. Which of the two is asked is said by the caller (`chosen`).
// #651: with the sentence go the NAMES of the project's buildings (no people, no companies, nothing else of the project), so that the model can say which
// of them the sentence names — it answers with their places in that list. Which names go is decided in one place: utils/assistantReading.js (namesOf);
// without names the model reads the sentence alone, as before.
// She uses what she knows (her memory, stage 2 — super admins first): to the super admins' address goes also the id of the project the sentence was said
// in, so that the server can send with it the lines of the admin's own notebook that were told there (utils/assistantUsedReading.js). The address of a
// regular user gets exactly what it got before: his consent says that only his sentence and the names of the buildings are sent. What goes is decided
// in one place: utils/assistantUsedReading.js (questionOf).
// `onlyKnown`: the sentence is sent only because her notebook may answer her own question which building (utils/assistantOwnPlace.js) — the server then
// answers at once, without the model, when the user told her nothing in this project.
import axios from 'axios';
import { API, getAuthHeader } from './api';
import { understandPath } from '../utils/assistantAccess';
import { questionOf } from '../utils/assistantUsedReading';
import { whyOf } from '../utils/assistantMiss';

const WAIT_MS = 8000;             // she does not keep a person waiting longer than this for the model — or than `wait`, when the caller gives a shorter time
const PAUSE_MS = 5 * 60 * 1000;   // after the server said the address is not for this user, it is not asked again for a few minutes
let pausedUntil = 0;
const none = (failed, waited) => ({ page: null, reading: null, failed, waited });

export async function understand(text, buildings, chosen, projectId, onlyKnown, wait) {
  const limit = wait > 0 && wait < WAIT_MS ? wait : WAIT_MS;
  if (Date.now() < pausedUntil) return none('paused', 0);
  try {
    const response = await axios.post(`${API}${understandPath(chosen)}`, questionOf(text, buildings, chosen, projectId, onlyKnown), { headers: getAuthHeader(), timeout: limit });
    const data = response.data && typeof response.data === 'object' ? response.data : {};
    return { page: typeof data.page === 'string' ? data.page : null, reading: data.reading && typeof data.reading === 'object' ? data.reading : null };
  } catch (err) {
    const status = err.response ? err.response.status : 0;
    // "the model is off" (409) is not remembered: the switch may be turned on a minute later, and the next sentence has to work then
    if (status === 403 || status === 404) pausedUntil = Date.now() + PAUSE_MS;
    return none(whyOf(status, err.code), limit);
  }
}
