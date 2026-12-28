// Viola's notebook of the user (her memory, step 1), on our own server: his own lines alone.
//   GET /api/assistant/memory -> { lines }            POST /api/assistant/memory { text, project_id } -> { status, lines }
//   DELETE /api/assistant/memory/<line id> -> { status, lines }
// What the app keeps of an answer is decided in utils/assistantMemory.js (tidyMemory, keptAnswer). Any failure — no reception, a slow answer, a server
// that does not know the address yet — is simply "no answer": she says that she could not, and nothing else changes.
import axios from 'axios';
import { API, getAuthHeader } from './api';

const WAIT_MS = 6000;
const answerOf = (response) => (response.data && typeof response.data === 'object' ? response.data : null);

export async function readMemory() {
  try {
    return answerOf(await axios.get(`${API}/assistant/memory`, { headers: getAuthHeader(), timeout: WAIT_MS }));
  } catch (err) {
    return null;
  }
}

export async function keepLine(text, projectId) {
  try {
    return answerOf(await axios.post(`${API}/assistant/memory`, { text, project_id: projectId || null }, { headers: getAuthHeader(), timeout: WAIT_MS }));
  } catch (err) {
    return null;
  }
}

export async function forgetLine(id) {
  try {
    return answerOf(await axios.delete(`${API}/assistant/memory/${encodeURIComponent(id)}`, { headers: getAuthHeader(), timeout: WAIT_MS }));
  } catch (err) {
    return null;
  }
}
