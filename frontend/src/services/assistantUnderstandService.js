// One question to the AI model, through our own server: which page of the project did this sentence mean?
// The answer is the key of a page (a short word the app itself knows) or null. Any failure — no reception, the model is off, the cap of the month,
// too many questions, a slow answer — is simply "no answer": Viola goes on by herself, exactly as she did before there was a model.
// Server: POST /api/admin/assistant/understand { text } -> { page, source } (super admins only, for now).
import axios from 'axios';
import { API, getAuthHeader } from './api';

const WAIT_MS = 8000;             // she does not keep a person waiting longer than this for the model
const PAUSE_MS = 5 * 60 * 1000;   // after the server said the address is not for this user, it is not asked again for a few minutes
let pausedUntil = 0;

export async function understand(text) {
  if (Date.now() < pausedUntil) return null;
  try {
    const response = await axios.post(`${API}/admin/assistant/understand`, { text }, { headers: getAuthHeader(), timeout: WAIT_MS });
    const page = response.data ? response.data.page : null;
    return typeof page === 'string' ? page : null;
  } catch (err) {
    const status = err.response ? err.response.status : 0;
    // "the model is off" (409) is not remembered: the switch may be turned on a minute later, and the next sentence has to work then
    if (status === 403 || status === 404) pausedUntil = Date.now() + PAUSE_MS;
    return null;
  }
}
